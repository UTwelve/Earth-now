/* 当前帧检查器：只读取内存中的图像，不发起下载。 */
'use strict';
(() => {
 const $ = id => document.getElementById(id);
 const dialog = $('cloudInspector');
 let commitTimer, dragging = false, pendingPreview = null;
 let urls = [], busy = false, selectedKey = null, refreshQueued = false, advancedOpen = false, preparation = 0, activePreparations = 0;
 const earthI18n = window.earthI18n || { t: zh => zh, isZh: () => true }, en = () => earthI18n.isZh?.() === false;
 const message = error => error?.localizedMessage?.() || error?.message || error;
 const local = (value, english) => en() && english ? english : value;
 const sourceNames = { mumi: ['MUMI全球基础', 'MUMI global base'], 'himawari-vis': ['Himawari 可见光', 'Himawari visible light'], 'himawari-ir': ['Himawari 红外', 'Himawari infrared'] };
 let inspectionText = null, thresholdText = null;
 function setInspection(render) { inspectionText = render; $('inspectionStatus').textContent = render(); }
 function setThresholdStatus(render) { thresholdText = render; $('thresholdStatus').textContent = render(); }
 const pendingThresholds = new Map();
 function queueRefresh() {
  if (!dialog.open || busy || dragging || refreshQueued || activePreparations) return;
  refreshQueued = true;
  queueMicrotask(async () => {
   try { if (dialog.open && !busy && !dragging) await prepareAndRefresh(); }
   finally { refreshQueued = false; }
  });
 }
 async function prepareAndRefresh() {
  const request = ++preparation;
  activePreparations++;
  dialog.setAttribute('aria-busy', 'true');
  setInspection(() => earthI18n.t('正在按需准备当前云图对照；不会重新下载…', 'Preparing the current cloud map comparison on demand; nothing is downloaded again…'));
  try {
   await window.earthClouds?.prepareInspection?.();
   if (dialog.open && request === preparation) refresh();
  } catch (error) {
   if (dialog.open && request === preparation) setInspection(() => earthI18n.t('准备当前帧失败：', 'Could not prepare the current frame: ') + message(error));
  } finally {
   activePreparations--;
   if (request === preparation) dialog.setAttribute('aria-busy', String(busy));
  }
 }
 function releaseImages() {
  $('inspectionGrid').replaceChildren();
  for (const url of urls) URL.revokeObjectURL(url);
  urls = [];
 }
 function time(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date.toISOString().replace('T', ' ').replace('.000Z', ' UTC') : earthI18n.t('未知', 'Unknown');
 }
 function field(label, value) {
  const term = document.createElement('dt'), detail = document.createElement('dd');
  term.textContent = label; detail.textContent = value;
  $('inspectionMetadata').append(term, detail);
 }
 function refresh() {
  releaseImages();
  $('inspectionMetadata').replaceChildren();
  let frame;
  try { frame = window.earthClouds?.inspection?.(); }
  catch (error) { setInspection(() => earthI18n.t('读取当前帧失败：', 'Could not read the current frame: ') + message(error)); return; }
  const metadata = frame?.metadata || {};
  field(earthI18n.t('来源', 'Source'), local(metadata.source, metadata.sourceEn) || earthI18n.t('尚无来源数据', 'No source data yet'));
  field(earthI18n.t('产品名义时次', 'Nominal product time'), metadata.observedAt ? time(metadata.observedAt) : metadata.observedTimes?.length > 1 ? earthI18n.t('混合时次 · 各产品分别列示', 'Mixed times · listed per product') : earthI18n.t('未知 · 不以获取时间代替', 'Unknown · retrieval time is not substituted'));
  field(earthI18n.t('获取时间', 'Retrieved'), time(metadata.retrievedAt));
  field(earthI18n.t('历史云补全', 'Historical cloud fill'), window.earthLab?.state.historicalFill ? earthI18n.t('已开启 · 历史参考，不是当前观测', 'On · historical reference, not a current observation') : earthI18n.t('已关闭 · 默认设置', 'Off · default'));
  if (metadata.products) field(earthI18n.t('产品', 'Products'), Array.isArray(metadata.products) ? metadata.products.join(' / ') : String(metadata.products));
  field(earthI18n.t('覆盖含义', 'Coverage meaning'), local(metadata.coverageDescription, metadata.coverageDescriptionEn) || (metadata.coverageMeaning === 'unknown-internal-coverage-visual-composite' ? earthI18n.t('备用合成内部有效覆盖未知；极区不作观测', 'Internal valid coverage of the fallback composite is unknown; polar regions are not treated as observed') : metadata.coverageMeaning === 'stream-geometry-daylight-alpha' ? earthI18n.t('下载图像alpha × 卫星几何覆盖 × 可见光观测时刻昼夜掩膜；不是科学云分类', 'Downloaded image alpha × satellite geometric coverage × day/night mask at the visible-light observation time; not a scientific cloud classification') : earthI18n.t('IR/Dust共同alpha；不是云识别质量或全球完整覆盖保证', 'Shared IR/Dust alpha; not a guarantee of cloud detection quality or complete global coverage')));
  if(metadata.rect || metadata.bbox)field(earthI18n.t('当前检查瓦片范围', 'Inspected tile extent'), (metadata.rect || metadata.bbox).join(' / ')+earthI18n.t(' °（西/南/东/北）', ' ° (W/S/E/N)'));
  if(metadata.width&&metadata.height)field(earthI18n.t('瓦片输出尺寸', 'Tile output size'),metadata.width+' × '+metadata.height);
  if(metadata.resolution)field(earthI18n.t('瓦片分辨率说明', 'Tile resolution'), typeof metadata.resolution==='object'?JSON.stringify(metadata.resolution):String(metadata.resolution));
  if(metadata.timeRecords?.length)field(earthI18n.t('瓦片各产品时次', 'Product times in tile'),metadata.timeRecords.map(record=>record.source+' · '+time(record.observedAt)).join(' / '));
  else if(metadata.observedTimes?.length>1)field(earthI18n.t('瓦片各产品时次', 'Product times in tile'),metadata.observedTimes.map(time).join(' / '));
  if(metadata.timeMeaning)field(earthI18n.t('时次说明', 'Time meaning'), local(metadata.timeMeaning, metadata.timeMeaningEn));
  if(metadata.sourceTimes)field(earthI18n.t('各源名义时次', 'Nominal time per source'), JSON.stringify(metadata.sourceTimes));
  const thresholds = frame?.thresholds || metadata.thresholds;
  if (thresholds && typeof thresholds === 'object') {
   field(earthI18n.t('门限应用方式', 'Threshold application'), earthI18n.t('MUMI基础、Himawari可见光与红外分别应用独立门限。', 'MUMI base, Himawari visible light and infrared each use an independent threshold.'));
   for (const [sourceId, [zhName, enName]] of Object.entries(sourceNames)) {
    const value = Number(thresholds[sourceId]);
    if (Number.isFinite(value)) field(earthI18n.t(zhName + ' · 门限', enName + ' · threshold'), value.toFixed(2));
   }
  } else {
   const threshold = Number(frame?.threshold ?? metadata.threshold);
   if (Number.isFinite(threshold)) field(earthI18n.t('当前检查图像门限 · 非整球统一值', 'Threshold of inspected image · not a single global value'), threshold.toFixed(2));
  }
  syncControl();
  const items = (frame?.items || []).filter(item => item.blob instanceof Blob);
  $('cloudThreshold').disabled = typeof window.earthClouds?.setThreshold !== 'function';
  const noRaw = frame?.available && !items.some(item => /raw|original|source/i.test(item.key)), inactive = frame?.available && frame.effective?.active === false, available = !!frame?.available, hasItems = !!items.length;
  setInspection(() => (!available
   ? earthI18n.t('暂无可检查的当前云图。未知区域不是晴空；未请求重新下载。', 'No current cloud map to inspect. Unknown areas are not clear sky; nothing was downloaded again.')
   : hasItems ? earthI18n.t('以下为当前帧已保存的原图与处理结果；打开此窗口不会重新下载。', 'Saved originals and processing results of the current frame are shown below; opening this window downloads nothing.') : earthI18n.t('当前帧没有可展示的图像；未请求重新下载。', 'The current frame has no images to show; nothing was downloaded again.'))
   + (noRaw ? earthI18n.t(' 本帧未保留下载原图（例如旧缓存），无法展示原图对照。', ' This frame kept no downloaded original (for example an old cache), so no original comparison is available.') : '')
   + (inactive ? earthI18n.t(' 在线云当前未参与三维渲染（已关闭或失效），此处保留最近获取帧供核查。', ' Online clouds are not used in 3D rendering now (off or invalid); the latest retrieved frame is kept here for checking.') : ''));
  const advanced = document.createElement('details'), summary = document.createElement('summary'), extraGrid = document.createElement('div');
  advanced.className = 'inspection-details'; advanced.open = advancedOpen;
  summary.textContent = earthI18n.t('候选门限前与输入覆盖', 'Pre-threshold candidate and input coverage'); extraGrid.className = 'inspection-grid'; advanced.append(summary, extraGrid);
  advanced.addEventListener('toggle', () => { advancedOpen = advanced.open; });
  for (const item of items) {
   const figure = document.createElement('figure'), heading = document.createElement('h3');
   const description = document.createElement('p'), viewport = document.createElement('div');
   const image = document.createElement('img'), controls = document.createElement('div');
   const zoom = document.createElement('button'), download = document.createElement('a');
   figure.className = 'inspection-image'; heading.textContent = local(item.title, item.titleEn) || item.key;
   description.textContent = local(item.description, item.descriptionEn) || '';
   viewport.className = 'inspection-viewport';
   const url = URL.createObjectURL(item.blob); urls.push(url);
   image.src = url; image.alt = local(item.title, item.titleEn) || item.key; image.decoding = 'async';
   image.addEventListener('error', () => { description.textContent += earthI18n.t(' 图像解码失败，无法显示。', ' Image decoding failed; cannot display.'); });
   image.addEventListener('load', () => { download.textContent = earthI18n.t('保存图像 · ', 'Save image · ') + image.naturalWidth + ' × ' + image.naturalHeight; });
   zoom.type = 'button'; zoom.textContent = earthI18n.t('查看原尺寸', 'View full size'); zoom.setAttribute('aria-pressed', 'false');
   zoom.onclick = () => {
    const full = viewport.classList.toggle('full-resolution');
    zoom.textContent = full ? earthI18n.t('适应面板', 'Fit panel') : earthI18n.t('查看原尺寸', 'View full size'); zoom.setAttribute('aria-pressed', String(full));
    selectedKey = full ? item.key : null;
   };
   if (selectedKey === item.key) { viewport.classList.add('full-resolution'); zoom.textContent = earthI18n.t('适应面板', 'Fit panel'); zoom.setAttribute('aria-pressed', 'true'); }
   download.href = url;
   download.download = 'cloud-' + String(item.key).replace(/[^a-zA-Z0-9_-]/g, '_') + (item.blob.type === 'image/jpeg' ? '.jpg' : '.png');
   download.textContent = earthI18n.t('保存图像', 'Save image'); controls.className = 'inspection-image-controls';
   controls.append(zoom, download); viewport.append(image); figure.append(heading, description, viewport, controls);
   (['candidate', 'coverage'].includes(item.key) ? extraGrid : $('inspectionGrid')).append(figure);
  }
  if (extraGrid.children.length) $('inspectionGrid').append(advanced);
 }
 function showThreshold() {
  const value = Number($('cloudThreshold').value);
  $('cloudThresholdOut').textContent = value.toFixed(2);
  $('cloudThreshold').style.setProperty('--pct', value * 100 + '%');
 }
 async function applyThreshold() {
  if (busy || !pendingThresholds.size) return;
  busy = true; dialog.setAttribute('aria-busy', 'true');
  try {
   while (pendingThresholds.size) {
    const [sourceId, value] = pendingThresholds.entries().next().value;
    pendingThresholds.delete(sourceId);
    setThresholdStatus(() => earthI18n.t('正在保存所选来源门限…', 'Saving the threshold for the selected source…'));
    await window.earthClouds.setThreshold(value, { sourceId });
   }
   setThresholdStatus(() => earthI18n.t('独立来源门限已保存；未重新下载。', 'Per-source threshold saved; nothing was downloaded again.'));
  } catch (error) {
   setThresholdStatus(() => earthI18n.t('门限未应用：', 'Threshold not applied: ') + message(error));
  } finally {
   busy = false; dialog.setAttribute('aria-busy', 'false');
   syncControl(); queueRefresh();
  }
 }
 function commitPreview() {
  clearTimeout(commitTimer);
  dragging = false;
  if (pendingPreview) {
   pendingThresholds.set(pendingPreview.sourceId, pendingPreview.value);
   pendingPreview = null;
  }
  return applyThreshold();
 }
 $('cloudThreshold').addEventListener('input', () => {
  dragging = true; showThreshold();
  const sourceId = $('cloudThresholdSource').value, value = Number($('cloudThreshold').value);
  pendingPreview = { sourceId, value };
  try {
   Promise.resolve(window.earthClouds.setThreshold(value, { sourceId, previewOnly: true })).catch(error => {
    setThresholdStatus(() => earthI18n.t('预览失败：', 'Preview failed: ') + message(error));
   });
   setThresholdStatus(() => earthI18n.t('所选来源已实时预览；停止后保存。', 'Live preview for the selected source; saved when you stop.'));
  } catch (error) { setThresholdStatus(() => earthI18n.t('预览失败：', 'Preview failed: ') + message(error)); }
  clearTimeout(commitTimer);
  commitTimer = setTimeout(commitPreview, 180);
 });
 function syncControl() {
  if (dragging) return;
  const value = Number(window.earthClouds?.getThreshold?.($('cloudThresholdSource').value));
  if (Number.isFinite(value)) $('cloudThreshold').value = value;
  $('cloudThreshold').disabled = typeof window.earthClouds?.setThreshold !== 'function';
  showThreshold();
 }
 $('cloudThresholdSource').addEventListener('change', () => { commitPreview(); syncControl(); });
 syncControl();
 function cancelInspection() {
  preparation++;
  window.earthClouds?.setInspectionOpen?.(false);
  dialog.setAttribute('aria-busy', 'false');
  releaseImages();
 }
 // close事件可被浏览器延后；在任何程序close()返回前同步取消派生任务。
 const nativeDialogClose = dialog.close.bind(dialog);
 dialog.close = function(...args) { cancelInspection(); return nativeDialogClose(...args); };
 $('closeInspector').onclick = () => dialog.close();
 dialog.addEventListener('cancel', cancelInspection);
 dialog.addEventListener('close', () => { if (!dialog.open) cancelInspection(); });
 window.addEventListener('earth-cloud-frame', () => { syncControl(); queueRefresh(); });
 window.addEventListener('earth-language-change', () => {
  if (thresholdText && $('thresholdStatus').textContent) $('thresholdStatus').textContent = thresholdText();
  if (!dialog.open) return;
  if (busy || dragging || activePreparations) { if (inspectionText) $('inspectionStatus').textContent = inspectionText(); return; }
  refresh();
 });
 window.earthCloudInspector = {
  async open() {
   if (!dialog.open) dialog.showModal();
   window.earthClouds?.setInspectionOpen?.(true);
   await prepareAndRefresh();
  },
  refresh() { if (dialog.open) return prepareAndRefresh(); }
 };
})();
