/* Public event feeds for Earth Now. Render titles and subtitles with textContent. */
(() => {
  'use strict';

  const USGS = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson';
  const EONET = 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&category=severeStorms,volcanoes&limit=300';
  const DAY_MS = 86400000;
  const eonetInFlight = new Map();

  async function request(url, signal, type = 'json') {
    const response = await fetch(url, { mode: 'cors', credentials: 'omit', signal });
    if (!response.ok) throw Error(`${new URL(url).hostname} HTTP ${response.status}`);
    return type === 'json' ? response.json() : response.text();
  }

  function list(value, feed) {
    if (!Array.isArray(value)) throw Error(`${feed} returned an invalid event list`);
    return value;
  }

  function label(value, fallback = '') {
    return (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f<>\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) : '') || fallback;
  }

  function point(coordinates) {
    if (!Array.isArray(coordinates)) return null;
    const [lon, lat] = coordinates;
    return Number.isFinite(lon) && Math.abs(lon) <= 180 && Number.isFinite(lat) && Math.abs(lat) <= 90 ? { lon, lat } : null;
  }

  function sortByTime(a, b) {
    return (b.time ?? 0) - (a.time ?? 0);
  }

  async function earthquakes(signal) {
    const payload = await request(USGS, signal);
    const results = new Map();
    for (const feature of list(payload?.features, 'USGS')) {
      const id = label(feature?.id);
      const location = feature?.geometry?.type === 'Point' && point(feature.geometry.coordinates);
      if (!id || !location || results.has(id)) continue;
      const { mag, place, title, time } = feature.properties || {};
      const depth = feature.geometry.coordinates[2];
      const details = [Number.isFinite(mag) ? `M${mag.toFixed(1)}` : '', Number.isFinite(depth) ? `深度 ${depth.toFixed(1)} km` : '', 'USGS'];
      const displayTitle = label(place, label(title));
      const subtitleEn = details.map(text => text.replace(/^深度 /, 'Depth ')).filter(Boolean).join(' · ');
      const item = { id: `usgs:${id}`, ...location, title: displayTitle || '地震', titleEn: displayTitle || 'Earthquake', subtitle: details.filter(Boolean).join(' · '), subtitleEn };
      if (Number.isFinite(time)) item.time = time;
      results.set(id, item);
    }
    return [...results.values()].sort(sortByTime);
  }

  function eonet(signal) {
    if (!eonetInFlight.has(signal)) {
      const inflight = request(EONET, signal).then(payload => list(payload?.events, 'NASA EONET'))
        .finally(() => eonetInFlight.delete(signal));
      eonetInFlight.set(signal, inflight);
    }
    return eonetInFlight.get(signal);
  }

  function eventPoints(event) {
    const points = [];
    if (!Array.isArray(event.geometry)) return points;
    for (const geometry of event.geometry) {
      if (geometry?.type !== 'Point') continue;
      const location = point(geometry.coordinates);
      const time = typeof geometry.date === 'string' ? Date.parse(geometry.date) : NaN;
      if (location && Number.isFinite(time)) points.push({ ...location, time, wind: windInKnots(geometry) });
    }
    return points.sort((a, b) => a.time - b.time);
  }

  function windInKnots(geometry) {
    const magnitude = geometry.magnitudeValue;
    if (!Number.isFinite(magnitude) || magnitude <= 0 || typeof geometry.magnitudeUnit !== 'string') return undefined;
    const unit = geometry.magnitudeUnit.trim().toLowerCase();
    if (/^(?:kt|kts|knots?)$/.test(unit)) return Math.round(magnitude);
    if (/^(?:km\/h|km\/hr|kph|kmh)$/.test(unit)) return Math.round(magnitude / 1.852);
    if (/^(?:mph|mi\/h)$/.test(unit)) return Math.round(magnitude / 1.15078);
    if (/^(?:m\/s|mps)$/.test(unit)) return Math.round(magnitude * 1.94384);
    return undefined;
  }

  async function volcanoes(signal) {
    return eventList(signal, 'volcanoes');
  }

  async function storms(signal) {
    return eventList(signal, 'severeStorms');
  }

  async function eventList(signal, category) {
    const results = new Map();
    const storm = category === 'severeStorms';
    const earliestStorm = Date.now() - 4 * DAY_MS;
    for (const event of await eonet(signal)) {
      const id = label(event?.id);
      if (!id || event.closed || results.has(id) || !Array.isArray(event.categories) || !event.categories.some(entry => entry?.id === category)) continue;
      const points = eventPoints(event);
      const latest = points.at(-1);
      if (!latest) continue;
      const title = label(event.title, storm ? '热带风暴' : '火山事件');
      if (storm && (latest.time < earliestStorm || (!/typhoon|hurricane|cyclone|tropical|台风|飓风|热带/i.test(title) && !points.some(p => p.wind !== undefined)))) continue;
      const { lon, lat, time, wind } = latest;
      const subtitle = storm ? `${wind === undefined ? '观测轨迹' : `风速 ${wind} kt · 观测轨迹`} · NASA EONET` : '开放火山事件 · NASA EONET';
      const subtitleEn = storm ? `${wind === undefined ? 'Observed track' : `Wind ${wind} kt · Observed track`} · NASA EONET` : 'Open volcanic event · NASA EONET';
      const titleEn = label(event.title, storm ? 'Tropical storm' : 'Volcanic event');
      const item = { id: `eonet:${id}`, lon, lat, title, titleEn, subtitle, subtitleEn, time };
      if (storm) item.track = points.map(p => [p.lon, p.lat]);
      results.set(id, item);
    }
    return [...results.values()].sort(sortByTime);
  }

  function fires(signal) {
    return new Promise((resolve,reject)=>{
      signal.throwIfAborted();
      const worker=new Worker('fire-worker.js');
      function finish(error,points){
        worker.terminate();signal.removeEventListener('abort',abort);
        if(error)reject(error);else resolve(points);
      }
      const abort=()=>finish(signal.reason||Error('Cancelled'));
      signal.addEventListener('abort',abort,{once:true});
      worker.onmessage=({data})=>finish(data.error?Error(data.error):null,data.points);
      worker.onerror=e=>finish(Error(e.message||'Fire data unavailable'));
      worker.postMessage('start');
    });
  }
  const feeds = Object.freeze({ earthquakes, volcanoes, storms, fires });
  if (typeof window !== 'undefined') window.EarthPoiEvents = feeds;
  if (typeof module !== 'undefined' && module.exports) module.exports = feeds;
})();
