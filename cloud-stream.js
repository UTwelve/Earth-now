/* 浏览器直连的卫星瓦片流：不依赖服务端、不以模拟时间替代观测时次。 */
'use strict';
(() => {
 const legacy = window.earthClouds;
 const HOUR = 3600000, MAX_AGE = 3 * HOUR, CAP_INTERVAL = 300000;
 const CACHE_LIMIT = 128 * 1024 * 1024, MEMORY_LIMIT = 32 * 1024 * 1024, RESIDENT_LIMIT = 48, CONCURRENCY = 3;
 const WMS = 'https://view.eumetsat.int/geoserver/wms';
 const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best';
 const CAP_URLS = { fci: WMS + '?service=WMS&request=GetCapabilities&version=1.3.0', gibs: GIBS + '/1.0.0/WMTSCapabilities.xml' };
 const families = Object.freeze([
  { id: 'fci', label: 'FCI', lon: 0, region: '欧洲 / 非洲 / 大西洋', regionEn: 'Europe / Africa / Atlantic', kind: 'fci', vis: 'mtg_fd:vis06_hrfi', ir: 'mtg_fd:ir105_hrfi' },
  { id: 'himawari', label: 'Himawari', lon: 140.7, region: '亚洲 / 西太平洋', regionEn: 'Asia / Western Pacific', kind: 'gibs', vis: 'Himawari_AHI_Band3_Red_Visible_1km', ir: 'Himawari_AHI_Band13_Clean_Infrared' },
  { id: 'goes-east', label: 'GOES-East', lon: -75.2, region: '美洲 / 大西洋', regionEn: 'Americas / Atlantic', kind: 'gibs', vis: 'GOES-East_ABI_Band2_Red_Visible_1km', ir: 'GOES-East_ABI_Band13_Clean_Infrared' },
  { id: 'goes-west', label: 'GOES-West', lon: -137.2, region: '东太平洋', regionEn: 'Eastern Pacific', kind: 'gibs', vis: 'GOES-West_ABI_Band2_Red_Visible_1km', ir: 'GOES-West_ABI_Band13_Clean_Infrared' }
 ]);
 // 四平面索引保留给GPU布局，运行入口仅使用Himawari。
 const providers = Object.freeze(families.filter(f => f.id === 'himawari').flatMap(f => ['vis', 'ir'].map(channel => Object.freeze({ ...f, id: f.id + '-' + channel, family: f.id, channel, kind: channel === 'ir' ? 'jma' : 'gibs', layer: channel === 'ir' ? 'JMA B13/TBB grayscale' : f.vis, matrix: channel === 'vis' ? '1km' : '2km', maxLevel: channel === 'vis' ? 6 : 5 }))));
 const sourceIds = Object.freeze(['legacy', ...providers.map(p => p.id)]);
 const earthI18n = window.earthI18n || { t: zh => zh, localError: (Type, zh) => new Type(zh) };
 let lastLocalized = null;
 const shownError = () => lastLocalized && lastLocalized.message === diagnostics.lastError ? lastLocalized.text() : diagnostics.lastError;
 const $ = id => document.getElementById(id), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
 const rad = Math.PI / 180, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
 const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
 const geo = (lon, lat) => [-Math.cos(lat * rad) * Math.cos(lon * rad), Math.sin(lat * rad), Math.cos(lat * rad) * Math.sin(lon * rad)];
 const iso = value => new Date(value).toISOString();
 const utc = value => value ? new Date(value).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC') : '—';
 function valid(metadata, now = Date.now()) { const ms = Date.parse(metadata?.observedAt); return Number.isFinite(ms) && ms <= now + 300000 && now - ms < MAX_AGE; }
 function owner(lon) { let best = families[0], score = -Infinity; for (const family of families) { const next = Math.cos((lon - family.lon) * rad); if (next > score) { score = next; best = family; } } return best.id; }
 function matrix(level) { const span = 288 / 2 ** level; return { level, span, width: Math.ceil(360 / span), height: Math.ceil(180 / span) }; }
 function tileRect(level, row, col, clipped = true) {
  const { span } = matrix(level), west = -180 + col * span, north = 90 - row * span;
  return [west, clipped ? Math.max(-90, north - span) : north - span, clipped ? Math.min(180, west + span) : west + span, north];
 }
 function centerVector(state) { return [Math.sin(state.yaw || 0) * Math.cos(state.pitch || 0), -Math.sin(state.pitch || 0), Math.cos(state.yaw || 0) * Math.cos(state.pitch || 0)]; }
 function viewCap(state, width = 1280, height = 720) {
  const zoom = Math.max(1.01, Number(state.zoom) || 3.35), horizon = Math.acos(1 / zoom);
  const aspect=width/Math.max(height,1);
   const tanFov=Number.isFinite(state.cameraFovDeg)?Math.tan(state.cameraFovDeg*rad/2)/Math.min(1,aspect):.41421356;
   const theta=Math.atan(tanFov*Math.hypot(1,aspect));
  if (Math.sin(theta) * zoom >= 1) return Math.min(Math.acos(.15), horizon + .08);
  const distance = zoom * Math.cos(theta) - Math.sqrt(1 - zoom * zoom * Math.sin(theta) ** 2);
  return Math.min(Math.acos(.15), Math.atan2(distance * Math.sin(theta), zoom - distance * Math.cos(theta)) + .08);
 }
 function samples(rect, n = 3) {
  const result = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) result.push([rect[0] + (rect[2] - rect[0]) * x / (n - 1), rect[1] + (rect[3] - rect[1]) * y / (n - 1)]);
  return result;
 }
 function latestTime(defaultValue, values, now = Date.now()) {
  const advertised = [defaultValue, ...values.flatMap(value => value.trim().split(',').map(part => { const p = part.trim().split('/'); return p.length > 1 ? p[1] : p[0]; }))];
  const times = advertised.map(Date.parse).filter(ms => Number.isFinite(ms) && ms <= now + 300000 && now - ms < MAX_AGE);
  if (!times.length) throw earthI18n.localError(Error, '官方能力未提供三小时内的明确名义时次', 'Official capabilities list no explicit nominal time within three hours');
  return iso(Math.max(...times));
 }
 const children = (node, name) => [...(node?.children || [])].filter(child => child.localName === name);
 const text = (node, name) => children(node, name)[0]?.textContent.trim() || '';
 function parseCapabilities(xml, kind, now = Date.now()) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) throw earthI18n.localError(Error, '能力 XML 无效', 'Invalid capabilities XML');
  const layers = [...doc.getElementsByTagNameNS('*', 'Layer')], records = {}, errors = {};
  for (const provider of providers.filter(p => p.kind === kind && !p.disabledReason)) {
   try {
    const layer = layers.find(node => text(node, kind === 'fci' ? 'Name' : 'Identifier') === provider.layer);
    if (!layer) throw earthI18n.localError(Error, '官方能力缺少产品 ' + provider.layer, 'Official capabilities lack product ' + provider.layer);
    const dimension = children(layer, 'Dimension').find(node => kind === 'fci' ? node.getAttribute('name')?.toLowerCase() === 'time' : text(node, 'Identifier').toLowerCase() === 'time');
    if (!dimension) throw earthI18n.localError(Error, '缺少 time 维度', 'Missing time dimension');
    const observedAt = latestTime(kind === 'fci' ? dimension.getAttribute('default') : text(dimension, 'Default'), kind === 'fci' ? [dimension.textContent] : children(dimension, 'Value').map(node => node.textContent), now);
    let template = null, limits = null;
    if (kind === 'gibs') {
     const link = children(layer, 'TileMatrixSetLink').find(node => text(node, 'TileMatrixSet') === provider.matrix);
     if (!link) throw earthI18n.localError(Error, '官方能力未提供矩阵 ' + provider.matrix, 'Official capabilities lack matrix ' + provider.matrix);
     limits = children(children(link, 'TileMatrixSetLimits')[0], 'TileMatrixLimits').map(node => ({ level: Number(text(node, 'TileMatrix')), minRow: Number(text(node, 'MinTileRow')), maxRow: Number(text(node, 'MaxTileRow')), minCol: Number(text(node, 'MinTileCol')), maxCol: Number(text(node, 'MaxTileCol')) }));
     template = children(layer, 'ResourceURL').map(node => node.getAttribute('template')).find(url => url?.startsWith(GIBS + '/') && url.includes('{Time}') && url.includes('{TileMatrix}'));
     if (!template) throw earthI18n.localError(Error, '缺少带显式 time 的官方瓦片模板', 'Missing official tile template with explicit time');
    }
    records[provider.id] = { id: provider.id, observedAt, template, limits, retrievedAt: iso(now), layer: provider.layer, matrix: provider.matrix, timeMeaning: '各产品独立名义时次，不保证像素同步' };
   } catch (error) { errors[provider.id] = error.message; }
  }
  return { records, errors };
 }
 const sunMemo = new Map();
 function observationSun(time) {
  if (sunMemo.has(time)) return sunMemo.get(time);
  const sample = window.earthAstronomy?.sample(time);
  if (!sample || sample.error || !sample.sunEarth?.every(Number.isFinite)) throw earthI18n.localError(Error, '观测时次的真实太阳方向不可用', 'Real sun direction at the observation time is unavailable');
  const length = Math.hypot(...sample.sunEarth);
  if (!length) throw earthI18n.localError(Error, '观测时次太阳方向无效', 'Sun direction at the observation time is invalid');
  const direction = sample.sunEarth.map(v => v / length);
  sunMemo.set(time, direction); if (sunMemo.size > 32) sunMemo.delete(sunMemo.keys().next().value);
  return direction;
 }
 function channelWeight(channel, cosine, auto) { const day = smooth(.15, .25, cosine); return channel === 'vis' ? day : auto ? 1 - day : 1; }
 function geometricCoverage(lon, lat, family) { return smooth(.2, .28, Math.cos(lat * rad) * Math.cos((lon - family.lon) * rad)) * (1 - smooth(65.5, 67.5, Math.abs(lat))); }
 function availableAt(provider, record, task) {
  if (provider.kind !== 'gibs' || !record.limits?.length) return true;
  const level = Math.min(task.level, provider.maxLevel), factor = 2 ** (task.level - level), row = Math.floor(task.row / factor), col = Math.floor(task.col / factor);
  return record.limits.some(limit => limit.level === level && row >= limit.minRow && row <= limit.maxRow && col >= limit.minCol && col <= limit.maxCol);
 }
 function rawSpec(provider, record, task) {
  if (provider.disabledReason) throw Error(provider.disabledReason);
  if (provider.kind === 'jma') throw earthI18n.localError(Error, 'JMA须用WebMercator源瓦片集合，不可使用经纬WMTS坐标', 'JMA requires its WebMercator source tile set, not lat/lon WMTS coordinates');
  if (!availableAt(provider, record, task)) throw earthI18n.localError(Error, '瓦片超出官方 TileMatrixSetLimits', 'Tile is outside the official TileMatrixSetLimits');
  const level = Math.min(task.level, provider.maxLevel), factor = 2 ** (task.level - level), row = Math.floor(task.row / factor), col = Math.floor(task.col / factor);
  const rect = tileRect(level, row, col, provider.kind === 'fci'), size = provider.kind === 'fci' && level !== 2 ? 1024 : 512;
  const key = [provider.id, provider.style || 'default', record.observedAt, level, row, col, size].join('|');
  let url;
  if (provider.kind === 'fci') url = WMS + '?' + new URLSearchParams({ service: 'WMS', request: 'GetMap', version: '1.3.0', layers: provider.layer, styles: provider.style || '', format: 'image/png', transparent: 'true', crs: 'CRS:84', bbox: rect.join(','), width: String(size), height: String(size), time: record.observedAt });
  else {
   const replacements = { Time: record.observedAt, TileMatrixSet: provider.matrix, TileMatrix: level, TileRow: row, TileCol: col };
   url = record.template.replace(/\{(Time|TileMatrixSet|TileMatrix|TileRow|TileCol)\}/g, (_, key) => encodeURIComponent(replacements[key]));
   if (url.includes('{')) throw earthI18n.localError(Error, '无法解析官方瓦片模板', 'Cannot resolve the official tile template');
  }
  return { key, url, rect, size, level, row, col, providerId: provider.id, observedAt: record.observedAt, resolutionDegrees: matrix(level).span / size };
 }
 function buildPlan(state, records, selected = 'legacy', width = 1280, height = 720, now = Date.now()) {
  if (state.viewMode === 'moon') return [];
  const auto = false, selectedProvider = providers.find(p => p.id === selected);
  if (!selectedProvider) return [];
  const front = centerVector(state), cap = viewCap(state, width, height), allowed = families.filter(f => f.id === selectedProvider.family);
  const framing=Number.isFinite(state.cameraFovDeg)?1+(state.zoom-1)*Math.tan(state.cameraFovDeg*rad/2)/.41421356:state.zoom;
   const requestedLevel = framing < 2.25 ? 6 : framing < 2.9 || height > 1400 ? 5 : 4;
  const targetLevel = selectedProvider ? Math.min(requestedLevel, selectedProvider.maxLevel) : requestedLevel;
  const stages = targetLevel > 4 ? [{ level: 2, limit: 12 }, { level: 4, limit: 18 }, { level: targetLevel, limit: 18 }] : [{ level: 2, limit: 14 }, { level: 4, limit: 34 }];
  const result = [];
  for (const [stage, spec] of stages.entries()) {
   const candidates = [], grid = matrix(spec.level);
   for (const family of allowed) {
    const channels = (auto ? providers.filter(p => p.family === family.id) : [selectedProvider]).filter(p => !p.disabledReason && valid(records[p.id], now));
    if (!channels.length) continue;
    const suns = {};
    for (const provider of channels) { try { suns[provider.id] = observationSun(records[provider.id].observedAt); } catch {} }
    for (let row = 0; row < grid.height; row++) for (let col = 0; col < grid.width; col++) {
     const rect = tileRect(spec.level, row, col), points = samples(rect), middle = geo((rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2);
     const halfDiagonal = Math.min(Math.PI / 2, Math.hypot(rect[2] - rect[0], rect[3] - rect[1]) * rad / 2);
     if (dot(middle, front) < Math.cos(Math.min(Math.PI, cap + halfDiagonal))) continue;
     const visiblePoints = points.filter(([lon, lat]) => dot(geo(lon, lat), front) > .15 && geometricCoverage(lon, lat, family) > 0 && (!auto || owner(lon) === family.id));
     if (!visiblePoints.length) continue;
     const needed = channels.filter(p => suns[p.id] && availableAt(p, records[p.id], { level: spec.level, row, col }) && visiblePoints.some(([lon, lat]) => channelWeight(p.channel, dot(geo(lon, lat), suns[p.id]), auto) > .005));
     if (!needed.length) continue;
     const timeKey = needed.map(p => p.id + '@' + records[p.id].observedAt).join(',');
     const key = [auto ? 'auto' : selected, family.id, spec.level, row, col, timeKey].join('|');
     candidates.push({ key, family: family.id, level: spec.level, row, col, rect, stage, auto, providerIds: needed.map(p => p.id), records: needed.map(p => records[p.id]), priority: stage * 100 + (1 - dot(middle, front)) * 20, centerScore: dot(middle, front), size: family.kind === 'fci' && spec.level !== 2 ? 1024 : 512 });
    }
   }
   candidates.sort((a, b) => a.priority - b.priority || a.family.localeCompare(b.family));
   result.push(...candidates.slice(0, spec.limit));
  }
  return result.slice(0, RESIDENT_LIMIT);
 }
 function takeNextTask(tasks, scheduling, failed) {
  if (!tasks.length) return null;
  const fresh = tasks.some(task => !failed.has(task.key)), candidates = tasks.filter(task => !fresh || !failed.has(task.key));
  let stage;
  if (scheduling.overview > 0 && candidates.some(task => task.stage === 0)) stage = 0;
  else {
   const stages = [...new Set(candidates.map(task => task.stage))].sort((a, b) => a - b);
   stage = stages.find(value => value >= scheduling.nextStage) ?? stages[0];
   scheduling.nextStage = (stage + 1) % 3;
  }
  scheduling.overview = Math.max(0, scheduling.overview - 1);
  const index = tasks.findIndex(task => task.stage === stage && (!fresh || !failed.has(task.key)));
  return tasks.splice(index, 1)[0];
 }
 let scheduling = { overview: CONCURRENCY, nextStage: 1 };
 let source = 'legacy', channel = 'vis', paused = false, started = false, generation = 0, timer = null, capTask = null, lastCapCheck = 0, cacheRestore = null, cacheRestored = false;
 const thresholdValues = Object.fromEntries([...providers.map(p => p.id), 'mumi'].map(id => [id, .18]));
 try { const saved = JSON.parse(window.earthPreferenceStorage()?.getItem('earth-cloud-v038-thresholds') || '{}'); for (const id of Object.keys(thresholdValues)) if (typeof saved[id] === 'number' && Number.isFinite(saved[id])) thresholdValues[id] = clamp(saved[id]); } catch {}
 let threshold = .18, inspectionOpen = false, selectedInspection = null, inspectionRequested = '', inspectionToken = 0, inspectionTask = Promise.resolve();
 function thresholds() { return { ...thresholdValues }; }
 function getThreshold(id) { return thresholdValues[id || (source === 'legacy' ? 'mumi' : source)] ?? .18; }
 function syncThresholds() { window.earthLab?.cloudComposite?.setThresholds(thresholds()); }
 let records = {}, queue = [], wanted = new Map(), dbPromise, writeTask = Promise.resolve(), memoryBytes = 0, boundUI = false;
 const residents = new Map(), memory = new Map(), pending = new Map(), failures = new Map(), deferred = new Map(), controllers = new Set(), capFailures = new Map();
 let networkActive = 0;
 const networkWaiters = [];
 const diagnostics = { mode: 'stream', source, transport: 'browser-direct-cors', concurrency: CONCURRENCY, residentLimit: RESIDENT_LIMIT, cacheLimitBytes: CACHE_LIMIT, cacheAvailable: false, memoryBytes: 0, downloaded: 0, cacheHits: 0, aborted: 0, staleCommits: 0, deferredCommits: 0, deferred: 0, attempts: [], providerTimes: {}, providerErrors: {}, lastError: null, queued: 0, pending: 0, resident: 0, generation, thresholdAppliedOnGPU: true, extraction: '展示亮度视觉代理，非科学云分类；云高为艺术剖面' };
 try {
  const savedChannel = window.earthPreferenceStorage()?.getItem('earth-cloud-v038-channel');
  if (savedChannel === 'vis' || savedChannel === 'ir') channel = savedChannel;
  if (window.earthPreferenceStorage()?.getItem('earth-cloud-v038-overlay') === 'true') source = 'himawari-' + channel;
 } catch {}
 diagnostics.source = source;
 // 全球基础有独立生命周期，Himawari选择不能中断它。
 function emit() { dispatchEvent(new Event('earth-cloud-frame')); }
 function log(error, detail = {}) { diagnostics.lastError = String(error?.message || error); lastLocalized = error?.localizedMessage ? { message: diagnostics.lastError, text: error.localizedMessage } : null; diagnostics.attempts.push({ ...detail, at: iso(Date.now()), error: diagnostics.lastError }); diagnostics.attempts = diagnostics.attempts.slice(-24); }
 let interactionAbort=new AbortController();
 function abortWork() { generation++; interactionAbort.abort();interactionAbort=new AbortController(); scheduling = { overview: CONCURRENCY, nextStage: 1 }; diagnostics.generation = generation; for (const controller of controllers) controller.abort(); capTask = null; queue = []; wanted.clear(); deferred.clear(); diagnostics.deferred = 0; inspectionToken++; inspectionRequested = ''; }
 const interacting=()=>!!window.earthLab?.isInteracting?.();
 async function interactionIdle(token){
  const signal=interactionAbort.signal;
  while(interacting()&&token===generation&&!paused&&!signal.aborted){diagnostics.interactionDeferrals=(diagnostics.interactionDeferrals||0)+1;await window.earthLab.whenInteractionIdle(signal);}
 }
 async function fetchTimed(url, type, token) {
  await interactionIdle(token);
  if (token !== generation || paused) throw new DOMException('请求已取消', 'AbortError');
  if (networkActive >= CONCURRENCY) await new Promise(resolve => networkWaiters.push(resolve));
  else networkActive++;
  await interactionIdle(token);
  if (token !== generation || paused) { releaseNetwork(); throw new DOMException('请求已取消', 'AbortError'); }
  diagnostics.networkActive = networkActive;
  let timedOut = false;
  const controller = new AbortController(), timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 20000); controllers.add(controller);
  try {
   const response = await fetch(url, { mode: 'cors', credentials: 'omit', cache: type === 'blob' ? 'no-store' : 'no-cache', signal: controller.signal });
   if (!response.ok) throw Error('HTTP ' + response.status);
   if (type === 'blob' && !(response.headers.get('content-type') || '').toLowerCase().startsWith('image/')) throw earthI18n.localError(Error, '服务未返回图像，可能是产品异常或 WMS 错误', 'The service returned no image; the product may be faulty or WMS returned an error');
   const result = type === 'blob' ? await response.blob() : await response.text();
   if (token !== generation || controller.signal.aborted) throw new DOMException('请求已取消', 'AbortError');
   return result;
  } catch (error) {
   if (timedOut && token === generation && !paused) throw earthI18n.localError(Error, '卫星请求超时（20秒），进入错误退避', 'Satellite request timed out (20 s); backing off');
   throw error;
  } finally { clearTimeout(timeout); controllers.delete(controller); releaseNetwork(); }
 }
 function releaseNetwork() { const next = networkWaiters.shift(); if (next) next(); else networkActive--; diagnostics.networkActive = networkActive; }
 function db() {
  if (!dbPromise) dbPromise = new Promise(resolve => {
   try {
    const request = indexedDB.open('earth-cloud-stream-v023', 1);
    request.onupgradeneeded = () => { const store = request.result.createObjectStore('blobs', { keyPath: 'key' }); store.createIndex('lastUsed', 'lastUsed'); request.result.createObjectStore('capabilities'); };
    request.onsuccess = () => { diagnostics.cacheAvailable = true; resolve(request.result); };
    request.onerror = () => { diagnostics.cacheError = String(request.error); resolve(null); };
    request.onblocked = () => { diagnostics.cacheError = 'IndexedDB 升级被其他窗口阻止'; resolve(null); };
   } catch (error) { diagnostics.cacheError = String(error); resolve(null); }
  });
  return dbPromise;
 }
 async function dbGet(store, key) {
  try { const database = await db(); if (!database) return null; return await new Promise(resolve => { const request = database.transaction(store).objectStore(store).get(key); request.onsuccess = () => resolve(request.result || null); request.onerror = () => resolve(null); }); }
  catch (error) { diagnostics.cacheError = String(error); return null; }
 }
 function remember(entry) {
  const old = memory.get(entry.key); if (old) memoryBytes -= old.blob.size;
  memory.delete(entry.key); memory.set(entry.key, entry); memoryBytes += entry.blob.size;
  while (memoryBytes > MEMORY_LIMIT && memory.size > 1) { const [key, first] = memory.entries().next().value; memory.delete(key); memoryBytes -= first.blob.size; }
  diagnostics.memoryBytes = memoryBytes;
 }
 function saveBlob(entry) {
  writeTask = writeTask.catch(() => {}).then(async () => {
   const database = await db(); if (!database) return;
   await new Promise((resolve, reject) => { const tx = database.transaction('blobs', 'readwrite'); tx.objectStore('blobs').put(entry); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
   const entries = await new Promise((resolve, reject) => { const request = database.transaction('blobs').objectStore('blobs').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
   let bytes = entries.reduce((sum, item) => sum + item.blob.size, 0), remove = [];
   for (const item of entries.sort((a, b) => a.lastUsed - b.lastUsed)) if (!valid(item) || bytes > CACHE_LIMIT) { remove.push(item.key); bytes -= item.blob.size; }
   if (remove.length) await new Promise((resolve, reject) => { const tx = database.transaction('blobs', 'readwrite'), store = tx.objectStore('blobs'); for (const key of remove) store.delete(key); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
   diagnostics.cacheBytes = bytes;
  }).catch(error => { diagnostics.cacheError = String(error); });
 }
 async function saveCapabilities() {
  try { const database = await db(); if (!database) return; const tx = database.transaction('capabilities', 'readwrite'); tx.objectStore('capabilities').put(records, 'latest'); } catch (error) { diagnostics.cacheError = String(error); }
 }
 async function rawBlob(spec, token) {
  let entry = memory.get(spec.key) || await dbGet('blobs', spec.key);
  if (token !== generation || paused || source === 'legacy') throw new DOMException('请求已取消', 'AbortError');
  if (entry && valid(entry)) { entry = { ...entry, lastUsed: Date.now() }; remember(entry); saveBlob(entry); diagnostics.cacheHits++; return { ...spec, blob: entry.blob, retrievedAt: entry.retrievedAt, cached: true }; }
  const prior = failures.get('raw:' + spec.key);
  if (prior && prior.retryAt > Date.now()) throw earthI18n.localError(Error, '瓦片错误退避中：' + prior.error, 'Tile in error backoff: ' + prior.error);
  try {
   const blob = await fetchTimed(spec.url, 'blob', token);
   if (token !== generation || paused || source === 'legacy') throw new DOMException('请求已取消', 'AbortError');
   if (!blob.size) throw earthI18n.localError(Error, '空图像', 'Empty image');
   entry = { key: spec.key, blob, observedAt: spec.observedAt, retrievedAt: iso(Date.now()), lastUsed: Date.now() };
   remember(entry); saveBlob(entry); failures.delete('raw:' + spec.key); diagnostics.downloaded++;
   return { ...spec, blob, retrievedAt: entry.retrievedAt, cached: false };
  } catch (error) {
   if (error.name !== 'AbortError') { const count = (prior?.count || 0) + 1; failures.set('raw:' + spec.key, { count, error: error.message, retryAt: Date.now() + Math.min(900000, 30000 * 2 ** (count - 1)) }); }
   throw error;
  }
 }
 async function discardWhiteParts(keys) {
  for (const key of keys) {const old=memory.get(key);if(old)memoryBytes-=old.blob.size;memory.delete(key);}
  diagnostics.memoryBytes=memoryBytes;
  // Queue after pending writes, otherwise a prior save could restore the placeholder.
  writeTask=writeTask.catch(()=>{}).then(async()=>{const database=await db();if(!database)return;await new Promise((resolve,reject)=>{const tx=database.transaction('blobs','readwrite');for(const key of keys)tx.objectStore('blobs').delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}).catch(error=>{diagnostics.cacheError=String(error);});
  await writeTask;
 }
 async function refreshCapabilities(force = false) {
  if (capTask) return capTask;
  if (paused || source === 'legacy' || !started) return;
  const token = generation, kinds = [providers.find(p => p.id === source).kind];
  lastCapCheck = Date.now();
  const task = (async () => {
   await Promise.all(kinds.map(async kind => {
    if (!force && (capFailures.get(kind)?.retryAt || 0) > Date.now()) return;
    try {
     const response = await fetchTimed(kind === 'jma' ? window.earthJmaIR.timeURL : CAP_URLS[kind], 'text', token);
     const parsed = kind === 'jma' ? window.earthJmaIR.parseTimes(response) : parseCapabilities(response, kind);
     if (token !== generation) return;
     Object.assign(records, parsed.records); Object.assign(diagnostics.providerErrors, parsed.errors);
     for (const id of Object.keys(parsed.records)) delete diagnostics.providerErrors[id];
     const relevant = Object.entries(parsed.errors).filter(([id]) => id === source);
     if (relevant.length) log(Error(relevant.map(([id, error]) => id + ': ' + error).join('；')), { phase: 'capability-products', provider: kind });
     capFailures.delete(kind); diagnostics.capabilitiesCheckedAt = iso(Date.now());
    } catch (error) {
     if (error.name === 'AbortError') return;
     const count = (capFailures.get(kind)?.count || 0) + 1;
     capFailures.set(kind, { count, retryAt: Date.now() + Math.min(900000, 60000 * 2 ** (count - 1)) });
     for (const provider of providers.filter(p => p.kind === kind)) diagnostics.providerErrors[provider.id] = error.message;
     log(error, { phase: 'capabilities', provider: kind });
    }
   }));
   if (token !== generation) return;
   for (const provider of providers.filter(p=>p.disabledReason)) { delete records[provider.id]; diagnostics.providerErrors[provider.id]=provider.disabledReason; }
   diagnostics.providerTimes = Object.fromEntries(Object.entries(records).filter(([, value]) => valid(value)).map(([id, value]) => [id, value.observedAt]));
   saveCapabilities();
  })();
  capTask = task;
  try { await task; } finally { if (capTask === task) capTask = null; }
 }
 async function raster(input, target, size, beforeHeavy=()=>interactionIdle(generation)) {
  if (input.parts) return window.earthJmaIR.raster(input, target, size,beforeHeavy);
  const url = URL.createObjectURL(input.blob);
  try {
   const image = new Image(); image.src = url; await image.decode();
   await beforeHeavy();
   if (image.width !== input.size || image.height !== input.size) throw earthI18n.localError(Error, '卫星瓦片尺寸异常：' + image.width + '×' + image.height, 'Unexpected satellite tile size: ' + image.width + '×' + image.height);
   const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
   const context = canvas.getContext('2d', { willReadFrequently: true });
   const provider = providers.find(p => p.id === input.providerId);
   if (provider?.disabledReason) throw Error(provider.disabledReason);
   if (provider?.channel === 'ir') {
    const raw = document.createElement('canvas'); raw.width=image.width; raw.height=image.height;
    const ctx=raw.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
    const d=ctx.getImageData(0,0,image.width,image.height).data;
    for(let i=0;i<d.length;i+=4) if(d[i+3] && Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])>2) throw earthI18n.localError(Error, '红外产品非灰度，拒绝伪彩亮度提取', 'Infrared product is not grayscale; pseudo-colour brightness extraction refused');
   }
   const sx = (target[0] - input.rect[0]) / (input.rect[2] - input.rect[0]) * image.width;
   const sy = (input.rect[3] - target[3]) / (input.rect[3] - input.rect[1]) * image.height;
   const sw = (target[2] - target[0]) / (input.rect[2] - input.rect[0]) * image.width;
   const sh = (target[3] - target[1]) / (input.rect[3] - input.rect[1]) * image.height;
   context.drawImage(image, sx, sy, sw, sh, 0, 0, size, size);
   return context.getImageData(0, 0, size, size);
  } finally { URL.revokeObjectURL(url); }
 }
 function analyze(inputs, task) {
  const size = task.size, count = size * size, candidate = new Uint8Array(count), coverage = new Uint8Array(count), visSignal = new Float32Array(count), visCoverage = new Float32Array(count), irSignal = new Float32Array(count), irCoverage = new Float32Array(count);
  const family = families.find(f => f.id === task.family), prepared = inputs.map(input => ({ ...input, provider: providers.find(p => p.id === input.providerId), sun: observationSun(input.observedAt) }));
  let validPixels = 0;
  for (let y = 0; y < size; y++) {
   const lat = task.rect[3] - (y + .5) / size * (task.rect[3] - task.rect[1]), cosLat = Math.cos(lat * rad), sinLat = Math.sin(lat * rad);
   for (let x = 0; x < size; x++) {
    const p = y * size + x, i = p * 4, lon = task.rect[0] + (x + .5) / size * (task.rect[2] - task.rect[0]);
    if (task.auto && owner(lon) !== family.id) continue;
    const geometry = geometricCoverage(lon, lat, family);
    if (geometry <= 0) continue;
    const normal = [-cosLat * Math.cos(lon * rad), sinLat, cosLat * Math.sin(lon * rad)];
    let weight = 0, weightedSignal = 0;
    for (const input of prepared) {
     if (input.provider.disabledReason) continue;
     const data = input.pixels.data, alpha = data[i + 3] / 255;
     const w = alpha * channelWeight(input.provider.channel, dot(normal, input.sun), task.auto) * geometry;
     const luminance = (.2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]) / 255;
     if (input.provider.channel === 'ir' && alpha > 0 && Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])>2) throw earthI18n.localError(Error, '非灰度红外输入已拒绝', 'Non-grayscale infrared input rejected');
     const signal = input.provider.channel === 'vis' ? luminance : smooth(.24, .9, data[i] / 255);
     weight += w; weightedSignal += w * signal;
     if (input.provider.channel === 'vis') { visSignal[p] += w * signal; visCoverage[p] += w; }
     else { irSignal[p] += w * signal; irCoverage[p] += w; }
    }
    if (weight > .001) { candidate[p] = Math.round(clamp(weightedSignal / weight) * 255); coverage[p] = Math.round(clamp(weight) * 255); validPixels++; }
   }
  }
  return { size, family: task.family, candidate, coverage, visSignal, visCoverage, irSignal, irCoverage, validPixels };
 }
 function encoded(analysis) {
  // These four channels are independent data, NOT color+opacity. A Canvas2D
  // round trip would erase visible-light RG wherever the infrared A is zero.
  const data = new Uint8Array(analysis.size * analysis.size * 4);
  for (let p = 0; p < analysis.candidate.length; p++) { const i = p * 4; data[i] = Math.round(clamp(analysis.visSignal[p]) * 255); data[i + 1] = Math.round(clamp(analysis.visCoverage[p]) * 255); data[i + 2] = Math.round(clamp(analysis.irSignal[p]) * 255); data[i + 3] = Math.round(clamp(analysis.irCoverage[p]) * 255); }
  return { width: analysis.size, height: analysis.size, data };
 }
 function metadataFor(task, inputs) {
  const times = [...new Set(inputs.map(input => input.observedAt))], family = families.find(f => f.id === task.family);
  const inputSampling = inputs.map(input => input.parts ? [360/(2**input.sourceZoom*256), null] : [(input.rect[2] - input.rect[0]) / input.size, (input.rect[3] - input.rect[1]) / input.size]);
  return { source: family.label + (task.auto ? ' · 自动昼夜分区' : ' · ' + (inputs[0]?.providerId.endsWith('-vis') ? '可见光' : '红外')), sourceEn: family.label + (task.auto ? ' · automatic day/night split' : ' · ' + (inputs[0]?.providerId.endsWith('-vis') ? 'visible light' : 'infrared')), sourceId: source, family: task.family, tileKey: task.key, observedAt: times.length === 1 ? times[0] : null, observedTimes: times, mixedTime: times.length > 1, timeRecords: inputs.map((input, i) => ({ source: input.providerId, observedAt: input.observedAt, retrievedAt: input.retrievedAt, inputSamplingDegrees: inputSampling[i], projection:input.projection || 'CRS:84', sourceZoom:input.sourceZoom ?? null, nominalInstrumentResolution:input.parts ? '星下点约2km；不是WebMercator输出像元大小' : null, nominalInstrumentResolutionEn:input.parts ? 'About 2 km at nadir; not the WebMercator output pixel size' : null })),  retrievedAt: inputs.map(input => input.retrievedAt).sort().at(-1), bbox: [...task.rect], width: task.size, height: task.size, resolution: { level: task.level, spanDegrees: matrix(task.level).span, raster: [task.size, task.size], inputSamplingDegrees: inputSampling, outputSamplingDegrees: [(task.rect[2] - task.rect[0]) / task.size, (task.rect[3] - task.rect[1]) / task.size] }, products: inputs.map(input => providers.find(p => p.id === input.providerId).layer), inputEncoding: 'IR为灰度显示值，未标定亮温；JMA经WebMercator反投影。整白JMA源块保守视未知，单像素白色正常保留；无逐像素产品质量掩膜。', coverageMeaning: '有效覆盖是产品 alpha、卫星观测几何与观测时次昼夜权重的组合；不代表云量或质量认证。', coverageDescription: '白色表示该像素具有有效产品输入；黑色表示缺测、卫星视角范围外、夜间可见光不适用或极区渐隐；这不是云量或质量认证。', coverageDescriptionEn: 'White means the pixel has valid product input; black means missing data, outside the satellite view, visible light at night, or polar fade. This is not cloud cover or a quality certification.', timeMeaning: '显式官方产品名义时次，各产品可不同步；并非像素年龄验证', timeMeaningEn: 'Explicit official nominal product times; products may differ. Pixel age is not verified.', notice: '展示亮度视觉代理，不是科学云分类；雪、地表和低云可能误判。云高仍为艺术剖面。', attribution: task.family === 'fci' ? 'Contains modified EUMETSAT data' : inputs.some(i=>i.parts) ? 'Source: Japan Meteorological Agency; modified/reprojected B13 grayscale display' : 'NASA GIBS / NOAA / JMA satellite display products' };
 }
 function entryValid(entry) { return entry.inputs.length > 0 && entry.inputs.every(input => valid(input)); }
 function removeResident(key) { residents.delete(key); window.earthLab?.cloudAtlas?.remove(key); }
 function intersectsView(task) {
  const lab = window.earthLab;
  if (!lab || lab.state.viewMode === 'moon') return false;
  const canvas = $('space'), rect = task.rect, middle = geo((rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2);
  const halfDiagonal = Math.min(Math.PI, Math.hypot(rect[2] - rect[0], rect[3] - rect[1]) * rad / 2);
  const cap = viewCap(lab.state, canvas?.width || innerWidth, canvas?.height || innerHeight);
  return dot(middle, centerVector(lab.state)) >= Math.cos(Math.min(Math.PI, cap + halfDiagonal));
 }
 function coversTask(coarse, fine) {
  return coarse.family === fine.family && coarse.auto === fine.auto && coarse.level <= fine.level && coarse.rect[0] <= fine.rect[0] && coarse.rect[1] <= fine.rect[1] && coarse.rect[2] >= fine.rect[2] && coarse.rect[3] >= fine.rect[3];
 }
 function replacementFor(task, inputs) {
  if (residents.size < RESIDENT_LIMIT || residents.has(task.key)) return null;
  const supplies = (available, required) => required.every(input => available.some(other => other.providerId === input.providerId));
  const entries = [...residents.values()], restoringOverview = task.level === 2 && wanted.has(task.key);
  const choices = entries.filter(entry => {
   if (!entryValid(entry) || !intersectsView(entry.task)) return true;
   // 概览即使被细块覆盖也保留；计划裁切不等于屏幕已不可见。
   if (entry.task.level === 2) return task.level === 2 && coversTask(task, entry.task) && supplies(inputs, entry.inputs);
   if (restoringOverview || coversTask(task, entry.task) && supplies(inputs, entry.inputs)) return true;
   return entries.some(other => other !== entry && entryValid(other) && other.task.level < entry.task.level && coversTask(other.task, entry.task) && supplies(other.inputs, entry.inputs));
  }).sort((a, b) => (restoringOverview ? b.task.level - a.task.level : 0) || (wanted.has(a.task.key) ? 1 : 0) - (wanted.has(b.task.key) ? 1 : 0) || (wanted.get(b.task.key)?.priority ?? 1e6) - (wanted.get(a.task.key)?.priority ?? 1e6) || a.usedAt - b.usedAt);
  return choices[0]?.task.key || null;
 }
 function staleCommit(task, token, scheduled) {
  const stale = token !== generation || paused || source === 'legacy' || scheduled && !wanted.has(task.key);
  if (stale) diagnostics.staleCommits++;
  return stale;
 }
 async function installTile(blobOrInputs, supplied, token = generation, scheduled = false) {
  const task = supplied.task || supplied, inputList = Array.isArray(blobOrInputs) ? blobOrInputs : [{ ...supplied, blob: blobOrInputs }];
  if (!inputList.length || inputList.some(input => !valid(input))) throw earthI18n.localError(Error, '瓦片输入名义时次未知或已超过三小时', 'Tile input nominal time is unknown or older than three hours');
  await interactionIdle(token);
  if(staleCommit(task,token,scheduled))return false;
  const decoded = [];
  for (const input of inputList) {
   await interactionIdle(token);
   if(staleCommit(task,token,scheduled))return false;
   const pixels=await raster(input, task.rect, task.size,async()=>{await interactionIdle(token);if(staleCommit(task,token,scheduled))throw new DOMException('解码任务已失效','AbortError');});
   input.discardedWhitePartKeys=pixels.discardedWhitePartKeys || [];
   if(input.discardedWhitePartKeys.length) await discardWhiteParts(input.discardedWhitePartKeys);
   decoded.push({ ...input, pixels });
   await interactionIdle(token);
   if (staleCommit(task, token, scheduled)) return false;
  }
  if (inputList.some(input => !valid(input))) throw earthI18n.localError(Error, '瓦片解码期间观测已过期，未提交 GPU', 'Observation expired while decoding the tile; not sent to the GPU');
  const analysis = analyze(decoded, task);
  if (!analysis.validPixels) throw earthI18n.localError(Error, '瓦片没有有效观测覆盖，未提交 GPU', 'Tile has no valid observation coverage; not sent to the GPU');
  const canvas = encoded(analysis), metadata = metadataFor(task, inputList), atlas = window.earthLab?.cloudAtlas;
  if (!atlas) throw earthI18n.localError(Error, 'GPU 云瓦片接口尚未就绪', 'GPU cloud tile interface is not ready');
  if (staleCommit(task, token, scheduled)) return false;
  const replacementKey = replacementFor(task, inputList);
  if (residents.size >= RESIDENT_LIMIT && !residents.has(task.key) && !replacementKey) {
   diagnostics.deferredCommits++;
   if (scheduled) { deferred.set(task.key, Date.now() + 5000); diagnostics.deferred = deferred.size; }
   return false;
  }
  if (replacementKey) metadata.replacesKey = replacementKey;
  if (!atlas.put(task.key, canvas, task.rect, metadata)) throw earthI18n.localError(Error, 'GPU 瓦片上传未提交', 'GPU tile upload was not committed');
  if (replacementKey) removeResident(replacementKey);
  const entry = { task, inputs: inputList, metadata, usedAt: Date.now() }; residents.set(task.key, entry);
  failures.delete(task.key); deferred.delete(task.key); diagnostics.deferred = deferred.size; diagnostics.lastSuccess = iso(Date.now()); diagnostics.lastError = null;
  diagnostics.resident = residents.size; chooseInspection(entry, analysis); updateDisplay(); return true;
 }
 async function loadTile(task, token) {
  const inputs = [], errors = [];
  for (const id of task.providerIds) {
   if (token !== generation || paused || !wanted.has(task.key)) return;
   const provider = providers.find(p => p.id === id), record = task.records.find(r => r.id === id);
   try {
    if (provider.disabledReason) throw Error(provider.disabledReason);
    if (provider.kind === 'jma') {
     const parts = [];
     for (const spec of window.earthJmaIR.specs(record, task)) {
      try { parts.push(await rawBlob(spec, token)); }
      catch (error) { if (error.name === 'AbortError' || !/HTTP 404/.test(error.message)) throw error; errors.push(id + earthI18n.t(': 部分JMA源瓦片404，保留缺测并退避补齐', ': some JMA source tiles returned 404; gaps kept, retrying with backoff')); }
     }
     if (!parts.length) throw earthI18n.localError(Error, 'JMA当前区域无已发布瓦片', 'JMA has no published tiles for this area');
     inputs.push({ providerId:provider.id, observedAt:record.observedAt, retrievedAt:parts.map(p=>p.retrievedAt).sort().at(-1), rect:task.rect, size:task.size, parts, projection:'EPSG:3857', sourceZoom:parts[0].level });
    } else inputs.push(await rawBlob(rawSpec(provider, record, task), token));
   }
   catch (error) { if (error.name === 'AbortError') throw error; errors.push(id + ': ' + error.message); log(error, { phase: 'tile-channel', source: id, key: task.key }); }
  }
  if (!inputs.length) throw earthI18n.localError(Error, errors.join('；') || '无有效产品', errors.join('; ') || 'No valid product');
  if (token !== generation || !wanted.has(task.key)) return;
  const installed = await installTile(inputs, task, token, true);
  if (inputs.some(input=>input.discardedWhitePartKeys?.length)) errors.push(earthI18n.t('JMA整白占位源块已移除缓存；部分覆盖将退避重试', 'All-white JMA placeholder tiles removed from cache; partial coverage will retry with backoff'));
  if (installed && errors.length) {
   const prior = failures.get(task.key); failures.set(task.key, { count: (prior?.count || 0) + 1, retryAt: Date.now() + 60000, partial: true, error: errors.join('；') });
  }
 }
 function pump() {
  if (paused || source === 'legacy' || !started || document.hidden || !window.earthDiagnostics?.ready || interacting()) return;
  while (pending.size < CONCURRENCY && queue.length) {
   const task = takeNextTask(queue, scheduling, failures), token = generation;
   if (!wanted.has(task.key) || pending.has(task.key)) continue;
   const promise = loadTile(task, token).catch(error => {
    if (error.name === 'AbortError') { diagnostics.aborted++; return; }
    if (token !== generation) return;
    const count = (failures.get(task.key)?.count || 0) + 1;
    failures.set(task.key, { count, retryAt: Date.now() + Math.min(900000, 30000 * 2 ** (count - 1)), error: error.message });
    log(error, { phase: 'tile', key: task.key });
   }).finally(() => { if (pending.get(task.key) === promise) pending.delete(task.key); diagnostics.pending = pending.size; updateDisplay(); pump(); });
   pending.set(task.key, promise);
  }
  diagnostics.pending = pending.size; diagnostics.queued = queue.length;
 }
 function plan() {
  const lab = window.earthLab;
  if (!lab || source === 'legacy' || interacting()) return;
  for (const [key, entry] of residents) if (!entryValid(entry)) removeResident(key);
  const canvas = $('space'), tasks = buildPlan(lab.state, records, source, canvas?.width || innerWidth, canvas?.height || innerHeight);
  wanted = new Map(tasks.map(task => [task.key, task]));
  const now = Date.now();
  for (const [key, retryAt] of deferred) if (!wanted.has(key) || retryAt <= now) deferred.delete(key);
  diagnostics.deferred = deferred.size;
  queue = tasks.filter(task => {
   const failure = failures.get(task.key), resident = residents.get(task.key);
   if (resident) { resident.usedAt = now; if (!failure?.partial) return false; }
   return !pending.has(task.key) && !deferred.has(task.key) && (!failure || failure.retryAt <= now);
  }).sort((a, b) => a.priority - b.priority);
  diagnostics.view = { center: centerVector(lab.state), zoom: lab.state.zoom, viewMode: lab.state.viewMode, capDegrees: viewCap(lab.state, canvas?.width || innerWidth, canvas?.height || innerHeight) / rad };
  diagnostics.queued = queue.length; diagnostics.resident = residents.size;
  chooseInspection(); pump(); updateDisplay();
 }
 function updateTimer() {
  const active = started && source !== 'legacy' && !paused;
  if (!active && timer !== null) { clearInterval(timer); timer = null; }
  if (active && timer === null) timer = setInterval(() => { tick().catch(error => log(error, { phase: 'tick' })); }, 1000);
 }
 async function restoreCapabilities(token) {
  if (cacheRestored) return;
  if (!cacheRestore) cacheRestore = dbGet('capabilities', 'latest');
  const restored = await cacheRestore;
  if (token !== generation || source === 'legacy' || paused) return;
  if (restored) for (const [id, record] of Object.entries(restored)) if (providers.some(p => p.id === id) && valid(record) && !valid(records[id])) records[id] = record;
  cacheRestored = true;
  diagnostics.restoredCapabilityTimes = Object.keys(records).length;
 }
 async function tick(force = false) {
  if (!started || source === 'legacy' || paused || document.hidden || !window.earthDiagnostics?.ready || !window.earthLab?.state.liveCloud || interacting()) return;
  const token = generation;
  try { window.earthLab.cloudAtlas.ensure(); syncThresholds(); }
  catch (error) { failOverlay(error); return; }
  await restoreCapabilities(token);
  if (token !== generation || paused || source === 'legacy' || interacting()) return;
  plan();
  if(force||Date.now()-lastCapCheck>=CAP_INTERVAL){
   const before=JSON.stringify(records);await refreshCapabilities(force);
   if(token===generation&&!paused&&source!=='legacy'&&!interacting()&&JSON.stringify(records)!==before)plan();
  }
 }
 const blobOf = canvas => new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(earthI18n.localError(Error, '预览 PNG 编码失败', 'Preview PNG encoding failed')), 'image/png'));
 async function preview(analysis, kind, value = thresholds()) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = analysis.size;
  const context = canvas.getContext('2d'), pixels = context.createImageData(analysis.size, analysis.size);
  const apply = (signal, coverage, t) => coverage <= .0001 || t >= 1 ? 0 : clamp((signal / coverage - t) / (1 - t)) * coverage;
  for (let p = 0; p < analysis.candidate.length; p++) {
   const i = p * 4;
   const rendered = apply(analysis.visSignal[p], analysis.visCoverage[p], value[analysis.family + '-vis'] ?? .18) + apply(analysis.irSignal[p], analysis.irCoverage[p], value[analysis.family + '-ir'] ?? .18);
   const v = kind === 'coverage' ? analysis.coverage[p] : kind === 'candidate' ? analysis.candidate[p] : Math.round(clamp(rendered) * 255);
   if (kind !== 'coverage' && !analysis.coverage[p]) { pixels.data[i] = 59; pixels.data[i + 1] = 28; pixels.data[i + 2] = 68; }
   else pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v;
   pixels.data[i + 3] = 255;
  }
  context.putImageData(pixels, 0, 0); return blobOf(canvas);
 }
 function inspectionRank(entry) {
  const middle = geo((entry.task.rect[0] + entry.task.rect[2]) / 2, (entry.task.rect[1] + entry.task.rect[3]) / 2), center = centerVector(window.earthLab?.state || {});
  return dot(middle, center) * 20 + entry.task.level * .35;
 }
 function chooseInspection(installed = null, analysis = null) {
  if (!inspectionOpen || source === 'legacy') return;
  const candidates = [...residents.values()].filter(entry => entryValid(entry) && (paused || wanted.has(entry.task.key))).sort((a, b) => inspectionRank(b) - inspectionRank(a));
  const entry = candidates[0];
  if (!entry) return;
  const version = JSON.stringify(thresholdValues), requested = entry.task.key + '@' + version;
  if (selectedInspection?.key === entry.task.key && selectedInspection.thresholdVersion === version || inspectionRequested === requested) return;
  inspectionRequested = requested;
  const token = ++inspectionToken, gen = generation, currentThreshold = thresholds();
  inspectionTask = inspectionTask.catch(() => {}).then(async () => {
   if (!inspectionOpen || token !== inspectionToken || gen !== generation) return;
   let data = installed === entry && analysis ? analysis : null;
   if (!data) { const decoded = []; for (const input of entry.inputs) { if (!inspectionOpen || token !== inspectionToken || gen !== generation) return; decoded.push({ ...input, pixels: await raster(input, entry.task.rect, entry.task.size) }); } if (!inspectionOpen || token !== inspectionToken || gen !== generation) return; data = analyze(decoded, entry.task); }
   if (token !== inspectionToken || gen !== generation) return;
   const region = { zh: '范围 [' + entry.task.rect.join(', ') + ']°；L' + entry.task.level + '；' + entry.task.size + '×' + entry.task.size + '。', en: 'Extent [' + entry.task.rect.join(', ') + ']°; L' + entry.task.level + '; ' + entry.task.size + '×' + entry.task.size + '. ' };
   const timeDescription = entry.metadata.timeRecords.map(record => record.source + ' ' + utc(record.observedAt)).join('；');
   const raw = entry.inputs.flatMap(input => input.parts || [input]).map((input, i) => ({ key: 'raw-' + i, title: '原图 · ' + input.providerId, titleEn: 'Original · ' + input.providerId, description: '已下载的供应方展示产品，未改色。原瓦片范围 [' + input.rect.join(', ') + ']°，名义时次 ' + utc(input.observedAt) + '。不是原始辐射数据。', descriptionEn: 'Downloaded provider display product, colours unchanged. Source tile extent [' + input.rect.join(', ') + ']°, nominal time ' + utc(input.observedAt) + '. Not raw radiance data.', blob: input.blob }));
   const [rendered, candidate, coverage] = await Promise.all([preview(data, 'rendered', currentThreshold), preview(data, 'candidate'), preview(data, 'coverage')]);
   if (token !== inspectionToken || gen !== generation) return;
   selectedInspection = { key: entry.task.key, metadata: entry.metadata, threshold: getThreshold(), thresholdVersion: version, analysis: data, items: [...raw, { key: 'rendered', title: '当前瓦片云形（门限后 CPU 对照）', titleEn: 'Current tile cloud shape (CPU comparison after threshold)', description: region.zh + timeDescription + '。仅当前瓦片，不代表整球；不模拟 GPU 屏幕足迹和 mipmap。', descriptionEn: region.en + timeDescription + '. Current tile only, not the whole globe; GPU screen footprint and mipmaps are not simulated.', blob: rendered }, { key: 'candidate', title: '候选信号（门限前）', titleEn: 'Candidate signal (before threshold)', description: region.zh + '展示亮度视觉代理，非科学云分类。紫色为缺测，夜间可见光不是晴空。', descriptionEn: region.en + 'Display brightness visual proxy, not a scientific cloud classification. Purple marks missing data; visible light at night is not clear sky.', blob: candidate }, { key: 'coverage', title: '有效输入覆盖（非云量）', titleEn: 'Valid input coverage (not cloud cover)', description: 'alpha × 卫星几何 × 观测时次昼夜权重 × 极区渐隐；仅Himawari所选通道。' + region.zh, descriptionEn: 'alpha × satellite geometry × day/night weight at observation time × polar fade; selected Himawari channel only. ' + region.en, blob: coverage }] };
   emit();
  }).catch(error => { diagnostics.inspectionError = String(error); }).finally(() => { if (inspectionRequested === requested) inspectionRequested = ''; });
 }
 function inspection() {
  if (source === 'legacy') return legacy?.inspection?.() || { available: false, threshold, items: [] };
  const item = selectedInspection, active = !!item && residents.has(item.key) && !!window.earthLab?.state.liveCloud && entryValid(residents.get(item.key));
  return { available: !!item, reason: item ? '' : '尚未获取当前视域的有效卫星瓦片；缺测不是晴空，检查器不会下载另一帧。', reasonEn: item ? '' : 'No valid satellite tile for the current view yet. Missing data is not clear sky; the inspector will not download another frame.', metadata: item?.metadata || null, threshold: getThreshold(), thresholds: thresholds(), items: item?.items || [], effective: { active, historicalFill: !!window.earthLab?.state.historicalFill }, selection: '当前视域中心附近最清晰驻留瓦片', selectionEn: 'Sharpest resident tile near the view center', residentTiles: [...residents.values()].map(entry => ({ key: entry.task.key, bbox: entry.task.rect, source: entry.metadata.source, observedTimes: entry.metadata.observedTimes, level: entry.task.level })) };
 }
 function setThreshold(value, options = {}) {
  const number = Number(value), id = options.sourceId || (source === 'legacy' ? 'mumi' : source);
  if (!Number.isFinite(number) || !Object.hasOwn(thresholdValues, id)) return Promise.reject(earthI18n.localError(Error, '云信号门限或来源无效', 'Invalid cloud signal threshold or source'));
  thresholdValues[id] = clamp(number); threshold = getThreshold(); diagnostics.thresholds = thresholds();
  try { window.earthPreferenceStorage()?.setItem('earth-cloud-v038-thresholds', JSON.stringify(thresholdValues)); } catch {}
  if (id === 'mumi') legacy?.setThreshold?.(thresholdValues.mumi, options);
  syncThresholds(); window.earthLab?.draw();
  if (!options.previewOnly && inspectionOpen) { if (selectedInspection) selectedInspection.thresholdVersion = ''; chooseInspection(); }
  return options.previewOnly || !inspectionOpen ? Promise.resolve({ threshold: thresholdValues[id], sourceId: id }) : inspectionTask.then(inspection);
 }
 function setInspectionOpen(value) { inspectionOpen = !!value; legacy?.setInspectionOpen?.(inspectionOpen && source === 'legacy'); if (!inspectionOpen) { inspectionToken++; inspectionRequested = ''; } }
 async function prepareInspection() { setInspectionOpen(true); if (source === 'legacy') return legacy?.prepareInspection?.(); chooseInspection(); await inspectionTask; return inspection(); }
 function updateDisplay() {
  if(window.earthLab?.state.cloudMode==='ifs'){window.earthForecast?.updateDisplay();return;}
  bindUI();
  legacy?.updateDisplay?.();
  syncOverlayUI(); diagnostics.source = source; diagnostics.overlay = source !== 'legacy'; diagnostics.channel = channel;
  if (window.earthDiagnostics) earthDiagnostics.cloudStream = diagnostics;
  if (source === 'legacy') {
   diagnostics.busy = false; diagnostics.mixedTime = false; diagnostics.observedTimes = [];
   const failure = diagnostics.lastError ? earthI18n.t(' Himawari叠加失败：', ' Himawari overlay failed: ') + shownError() + earthI18n.t('；已关闭高清，全球基础独立继续，可手动重新开启。', '. HD is off; the global base continues independently. You can turn it back on manually.') : '';
   const note = earthI18n.t('MUMI固定为全球基础；Himawari叠加关闭，不请求高清数据。官方基础不可用时可使用明确标注的Mat Eason二级备用，时次未知。不是科学云分类。', 'MUMI is the fixed global base. The Himawari overlay is off and no HD data is requested. If the official base is unavailable, a clearly labelled Mat Eason secondary fallback with unknown time may be used. Not a scientific cloud classification.') + failure;
   if ($('cloudStreamState')) $('cloudStreamState').textContent = earthI18n.t('Himawari叠加已关闭 · 仅MUMI全球基础 · 不请求高清数据', 'Himawari overlay off · MUMI global base only · No HD data requested') + failure;
   if ($('cloudSourceNote')) $('cloudSourceNote').textContent = note;
   if (failure) {
    const failureMarks = [' · Himawari叠加失败：', ' · Himawari overlay failed: '];
    for (const id of ['status', 'cloudState']) if ($(id)) $(id).textContent = failureMarks.reduce((text, mark) => text.split(mark)[0], $(id).textContent) + ' ·' + failure;
    if ($('cloudNotice')) $('cloudNotice').textContent = note;
   }
   return;
  }
  const lab = window.earthLab; if (!lab) return;
  const active = lab.state.liveCloud && residents.size > 0, times = [...new Set([...residents.values()].flatMap(entry => entry.metadata.observedTimes))].sort();
  const mixed = times.length > 1, current = providers.find(p => p.id === source), label = current.label + (current.channel === 'vis' ? earthI18n.t(' 可见光', ' visible light') : earthI18n.t(' 红外', ' infrared'));
  const baseActive = !!legacy?.metadata && legacy.valid(legacy.metadata) && !!lab.isBaseActive?.(), combinedActive = lab.state.liveCloud && (active || baseActive);
  let status = active ? label + ' · ' + residents.size + earthI18n.t(' 块驻留', ' resident tiles') + (baseActive ? earthI18n.t(' + 全球基础补缺', ' + global base fill') : earthI18n.t(' · 全球基础不可用', ' · Global base unavailable')) : baseActive ? earthI18n.t('全球基础显示中 · Himawari尚未载入', 'Showing global base · Himawari not loaded yet') : earthI18n.t('等待全球基础 / Himawari · 缺测不当晴空', 'Waiting for global base / Himawari · Missing data is not clear sky');
  if (!lab.state.liveCloud) status = earthI18n.t('在线云已关闭', 'Online clouds off') + (lab.state.historicalFill ? earthI18n.t(' · 历史底图', ' · Historical base map') : earthI18n.t(' · 不补历史云', ' · No historical fill'));
  if (paused) status += earthI18n.t(' · 调度暂停', ' · Scheduling paused');
  const busy = pending.size > 0 || !!capTask;
  if ($('status')) $('status').textContent = status;
  if ($('cloudState')) $('cloudState').textContent = status;
  if ($('cloudObserved')) $('cloudObserved').textContent = earthI18n.t('产品名义时次：', 'Nominal product time: ') + (times.length ? (mixed ? earthI18n.t('混合 ' + times.length + ' 时次；', 'Mixed, ' + times.length + ' times; ') + utc(times[0]) + ' — ' + utc(times.at(-1)) : utc(times[0])) : '—');
  if ($('cloudFetched')) $('cloudFetched').textContent = earthI18n.t('最近获取：', 'Last retrieved: ') + utc(diagnostics.lastSuccess);
  if ($('cloudStreamState')) $('cloudStreamState').textContent = earthI18n.t('驻留 ', 'Resident ') + residents.size + '/' + RESIDENT_LIMIT + earthI18n.t(' · 请求 ', ' · Requests ') + pending.size + '/' + CONCURRENCY + earthI18n.t(' · 等待 ', ' · Queued ') + queue.length + earthI18n.t(' · 缓存命中 ', ' · Cache hits ') + diagnostics.cacheHits;
  const note = earthI18n.t('MUMI固定全球基础；Himawari叠加已开启，仅所选通道参与高清合成，不进行多星拼接。', 'MUMI is the fixed global base. The Himawari overlay is on; only the selected channel is used for HD compositing, with no multi-satellite mosaic.') + earthI18n.t(' 高清未加载、超出覆盖或可见光夜区由仍有效的MUMI基础补缺；已确认的高清晴空不会因亮度低而补回基础云。', ' Where HD is not loaded, out of coverage, or visible light is at night, the still-valid MUMI base fills in. Confirmed HD clear sky is not refilled with base clouds because of low brightness.') + (baseActive ? earthI18n.t(' 全球基础当前可用。', ' The global base is currently available.') : earthI18n.t(' 全球基础当前不可用；高清缺测处无在线云。', ' The global base is currently unavailable; HD gaps have no online clouds.')) + earthI18n.t(' 红外仅接单调灰度显示，无亮温标定或逐像素质量掩膜；雪、冷地表、低云仍可能误判。云高为艺术剖面。', ' Infrared uses monotonic grayscale display values only, without brightness-temperature calibration or per-pixel quality masks; snow, cold ground and low clouds may still be misread. Cloud height is an artistic profile.') + (lab.state.historicalFill ? earthI18n.t(' 历史补全已开启，非当前天气。', ' Historical fill is on; it is not current weather.') : earthI18n.t(' 历史补全关闭。', ' Historical fill is off.')) + (diagnostics.lastError ? earthI18n.t(' 更新失败：', ' Update failed: ') + shownError() + earthI18n.t('；保留未过期同源瓦片。', '. Unexpired tiles from the same source are kept.') : '');
  if ($('cloudSourceNote')) $('cloudSourceNote').textContent = note;
  if ($('cloudNotice')) $('cloudNotice').textContent = note;
  if ($('refreshClouds')) $('refreshClouds').disabled = !!capTask;
  const card = document.querySelector('.cloud-card'); if (card) card.dataset.mode = combinedActive ? 'live' : 'error';
  if (window.earthDiagnostics) { earthDiagnostics.weather = active ? baseActive ? 'satellite-observation-tiles-with-base' : 'satellite-observation-tiles' : lab.state.liveCloud && baseActive ? 'global-base-only' : lab.state.historicalFill ? 'historical-fallback' : 'no-valid-observation'; earthDiagnostics.cloudStream = diagnostics; }
  diagnostics.source = source; diagnostics.busy = busy; diagnostics.mixedTime = mixed; diagnostics.observedTimes = times;
 }
 function syncOverlayUI() {
  const overlay = $('himawariOverlay');
  if (overlay) { overlay.classList.toggle('on', source !== 'legacy'); overlay.setAttribute('aria-checked', String(source !== 'legacy')); }
  if ($('himawariChannel')) $('himawariChannel').value = channel;
 }
 function bindUI() {
  const overlay = $('himawariOverlay'), select = $('himawariChannel');
  if (!overlay || !select || boundUI) return;
  boundUI = true; syncOverlayUI();
  overlay.addEventListener('click', () => { setOverlay(source === 'legacy').catch(error => log(error, { phase: 'overlay' })); });
  select.addEventListener('change', event => { setChannel(event.target.value).catch(error => log(error, { phase: 'channel' })); });
  $('sourceFocus')?.addEventListener('click', () => {
   const family = families.find(f => f.id === 'himawari'), lat = 8, vector = geo(family.lon, lat);
   window.earthLab?.set({ yaw: Math.atan2(vector[0], vector[2]), pitch: -lat * rad, viewMode: 'earth', rotate: false });
   if (source !== 'legacy') tick().catch(error => log(error, { phase: 'focus' }));
  });
 }
 function failOverlay(error) {
  abortWork(); selectedInspection = null;
  residents.clear(); pending.clear(); memory.clear(); memoryBytes = 0;
  source = 'legacy'; diagnostics.source = source;
  updateTimer();
  diagnostics.resident = 0; diagnostics.pending = 0; diagnostics.queued = 0; diagnostics.memoryBytes = 0;
  log(error, { phase: 'overlay-resource' });
  try { window.earthLab?.cloudAtlas?.dispose(); } catch (cleanupError) { diagnostics.cleanupError = String(cleanupError); }
  try { window.earthPreferenceStorage()?.setItem('earth-cloud-v038-overlay', 'false'); } catch {}
  legacy?.setInspectionOpen?.(inspectionOpen);
  updateTimer(); syncOverlayUI(); emit(); updateDisplay();
 }
 async function setSource(id) {
  if (!sourceIds.includes(id)) throw earthI18n.localError(RangeError, '不支持的卫星源：' + id, 'Unsupported satellite source: ' + id);
  try {
   if (id === source) { if (id === 'legacy') window.earthLab?.cloudAtlas?.dispose(); updateDisplay(); return source; }
   abortWork(); selectedInspection = null;
   residents.clear(); pending.clear(); memory.clear(); memoryBytes = 0;
   diagnostics.resident = 0; diagnostics.pending = 0; diagnostics.queued = 0; diagnostics.memoryBytes = 0;
   source = id;
   if (id !== 'legacy') channel = providers.find(p => p.id === id).channel;
   diagnostics.source = id; diagnostics.lastError = null; lastCapCheck = 0;
   if (source === 'legacy') window.earthLab?.cloudAtlas?.dispose();
   else window.earthLab?.cloudAtlas?.reset();
   try { window.earthPreferenceStorage()?.setItem('earth-cloud-v038-overlay', String(source !== 'legacy')); window.earthPreferenceStorage()?.setItem('earth-cloud-v038-channel', channel); } catch {}
   legacy?.setInspectionOpen?.(inspectionOpen && source === 'legacy');
   updateTimer(); syncOverlayUI(); emit(); updateDisplay();
   if (started && !paused) {
    if (source !== 'legacy') await tick(true);
    if (inspectionOpen) await prepareInspection();
   }
  } catch (error) { failOverlay(error); }
  return source;
 }
 async function setOverlay(value) {
  try { return await setSource(value ? 'himawari-' + channel : 'legacy'); }
  catch (error) { failOverlay(error); return source; }
 }
 async function setChannel(value) {
  if (value !== 'vis' && value !== 'ir') throw earthI18n.localError(RangeError, '不支持的Himawari通道：' + value, 'Unsupported Himawari channel: ' + value);
  channel = value;
  try { window.earthPreferenceStorage()?.setItem('earth-cloud-v038-channel', channel); } catch {}
  syncOverlayUI();
  if (source !== 'legacy') { try { await setSource('himawari-' + channel); } catch (error) { failOverlay(error); } }
  return channel;
 }
 async function start() {
  bindUI(); started = true;
  syncThresholds(); legacy?.setThreshold?.(thresholdValues.mumi, { previewOnly: true });
  if (!paused) { legacy?.setPaused(false); Promise.resolve(legacy?.start?.()).catch(error => log(error, { phase: 'base-start' })); }
  updateTimer();
  if (source !== 'legacy') await tick(true);
  updateDisplay();
  return { source, started };
 }
 function setPaused(value) {
  const next = !!value; if (next === paused) return;
  paused = next;
  if (paused) abortWork();
  updateTimer();
  legacy?.setPaused(paused);
  if (!paused && started) { Promise.resolve(legacy?.start?.()).catch(error => log(error, { phase: 'base-resume' })); if (source !== 'legacy') tick().catch(error => log(error, { phase: 'resume' })); }
  updateDisplay();
 }
 async function refresh() {
  if (paused || !started) return { source, paused };
  Promise.resolve(legacy?.refresh?.()).catch(error => log(error, { phase: 'base-refresh' }));
  if (source === 'legacy') return legacy?.inspection?.();
  lastCapCheck = 0;
  for (const [key, failure] of failures) { failure.retryAt = 0; if (failure.partial) failures.set(key, failure); }
  for (const failure of capFailures.values()) failure.retryAt = 0;
  await tick(true); return inspection();
 }
 const api = { start, setPaused, setSource, setOverlay, setChannel, refresh, updateDisplay, inspection, setThreshold, thresholds, getThreshold, prepareInspection, setInspectionOpen, stop() { setPaused(true); }, valid, get source() { return source; }, get overlay() { return source !== 'legacy'; }, get channel() { return channel; }, get metadata() { return inspection().metadata; }, diagnostics, installTile };
 window.earthStream = api;
 window.earthClouds = { ...legacy, ...api, get source() { return source; }, get overlay() { return source !== 'legacy'; }, get channel() { return channel; }, get metadata() { return inspection().metadata; } };
 window.earthStreamInternals = Object.freeze({ providers, families, sourceIds, matrix, tileRect, geo, dot, centerVector, viewCap, owner, smooth, latestTime, parseCapabilities, channelWeight, geometricCoverage, availableAt, rawSpec, buildPlan, takeNextTask, analyze, encoded, valid, constants: { MAX_AGE, CACHE_LIMIT, MEMORY_LIMIT, RESIDENT_LIMIT, CONCURRENCY }, get records() { return { ...records }; }, get residents() { return [...residents.values()].map(entry => ({ key: entry.task.key, metadata: entry.metadata })); } });
 addEventListener('earth-interaction-end',()=>{if(started&&!paused&&source!=='legacy'){plan();tick().catch(error=>log(error,{phase:'interaction-resume'}));}});
 addEventListener('online', () => { if (source !== 'legacy') refresh().catch(error => log(error)); });
 addEventListener('earth-language-change', () => { if (window.earthLab) updateDisplay(); });
 addEventListener('visibilitychange', () => { if (!document.hidden && source !== 'legacy') tick().catch(error => log(error)); });
 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUI, { once: true }); else bindUI();
})();
