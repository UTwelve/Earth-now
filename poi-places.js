// Weather: https://open-meteo.com/en/terms (CC BY 4.0 data, free API for non-commercial use).
// Airports: https://ourairports.com/data/ (public-domain snapshot, 2026-11-24).
// City coordinates are approximate city centers.
(function initEarthPoiPlaces(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EarthPoiPlaces = factory();
})(typeof window !== 'undefined' ? window : globalThis, function createEarthPoiPlaces() {
  'use strict';

  // Default selection is below; every entry is selectable by name or alias.
  const cities = [
    ['Los Angeles', '洛杉矶', 34.0522, -118.2437, 'America/Los_Angeles', 'LA'],
    ['New York', 'New York', 40.7128, -74.0060, 'America/New_York', '纽约', 'NYC'],
    ['Paris', '巴黎', 48.8566, 2.3522, 'Europe/Paris'],
    ['Dubai', '迪拜', 25.2048, 55.2708, 'Asia/Dubai'],
    ['Tokyo', '東京', 35.6762, 139.6503, 'Asia/Tokyo', '东京'],
    ['Sydney', 'Sydney', -33.8688, 151.2093, 'Australia/Sydney', '悉尼', '雪梨'],
    ['Beijing', '北京', 39.9042, 116.4074, 'Asia/Shanghai'],
    ['Shanghai', '上海', 31.2304, 121.4737, 'Asia/Shanghai'],
    ['Tianjin', '天津', 39.0842, 117.2010, 'Asia/Shanghai', '天津市', 'Tientsin'],
    ['Guangzhou', '广州', 23.1291, 113.2644, 'Asia/Shanghai'],
    ['Shenzhen', '深圳', 22.5431, 114.0579, 'Asia/Shanghai'],
    ['Chengdu', '成都', 30.5728, 104.0668, 'Asia/Shanghai'],
    ['Chongqing', '重庆', 29.5630, 106.5516, 'Asia/Shanghai'],
    ['Hangzhou', '杭州', 30.2741, 120.1551, 'Asia/Shanghai'],
    ['Hong Kong', '香港', 22.3193, 114.1694, 'Asia/Hong_Kong'],
    ['Taipei', '台北', 25.0330, 121.5654, 'Asia/Taipei', '臺北'],
    ['Singapore', '新加坡', 1.3521, 103.8198, 'Asia/Singapore'],
    ['Seoul', '首尔', 37.5665, 126.9780, 'Asia/Seoul'],
    ['Bangkok', '曼谷', 13.7563, 100.5018, 'Asia/Bangkok'],
    ['Jakarta', '雅加达', -6.2088, 106.8456, 'Asia/Jakarta'],
    ['New Delhi', '新德里', 28.6139, 77.2090, 'Asia/Kolkata', 'Delhi', '德里'],
    ['Kathmandu', '加德满都', 27.7172, 85.3240, 'Asia/Kathmandu'],
    ['London', 'London', 51.5072, -0.1276, 'Europe/London', '伦敦'],
    ['Berlin', '柏林', 52.5200, 13.4050, 'Europe/Berlin'],
    ['Rome', '罗马', 41.9028, 12.4964, 'Europe/Rome'],
    ['Moscow', 'Москва', 55.7558, 37.6173, 'Europe/Moscow', '莫斯科'],
    ['Istanbul', '伊斯坦布尔', 41.0082, 28.9784, 'Europe/Istanbul'],
    ['Cairo', '开罗', 30.0444, 31.2357, 'Africa/Cairo'],
    ['Nairobi', '内罗毕', -1.2921, 36.8219, 'Africa/Nairobi'],
    ['Cape Town', '开普敦', -33.9249, 18.4241, 'Africa/Johannesburg'],
    ['Johannesburg', '约翰内斯堡', -26.2041, 28.0473, 'Africa/Johannesburg'],
    ['San Francisco', '旧金山', 37.7749, -122.4194, 'America/Los_Angeles', '三藩市'],
    ['Seattle', '西雅图', 47.6062, -122.3321, 'America/Los_Angeles'],
    ['Chicago', '芝加哥', 41.8781, -87.6298, 'America/Chicago'],
    ['Toronto', '多伦多', 43.6532, -79.3832, 'America/Toronto'],
    ['Vancouver', '温哥华', 49.2827, -123.1207, 'America/Vancouver'],
    ['Mexico City', '墨西哥城', 19.4326, -99.1332, 'America/Mexico_City'],
    ['São Paulo', '圣保罗', -23.5505, -46.6333, 'America/Sao_Paulo', 'Sao Paulo'],
    ['Buenos Aires', '布宜诺斯艾利斯', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'],
    ['Auckland', '奥克兰', -36.8509, 174.7645, 'Pacific/Auckland'],
    ['Honolulu', '檀香山', 21.3069, -157.8583, 'Pacific/Honolulu', '火奴鲁鲁']
  ];
  // Chinese provincial-level regions resolve to their capital, labelled "省（省会）".
  const provinces = [
    ['Guangdong','广东','广州',23.1291,113.2644],['Guangxi','广西','南宁',22.817,108.3665],['Fujian','福建','福州',26.0745,119.2965],
    ['Zhejiang','浙江','杭州',30.2741,120.1551],['Jiangsu','江苏','南京',32.0603,118.7969],['Shandong','山东','济南',36.6512,117.1201],
    ['Hebei','河北','石家庄',38.0428,114.5149],['Henan','河南','郑州',34.7466,113.6254],['Hubei','湖北','武汉',30.5928,114.3055],
    ['Hunan','湖南','长沙',28.2282,112.9388],['Jiangxi','江西','南昌',28.682,115.8579],['Anhui','安徽','合肥',31.8206,117.2272],
    ['Shanxi','山西','太原',37.8706,112.5489],['Shaanxi','陕西','西安',34.3416,108.9398],['Sichuan','四川','成都',30.5728,104.0668],
    ['Yunnan','云南','昆明',25.0389,102.7183],['Guizhou','贵州','贵阳',26.647,106.6302],['Hainan','海南','海口',20.044,110.1999],
    ['Liaoning','辽宁','沈阳',41.8057,123.4315],['Jilin','吉林','长春',43.8171,125.3235],['Heilongjiang','黑龙江','哈尔滨',45.8038,126.535],
    ['Gansu','甘肃','兰州',36.0611,103.8343],['Qinghai','青海','西宁',36.6171,101.7782],['Inner Mongolia','内蒙古','呼和浩特',40.8424,111.749],
    ['Ningxia','宁夏','银川',38.4872,106.2309],['Xinjiang','新疆','乌鲁木齐',43.8256,87.6168,'Asia/Urumqi'],['Tibet','西藏','拉萨',29.65,91.1,'Asia/Shanghai']
  ];
  const capitalEnglish = new Map([
    ['广州','Guangzhou'],['南宁','Nanning'],['福州','Fuzhou'],['杭州','Hangzhou'],['南京','Nanjing'],['济南','Jinan'],['石家庄','Shijiazhuang'],
    ['郑州','Zhengzhou'],['武汉','Wuhan'],['长沙','Changsha'],['南昌','Nanchang'],['合肥','Hefei'],['太原','Taiyuan'],['西安',"Xi'an"],
    ['成都','Chengdu'],['昆明','Kunming'],['贵阳','Guiyang'],['海口','Haikou'],['沈阳','Shenyang'],['长春','Changchun'],['哈尔滨','Harbin'],
    ['兰州','Lanzhou'],['西宁','Xining'],['呼和浩特','Hohhot'],['银川','Yinchuan'],['乌鲁木齐','Urumqi'],['拉萨','Lhasa']
  ]);
  // Card titles keep the established Chinese form; titleEn maps it to standard English names.
  const titleEnglish = new Map();
  const aliases = new Map();
  for (const [english, chinese, capital, lat, lon, zone] of provinces) {
    const city = [english, `${chinese}（${capital}）`, lat, lon, zone || 'Asia/Shanghai'];
    titleEnglish.set(city[1], `${english} (${capitalEnglish.get(capital) || capital})`);
    for (const name of [english, chinese, chinese + '省', chinese + '自治区']) aliases.set(normalize(name), city);
  }
  for (const city of cities) {
    const [english, chinese, , , , ...other] = city;
    titleEnglish.set(chinese, english);
    for (const name of [english, chinese, ...other]) aliases.set(normalize(name), city);
  }
  // Bound the number of lookups requested by one browser.
  const citySlotCount = 32;
  const defaultCityNames = Object.freeze(['北京', '東京', 'London', 'New York', 'Sydney', 'Москва']);
  const weatherEndpoint = 'https://api.open-meteo.com/v1/forecast';
  const weatherFields = 'temperature_2m,weather_code,wind_speed_10m';
  const weatherConditions = new Map([
    [0, '晴'], [1, '大部晴朗'], [2, '局部多云'], [3, '阴'], [45, '雾'], [48, '雾凇'],
    [51, '小毛毛雨'], [53, '毛毛雨'], [55, '强毛毛雨'], [56, '小冻毛毛雨'], [57, '强冻毛毛雨'],
    [61, '小雨'], [63, '中雨'], [65, '大雨'], [66, '小冻雨'], [67, '强冻雨'],
    [71, '小雪'], [73, '中雪'], [75, '大雪'], [77, '雪粒'],
    [80, '小阵雨'], [81, '中阵雨'], [82, '强阵雨'], [85, '小阵雪'], [86, '大阵雪'],
    [95, '雷暴'], [96, '雷暴伴小冰雹'], [99, '雷暴伴大冰雹']
  ]);

  function normalize(value) {
    return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function validCoordinates(lat, lon) {
    return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180;
  }

  function customCity(entry) {
    // v0.0.52：「名称 纬度 经度」或「纬度 经度」，时区按经度近似（每 15° 一区）。
    const m = entry.includes('|') ? null : entry.match(/^(.*?)[\s]*(-?\d{1,2}(?:\.\d+)?)[\s]+(-?\d{1,3}(?:\.\d+)?)$/);
    if (m) {
      const lat = Number(m[2]), lon = Number(m[3]);
      if (!validCoordinates(lat, lon)) return null;
      const name = (m[1].trim() || `${Math.abs(lat).toFixed(2)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(2)}°${lon < 0 ? 'W' : 'E'}`).slice(0, 48);
      const offset = Math.round(lon / 15), zone = offset === 0 ? 'Etc/GMT' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
      return [name, name, lat, lon, zone];
    }
    const parts = entry.split('|').map(part => part.trim());
    if (parts.length !== 4 || !parts.every(Boolean)) return null;
    const [name, rawLat, rawLon, zone] = parts;
    const lat = Number(rawLat);
    const lon = Number(rawLon);
    if (name.length > 48 || !validCoordinates(lat, lon)) return null;
    try {
      const timeZone = new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
      return [name, name, lat, lon, timeZone];
    } catch (_) {
      return null;
    }
  }

  // Free-text fallback: Open-Meteo geocoding (GeoNames data, CC BY 4.0), https://open-meteo.com/en/docs/geocoding-api
  const geoEndpoint = 'https://geocoding-api.open-meteo.com/v1/search';
  const geoStoreKey = 'earthPoiGeocode.v1';
  const geoLimit = 200, geoHitTtl = 30 * 864e5, geoMissTtl = 864e5, geoFailTtl = 300000;
  const geoGap = 1100;
  const geoAdmin = /^(ADM[1-5]H?|ADMD|PCL[A-Z]*|TERR|RGN|ISL[A-Z]*|AREA)$/;
  const geoCache = new Map();
  const geoFailed = new Map();
  let geoLoaded = false, geoLast = 0, geoChain = Promise.resolve();

  function geoStorage() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (_) { return null; }
  }
  function zoneOf(zone) {
    try { return typeof zone === 'string' && zone ? new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone : null; } catch (_) { return null; }
  }
  function validCity(city) {
    if (!Array.isArray(city) || city.length !== 5) return null;
    const [name, title, lat, lon, zone] = city;
    return typeof name === 'string' && typeof title === 'string' && validCoordinates(lat, lon) && zoneOf(zone) ? city : null;
  }
  function loadGeo() {
    if (geoLoaded) return;
    geoLoaded = true;
    try {
      const rows = JSON.parse(geoStorage()?.getItem(geoStoreKey) || '[]');
      if (Array.isArray(rows)) for (const row of rows.slice(-geoLimit)) {
        if (Array.isArray(row) && typeof row[0] === 'string' && Number.isFinite(row[1]?.t)) geoCache.set(row[0], { city: validCity(row[1].city), t: row[1].t });
      }
    } catch (_) {}
  }
  function saveGeo() {
    try { geoStorage()?.setItem(geoStoreKey, JSON.stringify([...geoCache])); } catch (_) {}
  }
  function geocodeCached(key) {
    loadGeo();
    const now = Date.now();
    const entry = geoCache.get(key);
    if (entry && now - entry.t <= (entry.city ? geoHitTtl : geoMissTtl)) return entry;
    if (entry) geoCache.delete(key);
    const failed = geoFailed.get(key);
    if (failed && now - failed <= geoFailTtl) return { city: null, failed: true };
    geoFailed.delete(key);
    return undefined;
  }
  function remember(key, city) {
    geoCache.delete(key);
    geoCache.set(key, { city, t: Date.now() });
    while (geoCache.size > geoLimit) geoCache.delete(geoCache.keys().next().value);
    saveGeo();
  }
  function wait(ms, signal) {
    return new Promise((resolve, reject) => {
      if (ms <= 0) return resolve();
      const stop = () => { clearTimeout(timer); reject(signal.reason ?? new DOMException('Request aborted', 'AbortError')); };
      const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
      signal?.addEventListener('abort', stop, { once: true });
    });
  }
  function placeCity(result) {
    const lat = Number(result?.latitude), lon = Number(result?.longitude);
    const zone = zoneOf(result?.timezone);
    if (!zone || !validCoordinates(lat, lon) || typeof result.name !== 'string') return null;
    const name = result.name.slice(0, 32);
    const code = String(result.feature_code || '');
    const title = geoAdmin.test(code) ? `${name}（${code.startsWith('PCL') ? '国家' : '行政区'}中心）` : name;
    return [name, title, Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4, zone];
  }
  function featureRank(code) {
    code = String(code || '');
    if (code === 'ADM1') return 0;
    if (code === 'PPLC') return 1;
    if (code === 'PPLA') return 2;
    if (/^PPL/.test(code)) return 3;
    return geoAdmin.test(code) ? 4 : 5;
  }
  function stripRegion(entry) {
    return entry.replace(/(壮族|回族|维吾尔|藏族)?自治区$/, '').replace(/(特别行政区|省)$/, '');
  }
  // Second fallback: OSM Nominatim, © OpenStreetMap contributors (ODbL), https://operations.osmfoundation.org/policies/nominatim/
  // Max 1 request/s, cached; timezone filled from Open-Meteo forecast timezone=auto.
  const nominatimEndpoint = 'https://nominatim.openstreetmap.org/search';
  const nominatimAdmin = /^(country|state|province|region|state_district|county)$/;
  let nominatimLast = 0;
  async function geoFetch(url, signal, ms) {
    const controller = new AbortController();
    const relay = () => controller.abort(signal.reason);
    signal?.addEventListener('abort', relay, { once: true });
    const timeout = setTimeout(() => controller.abort(), ms);
    try {
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', relay);
    }
  }
  async function nominatimCity(entry, signal) {
    await wait(Math.max(nominatimLast, geoLast) + geoGap - Date.now(), signal);
    nominatimLast = Date.now();
    const url = new URL(nominatimEndpoint);
    url.search = new URLSearchParams({ format: 'jsonv2', limit: '5', 'accept-language': 'zh-CN,en', q: entry.slice(0, 64) }).toString();
    const rows = await geoFetch(url, signal, 6000);
    if (!Array.isArray(rows)) return null;
    const usable = rows.map((r, i) => ({ r, i, lat: Number(r.lat), lon: Number(r.lon), admin: nominatimAdmin.test(String(r.addresstype || '')), place: r.category === 'place' || r.category === 'boundary' }))
      .filter(x => validCoordinates(x.lat, x.lon) && (x.admin || x.place));
    if (!usable.length) return null;
    usable.sort((a, b) => (Number(b.r.importance) || 0) - (Number(a.r.importance) || 0) || Number(b.admin) - Number(a.admin) || a.i - b.i);
    const top = usable[0];
    const name = String(top.r.name || String(top.r.display_name || '').split(',')[0] || entry).slice(0, 32);
    const lat = Math.round(top.lat * 1e4) / 1e4, lon = Math.round(top.lon * 1e4) / 1e4;
    const tzUrl = new URL(weatherEndpoint);
    tzUrl.search = new URLSearchParams({ latitude: lat, longitude: lon, timezone: 'auto', forecast_days: '1', current: 'weather_code' }).toString();
    const zone = zoneOf((await geoFetch(tzUrl, signal, 6000))?.timezone);
    if (!zone) return null;
    const title = top.admin ? `${name}（${top.r.addresstype === 'country' ? '国家' : '行政区'}中心）` : name;
    return [name, title, lat, lon, zone];
  }
  function labelInput(city, entry) {
    const input = String(entry || '').trim().slice(0, 24);
    if (city && /[\u3400-\u9fff]/.test(input) && city[1] !== input && !city[1].startsWith(input)) return [city[0], `${input}（${city[1]}）`, city[2], city[3], city[4]];
    return city;
  }
  function pickResult(results, entry) {
    return labelInput(pickCity(results), entry);
  }
  function pickCity(results) {
    const usable = results.map((r, i) => ({ city: placeCity(r), r, i })).filter(item => item.city);
    if (!usable.length) return null;
    usable.sort((a, b) => featureRank(a.r.feature_code) - featureRank(b.r.feature_code)
      || (Number(b.r.population) || 0) - (Number(a.r.population) || 0) || a.i - b.i);
    const top = usable[0];
    if (!geoAdmin.test(String(top.r.feature_code || ''))) return top.city;
    // Admin area: prefer its seat (PPLA/PPLC) from the same result set, labelled honestly.
    const seat = usable.find(({ r }) => /^PPL(A|C)$/.test(String(r.feature_code)) && (r.admin1_id === top.r.id || r.admin1 === top.r.name));
    if (!seat) return top.city;
    return [top.city[0], `${top.city[0]}（${seat.city[0]}）`, seat.city[2], seat.city[3], seat.city[4]];
  }
  async function geocodeOne(entry, key, signal) {
    await wait(geoLast + geoGap - Date.now(), signal);
    geoLast = Date.now();
    const controller = new AbortController();
    const relay = () => controller.abort(signal.reason);
    signal?.addEventListener('abort', relay, { once: true });
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const url = new URL(geoEndpoint);
      url.search = new URLSearchParams({ name: entry.slice(0, 64), count: '5', language: 'zh', format: 'json' }).toString();
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error(`Open-Meteo geocoding HTTP ${response.status}`);
      const data = await response.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      const weak = !results.length || results.every(r => /^PPL[A-Z]?$/.test(String(r.feature_code || '')) && !/^PPL(A|C)$/.test(String(r.feature_code)) && !(Number(r.population) > 0));
      let city = null;
      if (weak) city = await nominatimCity(entry, signal);
      remember(key, city ? labelInput(city, entry) : pickResult(results, entry));
      geoFailed.delete(key);
    } catch (_) {
      abortIfRequested(signal);
      geoFailed.set(key, Date.now());
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', relay);
    }
  }
  function geocodeSelection(signal, selection) {
    const run = geoChain.then(async () => {
      abortIfRequested(signal);
      const first = resolveCities(selection);
      const todo = first.pending.slice(0, Math.max(0, citySlotCount - first.chosen.length));
      for (const entry of todo) {
        abortIfRequested(signal);
        const key = normalize(entry);
        if (geocodeCached(key) === undefined) await geocodeOne(entry, key, signal);
      }
    });
    geoChain = run.catch(() => {});
    return run;
  }

  function resolveCities(selection) {
    // An explicit empty selection means no cities. Only an omitted selection uses defaults.
    const useDefaults = selection == null;
    const selected = new Map();
    const unknown = new Set();
    const pending = new Map();
    const failed = new Set();
    const entries = useDefaults ? defaultCityNames : Array.isArray(selection) ? selection.slice(0, citySlotCount)
      : typeof selection === 'string' ? selection.split(/[,，;；\r\n]+/) : [];
    for (const raw of entries) {
      if (typeof raw !== 'string') continue;
      const entry = raw.normalize('NFKC').trim();
      if (!entry) continue;
      const key = normalize(entry);
      let city = aliases.get(key) || aliases.get(normalize(stripRegion(entry))) || customCity(entry);
      if (!city) {
        const cached = geocodeCached(key);
        if (cached === undefined) { if (!pending.has(key)) pending.set(key, entry); continue; }
        if (cached.failed === true) { failed.add(entry.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,36)); continue; }
        city = cached.city;
      }
      if (!city) {
        unknown.add(entry.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,36));
        continue;
      }
      const [name, , lat, lon, timeZone] = city;
      const id = `clock:${normalize(name)}:${lat}:${lon}:${timeZone}`;
      if (selected.has(id)) continue;
      selected.set(id, city);
    }
    const omitted = Math.max(0,selected.size-citySlotCount);
    const chosen = Array.from(selected).slice(0,citySlotCount);
    return {chosen, names:chosen.map(([,city])=>city[1]), unknown:[...unknown], pending:[...pending.values()], failed:[...failed], omitted, useDefaults};
  }

  function abortIfRequested(signal) {
    if (signal?.aborted) throw signal.reason ?? new DOMException('Request aborted', 'AbortError');
  }

  async function currentWeather(signal, citiesToLoad) {
    const controller = new AbortController();
    const relayAbort = () => controller.abort(signal.reason);
    signal?.addEventListener('abort', relayAbort, { once: true });
    const timeout = setTimeout(() => controller.abort(), 6500);
    try {
      const url = new URL(weatherEndpoint);
      url.search = new URLSearchParams({
        latitude: citiesToLoad.map(city => city[2]).join(','),
        longitude: citiesToLoad.map(city => city[3]).join(','),
        current: weatherFields,
        temperature_unit: 'celsius',
        wind_speed_unit: 'kmh',
        timeformat: 'unixtime'
      }).toString();
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
      const data = await response.json();
      const results = Array.isArray(data) ? data : [data];
      return results.length === citiesToLoad.length ? results : [];
    } catch (_) {
      abortIfRequested(signal);
      return [];
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', relayAbort);
    }
  }

  const weatherEnglish = {0:'Clear',1:'Mostly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Rime fog',51:'Light drizzle',53:'Drizzle',55:'Heavy drizzle',56:'Light freezing drizzle',57:'Heavy freezing drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',66:'Light freezing rain',67:'Heavy freezing rain',71:'Light snow',73:'Snow',75:'Heavy snow',77:'Snow grains',80:'Light showers',81:'Showers',82:'Heavy showers',85:'Light snow showers',86:'Heavy snow showers',95:'Thunderstorm',96:'Thunderstorm with hail',99:'Thunderstorm with heavy hail'};
  function englishTitle(city) {
    const [name, title] = city;
    if (titleEnglish.has(title)) return titleEnglish.get(title);
    if (!/[\u3400-\u9fff\uff08\uff09]/.test(title)) return title;
    const centre = title.match(/^(.*)（(国家|行政区)中心）$/);
    if (centre) return `${centre[1]} (${centre[2] === '国家' ? 'country centre' : 'region centre'})`;
    const pair = title.match(/^(.*?)（(.*)）$/);
    if (pair) {
      const inner = englishTitle([name, pair[2]]);
      // A Chinese alias typed by the user labels a known place; English shows the place itself.
      return titleEnglish.has(pair[2]) || /^(.*)（(国家|行政区)中心）$/.test(pair[2]) ? inner : `${pair[1]} (${inner})`;
    }
    return title;
  }

  function weatherSummary(current, english = false) {
    if (!current || !Number.isFinite(current.temperature_2m)) return english ? 'Weather unavailable' : '天气暂不可用';
    const condition = english ? weatherEnglish[current.weather_code] : weatherConditions.get(current.weather_code);
    const wind = Number.isFinite(current.wind_speed_10m) ? `${english ? 'Wind' : '风速'} ${Math.round(current.wind_speed_10m)} km/h` : '';
    return [`${Math.round(current.temperature_2m)} °C`, condition, wind, 'Open-Meteo'].filter(Boolean).join(' · ');
  }

  async function clocks(signal, selection) {
    abortIfRequested(signal);
    await geocodeSelection(signal, selection);
    abortIfRequested(signal);
    const {chosen} = resolveCities(selection);
    if (!chosen.length) return [];
    const weather = await currentWeather(signal, chosen.map(([,city])=>city));
    abortIfRequested(signal);
    return chosen.map(([id, city], i) => {
      const [, title, lat, lon, timeZone] = city;
      const current = weather[i]?.current;
      const record = { id, lon, lat, title, titleEn: englishTitle(city), subtitle: weatherSummary(current), subtitleEn: weatherSummary(current, true), timeZone };
      if (Number.isFinite(current?.time) && current.time > 0 && Number.isFinite(current.temperature_2m)) {
        record.time = current.time * 1000;
      }
      return record;
    });
  }

  // Scheduled major civil airports from OurAirports, see the dataset metadata below.
  const airportRows = [
    ["AAC", 31.0553, 33.828, "El Arish International Airport"],
    ["AAE", 36.8268, 7.8133, "Annaba Rabah Bitat Airport"],
    ["AAL", 57.0948, 9.8499, "Aalborg Airport"],
    ["AAN", 24.2617, 55.6092, "Al Ain International Airport"],
    ["AAR", 56.3033, 10.6183, "Aarhus Airport"],
    ["ABA", 53.74, 91.385, "Abakan International Airport"],
    ["ABB", 6.2042, 6.6653, "Asaba International Airport"],
    ["ABD", 30.3679, 48.2301, "Abadan Ayatollah Jami International Airport"],
    ["ABJ", 5.2614, -3.9263, "Félix-Houphouët-Boigny International Airport"],
    ["ABQ", 35.04, -106.6089, "Albuquerque International Sunport"],
    ["ABV", 9.0068, 7.2632, "Nnamdi Azikiwe International Airport"],
    ["ABZ", 57.2019, -2.1978, "Aberdeen International Airport"],
    ["ACA", 16.7571, -99.7531, "General Juan N. Álvarez International Airport"],
    ["ACC", 5.6052, -0.1668, "Kotoka International Airport"],
    ["ACE", 28.9455, -13.6052, "César Manrique-Lanzarote Airport"],
    ["ADB", 38.2924, 27.157, "Adnan Menderes International Airport"],
    ["ADD", 8.9779, 38.7993, "Addis Ababa Bole International Airport"],
    ["ADE", 12.8296, 45.03, "Aden International Airport"],
    ["ADJ", 31.9727, 35.9916, "Marka International (Amman Civil) Airport"],
    ["ADL", -34.9475, 138.5334, "Adelaide International Airport"],
    ["ADZ", 12.5836, -81.7112, "Gustavo Rojas Pinilla International Airport"],
    ["AEP", -34.5594, -58.4155, "Aeroparque Jorge Newbery"],
    ["AER", 43.4499, 39.9566, "Sochi International Airport"],
    ["AES", 62.5604, 6.1108, "Ålesund Airport"],
    ["AEY", 65.6566, -18.072, "Akureyri International Airport"],
    ["AGA", 30.3225, -9.412, "Al Massira Airport"],
    ["AGP", 36.6782, -4.5002, "Málaga-Costa del Sol Airport"],
    ["AGT", -25.4555, -54.8436, "Guaraní International Airport"],
    ["AGU", 21.6996, -102.3184, "Aguascalientes International Airport"],
    ["AHB", 18.2404, 42.6566, "Abha International Airport"],
    ["AJF", 29.7833, 40.1009, "Al-Jawf International Airport"],
    ["AKL", -37.012, 174.7863, "Auckland International Airport"],
    ["AKX", 50.2481, 57.2041, "Aktobe International Airport"],
    ["ALA", 43.3543, 77.0428, "Almaty International Airport"],
    ["ALB", 42.7483, -73.8017, "Albany International Airport"],
    ["ALC", 38.2822, -0.5582, "Alicante-Elche Miguel Hernández Airport"],
    ["ALG", 36.6939, 3.2145, "Houari Boumediene Airport"],
    ["ALP", 36.1813, 37.2269, "Aleppo International Airport"],
    ["AMD", 23.0772, 72.6347, "Sardar Vallabh Patel International Airport"],
    ["AMM", 31.7226, 35.9932, "Queen Alia International Airport"],
    ["AMQ", -3.7103, 128.089, "Pattimura International Airport"],
    ["AMS", 52.3086, 4.7639, "Amsterdam Airport Schiphol"],
    ["ANC", 61.179, -149.9926, "Ted Stevens Anchorage International Airport"],
    ["ANF", -23.4453, -70.4452, "Andrés Sabella Gálvez International Airport"],
    ["ANU", 17.1367, -61.7927, "V. C. Bird International Airport"],
    ["AOE", 39.8116, 30.5193, "Hasan Polatkan Airport"],
    ["AOJ", 40.7338, 140.6895, "Aomori Airport"],
    ["APL", -15.1056, 39.2818, "Nampula Airport"],
    ["APW", -13.83, -172.008, "Faleolo International Airport"],
    ["AQI", 28.3357, 46.1271, "Qaisumah–Hafar Al-Batin International Airport"],
    ["AQJ", 29.6116, 35.0181, "King Hussein International Airport"],
    ["AQP", -16.3408, -71.5695, "Rodríguez Ballón International Airport"],
    ["ARN", 59.6485, 17.9288, "Stockholm-Arlanda Airport"],
    ["ASB", 37.9868, 58.361, "Ashgabat International Airport"],
    ["ASF", 46.2828, 48.0105, "Astrakhan Narimanovo Boris M. Kustodiev International Airport"],
    ["ASR", 38.7704, 35.4954, "Kayseri Erkilet International Airport"],
    ["ASU", -25.2402, -57.5192, "Silvio Pettirossi International Airport"],
    ["ASW", 23.9611, 32.8204, "Aswan International Airport"],
    ["ATH", 37.9364, 23.9445, "Athens Eleftherios Venizelos International Airport"],
    ["ATL", 33.6367, -84.4281, "Hartsfield Jackson Atlanta International Airport"],
    ["ATQ", 31.7096, 74.7973, "Sri Guru Ram Das Ji International Airport"],
    ["ATZ", 27.046, 31.0128, "Asyut International Airport"],
    ["AUA", 12.5011, -70.0143, "Queen Beatrix International Airport"],
    ["AUH", 24.441, 54.6492, "Zayed International Airport"],
    ["AUS", 30.1975, -97.662, "Austin Bergstrom International Airport"],
    ["AVV", -38.0403, 144.4672, "Melbourne Avalon International Airport"],
    ["AWA", 7.1006, 38.3965, "Hawassa International Airport"],
    ["AWZ", 31.3364, 48.7638, "Qasem Soleimani International Airport"],
    ["AYT", 36.8987, 30.8005, "Antalya International Airport"],
    ["BAH", 26.2673, 50.6376, "Bahrain International Airport"],
    ["BAQ", 10.8896, -74.7808, "Ernesto Cortissoz International Airport"],
    ["BAV", 40.56, 109.997, "Baotou Donghe International Airport"],
    ["BAX", 53.3613, 83.5397, "Barnaul Gherman Titov International Airport"],
    ["BBI", 20.251, 85.8147, "Biju Patnaik International Airport"],
    ["BBK", -17.8317, 25.1662, "Kasane International Airport"],
    ["BBU", 44.5031, 26.1029, "Bucharest Băneasa Aurel Vlaicu International Airport"],
    ["BCD", 10.7762, 123.0189, "Bacolod-Silay International Airport"],
    ["BCM", 46.5219, 26.9103, "Bacău George Enescu International  Airport"],
    ["BCN", 41.2971, 2.0785, "Josep Tarradellas Barcelona-El Prat Airport"],
    ["BCU", 10.4828, 9.744, "Sir Abubakar Tafawa Balewa Bauchi State International Airport"],
    ["BDA", 32.3638, -64.6782, "L.F. Wade International Airport"],
    ["BDJ", -3.4401, 114.7612, "Syamsudin Noor International Airport"],
    ["BDL", 41.9386, -72.688, "Bradley International Airport"],
    ["BDQ", 22.3362, 73.2263, "Vadodara International Airport"],
    ["BDS", 40.6576, 17.947, "Brindisi Airport"],
    ["BEG", 44.8184, 20.3091, "Belgrade Nikola Tesla Airport"],
    ["BEL", -1.3793, -48.4762, "Val de Cans/Júlio Cezar Ribeiro International Airport"],
    ["BEM", 32.4019, -6.3159, "Beni Mellal Airport"],
    ["BEN", 32.0968, 20.2695, "Benina International Airport"],
    ["BER", 52.3617, 13.5023, "Berlin Brandenburg Airport"],
    ["BES", 48.4479, -4.4185, "Brest Bretagne airport"],
    ["BEW", -19.7964, 34.9076, "Beira International Airport"],
    ["BEY", 33.8198, 35.4874, "Beirut Rafic Hariri International Airport"],
    ["BFN", -29.0927, 26.3024, "Bram Fischer International Airport"],
    ["BFS", 54.6575, -6.2158, "Belfast International Airport"],
    ["BGF", 4.3985, 18.5188, "Bangui M'Poko International Airport"],
    ["BGI", 13.0747, -59.491, "Grantley Adams International Airport"],
    ["BGO", 60.2934, 5.2181, "Bergen Airport, Flesland"],
    ["BGW", 33.2625, 44.2346, "Baghdad International Airport / New Al Muthana Air Base"],
    ["BGY", 45.6694, 9.7089, "Il Caravaggio International Airport"],
    ["BHK", 39.7753, 64.4823, "Bukhara International Airport"],
    ["BHM", 33.5629, -86.7507, "Birmingham-Shuttlesworth International Airport"],
    ["BHO", 23.2875, 77.3374, "Raja Bhoj International Airport"],
    ["BHX", 52.4539, -1.748, "Birmingham Airport"],
    ["BIA", 42.5527, 9.4837, "Bastia-Poretta International airport"],
    ["BIO", 43.3011, -2.9106, "Bilbao Airport"],
    ["BJA", 36.7125, 5.0699, "Soummam–Abane Ramdane Airport"],
    ["BJL", 13.338, -16.6522, "Banjul International Airport"],
    ["BJM", -3.324, 29.3185, "Bujumbura Melchior Ndadaye International Airport"],
    ["BJV", 37.2493, 27.664, "Milas Bodrum International Airport"],
    ["BJX", 20.9927, -101.4803, "Guanajuato International Airport"],
    ["BKI", 5.9327, 116.0493, "Kota Kinabalu International Airport"],
    ["BKK", 13.6811, 100.747, "Suvarnabhumi Airport"],
    ["BKO", 12.5335, -7.9499, "Modibo Keita International Airport"],
    ["BLA", 10.1111, -64.6922, "General José Antonio Anzoategui International Airport"],
    ["BLJ", 35.7521, 6.3086, "Batna Mostefa Ben Boulaid Airport"],
    ["BLL", 55.7403, 9.157, "Billund Airport"],
    ["BLQ", 44.5354, 11.2887, "Bologna Guglielmo Marconi Airport"],
    ["BLR", 13.1979, 77.7063, "Kempegowda International Airport Bengaluru"],
    ["BLZ", -15.6772, 34.9723, "Chileka International Airport"],
    ["BME", -17.9492, 122.2283, "Broome International Airport"],
    ["BNA", 36.1245, -86.6782, "Nashville International Airport"],
    ["BND", 27.2183, 56.3778, "Bandar Abbas International Airport"],
    ["BNE", -27.3842, 153.117, "Brisbane International Airport"],
    ["BNX", 44.9414, 17.2975, "Banja Luka International Airport"],
    ["BOD", 44.8287, -0.7154, "Bordeaux–Mérignac Airport"],
    ["BOG", 4.7016, -74.1469, "El Dorado International Airport"],
    ["BOI", 43.5644, -116.223, "Boise Air Terminal/Gowen Field"],
    ["BOJ", 42.5699, 27.5152, "Burgas Airport"],
    ["BOM", 19.0887, 72.8679, "Chhatrapati Shivaji Maharaj International Airport"],
    ["BON", 12.131, -68.2685, "Flamingo International Airport"],
    ["BOO", 67.2692, 14.3653, "Bodø Airport"],
    ["BOS", 42.362, -71.0079, "Boston Logan International Airport"],
    ["BOY", 11.1601, -4.331, "Bobo Dioulasso Airport"],
    ["BPN", -1.2683, 116.8945, "Sultan Aji Muhammad Sulaiman Sepinggan International Airport"],
    ["BPS", -16.4384, -39.0806, "Porto Seguro International Airport"],
    ["BQT", 52.1081, 23.8968, "Brest International Airport"],
    ["BRC", -41.1512, -71.1575, "Teniente Luis Candelaria International Airport"],
    ["BRE", 53.0468, 8.7893, "Bremen Airport"],
    ["BRI", 41.1389, 16.7606, "Bari Karol Wojtyła International Airport"],
    ["BRM", 10.0427, -69.3586, "Jacinto Lara International Airport"],
    ["BRS", 51.3823, -2.7165, "Bristol Airport"],
    ["BRU", 50.9014, 4.4844, "Brussels Airport"],
    ["BSA", 11.2752, 49.1392, "Bender Qassim International Airport"],
    ["BSB", -15.8692, -47.9208, "Presidente Juscelino Kubitschek International Airport"],
    ["BSG", 1.9055, 9.8057, "Bata International Airport"],
    ["BSK", 34.7932, 5.7389, "Biskra - Mohamed Khider Airport"],
    ["BSL", 47.6007, 7.5211, "EuroAirport Basel–Mulhouse–Freiburg"],
    ["BSR", 30.5491, 47.6621, "Basra International Airport"],
    ["BSZ", 43.0613, 74.4776, "Manas International Airport"],
    ["BTH", 1.121, 104.119, "Hang Nadim International Airport"],
    ["BTJ", 5.5251, 95.42, "Sultan Iskandar Muda International Airport"],
    ["BTS", 48.1702, 17.2127, "M. R. Štefánik Airport"],
    ["BUD", 47.4302, 19.2624, "Budapest Liszt Ferenc International Airport"],
    ["BUF", 42.9405, -78.7322, "Buffalo Niagara International Airport"],
    ["BUQ", -20.0163, 28.6229, "Joshua Mqabuko Nkomo International Airport"],
    ["BUR", 34.2028, -118.3581, "Hollywood Burbank/Bob Hope Airport"],
    ["BUS", 41.6094, 41.6003, "Alexander Kartveli Batumi International Airport"],
    ["BVA", 49.4544, 2.1128, "Beauvais-Tillé airport"],
    ["BVB", 2.8462, -60.6906, "Atlas Brasil Cantanhede International Airport"],
    ["BVC", 16.1365, -22.8889, "Aristides Pereira International Airport"],
    ["BWA", 27.5046, 83.4104, "Gautam Buddha International Airport"],
    ["BWI", 39.1754, -76.6683, "Baltimore/Washington International Thurgood Marshall Airport"],
    ["BWN", 4.9442, 114.928, "Brunei International Airport"],
    ["BXY", 45.622, 63.2108, "Baikonur Krayniy International Airport"],
    ["BZE", 17.54, -88.3036, "Philip S. W. Goldson International Airport"],
    ["BZV", -4.2517, 15.253, "Maya-Maya International Airport"],
    ["CAG", 39.2515, 9.0543, "Cagliari Elmas Airport"],
    ["CAI", 30.1115, 31.3967, "Cairo International Airport"],
    ["CAN", 23.3924, 113.299, "Guangzhou Baiyun International Airport"],
    ["CAP", 19.7255, -72.2007, "Cap Haitien International Airport"],
    ["CAY", 4.82, -52.3613, "Cayenne – Félix Eboué Airport"],
    ["CBB", -17.4211, -66.1771, "Jorge Wilsterman International Airport"],
    ["CCJ", 11.136, 75.9552, "Calicut International Airport"],
    ["CCK", -12.1922, 96.8341, "Cocos (Keeling) Islands Airport"],
    ["CCP", -36.7724, -73.0628, "Carriel Sur International Airport"],
    ["CCS", 10.6022, -66.9912, "Maiquetía Simón Bolívar International Airport"],
    ["CCU", 22.654, 88.4476, "Netaji Subhash Chandra Bose International Airport"],
    ["CDG", 49.009, 2.5541, "Charles de Gaulle International Airport"],
    ["CEB", 10.3093, 123.9797, "Mactan Cebu International Airport"],
    ["CEI", 19.9523, 99.8829, "Mae Fah Luang - Chiang Rai International Airport"],
    ["CEK", 55.3031, 61.5049, "Kurchatov Chelyabinsk International Airport"],
    ["CFE", 45.7867, 3.1692, "Clermont-Ferrand Auvergne airport"],
    ["CFK", 36.2166, 1.3411, "Chlef Aboubakr Belkaid International Airport"],
    ["CFU", 39.6014, 19.9122, "Corfu Ioannis Kapodistrias International Airport"],
    ["CGB", -15.6529, -56.1167, "Várzea Grande–Marechal Rondon International Airport"],
    ["CGH", -23.6277, -46.6546, "Congonhas–Deputado Freitas Nobre Airport"],
    ["CGK", -6.1256, 106.656, "Soekarno-Hatta International Airport"],
    ["CGN", 50.8659, 7.1427, "Cologne Bonn Airport"],
    ["CGO", 34.5265, 113.8492, "Zhengzhou Xinzheng International Airport"],
    ["CGP", 22.2496, 91.8133, "Shah Amanat International Airport"],
    ["CGQ", 43.9962, 125.685, "Changchun Longjia International Airport"],
    ["CGY", 8.6122, 124.4565, "Laguindingan International Airport"],
    ["CHC", -43.489, 172.5321, "Christchurch International Airport"],
    ["CHQ", 35.5312, 24.1507, "Chania International Airport"],
    ["CHS", 32.8962, -80.0382, "Charleston International Airport"],
    ["CIA", 41.7988, 12.5953, "Ciampino–G. B. Pastine International Airport"],
    ["CIT", 42.365, 69.4756, "Shymkent International Airport"],
    ["CIX", -6.7892, -79.8283, "Capitán FAP José A. Quiñones González International Airport"],
    ["CJB", 11.03, 77.0434, "Coimbatore International Airport"],
    ["CJJ", 36.7156, 127.5003, "Cheongju International Airport"],
    ["CJS", 31.6367, -106.4285, "Abraham González International Airport"],
    ["CJU", 33.5121, 126.4925, "Jeju International Airport"],
    ["CKG", 29.7123, 106.6519, "Chongqing Jiangbei International Airport"],
    ["CKY", 9.5769, -13.612, "Ahmed Sékou Touré International Airport"],
    ["CLE", 41.4117, -81.8498, "Cleveland Hopkins International Airport"],
    ["CLJ", 46.786, 23.6857, "Avram Iancu Cluj International Airport"],
    ["CLO", 3.5427, -76.3819, "Alfonso Bonilla Aragon International Airport"],
    ["CLT", 35.214, -80.9431, "Charlotte Douglas International Airport"],
    ["CMB", 7.1808, 79.8841, "Bandaranaike International Colombo Airport"],
    ["CMH", 39.998, -82.8919, "John Glenn Columbus International Airport"],
    ["CMN", 33.3675, -7.59, "Mohammed V International Airport"],
    ["CMW", 21.4199, -77.848, "Ignacio Agramonte International Airport"],
    ["CND", 44.3622, 28.4883, "Mihail Kogălniceanu International Airport"],
    ["CNF", -19.6357, -43.9669, "Tancredo Neves International Airport"],
    ["CNN", 11.9163, 75.545, "Kannur International Airport"],
    ["CNS", -16.8789, 145.7495, "Cairns International Airport"],
    ["CNX", 18.7668, 98.9626, "Chiang Mai International Airport"],
    ["COK", 10.151, 76.4008, "Cochin International Airport"],
    ["COO", 6.3572, 2.3843, "Cotonou Cadjehoun International Airport"],
    ["COR", -31.3123, -64.2083, "Ingeniero Aeronáutico Ambrosio L.V. Taravella International Airport"],
    ["COS", 38.8058, -104.701, "City of Colorado Springs Municipal Airport"],
    ["COV", 36.8915, 35.0712, "Çukurova International Airport"],
    ["CPH", 55.6179, 12.656, "Copenhagen Kastrup Airport"],
    ["CPT", -33.974, 18.6043, "Cape Town International Airport"],
    ["CRA", 44.3181, 23.8886, "Craiova International Airport"],
    ["CRD", -45.7869, -67.4634, "General Enrique Mosconi International Airport"],
    ["CRK", 15.186, 120.56, "Clark International Airport / Clark Air Base"],
    ["CRL", 50.462, 4.4596, "Brussels South Charleroi Airport"],
    ["CRZ", 38.9307, 63.564, "Türkmenabat International Airport"],
    ["CSX", 28.1892, 113.22, "Changsha Huanghua International Airport"],
    ["CTA", 37.4668, 15.0664, "Catania-Fontanarossa Airport"],
    ["CTG", 10.4424, -75.513, "Rafael Nuñez International Airport"],
    ["CTS", 42.7748, 141.6904, "New Chitose Airport"],
    ["CTU", 30.5583, 103.946, "Chengdu Shuangliu International Airport"],
    ["CUL", 24.765, -107.4752, "Bachigualato Federal International Airport"],
    ["CUN", 21.0408, -86.8735, "Cancún International Airport"],
    ["CUR", 12.1889, -68.9598, "Hato International Airport"],
    ["CUU", 28.7026, -105.9638, "General Roberto Fierro Villalobos International Airport"],
    ["CUZ", -13.5357, -71.9388, "Alejandro Velasco Astete International Airport"],
    ["CVG", 39.0488, -84.6678, "Cincinnati Northern Kentucky International Airport"],
    ["CWB", -25.5285, -49.1758, "Curitiba-Afonso Pena International Airport"],
    ["CWL", 51.3967, -3.3433, "Cardiff International Airport"],
    ["CXI", 1.9863, -157.35, "Cassidy International Airport"],
    ["CXR", 11.9982, 109.219, "Cam Ranh International Airport / Cam Ranh Air Base"],
    ["CZL", 36.276, 6.6204, "Mohamed Boudiaf International Airport"],
    ["CZM", 20.5149, -86.9285, "Cozumel International Airport"],
    ["DAC", 23.8433, 90.3978, "Hazrat Shahjalal International Airport"],
    ["DAD", 16.0439, 108.199, "Da Nang International Airport"],
    ["DAL", 32.8448, -96.8477, "Dallas Love Field"],
    ["DAM", 33.4115, 36.5156, "Damascus International Airport"],
    ["DAR", -6.8735, 39.2073, "Julius Nyerere International Airport"],
    ["DAT", 40.0614, 113.4805, "Datong Yungang International Airport"],
    ["DBB", 30.9243, 28.4616, "El Alamein International Airport"],
    ["DBV", 42.5622, 18.2655, "Dubrovnik Ruđer Bošković Airport"],
    ["DCA", 38.8521, -77.0377, "Ronald Reagan Washington National Airport"],
    ["DEB", 47.4895, 21.6163, "Debrecen International Airport"],
    ["DEL", 28.5556, 77.0952, "Indira Gandhi International Airport"],
    ["DEN", 39.86, -104.6738, "Denver International Airport"],
    ["DFW", 32.8968, -97.038, "Dallas Fort Worth International Airport"],
    ["DIL", -8.5466, 125.5245, "Presidente Nicolau Lobato International Airport"],
    ["DIR", 9.6235, 41.855, "Aba Tenna Dejazmach Yilma International Airport"],
    ["DJE", 33.8737, 10.7773, "Djerba Zarzis International Airport"],
    ["DJG", 24.2854, 9.4637, "Tiska Djanet Airport"],
    ["DJJ", -2.5796, 140.5199, "Dortheys Hiyo Eluay International Airport"],
    ["DJT", 26.6832, -80.0956, "President Donald J. Trump International Airport"],
    ["DLA", 4.0061, 9.7195, "Douala International Airport"],
    ["DLC", 38.9657, 121.5385, "Dalian Zhoushuizi International Airport"],
    ["DLM", 36.7131, 28.7925, "Dalaman International Airport"],
    ["DMB", 42.8536, 71.3036, "Taraz International Airport"],
    ["DME", 55.4088, 37.9063, "Domodedovo International Airport"],
    ["DMK", 13.9126, 100.607, "Don Mueang International Airport"],
    ["DMM", 26.4691, 49.7982, "King Fahd International Airport"],
    ["DNH", 40.162, 94.8128, "Dunhuang Mogao International Airport"],
    ["DOH", 25.2731, 51.6081, "Hamad International Airport"],
    ["DPS", -8.7484, 115.1671, "Denpasar I Gusti Ngurah Rai International Airport"],
    ["DQM", 19.5019, 57.6342, "Duqm International Airport"],
    ["DRP", 13.1119, 123.6768, "Bicol International Airport"],
    ["DRS", 51.1341, 13.7678, "Dresden Airport"],
    ["DRW", -12.415, 130.8818, "Darwin International Airport / RAAF Darwin"],
    ["DSM", 41.534, -93.6567, "Des Moines International Airport"],
    ["DSN", 39.4935, 109.8599, "Ordos Ejin Horo International Airport"],
    ["DSS", 14.6709, -17.0728, "Blaise Diagne International Airport"],
    ["DSY", 10.9142, 103.2267, "Dara Sakor International Airport"],
    ["DTM", 51.5183, 7.6122, "Dortmund Airport"],
    ["DTW", 42.2138, -83.3538, "Detroit Metropolitan Wayne County Airport"],
    ["DUB", 53.4287, -6.2621, "Dublin Airport"],
    ["DUR", -29.6134, 31.1179, "King Shaka International Airport"],
    ["DUS", 51.2895, 6.7668, "Düsseldorf Airport"],
    ["DVO", 7.1255, 125.646, "Francisco Bangoy International Airport"],
    ["DWC", 24.8962, 55.1624, "Al Maktoum International Airport"],
    ["DXB", 25.2498, 55.371, "Dubai International Airport"],
    ["DXN", 28.1799, 77.6118, "Noida International Airport"],
    ["DYG", 29.1047, 110.4428, "Zhangjiajie Hehua International Airport"],
    ["DYU", 38.5437, 68.823, "Dushanbe International Airport"],
    ["DZA", -12.8093, 45.2818, "Dzaoudzi Pamandzi International Airport"],
    ["DZN", 47.709, 67.7381, "Zhezkazgan National Airport"],
    ["EBB", 0.0424, 32.4435, "Entebbe International Airport"],
    ["EBL", 36.236, 43.9466, "Erbil International Airport"],
    ["ECN", 35.1531, 33.5074, "Ercan International Airport"],
    ["EDI", 55.9501, -3.3723, "Edinburgh Airport"],
    ["EDL", 0.4045, 35.2389, "Eldoret International Airport"],
    ["EDO", 39.5525, 27.0102, "Balıkesir Koca Seyit Airport"],
    ["EFL", 38.1201, 20.5005, "Kefalonia International Airport \"Anna Pollatou\""],
    ["EHU", 30.3412, 115.0393, "Ezhou Huahu International Airport"],
    ["EIN", 51.4501, 5.3745, "Eindhoven Airport"],
    ["EIS", 18.4455, -64.5417, "Terrance B. Lettsome International Airport"],
    ["ELP", 31.8099, -106.3756, "El Paso International Airport"],
    ["ELQ", 26.3028, 43.7744, "Prince Naif bin Abdulaziz International Airport"],
    ["ELS", -33.0356, 27.8259, "King Phalo Airport"],
    ["EMA", 52.8311, -1.3281, "East Midlands Airport"],
    ["ENO", -27.2275, -55.8376, "Teniente Ramon A. Ayub Gonzalez International Airport"],
    ["ENU", 6.4737, 7.5605, "Akanu Ibiam International Airport"],
    ["ERF", 50.9783, 10.9607, "Erfurt-Weimar Airport"],
    ["ESB", 40.1281, 32.9951, "Esenboğa International Airport"],
    ["ESM", 0.9785, -79.6266, "Carlos Concha Torres International Airport"],
    ["ETM", 29.727, 35.0141, "Ramon International Airport"],
    ["EUN", 27.1425, -13.2249, "Laayoune Hassan I International Airport"],
    ["EVE", 68.4913, 16.6781, "Harstad/Narvik Airport"],
    ["EVN", 40.1489, 44.3979, "Zvartnots International Airport"],
    ["EWR", 40.6894, -74.1705, "Newark Liberty International Airport"],
    ["EZE", -34.8222, -58.5358, "Ezeiza International Airport - Ministro Pistarini"],
    ["FAE", 62.0633, -7.2758, "Vágar Airport"],
    ["FAO", 37.0159, -7.9709, "Faro - Gago Coutinho International Airport"],
    ["FAT", 36.7758, -119.718, "Fresno Yosemite International Airport"],
    ["FBM", -11.5915, 27.5308, "Lubumbashi International Airport"],
    ["FCO", 41.8045, 12.252, "Rome–Fiumicino Leonardo da Vinci International Airport"],
    ["FDF", 14.591, -61.0032, "Martinique Aimé Césaire International Airport"],
    ["FDH", 47.6713, 9.5115, "Bodensee Airport Friedrichshafen"],
    ["FEZ", 33.9273, -4.978, "Fes Saïss International Airport"],
    ["FIH", -4.3857, 15.4446, "Ndjili International Airport"],
    ["FJR", 25.1084, 56.3281, "Fujairah International Airport"],
    ["FKB", 48.7794, 8.0805, "Karlsruhe Baden-Baden Airport"],
    ["FKI", 0.4816, 25.338, "Bangoka International Airport"],
    ["FLL", 26.0726, -80.1527, "Fort Lauderdale Hollywood International Airport"],
    ["FLN", -27.6703, -48.5525, "Hercílio Luz International Airport"],
    ["FLR", 43.8086, 11.2028, "Florence Airport, Peretola"],
    ["FMM", 47.9881, 10.2382, "Memmingen Allgau Airport"],
    ["FMO", 52.1338, 7.6885, "Münster Osnabrück Airport"],
    ["FNA", 8.6164, -13.1955, "Lungi International Airport"],
    ["FNC", 32.6978, -16.7746, "Cristiano Ronaldo International Airport"],
    ["FNJ", 39.2241, 125.67, "Pyongyang Sunan International Airport"],
    ["FOC", 25.9293, 119.6725, "Fuzhou Changle International Airport"],
    ["FOR", -3.7758, -38.5322, "Pinto Martins International Airport"],
    ["FPO", 26.558, -78.6956, "Grand Bahama International Airport"],
    ["FRA", 50.0267, 8.5584, "Frankfurt Main Airport"],
    ["FRW", -21.1592, 27.4688, "Phillip Gaonwe Matante International Airport"],
    ["FSC", 41.5018, 9.0971, "Figari Sud-Corse Airport"],
    ["FSZ", 34.795, 138.191, "Mount Fuji Shizuoka Airport"],
    ["FUE", 28.4527, -13.8638, "Fuerteventura Airport"],
    ["FUK", 33.5859, 130.451, "Fukuoka Airport"],
    ["GAN", -0.693, 73.1526, "Gan International Airport"],
    ["GAU", 26.1067, 91.5852, "Lokpriya Gopinath Bordoloi International Airport"],
    ["GBE", -24.5552, 25.9182, "Sir Seretse Khama International Airport"],
    ["GCM", 19.2928, -81.3577, "Owen Roberts International Airport"],
    ["GDL", 20.5233, -103.3101, "Guadalajara International Airport"],
    ["GDN", 54.3776, 18.4662, "Gdańsk Lech Wałęsa Airport"],
    ["GEG", 47.6199, -117.534, "Spokane International Airport"],
    ["GEO", 6.4985, -58.2541, "Cheddi Jagan International Airport"],
    ["GES", 6.0572, 125.0962, "General Santos International Airport"],
    ["GHV", 45.7056, 25.5229, "Brașov-Ghimbav International Airport"],
    ["GIB", 36.1517, -5.3498, "Gibraltar Airport"],
    ["GIG", -22.81, -43.2506, "Rio de Janeiro Galeão – Tom Jobim International Airport"],
    ["GJL", 36.7941, 5.8737, "Jijel Ferhat Abbas Airport"],
    ["GLA", 55.8719, -4.4331, "Glasgow Airport"],
    ["GMP", 37.5583, 126.791, "Seoul Gimpo International Airport"],
    ["GND", 12.004, -61.7853, "Maurice Bishop International Airport"],
    ["GNJ", 40.7387, 46.3204, "Ganja International Airport"],
    ["GNY", 37.4457, 38.8956, "Şanlıurfa GAP Airport"],
    ["GOA", 44.412, 8.8407, "Genoa Cristoforo Colombo Airport"],
    ["GOH", 64.1911, -51.6791, "Nuuk International Airport"],
    ["GOI", 15.3801, 73.8333, "Goa Dabolim International Airport"],
    ["GOJ", 56.2274, 43.7852, "Nizhny Novgorod / Strigino International Airport"],
    ["GOM", -1.6668, 29.238, "Goma International Airport"],
    ["GOT", 57.6628, 12.2798, "Göteborg Landvetter Airport"],
    ["GOU", 9.3348, 13.3721, "Garoua International Airport"],
    ["GOX", 15.7443, 73.8606, "Manohar International Airport"],
    ["GRJ", -34.0056, 22.3789, "George Airport"],
    ["GRO", 41.9046, 2.7618, "Girona-Costa Brava Airport"],
    ["GRQ", 53.1191, 6.5777, "Groningen Airport Eelde"],
    ["GRR", 42.8808, -85.5228, "Gerald R. Ford International Airport"],
    ["GRU", -23.4313, -46.47, "São Paulo/Guarulhos–Governor André Franco Montoro International Airport"],
    ["GRV", 43.3881, 45.6998, "Akhmat Kadyrov Grozny International Airport"],
    ["GRZ", 46.9911, 15.4396, "Graz Airport"],
    ["GSM", 26.7546, 55.9024, "Qeshm International Airport"],
    ["GSO", 36.0994, -79.9373, "Piedmont Triad International Airport"],
    ["GSV", 51.7128, 46.1711, "Gagarin International Airport"],
    ["GUA", 14.5829, -90.5275, "La Aurora International Airport"],
    ["GUM", 13.485, 144.7973, "Antonio B. Won Pat International Airport"],
    ["GUW", 47.1213, 51.8203, "Atyrau International Airport"],
    ["GVA", 46.2381, 6.109, "Geneva International Airport"],
    ["GWD", 25.2967, 62.4988, "New Gwadar International Airport"],
    ["GXF", 15.9659, 48.7881, "Seiyun Hadhramaut International Airport"],
    ["GYD", 40.4728, 50.0509, "Heydar Aliyev International Airport"],
    ["GYE", -2.1574, -79.8836, "José Joaquín de Olmedo International Airport"],
    ["GYN", -16.632, -49.2207, "Santa Genoveva International Airport"],
    ["GZT", 36.9472, 37.4787, "Gaziantep Oğuzeli International Airport"],
    ["HAJ", 52.4611, 9.6851, "Hannover Airport"],
    ["HAK", 19.9349, 110.459, "Haikou Meilan International Airport"],
    ["HAM", 53.6304, 9.9882, "Hamburg Helmut Schmidt Airport"],
    ["HAN", 21.2212, 105.807, "Noi Bai International Airport"],
    ["HAQ", 6.7432, 73.1671, "Hanimaadhoo International Airport"],
    ["HAS", 27.4379, 41.6863, "Hail International Airport"],
    ["HAV", 22.9892, -82.4091, "José Martí International Airport"],
    ["HBA", -42.837, 147.513, "Hobart International Airport"],
    ["HBE", 30.9325, 29.6964, "Alexandria International Airport"],
    ["HDY", 6.9332, 100.393, "Hat Yai International Airport"],
    ["HEA", 34.21, 62.2283, "Herat - Khwaja Abdullah Ansari International Airport"],
    ["HEL", 60.3184, 24.9633, "Helsinki Vantaa Airport"],
    ["HER", 35.3397, 25.1803, "Heraklion International Nikos Kazantzakis Airport"],
    ["HET", 40.8497, 111.8246, "Hohhot Baita International Airport"],
    ["HFE", 31.9878, 116.9769, "Hefei Xinqiao International Airport"],
    ["HGA", 9.5141, 44.0835, "Egal International Airport"],
    ["HGH", 30.2361, 120.4289, "Hangzhou Xiaoshan International Airport"],
    ["HHN", 49.9464, 7.2617, "Frankfurt-Hahn Airport"],
    ["HIA", 33.7927, 119.1267, "Huai'an Lianshui Airport"],
    ["HIJ", 34.4361, 132.919, "Hiroshima Airport"],
    ["HIR", -9.428, 160.055, "Honiara International Airport"],
    ["HKD", 41.77, 140.822, "Hakodate Airport"],
    ["HKG", 22.3118, 113.9149, "Hong Kong International Airport"],
    ["HKT", 8.1133, 98.3174, "Phuket International Airport"],
    ["HLA", -25.939, 27.9266, "Lanseria International Airport"],
    ["HLD", 49.2086, 119.8223, "Hulunbuir Hailar Airport"],
    ["HLP", -6.267, 106.8903, "Halim Perdanakusuma International Airport"],
    ["HMB", 26.3425, 31.743, "Suhaj International Airport"],
    ["HMO", 29.0928, -111.053, "General Ignacio L. Pesqueira International Airport"],
    ["HND", 35.5497, 139.787, "Tokyo Haneda International Airport"],
    ["HNL", 21.3184, -157.9257, "Daniel K. Inouye International Airport"],
    ["HOF", 25.2853, 49.4852, "Al-Ahsa International Airport"],
    ["HOG", 20.7851, -76.3155, "Frank Pais International Airport"],
    ["HOU", 29.6453, -95.2768, "William P. Hobby Airport"],
    ["HPH", 20.8174, 106.7243, "Cat Bi International Airport"],
    ["HRB", 45.6234, 126.25, "Harbin Taiping International Airport"],
    ["HRE", -17.9318, 31.0928, "Robert Gabriel Mugabe International Airport"],
    ["HRG", 27.1768, 33.7967, "Hurghada International Airport"],
    ["HSA", 43.3111, 68.5504, "Hazrat Sultan International Airport"],
    ["HSG", 33.1497, 130.302, "Kyushu Saga International Airport"],
    ["HSN", 29.9339, 122.3623, "Zhoushan Putuoshan International Airport"],
    ["HSR", 22.3788, 71.0394, "Rajkot International Airport"],
    ["HSS", 29.1861, 75.7414, "Maharaja Agrasen International Airport"],
    ["HTA", 52.0248, 113.3058, "Chita-Kadala International Airport"],
    ["HUI", 16.4006, 107.7041, "Phu Bai International Airport"],
    ["HUN", 24.0232, 121.618, "Hualien Chiashan Airport"],
    ["HUX", 15.7754, -96.2605, "Bahías de Huatulco International Airport"],
    ["HWR", 30.7485, 75.6298, "Halwara International Airport"],
    ["HYD", 17.2313, 78.4299, "Rajiv Gandhi International Airport"],
    ["IAD", 38.9445, -77.4558, "Washington Dulles International Airport"],
    ["IAH", 29.9844, -95.3414, "George Bush Intercontinental Airport"],
    ["IAR", 57.5607, 40.1574, "Golden Ring Yaroslavl International Airport"],
    ["IAS", 47.1796, 27.6214, "Iaşi International Airport"],
    ["IBR", 36.1815, 140.4144, "Ibaraki Airport"],
    ["IBZ", 38.8729, 1.3731, "Ibiza Airport"],
    ["ICN", 37.4691, 126.451, "Incheon International Airport"],
    ["IDR", 22.7214, 75.8005, "Devi Ahilya Bai Holkar International Airport"],
    ["IFN", 32.7551, 51.8839, "Isfahan Shahid Beheshti International Airport"],
    ["IGU", -25.5942, -54.4894, "Cataratas International Airport"],
    ["IKA", 35.4161, 51.1522, "Imam Khomeini International Airport"],
    ["IKT", 52.2667, 104.3956, "Irkutsk International Airport"],
    ["IKU", 42.5856, 76.7012, "Issyk-Kul International Airport"],
    ["ILO", 10.833, 122.4934, "Iloilo International Airport"],
    ["ILR", 8.4402, 4.4939, "General Tunde Idiagbon International Airport"],
    ["IMF", 24.76, 93.8967, "Bir Tikendrajit International Airport"],
    ["INC", 38.3228, 106.3932, "Yinchuan Hedong International Airport"],
    ["IND", 39.7173, -86.2944, "Indianapolis International Airport"],
    ["INI", 43.3365, 21.8562, "Niš Constantine the Great Airport"],
    ["INN", 47.2603, 11.3439, "Innsbruck Airport"],
    ["IOM", 54.0831, -4.6239, "Isle of Man Airport"],
    ["IPC", -27.1654, -109.421, "Mataveri International Airport"],
    ["IPH", 4.5673, 101.0916, "Sultan Azlan Shah Airport"],
    ["IQQ", -20.5363, -70.1814, "Diego Aracena International Airport"],
    ["IQT", -3.7847, -73.3088, "Coronel FAP Francisco Secada Vignetta International Airport"],
    ["ISB", 33.549, 72.8257, "Islamabad International Airport"],
    ["ISK", 20.1191, 73.9129, "Nashik International Airport"],
    ["IST", 41.2749, 28.7321, "İstanbul Airport"],
    ["ITM", 34.7809, 135.4408, "Osaka Itami International Airport"],
    ["IVL", 68.6073, 27.4053, "Ivalo Airport"],
    ["IXB", 26.6812, 88.3286, "Bagdogra Airport"],
    ["IXC", 30.6735, 76.7885, "Shaheed Bhagat Singh International Airport"],
    ["IXE", 12.9547, 74.8868, "Mangaluru International Airport"],
    ["IXZ", 11.6402, 92.729, "Veer Savarkar International Airport / INS Utkrosh"],
    ["JAF", 9.7923, 80.0701, "Jaffna International Airport"],
    ["JAI", 26.8242, 75.8122, "Jaipur International Airport"],
    ["JAV", 69.2456, -51.0522, "Ilulissat Airport"],
    ["JAX", 30.4925, -81.6878, "Jacksonville International Airport"],
    ["JCL", 48.9482, 14.4283, "České Budějovice South Bohemian Airport"],
    ["JED", 21.6802, 39.1574, "King Abdulaziz International Airport"],
    ["JFK", 40.6394, -73.7793, "John F. Kennedy International Airport"],
    ["JGN", 39.8591, 98.3393, "Jiayuguan International Airport"],
    ["JHB", 1.6413, 103.67, "Senai International Airport"],
    ["JHG", 21.9746, 100.7622, "Xishuangbanna Gasa International Airport"],
    ["JIB", 11.5473, 43.1595, "Djibouti-Ambouli Airport"],
    ["JIJ", 9.3319, 42.9118, "Gerad Wilwal International Airport"],
    ["JJN", 24.7959, 118.5886, "Quanzhou Jinjiang International Airport"],
    ["JNB", -26.1401, 28.2468, "O.R. Tambo International Airport"],
    ["JPA", -7.1487, -34.9506, "Presidente Castro Pinto International Airport"],
    ["JRO", -3.427, 37.0735, "Kilimanjaro International Airport"],
    ["JTR", 36.4, 25.4786, "Santorini International Airport"],
    ["JUB", 4.872, 31.6011, "Juba International Airport"],
    ["JUJ", -24.3928, -65.0978, "Gobernador Horacio Guzman International Airport"],
    ["JUL", -15.4677, -70.1565, "Inca Manco Capac International Airport"],
    ["KAD", 10.696, 7.3201, "Kaduna International Airport"],
    ["KAN", 12.0456, 8.5236, "Mallam Aminu Kano International Airport"],
    ["KBL", 34.5659, 69.2123, "Kabul International Airport"],
    ["KBV", 8.0956, 98.989, "Krabi International Airport"],
    ["KCH", 1.4874, 110.3529, "Kuching International Airport"],
    ["KCZ", 33.5452, 133.6702, "Kochi Ryoma Airport"],
    ["KDH", 31.5058, 65.848, "Ahmad Shah Baba International Airport"],
    ["KDU", 35.3387, 75.5386, "Skardu International Airport"],
    ["KEF", 63.985, -22.6056, "Keflavik International Airport"],
    ["KEJ", 55.2701, 86.1072, "Alexei Leonov Kemerovo International Airport"],
    ["KER", 30.2713, 56.9497, "Ayatollah Hashemi Rafsanjani International Airport"],
    ["KGD", 54.8916, 20.5986, "Khrabrovo Airport"],
    ["KGF", 49.6708, 73.3344, "Sary-Arka Airport"],
    ["KGL", -1.9686, 30.1395, "Kigali International Airport"],
    ["KGS", 36.7945, 27.0911, "Kos International Airport \"Ippokratis\""],
    ["KHG", 39.5423, 76.0202, "Kashgar Laining International Airport"],
    ["KHH", 22.5771, 120.35, "Kaohsiung International Airport"],
    ["KHI", 24.9065, 67.1608, "Jinnah International Airport"],
    ["KHN", 28.8648, 115.9027, "Nanchang Changbei International Airport"],
    ["KIH", 26.5254, 53.9805, "Kish International Airport"],
    ["KIJ", 37.9542, 139.1122, "Niigata Airport"],
    ["KIK", 35.4695, 44.3489, "Kirkuk International Airport"],
    ["KIM", -28.8054, 24.7649, "Kimberley Airport"],
    ["KIN", 17.9357, -76.7875, "Norman Manley International Airport"],
    ["KIS", -0.0861, 34.7289, "Kisumu International Airport"],
    ["KIX", 34.4273, 135.244, "Kansai International Airport"],
    ["KJA", 56.1757, 92.4858, "Krasnoyarsk International Airport"],
    ["KKJ", 33.8459, 131.035, "Kitakyushu Airport"],
    ["KLO", 11.6794, 122.376, "Kalibo International Airport"],
    ["KLU", 46.6425, 14.3377, "Klagenfurt Airport"],
    ["KMG", 25.1103, 102.9367, "Kunming Changshui International Airport"],
    ["KMI", 31.8772, 131.449, "Miyazaki Airport"],
    ["KMJ", 32.8373, 130.855, "Kumamoto Airport"],
    ["KMQ", 36.3934, 136.4069, "Komatsu Airport / JASDF Komatsu Air Base"],
    ["KMS", 6.7146, -1.5908, "Prempeh I International Airport"],
    ["KNO", 3.6378, 98.8706, "Kualanamu International Airport"],
    ["KOA", 19.7388, -156.0456, "Ellison Onizuka Kona International Airport at Keāhole"],
    ["KOJ", 31.8034, 130.719, "Kagoshima Airport"],
    ["KOS", 10.5706, 103.6321, "Sihanouk International Airport"],
    ["KOV", 53.3291, 69.5946, "Kokshetau International Airport"],
    ["KQT", 37.8663, 68.8645, "Bokhtar International Airport"],
    ["KRK", 50.0777, 19.7848, "Kraków John Paul II International Airport"],
    ["KRN", 67.822, 20.3368, "Kiruna Airport"],
    ["KRR", 45.0345, 39.1742, "Krasnodar Pashkovsky International Airport"],
    ["KRS", 58.2042, 8.0854, "Kristiansand Airport"],
    ["KRT", 15.5895, 32.5532, "Khartoum International Airport"],
    ["KSA", 5.357, 162.958, "Kosrae International Airport"],
    ["KSF", 51.4184, 9.3916, "Kassel Airport"],
    ["KSN", 53.2069, 63.5503, "Kostanay International Airport"],
    ["KTI", 11.36, 104.9213, "Techo International Airport"],
    ["KTM", 27.6966, 85.3591, "Tribhuvan International Airport"],
    ["KTT", 67.701, 24.8468, "Kittilä International Airport"],
    ["KTW", 50.476, 19.0807, "Katowice Wojciech Korfanty International Airport"],
    ["KUF", 53.5049, 50.1643, "Kurumoch International Airport"],
    ["KUL", 2.7456, 101.71, "Kuala Lumpur International Airport"],
    ["KUN", 54.964, 24.0858, "Kaunas International Airport"],
    ["KUO", 63.0071, 27.7978, "Kuopio Airport"],
    ["KUT", 42.1774, 42.4854, "David the Builder Kutaisi International Airport"],
    ["KVA", 40.9133, 24.6192, "Kavala Alexander the Great International Airport"],
    ["KWE", 26.5418, 106.804, "Guiyang Longdongbao International Airport"],
    ["KWI", 29.2245, 47.9698, "Kuwait International Airport"],
    ["KWL", 25.2198, 110.0396, "Guilin Liangjiang International Airport"],
    ["KYA", 37.979, 32.5619, "Konya Airport"],
    ["KZN", 55.6062, 49.2787, "Kazan International Airport"],
    ["KZO", 44.7069, 65.5925, "Korkyt Ata International Airport"],
    ["LAE", -6.568, 146.7265, "Nadzab Tomodachi International Airport"],
    ["LAO", 18.1751, 120.531, "Laoag International Airport"],
    ["LAQ", 32.789, 21.9549, "Al Abraq International Airport"],
    ["LAS", 36.0834, -115.1518, "Harry Reid International Airport"],
    ["LAX", 33.9425, -118.408, "Los Angeles International Airport"],
    ["LBA", 53.8659, -1.6606, "Leeds Bradford Airport"],
    ["LBD", 40.2154, 69.6947, "Khujand International Airport"],
    ["LBV", 0.459, 9.4121, "Libreville Leon M'ba International Airport"],
    ["LCA", 34.8751, 33.6249, "Larnaca International Airport"],
    ["LCJ", 51.7219, 19.3981, "Łódź Władysław Reymont Airport"],
    ["LED", 59.8003, 30.2625, "Pulkovo Airport"],
    ["LEJ", 51.4207, 12.2327, "Leipzig/Halle Airport"],
    ["LFW", 6.1656, 1.2545, "Lomé–Tokoin International Airport"],
    ["LGA", 40.7772, -73.8726, "LaGuardia Airport"],
    ["LGB", 33.8165, -118.1499, "Long Beach International Airport"],
    ["LGK", 6.3297, 99.7287, "Langkawi International Airport"],
    ["LGW", 51.1487, -0.1857, "London Gatwick Airport"],
    ["LHE", 31.5216, 74.4036, "Allama Iqbal International Airport"],
    ["LHR", 51.4707, -0.4599, "London Heathrow Airport"],
    ["LHW", 36.5152, 103.62, "Lanzhou Zhongchuan International Airport"],
    ["LIH", 21.9744, -159.3371, "Lihue Airport"],
    ["LIL", 50.5666, 3.1024, "Lille Airport"],
    ["LIM", -12.0219, -77.1143, "Jorge Chávez International Airport"],
    ["LIN", 45.4451, 9.2767, "Milano Linate Airport"],
    ["LIR", 10.5933, -85.5444, "Daniel Oduber Quirós International Airport"],
    ["LIS", 38.7813, -9.1359, "Lisbon Humberto Delgado Airport"],
    ["LJG", 26.6775, 100.2449, "Lijiang Sanyi International Airport"],
    ["LJU", 46.2237, 14.4576, "Ljubljana Jože Pučnik Airport"],
    ["LKO", 26.7606, 80.8893, "Chaudhary Charan Singh International Airport"],
    ["LLA", 65.5438, 22.122, "Luleå Airport"],
    ["LLW", -13.7894, 33.781, "Kamuzu International Airport"],
    ["LNZ", 48.2354, 14.1881, "Linz-Hörsching Airport"],
    ["LOP", -8.76, 116.2782, "Lombok International Airport"],
    ["LOS", 6.5774, 3.3212, "Murtala Muhammed International Airport"],
    ["LPA", 27.9319, -15.3866, "Gran Canaria Airport"],
    ["LPB", -16.5103, -68.1894, "El Alto International Airport"],
    ["LPI", 58.4049, 15.6845, "Linköping City Airport"],
    ["LPL", 53.3349, -2.8496, "Liverpool John Lennon Airport"],
    ["LPP", 61.0446, 28.1447, "Lappeenranta Airport"],
    ["LPQ", 19.9043, 102.1672, "Luang Phabang International Airport"],
    ["LRM", 18.4522, -68.9111, "Casa De Campo International Airport"],
    ["LTN", 51.8747, -0.3683, "London Luton Airport"],
    ["LTO", 25.9895, -111.3484, "Loreto International Airport"],
    ["LUN", -15.3308, 28.4527, "Kenneth Kaunda International Airport"],
    ["LUX", 49.6268, 6.2121, "Luxembourg-Findel International Airport"],
    ["LUZ", 51.2402, 22.7135, "Lublin Airport"],
    ["LVI", -17.8215, 25.8196, "Harry Mwanga Nkumbula International Airport"],
    ["LWN", 40.7504, 43.8593, "Shirak International Airport"],
    ["LXA", 29.298, 90.912, "Lhasa Gonggar International Airport"],
    ["LXR", 25.671, 32.7064, "Luxor International Airport"],
    ["LYA", 34.7411, 112.388, "Luoyang Beijiao Airport"],
    ["LYG", 34.4141, 119.179, "Lianyungang Huaguoshan International Airport"],
    ["LYP", 31.3649, 72.9953, "Faisalabad International Airport"],
    ["LYS", 45.726, 5.0901, "Lyon Saint-Exupéry Airport"],
    ["MAA", 12.99, 80.1693, "Chennai International Airport"],
    ["MAD", 40.4934, -3.5722, "Adolfo Suárez Madrid–Barajas Airport"],
    ["MAH", 39.8626, 4.2187, "Menorca Airport"],
    ["MAJ", 7.0651, 171.2717, "Marshall Islands International Airport"],
    ["MAN", 53.3494, -2.2795, "Manchester Airport"],
    ["MAO", -3.0386, -60.0497, "Eduardo Gomes International Airport"],
    ["MAR", 10.5575, -71.7293, "La Chinita International Airport"],
    ["MBA", -4.0348, 39.5942, "Moi International Airport"],
    ["MBJ", 18.5034, -77.9132, "Sangster International Airport"],
    ["MCI", 39.3017, -94.7139, "Kansas City International Airport"],
    ["MCO", 28.4294, -81.309, "Orlando International Airport"],
    ["MCT", 23.6002, 58.2853, "Muscat International Airport"],
    ["MCX", 42.8168, 47.6523, "Makhachkala Uytash International Airport"],
    ["MCY", -26.5933, 153.0832, "Sunshine Coast Airport"],
    ["MCZ", -9.5126, -35.7918, "Zumbi dos Palmares International Airport"],
    ["MDC", 1.5486, 124.9262, "Sam Ratulangi International Airport"],
    ["MDE", 6.1645, -75.4231, "Jose Maria Córdova International Airport"],
    ["MDL", 21.7022, 95.9779, "Mandalay International Airport"],
    ["MDW", 41.786, -87.7524, "Chicago Midway International Airport"],
    ["MDZ", -32.8317, -68.7929, "Governor Francisco Gabrielli International Airport"],
    ["MED", 24.5534, 39.7051, "Prince Mohammad Bin Abdulaziz Airport"],
    ["MEL", -37.6707, 144.8379, "Melbourne Airport"],
    ["MEM", 35.0438, -89.9763, "Frederick W. Smith International Airport"],
    ["MEX", 19.4358, -99.0703, "Mexico City Benito Juárez International Airport"],
    ["MFM", 22.1496, 113.592, "Macau International Airport"],
    ["MFU", -13.2589, 31.9366, "Mfuwe International Airport"],
    ["MGA", 12.1415, -86.1682, "Augusto C. Sandino (Managua) International Airport"],
    ["MGQ", 2.0144, 45.3047, "Aden Adde International Airport"],
    ["MHD", 36.2348, 59.6429, "Mashhad International Airport"],
    ["MIA", 25.796, -80.2898, "Miami International Airport"],
    ["MID", 20.9305, -89.6455, "Manuel Crescencio Rejón International Airport"],
    ["MIU", 11.8542, 13.0807, "Maiduguri International Airport"],
    ["MJI", 32.8918, 13.2879, "Mitiga International Airport"],
    ["MJN", -15.6668, 46.3512, "Amborovy Airport"],
    ["MKE", 42.9472, -87.8966, "General Mitchell International Airport"],
    ["MLA", 35.8459, 14.4915, "Malta International Airport"],
    ["MLE", 4.1918, 73.5291, "Velana International Airport"],
    ["MLM", 19.8499, -101.025, "General Francisco J. Mujica International Airport"],
    ["MMK", 68.7817, 32.7508, "Emperor Nicholas II Murmansk Airport"],
    ["MMX", 55.5356, 13.3763, "Malmö Sturup Airport"],
    ["MNI", 16.7918, -62.1932, "John A. Osborne Airport"],
    ["MNL", 14.5086, 121.02, "Ninoy Aquino International Airport"],
    ["MPL", 43.5762, 3.963, "Montpellier-Méditerranée Airport"],
    ["MPM", -25.9208, 32.5726, "Maputo Airport"],
    ["MQF", 53.392, 58.7552, "Magnitogorsk International Airport"],
    ["MQP", -25.3833, 31.1053, "Kruger Mpumalanga International Airport"],
    ["MRS", 43.4381, 5.2125, "Marseille Provence Airport"],
    ["MRU", -20.4302, 57.6836, "Sir Seewoosagur Ramgoolam International Airport"],
    ["MRV", 44.2251, 43.0819, "Mineralnye Vody Airport"],
    ["MSP", 44.8801, -93.2217, "Minneapolis–Saint Paul International Airport / Wold–Chamberlain Field"],
    ["MSQ", 53.8881, 28.04, "Minsk National Airport"],
    ["MST", 50.9111, 5.7694, "Maastricht Aachen Airport"],
    ["MSU", -29.4563, 27.5545, "Moshoeshoe I International Airport"],
    ["MSY", 29.9934, -90.2647, "Louis Armstrong New Orleans International Airport"],
    ["MTY", 25.7785, -100.107, "Monterrey International Airport"],
    ["MUB", -19.9705, 23.4314, "Maun International Airport"],
    ["MUC", 48.3538, 11.7861, "Munich Airport"],
    ["MUH", 31.3243, 27.2223, "Mersa Matruh International Airport"],
    ["MUX", 30.2032, 71.4191, "Multan International Airport"],
    ["MVD", -34.8356, -56.0265, "Carrasco General Cesáreo L. Berisso International Airport"],
    ["MWX", 34.9914, 126.3828, "Muan International Airport"],
    ["MWZ", -2.4466, 32.936, "Mwanza International Airport"],
    ["MXP", 45.6306, 8.7281, "Milan Malpensa International Airport"],
    ["MYJ", 33.8269, 132.7001, "Matsuyama Airport"],
    ["MYR", 33.6797, -78.9283, "Myrtle Beach International Airport"],
    ["MZG", 23.5687, 119.628, "Penghu Magong Airport"],
    ["MZR", 36.7041, 67.2105, "Mazar-i-Sharif International Airport"],
    ["MZT", 23.1628, -106.2645, "General Rafael Buelna International Airport"],
    ["NAG", 21.0922, 79.0472, "Dr. Babasaheb Ambedkar International Airport"],
    ["NAJ", 39.1888, 45.4584, "Nakhchivan International Airport"],
    ["NAN", -17.7618, 177.4378, "Nadi International Airport"],
    ["NAP", 40.886, 14.2908, "Naples International Airport"],
    ["NAS", 25.039, -77.4662, "Lynden Pindling International Airport"],
    ["NAT", -5.7698, -35.3666, "Rio Grande do Norte/São Gonçalo do Amarante–Governador Aluízio Alves International Airport"],
    ["NAV", 38.7719, 34.5345, "Nevşehir Kapadokya Airport"],
    ["NBJ", -9.0507, 13.4991, "Dr. Antonio Agostinho Neto International Airport"],
    ["NBO", -1.3189, 36.9282, "Jomo Kenyatta International Airport"],
    ["NCE", 43.6584, 7.2159, "Nice-Côte d'Azur Airport"],
    ["NCL", 55.038, -1.6896, "Newcastle International Airport"],
    ["NCU", 42.4884, 59.6233, "Nukus International Airport"],
    ["NDB", 20.9324, -17.0302, "Nouadhibou International Airport"],
    ["NDG", 47.23, 123.9142, "Qiqihar Sanjiazi Airport"],
    ["NDJ", 12.1337, 15.034, "N'Djamena International Airport"],
    ["NDR", 34.9888, -3.0282, "Nador Al Aaroui International Airport"],
    ["NGB", 29.8267, 121.462, "Ningbo Lishe International Airport"],
    ["NGO", 34.8584, 136.805, "Chubu Centrair International Airport"],
    ["NGS", 32.9169, 129.914, "Nagasaki Airport"],
    ["NIM", 13.4815, 2.1836, "Diori Hamani International Airport"],
    ["NJC", 60.9493, 76.4836, "Nizhnevartovsk Airport"],
    ["NJF", 31.9911, 44.405, "Al Najaf International Airport"],
    ["NKC", 18.31, -15.9697, "Nouakchott–Oumtounsy International Airport"],
    ["NKG", 31.735, 118.8659, "Nanjing Lukou International Airport"],
    ["NLA", -12.9651, 28.5156, "Simon Mwansa Kapwepwe International Airport"],
    ["NLU", 19.7438, -99.0151, "Felipe Ángeles International Airport"],
    ["NMA", 40.9846, 71.5578, "Namangan International Airport"],
    ["NMI", 18.9846, 73.0653, "Navi Mumbai International Airport"],
    ["NNG", 22.5981, 108.1819, "Nanning Wuxu International Airport"],
    ["NOC", 53.9104, -8.817, "Ireland West Airport Knock"],
    ["NOS", -13.3121, 48.3148, "Nosy Be International Airport"],
    ["NOU", -22.0146, 166.213, "La Tontouta International Airport"],
    ["NQN", -38.949, -68.1557, "Presidente Perón International Airport"],
    ["NQZ", 51.027, 71.4671, "Nursultan Nazarbayev International Airport"],
    ["NRN", 51.6014, 6.1412, "Weeze (Niederrhein) Airport"],
    ["NRT", 35.7686, 140.3887, "Narita International Airport"],
    ["NSI", 3.7226, 11.5533, "Yaoundé Nsimalen International Airport"],
    ["NSK", 69.308, 87.3259, "Alykel International Airport"],
    ["NTE", 47.1532, -1.6107, "Nantes Atlantique Airport"],
    ["NTL", -32.7961, 151.835, "Newcastle Airport"],
    ["NUE", 49.4987, 11.0781, "Nuremberg Airport"],
    ["NUM", 27.9243, 35.2936, "Neom Bay Airport"],
    ["NVT", -26.8794, -48.651, "Ministro Victor Konder International Airport"],
    ["NYO", 58.7897, 16.9115, "Stockholm Skavsta Airport"],
    ["NYT", 19.6235, 96.201, "Nay Pyi Taw International Airport"],
    ["OAK", 37.7201, -122.2212, "Oakland San Francisco Bay Airport"],
    ["OAX", 16.9988, -96.7261, "Xoxocotlán International Airport"],
    ["OCS", 0.9109, 9.3303, "Corisco International Airport"],
    ["ODE", 55.4753, 10.3272, "Odense Hans Christian Andersen Airport"],
    ["OEC", -9.1984, 124.3379, "Oecusse Route of the Sandalwood International Airport"],
    ["OGG", 20.8963, -156.4318, "Kahului International Airport"],
    ["OHD", 41.18, 20.7423, "Ohrid St. Paul the Apostle Airport"],
    ["OHS", 24.386, 56.6254, "Suhar International Airport"],
    ["OKA", 26.1924, 127.6398, "Naha International Airport"],
    ["OKC", 35.3934, -97.5982, "OKC Will Rogers World Airport"],
    ["OKJ", 34.7569, 133.855, "Okayama Momotaro Airport"],
    ["OLB", 40.899, 9.5185, "Olbia Costa Smeralda Airport"],
    ["OMA", 41.3032, -95.8941, "Eppley Airfield"],
    ["OMO", 43.2825, 17.8461, "Mostar International Airport"],
    ["OMR", 47.0253, 21.9025, "Oradea International Airport"],
    ["OMS", 54.9631, 73.3124, "Omsk Central Airport"],
    ["ONT", 34.056, -117.601, "Ontario International Airport"],
    ["OOL", -28.166, 153.5066, "Gold Coast Airport"],
    ["OPO", 41.2481, -8.6814, "Francisco de Sá Carneiro Airport"],
    ["ORD", 41.9786, -87.9048, "Chicago O'Hare International Airport"],
    ["ORF", 36.8953, -76.201, "Norfolk International Airport"],
    ["ORK", 51.8413, -8.4911, "Cork International Airport"],
    ["ORN", 35.6206, -0.6225, "Oran Es-Sénia (Ahmed Ben Bella) International Airport"],
    ["ORU", -17.9562, -67.0758, "Juan Mendoza International Airport"],
    ["ORY", 48.7295, 2.359, "Paris-Orly Airport"],
    ["OSL", 60.1939, 11.1004, "Oslo-Gardermoen International Airport"],
    ["OSR", 49.6963, 18.1111, "Leoš Janáček Airport Ostrava"],
    ["OSS", 40.609, 72.7933, "Osh International Airport"],
    ["OST", 51.1998, 2.8747, "Ostend-Bruges International Airport"],
    ["OTP", 44.5718, 26.1033, "Bucharest Henri Coandă International Airport"],
    ["OUA", 12.3532, -1.5124, "Ouagadougou Thomas Sankara International Airport"],
    ["OUD", 34.7896, -1.926, "Oujda Angads Airport"],
    ["OUL", 64.9301, 25.3546, "Oulu Airport"],
    ["OVB", 55.0198, 82.6187, "Novosibirsk Tolmachevo Airport"],
    ["OVD", 43.5636, -6.0346, "Asturias Airport"],
    ["OXB", 11.8943, -15.6536, "Osvaldo Vieira International Airport"],
    ["OZG", 30.2658, -5.8608, "Zagora Airport"],
    ["OZZ", 30.9391, -6.9094, "Ouarzazate International Airport"],
    ["PAD", 51.6125, 8.6175, "Paderborn Lippstadt Airport"],
    ["PAP", 18.58, -72.2926, "Toussaint Louverture International Airport"],
    ["PBC", 19.1585, -98.3716, "Hermanos Serdán International Airport"],
    ["PBH", 27.4032, 89.4246, "Paro International Airport"],
    ["PBM", 5.4528, -55.1878, "Johan Adolf Pengel International Airport"],
    ["PCL", -8.3781, -74.5745, "Cap FAP David Abenzur Rengifo International Airport"],
    ["PDG", -0.786, 100.2804, "Minangkabau International Airport"],
    ["PDL", 37.7412, -25.6979, "João Paulo II Airport"],
    ["PDV", 42.0678, 24.8508, "Plovdiv International Airport"],
    ["PDX", 45.5887, -122.598, "Portland International Airport"],
    ["PED", 50.015, 15.7398, "Pardubice Airport"],
    ["PEE", 57.9145, 56.0212, "Perm International Airport"],
    ["PEG", 43.0959, 12.5132, "Perugia San Francesco d'Assisi – Umbria International Airport"],
    ["PEK", 40.0773, 116.5967, "Beijing Capital International Airport"],
    ["PEN", 5.2963, 100.2762, "Penang International Airport"],
    ["PER", -31.9403, 115.967, "Perth International Airport"],
    ["PEV", 45.9889, 18.242, "Pécs-Pogány International Airport"],
    ["PEW", 33.9939, 71.5146, "Bacha Khan International Airport"],
    ["PFO", 34.718, 32.4857, "Paphos International Airport"],
    ["PHC", 5.0155, 6.9496, "Port Harcourt International Airport"],
    ["PHE", -20.3828, 118.6298, "Port Hedland International Airport"],
    ["PHH", 28.1838, 84.0147, "Pokhara International Airport"],
    ["PHL", 39.8719, -75.2411, "Philadelphia International Airport"],
    ["PHX", 33.4353, -112.0059, "Phoenix Sky Harbor International Airport"],
    ["PIE", 27.9102, -82.6874, "St. Petersburg Clearwater International Airport"],
    ["PIK", 55.5015, -4.5772, "Glasgow Prestwick Airport"],
    ["PIT", 40.4915, -80.2329, "Pittsburgh International Airport"],
    ["PKC", 53.1687, 158.4511, "Yelizovo Airport"],
    ["PKX", 39.5013, 116.414, "Beijing Daxing International Airport"],
    ["PKZ", 15.134, 105.7799, "Pakse International Airport"],
    ["PLQ", 55.9732, 21.0939, "Palanga International Airport"],
    ["PLS", 21.7737, -72.2683, "Providenciales International Airport"],
    ["PLX", 50.3513, 80.2344, "Semei International Airport"],
    ["PLZ", -33.9897, 25.6174, "Chief Dawid Stuurman International Airport"],
    ["PMC", -41.4431, -73.0941, "El Tepual International Airport"],
    ["PMI", 39.5517, 2.7388, "Palma de Mallorca Airport"],
    ["PMO", 38.176, 13.091, "Falcone–Borsellino Airport"],
    ["PMV", 10.9126, -63.9666, "Del Caribe Santiago Mariño International Airport"],
    ["PNK", -0.1523, 109.4045, "Supadio International Airport"],
    ["PNQ", 18.5821, 73.9197, "Pune International Airport"],
    ["PNR", -4.816, 11.8866, "Antonio Agostinho-Neto International Airport"],
    ["PNS", 30.4727, -87.1866, "Pensacola International Airport"],
    ["POA", -29.994, -51.1675, "Porto Alegre-Salgado Filho International Airport"],
    ["POG", -0.7117, 8.7544, "Port Gentil International Airport"],
    ["POM", -9.4434, 147.22, "Port Moresby Jacksons International Airport"],
    ["POS", 10.5953, -61.3376, "Piarco International Airport"],
    ["POZ", 52.4216, 16.8234, "Poznań-Ławica Airport"],
    ["PPG", -14.331, -170.71, "Pago Pago International Airport"],
    ["PPK", 54.7756, 69.1874, "Petropavl International Airport"],
    ["PPS", 9.742, 118.7591, "Puerto Princesa International Airport / PAF Antonio Bautista Air Base"],
    ["PPT", -17.5535, -149.6069, "Fa'a'ā International Airport"],
    ["PQC", 10.1698, 103.9935, "Phú Quốc International Airport"],
    ["PRG", 50.1009, 14.2599, "Václav Havel Airport Prague"],
    ["PRN", 42.5728, 21.0358, "Priština Adem Jashari International Airport"],
    ["PSA", 43.6839, 10.3927, "Pisa International Airport"],
    ["PSD", 31.2793, 32.2406, "Port Said International Airport"],
    ["PSP", 33.8297, -116.507, "Palm Springs International Airport"],
    ["PSR", 42.4311, 14.183, "Abruzzo Airport"],
    ["PTG", -23.8453, 29.4586, "Polokwane International Airport"],
    ["PTP", 16.2654, -61.5328, "Maryse Condé International Airport"],
    ["PTY", 9.0714, -79.3835, "Tocumen International Airport"],
    ["PUJ", 18.5671, -68.3646, "Punta Cana International Airport"],
    ["PUQ", -53.0026, -70.8546, "President Carlos Ibáñez International Airport"],
    ["PUS", 35.1795, 128.938, "Gimhae International Airport"],
    ["PUY", 44.8935, 13.9222, "Pula Airport"],
    ["PVD", 41.725, -71.4257, "Rhode Island T. F. Green International Airport"],
    ["PVG", 31.1434, 121.805, "Shanghai Pudong International Airport"],
    ["PVH", -8.7085, -63.9023, "Governador Jorge Teixeira de Oliveira International Airport"],
    ["PVR", 20.6799, -105.2544, "Puerto Vallarta International Airport"],
    ["PWM", 43.6462, -70.3093, "Portland International Jetport"],
    ["PWQ", 52.195, 77.0731, "Pavlodar International Airport"],
    ["PYK", 35.7761, 50.8267, "Payam International Airport"],
    ["PZO", 8.2885, -62.7604, "General Manuel Carlos Piar International Airport"],
    ["PZU", 19.4346, 37.2341, "Port Sudan New International Airport"],
    ["QRO", 20.6188, -100.1864, "Querétaro Intercontinental Airport"],
    ["RAI", 14.9411, -23.4847, "Nelson Mandela International Airport"],
    ["RAK", 31.6048, -8.0358, "Marrakesh Menara Airport"],
    ["RAR", -21.2027, -159.806, "Rarotonga International Airport"],
    ["RBA", 34.0515, -6.7515, "Rabat-Salé Airport"],
    ["RBR", -9.869, -67.894, "Rio Branco-Plácido de Castro International Airport"],
    ["RDU", 35.8787, -78.7873, "Raleigh-Durham International Airport"],
    ["REC", -8.1275, -34.923, "Recife/Guararapes - Gilberto Freyre International Airport"],
    ["RES", -27.4499, -59.0561, "Resistencia International Airport"],
    ["REU", 41.1475, 1.1684, "Reus Airport"],
    ["RGL", -51.6088, -69.3089, "Piloto Civil Norberto Fernández International Airport"],
    ["RGN", 16.9073, 96.1332, "Yangon International Airport"],
    ["RHO", 36.4054, 28.0862, "Rhodes International Airport \"Diagoras\""],
    ["RIC", 37.5052, -77.3197, "Richmond International Airport"],
    ["RIX", 56.9208, 23.9707, "Riga International Airport"],
    ["RIY", 14.6622, 49.3753, "Riyan International Airport"],
    ["RJK", 45.2164, 14.5709, "Rijeka Airport"],
    ["RKT", 25.6135, 55.9388, "Ras Al Khaimah International Airport"],
    ["RKZ", 29.3509, 89.2992, "Xigaze Peace Airport / Shigatse Air Base"],
    ["RMF", 25.5555, 34.5924, "Marsa Alam International Airport"],
    ["RMI", 44.02, 12.6122, "Federico Fellini International Airport"],
    ["RML", 6.8216, 79.8859, "Colombo Ratmalana International Airport"],
    ["RMO", 46.9277, 28.9317, "Chişinău International Airport"],
    ["RMQ", 24.2647, 120.621, "Taichung International Airport / Ching Chuang Kang Air Base"],
    ["RMU", 37.8029, -1.1249, "Region of Murcia International Airport"],
    ["RNO", 39.4991, -119.768, "Reno Tahoe International Airport"],
    ["ROB", 6.2338, -10.3623, "Roberts International Airport"],
    ["ROC", 43.1189, -77.6724, "Frederick Douglass Greater Rochester International Airport"],
    ["ROP", 14.1733, 145.2411, "Rota International Airport"],
    ["ROR", 7.367, 134.5441, "Roman Tmetuchl International Airport"],
    ["ROS", -32.9036, -60.785, "Rosario Islas Malvinas International Airport"],
    ["RSI", 25.628, 37.0889, "Red Sea International Airport"],
    ["RSW", 26.5347, -81.7528, "Southwest Florida International Airport"],
    ["RTB", 16.3168, -86.523, "Juan Manuel Gálvez International Airport"],
    ["RTM", 51.9569, 4.4372, "Rotterdam The Hague Airport"],
    ["RUH", 24.9576, 46.6988, "King Khalid International Airport"],
    ["RUN", -20.8901, 55.5189, "Roland Garros Airport"],
    ["RVN", 66.5633, 25.8298, "Rovaniemi Airport"],
    ["RZE", 50.1098, 22.0242, "Rzeszów-Jasionka Airport"],
    ["SAG", 19.6892, 74.3737, "Shirdi International Airport"],
    ["SAH", 15.4763, 44.2197, "Sanaa International Airport"],
    ["SAI", 13.3697, 104.2238, "Siem Reap-Angkor International Airport"],
    ["SAL", 13.4445, -89.0558, "El Salvador International Airport Saint Óscar Arnulfo Romero y Galdámez"],
    ["SAN", 32.7336, -117.19, "San Diego International Airport"],
    ["SAP", 15.4526, -87.9236, "Ramón Villeda Morales International Airport"],
    ["SAT", 29.5337, -98.4698, "San Antonio International Airport"],
    ["SAV", 32.1266, -81.2, "Savannah Hilton Head International Airport"],
    ["SAW", 40.8986, 29.3092, "Istanbul Sabiha Gökçen International Airport"],
    ["SBD", 34.0967, -117.2366, "San Bernardino International Airport"],
    ["SBZ", 45.7858, 24.0867, "Sibiu International Airport"],
    ["SCL", -33.3903, -70.7947, "Comodoro Arturo Merino Benítez International Airport"],
    ["SCO", 43.8601, 51.0909, "Aktau International Airport"],
    ["SCQ", 42.8963, -8.4151, "Santiago-Rosalía de Castro Airport"],
    ["SCR", 61.1651, 12.8335, "Scandinavian Mountains Airport"],
    ["SCU", 19.9747, -75.8355, "Antonio Maceo International Airport"],
    ["SCV", 47.6875, 26.3541, "Suceava Ștefan cel Mare International Airport"],
    ["SDF", 38.1706, -85.7351, "Louisville Muhammad Ali International Airport"],
    ["SDJ", 38.1397, 140.917, "Sendai Airport"],
    ["SDQ", 18.4297, -69.6689, "Las Américas International Airport"],
    ["SDU", -22.9104, -43.1628, "Santos Dumont Airport"],
    ["SEA", 47.4479, -122.3103, "Seattle–Tacoma International Airport"],
    ["SEZ", -4.6743, 55.5218, "Seychelles International Airport"],
    ["SFB", 28.7743, -81.2346, "Orlando Sanford International Airport"],
    ["SFO", 37.6198, -122.3748, "San Francisco International Airport"],
    ["SFS", 14.7948, 120.2719, "Subic Bay International Airport / Naval Air Station Cubi Point"],
    ["SGC", 61.3405, 73.4058, "Surgut International Airport"],
    ["SGN", 10.8188, 106.652, "Tan Son Nhat International Airport"],
    ["SHA", 31.1981, 121.3343, "Shanghai Hongqiao International Airport"],
    ["SHE", 41.6398, 123.4837, "Shenyang Taoxian International Airport"],
    ["SHJ", 25.3286, 55.5172, "Sharjah International Airport"],
    ["SHO", -26.3586, 31.7169, "King Mswati III International Airport"],
    ["SID", 16.7414, -22.9494, "Amílcar Cabral International Airport"],
    ["SIN", 1.3502, 103.994, "Singapore Changi Airport"],
    ["SJC", 37.3625, -121.9292, "Mineta San Jose International Airport"],
    ["SJD", 23.1519, -109.7207, "Los Cabos International Airport"],
    ["SJJ", 43.8246, 18.3315, "Sarajevo International Airport"],
    ["SJO", 9.9939, -84.2088, "Juan Santamaría International Airport"],
    ["SJU", 18.4394, -66.0018, "Luis Munoz Marin International Airport"],
    ["SJW", 38.2807, 114.697, "Shijiazhuang Zhengding International Airport"],
    ["SKB", 17.3108, -62.7191, "Robert L. Bradshaw International Airport"],
    ["SKD", 39.7018, 66.9815, "Samarkand International Airport"],
    ["SKG", 40.5193, 22.97, "Thessaloniki Macedonia International Airport"],
    ["SKO", 12.9157, 5.2075, "Sadiq Abubakar III International Airport"],
    ["SKP", 41.9581, 21.6226, "Skopje International Airport"],
    ["SKT", 32.5359, 74.3646, "Sialkot International Airport"],
    ["SKX", 54.1251, 45.2123, "Saransk International Airport"],
    ["SLA", -24.856, -65.4862, "Martín Miguel de Güemes International Airport"],
    ["SLC", 40.7889, -111.9799, "Salt Lake City International Airport"],
    ["SLL", 17.0387, 54.0913, "Salalah International Airport"],
    ["SLZ", -2.5864, -44.235, "Marechal Cunha Machado International Airport"],
    ["SMF", 38.6954, -121.591, "Sacramento International Airport"],
    ["SNA", 33.6751, -117.8693, "John Wayne Orange County International Airport"],
    ["SNC", -2.2101, -80.9851, "General Ulpiano Paez International Airport"],
    ["SNN", 52.702, -8.9248, "Shannon Airport"],
    ["SNU", 22.4922, -79.9431, "Abel Santamaria International Airport"],
    ["SOC", -7.516, 110.7575, "Adisoemarmo International Airport"],
    ["SOF", 42.6964, 23.4177, "Sofia Airport"],
    ["SPU", 43.5389, 16.298, "Split Saint Jerome Airport"],
    ["SPX", 30.1082, 30.8957, "Sphinx International Airport"],
    ["SRE", -19.2468, -65.1496, "Alcantarí International Airport"],
    ["SRG", -6.9707, 110.3732, "Jenderal Ahmad Yani Airport"],
    ["SRQ", 27.3946, -82.5544, "Sarasota Bradenton International Airport"],
    ["SSA", -12.9086, -38.3225, "Deputado Luiz Eduardo Magalhães International Airport"],
    ["SSG", 3.7553, 8.7087, "Malabo International Airport"],
    ["SSH", 27.9773, 34.3947, "Sharm El Sheikh International Airport"],
    ["STI", 19.4041, -70.6044, "Cibao International Airport"],
    ["STL", 38.7487, -90.37, "St. Louis Lambert International Airport"],
    ["STN", 51.885, 0.235, "London Stansted Airport"],
    ["STR", 48.6899, 9.222, "Stuttgart Airport"],
    ["STT", 18.3372, -64.9733, "Cyril E. King Airport"],
    ["STV", 21.1155, 72.7433, "Surat International Airport"],
    ["SUB", -7.3798, 112.787, "Juanda International Airport"],
    ["SUF", 38.9062, 16.246, "Lamezia Terme Sant'Eufemia International Airport"],
    ["SUI", 42.8582, 41.1281, "Vladislav Ardzinba Sukhum International Airport"],
    ["SUV", -18.0442, 178.5615, "Nausori International Airport"],
    ["SVD", 13.1597, -61.1488, "Argyle International Airport"],
    ["SVG", 58.8767, 5.6378, "Stavanger Airport, Sola"],
    ["SVO", 55.9775, 37.3867, "Sheremetyevo International Airport"],
    ["SVQ", 37.418, -5.8931, "Seville Airport"],
    ["SVX", 56.7431, 60.8027, "Koltsovo Airport"],
    ["SWA", 23.552, 116.5033, "Jieyang Chaoshan International Airport"],
    ["SXB", 48.5383, 7.6282, "Strasbourg Airport"],
    ["SXM", 18.041, -63.1089, "Princess Juliana International Airport"],
    ["SXR", 33.9871, 74.7742, "Srinagar International Airport"],
    ["SYD", -33.9461, 151.177, "Sydney Kingsford Smith International Airport"],
    ["SYR", 43.1112, -76.1063, "Syracuse Hancock International Airport"],
    ["SYX", 18.3029, 109.412, "Sanya Phoenix International Airport"],
    ["SYZ", 29.5392, 52.5898, "Shiraz Shahid Dastghaib International Airport"],
    ["SZB", 3.1306, 101.549, "Sultan Abdul Aziz Shah International Airport"],
    ["SZG", 47.7933, 13.0043, "Salzburg Airport"],
    ["SZX", 22.6395, 113.8033, "Shenzhen Bao'an International Airport"],
    ["SZZ", 53.5847, 14.9022, "Solidarity Szczecin–Goleniów Airport"],
    ["TAB", 11.1496, -60.8313, "A.N.R. Robinson International Airport"],
    ["TAE", 35.8944, 128.657, "Daegu International Airport"],
    ["TAG", 9.573, 123.7701, "Bohol-Panglao International Airport"],
    ["TAK", 34.215, 134.0155, "Takamatsu Airport"],
    ["TAO", 36.362, 120.0882, "Qingdao Jiaodong International Airport"],
    ["TAS", 41.2579, 69.2812, "Tashkent International Airport"],
    ["TAZ", 41.7599, 59.8361, "Dashoguz International Airport"],
    ["TBS", 41.6692, 44.9547, "Tbilisi International Airport"],
    ["TBU", -21.2414, -175.1492, "Fua'amotu International Airport"],
    ["TBZ", 38.1339, 46.235, "Tabriz International Airport"],
    ["TET", -16.1048, 33.6402, "Tete Airport"],
    ["TFN", 28.4828, -16.3417, "Tenerife Norte-Ciudad de La Laguna Airport"],
    ["TFS", 28.0445, -16.5725, "Tenerife Sur Airport"],
    ["TFU", 30.3125, 104.4413, "Chengdu Tianfu International Airport"],
    ["TGD", 42.3594, 19.2519, "Podgorica Airport / Podgorica Golubovci Airbase"],
    ["THR", 35.6892, 51.3144, "Mehrabad International Airport"],
    ["TIA", 41.4147, 19.7206, "Tirana International Airport Mother Teresa"],
    ["TIF", 21.4847, 40.5441, "Taif International Airport"],
    ["TIJ", 32.541, -116.97, "General Abelardo L. Rodriguez International Airport"],
    ["TIR", 13.632, 79.5399, "Tirupati International Airport"],
    ["TJM", 57.179, 65.3277, "Roshchino International Airport"],
    ["TJU", 37.9881, 69.805, "Kulob International Airport"],
    ["TKK", 7.4619, 151.843, "Chuuk International Airport"],
    ["TKS", 34.1326, 134.6078, "Tokushima Awaodori Airport / JMSDF Tokushima Air Base"],
    ["TKU", 60.5141, 22.2628, "Turku Airport"],
    ["TLC", 19.3369, -99.5658, "Adolfo López Mateos International Airport"],
    ["TLL", 59.4132, 24.8326, "Lennart Meri Tallinn Airport"],
    ["TLM", 35.0127, -1.4571, "Zenata – Messali El Hadj Airport"],
    ["TLS", 43.6291, 1.3638, "Toulouse-Blagnac Airport"],
    ["TLV", 32.0114, 34.8867, "Ben Gurion International Airport"],
    ["TML", 9.5539, -0.8661, "Yakubu Tali International Airport"],
    ["TMM", -18.1135, 49.3923, "Toamasina Ambalamanasy Airport"],
    ["TMP", 61.4141, 23.6044, "Tampere-Pirkkala Airport"],
    ["TMR", 22.811, 5.4508, "Aguenar – Hadj Bey Akhamok Airport"],
    ["TMS", 0.3782, 6.7122, "São Tomé International Airport"],
    ["TNA", 36.8572, 117.216, "Jinan Yaoqiang International Airport"],
    ["TNG", 35.7317, -5.9215, "Tangier Ibn Battuta Airport"],
    ["TNN", 22.9504, 120.206, "Tainan International Airport / Tainan Air Base"],
    ["TNR", -18.7969, 47.4788, "Ivato International Airport"],
    ["TOF", 56.3803, 85.2083, "Tomsk Kamov Airport"],
    ["TOM", 16.7305, -3.0076, "Tombouktou Airport"],
    ["TOS", 69.6833, 18.9189, "Tromsø Airport"],
    ["TPA", 27.9755, -82.5332, "Tampa International Airport"],
    ["TPE", 25.0777, 121.233, "Taiwan Taoyuan International Airport"],
    ["TQO", 20.1721, -87.6603, "Felipe Carrillo Puerto International Airport Tulum"],
    ["TRD", 63.4578, 10.924, "Trondheim Airport, Værnes"],
    ["TRF", 59.1867, 10.2586, "Sandefjord Airport, Torp"],
    ["TRN", 45.2008, 7.6496, "Turin Airport"],
    ["TRS", 45.8279, 13.4667, "Trieste Airport"],
    ["TRU", -8.0824, -79.1088, "Capitán FAP Carlos Martínez de Pinillos International Airport"],
    ["TRV", 8.4819, 76.92, "Thiruvananthapuram International Airport"],
    ["TRW", 1.3816, 173.147, "Bonriki International Airport"],
    ["TRZ", 10.7629, 78.7177, "Tiruchirappalli International Airport"],
    ["TSA", 25.0672, 121.5528, "Taipei Songshan International Airport"],
    ["TSF", 45.6484, 12.1944, "Treviso Airport"],
    ["TSN", 39.1244, 117.346, "Tianjin Binhai International Airport"],
    ["TSR", 45.8099, 21.3379, "Timișoara Traian Vuia International Airport"],
    ["TTU", 35.5943, -5.32, "Sania Ramel Airport"],
    ["TUC", -26.8374, -65.1042, "Teniente Benjamín Matienzo International Airport"],
    ["TUK", 25.9848, 63.0289, "Turbat International Airport"],
    ["TUL", 36.1971, -95.8862, "Tulsa International Airport"],
    ["TUN", 36.851, 10.2272, "Tunis Carthage International Airport"],
    ["TUS", 32.115, -110.9381, "Tucson International Airport"],
    ["TUU", 28.3711, 36.6249, "Prince Sultan bin Abdulaziz International Airport"],
    ["TXN", 29.7333, 118.256, "Huangshan Tunxi International Airport"],
    ["TYN", 37.7469, 112.628, "Taiyuan Wusu International Airport"],
    ["TYS", 35.811, -83.994, "McGhee Tyson Airport"],
    ["TZL", 44.4599, 18.7236, "Tuzla International Airport"],
    ["UBN", 47.6469, 106.8198, "Ulaanbaatar Chinggis Khaan International Airport"],
    ["UET", 30.2514, 66.9378, "Quetta International Airport"],
    ["UFA", 54.5575, 55.8744, "Ufa International Airport"],
    ["UGC", 41.5827, 60.6434, "Urgench International Airport"],
    ["UIO", -0.1254, -78.3543, "Mariscal Sucre International Airport"],
    ["UKB", 34.6328, 135.224, "Kobe Airport"],
    ["UKK", 50.035, 82.4961, "Oskemen International Airport"],
    ["ULH", 26.4836, 38.117, "Al-Ula International Airport"],
    ["UME", 63.7918, 20.2828, "Umeå Airport"],
    ["UPG", -5.0755, 119.5537, "Sultan Hasanuddin International Airport"],
    ["URA", 51.152, 51.5437, "Manshuk Mametova International Airport"],
    ["URC", 43.9136, 87.4794, "Ürümqi Tianshan International Airport"],
    ["USM", 9.5478, 100.062, "Samui International Airport"],
    ["UTH", 17.3862, 102.7886, "Udon Thani International Airport"],
    ["UTP", 12.6799, 101.005, "U-Tapao–Rayong–Pattaya International Airport"],
    ["UUD", 51.8086, 107.4397, "Baikal International Airport"],
    ["UUS", 46.8855, 142.7175, "Yuzhno-Sakhalinsk International Airport"],
    ["UVF", 13.7332, -60.9526, "Hewanorra International Airport"],
    ["UYU", -20.4413, -66.8576, "Joya Andina International Airport"],
    ["VAA", 63.0502, 21.7625, "Vaasa Airport"],
    ["VAR", 43.2321, 27.8251, "Varna Airport"],
    ["VAV", -18.5853, -173.962, "Vava'u International Airport"],
    ["VBY", 57.6628, 18.3462, "Visby Airport"],
    ["VCA", 10.0834, 105.7094, "Can Tho International Airport"],
    ["VCE", 45.5053, 12.3519, "Venice Marco Polo Airport"],
    ["VCP", -23.0074, -47.1345, "Viracopos International Airport"],
    ["VER", 19.1396, -96.1886, "General Heriberto Jara International Airport"],
    ["VFA", -18.0974, 25.8369, "Victoria Falls International Airport"],
    ["VGA", 16.53, 80.8049, "Vijayawada International Airport"],
    ["VIE", 48.1103, 16.5697, "Vienna International Airport"],
    ["VIL", 23.7183, -15.932, "Dakhla Airport"],
    ["VIX", -20.258, -40.285, "Eurico de Aguiar Salles International Airport"],
    ["VKO", 55.5915, 37.2615, "Vnukovo International Airport"],
    ["VLC", 39.4892, -0.481, "Valencia Airport"],
    ["VLI", -17.6993, 168.32, "Bauerfield International Airport"],
    ["VLN", 10.1497, -67.9284, "Arturo Michelena International Airport"],
    ["VNO", 54.6341, 25.2858, "Vilnius International Airport"],
    ["VNS", 25.4522, 82.8625, "Lal Bahadur Shastri International Airport"],
    ["VOG", 48.7813, 44.3392, "Volgograd International Airport"],
    ["VRA", 23.0344, -81.4353, "Juan Gualberto Gomez International Airport"],
    ["VRN", 45.395, 10.8873, "Verona Villafranca Valerio Catullo Airport"],
    ["VSA", 17.9943, -92.8182, "Carlos Rovirosa Pérez International Airport"],
    ["VST", 59.5894, 16.6336, "Stockholm Västerås Airport"],
    ["VTE", 17.9851, 102.5667, "Wattay International Airport"],
    ["VTZ", 17.9715, 83.5036, "Alluri Sitarama Raju International Airport (Vizag)"],
    ["VVI", -17.6448, -63.1354, "Viru Viru International Airport"],
    ["VVO", 43.3963, 132.1482, "Vladivostok International Airport"],
    ["VXE", 16.8334, -25.0553, "Cesaria Evora International Airport"],
    ["WAW", 52.1657, 20.9671, "Warsaw Chopin Airport"],
    ["WDH", -22.4799, 17.4709, "Hosea Kutako International Airport"],
    ["WLG", -41.3268, 174.8069, "Wellington International Airport"],
    ["WLS", -13.2394, -176.1986, "Hihifo Airport"],
    ["WMI", 52.4511, 20.6518, "Warsaw Modlin Airport"],
    ["WNZ", 27.9106, 120.8535, "Wenzhou Longwan International Airport"],
    ["WRO", 51.1037, 16.8821, "Copernicus Wrocław Airport"],
    ["WSI", -33.8835, 150.713, "Western Sydney International (Nancy-Bird Walton) Airport"],
    ["WTB", -27.5583, 151.7933, "Toowoomba Wellcamp Airport"],
    ["WUH", 30.7748, 114.2137, "Wuhan Tianhe International Airport"],
    ["WUX", 31.497, 120.4304, "Sunan Shuofang International Airport"],
    ["WVB", -22.9793, 14.6471, "Walvis Bay International Airport"],
    ["XBJ", 32.8965, 59.2813, "Birjand International Airport"],
    ["XIY", 34.4422, 108.7624, "Xi'an Xianyang International Airport"],
    ["XMN", 24.5439, 118.1275, "Xiamen Gaoqi International Airport"],
    ["XNN", 36.5277, 102.0402, "Xining Caojiabao International Airport"],
    ["XPL", 14.3824, -87.6212, "Palmerola International Airport"],
    ["YAP", 9.4989, 138.083, "Yap International Airport"],
    ["YCU", 35.1178, 111.034, "Yuncheng Yanhu International Airport"],
    ["YEG", 53.3097, -113.58, "Edmonton International Airport"],
    ["YHM", 43.1713, -79.9294, "John C. Munro Hamilton International Airport"],
    ["YHZ", 44.8808, -63.5086, "Halifax / Stanfield International Airport"],
    ["YIA", -7.9053, 110.0573, "Yogyakarta International Airport"],
    ["YIW", 29.3421, 120.0312, "Yiwu Airport"],
    ["YKS", 62.0933, 129.771, "Platon Oyunsky Yakutsk International Airport"],
    ["YLW", 49.9561, -119.378, "Kelowna International Airport"],
    ["YNB", 24.1442, 38.0634, "Prince Abdulmohsen Bin Abdulaziz International Airport"],
    ["YNT", 37.6597, 120.9781, "Yantai Penglai International Airport"],
    ["YNY", 38.0605, 128.6698, "Yangyang International Airport"],
    ["YNZ", 33.4283, 120.2054, "Yancheng Nanyang International Airport"],
    ["YOW", 45.3225, -75.6692, "Ottawa Macdonald-Cartier International Airport"],
    ["YQB", 46.7911, -71.3933, "Quebec Jean Lesage International Airport"],
    ["YQG", 42.2756, -82.9556, "Windsor International Airport"],
    ["YUL", 45.4678, -73.7423, "Montreal / Pierre Elliott Trudeau International Airport"],
    ["YVR", 49.1939, -123.184, "Vancouver International Airport"],
    ["YWG", 49.91, -97.2399, "Winnipeg / James Armstrong Richardson International Airport"],
    ["YXE", 52.1707, -106.7008, "Saskatoon John G. Diefenbaker International Airport"],
    ["YYC", 51.1188, -114.0099, "Calgary International Airport"],
    ["YYJ", 48.6472, -123.4278, "Victoria International Airport"],
    ["YYT", 47.6186, -52.7519, "St. John's International Airport"],
    ["YYZ", 43.6759, -79.6294, "Toronto Pearson International Airport"],
    ["ZAD", 44.097, 15.3536, "Zadar Airport"],
    ["ZAG", 45.7429, 16.0688, "Zagreb Franjo Tuđman International Airport"],
    ["ZAH", 29.4757, 60.9062, "Zahedan International Airport"],
    ["ZAM", 6.9224, 122.06, "Zamboanga International Airport"],
    ["ZAZ", 41.6662, -1.0415, "Zaragoza Airport"],
    ["ZCO", -38.9259, -72.6515, "La Araucanía International Airport"],
    ["ZHA", 21.4817, 110.5903, "Zhanjiang Wuchuan International Airport"],
    ["ZIA", 55.5533, 38.15, "Zhukovsky International Airport"],
    ["ZIH", 17.6018, -101.4606, "Ixtapa-Zihuatanejo International Airport"],
    ["ZNZ", -6.222, 39.2249, "Abeid Amani Karume International Airport"],
    ["ZQN", -45.0192, 168.7464, "Queenstown Airport"],
    ["ZRH", 47.4581, 8.5481, "Zürich Airport"],
    ["ZSA", 24.063, -74.5232, "San Salvador International Airport"],
    ["ZSE", -21.3194, 55.4225, "Saint-Pierre Pierrefonds Airport"],
    ["ZTH", 37.7509, 20.8843, "Zakynthos International Airport \"Dionysios Solomos\""],
    ["ZUH", 22.0064, 113.376, "Zhuhai Jinwan Airport"],
    ["ZYL", 24.964, 91.8647, "Osmany International Airport"]
  ];
  const airportRadiusKm = 800;
  const airportExitMarginKm = 120;
  const airportRankMarginKm = 35;
  const airportLimit = 30;

  function radians(degrees) {
    return degrees * Math.PI / 180;
  }

  function distanceKm(center, lat, lon) {
    // Haversine uses a periodic longitude delta so it works across the date line.
    const sinLat = Math.sin(radians(lat - center.lat) / 2);
    const sinLon = Math.sin(radians(lon - center.lon) / 2);
    const h = sinLat * sinLat + Math.cos(radians(center.lat)) * Math.cos(radians(lat)) * sinLon * sinLon;
    return 12742 * Math.asin(Math.sqrt(Math.max(0, Math.min(h, 1))));
  }

  async function airports(signal, center, previous = []) {
    abortIfRequested(signal);
    if (!center || !validCoordinates(center.lat, center.lon)) return [];
    const retained = new Set(previous.map(point => point.id));
    return airportRows
      .map(([code, lat, lon, name]) => {
        const id = `airport:${code}`;
        const distance = distanceKm(center, lat, lon);
        const keep = retained.has(id);
        return {id, code, lat, lon, name, distance, keep, rank:distance-(keep ? airportRankMarginKm : 0)};
      })
      .filter(({distance, keep}) => distance <= airportRadiusKm + (keep ? airportExitMarginKm : 0))
      .sort((a,b) => a.rank - b.rank || a.code.localeCompare(b.code))
      .slice(0, airportLimit)
      .sort((a,b) => a.distance - b.distance || a.code.localeCompare(b.code))
      .map(({id, code, lat, lon, name, distance}) => ({
        id, lon, lat, title: `${code} · ${name}`,
        subtitle: `机场 · ${Math.round(distance).toLocaleString('zh-CN')} km · OurAirports`,
        subtitleEn: `Airport · ${Math.round(distance).toLocaleString('en')} km · OurAirports`
      }));
  }

  return Object.freeze({ clocks, airports, resolveCities, englishTitle, citySlotCount, defaultCityNames });
});
