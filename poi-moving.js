'use strict';

(() => {
  const ADSB_FEED = 'https://opendata.adsb.fi/api/v3';
  const ISS_FEED = 'https://api.wheretheiss.at/v1/satellites/25544';
  const ORBIT_FEED = 'https://orbitnight.com/api/v1/satellites';
  const RADIUS_NM = 250;
  const POSITION_MAX_AGE_MS = 60_000;
  const CLOCK_SKEW_MS = 5_000;
  const radians = Math.PI / 180;
  const i18n = typeof window !== 'undefined' ? window.earthI18n : null;
  const localError = (Type, zh, en) => i18n?.localError ? i18n.localError(Type, zh, en) : new Type(zh);

  function validLocation(lat, lon) {
    return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180;
  }

  function positionAge(time, now) {
    const age = now - time;
    if (!Number.isFinite(age) || age < -CLOCK_SKEW_MS || age > POSITION_MAX_AGE_MS) return null;
    return Math.max(0, age);
  }

  function distanceNm(lat, lon, center) {
    const dLat = (lat - center.lat) * radians;
    const dLon = (lon - center.lon) * radians;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(center.lat * radians) * Math.cos(lat * radians) * Math.sin(dLon / 2) ** 2;
    return 3440.065 * 2 * Math.asin(Math.sqrt(Math.min(h, 1)));
  }

  async function fetchJson(url, source, signal) {
    const timeout = AbortSignal.timeout(10_000);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await fetch(url, {signal:requestSignal, credentials:'omit', mode:'cors'});
    if (!response.ok) throw new Error(`${source} HTTP ${response.status}`);
    return response.json();
  }

  async function aircraft(signal, center) {
    if (!validLocation(center?.lat, center?.lon)) throw localError(TypeError, '飞机图层需要有效的中心经纬度', 'The aircraft layer needs a valid centre latitude and longitude');
    const query = {lat: Number(center.lat.toFixed(4)), lon: Number(center.lon.toFixed(4))};
    const url = `${ADSB_FEED}/lat/${query.lat}/lon/${query.lon}/dist/${RADIUS_NM}`;
    const data = await fetchJson(url, 'adsb.fi', signal);
    if (!Array.isArray(data?.ac) || !Number.isFinite(data.now)) throw localError(Error, 'adsb.fi 响应缺少飞机数组或服务器时间', 'adsb.fi response lacks the aircraft list or server time');
    const now = Date.now();
    if (positionAge(data.now, now) === null) throw localError(Error, 'adsb.fi 响应时间已过期', 'adsb.fi response time has expired');
    const points = new Map();
    for (const row of data.ac) {
      if (!row || !validLocation(row.lat, row.lon) || row.alt_baro === 'ground') continue;
      if (!Number.isFinite(row.seen_pos) || row.seen_pos < 0 || distanceNm(row.lat, row.lon, query) > RADIUS_NM) continue;
      const time = Math.round(data.now - row.seen_pos * 1000);
      if (positionAge(time, now) === null) continue;
      const hex = typeof row.hex === 'string' ? row.hex.trim().toLowerCase() : '';
      if (!/^~?[0-9a-f]{6}$/.test(hex)) continue;
      const altitude = Number.isFinite(row.alt_baro) ? row.alt_baro : row.alt_geom;
      const speed = Number.isFinite(row.gs) && row.gs >= 0 ? row.gs : null;
      if (!Number.isFinite(altitude) || (altitude < 1000 && (speed === null || speed < 100))) continue;
      const id = `aircraft-${hex}`;
      if (points.has(id) && points.get(id).time >= time) continue;
      const flight = typeof row.flight === 'string' ? row.flight.trim() : '';
      const registration = typeof row.r === 'string' ? row.r.trim() : '';
      const title = (flight || registration || hex.toUpperCase()).slice(0, 24);
      const details = [`${Math.round(altitude)} ft${Number.isFinite(row.alt_baro) ? '' : '（几何高度）'}`];
      if (speed !== null) details.push(`${Math.round(speed)} kt`);
      details.push('adsb.fi');
      const subtitleEn = details.map(text => text.replace('（几何高度）', ' (geometric altitude)')).join(' · ');
      const point = {id, lon:row.lon, lat:row.lat, title, subtitle:details.join(' · '), subtitleEn, time};
      const bearing = [row.track, row.true_heading].find(value => Number.isFinite(value) && value >= 0 && value <= 360);
      if (bearing !== undefined) point.track = bearing % 360;
      points.set(id, point);
    }
    return [...points.values()];
  }

  function stationPoint(id, title, titleEn, data, source, model, time, altitude) {
    const age = positionAge(time, Date.now());
    if (!validLocation(data?.latitude, data?.longitude) || age === null || !Number.isFinite(altitude) || altitude <= 0 || altitude > 3000) throw localError(Error, `${source} 的空间站位置、高度或时标无效`, `${source} returned an invalid station position, altitude or timestamp`);
    const details = [source === 'OrbitNight' ? 'OrbitNight · SGP4 推算' : 'Where the ISS at? · 当前轨道位置'];
    details.push(`离地 ${Math.round(altitude)} km`);
    details.push(`位置时标 ${Math.floor(age / 1000)} 秒前`);
    const subtitleEn = [source === 'OrbitNight' ? 'OrbitNight · SGP4 propagation' : 'Where the ISS at? · Current orbital position', `${Math.round(altitude)} km altitude`, `Position timestamp ${Math.floor(age / 1000)} s ago`].join(' · ');
    return {id:`station-${id}`, lon:data.longitude, lat:data.latitude, title, titleEn, subtitle:details.join(' · '), subtitleEn, time, altitudeKm:altitude,
      stationSource:source, stationSourceModel:model};
  }

  async function orbitStation(id, title, titleEn, signal) {
    const data = await fetchJson(`${ORBIT_FEED}/${id}/position`, 'OrbitNight', signal);
    if (String(data?.noradId) !== id) throw localError(Error, 'OrbitNight 返回了不同的 NORAD 编号', 'OrbitNight returned a different NORAD number');
    return stationPoint(id, title, titleEn, data, 'OrbitNight', 'sgp4', Date.parse(data.timestamp), data.altitudeKm);
  }

  async function iss(signal) {
    try {
      const data = await fetchJson(ISS_FEED, 'Where the ISS at?', signal);
      if (String(data?.id) !== '25544' || !Number.isFinite(data.timestamp)) throw localError(Error, 'ISS 应答的编号或时间无效', 'ISS response has an invalid ID or time');
      return stationPoint('25544', '国际空间站 ISS', 'International Space Station (ISS)', data, 'Where the ISS at?', 'feed', data.timestamp * 1000, data.altitude);
    } catch (error) {
      if (signal?.aborted) throw error;
      return orbitStation('25544', '国际空间站 ISS', 'International Space Station (ISS)', signal);
    }
  }

  async function stations(signal) {
    const settled = await Promise.allSettled([iss(signal), orbitStation('48274', '天宫空间站', 'Tiangong Space Station', signal)]);
    signal?.throwIfAborted();
    const points = settled.flatMap(item => item.status === 'fulfilled' ? [item.value] : []);
    if (points.length === 0) {
      const errors = settled.map(item => item.reason);
      throw new AggregateError(errors, errors.map(error => error.message).join('；'));
    }
    return points;
  }

  // Local, short-horizon approximation, not SGP4: fit a circular arc using two
  // timestamped positions in an inertial frame, then put Earth rotation back.
  // Never extrapolate from an unvalidated pair or extend a fix's expiry on a poll failure.
  const stationPredictionMs = 120_000;
  const stationPairMaxMs = 135_000;
  const stationCorrectionMs = 1800;
  const earthRotation = 7.292115e-5; // rad/s
  const earthRadiusKm = 6371;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const toVector = (lon,lat) => [Math.cos(lat*radians)*Math.cos(lon*radians), Math.cos(lat*radians)*Math.sin(lon*radians), Math.sin(lat*radians)];
  const rotateZ = ([x,y,z],theta) => [Math.cos(theta)*x-Math.sin(theta)*y, Math.sin(theta)*x+Math.cos(theta)*y,z];
  const normalize = v => { const length = Math.hypot(...v); return length > 1e-9 ? v.map(x=>x/length) : null; };
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

  function fitStationArc(previous, latest) {
    const gap = latest.time - previous.time;
    if (gap < 2000 || gap > stationPairMaxMs) return null;
    const seconds = gap / 1000;
    const a = rotateZ(previous.vector, -earthRotation*seconds);
    const b = latest.vector;
    const cosine = clamp(dot(a,b),-1,1);
    const angle = Math.acos(cosine);
    const omega = angle / seconds;
    const speedKmS = (earthRadiusKm+(previous.altitudeKm+latest.altitudeKm)/2)*omega;
    const altitudeRate = (latest.altitudeKm-previous.altitudeKm)/seconds;
    if (!(speedKmS >= 6.5 && speedKmS <= 8.7) || Math.abs(altitudeRate) > .3) return null;
    const tangent = normalize(b.map((v,i)=>v*cosine-a[i]));
    return tangent ? {omega, tangent, altitudeRate, start:previous.time} : null;
  }

  function buildStationOrbit(latest, arc) {
    // Freeze the altitudes to the latest fix for the circular approximation.
    // The axes are inertial, using an Earth-aligned coordinate basis at the fix epoch.
    const normal = normalize(cross(latest.vector,arc.tangent));
    // Use a stable phase anchor (the ascending node for inclined orbits), not
    // the moving fix, so a new fix on the same plane doesn't shift the dashes.
    const u = Math.abs(normal[2]) < .95 ? normalize([-normal[1],normal[0],0])
      : normalize([1-normal[0]*normal[0],-normal[0]*normal[1],-normal[0]*normal[2]]);
    const v = cross(normal,u), phase = Math.atan2(dot(latest.vector,v),dot(latest.vector,u));
    return {u,v,altitudeKm:latest.altitudeKm,periodSeconds:2*Math.PI/arc.omega,
      phaseAt:now=>phase+(now-latest.time)*arc.omega/1000,phaseRate:arc.omega/1000,
      rotationRate:earthRotation/1000,rotationAt:now=>-earthRotation*(now-latest.time)/1000};
  }

  function estimateStation(latest, arc, at) {
    if (!arc) return {vector:latest.vector, altitudeKm:latest.altitudeKm, positionTime:latest.time};
    const positionTime = clamp(at,arc.start,latest.time+stationPredictionMs);
    const dt = (positionTime-latest.time)/1000;
    if (!dt) return {vector:latest.vector,altitudeKm:latest.altitudeKm,positionTime};
    const theta = dt * arc.omega;
    const v = latest.vector.map((x,i)=>x*Math.cos(theta)+arc.tangent[i]*Math.sin(theta));
    return {vector:rotateZ(v,-earthRotation*dt),altitudeKm:clamp(latest.altitudeKm+arc.altitudeRate*dt,1,3000),positionTime};
  }

  function createStationTrajectories() {
    const records = new Map();
    const expiry = row => row.latest.time + (row.arc ? stationPredictionMs : POSITION_MAX_AGE_MS);
    function location(row, now, at) {
      const next = estimateStation(row.latest,row.arc,at);
      const blend = row.transition && clamp((now-row.transition.time)/stationCorrectionMs,0,1);
      if (row.transition && blend < 1) {
        const p = row.transition;
        const prior = estimateStation(p.latest,p.arc,at);
        // The original correction may still be active after a burst of feed responses.
        const k = blend*blend*(3-2*blend);
        const offset = p.offset;
        next.vector = normalize(next.vector.map((x,i)=>k*x+(1-k)*(prior.vector[i]+offset.vector[i]))) || next.vector;
        next.altitudeKm = k*next.altitudeKm+(1-k)*(prior.altitudeKm+offset.altitudeKm);
      }
      return next;
    }
    function sample(row, now, at) {
      const {vector:[x,y,z], altitudeKm, positionTime} = location(row,now,at);
      const {vector, ...fix} = row.latest;
      return {...fix, lon:Math.atan2(y,x)/radians, lat:Math.atan2(z,Math.hypot(x,y))/radians, altitudeKm, positionTime,
        positionModel:row.arc ? 'two-fix-approximation' : 'latest-fix'};
    }
    function update(points, now = Date.now()) {
      const accepted = new Set();
      for (const p of points) {
        if (!p || typeof p.id !== 'string' || !validLocation(p.lat,p.lon) || positionAge(p.time,now) === null ||
            !Number.isFinite(p.altitudeKm) || p.altitudeKm <= 0 || p.altitudeKm > 3000) continue;
        const prior = records.get(p.id);
        if (prior && p.time <= prior.latest.time) continue;
        const latest = {...p,vector:toVector(p.lon,p.lat)};
        const arc = prior ? fitStationArc(prior.latest,latest) : null;
        // A bad fix inside the fit window must not corrupt a working fit. After an
        // extended gap we can reacquire at the next fresh fix without inventing a velocity.
        if (prior && !arc && p.time-prior.latest.time <= stationPairMaxMs) {
          if (prior.arc || p.time-prior.latest.time < 2000) continue;
          // Keep the newest useful seed if no reliable trajectory exists yet.
        }
        let transition = null;
        if (prior && now < expiry(prior)) {
          const shown = location(prior,now,now);
          const baseline = estimateStation(prior.latest,prior.arc,now);
          transition = {time:now,latest:prior.latest,arc:prior.arc,offset:{
            vector:shown.vector.map((x,i)=>x-baseline.vector[i]),altitudeKm:shown.altitudeKm-baseline.altitudeKm}};
        }
          records.set(latest.id,{latest,arc,transition,orbit:null});
        accepted.add(latest.id);
      }
      return accepted;
    }
    function position(id, now = Date.now(), leadSeconds = 0) {
      const row = records.get(id);
      if (!row || !Number.isFinite(now) || now >= expiry(row) || now < row.latest.time-CLOCK_SKEW_MS) return null;
      const lead = Number.isFinite(leadSeconds) ? clamp(leadSeconds,0,stationPredictionMs/1000) : 0;
      return sample(row,now,now+lead*1000);
    }
    function positions(now) { return [...records.keys()].map(id=>position(id,now)).filter(Boolean); }
    function track(id, now = Date.now()) {
      const row = records.get(id);
      if (!row?.arc || !Number.isFinite(now) || now >= expiry(row) || now < row.latest.time-CLOCK_SKEW_MS) return null;
      // Rotate the entire closed orbit into the *same* current Earth-fixed frame.
      // Rotating each sample at its own predicted time would make a ground track,
      // which does not close after one revolution because the Earth has turned.
      return row.orbit ??= buildStationOrbit(row.latest,row.arc);
    }
    function* tracks(now = Date.now()) {
      for (const id of records.keys()) {
        const orbit = track(id,now);
        if (orbit) yield orbit;
      }
    }
    function nextExpiry(now) {
      let next = Infinity;
      for (const row of records.values()) if (expiry(row) > now) next = Math.min(next,expiry(row));
      return next;
    }
    function isAnimating(now) {
      for (const row of records.values()) if (now < expiry(row) && (row.arc || row.transition && now < row.transition.time+stationCorrectionMs)) return true;
      return false;
    }
    return {update,position,positions,track,tracks,nextExpiry,isAnimating};
  }

  function aircraftCacheTtl(intervalMs) {
    return Math.max(75_000, intervalMs + 30_000);
  }

  function visibleAircraft(points, center, now, intervalMs, limit = 70) {
    if (!validLocation(center?.lat, center?.lon)) return [];
    const ttl = aircraftCacheTtl(intervalMs);
    return points.filter(point => {
      const age = now - point.time;
      return Number.isFinite(age) && age >= -CLOCK_SKEW_MS && age < ttl;
    }).map(point => ({point, distance:distanceNm(point.lat, point.lon, center)}))
      .filter(({distance}) => distance <= RADIUS_NM)
      .sort((a,b) => a.distance - b.distance || a.point.id.localeCompare(b.point.id))
      .slice(0, limit)
      .map(({point}) => point);
  }

  function mergeAircraft(previous, incoming, center, now, intervalMs) {
    const byId=new Map(previous.map(point => [point.id,point]));
    for (const point of incoming) {
      if (!Number.isFinite(point.time)) continue;
      const prior=byId.get(point.id);
      if (!prior || point.time >= prior.time) byId.set(point.id,point);
    }
    return visibleAircraft([...byId.values()],center,now,intervalMs,256);
  }

  const api = {aircraft, stations, createStationTrajectories, aircraftCacheTtl, visibleAircraft, mergeAircraft, radiusNm: RADIUS_NM};
  if (typeof window !== 'undefined') window.EarthPoiMoving = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
