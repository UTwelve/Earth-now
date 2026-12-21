// NOAA NDBC and Aviation Weather Center observations. See observations-credits.json.
(function (root) {
  'use strict';
  const sources = {
    buoys: {url:'https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt',limit:80,parse:ndbc},
    metar: {url:'https://aviationweather.gov/data/cache/metars.cache.csv.gz',limit:120,parse:awc}
  };
  const number = value => value && Number.isFinite(+value) ? +value : null;
  // Shared tuple: station, latitude, longitude, observed UTC ms, air °C, wind m/s.
  function put(rows, row) {
    const [id,lat,lon,time] = row;
    if (!/^[A-Z0-9]{3,8}$/.test(id) || lat == null || lon == null || Math.abs(lat)>90 || Math.abs(lon)>180 ||
        !Number.isFinite(time) || !row.slice(4).some(value => value != null)) return;
    if (!rows.has(id) || time > rows.get(id)[3]) rows.set(id,row);
  }
  function ndbc(text) {
    const lines = text.trim().split(/\r?\n/), rows = new Map();
    if (!/^#STN LAT LON YYYY MM DD hh mm WDIR WSPD GST WVHT DPD APD MWD PRES PTDY ATMP WTMP /.test(lines[0].replace(/\s+/g,' '))) return [];
    for (const line of lines.slice(1)) {
      const r = line.trim().split(/\s+/);
      if (r.length < 19 || !/^\d{4}$/.test(r[3])) continue;
      const time = Date.parse(`${r[3]}-${r[4]}-${r[5]}T${r[6]}:${r[7]}:00Z`);
      put(rows,[r[0],number(r[1]),number(r[2]),time,number(r[17]),number(r[9]),number(r[18]),number(r[11]),number(r[15])]);
    }
    return [...rows.values()];
  }
  function awc(text) {
    const lines = text.trim().split(/\r?\n/), rows = new Map();
    if (!lines[0].startsWith('raw_text,station_id,observation_time,latitude,longitude,temp_c,dewpoint_c,wind_dir_degrees,wind_speed_kt,wind_gust_kt,visibility_statute_mi,')) return [];
    const category = lines[0].split(',').indexOf('flight_category');
    for (const line of lines.slice(1)) {
      // The raw report is quoted and can itself contain commas. All fields we use follow it.
      const end = line.startsWith('"') ? line.indexOf('",') + 1 : line.indexOf(',');
      if (end <= 0) continue;
      const r = line.slice(end).split(','), kt = number(r[8]);
      const vis = /^\d+(?:\.\d+)?\+?$/.test(r[10]) ? r[10] : null;
      const flight = /^(VFR|MVFR|IFR|LIFR)$/.test(r[category]) ? r[category] : null;
      put(rows,[r[1],number(r[3]),number(r[4]),Date.parse(r[2]),number(r[5]),kt == null ? null : Math.round(kt*1852/360)/10,vis,flight]);
    }
    return [...rows.values()];
  }
  async function download(source, signal) {
    // Leave time to fall back before the POI scheduler's twelve-second deadline.
    const controller = new AbortController(), cancel = () => controller.abort();
    const timer = setTimeout(cancel,8000);
    signal?.addEventListener('abort',cancel,{once:true});
    try {
      const response = await fetch(source.url,{signal:controller.signal,cache:'no-store',credentials:'omit'});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      // HTTP Content-Encoding can already have removed the gzip envelope.
      const text = bytes[0]===31 && bytes[1]===139
        ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
        : new TextDecoder().decode(bytes);
      const rows = source.parse(text);
      if (!rows.length) throw new Error('No valid observations');
      return rows;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort',cancel);
    }
  }
  function point(row, marine, state) {
    const [id,lat,lon,time,temp,wind,a,b,pressure] = row;
    const zh = [], en = [];
    function add(value,cn,label,unit) {
      if (value == null) return;
      zh.push(`${cn} ${value}${unit}`); en.push(`${label} ${value}${unit}`);
    }
    if (state === 'bundle') { zh.push('随包快照'); en.push('Bundled snapshot'); }
    if (state === 'cache') { zh.push('上次观测快照'); en.push('Cached snapshot'); }
    if (marine) {
      add(a,'水温','Water',' °C'); add(b,'有效波高','Significant wave height',' m');
      add(pressure,'气压','Pressure',' hPa');
    } else {
      if (b) { zh.push(b); en.push(b); }
      add(a,'能见度','Visibility',' mi');
    }
    add(temp,'气温','Air',' °C'); add(wind,'风速','Wind',' m/s');
    return {id,lat,lon,time,title:id,titleEn:id,subtitle:zh.join(' · '),subtitleEn:en.join(' · '),snapshot:!!state};
  }
  async function load(key,signal,center) {
    signal?.throwIfAborted();
    if (!Number.isFinite(center?.lat) || !Number.isFinite(center?.lon)) return [];
    const source = sources[key];
    // Regional camera moves reselect locally, not via a second global download.
    if (!source.due || Date.now() >= source.due) {
      let rows;
      try { rows = await download(source,signal); } catch { /* use last good feed or packaged data */ }
      signal?.throwIfAborted();
      if (rows) source.live = rows;
      source.state = rows ? '' : source.live ? 'cache' : 'bundle';
      source.due = Date.now()+1800000;
    }
    if(!source.live&&!root.EarthObservationData)await root.loadEarthScript('observations-data.js');
    signal?.throwIfAborted();
    const rows = source.live || root.EarthObservationData?.[key];
    if (!rows?.length) throw new Error('Observations unavailable');
    const rad = Math.PI/180, sin = Math.sin(center.lat*rad), cos = Math.cos(center.lat*rad);
    const nearest = [];
    for (const row of rows) {
      const phi = row[1]*rad;
      const dot = sin*Math.sin(phi)+cos*Math.cos(phi)*Math.cos((row[2]-center.lon)*rad);
      if (dot > 0) nearest.push({row,dot});
    }
    return nearest.sort((a,b)=>b.dot-a.dot).slice(0,source.limit).map(({row})=>point(row,key==='buoys',source.state));
  }
  root.EarthObservations = {
    buoys:(signal,center)=>load('buoys',signal,center),
    metar:(signal,center)=>load('metar',signal,center),
    invalidate() { for (const source of Object.values(sources)) source.due = 0; }
  };
})(window);
