'use strict';
// 启动线框地球：黑底白线经纬网，按真实相机视角缓慢转动，直到完整云与大气管线就绪后淡出。
(function (root) {
  const rad = Math.PI / 180;
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  // 与 app.js matrix() 相同：行向量构成世界←地固旋转。
  function basis(yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return [cy,0,-sy, sy*sp,cp,cy*sp, sy*cp,-sp,cy*cp];
  }
  function projector(view, width, height) {
    const m = basis(view.yaw, view.pitch), d = view.zoom, aspect = width / height;
    const scale = 2 * Math.tan(view.fov * rad / 2) / Math.min(1, aspect);
    const r0 = m.slice(0,3), r1 = m.slice(3,6), r2 = m.slice(6,9);
    const roll = (view.roll || 0) * rad, rc = Math.cos(roll), rs = Math.sin(roll);
    return (lon, lat) => {
      const phi = lat * rad, lambda = lon * rad;
      const a = [-Math.cos(phi)*Math.cos(lambda), Math.sin(phi), Math.cos(phi)*Math.sin(lambda)];
      const p = [dot(a, r0), dot(a, r1), dot(a, r2)];
      const depth = d - p[2];
      // v0.2.0：与 app.js cameraFor() 相同的滚转：right'=r·c+u·s，up'=u·c−r·s。
      const sx = p[0]*rc + p[1]*rs, sy = p[1]*rc - p[0]*rs;
      return {x: .5*width + sx*width/(aspect*scale*depth), y: .5*height - sy*height/(scale*depth), facing: p[2]*d - 1};
    };
  }
  function limbRadius(view, width, height) {
    const aspect = width / height, scale = 2 * Math.tan(view.fov * rad / 2) / Math.min(1, aspect);
    return Math.tan(Math.asin(Math.min(1, 1 / view.zoom))) * height / scale;
  }
  if (typeof module === 'object' && module.exports) module.exports = {projector, limbRadius, basis};
  if (!root.document) return;

  const host = document.getElementById('loading');
  const canvas = document.getElementById('startupGlobe');
  if (!host || !canvas) return;
  const ctx = canvas.getContext('2d');
  const reduced = root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let spin = 0, last = 0, raf = 0, done = false, overlay = false;
  const lines = [];
  for (let lat = -75; lat <= 75; lat += 15) lines.push({major: lat === 0, pts: Array.from({length: 181}, (_, i) => [-180 + i*2, lat])});
  for (let lon = -180; lon < 180; lon += 15) lines.push({major: lon === 0, pts: Array.from({length: 91}, (_, i) => [lon, -90 + i*2])});

  function view() {
    const st = root.earthLab?.state;
    const base = st && st.viewMode === 'earth' ? {yaw: st.yaw, pitch: st.pitch, zoom: st.zoom, fov: st.cameraFovDeg, roll: st.camRoll || 0}
                    : {yaw: 50.7*rad, pitch: 0, zoom: 1 + 45000/6371, fov: 17.61, roll: 0};
    return {...base, yaw: base.yaw + spin};
  }
  function polyline(project, points) {
    let open = false;
    for (const [lon, lat] of points) {
      const p = project(lon, lat);
      if (p.facing <= 0) { open = false; continue; }
      if (open) ctx.lineTo(p.x, p.y); else { ctx.moveTo(p.x, p.y); open = true; }
    }
  }
  function draw(now) {
    if (done) return;
    raf = requestAnimationFrame(draw);
    const dt = Math.min(.1, (now - (last || now)) / 1000); last = now;
    if (!reduced && !overlay) spin += dt * .035;
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.setTransform(1,0,0,1,0,0);
    if (overlay) ctx.clearRect(0, 0, w, h); else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); }
    const v = view(), project = projector(v, w, h), r = limbRadius(v, w, h);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const major of [false, true]) {
      ctx.beginPath();
      for (const line of lines) if (line.major === major) polyline(project, line.pts);
      ctx.strokeStyle = major ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.26)';
      ctx.lineWidth = (major ? 1.2 : .8) * dpr;
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(w/2, h/2, r, 0, 2*Math.PI);
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
    if (overlay) return;
    // 扫描弧与刻度环。
    const t = reduced ? 0 : now / 1000;
    ctx.beginPath(); ctx.arc(w/2, h/2, r * 1.06, -Math.PI/2 + t*.4, -Math.PI/2 + t*.4 + .9);
    ctx.strokeStyle = 'rgba(255,176,0,.8)'; ctx.lineWidth = dpr; ctx.stroke();
    ctx.beginPath();
    for (let k = 0; k < 72; k++) {
      const a = k / 72 * 2 * Math.PI, inner = r * (k % 6 ? 1.035 : 1.02), outer = r * 1.05;
      ctx.moveTo(w/2 + Math.cos(a)*inner, h/2 + Math.sin(a)*inner);
      ctx.lineTo(w/2 + Math.cos(a)*outer, h/2 + Math.sin(a)*outer);
    }
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = .8 * dpr; ctx.stroke();
  }
  function finish() {
    if (done) return;
    // The loading animation must never change the selected or geolocated longitude.
    spin = 0;
    overlay = true; host.classList.add('overlay');
    setTimeout(() => host.classList.add('done'), 500);
    setTimeout(() => { done = true; cancelAnimationFrame(raf); }, 1800);
  }
  raf = requestAnimationFrame(draw);
  const wait = () => root.earthSurfaceReady ? root.earthSurfaceReady.then(finish, () => {}) : setTimeout(wait, 50);
  wait();
  root.EarthStartupGlobe = {get active() { return !done; }, finish};
})(typeof window === 'object' ? window : globalThis);
