'use strict';
(() => {
 const {t, localError, errorText} = window.earthI18n;
 const EARTH_RADIUS_KM = 6371, AU_KM = 149597870.7;
 const MIN_TIME = Date.parse('1900-01-01T00:00:00Z'), MAX_TIME = Date.parse('2100-12-31T23:59:59.999Z');
 const STORAGE_KEY = 'earth-astronomy-v038', CACHE_MS = 250;
 let mode = 'live', rate = 1, anchorMs = Date.now(), anchorClock = performance.now();
 let cached = null, cachedClock = -Infinity, lastNotice = 0, editingTime = false, uiError = null;
 const clampTime = ms => Math.max(MIN_TIME, Math.min(MAX_TIME, ms));
 function parseTime(value) {
  if (typeof value === 'string') {
   const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i.exec(value);
   if (!parts) throw localError(RangeError, '请输入带 Z 或时区偏移的完整 ISO 时间。', 'Enter a complete ISO timestamp ending in Z or a time zone offset.');
   const [year, month, day, hour, minute, second] = parts.slice(1).map(part => Number(part || 0));
   const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
   if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) throw localError(RangeError, '日期或时间不存在。', 'The date or time does not exist.');
  }
  const ms = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ms) || ms < MIN_TIME || ms > MAX_TIME) throw localError(RangeError, '时间须在 1900–2100 年范围内。', 'Time must be between 1900 and 2100.');
  return ms;
 }
 try {
  const saved = JSON.parse(window.earthPreferenceStorage()?.getItem(STORAGE_KEY) || 'null');
  if (saved && (saved.mode === 'live' || saved.mode === 'manual') && Number.isFinite(saved.rate) && Math.abs(saved.rate) <= 86400) {
   anchorMs = parseTime(saved.utc); mode = saved.mode; rate = saved.rate;
  }
 } catch {}
 function getTime() {
  return new Date(clampTime(mode === 'live' ? Date.now() : anchorMs + (performance.now() - anchorClock) * rate));
 }
 function persist() {
  try { window.earthPreferenceStorage()?.setItem(STORAGE_KEY, JSON.stringify({ mode, rate, utc: getTime().toISOString() })); } catch {}
 }
 function notify(save = true) {
  cached = null; cachedClock = -Infinity; editingTime = false; uiError = null;
  if (save) persist();
  updateUI();
  window.dispatchEvent(new Event('earth-time-change'));
 }
 function setTime(value) {
  anchorMs = parseTime(value); anchorClock = performance.now(); mode = 'manual';
  notify(); return getTime();
 }
 function setMode(value) {
  if (value !== 'live' && value !== 'manual') throw localError(RangeError, '时间模式仅支持 live 或 manual。', 'Time mode must be live or manual.');
  const ms = getTime().getTime(); mode = value; anchorMs = ms; anchorClock = performance.now();
  notify(); return mode;
 }
 function setRate(value) {
  const next = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isFinite(next) || Math.abs(next) > 86400) throw localError(RangeError, '播放倍率必须是 −86400 至 86400 的有限数字。', 'Playback speed must be a finite number between −86400 and 86400.');
  anchorMs = getTime().getTime(); anchorClock = performance.now(); rate = next; mode = 'manual';
  notify(); return rate;
 }
 function resetNow() {
  mode = 'live'; rate = 1; anchorMs = Date.now(); anchorClock = performance.now();
  notify(); return getTime();
 }
 function sample(value) {
  const clock = performance.now();
  if (value === undefined && cached && clock - cachedClock < CACHE_MS) { cached.astronomyEnabled = !!window.Astronomy && window.earthLab?.state?.realSun !== false; return cached; }
  const date = value === undefined ? getTime() : new Date(parseTime(value));
  const A = window.Astronomy;
  const result = { date, utc: date.toISOString(), ms: date.getTime(), sunRadius: 695700 / EARTH_RADIUS_KM, moonRadius: 1737.4 / EARTH_RADIUS_KM, earthRadiusKm: EARTH_RADIUS_KM, astronomyEnabled: !!A && window.earthLab?.state?.realSun !== false, sunEarth: [0, 0, 0], moonEarth: [0, 0, 0], coordinateFrame: 'Earth-fixed [-ECEF.X, ECEF.Z, ECEF.Y]', positionModel: 'GeoVector(Sun,true); GeoVector(Moon,true)=GeoMoon; official eclipse convention' };
  if (A) {
   const rotation = A.Rotation_EQJ_EQD(date);
   const theta = A.SiderealTime(date) * Math.PI / 12, c = Math.cos(theta), s = Math.sin(theta);
   const scale = AU_KM / EARTH_RADIUS_KM;
   function earthFixed(body) {
    // 太阳含光行时和光行差；GeoVector 的月球分支直接使用 GeoMoon，与库内日食算法一致。
    const v = A.RotateVector(rotation, A.GeoVector(body, date, true));
    const x = c * v.x + s * v.y, y = -s * v.x + c * v.y;
    return [-x * scale, v.z * scale, y * scale];
   }
   result.sunEarth = earthFixed(A.Body.Sun); result.moonEarth = earthFixed(A.Body.Moon);
   result.sunDistanceKm = Math.hypot(...result.sunEarth) * EARTH_RADIUS_KM;
   result.moonDistanceKm = Math.hypot(...result.moonEarth) * EARTH_RADIUS_KM;
  } else {
    result.errorDetail = localError(Error, '本地 Astronomy Engine 未载入，真实天文渲染不可用。', 'Astronomy Engine did not load. Astronomical rendering is unavailable.');
    result.error = result.errorDetail.message;
   }
  if (value === undefined) { cached = result; cachedClock = clock; }
  return result;
 }
 const examples = Object.freeze({ eclipse2024: '2024-04-08T18:17:18Z', eclipse2026: '2026-08-12T17:45:46.794Z' });
 window.earthAstronomy = { sample, getTime, setTime, setMode, setRate, resetNow, examples, get mode() { return mode; }, get rate() { return rate; }, minTime: new Date(MIN_TIME).toISOString(), maxTime: new Date(MAX_TIME).toISOString() };
 const $ = id => document.getElementById(id);
 function updateUI() {
  if (!$('astroUTC')) return;
  const date = getTime(), available = !!window.Astronomy;
  $('astroUTC').textContent = date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
  $('astroMode').value = mode;
  const rates = $('astroRate');
  if (![...rates.options].some(option => Number(option.value) === rate)) {
   let custom = rates.querySelector('[data-custom-rate]');
   if (!custom) { custom = document.createElement('option'); custom.dataset.customRate = ''; rates.add(custom); }
   custom.value = String(rate); custom.textContent = rate + '×';
  }
  rates.value = String(rate); rates.disabled = mode === 'live';
  if (!editingTime && document.activeElement !== $('astroTime')) $('astroTime').value = date.toISOString().slice(0, 19);
  $('astroError').textContent = uiError ? errorText(uiError, t('无法应用天文设置。', 'Unable to apply astronomy settings.')) : available ? '' : t('本地星历未载入：真实天文不可用，不能以人工太阳替代天文数据。', 'The local ephemeris did not load. Astronomical rendering is unavailable.');
  $('astroStatus').textContent = (mode === 'live' ? t('实时 · 系统 UTC', 'Live · System UTC') : rate === 0 ? t('手动 · 已暂停', 'Manual · Paused') : t(`手动 · ${rate}× 播放`, `Manual · ${rate}× playback`)) + t('；时间模拟不回放天气，云图时效与缺测以云源状态为准。', '. Time simulation does not replay weather. See cloud source status for validity and coverage.');
 }
 function bindUI() {
  if (!$('astroUTC')) return;
  const action = fn => { try { fn(); } catch (e) { uiError = e; updateUI(); } };
  $('astroTime').addEventListener('input', () => { editingTime = true; });
  $('astroMode').addEventListener('change', e => action(() => setMode(e.target.value)));
  $('astroApply').addEventListener('click', () => action(() => { setTime($('astroTime').value + 'Z'); setRate(0); }));
  $('astroRate').addEventListener('change', e => action(() => setRate(Number(e.target.value))));
  $('astroNow').addEventListener('click', resetNow);
  for (const [id, utc] of [['astroEclipse2024', examples.eclipse2024], ['astroEclipse2026', examples.eclipse2026]]) $(id).addEventListener('click', () => action(() => { setTime(utc); setRate(0); }));
  updateUI();
 }
 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUI, { once: true }); else bindUI();
 window.addEventListener('earth-language-change', () => { cached = null; updateUI(); });
 setInterval(() => {
  updateUI();
  if ((mode === 'live' || rate !== 0) && performance.now() - lastNotice > 15000) { persist(); lastNotice = performance.now(); }
 }, CACHE_MS);
})();
