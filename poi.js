(function (root) {
  'use strict';
  const radians = Math.PI / 180;
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const earthRadiusKm = 6371;
  function project(lon, lat, matrix, camera, width, height, aspect = width / height, radius = 1, occlusion = true) {
    const phi = lat * radians, lambda = lon * radians;
    const a = [-Math.cos(phi)*Math.cos(lambda), Math.sin(phi), Math.cos(phi)*Math.sin(lambda)];
    const normal = [dot(a, matrix.subarray(0,3)), dot(a, matrix.subarray(3,6)), dot(a, matrix.subarray(6,9))];
    if (occlusion && radius === 1 && dot(normal, camera.origin) <= 1.001) return null;
    const point = normal.map(component => component * radius);
    const delta = point.map((component, i) => component - camera.origin[i]);
    const depth = dot(delta, camera.forward);
    if (depth <= 0) return null;
    if (occlusion && radius > 1) {
      const t = -dot(camera.origin, delta) / dot(delta, delta);
      if (t > 0 && t < 1) {
        const near = camera.origin.map((component, i) => component + t * delta[i]);
        if (dot(near, near) < 1) return null;
      }
    }
    // Match the main pass in raster coordinates, then map the result into the CSS overlay.
    // screenScale is 2 * tan(vertical FOV / 2); screenCenterX is a fraction of frame width.
    const screenScale = camera.screenScale ?? .82842712;
    const screenCenterX = camera.screenCenterX ?? (aspect > 1.35 ? .53 : .47);
    const x = screenCenterX*width + dot(delta,camera.right)*width/(aspect*screenScale*depth);
    const y = .5*height - dot(delta,camera.up)*height/(screenScale*depth);
    return [x, y];
  }
  function bearingPoint(lon, lat, bearing) {
    const phi = lat * radians, lambda = lon * radians, theta = bearing * radians;
    const step = .001;
    const nextLat = Math.asin(Math.max(-1, Math.min(1, Math.sin(phi)*Math.cos(step) + Math.cos(phi)*Math.sin(step)*Math.cos(theta))));
    const nextLon = lambda + Math.atan2(Math.sin(theta)*Math.sin(step)*Math.cos(phi), Math.cos(step)-Math.sin(phi)*Math.sin(nextLat));
    return [nextLon / radians, nextLat / radians];
  }
  function hostColor(value) {
    if (typeof value !== 'string') return null;
    if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
    const parts = value.trim().split(/\s+/);
    if (parts.length !== 3 || parts.some(part => !part)) return null;
    const rgb = parts.map(Number);
    if (!rgb.every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return null;
    return '#' + rgb.map(n => Math.round(n*255).toString(16).padStart(2,'0')).join('');
  }
  function stationRadius(altitudeKm, scale) { return 1 + altitudeKm * scale / earthRadiusKm; }
  const fullTurn = 2*Math.PI;
  const wrapAngle = angle => (angle+fullTurn)%fullTurn;
  function projectStationOrbit(orbit, now, matrix, camera, width, height, aspect, scale) {
    const radius = stationRadius(orbit.altitudeKm,scale);
    const rotation = orbit.rotationAt(now);
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    // Inertial basis -> Earth-fixed XYZ -> renderer axes -> world. Rotating
    // only the two basis vectors avoids per-vertex geodetic conversions.
    const worldAxis = ([x,y,z]) => {
      const a = sin*y-cos*x, b = z, c = sin*x+cos*y;
      return [0,3,6].map(i=>radius*(matrix[i]*a+matrix[i+1]*b+matrix[i+2]*c));
    };
    const u = worldAxis(orbit.u), v = worldAxis(orbit.v);
    const origin = camera.origin;
    const coefficients = dir => [-dot(origin,dir),dot(u,dir),dot(v,dir)];
    const x = coefficients(camera.right), y = coefficients(camera.up), d = coefficients(camera.forward);
    const s = camera.screenScale ?? .82842712;
    const cx = camera.screenCenterX ?? (aspect > 1.35 ? .53 : .47);
    const mix = (a,b,k,sign) => a.map((value,i)=>sign*value+k*b[i]);
    // Each visible region is an intersection of inequalities of the form
    // c + a*cos(phase) + b*sin(phase) >= 0. Clip to the camera frustum before
    // dividing by depth, even when the camera is inside the orbital radius.
    const planes = [[d[0]-1e-6,d[1],d[2]],mix(x,d,cx*aspect*s,1),mix(x,d,(1-cx)*aspect*s,-1),
      mix(y,d,.5*s,1),mix(y,d,.5*s,-1)];
    const cameraR2 = dot(origin,origin);
    if (cameraR2 < 1) return [];
    // At the limb the sightline touches the unit sphere. Points beyond that
    // tangent satisfy C·P < 1 - sqrt((|C|²-1)(r²-1)) and are occluded.
    planes.push([Math.sqrt((cameraR2-1)*(radius*radius-1))-1,dot(origin,u),dot(origin,v)]);
    const phaseNow = typeof orbit.phaseAt === 'function' ? wrapAngle(orbit.phaseAt(now)%fullTurn) : null;
    const cuts = phaseNow===null ? [0,fullTurn] : [0,phaseNow,wrapAngle(phaseNow+Math.PI),fullTurn];
    for (const [c,a,b] of planes) {
      const magnitude = Math.hypot(a,b);
      if (c < -magnitude) return [];
      if (c >= magnitude) continue;
      const axis = Math.atan2(b,a), half = Math.acos(-c/magnitude);
      cuts.push(wrapAngle(axis-half),wrapAngle(axis+half));
    }
    cuts.sort((a,b)=>a-b);
    const spans = [];
    for (let i=1; i<cuts.length; i++) {
      const start = cuts[i-1], end = cuts[i];
      if (end-start <= 1e-12) continue;
      const phase = (start+end)*.5, a = Math.cos(phase), b = Math.sin(phase);
      if (planes.every(([c,x,y])=>c+x*a+y*b>=0)) {
        const past = phaseNow!==null && wrapAngle(phase-phaseNow)>Math.PI;
        if (spans.at(-1)?.[1] === start && spans.at(-1)?.[2]===past) spans.at(-1)[1] = end;
        else spans.push([start,end,past]);
      }
    }
    // Join intervals across the phase seam, so the dashed stroke has no
    // artificial restart there. The antimeridian isn't part of the math.
    if (spans.length > 1 && spans[0][0] === 0 && spans.at(-1)[1] === fullTurn && spans[0][2]===spans.at(-1)[2]) {
      spans[0][0] = spans.pop()[0]-fullTurn;
    }
    const screenAt = angle => {
      const a = Math.cos(angle), b = Math.sin(angle);
      const depth = d[0]+d[1]*a+d[2]*b;
      return [width*(cx+(x[0]+x[1]*a+x[2]*b)/(aspect*s*depth)),height*(.5-(y[0]+y[1]*a+y[2]*b)/(s*depth))];
    };
    // Tessellate only drawable arcs, with subpixel chord error and a bounded
    // amount of subdivision even at extreme zoom or a nearly tangent view.
    return spans.map(([start,end,past])=>{
      const first = screenAt(start), points = [first], phases = [start], closed = end-start === fullTurn;
      function appendArc(a,b,p,q,level) {
        if (level < 6) {
          const mid = (a+b)*.5, m = screenAt(mid);
          const dx = q[0]-p[0], dy = q[1]-p[1];
          const fraction = Math.max(0,Math.min(1,((m[0]-p[0])*dx+(m[1]-p[1])*dy)/(dx*dx+dy*dy || 1)));
          if ((m[0]-p[0]-fraction*dx)**2+(m[1]-p[1]-fraction*dy)**2 > .16) {
            appendArc(a,mid,p,m,level+1);
            appendArc(mid,b,m,q,level+1);
            return;
          }
        }
        points.push(q); phases.push(b);
      }
      const pieces = Math.ceil((end-start)/(Math.PI/4));
      let angle = start, xy = first;
      for (let i=1; i<=pieces; i++) {
        const next = i===pieces ? end : start+(end-start)*i/pieces;
        const nextXY = closed && i===pieces ? first : screenAt(next);
        appendArc(angle,next,xy,nextXY,0);
        angle = next; xy = nextXY;
      }
      return {points,phases,closed,past,phaseNow};
    });
  }
  function centerOfView(matrix) {
    return {lat: Math.asin(Math.max(-1,Math.min(1,matrix[7]))) / radians, lon: Math.atan2(matrix[8],-matrix[6]) / radians};
  }
  function displacementKm(a,b) {
    const x = Math.sin((a.lat-b.lat)*radians/2), y = Math.sin((a.lon-b.lon)*radians/2);
    return 12742 * Math.asin(Math.sqrt(Math.max(0,Math.min(1,x*x + y*y*Math.cos(a.lat*radians)*Math.cos(b.lat*radians)))));
  }
  function cityLabelBox(tip, boxWidth, boxHeight, width, height, centerX) {
    const [x,y] = tip;
    const gap = 8;
    const fitsLeft = x-gap-boxWidth >= 3;
    const fitsRight = x+gap+boxWidth <= width-3;
    const left = fitsLeft ? !fitsRight || x<centerX : !fitsRight && x>=width/2;
    const bx = Math.max(3,Math.min(width-boxWidth-3,left ? x-gap-boxWidth : x+gap));
    const by = Math.max(3,Math.min(height-boxHeight-3,y-11));
    return {left:bx,right:bx+boxWidth,top:by,bottom:by+boxHeight,
      jointX:left ? bx+boxWidth : bx,jointY:Math.max(by+3,Math.min(by+boxHeight-3,y)),onLeft:left};
  }
  // Move value toward target at a constant rate; duration<=0 (reduced motion) snaps.
  function approach(value, target, dtMs, durationMs) {
    if (!(durationMs > 0) || !Number.isFinite(value)) return target;
    const step = Math.max(0,dtMs)/durationMs;
    return value < target ? Math.min(target,value+step) : Math.max(target,value-step);
  }
  const easeInOut = t => { t = Math.max(0,Math.min(1,t)); return t*t*(3-2*t); };
  // Both label placements for one tip, blended by side (0 = right, 1 = left).
  function slideLabelBox(tip, boxWidth, boxHeight, width, height, side) {
    const [x,y] = tip, gap = 8, k = easeInOut(side);
    const clampX = v => Math.max(3,Math.min(width-boxWidth-3,v));
    const bx = clampX(x+gap) + (clampX(x-gap-boxWidth)-clampX(x+gap))*k;
    const by = Math.max(3,Math.min(height-boxHeight-3,y-11));
    return {left:bx,right:bx+boxWidth,top:by,bottom:by+boxHeight,
      jointX:bx+boxWidth*k,jointY:Math.max(by+3,Math.min(by+boxHeight-3,y)),onLeft:k>=.5,side:k};
  }
  // 1 well inside the visible hemisphere, falling smoothly to 0 at the limb.
  function limbFade(lon, lat, matrix, camera, band = .06) {
    const phi = lat*radians, lambda = lon*radians;
    const a = [-Math.cos(phi)*Math.cos(lambda), Math.sin(phi), Math.cos(phi)*Math.sin(lambda)];
    const normal = [dot(a, matrix.subarray(0,3)), dot(a, matrix.subarray(3,6)), dot(a, matrix.subarray(6,9))];
    const distance = Math.hypot(...camera.origin) || 1;
    return easeInOut((dot(normal,camera.origin)-1.001)/(band*distance));
  }
  const tourLayers = ['clocks','storms','stations'];
  // layerPoints: {clocks:[...], storms:[...], stations:[...]}; clockTime(point) -> 'HH:MM'.
  function tourTargetsFrom(layerPoints, clockTime = () => '') {
    const out = [];
    for (const layer of tourLayers) for (const p of layerPoints?.[layer] || []) {
      if (!p || typeof p.id !== 'string' || !Number.isFinite(p.lon) || !Number.isFinite(p.lat)) continue;
      out.push({id:`${layer}:${p.id}`, layer, lon:p.lon, lat:p.lat, title:p.title || '', subtitle:p.subtitle || '',
        timeZone:p.timeZone || null,
        time: layer === 'clocks' ? (clockTime(p) || null) : (Number.isFinite(p.time) ? new Date(p.time).toISOString() : null),
        altitudeKm: Number.isFinite(p.altitudeKm) ? p.altitudeKm : (layer === 'stations' ? null : 0)});
    }
    return out;
  }
  function parseTourId(id) {
    if (typeof id !== 'string') return null;
    const i = id.indexOf(':');
    const layer = id.slice(0,i), pointId = id.slice(i+1);
    return i > 0 && tourLayers.includes(layer) && pointId ? {layer,pointId} : null;
  }
  // Status notes for city resolution; `failed` is optional (older poi-places.js lacks it).
  function cityNotes(cities, translate = zh => zh) {
    if (!cities) return [];
    const list = items => translate(items.slice(0,3).map(name=>`「${name}」`).join('、') + (items.length > 3 ? '等' : ''),
      items.slice(0,3).map(name=>`“${name}”`).join(', ') + (items.length > 3 ? ', …' : ''));
    const failed = Array.isArray(cities.failed) ? cities.failed : [];
    const failedSet = new Set(failed);
    const unknown = (cities.unknown || []).filter(name=>!failedSet.has(name));
    const notes = [];
    if (cities.pending?.length) notes.push(translate(`正在查询：${list(cities.pending)}`, `Looking up: ${list(cities.pending)}`));
    if (failed.length) notes.push(translate(`网络失败，稍后重试：${list(failed)}`, `Network error, retrying later: ${list(failed)}`));
    if (unknown.length) notes.push(translate(`未识别城市：${list(unknown)}。可填写「天津」，或使用「名称|纬度|经度|IANA 时区」。`,
      `Unknown city: ${list(unknown)}. Try “Tianjin” or “name|latitude|longitude|IANA time zone”.`));
    if (cities.omitted) notes.push(translate(`最多显示十座城市，已略过 ${cities.omitted} 个选项。`, `Up to ten cities can be shown. Omitted: ${cities.omitted}.`));
    return notes;
  }
  const cityClocks = new Map();
  function cityClock(timeZone, now) {
    if (!timeZone || !Number.isFinite(now)) return null;
    const minute = Math.floor(now / 60000);
    try {
      let clock = cityClocks.get(timeZone);
      if (!clock) {
        if (cityClocks.size >= 24) cityClocks.clear();
        clock = {formatter:new Intl.DateTimeFormat('en-GB', {
          timeZone, calendar:'gregory', numberingSystem:'latn', year:'numeric', month:'2-digit', day:'2-digit',
          hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZoneName:'longOffset',
        })};
        cityClocks.set(timeZone,clock);
      }
      if (clock.minute !== minute) {
        const p = Object.fromEntries(clock.formatter.formatToParts(minute*60000).map(({type,value}) => [type,value]));
        const offset = p.timeZoneName === 'GMT' ? 'UTC+00:00' : p.timeZoneName.replace(/^GMT/,'UTC');
        clock.value = {date:`${p.year}-${p.month}-${p.day}`, time:`${p.hour}:${p.minute}`, offset};
        clock.minute = minute;
      }
      return clock.value;
    } catch { return null; }
  }

  if (typeof module === 'object' && module.exports) module.exports = {cityClock,cityNotes,project,centerOfView,displacementKm,bearingPoint,hostColor,stationRadius,projectStationOrbit,
    cityLabelBox,approach,easeInOut,slideLabelBox,limbFade,tourTargetsFrom,parseTourId};
  if (!root.document) return;

  const canvas = document.getElementById('poiCanvas');
  const surface = document.getElementById('space');
  const status = document.getElementById('poiStatus');
  const {citySlotCount, defaultCityNames} = root.EarthPoiPlaces;
  const cityKeys = Array.from({length:citySlotCount}, (_, i) => `poiCity${i+1}`);
  const citySlots = cityKeys.map((_, i) => defaultCityNames[i] ?? '');
  const list = document.getElementById('poiList');
  const legend = document.getElementById('poiLegend');
  const context = canvas.getContext('2d');
  const t = (zh, en) => root.earthI18n?.t(zh, en) ?? zh;
  const locale = () => root.earthI18n?.locale() ?? 'zh-CN';
  const layerLabels = {buoys:'Marine station',metar:'Airport weather',satellites:'Satellite',webcams:'Webcams',clocks:'City',earthquakes:'Earthquake',volcanoes:'Volcano',aircraft:'Aircraft',airports:'Airport',storms:'Storm',fires:'Fire',stations:'Space station',lightning:'Lightning'};
  const layers = [
    ['clocks','poiClocks','城市', '#a6e9ff', 1800000, 1, citySlotCount, false, () => root.EarthPoiPlaces.clocks],
    ['webcams','poiWebcams','景点摄像头','#83eee4',0,0,0,false,null],
    ['earthquakes','poiQuakes','地震','#63dce8',600000,1,180,false,() => root.EarthPoiEvents.earthquakes],
    ['volcanoes','poiVolcanoes','火山','#ff624b',1800000,1,80,false,() => root.EarthPoiEvents.volcanoes],
    ['aircraft','poiAircraft','飞机','#a5b9ff',15000,1,70,true,() => root.EarthPoiMoving.aircraft],
    ['airports','poiAirports','机场','#e9efd8',600000,0,85,true,() => root.EarthPoiPlaces.airports],
    ['storms','poiStorms','风暴','#ffffff',1800000,1,30,false,() => root.EarthPoiEvents.storms],
    ['fires','poiFires','火点','#ff8269',10800000,1,240,false,() => root.EarthPoiEvents.fires],
    ['stations','poiStations','空间站','#ffffff',30000,1,4,false,() => root.EarthPoiMoving.stations],
    ['buoys','poiBuoys','浮标与海岸站','#4bdafa',1800000,1,80,true,()=>root.EarthObservations.buoys],
    ['metar','poiMetar','机场气象站','#ffe6ac',1800000,1,120,true,()=>root.EarthObservations.metar],
    ['satellites','spaceSatellites','卫星','#9ceaff',0,0,128,false,null],
    ['lightning','lightningIcons','闪电','#ffe7a6',0,0,128,false,null]
  ].map(([id,key,label,color,interval,network,limit,regional,loader]) => ({id,key,label,color,interval,network,limit,regional,loader,points:[],due:0,controller:null,success:0,error:false}));
  const layerLabel = layer => t(layer.label, layerLabels[layer.id]);
  const selected = new Set(['poiWebcams','poiClocks','poiQuakes','poiVolcanoes']);
  const reducedMotion = root.matchMedia?.('(prefers-reduced-motion: reduce)');
  const markers = new Map();
  const stationMotion = root.EarthPoiMoving.createStationTrajectories();
  const regionThreshold = 120;
  const fadeMs = 200;
  let enabled = true, sceneReady = false, paused = false, earthView = false, labels = true, citySelection;
  let showLegend = true, altitudeScale = 1, stationTrack = true, legendKey = '';
  let viewCenter = null, regionCenter = null, pose = null, overlayFrame = null, timer = null, hitPoints = [], focused = null;
  let manualBatch = null;
  const isForeground = () => !paused && !document.hidden;
  const canPaint = () => !!pose && sceneReady && earthView && isForeground();
  const isActive = () => enabled && canPaint();
  function aircraftPoints(layer, now) {
    const moving = root.EarthPoiMoving;
    return moving?.visibleAircraft ? moving.visibleAircraft(layer.points,viewCenter,now,layer.interval,layer.limit) : layer.points.slice(0,layer.limit);
  }
  function layerPoints(layer, now) {
    if(layer.id==='satellites')return root.SpaceOrbits.points(now);
    if(layer.id==='webcams') return visibleCameras;
    if (layer.id === 'aircraft') return aircraftPoints(layer,now);
    if (layer.id === 'stations') return stationMotion.positions(now);
    if (layer.id === 'lightning') return (root.EarthLightning?.recentStrikes?.(layer.limit) || []).map(point=>({...point,title:'闪电',titleEn:'Lightning'}));
    return layer.points;
  }
  function layerStatus() {
    const now = Date.now();
    return Object.fromEntries(layers.map(layer => {
      const points = layerPoints(layer,now);
      return [layer.id,{
        count:points.length, enabled:selected.has(layer.key), pending:!!layer.controller,
        error:layer.error, updatedAt:layer.success, color:layer.color,
        label:layerLabel(layer), source:layerLabel(layer), intervalMs:layer.interval,
        nextCheckAt:layer.loader && isActive() && selected.has(layer.key) && !layer.controller ? layer.due || null : null,
        cached:points.length > 0 && (layer.error || points.some(p=>p.snapshot) || (layer.id==='aircraft' || layer.id==='stations') && points.some(point=>!layer.lastSnapshot?.has(point.id)))
      }];
    }));
  }

  function cancel(layer) {
    layer.controller?.abort();
    layer.controller = null;
    layer.queryCenter = null;
  }
  function expiry(layer) {
    if (!layer.loader || !layer.success || layer.id === 'aircraft' || layer.id === 'airports' || layer.id === 'stations') return 0;
    return layer.success + layer.interval * 3;
  }
  function validatePoints(items, limit) {
    if (!Array.isArray(items)) throw new TypeError('数据源没有返回点位数组');
    return items.filter(p => p && typeof p.id === 'string' && Number.isFinite(p.lon) && Math.abs(p.lon)<=180 && Number.isFinite(p.lat) && Math.abs(p.lat)<=90).slice(0,limit);
  }
  function renderStatus() {
    const layerStates = Object.entries(layerStatus()).filter(([,state])=>state.enabled);
    const text = layerStates.map(([id,state])=>{
      const label = layerLabel(layers.find(item=>item.id===id));
      const unavailable = t('暂不可用','Unavailable'), updating = t('更新中','Updating');
      const cache = t('（缓存）',' (cached)'), withCache = t('（含缓存）',' (includes cached data)');
      if (id === 'lightning') return `${label} · ${t('实时事件','Live events')}`;
      if (id === 'aircraft') {
        if (!viewCenter) return `${label} · ${t('等待视野中心','Waiting for view center')}`;
        const radius = root.EarthPoiMoving?.radiusNm ?? 250;
        const tail = state.error ? (state.count ? cache : ` · ${unavailable}`) : (state.pending && !state.count ? ` · ${updating}` : '');
        return `${label} · ${t(`视野中心 ${radius} nm 内 · ${state.count} 架`,`Within ${radius} nm of view center · ${state.count} aircraft`)}${tail}`;
      }
      if (state.error) return `${label} ${state.count ? `${state.count}${cache}` : unavailable}`;
      return `${label} ${state.pending && !state.count ? updating : `${state.count}${state.cached ? withCache : ''}`}`;
    }).join(' · ');
    const cities = selected.has('poiClocks') ? root.EarthPoiPlaces?.resolveCities?.(citySelection) : null;
    const notes = cityNotes(cities,t);
    const next = [text || t('未启用图层','No layers enabled'), ...notes].join('\n');
    if (status.textContent !== next) status.textContent = next;
  }
  function updateRegion(center) {
    viewCenter = center;
    const moved = !regionCenter || displacementKm(regionCenter,center) >= regionThreshold;
    if (moved) regionCenter = center;
    let reschedule = moved;
    const now = Date.now();
    for (const layer of layers) {
      if (!layer.regional) continue;
      const staleRequest = layer.queryCenter && displacementKm(layer.queryCenter,center) >= regionThreshold;
      if (staleRequest) {
        cancel(layer);
        reschedule = true;
      }
      if ((!moved && !staleRequest) || !layer.lastAttempt) continue;
      const earliest = layer.lastAttempt + (layer.id === 'aircraft' ? layer.interval : 2000);
      const regionDue = Math.max(earliest,now+500);
      layer.due = staleRequest ? regionDue : Math.max(earliest,Math.min(layer.due,regionDue));
    }
    return reschedule;
  }
  function resolvedClockPoints() {
    const chosen = root.EarthPoiPlaces?.resolveCities?.(citySelection).chosen || [];
    const previous = new Map(layers[0].points.map(point=>[point.id,point]));
    return chosen.map(([id,[,title,lat,lon,timeZone]])=>previous.get(id) || {id,title,lat,lon,timeZone,subtitle:'天气加载中'});
  }
  function refresh(layer) {
    if (layer.task) return layer.task;
    const controller = new AbortController();
    const center = viewCenter;
    const clocks = layer.id === 'clocks';
    const pendingGeocodes = clocks ? root.EarthPoiPlaces.resolveCities(citySelection).pending.length : 0;
    const selection = citySelection;
    if (pendingGeocodes) {
      // Show known cities immediately, but track geocoding and weather as one cancellable job.
      layer.points = resolvedClockPoints();
      invalidateOverlay();
    }
    layer.controller = controller;
    layer.queryCenter = layer.regional ? center : null;
    layer.lastAttempt = Date.now();
    // Each lookup can use two geocoders and a time-zone query before weather loads.
    const timeout = setTimeout(() => controller.abort('timeout'),(layer.id==='fires'?45000:12000) + Math.min(citySlotCount,pendingGeocodes)*21000);
    const downloaded=layer.network?root.earthDownload(layer.id):null;
    layer.task = Promise.resolve().then(async () => {
      try {
        controller.signal.throwIfAborted();
        const items = await layer.loader()(controller.signal, clocks ? selection : center, layer.points);
        if (layer.controller !== controller) return {status:'interrupted'};
        controller.signal.throwIfAborted();
        const now = Date.now();
        const moving = root.EarthPoiMoving;
        const points = validatePoints(items,layer.id === 'aircraft' ? 1024 : layer.limit);
        if (layer.id === 'stations') {
          layer.lastSnapshot = stationMotion.update(points,now);
          if (!layer.lastSnapshot.size) throw new Error('No new valid station fixes');
        } else if (clocks) {
          // The city loader deliberately returns local clocks when the weather request fails.
          // Keep those clocks and prior weather, but report failed weather/geocoding to the batch.
          const weatherMissing = point => point.subtitleEn === 'Weather unavailable';
          const previous = new Map(layer.points.map(point=>[point.id,point]));
          layer.points = points.map(point => {
            const cached = previous.get(point.id);
            return weatherMissing(point) && cached && Number.isFinite(cached.time) ? cached : point;
          });
          if (root.EarthPoiPlaces?.resolveCities?.(selection)?.failed?.length || points.some(weatherMissing)) {
            if (points.some(point=>!weatherMissing(point))) layer.success = now;
            if (layer.points.length) invalidateOverlay();
            throw new Error('City weather or geocoding is unavailable');
          }
        } else {
          if (layer.id === 'aircraft') layer.lastSnapshot = new Set(points.map(point=>point.id));
          layer.points = layer.id === 'aircraft' && moving.mergeAircraft ? moving.mergeAircraft(layer.points,points,viewCenter,now,layer.interval) : points;
        }
        layer.success = now;
        layer.error = false;
        return {status:'updated'};
      } catch (error) {
        if (layer.controller !== controller) return {status:'interrupted'};
        layer.error = true;
        return {status:'failed',error:controller.signal.reason === 'timeout' ? 'Request timed out' : String(error?.message || error)};
      } finally {
        downloaded?.();clearTimeout(timeout);
        layer.task = null;
        if (layer.controller === controller) {
          layer.controller = null;
          layer.queryCenter = null;
          layer.due = Date.now() + (layer.error ? Math.min(layer.interval,300000) : layer.interval);
          invalidateOverlay();
        }
        schedule();
      }
    });
    return layer.task;
  }
  function refreshEnabled(onProgress, {before} = {}) {
    if (manualBatch) {
      if (typeof onProgress === 'function') manualBatch.listeners.add(onProgress);
      return manualBatch.promise;
    }
    void root.EarthCameraList.reload();
    root.EarthObservations?.invalidate?.();
    const batch = manualBatch = {interrupted:!isForeground(),listeners:new Set()};
    if (typeof onProgress === 'function') batch.listeners.add(onProgress);
    const requested = enabled ? layers.filter(layer=>selected.has(layer.key) && layer.loader) : [];
    const emit = event => {
      for (const listener of batch.listeners) {
        try { listener({...event}); } catch {} // A progress observer must not break the queue.
      }
    };
    batch.promise = Promise.resolve().then(async () => {
      const results = [];
      let beforeError;
      try {
        schedule();
        // Wait for any started automatic requests to settle before crossing the cloud/POI boundary.
        await Promise.allSettled(layers.map(layer=>layer.task).filter(Boolean));
        if (!batch.interrupted && isForeground() && typeof before === 'function') {
          try { await before(); } catch (error) { beforeError = String(error?.message || error); }
        }
        for (const [index,layer] of requested.entries()) {
          const step = {id:layer.id,index:index+1,total:requested.length};
          const unavailable = () => batch.interrupted || !isForeground() ? {status:'interrupted'}
            : !enabled || !selected.has(layer.key) ? {status:'skipped',reason:'disabled'}
            : !isActive() ? {status:'skipped',reason:'inactive'}
            : layer.regional && !viewCenter ? {status:'skipped',reason:'no-view-center'} : null;
          let result = unavailable();
          if (!result) {
            emit({...step,status:'running'});
            // Progress listeners can synchronously pause or disable a source.
            try { result = unavailable() || await refresh(layer); }
            catch (error) { result = {status:'failed',error:String(error?.message || error)}; }
          }
          const event = {...step,...result};
          results.push(event);
          emit(event);
        }
        return {status:batch.interrupted || !isForeground() ? 'interrupted' : 'completed',results,...(beforeError === undefined ? {} : {beforeError})};
      } finally {
        manualBatch = null;
        schedule();
      }
    });
    return batch.promise;
  }
  function schedule() {
    clearTimeout(timer);
    timer = null;
    status.hidden = !enabled || !sceneReady || !earthView;
    list.hidden = status.hidden;
    updateLegend();
    if (manualBatch && !isForeground()) manualBatch.interrupted = true;
    if (!isActive()) {
      for (const layer of layers) cancel(layer);
      return;
    }
    const now = Date.now();
    let next = Infinity;
    for (const layer of layers) if (!selected.has(layer.key)) cancel(layer);
    let networkBusy = layers.filter(layer => layer.network && layer.task).length;
    for (const layer of layers) {
      if (!selected.has(layer.key) || !layer.loader) continue;
      const expires = expiry(layer);
      if (expires > now) next = Math.min(next,expires);
      if (layer.id === 'stations') next = Math.min(next,stationMotion.nextExpiry(now));
      if (layer.id === 'clocks') next = Math.min(next,(Math.floor(now/60000)+1)*60000);
      if (layer.id === 'aircraft') {
        const ttl = root.EarthPoiMoving?.aircraftCacheTtl?.(layer.interval) ?? 75000;
        const valid = layer.points.filter(point=>point.time + ttl > now);
        if (valid.length !== layer.points.length) layer.points = valid;
        for (const point of valid) next = Math.min(next,point.time+ttl);
      }
      if (manualBatch || layer.task || (layer.regional && !viewCenter)) continue;
      if (layer.due > now) {next = Math.min(next, layer.due);continue;}
      if (layer.network && networkBusy >= 2) continue;
      if (layer.network) networkBusy++;
      void refresh(layer);
    }
    if (Number.isFinite(next)) timer = setTimeout(()=>{schedule();invalidateOverlay();},Math.max(1,next-Date.now()));
    renderStatus();
  }
  let windOverlay=false;
  function apply(properties) {
    if(properties.windMode)windOverlay=['particles','both'].includes(properties.windMode.value);
    if (typeof properties.poiEnabled?.value === 'boolean') enabled = properties.poiEnabled.value;
    root.SpaceOrbits.setPaused(!enabled||!isForeground());root.SpaceOrbits.apply(properties);
    root.EarthInfra?.apply(properties);
    if (!enabled&&!windOverlay&&!markers.size)clear();
    if (typeof properties.poiLabels?.value === 'boolean') labels = properties.poiLabels.value;
    if (typeof properties.poiLegend?.value === 'boolean') showLegend = properties.poiLegend.value;
    if (typeof properties.stationTrack?.value === 'boolean') stationTrack = properties.stationTrack.value;
    // v0.1.1：每个数据源可选更新周期（秒；startup = 本次启动只取一次）。
    for (const layer of layers) {
      const raw = properties[layer.key+'Interval']?.value;
      if (raw === undefined) continue;
      const interval = String(raw) === 'startup' ? Infinity : Number(raw)*1000;
      if (!(interval >= 5000) || layer.interval === interval) continue;
      layer.interval = interval;
      if (!layer.controller) layer.due = layer.lastAttempt ? layer.lastAttempt + interval : 0;
    }
    const requestedScale = properties.poiStationAltitudeScale?.value;
    if (typeof requestedScale === 'number' && Number.isFinite(requestedScale)) altitudeScale = Math.max(1, Math.min(10, requestedScale));
    let hasSlotUpdate = false;
    for (const [i,key] of cityKeys.entries()) {
      const value = properties[key]?.value ?? properties[`city${i+1}`]?.value;
      if (typeof value !== 'string') continue;
      citySlots[i] = value.trim().slice(0,80);
      hasSlotUpdate = true;
    }
    // Keep slot boundaries: commas can be meaningful in a place name or a custom label.
    const nextSelection = Array.isArray(properties.cityList?.value) ? properties.cityList.value.slice(0,citySlotCount)
      : hasSlotUpdate ? citySlots.slice()
      : typeof properties.poiCities?.value === 'string' ? properties.poiCities.value.slice(0,citySlotCount*80) : citySelection;
    const changed = Array.isArray(nextSelection) && Array.isArray(citySelection)
      ? nextSelection.length!==citySelection.length || nextSelection.some((slot,i) => slot !== citySelection[i]) : nextSelection !== citySelection;
    if (changed) {
      citySelection = nextSelection;
      const clocks = layers[0];
      cancel(clocks);
      clocks.due = clocks.success = 0;
      clocks.error = false;
      clocks.points = resolvedClockPoints();
      const currentIds = new Set(clocks.points.map(point => point.id));
      // Keep old glyphs for their exit; interaction uses only current feed members.
      hitPoints = hitPoints.filter(row => row.layer !== clocks || currentIds.has(row.point.id));
    }
    { const v = Number(properties.poiLabelScale?.value); if (properties.poiLabelScale && Number.isFinite(v)) { labelScale = Math.max(.2, Math.min(10, v)); invalidateOverlay(); } }
    for (const layer of layers) {
      const color = hostColor(properties[layer.key+'Color']?.value);
      if (color) layer.color = color;
      const scaleValue = Number(properties[layer.key+'Scale']?.value);
      if (properties[layer.key+'Scale'] && Number.isFinite(scaleValue)) layer.scale = Math.max(.05, Math.min(20, scaleValue));
      const value = properties[layer.key]?.value;
      if (typeof value !== 'boolean') continue;
      if (value) selected.add(layer.key);
      else selected.delete(layer.key);
    }
    for(const key of Object.keys(frame)){
      const value=properties[key]?.value;
      if(Number.isFinite(value))frame[key]=key==='webcamWidth'?Math.max(180,Math.min(960,value)):Math.max(0,Math.min(100,value));
    }
    for(const key of Object.keys(sources))if(typeof properties[key]?.value==='boolean')sources[key]=properties[key].value;
    visibleCameras=root.EarthCameraList.current.points.filter(p=>sources[p.source]);
    if(!enabled||!selected.has('poiWebcams')||(requestedCamera&&!sources[requestedCamera.source]))closeWebcam();
    schedule();
    validateSelection();
    invalidateOverlay();
  }
  function clear() {
    closeWebcam();
    if (overlayFrame !== null) root.cancelAnimationFrame(overlayFrame);
    overlayFrame = null;
    markers.clear();
    canvas.hidden = true;
    legend.hidden = true;
    hitPoints = [];
    focused = null;
  }
  function invalidateOverlay() {
    if (overlayFrame !== null || !canPaint() || (!enabled && !markers.size)) return;
    overlayFrame = root.requestAnimationFrame(now=>{
      overlayFrame = null;
      if (canPaint()) paintOverlay(now);
    });
  }
  function formattedCityClock(point, now) {
    const clock = cityClock(point.timeZone, now);
    return clock ? `${clock.date} ${clock.time} · ${clock.offset}` : '';
  }
  function pointTitle(point) {
    return point.titleEn ? t(point.title,point.titleEn) : point.title;
  }
  function pointSubtitle(point) {
    if (point.stationSource) {
      const mode = point.positionModel === 'two-fix-approximation'
        ? t('短时轨道近似','Short-term orbit estimate') : t('最近位置','Latest fix');
      return [mode,t('离地 '+Math.round(point.altitudeKm)+' km',Math.round(point.altitudeKm)+' km altitude')].join(' · ');
    }
    const subtitle = point.subtitleEn ? t(point.subtitle,point.subtitleEn)
      : point.subtitle === '天气加载中' ? t('天气加载中','Loading weather') : point.subtitle;
    // Attribution belongs to About; retain scientific measurements in the callout.
    return String(subtitle || '').split(' · ').filter(part=>!/(?:NASA EONET|NASA FIRMS|NOAA-20|adsb\.fi|OurAirports|Open-Meteo|Where the ISS at\?|OrbitNight)/i.test(part)).join(' · ');
  }
  const rowId = ({point,layer}) => `${layer.id}:${point.id}`;
  function describe(row) {
    if (!row) return null;
    const {point,layer} = row;
    const text = [formattedCityClock(point,Date.now()),pointSubtitle(point)];
    if (layer.id === 'stations' && altitudeScale !== 1) text.push(t(`显示高度 ×${altitudeScale}`,`Display altitude ×${altitudeScale}`));
    if (Number.isFinite(point.time)) text.push(new Date(point.time).toLocaleString(locale()));
    if (layer.error) text.push(t('上次成功获取的数据','Last successfully fetched data'));
    return {id:rowId(row), lat:point.lat, lon:point.lon, altitudeKm:point.altitudeKm, title:[layerLabel(layer),pointTitle(point)].filter(Boolean).join(' · '), subtitle:text.filter(Boolean).join(' · ')};
  }
  function validateSelection() {
    if (focused && !selectedRow()){focused=null;invalidateOverlay();}
  }
  const card=document.getElementById('webcamCard');
  const sources={webcamSkyline:true,webcamHko:true,webcamCustom:true};
  let visibleCameras=[],  refreshTimer, deadline, requestedCamera=null, dueAt=0;
  const frame={webcamWidth:344,webcamX:98,webcamY:50};
  let cameraPoint=null, pendingImage=null, frameKey='', box=null;
  root.addEventListener('earth-webcams-loaded',()=>{
    visibleCameras=root.EarthCameraList.current.points.filter(p=>sources[p.source]);
    const previous=requestedCamera;
    if(previous){
      closeWebcam();
      const next=visibleCameras.find(p=>p.id===previous.id);
      if(next)showWebcam(next);
    }
    // Do not let removed locations remain clickable during a fade or reload.
    for(const [key,m] of markers)if(m.layer.id==='webcams')markers.delete(key);
    hitPoints=hitPoints.filter(row=>row.layer.id!=='webcams');lastList='';
    renderStatus();invalidateOverlay();
  });
  void root.EarthCameraList.reload();
  function cameraCredit(point){
    return point.source==='webcamHko'?t('香港天文台','Hong Kong Observatory'):
      point.source==='webcamCustom'?(point.credit||t('自定义摄像头','Custom webcam')):'@SkylineWebcams';
  }
  function cancelPhoto(){
    clearTimeout(refreshTimer);clearTimeout(deadline);
    if(pendingImage){pendingImage.onload=pendingImage.onerror=null;pendingImage.removeAttribute('src');pendingImage=null;}
  }
  function closeWebcam(){
    if(!requestedCamera)return;
    cancelPhoto();requestedCamera=cameraPoint=null;card.hidden=true;card.querySelector('img')?.remove();
    delete card.dataset.cam;delete card.dataset.line;invalidateOverlay();
  }
  function schedulePhoto(){
    clearTimeout(refreshTimer);
    if(!requestedCamera||pendingImage||!isForeground()||document.body.classList.contains('clean'))return;
    const delay=dueAt-Date.now();
    if(delay>0){refreshTimer=setTimeout(schedulePhoto,delay);return;}
    const point=requestedCamera, hko=point.source==='webcamHko',image=new Image();pendingImage=image;
    const now=Date.now();dueAt=now+(hko?300000:120000);
    image.referrerPolicy='no-referrer';image.alt=pointTitle(point);
    image.onload=()=>{
      if(pendingImage!==image)return;
      clearTimeout(deadline);pendingImage=null;cameraPoint=point;
      card.querySelector('img')?.remove();card.prepend(image);
      const coord=(v,a,b)=>Math.abs(v).toFixed(3)+'°'+(v<0?b:a);
      card.querySelector('span').textContent=coord(point.lat,'N','S')+'  '+coord(point.lon,'E','W');
      card.querySelector('b').textContent=cameraCredit(point);
      card.dataset.cam=point.id;frameKey='';card.hidden=false;invalidateOverlay();schedulePhoto();
    };
    image.onerror=()=>{
      if(pendingImage!==image)return;
      cancelPhoto();schedulePhoto();root.EarthEventFeed?.push('摄像头更新失败，稍后重试','Webcam update failed. Retrying later.');
    };
    deadline=setTimeout(image.onerror,20000);
    if(point.source==='webcamCustom'){image.src=point.url;return;}
    const url=hko?`https://www.hko.gov.hk/wxinfo/aws/hko_mica/${point.code.toLowerCase()}/latest_${point.code}.jpg`:`https://cdn.skylinewebcams.com/live${point.number}.webp`;
    image.src=url+'?v='+Math.floor(now/(hko?300000:120000));
  }
  function showWebcam(point){
    if(!point||!sources[point.source]||!selected.has('poiWebcams')||!enabled)return;
    if(requestedCamera?.id===point.id)return;
    closeWebcam();requestedCamera=point;dueAt=0;schedulePhoto();
  }
  new MutationObserver(schedulePhoto).observe(document.body,{attributes:true,attributeFilter:['class']});
  function drawWebcam(mapPoint,width,height){
    if(!cameraPoint||card.hidden)return;
    const key=[width,height,frame.webcamWidth,frame.webcamX,frame.webcamY].join('/');
    if(key!==frameKey){
      const w=Math.min(frame.webcamWidth,width-12,(height-12)*344/193),h=w*193/344;
      const x=6+(width-w-12)*frame.webcamX/100,y=6+(height-h-12)*frame.webcamY/100;
      box={x,y,w,h};frameKey=key;
      Object.assign(card.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
      root.EarthPost?.invalidateGeometry();
    }
    const actual=mapPoint(cameraPoint.lon,cameraPoint.lat);
    const marker=markers.get('webcams|'+cameraPoint.id);
    const pt=marker?.target?marker.xy:actual;
    const {x,y,w,h}=box;
    const visible=pt && actual && !document.body.classList.contains('clean') && pt[0]>=0 && pt[1]>=0 && pt[0]<=width && pt[1]<=height;
    const ex=visible?Math.max(x,Math.min(x+w,pt[0])):0,ey=visible?Math.max(y,Math.min(y+h,pt[1])):0;
    const line=!!visible && (ex!==pt[0]||ey!==pt[1]);
    if(card.dataset.line!==String(line))card.dataset.line=String(line);
    if(!line)return;
    context.save();context.globalAlpha=.85;context.beginPath();context.moveTo(...pt);context.lineTo(ex,ey);
    context.strokeStyle='#0009';context.lineWidth=2.5;context.stroke();context.strokeStyle='#fff';context.lineWidth=1;context.stroke();context.restore();
  }
  function selectRow(row) {
    if(row.layer.id==='webcams' && isActive()){focused=null;showWebcam(row.point);invalidateOverlay();return;}
    closeWebcam();
    if (pinned || !isActive()) return;
    const id = rowId(row);
    const current = hitPoints.find(hit => rowId(hit) === id);
    if (!current || !selected.has(current.layer.key) || id === focused) return;
    const switching = !!focused;
    focused = id;
    const {point,layer} = current;
    const zh = [layer.label, point.title].filter(Boolean).join(' · ');
    const en = [layerLabels[layer.id], point.titleEn || point.title].filter(Boolean).join(' · ');
    root.EarthEventFeed?.push(switching ? `已切换兴趣点：${zh}` : `已选中兴趣点：${zh}`,
      switching ? `Switched point of interest: ${en}` : `Selected point of interest: ${en}`);
    invalidateOverlay();
  }
  function clearSelection() {
    closeWebcam();
    if (!focused) return;
    focused = null;
    invalidateOverlay();
  }
  // v0.0.55：IconMind 线框图标（MIT，https://iconmind.dev），24×24 网格、圆头描边。
  const ICON_PATHS = {buoys:['M12 2V8M7 15L10 8H14L17 15Z','M3 18Q6 15 9 18T15 18T21 18'],metar:['M5 20V4L20 7V12L5 10M2 20H9'],satellites:['M8 9H16V15H8ZM2 7H6V17H2ZM18 7H22V17H18ZM12 15V20'],webcams:["M3 7H7L9 4H15L17 7H21V20H3Z","M8 13a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"],"storms": ["M10 12a2 2 0 1 0 4 0 2 2 0 1 0 -4 0", "M9 17A5 5 0 0 1 9 7", "M15 7a5 5 0 0 1 0 10", "M2 5h7", "M15 19h7"], "earthquakes": ["M2 10h4l3 -3 3 3 3 -3 3 3h4", "m8 17 4 4 4 -4", "M4 14h16"], "volcanoes": ["m4 20 7 -7h3l7 7Z", "m9 10 3 -3 3 3"], "fires": ["M12 2c2 4 6 6 6 11a6 6 0 1 1 -12 0c0 -4 3 -5 3 -8 1 1 3 1 3 -3"], "airports": ["M9 21V9h6v12", "m6 9 4.5 -4.5h3L18 9", "M3 21h18"], "clocks": ["M16.23 2.94a10 10 0 1 1 -8.46 0", "M12 6.5V12", "M12 12h4.5"]};
  const ICON_SIZE = {webcams:19,"storms": 22, "earthquakes": 16, "volcanoes": 16, "fires": 14, "airports": 14, "clocks": 13, "stations": 16, "lightning": 16};
  const iconCache = new Map();
  function iconPaths(id) {
    if (!iconCache.has(id)) iconCache.set(id, (ICON_PATHS[id] || []).map(d => new Path2D(d)));
    return iconCache.get(id);
  }
  function drawLineIcon(ctx, id, color, size) {
    const px = ICON_SIZE[id] || 14, k = px / 24;
    ctx.translate(-12 * k, -12 * k); ctx.scale(k, k);
    const width = 2 / Math.max(.6, Math.min(1.6, size));
    // 先描暗边保证在亮云上可读，再描主色。
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.lineWidth = width + 2.2;
    for (const p of iconPaths(id)) ctx.stroke(p);
    ctx.strokeStyle = color; ctx.lineWidth = width;
    for (const p of iconPaths(id)) ctx.stroke(p);
  }
  function drawIcon(ctx, id, x, y, color, size = 1, angle = 0, southern = false) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(size,size);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#101a26';
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.miterLimit = 2;
    if (ICON_PATHS[id]) {
      if (id === 'storms' && !southern) ctx.scale(-1,1); // North CCW, south CW (viewed from above; inward spiral). 
      drawLineIcon(ctx, id, color, size);
      ctx.restore(); return;
    }
    ctx.beginPath();
    switch (id) {
      case 'lightning':
        ctx.moveTo(1,-8); ctx.lineTo(-5,1); ctx.lineTo(0,1); ctx.lineTo(-1,8); ctx.lineTo(6,-2); ctx.lineTo(1,-2); ctx.closePath();
        break;
      case 'aircraft':
        if (!Number.isFinite(angle)) { ctx.arc(0,0,2.2,0,2*Math.PI); break; }
        ctx.rotate(angle);
        ctx.moveTo(0,-7); ctx.lineTo(5,5); ctx.lineTo(0,2); ctx.lineTo(-5,5); ctx.closePath();
        break;
      case 'storms': {
        // v0.0.52 气旋：发丝环 + 方位刻度 + 双螺旋臂 + 风眼。大小 1 = 旧版 4 倍。
        const k = 4, hair = 1/(k*size);
        ctx.scale(k,k);
        if (!southern) ctx.scale(-1,1); // Match the northern CCW convention of the line icon.
        const opacity = ctx.globalAlpha;
        ctx.strokeStyle = color; ctx.fillStyle = color;
        ctx.globalAlpha = opacity*.08; ctx.beginPath(); ctx.arc(0,0,8,0,2*Math.PI); ctx.fill();
        ctx.globalAlpha = opacity*.55; ctx.lineWidth = hair; ctx.beginPath(); ctx.arc(0,0,8,0,2*Math.PI); ctx.stroke();
        ctx.beginPath();
        for (let i=0; i<4; i++) { const t=i*Math.PI/2; ctx.moveTo(Math.cos(t)*8,Math.sin(t)*8); ctx.lineTo(Math.cos(t)*9.6,Math.sin(t)*9.6); }
        ctx.stroke();
        ctx.globalAlpha = opacity; ctx.lineWidth = hair*1.6;
        for (let arm=0; arm<2; arm++) {
          ctx.beginPath(); ctx.moveTo(1.6,0); ctx.bezierCurveTo(3.6,-3.9,6.6,-2.6,7.2,1.3); ctx.stroke();
          ctx.rotate(Math.PI);
        }
        ctx.lineWidth = hair*1.3; ctx.beginPath(); ctx.arc(0,0,1.2,0,2*Math.PI); ctx.stroke();
        ctx.fillStyle = '#f7fcff'; ctx.beginPath(); ctx.arc(0,0,.45,0,2*Math.PI); ctx.fill();
        ctx.restore(); return;
      }
      case 'volcanoes':
        ctx.moveTo(0,-5); ctx.lineTo(5,4); ctx.lineTo(-5,4); ctx.closePath();
        break;
      case 'airports':
        ctx.moveTo(0,-5); ctx.lineTo(5,0); ctx.lineTo(0,5); ctx.lineTo(-5,0); ctx.closePath();
        break;
      case 'stations':
        ctx.rect(-7,-2.5,4.5,5); ctx.rect(-2,-4,4,8); ctx.rect(2.5,-2.5,4.5,5);
        break;
      case 'earthquakes':
        ctx.arc(0,0,4.2,0,2*Math.PI);
        ctx.stroke(); ctx.strokeStyle = color; ctx.lineWidth = 1.7; ctx.stroke();
        ctx.beginPath(); ctx.arc(0,0,1.4,0,2*Math.PI); ctx.fill();
        ctx.restore(); return;
      default:
        ctx.arc(0,0,id==='fires'?2.4:3.2,0,2*Math.PI);
    }
    ctx.fill(); ctx.stroke(); ctx.restore();
  }

  function updateLegend() {
    const entries = layers.filter(layer => selected.has(layer.key));
    legend.hidden = !showLegend || status.hidden || !entries.length;
    const showOrbitNote = stationTrack && entries.some(layer=>layer.id === 'stations');
    const key = entries.map(layer => layer.id + layer.color + layerLabel(layer)).join('|') + `|${showOrbitNote}`;
    if (legend.hidden || key === legendKey) return;
    legendKey = key;
    legend.replaceChildren(...entries.map(layer => {
      const item = document.createElement('span');
      const icon = document.createElement('canvas');
      icon.width = icon.height = 36;
      icon.setAttribute('aria-hidden','true');
      const ctx = icon.getContext('2d');
      if (ctx) drawIcon(ctx,layer.id,18,18,layer.color,1.6);
      let label = layerLabel(layer);
      if (showOrbitNote && layer.id === 'stations') {
        label += t(' · 实线来向／虚线去向',' · Solid behind / dashed ahead');
        item.title = t('实线和虚线表示近似轨道的来向和去向；不是地面航迹。',
          'Solid and dashed indicate the incoming and onward sides of the estimated orbit, not a ground track.');
      }
      item.append(icon,document.createTextNode(label));
      return item;
    }));
  }

  function drawFocusedLabel(ctx, row, iconRadius, width, height) {
    const {point,layer,x,y} = row;
    const title = String(pointTitle(point) || '');
    if (!title) return null;
    const gap = Math.ceil(iconRadius + 6), margin = 3;
    const leftSpace = Math.floor(x-gap-margin), rightSpace = Math.floor(width-x-gap-margin);
    ctx.font = fontAt(500,11);
    const padding = Math.max(4,Math.round(5*labelScale));
    const wanted = Math.ceil(Math.min(180*labelScale,ctx.measureText(title).width+2*padding));
    const onLeft = rightSpace < wanted && leftSpace > rightSpace;
    const boxWidth = Math.min(wanted,onLeft ? leftSpace : rightSpace);
    const boxHeight = Math.max(12,Math.round(17*labelScale));
    if (boxWidth <= 2*padding+6 || boxHeight > height-2*margin) return null;
    const bx = onLeft ? Math.floor(x-gap)-boxWidth : Math.ceil(x+gap);
    const by = Math.round(Math.max(margin,Math.min(height-boxHeight-margin,y-boxHeight/2)));
    ctx.fillStyle = 'rgba(0,0,0,.65)';
    ctx.fillRect(bx,by,boxWidth,boxHeight);
    ctx.fillStyle = layer.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title,bx+padding,by+boxHeight/2,boxWidth-2*padding);
    return {left:bx,right:bx+boxWidth,top:by,bottom:by+boxHeight};
  }
  let labelScale = 1;
  const fontAt = (weight, px) => `${weight} ${Math.round(px*labelScale*10)/10}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
  let accentCache = '', accentAt = 0;
  // v0.0.52：城市标签的强调色跟随界面主题色。
  function accentColor() {
    const t = Date.now();
    if (!accentCache || t - accentAt > 1000) { accentAt = t; accentCache = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffb000'; }
    return accentCache;
  }
  const sideMs = 260;
  // marker.label = {alpha, side, t}: animated per marker inside the POI RAF only.
  function drawCityLabel(ctx, marker, base, tip, point, color, now, width, height, centerX, timestamp, duration, visible) {
    const clock = cityClock(point.timeZone,now);
    const time = clock?.time ?? '--:--';
    const dateAndZone = clock ? `${clock.date}  ${clock.offset}` : t('时区未知','Time zone unknown');
    const name = String(pointTitle(point) || '');
    const weather = point.weatherLabel || pointSubtitle(point)?.split(' · ').slice(0,2).join(' · ') || '';
    const S = labelScale, small = fontAt(500,10), big = fontAt(500,16), tiny = fontAt(400,9);
    ctx.font = big;
    const timeWidth = ctx.measureText(time).width;
    ctx.font = small;
    const nameWidth = ctx.measureText(name).width;
    ctx.font = tiny;
    const dateWidth = ctx.measureText(dateAndZone).width;
    const weatherWidth = ctx.measureText(weather).width;
    const boxWidth = Math.ceil(Math.min(250*S, width-6,
      Math.max(172*S, nameWidth+timeWidth+30*S, dateWidth+Math.min(weatherWidth,88*S)+30*S)));
    const boxHeight = Math.round(36*S);
    const wanted = cityLabelBox(tip,boxWidth,boxHeight,width,height,centerX).onLeft ? 1 : 0;
    const state = marker.label || (marker.label = {alpha:0, side:wanted, t:timestamp});
    const dt = timestamp - state.t; state.t = timestamp;
    state.side = approach(state.side,wanted,dt,duration ? sideMs : 0);
    state.alpha = approach(state.alpha,visible,dt,duration ? fadeMs : 0);
    const moving = state.side !== wanted || state.alpha !== visible;
    if (state.alpha <= 0) return {box:null, moving};
    const box = slideLabelBox(tip,boxWidth,boxHeight,width,height,state.side);
    // Whole CSS pixels (the backing store uses an integer-friendly DPR transform) keep text and hairlines crisp.
    const bx = Math.round(box.left), by = Math.round(box.top);
    ctx.save();
    const opacity = ctx.globalAlpha*state.alpha;
    ctx.globalAlpha = opacity;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.miterLimit = 2;
    ctx.beginPath(); ctx.moveTo(...base); ctx.lineTo(...tip); ctx.lineTo(box.jointX,box.jointY);
    ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.stroke();
    ctx.lineWidth = .8; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(bx,by,boxWidth,boxHeight);
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.strokeRect(bx+.5,by+.5,boxWidth-1,boxHeight-1);
    // Accent tick cross-fades between the two edges while the label slides.
    ctx.fillStyle = accentColor();
    const k = box.side;
    if (k < 1) { ctx.globalAlpha = opacity*(1-k); ctx.fillRect(bx,by,2,boxHeight); }
    if (k > 0) { ctx.globalAlpha = opacity*k; ctx.fillRect(bx+boxWidth-2,by,2,boxHeight); }
    ctx.globalAlpha = opacity;
    const pad = 9*S, left = bx+pad, right = bx+boxWidth-pad;
    const textWidth = Math.max(1,right-left);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right'; ctx.font = big; ctx.fillStyle = '#f6f6f2';
    ctx.fillText(time,right,by+17*S,textWidth);
    ctx.textAlign = 'left'; ctx.font = small; ctx.fillStyle = '#e7e7e2';
    const nameRoom = textWidth-timeWidth-9*S;
    if (nameRoom > 10*S) ctx.fillText(name,left,by+16*S,nameRoom);
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(left,by+21*S,textWidth,1);
    ctx.font = tiny; ctx.fillStyle = '#c5c5c0';
    ctx.fillText(dateAndZone,left,by+31*S,textWidth);
    const weatherRoom = textWidth-dateWidth-7*S;
    if (weather && weatherRoom >= 20*S) {
      ctx.textAlign = 'right'; ctx.fillStyle = accentColor();
      ctx.fillText(weather,right,by+31*S,weatherRoom);
    }
    ctx.restore();
    return {box: state.alpha > .5 ? box : null, moving};
  }

  let lastList = '';
  function draw(matrix,camera,rasterWidth,rasterHeight,viewMode,_sceneDraw,ready = true) {
    const wasActive = isActive();
    sceneReady = ready;
    earthView = viewMode === 'earth';
    if (!sceneReady || !earthView || !context) {
      pose = viewCenter = regionCenter = null;
      clear();
      if (wasActive) schedule();
      return;
    }
    pose = {matrix,camera,rasterWidth,rasterHeight};
    if ((enabled && updateRegion(centerOfView(matrix))) || wasActive !== isActive()) schedule();
    if (canPaint() && (enabled || markers.size || windOverlay)) paintOverlay(performance.now());
  }

  function updateMarkerPoint(marker, point, now) {
    const sampleAt = Number.isFinite(point.positionTime) ? point.positionTime : Number.isFinite(point.time) ? point.time : now;
    const previous = marker.point, elapsed = sampleAt-marker.sampleAt;
    if (previous && elapsed > 0 && (point.lon !== previous.lon || point.lat !== previous.lat)) {
      const lon = ((point.lon-previous.lon+540)%360)-180;
      marker.velocity = {lon:lon/elapsed,lat:(point.lat-previous.lat)/elapsed};
    }
    marker.point = point;
    marker.positionAt = now;
    marker.sampleAt = sampleAt;
  }
  function retiringPoint(marker, now) {
    const point = marker.point;
    if (!marker.velocity || !['aircraft','stations'].includes(marker.layer.id)) return point;
    const dt = Math.max(0,Math.min(fadeMs,now-marker.positionAt));
    return {...point,lon:((point.lon+marker.velocity.lon*dt+540)%360)-180,
      lat:Math.max(-90,Math.min(90,point.lat+marker.velocity.lat*dt))};
  }
  function markerEntries(mapPoint, width, height, now) {
    const occupied = new Set(), active = new Set(), clocks=[];
    const retainedLayers = new Set([...markers.values()].map(marker=>marker.layer));
    // Feed membership and render lifetime are separate: disabled moving markers
    // follow their current fix during the short exit without becoming selectable.
    for (const layer of layers) {
      const expires = expiry(layer), available = !(expires && now >= expires);
      const selectedLayer = enabled && selected.has(layer.key) && available;
      if (!selectedLayer && !retainedLayers.has(layer)) continue;
      const points = available ? layerPoints(layer,now) : [];
      if(layer.id==='webcams'){
        if(!selectedLayer)continue;
        const clockBoxes=hitPoints.filter(row=>row.layer.id==='clocks'&&row.labelBox).map(row=>row.labelBox);
        const candidates=[],placed=[],spacing=Math.max(16,(layer.scale||1)*20);
        for(const point of points){
          const pos=mapPoint(point.lon,point.lat);
          if(pos&&pos[0]>=0&&pos[0]<=width&&pos[1]>=0&&pos[1]<=height)candidates.push({point,pos});
        }
        root.EarthCameraList.choose(candidates,root.EarthCameraList.current,({point,pos})=>{
          // A city clock and the city's main camera often project onto the very same pixel.
          const clear=([x,y])=>x>=8&&x<=width-8&&y>=8&&y<=height-8&&
            !clocks.some(p=>Math.hypot(p[0]-x,p[1]-y)<spacing)&&
            !clockBoxes.some(b=>x>=b.left-11&&x<=b.right+11&&y>=b.top-11&&y<=b.bottom+11);
          let xy=pos;
          if(!clear(pos)){
            const d=Math.max(spacing+4,18*labelScale+15);
            xy=[[0,-d],[0,d],[d,0],[-d,0]].map(([dx,dy])=>[pos[0]+dx,pos[1]+dy]).find(clear);
            if(!xy)return false;
          }
          if(placed.some(p=>Math.hypot(p[0]-xy[0],p[1]-xy[1])<spacing))return false;
          const key='webcams|'+point.id,marker=markers.get(key)||{alpha:0,target:0,changedAt:0,from:0};
          updateMarkerPoint(marker,point,now);Object.assign(marker,{layer,radius:1,xy,anchor:xy!==pos?pos:null});
          markers.set(key,marker);placed.push(xy);active.add(key);occupied.add(`map:${Math.floor(xy[0]/14)}:${Math.floor(xy[1]/14)}`);return true;
        });
        continue;
      }
      const ordered = points.map(point=>({point,key:layer.id+'|'+point.id}));
      ordered.sort((a,b)=>Number(!!markers.get(b.key)?.target)-Number(!!markers.get(a.key)?.target));
      for (const {point,key} of ordered) {
        const existing = markers.get(key);
        if (existing) updateMarkerPoint(existing,point,now);
        if (!selectedLayer || layer.id==='stations' && windowObserverBlend>.02 && windowObserverId===layer.id+':'+point.id) continue;
        const radius = layer.id === 'stations' ? stationRadius(point.altitudeKm,altitudeScale) : layer.id==='satellites'?stationRadius(point.altitudeKm,1):1;
        if (!Number.isFinite(radius)) continue;
        const xy = mapPoint(point.lon,point.lat,radius);
        if (!xy || xy[0]<0 || xy[0]>width || xy[1]<0 || xy[1]>height) continue;
        const cell = (layer.id==='aircraft' ? 'air' : 'map')+':'+Math.floor(xy[0]/14)+':'+Math.floor(xy[1]/14);
        if (occupied.has(cell)) continue;
        if(layer.id==='clocks')clocks.push(xy);
        occupied.add(cell); active.add(key);
        const marker = existing || {alpha:0,target:0,changedAt:0,from:0};
        if (!existing) updateMarkerPoint(marker,point,now);
        Object.assign(marker,{layer,radius,xy}); markers.set(key,marker);
      }
    }
    return active;
  }
  function markerVisibility(point, radius, matrix, camera) {
    // Fade before the geometric horizon, never by drawing through Earth.
    const phi=point.lat*radians,lambda=point.lon*radians;
    const normal=[-Math.cos(phi)*Math.cos(lambda),Math.sin(phi),Math.cos(phi)*Math.sin(lambda)];
    const world=[0,3,6].map(i=>dot(normal,matrix.subarray(i,i+3))*radius);
    const cameraR2=dot(camera.origin,camera.origin);
    const horizon=radius>1 ? 1-Math.sqrt(Math.max(0,(cameraR2-1)*(radius*radius-1))) : 1.001;
    const margin=dot(world,camera.origin)-horizon;
    return easeInOut(margin/(.04*Math.sqrt(cameraR2)*radius || 1));
  }

  function depthOf(lon, lat, matrix, camera, radius = 1) {
    const phi = lat*radians, lambda = lon*radians;
    const a = [-Math.cos(phi)*Math.cos(lambda), Math.sin(phi), Math.cos(phi)*Math.sin(lambda)];
    const p = [0,1,2].map(k => dot(a, matrix.subarray(3*k,3*k+3))*radius);
    return dot(p.map((v,i) => v-camera.origin[i]), camera.forward);
  }
  let windowObserverId=null,windowObserverBlend=0;
  const orbitProjectionCache = new WeakMap();
  function drawStationTrack(orbit, color, width, height, aspect, now, opacity = 1) {
    if(opacity<=0)return;
    let entry = orbitProjectionCache.get(orbit);
    if (!entry || entry.pose !== pose || entry.width !== width || entry.height !== height || entry.scale !== altitudeScale ||
        now < entry.time || now > entry.validUntil) {
      const {matrix,camera} = pose;
      const paths = projectStationOrbit(orbit,now,matrix,camera,width,height,aspect,altitudeScale);
      const radius = stationRadius(orbit.altitudeKm,altitudeScale), distance = Math.hypot(...camera.origin)-radius;
      const screenScale = camera.screenScale ?? .82842712;
      // On a fixed camera, sidereal drift usually moves the loop far less than a
      // pixel per second. Bound reuse by projected motion; on close-ups use
      // a fresh frame when the camera is near/inside the orbital sphere.
      const displacementPerRadian = Math.max(width/(aspect*screenScale),height/screenScale) *
        (1+(screenScale*Math.hypot(aspect,.5))**2)*radius;
      const reuseMs = Math.min(250, .2*Math.max(0,distance)/(displacementPerRadian*(orbit.rotationRate+(orbit.phaseRate??0))));
      entry = {pose,width,height,scale:altitudeScale,time:now,validUntil:now+reuseMs,paths};
      orbitProjectionCache.set(orbit,entry);
    }
    if (!entry.paths.length) return;
    context.save();
    // v0.2.2：整圈连续过渡——卫星身后最亮，沿轨道向后逐渐淡出到前方，不再实线/虚线硬切换。
    context.lineWidth = 1.25;
    context.strokeStyle = color;
    context.setLineDash([]);
    for (const {points,phases,phaseNow} of entry.paths) {
      for (let i=1; i<points.length; i++) {
        const mid = (phases[i-1]+phases[i])*.5;
        const behind = phaseNow===null ? .5 : wrapAngle(phaseNow-mid)/fullTurn; // 0=刚经过，1=即将到达
        context.globalAlpha = (.08+.62*(1-behind)**1.5)*opacity;
        context.beginPath();
        context.moveTo(...points[i-1]);
        context.lineTo(...points[i]);
        context.stroke();
      }
    }
    context.restore();
  }
  function paintOverlay(timestamp) {
    const {matrix,camera,rasterWidth,rasterHeight} = pose;
    const {width,height} = surface.getBoundingClientRect();
    if (width<=12 || height<=40 || rasterWidth<=0 || rasterHeight<=0) return;
    const now = Date.now(), duration = fadeMs; // v0.0.52：不跟随系统减少动态效果
    canvas.hidden = false;
    // Full devicePixelRatio (capped at 2) so 1 CSS px text/hairlines map onto device pixels instead of 1.5x resampling.
    const ratio = Math.max(1,Math.min(root.devicePixelRatio || 1,2));
    const pixelsWide = Math.round(width*ratio), pixelsHigh = Math.round(height*ratio);
    if (canvas.width!==pixelsWide || canvas.height!==pixelsHigh) {canvas.width=pixelsWide;canvas.height=pixelsHigh;}
    context.setTransform(pixelsWide/width,0,0,pixelsHigh/height,0,0);
    context.lineJoin = 'round'; context.lineCap = 'round'; context.miterLimit = 2;
    context.shadowBlur = 0; context.shadowColor = 'transparent';
    context.globalAlpha = 1;
    context.clearRect(0,0,width,height);
    const aspect=rasterWidth/rasterHeight;
    const centerX=(camera.screenCenterX ?? (aspect>1.35?.53:.47))*width;
    const mapPoint = (lon,lat,radius=1,occlusion=true) => project(lon,lat,matrix,camera,width,height,aspect,radius,occlusion);
    const windowView=root.EarthPoiTour?.windowDiagnostics;
    windowObserverBlend=Math.max(0,Math.min(1,Number(root.earthLab?.state?.stationWindowBlend)||0));
    if(windowObserverBlend>0){if(windowView?.mode==='fly'&&windowView.target?.id?.startsWith('stations:'))windowObserverId=windowView.target.id;}else windowObserverId=null;
    if(enabled)root.EarthInfra?.draw(context,mapPoint,width,height,now,pose);
    if(windOverlay)root.EarthWind?.draw(context,mapPoint,width,height,now);
    if(enabled)root.SpaceOrbits.draw(context,mapPoint,width,height,now,focused);
    const active=markerEntries(mapPoint,width,height,now);
    drawWebcam(mapPoint,width,height);
    const stationLayer = layers.find(layer=>layer.id==='stations');
    const stationsActive = enabled && selected.has(stationLayer.key);
    let animating = stationsActive && stationMotion.isAnimating(now);
    if (stationsActive && stationTrack) {
      const observerOrbit=windowObserverId?stationMotion.track(windowObserverId.slice('stations:'.length),now):null;
      for (const orbit of stationMotion.tracks(now)) drawStationTrack(orbit,stationLayer.color,width,height,aspect,now,orbit===observerOrbit?1-Math.min(1,windowObserverBlend/.06):1);
    }
    hitPoints = [];
    let focusedLabel;
    const drawOrder = [...markers].map(entry => [entry, depthOf(entry[1].point.lon,entry[1].point.lat,matrix,camera,entry[1].radius||1)])
      .sort((a,b) => b[1]-a[1]).map(entry => entry[0]);
    for (const [key,marker] of drawOrder) {
      const {layer,radius} = marker;
      const point = retiringPoint(marker,now);
      const target = active.has(key) ? 1 : 0;
      const xy = target ? marker.xy : mapPoint(point.lon,point.lat,radius);
      // Occlusion completes the lifecycle without painting a marker behind Earth.
      const progress = duration ? Math.min(1,Math.max(0,(timestamp-marker.changedAt)/duration)) : 1;
      marker.alpha = marker.from+(marker.target-marker.from)*progress;
      if (marker.target !== target) {
        marker.from=marker.alpha;
        marker.target=target;
        marker.changedAt=timestamp;
      }
      if (!duration) marker.alpha=target;
      if (marker.alpha===0 && target===0) { markers.delete(key); continue; }
      if (marker.alpha!==target) animating=true;
      if (!xy) continue;
      const [x,y] = xy;
      const edge = Math.min(x,width-x,y,height-y);
      context.globalAlpha = marker.alpha*Math.max(0,Math.min(1,edge/10))*markerVisibility(point,radius,matrix,camera);
      const highlighted = (pinned || focused) === `${layer.id}:${point.id}` || !target && marker.highlighted;
      marker.highlighted = !!highlighted;
      if (highlighted && Array.isArray(point.track)) {
        context.beginPath();
        let previous = null;
        for (const segment of point.track.slice(0,100)) {
          const p = Array.isArray(segment) && segment.slice(0,2).every(Number.isFinite) ? mapPoint(segment[0],segment[1]) : null;
          if (p) previous ? context.lineTo(...p) : context.moveTo(...p);
          previous = p;
        }
        context.strokeStyle = layer.color;
        context.lineWidth = 1.5;
        context.stroke();
      }
      let angle = layer.id === 'aircraft' ? null : 0;
      if (layer.id === 'aircraft' && Number.isFinite(point.track)) {
        const tip = mapPoint(...bearingPoint(point.lon,point.lat,point.track),1,false);
        if (tip) angle = Math.atan2(tip[0]-x,y-tip[1]);
      }
      if (layer.id === 'stations') {
        const base = mapPoint(point.lon,point.lat);
        if (base) {
          context.beginPath(); context.moveTo(...base); context.lineTo(x,y);
          context.strokeStyle = layer.color; context.lineWidth = 1;
          context.stroke();
        }
      }
      if(target&&marker.anchor){
        context.beginPath();context.moveTo(...marker.anchor);context.lineTo(x,y);context.lineWidth=.75;context.strokeStyle=layer.color;context.stroke();
      }
      const iconScale = (highlighted?1.3:1)*(layer.scale||1)*(layer.id==='storms'?4:1);
      const iconRadius = (ICON_SIZE[layer.id]||14)*.6*iconScale;
      drawIcon(context,layer.id,x,y,layer.color,iconScale,angle,point.lat<0);
      const row = {point,layer,x,y,reach:Math.max(12,iconRadius)};
      if (layer.id === 'clocks' && (labels || marker.label?.alpha > 0)) {
        const tip = mapPoint(point.lon,point.lat,1.12,false) || xy;
        const visible = labels && target ? limbFade(point.lon,point.lat,matrix,camera) : 0;
        const drawn = drawCityLabel(context,marker,xy,tip,point,layer.color,now,width,height,centerX,timestamp,duration,
          duration ? visible : (visible > 0 ? 1 : 0));
        row.labelBox = drawn.box;
        if (drawn.moving) animating = true;
      } else if (labels && highlighted && context.globalAlpha > 0) {
        focusedLabel = {row,iconRadius,alpha:context.globalAlpha};
      }
      if (target && context.globalAlpha > .01) hitPoints.push(row);
    }
    // Draw the focused callout above markers and paths, and use that same rectangle for hit tests.
    if (focusedLabel) {
      const {row,iconRadius,alpha} = focusedLabel;
      context.save();
      context.globalAlpha = alpha;
      row.labelBox = drawFocusedLabel(context,row,iconRadius,width,height);
      context.restore();
    }
    context.globalAlpha = 1;
    if (!enabled && !markers.size && !windOverlay) clear();
    if (animating) invalidateOverlay();
    validateSelection();
    if (!list.open) return;
    const rows = hitPoints.slice(0,28);
    const key = JSON.stringify(rows.map(row=>[rowId(row),layerLabel(row.layer),pointTitle(row.point)]));
    if (key === lastList) return;
    lastList = key;
    const buttons = rows.map(row=>{
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${layerLabel(row.layer)} · ${pointTitle(row.point)}`;
      button.onclick = () => selectRow(row);
      return button;
    });
    document.getElementById('poiEntries').replaceChildren(...buttons);
  }
  // Resolve by feed identity rather than by projection, so a tour can describe a target before it comes into view.
  let pinned = null;
  function findPoint(id, now = Date.now()) {
    if (typeof id !== 'string') return null;
    const separator = id.indexOf(':');
    if (separator < 1) return null;
    const layer = layers.find(item => item.id === id.slice(0,separator));
    const expires = layer && expiry(layer);
    if (!enabled || !layer || !selected.has(layer.key) || expires && now >= expires) return null;
    const pointId = id.slice(separator+1);
    const point = layerPoints(layer,now).find(item => item.id === pointId);
    return point ? {point,layer} : null;
  }
  function detailsFor(id) {
    return describe(findPoint(id));
  }
  function selectedRow() {
    if (!focused || !enabled || !sceneReady || !earthView) return null;
    const row = findPoint(focused);
    return row && selected.has(row.layer.key) && hitPoints.some(hit => rowId(hit) === focused) ? row : null;
  }
  function selectedDetails() {
    return describe(selectedRow());
  }
  const localizedTarget = point => ({...point,title:pointTitle(point),subtitle:pointSubtitle(point)});
  function tourTargets() {
    if (!enabled) return [];
    const now = Date.now();
    const pick = id => {
      const layer = layers.find(layer=>layer.id===id), expires = expiry(layer);
      if (!selected.has(layer.key) || expires && now >= expires) return [];
      return layerPoints(layer,now).filter(point=>markers.get(`${layer.id}|${point.id}`)?.target !== 0).map(localizedTarget);
    };
    return tourTargetsFrom({clocks:pick('clocks'),storms:pick('storms'),stations:pick('stations')},point=>formattedCityClock(point,now));
  }
  function tourTargetPosition(id, leadSeconds = 0) {
    const parsed = parseTourId(id);
    if (!parsed) return null;
    const {layer,pointId} = parsed;
    const now = Date.now();
    const current = findPoint(id,now);
    const point = current && (layer === 'stations' ? stationMotion.position(pointId,now,leadSeconds) : current.point);
    if (!point) return null;
    const [target] = tourTargetsFrom({[layer]:[localizedTarget(point)]},p=>formattedCityClock(p,now));
    return layer === 'stations' ? {...target, positionTime:point.positionTime, positionModel:point.positionModel} : target;
  }
  function setTourTarget(id) {
    if (id != null && !parseTourId(id)) return false;
    pinned = id ?? null;
    focused = null;
    invalidateOverlay();
    return !pinned || !!findPoint(pinned);
  }
  let pointer = null;
  surface.addEventListener('pointerdown', e => {pointer = [e.clientX,e.clientY];});
  // Shared hit logic: a label box wins outright, otherwise the nearest marker within 12 CSS px.
  function hitRow(clientX, clientY) {
    if (!isActive() || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
    const rect = surface.getBoundingClientRect();
    const x = clientX-rect.left, y = clientY-rect.top;
    // Labels are drawn over their markers; the focused callout is drawn last.
    const inLabel = row => {
      const box = row.labelBox;
      return box && x>=box.left && x<=box.right && y>=box.top && y<=box.bottom;
    };
    const rows = hitPoints.filter(row=>findPoint(rowId(row)) && markers.get(`${row.layer.id}|${row.point.id}`)?.target === 1);
    const focusedHit = rows.find(row => rowId(row) === (pinned || focused) && inLabel(row));
    if (focusedHit) return focusedHit;
    let best = null, distance = 1;
    for (const row of rows) {
      const candidate = inLabel(row) ? 0 : Math.hypot(row.x-x,row.y-y)/row.reach;
      if (candidate <= distance) {distance = candidate;best = row;}
    }
    return best;
  }
  function pickGlobe(clientX, clientY) {
    if (!pose) return null;
    const {matrix,camera,rasterWidth,rasterHeight} = pose, rect = surface.getBoundingClientRect();
    const W = rect.width, H = rect.height, aspect = rasterWidth/rasterHeight;
    const s = camera.screenScale ?? .82842712, cx = camera.screenCenterX ?? (aspect > 1.35 ? .53 : .47);
    const u = (clientX-rect.left-cx*W)*aspect*s/W, v = (H/2-(clientY-rect.top))*s/H;
    const d = [0,1,2].map(i => camera.forward[i]+camera.right[i]*u+camera.up[i]*v), o = camera.origin;
    const A = dot(d,d), B = 2*dot(o,d), C = dot(o,o)-1, disc = B*B-4*A*C;
    if (disc < 0) return null;
    const t = (-B-Math.sqrt(disc))/(2*A); if (!(t > 0)) return null;
    const n = o.map((value,i) => value+t*d[i]);
    const g = [0,1,2].map(j => n[0]*matrix[j]+n[1]*matrix[3+j]+n[2]*matrix[6+j]);
    return {lat: Math.asin(Math.max(-1,Math.min(1,g[1])))/radians, lon: Math.atan2(g[2],-g[0])/radians};
  }
  // id uses the tourTargets format `${layer}:${pointId}`.
  function hitTest(clientX, clientY) {
    const row = hitRow(clientX, clientY);
    return row ? {id:`${row.layer.id}:${row.point.id}`, layer:row.layer.id, lon:row.point.lon, lat:row.point.lat, title:pointTitle(row.point) || ''} : null;
  }
  surface.addEventListener('click', e => {
    if (!pointer || Math.hypot(pointer[0]-e.clientX,pointer[1]-e.clientY)>7 || !isActive()) return;
    const best = hitRow(e.clientX, e.clientY);
    if(best?.layer.id==='webcams'){selectRow(best);return;}
    if (pinned) return; // a tour or camera focus owns the selected target while pinned
    if (best) selectRow(best);
    else clearSelection();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented) clearSelection();
  });
  list.addEventListener('toggle', () => {if (list.open) invalidateOverlay();});
  function activityChanged() {
    root.SpaceOrbits.setPaused(!enabled||!isForeground());
    if(!isForeground()){if(pendingImage)dueAt=0;cancelPhoto();}else schedulePhoto();
    if (!canPaint() && overlayFrame !== null) {
      root.cancelAnimationFrame(overlayFrame);
      overlayFrame = null;
    }
    schedule();
    invalidateOverlay();
  }
  document.addEventListener('visibilitychange', activityChanged);
  reducedMotion?.addEventListener?.('change', invalidateOverlay);
  root.addEventListener('earth-language-change', () => {
    if(cameraPoint){card.querySelector('img').alt=pointTitle(cameraPoint);card.querySelector('b').textContent=cameraCredit(cameraPoint);}
    updateLegend();
    renderStatus();
    invalidateOverlay();
  });
  root.EarthPoi = {apply,draw,layerStatus,refreshEnabled,tourTargets,tourTargetPosition,setTourTarget,hitTest,pickGlobe,selectedDetails,detailsFor,clearSelection,get tourTarget(){return pinned;},
    get altitudeScale(){return altitudeScale;},
    get visibleMarkers(){return hitPoints.map(({point,layer,x,y,labelBox})=>({id:point.id,layer:layer.id,x,y,altitudeKm:point.altitudeKm,track:point.track,hasLabel:!!labelBox}));},setPaused(value){paused=!!value;activityChanged();}};
})(typeof window === 'object' ? window : globalThis);
