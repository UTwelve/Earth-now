/* v0.2.1：遥测「信号捕获」面板（媒体信息 + 音频折线）与 Bloom / 色差后期。 */
(function (root) {
  'use strict';
  const doc = root.document;
  const SVGNS = 'http://www.w3.org/2000/svg';
  let visible = true, panel, canvas, ctx, cover, titleEl, metaEl, barEl, timeEl, raf = 0;

  const en = () => /^en(?:-|$)/i.test(doc.documentElement?.lang || '');
  const mmss = s => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  function build() {
    if (panel) return;
    panel = doc.createElement('section');
    panel.id = 'signalCapture'; panel.hidden = true; panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML = '<div class="sig-tag"></div><div class="sig-head"><div class="sig-cover"></div><div class="sig-text"><span class="sig-title"></span><span class="sig-meta"></span></div></div><canvas class="sig-wave" width="360" height="64"></canvas><div class="sig-prog"><i></i></div><div class="sig-time"></div>';
    doc.body.appendChild(panel);
    canvas = panel.querySelector('canvas'); ctx = canvas.getContext('2d');
    cover = panel.querySelector('.sig-cover'); titleEl = panel.querySelector('.sig-title');
    metaEl = panel.querySelector('.sig-meta'); barEl = panel.querySelector('.sig-prog i'); timeEl = panel.querySelector('.sig-time');
  }

  // Layout is read only after resize/visibility/position changes, never during interpolation.
  const placement = { dirty: true, x: null, y: null, targetX: 0, targetY: 84, last: null, reads: 0 };
  const motionQuery = root.matchMedia?.('(prefers-reduced-motion: reduce)');
  let postDirty = true, signalAccent = '#ff6a2b';
  function invalidateGeometry() { placement.dirty = true; postDirty = true; }
  function measurePlacement() {
    placement.dirty = false; placement.reads++;
    const hud = doc.getElementById('tourHud'), r = hud && !hud.hidden ? hud.getBoundingClientRect() : null;
    const size = panel.getBoundingClientRect(), css = root.getComputedStyle(doc.documentElement);
    signalAccent = css.getPropertyValue('--accent').trim() || '#ff6a2b';
    const safe = name => Math.max(0, parseFloat(css.getPropertyValue(name)) || 0);
    const edge = root.innerWidth <= 760 ? 14 : 32;
    const left = edge + safe('--safe-l'), right = 14 + safe('--safe-r');
    const top = 12 + safe('--safe-t'), bottom = 14 + safe('--safe-b');
    const maxX = Math.max(left, root.innerWidth - size.width - right);
    const maxY = Math.max(top, root.innerHeight - size.height - bottom);
    let y = r?.height ? r.bottom + 14 : 84 + safe('--safe-t');
    // A centered/large HUD may leave more room above than below. Otherwise clamp to the viewport.
    if (r?.height && y > maxY && r.top - size.height - 14 >= top) y = r.top - size.height - 14;
    placement.targetX = Math.max(left, Math.min(maxX, r?.height ? r.left : left));
    placement.targetY = Math.max(top, Math.min(maxY, y));
  }
  function place(now) {
    if (placement.dirty) measurePlacement();
    const dt = placement.last === null ? 0 : Math.max(0, (now - placement.last) / 1000);
    placement.last = now;
    const snap = placement.x === null || motionQuery?.matches;
    const a = snap ? 1 : -Math.expm1(-dt / .12);
    const x = snap ? placement.targetX : placement.x + (placement.targetX - placement.x) * a;
    const y = snap ? placement.targetY : placement.y + (placement.targetY - placement.y) * a;
    const nx = Math.abs(x - placement.targetX) < .05 ? placement.targetX : x;
    const ny = Math.abs(y - placement.targetY) < .05 ? placement.targetY : y;
    if (nx !== placement.x || ny !== placement.y) {
      placement.x = nx; placement.y = ny;
      panel.style.transform = `translate3d(${nx.toFixed(3)}px,${ny.toFixed(3)}px,0)`;
      const entry = caEntries.get('signalCapture');
      if (entry) setMapOrigin(entry, nx, ny);
    }
  }
  function observeGeometry() {
    const hud = doc.getElementById('tourHud');
    if (root.ResizeObserver) {
      const observer = new root.ResizeObserver(invalidateGeometry);
      observer.observe(panel); if (hud) observer.observe(hud);
    } else root.setInterval(invalidateGeometry, 300);
    const observer = new root.MutationObserver(records => {
      if (records.some(r => r.target.getAttribute(r.attributeName) !== r.oldValue)) invalidateGeometry();
    });
    if (hud) observer.observe(hud, { attributes: true, attributeOldValue: true, attributeFilter: ['hidden', 'style', 'data-pos', 'data-style'] });
    observer.observe(doc.documentElement, { attributes: true, attributeOldValue: true, attributeFilter: ['style', 'class'] });
    observer.observe(doc.body, { attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
    root.addEventListener('resize', invalidateGeometry);
    root.visualViewport?.addEventListener('resize', invalidateGeometry);
    root.visualViewport?.addEventListener('scroll', invalidateGeometry);
    motionQuery?.addEventListener?.('change', invalidateGeometry);
    doc.fonts?.ready.then(invalidateGeometry);
  }

  let lastCover = null;
  function frame(now) {
    raf = root.requestAnimationFrame(frame);
    const m = root.EarthMedia?.read?.();
    const show = visible && !!m && !doc.body.classList.contains('clean');
    if (panel.hidden === show) { panel.hidden = !show; invalidateGeometry(); }
    if (postDirty) refreshPostGeometry();
    if (!show) { placement.last = null; return; }
    place(now);
    const E = en();
    panel.querySelector('.sig-tag').textContent = m.signal ? (E ? '▌EARTH SIGNAL ACQUIRED' : '▌捕获到地球信号') : (E ? '▌SCANNING FOR EARTH SIGNAL…' : '▌正在搜寻地球信号…');
    panel.classList.toggle('locked', !!m.signal);
    titleEl.textContent = m.title || (E ? 'NO CARRIER' : '无载波');
    metaEl.textContent = [m.artist, m.album].filter(Boolean).join(' · ') || (m.mediaEnabled === false ? (E ? 'Media integration off' : '媒体集成已关闭') : '—');
    if (lastCover !== m.thumbnail) { lastCover = m.thumbnail; cover.style.backgroundImage = m.thumbnail ? `url("${m.thumbnail}")` : ''; cover.classList.toggle('has-art', !!m.thumbnail); }
    barEl.style.width = m.duration ? (m.position / m.duration * 100).toFixed(2) + '%' : '0';
    // v1.5.0: playing media but no WE FFT for >3 s points at the host audio feed, not this wallpaper.
    const noAudio = m.playing && m.audioRegistered && (m.audioAgeMs ?? Infinity) > 3000;
    const gain = `GAIN ×${m.sensitivity.toFixed(2)}` + (noAudio ? (E ? "  · NO AUDIO DATA" : "  · 无音频数据") : "");
    timeEl.textContent = m.duration ? `T+${mmss(m.position)} / ${mmss(m.duration)}  ${gain}` : gain;
    draw(m);
  }

  let shown = null;
  function draw(m) {
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, h * i / 4 + .5); ctx.lineTo(w, h * i / 4 + .5); ctx.stroke(); }
    // 包络历史（暗线）
    const hist = m.history, n = hist.length;
    ctx.beginPath(); ctx.strokeStyle = 'rgba(242,242,238,.35)';
    for (let i = 0; i < n; i++) { const v = Math.min(1, hist[(m.historyAt + i) % n] / 2); const x = i / (n - 1) * w, y = h - 2 - v * (h - 4); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
    // 频谱折线（亮线，低频在左）
    // v0.2.3：单条频谱折线（低频在左），逐帧缓动，平滑因子 4 同参考壁纸默认思路
    const sp = m.spectrum, k = sp.length;
    if (!shown || shown.length !== k) shown = new Float32Array(k);
    for (let i = 0; i < k; i++) shown[i] += (sp[i] - shown[i]) / 4;
    ctx.beginPath(); ctx.strokeStyle = signalAccent; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
    for (let i = 0; i < k; i++) { const x = i / (k - 1) * w, y = h - 2 - Math.min(1.2, shown[i]) / 1.2 * (h - 4); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  }

  // ---- Bloom / CA：SVG 滤镜作用于 #space ----
  let filterReady = false;
  function ensureFilters() {
    if (filterReady) return; filterReady = true;
    const svg = doc.createElementNS(SVGNS, 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
    svg.id = 'earthPostFilters'; svg.setAttribute('aria-hidden', 'true'); svg.style.pointerEvents = 'none';
    svg.innerHTML = '<filter id="earthBloom" color-interpolation-filters="sRGB"><feGaussianBlur id="earthBloomBlur" in="SourceGraphic" stdDeviation="12" result="b"/><feComposite id="earthBloomMix" in="SourceGraphic" in2="b" operator="arithmetic" k1="0" k2="1" k3="0.6" k4="0"/></filter>';
    // v0.2.2：UI 专用 Bloom / CA（与地球后期独立）
    svg.innerHTML += '<filter id="uiBloom" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 .3 .59 .11 0 0" result="lum"/><feGaussianBlur id="uiBloomBlur" in="lum" stdDeviation="4" result="b"/><feComponentTransfer in="b" result="bs"><feFuncR id="uiBloomR" type="linear" slope="0.8"/><feFuncG id="uiBloomG" type="linear" slope="0.8"/><feFuncB id="uiBloomB" type="linear" slope="0.8"/><feFuncA id="uiBloomA" type="linear" slope="0.8"/></feComponentTransfer><feBlend in="SourceGraphic" in2="bs" mode="screen"/></filter>';
    doc.body.appendChild(svg);
  }

  const caEntries = new Map();
  let viewportMap = '', mapWidth = 0, mapHeight = 0, postResizeObserver;
  const commonBloomIds = ['tourHud', 'poiCanvas', 'signalCapture', 'eventFeed', 'hudBottomLeft', 'mediaStatus'];
  const uiIds = [...commonBloomIds, 'webcamCaption', 'webcamCard', 'poiList', 'poiLegend', 'header', 'footer', 'panel', 'restore'];
  const postDiagnostics = { radialCenter: 'viewport', additiveSupported: !!root.CSS?.supports?.('mix-blend-mode', 'plus-lighter'), additiveRequested: false, additiveMode: 'normal', warnings: [] };
  function uiTargets(webcamTarget) {
    const nodes = [...new Set(uiIds.filter(id => id !== 'webcamCard' && id !== 'webcamCaption' || id === webcamTarget).map(id => id === 'header' || id === 'footer' ? doc.querySelector(id) : doc.getElementById(id)).filter(Boolean))];
    // A parent is filtered/blended once; children inherit the already-composited result.
    return nodes.filter(el => !nodes.some(parent => parent !== el && parent.contains(el)));
  }
  function createCA(key, el, strength, blurred) {
    let entry = caEntries.get(key);
    if (!entry) {
      ensureFilters();
      const filter = doc.createElementNS(SVGNS, 'filter'), id = key === 'space' ? 'earthCA' : 'uiCA-' + key;
      filter.id = id; filter.setAttribute('filterUnits', 'userSpaceOnUse'); filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      // Both channels sample one viewport-centered vector field. Alpha remains transparent outside source coverage.
      filter.innerHTML = '<feImage preserveAspectRatio="none" result="viewport"/>'
        + '<feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="r"/>'
        + '<feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="g"/>'
        + '<feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="b"/>'
        + '<feDisplacementMap in="r" in2="viewport" xChannelSelector="R" yChannelSelector="G" result="rd"/>'
        + '<feDisplacementMap in="b" in2="viewport" xChannelSelector="R" yChannelSelector="G" result="bd"/>'
        + (blurred ? '<feGaussianBlur in="rd" stdDeviation=".35" result="rs"/><feGaussianBlur in="bd" stdDeviation=".35" result="bs"/>' : '')
        + `<feComposite in="${blurred ? 'rs' : 'rd'}" in2="g" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="rg"/>`
        + `<feComposite in="rg" in2="${blurred ? 'bs' : 'bd'}" operator="arithmetic" k1="0" k2="1" k3="1" k4="0"/>`;
      doc.getElementById('earthPostFilters').appendChild(filter);
      entry = { key, el, filter, id, image: filter.querySelector('feImage'), displacement: [...filter.querySelectorAll('feDisplacementMap')], blur: [...filter.querySelectorAll('feGaussianBlur')], strength: 0 };
      caEntries.set(key, entry);
      if (root.ResizeObserver) { postResizeObserver ||= new root.ResizeObserver(() => { postDirty = true; }); postResizeObserver.observe(el); }
    }
    entry.strength = strength;
    entry.displacement[0].setAttribute('scale', String(-2 * strength)); entry.displacement[1].setAttribute('scale', String(2 * strength));
    for (const node of entry.blur) node.setAttribute('stdDeviation', String(.25 + strength * .12));
    return entry;
  }
  function updateViewportMap() {
    const w = root.innerWidth, h = root.innerHeight;
    if (mapWidth === w && mapHeight === h) return;
    mapWidth = w; mapHeight = h;
    const c = doc.createElement('canvas'); c.width = 256; c.height = 256;
    const context = c.getContext('2d'), pixels = context.createImageData(256, 256), longest = Math.max(w, h);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const at = (y * 256 + x) * 4;
      pixels.data[at] = Math.round(255 * (.5 + (x / 255 - .5) * w / longest));
      pixels.data[at + 1] = Math.round(255 * (.5 + (y / 255 - .5) * h / longest));
      pixels.data[at + 2] = 128; pixels.data[at + 3] = 255;
    }
    context.putImageData(pixels, 0, 0); viewportMap = c.toDataURL('image/png');
  }
  function setMapOrigin(entry, x, y) {
    entry.image.setAttribute('x', String(-x)); entry.image.setAttribute('y', String(-y));
  }
  function refreshPostGeometry() {
    postDirty = false;
    if (!caEntries.size) return;
    const geometry = [...caEntries.values()].filter(entry => entry.strength && !entry.el.hidden).map(entry => ({ entry, r: entry.el.getBoundingClientRect() }));
    updateViewportMap();
    for (const { entry, r } of geometry) {
      const pad = Math.ceil(entry.strength * 3 + 5);
      entry.filter.setAttribute('x', String(-pad)); entry.filter.setAttribute('y', String(-pad));
      entry.filter.setAttribute('width', String(r.width + 2 * pad)); entry.filter.setAttribute('height', String(r.height + 2 * pad));
      entry.image.setAttribute('href', viewportMap); entry.image.setAttribute('width', String(mapWidth)); entry.image.setAttribute('height', String(mapHeight));
      setMapOrigin(entry, r.left, r.top);
    }
  }
  function applyPost(s) {
    const space = doc.getElementById('space'); if (!space) return;
    const list = [], uiBloom = !!s.uiBloomEnabled && s.uiBloomStrength > 0;
    const strength = Math.max(0, Number(s.caStrength) || 0), uiStrength = Math.max(0, Number(s.uiCaStrength) || 0);
    if (s.caEnabled && strength > 0) list.push(`url(#${createCA('space', space, strength, false).id})`);
    else if (caEntries.has('space')) caEntries.get('space').strength = 0;
    if (s.bloomEnabled && s.bloomStrength > 0) { ensureFilters(); doc.getElementById('earthBloomBlur').setAttribute('stdDeviation', String(s.bloomRadius)); doc.getElementById('earthBloomMix').setAttribute('k3', String(s.bloomStrength)); list.push('url(#earthBloom)'); }
    const value = list.join(' '); if (space.style.filter !== value) space.style.filter = value;
    if (uiBloom) { ensureFilters(); doc.getElementById('uiBloomBlur').setAttribute('stdDeviation', String(s.uiBloomRadius)); for (const c of 'RGBA') doc.getElementById('uiBloom' + c).setAttribute('slope', String(s.uiBloomStrength)); }
    postDiagnostics.uiCaRequested = s.uiCaEnabled === true;
    postDiagnostics.uiCaEffective = s.uiAdditive === true && s.uiCaEnabled === true && uiStrength > 0;
    postDiagnostics.additiveRequested = s.uiAdditive === true;
    postDiagnostics.additiveMode = s.uiAdditive === true && postDiagnostics.additiveSupported ? 'plus-lighter' : 'normal';
    postDiagnostics.warnings = s.uiAdditive === true && !postDiagnostics.additiveSupported ? ['plus-lighter unsupported: UI uses normal source-over; no screen substitution.'] : [];
    // Isolate the whole scene, never an individual UI branch: the canvas must remain its backdrop.
    doc.body.classList.toggle('ui-additive', postDiagnostics.additiveMode === 'plus-lighter');
    // Only one level owns the filter: caption by default, entire frame on request.
    const webcamTarget = s.webcamPost ? 'webcamCard' : 'webcamCaption';
    const bloomIds = [...commonBloomIds, webcamTarget];
    const targets = uiTargets(webcamTarget), active = new Set(targets);
    for (const el of uiIds.map(id => doc.getElementById(id)).filter(Boolean)) {
      if (!active.has(el) && el.dataset.earthPost === '1') { el.style.filter = ''; el.style.mixBlendMode = ''; delete el.dataset.earthPost; if (caEntries.has(el.id)) caEntries.get(el.id).strength = 0; }
    }
    for (const el of targets) {
      const ui = [], key = el.id || el.tagName.toLowerCase();
      if (s.uiAdditive === true && s.uiCaEnabled && uiStrength > 0) ui.push(`url(#${createCA(key, el, uiStrength, true).id})`);
      else if (caEntries.has(key)) caEntries.get(key).strength = 0;
      if (uiBloom && bloomIds.includes(el.id)) ui.push('url(#uiBloom)');
      const filter = ui.join(' '); if (el.style.filter !== filter) el.style.filter = filter;
      el.style.mixBlendMode = postDiagnostics.additiveMode; el.dataset.earthPost = '1';
    }
    // Preserve the existing Bloom scope even when a header ancestor owns CA/ADD.
    for (const id of bloomIds) {
      const el = doc.getElementById(id);
      if (el && !active.has(el)) { el.style.filter = uiBloom ? 'url(#uiBloom)' : ''; el.dataset.earthPost = '1'; }
    }
    postDirty = true;
  }

  function start() { build(); observeGeometry(); if (!raf) raf = root.requestAnimationFrame(frame); }
  root.EarthSignal = Object.freeze({ setVisible(v) { visible = !!v; } });
  root.EarthPost = Object.freeze({ apply: applyPost, invalidateGeometry(){postDirty=true;}, diagnostics() { return { ...postDiagnostics, warnings: [...postDiagnostics.warnings], center: [root.innerWidth / 2, root.innerHeight / 2], geometryReads: placement.reads, placement: { x: placement.x, y: placement.y, targetX: placement.targetX, targetY: placement.targetY }, filters: [...caEntries.values()].map(e => ({ key: e.key, id: e.id, strength: e.strength, mapX: Number(e.image.getAttribute('x')), mapY: Number(e.image.getAttribute('y')) })) }; } });
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})(window);
