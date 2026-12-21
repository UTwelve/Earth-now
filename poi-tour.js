'use strict';
// POI 巡航与双击飞行。
// 相机由 earthLab.state 的 yaw/pitch（目标点居中）、zoom（camFocus=1 时为 1+到目标点距离）、
// cameraFovDeg、camTilt（相对目标天顶倾角）、camHeading（绕目标法线环绕）共同决定。
// 所有量用临界阻尼平滑追踪目标值：起步柔和、减速为长尾，没有「快→慢」的急停。
(function (root) {
  const rad = Math.PI / 180, R = 6371;
  const toVec = (lon, lat) => [Math.cos(lat*rad)*Math.cos(lon*rad), Math.cos(lat*rad)*Math.sin(lon*rad), Math.sin(lat*rad)];
  const toLL = v => ({lon: Math.atan2(v[1], v[0]) / rad, lat: Math.asin(Math.max(-1, Math.min(1, v[2]))) / rad});
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  // 与 app.js 的 matrix() 一致（v0.0.46 宿主实测：广州上空 yaw 0.4065、pitch −0.4039）。
  const viewOf = (lon, lat) => ({yaw: (lon - 90) * rad, pitch: -lat * rad});
  const centerOf = st => ({lon: st.yaw / rad + 90, lat: -st.pitch / rad});

  // 临界阻尼平滑（SmoothDamp）。
  function damp(cur, goal, vel, smooth, dt) {
    const w = 2 / Math.max(1e-3, smooth), x = w * dt, e = 1 / (1 + x + .48*x*x + .235*x*x*x);
    const change = cur - goal, temp = (vel + w * change) * dt;
    return [goal + (change + temp) * e, (vel - w * temp) * e];
  }
  // 沿大圆把 p 推向 q。
  function dampSphere(p, q, vel, smooth, dt) {
    const d = angle(p, q);
    if (d < 1e-7) return [q.slice(), 0];
    const [nd, nv] = damp(d, 0, vel, smooth, dt);
    const t = Math.max(0, Math.min(1, 1 - nd / d)), s = Math.sin(d);
    const k0 = Math.sin((1 - t) * d) / s, k1 = Math.sin(t * d) / s;
    const v = p.map((x, i) => k0 * x + k1 * q[i]), n = Math.hypot(...v);
    return [v.map(x => x / n), nv];
  }

  function createRig(start, options = {}) {
    const rig = {
      p: toVec(start.lon, start.lat), pv: 0,
      dist: start.distKm, dv: 0, fov: start.fov, fv: 0, tilt: start.tilt || 0, tv: 0,
      focus: start.focus ?? 0, cv: 0, heading: (start.tilt || 0) > .02 ? start.heading : BASE_HEADING, hv: 0,
      stationWindowBlend: start.stationWindowBlend || 0, wv: 0,
      speed: options.speed || 1,
    };
    rig.step = (goal, dt) => {
      const k = 1 / rig.speed, windowTransition = rig.stationWindowBlend > 0 || goal.stationWindowBlend > 0;
      const q = toVec(goal.lon, goal.lat), separation = angle(rig.p, q);
      if (windowTransition && separation > Math.PI - 1e-4) {
        // Antipodal slerp has sin(pi)=0. Pick a stable great-circle tangent only for the new preset.
        const [nd, nv] = damp(separation, 0, rig.pv, goal.posSmooth*k, dt), turn = Math.max(0, separation-nd);
        let tangent = q.map((x, i) => x-dot(rig.p,q)*rig.p[i]), n = Math.hypot(...tangent);
        if (n < 1e-8) { const axis = Math.abs(rig.p[2]) < .9 ? [0,0,1] : [1,0,0]; tangent = axis.map((x,i)=>x-dot(axis,rig.p)*rig.p[i]); n = Math.hypot(...tangent); }
        rig.p = rig.p.map((x,i)=>x*Math.cos(turn)+tangent[i]/n*Math.sin(turn)); rig.pv = nv;
      } else [rig.p, rig.pv] = dampSphere(rig.p, q, rig.pv, goal.posSmooth * k, dt);
      [rig.dist, rig.dv] = damp(rig.dist, goal.distKm, rig.dv, goal.distSmooth * k, dt);
      [rig.fov, rig.fv] = damp(rig.fov, goal.fov, rig.fv, 2.4 * k, dt);
      [rig.tilt, rig.tv] = damp(rig.tilt, goal.tilt, rig.tv, goal.tiltSmooth * k, dt);
      [rig.focus, rig.cv] = damp(rig.focus, goal.focus, rig.cv, 1.6 * k, dt);
      if (windowTransition) rig.windowHeading = true;
      const nextHeading = rig.windowHeading ? goal.heading + 2*Math.PI*Math.round((rig.heading-goal.heading)/(2*Math.PI)) : goal.heading;
      [rig.heading, rig.hv] = damp(rig.heading, nextHeading, rig.hv, 3 * k, dt);
      const blendGoal = goal.stationWindowBlend || 0;
      [rig.stationWindowBlend, rig.wv] = damp(rig.stationWindowBlend, blendGoal, rig.wv, 1.6 * k, dt);
      rig.stationWindowBlend = Math.max(0, Math.min(1, rig.stationWindowBlend));
      if (Math.abs(rig.stationWindowBlend-blendGoal) < 1e-6 && Math.abs(rig.wv) < 1e-5) { rig.stationWindowBlend = blendGoal; rig.wv = 0; }
      // The cameraFor eye radius is sqrt(f²+2fd cos(t)+d²). Guard only this optional transition.
      // Solving radius>=1 for d prevents independently damped focus/distance from crossing the surface.
      if (windowTransition) rig.keepAboveSurface();
      return rig;
    };
    rig.keepAboveSurface = (radius = 1.000001) => {
      const f = Math.max(0, Math.min(1, rig.focus)), t = Math.max(0, Math.min(1.35, rig.tilt));
      const minD = -f*Math.cos(t) + Math.sqrt(Math.max(0, radius*radius-f*f*Math.sin(t)**2));
      if (rig.dist/R < minD) { rig.dist = minD*R; rig.dv = Math.max(0, rig.dv); }
    };
    rig.state = () => {
      const ll = toLL(rig.p), v = viewOf(ll.lon, ll.lat);
      return {yaw: v.yaw, pitch: Math.max(-1.3, Math.min(1.3, v.pitch)), zoom: rig.focus + rig.dist / R,
        cameraFovDeg: rig.fov, camTilt: rig.tilt, camFocus: rig.focus, camHeading: rig.heading,
        stationWindowBlend: rig.stationWindowBlend, rotate: false};
    };
    rig.distanceTo = target => angle(rig.p, toVec(target.lon, target.lat)) / rad;
    return rig;
  }

  // heading=π：相机位于目标南侧向北看，地面始终在画面下方、地平线在上方。
  const BASE_HEADING = Math.PI, SWING = .32;
  const CLOSE = {distKm: 3600, nearKm: 2700, fov: 30, tilt: .78};
  function travelGoal(target, arcDeg, fov = CLOSE.fov) {
    const far = R * (.9 + Math.min(180, arcDeg) / 90 * 2.4);
    return {lon: target.lon, lat: target.lat, posSmooth: 1.5 + arcDeg / 120, distKm: far, distSmooth: 2.2,
      fov, tilt: 0, tiltSmooth: 1.8, focus: 1, heading: BASE_HEADING};
  }
  function dwellGoal(target, progress, heading, fov = CLOSE.fov) {
    const framingScale = Math.tan(CLOSE.fov * rad / 2) / Math.tan(Math.max(5, Math.min(120, fov)) * rad / 2);
    return {lon: target.lon, lat: target.lat, posSmooth: 1.2,
      distKm: (CLOSE.distKm + (CLOSE.nearKm - CLOSE.distKm) * Math.min(1, progress)) * framingScale, distSmooth: 3.5,
      fov, tilt: CLOSE.tilt, tiltSmooth: 3.2, focus: 1, heading};
  }
  // 剩余角距从 handoff° 降到 0 时，目标值由远景平滑过渡到近景。
  function blendGoal(target, remainDeg, arcDeg, baseFov, heading, handoff = 25) {
    const a = travelGoal(target, Math.max(remainDeg, 0), baseFov), b = dwellGoal(target, 0, heading, baseFov);
    const u = Math.max(0, Math.min(1, 1 - remainDeg / Math.max(handoff, 1e-6)));
    const s = u * u * (3 - 2 * u), mix = (x, y) => x + (y - x) * s;
    const out = {lon: target.lon, lat: target.lat, posSmooth: a.posSmooth, focus: 1, heading: mix(BASE_HEADING, heading)};
    for (const key of ['distKm', 'distSmooth', 'fov', 'tilt', 'tiltSmooth']) out[key] = mix(a[key], b[key]);
    return out;
  }

  const api = {BASE_HEADING, SWING, CLOSE, damp, dampSphere, createRig, travelGoal, dwellGoal, blendGoal, viewOf, centerOf, toVec, toLL};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (!root.document) return;

  let enabled = false, wantTour = false, running = false, mode = 'idle', speed = 1, dwellScale = 1, tourFov = CLOSE.fov;
  let ret = null, raf = 0, last = 0, rig = null, target = null, arc = 0, dwellT = 0, index = 0, saved = null, heading = 0, pinned = false;
  let stationWindowView = false, windowDirection = null, lastWindowGoal = null, windowReason = 'option-off';
  // v1.5.0: drag-to-look while focused. yaw is free; pitch is down-only (0..LOOK_DOWN) in the window view.
  const LOOK_DOWN = 1.05, LOOK_UP_FOCUS = .45;
  const look = {yaw: 0, pitch: 0, goalYaw: 0, goalPitch: 0, vy: 0, vp: 0};
  function resetLook() { look.yaw = look.pitch = look.goalYaw = look.goalPitch = look.vy = look.vp = 0; }
  function stepLook(dt,windowView=false) {
    if(windowView){const k=-Math.expm1(-dt/.045);look.yaw+=(look.goalYaw-look.yaw)*k;look.pitch+=(look.goalPitch-look.pitch)*k;look.vy=look.vp=0;return;}
    [look.yaw,look.vy]=damp(look.yaw,look.goalYaw,look.vy,.35,dt);[look.pitch,look.vp]=damp(look.pitch,look.goalPitch,look.vp,.35,dt);
  }
  const lab = () => root.earthLab, poi = () => root.EarthPoi;
  const button = () => document.getElementById('poiTourToggle');
  const tr = (zh, en) => root.earthI18n?.t(zh, en) ?? zh;
  const targets = () => { try { return poi()?.tourTargets?.() || []; } catch { return []; } };

  function beginRig() {
    const st = lab().state, c = centerOf(st);
    rig = createRig({lon: c.lon, lat: c.lat, distKm: (st.zoom - (st.camFocus || 0)) * R, fov: st.cameraFovDeg,
      tilt: st.camTilt || 0, focus: st.camFocus || 0, heading: st.camHeading || 0, stationWindowBlend: st.stationWindowBlend || 0}, {speed});
  }
  function aim(next) {
    target = next; arc = rig.distanceTo(next); dwellT = 0; pinned = false;
    heading = BASE_HEADING + (index % 2 ? -SWING : SWING) * .5;
    poi()?.setTourTarget?.(null);
    hudText();
  }
  function nextTarget() { const list = targets(); return list.length ? list[index++ % list.length] : null; }
  function isStation(point) { return point?.id?.startsWith('stations:'); }
  function refreshTarget(windowObserver = false) {
    if (!target || target.pick) return target;
    // A removed/disabled feed member may remain as a fading glyph, never as a flight target.
    const p = poi();
    if (p?.detailsFor) {
      const current = p.detailsFor(target.id);
      if (!current) return null;
      target = {...target,lon:current.lon,lat:current.lat,altitudeKm:current.altitudeKm};
    }
    if (isStation(target) && p?.tourTargetPosition) {
      const current = poi().tourTargetPosition(target.id);
      if (!current) return null;
      target = {...target, lon: current.lon, lat: current.lat, altitudeKm: current.altitudeKm};
      if (windowObserver) return target; // A future sample establishes tangent only, never advances the observer.
      const remainingDegrees = rig.distanceTo(target);
      const leadSeconds = Math.min(12, (dwellT > 0 ? 1.2 : 1.5 + remainingDegrees / 120) / speed);
      return poi().tourTargetPosition(target.id, leadSeconds) || target;
    }
    return target;
  }

  function frame(now) {
    if (mode === 'idle') return;
    raf = requestAnimationFrame(frame);
    const realDt=Math.max(0,(now-(last||now))/1000),dt=Math.min(.05,realDt);last=now;
    const l = lab(); if (!l || document.hidden || l.state.viewMode !== 'earth') return;
    if (!rig) beginRig();
    rig.speed = speed;
    if (mode === 'return') {
      { const host = root.earthHostCamera; if (saved && host) { if (Number.isFinite(host.altitudeKm)) saved.distKm = host.altitudeKm; if (Number.isFinite(host.fov)) saved.fov = host.fov; } }
      // v0.1.0：定时缓动回到 WE 设定高度/FOV，终点精确到达，不再阻尼长尾停滞后瞬移。
      if (!ret) ret = {t: 0, p: rig.p.slice(), dist: rig.dist, fov: rig.fov, tilt: rig.tilt, focus: rig.focus, heading: rig.heading, stationWindowBlend: rig.stationWindowBlend};
      ret.t += dt;
      const dur = 2.4 / Math.max(.25, speed), u = Math.min(1, ret.t / dur), e = u < .5 ? 4*u*u*u : 1 - Math.pow(-2*u + 2, 3) / 2;
      const c = toLL(ret.p);
      const q = toVec(c.lon,c.lat), ang = angle(ret.p,q);
      if (ang > 1e-7) { const sn = Math.sin(ang), k0 = Math.sin((1-e)*ang)/sn, k1 = Math.sin(e*ang)/sn; rig.p = ret.p.map((x, i) => k0*x + k1*q[i]); }
      const mix = (x, y) => x + (y - x) * e;
      // Zero focus aims at Earth's centre, so the rig's distance includes one Earth radius.
      rig.dist = mix(ret.dist, saved.distKm + R); rig.fov = mix(ret.fov, saved.fov); rig.tilt = mix(ret.tilt, 0); rig.focus = mix(ret.focus, 0); rig.heading = ret.heading;
      rig.stationWindowBlend = mix(ret.stationWindowBlend, 0);
      if (ret.stationWindowBlend > 0) rig.keepAboveSurface(1 + 1e-6*(1-e));
      rig.pv = rig.dv = rig.fv = rig.tv = rig.cv = rig.hv = rig.wv = 0;
      const finalState = rig.state();
      if (u >= 1) {
        mode = 'idle'; rig = null; ret = null; sync();
      }
      // The main thread synchronizes camera buttons inside set(); publish idle first.
      l.set(finalState);
      return;
    }
    if (mode === 'fly') {
      // 双击聚焦：与巡航相同的远景→斜视近景过渡与南侧摆动，停在目标上直到再次双击。
      const wantWindow = stationWindowView && isStation(target);
      let aimPoint = refreshTarget(wantWindow);
      if (!aimPoint) { windowReason = 'target-unavailable'; stop(); return; }
      lastWindowGoal = null;
      windowReason = !stationWindowView ? 'option-off' : !isStation(target) ? 'not-manual-station' : 'helper-unavailable';
      if (wantWindow && root.EarthStationCamera?.windowGoal) {
        const future = poi()?.tourTargetPosition?.(target.id, 4);
        stepLook(Math.min(.12,realDt),true);
        // Keep orbit/approach tracking in the base rig; manual look is applied once
        // to the final eye basis, not damped a second time through rig motion.
        const goal = root.EarthStationCamera.windowGoal(target,future,{previousDirection:windowDirection,previousHeading:rig.heading});
        if (goal) {
          lastWindowGoal=root.EarthStationCamera.windowGoal(target,future,{previousDirection:windowDirection,previousHeading:rig.heading,lookYaw:look.yaw,lookDown:look.pitch})||goal;windowDirection=goal.direction;windowReason='window';
          if (!pinned) { pinned = true; poi()?.setTourTarget?.(target.id); }
          dwellT += dt;
          // Q lies ahead of S: angular distance to S never reaches the legacy .35-degree handoff.
          rig.step(goal, dt); l.set(rig.state()); return;
        }
        windowReason = 'invalid-altitude-or-host-limits';
        aimPoint = refreshTarget(); // Invalid physical geometry resumes the exact legacy lead path.
        if (!aimPoint) { stop(); return; }
      } else if (wantWindow) {
        aimPoint = refreshTarget();
        if (!aimPoint) { stop(); return; }
      }
      const remain = rig.distanceTo(target);
      if (!pinned && remain < 40) { pinned = true; poi()?.setTourTarget?.(target.id); }
      if (dwellT === 0 && remain > .35) rig.step(blendGoal(aimPoint, remain, arc, saved.fov, heading), dt);
      else {
        dwellT += dt;
        heading = BASE_HEADING + SWING * Math.sin(dwellT * .09 * speed + .5);
        stepLook(dt);
        const lookGoal = dwellGoal(aimPoint, Math.min(1, dwellT / 10), heading + look.yaw, saved.fov);
        lookGoal.tilt = Math.max(0, Math.min(1.3, lookGoal.tilt - look.pitch));
        rig.step(lookGoal, dt);
      }
      l.set(rig.state());
      return;
    }
    if (!target) { const n = nextTarget(); if (!n) return; aim(n); }
    const aimPoint = refreshTarget();
    if (!aimPoint) {
      const next = nextTarget();
      if (next && next.id !== target.id) aim(next);
      else stop();
      return;
    }
    const remain = rig.distanceTo(target);
    if (!pinned && remain < 40) { pinned = true; poi()?.setTourTarget?.(target.id); }
    if (dwellT === 0 && remain > .35) {
      rig.step(blendGoal(aimPoint, remain, arc, tourFov, heading), dt);
    } else {
      dwellT += dt;
      // 停留：在南侧 ±SWING 内缓慢摆动环绕，不绕到北侧（避免颠倒感）。
      heading = BASE_HEADING + SWING * Math.sin(dwellT * .09 * speed + (index % 2 ? Math.PI : 0) + .5);
      if (!pinned && dwellT > .4) { pinned = true; poi()?.setTourTarget?.(target.id); }
      rig.step(dwellGoal(aimPoint, dwellT / (10 * dwellScale), heading, tourFov), dt);
      if (dwellT >= 10 * dwellScale) { const n = nextTarget(); if (n) aim(n); }
    }
    l.set(rig.state());
  }
  function startLoop() { last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
  function remember() {
    const st = lab().state;
    // distKm：正视时相机到地表的距离（zoom-1，单位 km）
    if (mode === 'idle') { saved = {distKm: (st.zoom - 1) * R, fov: st.cameraFovDeg}; }
    // v0.0.53：优先回到 WE 设置里的相机高度与视场角（自转或误差不会累积）。
    const host = root.earthHostCamera;
    if (saved && host) { if (Number.isFinite(host.altitudeKm)) saved.distKm = host.altitudeKm; if (Number.isFinite(host.fov)) saved.fov = host.fov; }
  }
  function start() {
    const l = lab(); if (!l || !enabled || mode === 'tour') return;
    remember(); if (!rig) beginRig();
    mode = 'tour'; running = true; target = null;
    // Pause actual rotation before the first tour frame so camera buttons see the truth.
    l.set({rotate:false}); startLoop(); sync();
    root.EarthEventFeed?.push('巡航已启动','Tour started');
  }
  function stop(force = false) {
    if (mode === 'return' && force) { startLoop(); return; }
    if (mode !== 'tour' && mode !== 'fly') return;
    { const host = root.earthHostCamera; if (saved && host) { if (Number.isFinite(host.altitudeKm)) saved.distKm = host.altitudeKm; if (Number.isFinite(host.fov)) saved.fov = host.fov; } }
    if (running) root.EarthEventFeed?.push('巡航已停止','Tour stopped');
    else if (mode === 'fly') root.EarthEventFeed?.push('退出目标聚焦','Target focus released');
    running = false; poi()?.setTourTarget?.(null);
    target = null; ret = null; mode = 'return'; resetLook();
    lab()?.set({rotate:false}); startLoop(); sync();
  }
  function cancel() {
    clearInterval(autoTimer);
    if (mode === 'idle') return;
    // A window eye and its temporary geometry must leave together; keep the existing loop alive to fade.
    if (rig?.stationWindowBlend > 0 || mode === 'fly' && lastWindowGoal) { stop(true); return; }
    if (running) root.EarthEventFeed?.push('巡航已中止','Tour cancelled');
    running = false; mode = 'idle'; rig = null; cancelAnimationFrame(raf); poi()?.setTourTarget?.(null);
    const l = lab(), host = root.earthHostCamera;
    if (l) l.set({rotate:false, stationWindowBlend: 0, camTilt: 0, camFocus: 0, ...(Number.isFinite(host?.altitudeKm) ? {zoom: 1 + host.altitudeKm / R} : {}), ...(Number.isFinite(host?.fov) ? {cameraFovDeg: host.fov} : {})});
    sync();
  }
  function flyTo(point) {
    const l = lab(); if (!l || !point || !Number.isFinite(point.lon) || Math.abs(point.lon)>180 || !Number.isFinite(point.lat) || Math.abs(point.lat)>90 || l.state.viewMode !== 'earth') return false;
    if (mode === 'tour') return false;
    remember(); if (!rig) beginRig();
    running = false; mode = 'fly'; target = {id: point.id, lon: point.lon, lat: point.lat, altitudeKm: point.altitudeKm, pick: !!point.pick};
    windowDirection = null; lastWindowGoal = null; ret = null; resetLook();
    l.set({rotate:false});
    arc = rig.distanceTo(target); pinned = false; dwellT = 0; heading = BASE_HEADING; poi()?.setTourTarget?.(null); startLoop(); sync();
    root.EarthEventFeed?.push('开始目标聚焦','Target focus engaged');
    return true;
  }
  function sync() {
    const b = button(); if (!b) return;
    b.hidden = !enabled; b.textContent = running ? tr('停止巡航', 'Stop tour') : tr('开始巡航', 'Start tour'); b.setAttribute('aria-pressed', String(running));
  }
  let autoTimer = 0;
  function autoStart() {
    clearInterval(autoTimer);
    autoTimer = setInterval(() => {
      if (!enabled || !wantTour || mode === 'tour') { clearInterval(autoTimer); return; }
      if (mode!=='idle'){clearInterval(autoTimer);return;}
      if (root.earthDiagnostics?.ready && lab()?.state && targets().length) { clearInterval(autoTimer); start(); }
    }, 1000);
  }
  function apply(p) {
    if (typeof p.stationWindowView?.value === 'boolean') stationWindowView = p.stationWindowView.value;
    if (typeof p.poiTourSpeed?.value === 'number') speed = Math.max(.1, Math.min(5, p.poiTourSpeed.value));
    // Apply one HUD state before rendering: saved presets (including off) cannot override custom XY.
    root.EarthTourHud?.applySettings(p);
    const rawFov = p.tourFovDeg?.value;
    const degrees = typeof rawFov === 'number' || typeof rawFov === 'string' && rawFov.trim() ? Number(rawFov) : NaN;
    if (Number.isFinite(degrees)) tourFov = Math.max(1, Math.min(150, degrees));
    if (typeof p.poiTourDwell?.value === 'number') dwellScale = Math.max(.2, Math.min(5, p.poiTourDwell.value));
    if (typeof p.poiEnabled?.value === 'boolean') enabled = p.poiEnabled.value;
    if (typeof p.poiTour?.value === 'boolean') wantTour = p.poiTour.value;
    if(!wantTour)clearInterval(autoTimer);
    if (!enabled) cancel();
    else if (wantTour && ('poiTour' in p || 'poiEnabled' in p)) autoStart();
    sync();
  }
  // v0.0.49 巡航遥测：固定位宽；POI 更换时逐字解码动画。
  const pad = (v, w, d) => Math.abs(v).toFixed(d).padStart(w, '0');
  const GLYPHS = '0123456789ABCDEF#%/<>=+*';
  let hudIdleTitle = '', hudZone = '', hudScale = 1, hudPos = 'topleft', hudKey = '', scramble = null, hudBuilt = false;
  let hudShowClock = true, hudCustomPosition = false, hudX = 0, hudY = 0;
  const hudGeometry = {dirty: true, raf: 0, reads: 0, x: 0, y: 0, width: 0, height: 0};
  const two = n => String(n).padStart(2, '0');
  const hudPercent = value => Math.max(0, Math.min(100, value));
  function invalidateHudGeometry() {
    hudGeometry.dirty = true;
    if (!hudCustomPosition || hudGeometry.raf) return;
    hudGeometry.raf = requestAnimationFrame(placeHud);
  }
  function placeHud() {
    hudGeometry.raf = 0;
    const el = document.getElementById('tourHud');
    if (!hudGeometry.dirty || !hudCustomPosition || !el || el.hidden) return;
    hudGeometry.dirty = false; hudGeometry.reads++;
    const box = el.getBoundingClientRect(), css = root.getComputedStyle(document.documentElement);
    const safe = side => Math.max(0, parseFloat(css.getPropertyValue('--safe-' + side)) || 0);
    const mobile = root.innerWidth <= 760, edgeX = mobile ? 14 : 32, edgeY = mobile ? 14 : 24;
    const left = safe('l') + edgeX, top = safe('t') + edgeY;
    // Font-based hudScale is already included in this box. Oversize panels anchor at the start edge.
    const x = left + Math.max(0, root.innerWidth - safe('r') - edgeX - left - box.width) * hudX / 100;
    const y = top + Math.max(0, root.innerHeight - safe('b') - edgeY - top - box.height) * hudY / 100;
    for (const [key, value] of [['--hud-custom-x', x], ['--hud-custom-y', y]]) {
      const text = value.toFixed(3) + 'px';
      if (el.style.getPropertyValue(key) !== text) el.style.setProperty(key, text);
    }
    Object.assign(hudGeometry, {x, y, width: box.width, height: box.height});
  }
  function observeHudGeometry(el) {
    // Observe size only: writing custom left/top cannot invalidate our own observer.
    if (root.ResizeObserver) new root.ResizeObserver(invalidateHudGeometry).observe(el);
    const observer = new root.MutationObserver(records => {
      if (records.some(r => r.target.getAttribute(r.attributeName) !== r.oldValue)) invalidateHudGeometry();
    });
    for (const node of [document.documentElement, document.body]) {
      observer.observe(node, {attributes: true, attributeOldValue: true, attributeFilter: ['style', 'class']});
    }
    root.addEventListener('resize', invalidateHudGeometry);
    root.visualViewport?.addEventListener('resize', invalidateHudGeometry);
    document.fonts?.ready.then(invalidateHudGeometry);
    document.fonts?.addEventListener?.('loadingdone', invalidateHudGeometry);
  }
  function buildHud(el) {
    el.innerHTML = '<span class="hud-clock"><span class="hud-time"></span><span class="hud-date"></span></span><span class="hud-tag"></span><span class="hud-name"></span><span class="hud-sub"></span><span class="hud-rule"></span><span class="hud-rows"></span>';
    el.insertAdjacentHTML('beforeend', '<button type="button" class="hud-clear" hidden>×</button>');
    el.querySelector('.hud-clear').onclick = () => { poi()?.clearSelection?.(); hudText(); };
    hudBuilt = true;
    observeHudGeometry(el);
  }
  function scrambled(text, t) {
    // t: 0→1，左侧字符逐个锁定，未锁定位置用随机字形占位。
    const lock = Math.floor(text.length * t);
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      out += i < lock || ch === ' ' || ch === '·' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    return out;
  }
  function zoneLabelOf() { return hudZoneName || hudZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'LOCAL'; }
  let hudZoneName = '';
  function hudText() {
    const l = lab(), el = document.getElementById('tourHud');
    if (!el) return;
    // v0.0.56：非巡航也显示（待机），时间始终可见；巡航与聚焦时显示目标信息。
    const idle = !(enabled && mode !== 'idle');
    const on = (hudCustomPosition || hudPos !== 'off') && l?.state?.viewMode === 'earth' && !!l?.state;
    const manual = mode === 'idle' ? poi()?.selectedDetails?.() : null;
    const details = (mode === 'tour' || mode === 'fly') && target && !target.pick
      ? poi()?.detailsFor?.(target.id) ?? target : manual;
    document.body.classList.toggle('touring', on && (enabled && mode !== 'idle' || !!manual));
    if (!on) { el.hidden = true; hudKey = ''; scramble = null; return; }
    if (!hudBuilt) buildHud(el);
    const pos = hudCustomPosition ? 'custom' : hudPos, clock = String(hudShowClock);
    if (el.dataset.pos !== pos) { el.dataset.pos = pos; invalidateHudGeometry(); }
    if (el.dataset.style !== 'clock') el.dataset.style = 'clock';
    if (el.dataset.clock !== clock) { el.dataset.clock = clock; invalidateHudGeometry(); }
    if (el.style.getPropertyValue('--hud-scale') !== String(hudScale)) {
      el.style.setProperty('--hud-scale', hudScale); invalidateHudGeometry();
    }
    const st = l.state, c = centerOf(st), lon = ((c.lon + 540) % 360) - 180;
    const windowHud = (st.stationWindowBlend || 0) > 0;
    const alt = windowHud && root.EarthStationCamera ? Math.max(0, root.EarthStationCamera.eyeAltitudeKm(st)) : Math.max(0, (st.zoom - (st.camFocus || 0)) * R);
    const hdg = (((st.camHeading || 0) / rad) % 360 + 360) % 360;
    const idleName = hudIdleTitle || tr('地球遥测', 'Earth Now');
    const surfaceTarget = mode === 'fly' && target?.pick;
    const name = details?.title || (surfaceTarget ? tr('地表目标', 'SURFACE TARGET') : idleName);
    const sub = details?.subtitle || (surfaceTarget ? tr('再次双击返回', 'DOUBLE-CLICK TO RETURN') : idle ? tr('待机', 'STANDBY') + ' · ' + zoneLabelOf() : '');
    let tag = tr('轨道视角 · 待机', 'ORBITAL VIEW · STANDBY');
    if (manual) tag = tr('兴趣点 · 已选中', 'POI · SELECTED');
    else if (mode === 'tour') tag = tr('轨道巡航 · 跟踪', 'ORBITAL TOUR · TRACKING');
    else if (mode === 'fly') tag = windowHud ? tr('空间站 · 舷窗', 'STATION · WINDOW') : tr('镜头 · 接近', 'TRANSIT · APPROACH');
    else if (mode === 'return') tag = tr('镜头 · 返回', 'TRANSIT · RETURN');
    const clear = el.querySelector('.hud-clear');
    clear.hidden = !manual;
    clear.setAttribute('aria-label', tr('清除兴趣点选择', 'Clear POI selection'));
    const now = new Date();
    // v0.0.52：遥测时间按设置的时区显示，留空用系统时区。
    const zp = (() => { try { const f = new Intl.DateTimeFormat(root.earthI18n?.isZh() ? 'zh-CN' : 'en-CA', {timeZone: hudZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hourCycle: 'h23'}); return Object.fromEntries(f.formatToParts(now).map(p => [p.type, p.value])); } catch { return null; } })();
    const zoneLabel = zoneLabelOf();
    const sys = zp ? `${zp.year}-${zp.month}-${zp.day} ${zp.hour}:${zp.minute}:${zp.second}` : `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
    const rows = [['LAT', pad(c.lat, 7, 4) + '° ' + (c.lat < 0 ? 'S' : 'N')], ['LON', pad(lon, 8, 4) + '° ' + (lon < 0 ? 'W' : 'E')],
      ['ALT', pad(alt, 7, 1) + ' KM'], ['HDG', pad(hdg, 5, 1) + '°'], ['TILT', pad((st.camTilt || 0) / rad, 4, 1) + '°'], ['FOV', pad(st.cameraFovDeg || 0, 4, 1) + '°'],
      ['UTC', now.toISOString().slice(11, 19)], ['SYS', sys]];
    const subject = details ?? ((mode === 'tour' || mode === 'fly') ? target : null);
    if (Number.isFinite(subject?.lat) && Number.isFinite(subject?.lon)) {
      const lng = ((subject.lon + 540) % 360) - 180;
      rows.splice(2, 0, ['T LAT', pad(subject.lat, 7, 4) + '° ' + (subject.lat < 0 ? 'S' : 'N')],
        ['T LON', pad(lng, 8, 4) + '° ' + (lng < 0 ? 'W' : 'E')]);
      if (subject.id?.startsWith('stations:') && Number.isFinite(subject.altitudeKm)) rows.splice(4, 0, ['T ALT', pad(subject.altitudeKm, 7, 1) + ' KM']);
    }
    const photo = root.earthDiagnostics?.photometry;
    if (st.physicalLighting && photo?.enabled && Number.isFinite(photo.exposure)) {
      const metered = root.earthDiagnostics?.physicalCamera;
      const expText = metered?.exposureStatus === 'manual-hemisphere-ev' ? `EV ${metered.exposureEV.toFixed(1)} / ${metered.nightExposureEV.toFixed(1)}` : metered?.measurementValid ? `${metered.exposureGain.toPrecision(3)}× · AUTO` : 'AUTO · —';
      rows.splice(rows.length-2, 0, ['EXP', expText]);
    }
    const key = `${root.earthI18n?.locale()}|${mode}|${details?.id ?? target?.id ?? name}`;
    if (key !== hudKey) {
      hudKey = key;
      scramble = root.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? null : {start: performance.now()};
      if (scramble) { el.classList.remove('hud-swap'); void el.offsetWidth; el.classList.add('hud-swap'); }
    }
    let shownName = name, shownSub = sub;
    if (scramble) {
      const t = Math.min(1, (performance.now() - scramble.start) / 1400);
      shownName = scrambled(name, t); shownSub = scrambled(sub, Math.min(1, t * 1.25));
      if (t >= 1) scramble = null;
    }
    const WEEK = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
    if (zp) { el.querySelector('.hud-time').textContent = `${zp.hour}:${zp.minute}:${zp.second}`; el.querySelector('.hud-date').textContent = `${zp.year}.${zp.month}.${zp.day} · ${String(zp.weekday).toUpperCase()} · ${zoneLabel}`; } else {
    el.querySelector('.hud-time').textContent = `${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
    el.querySelector('.hud-date').textContent = `${now.getFullYear()}.${two(now.getMonth() + 1)}.${two(now.getDate())} · ${WEEK[now.getDay()]}`; }
    // v1.4.0 clock visibility does not switch telemetry layouts or restore the legacy SYS row.
    const shownRows = rows.filter(r => r[0] !== 'SYS');
    el.querySelector('.hud-tag').textContent = '▌' + tag;
    const title = el.querySelector('.hud-name');
    title.textContent = shownName;
    title.title = name;
    el.querySelector('.hud-sub').textContent = shownSub;
    el.querySelector('.hud-rows').innerHTML = shownRows.map(([k, v]) => `<span class="hud-row"><b>${k}</b>${v}</span>`).join('\n');
    if (el.hidden) { el.hidden = false; invalidateHudGeometry(); }
    if (hudGeometry.dirty && hudCustomPosition && !hudGeometry.raf) invalidateHudGeometry();
  }
  setInterval(() => { if (!scramble) hudText(); }, 100);
  (function scrambleLoop() { if (scramble) hudText(); requestAnimationFrame(scrambleLoop); })();
  root.EarthTourHud = {
    applySettings(p) {
      const before = `${hudPos}|${hudScale}|${hudCustomPosition}|${hudShowClock}|${hudX}|${hudY}`;
      const position = (p.tourHudPosition || p.hudPosition)?.value;
      const scale = Number((p.tourHudScale || p.hudScale)?.value);
      // Read native names unchanged. Hidden legacy hudStyle must not disable the new default clock.
      if (['topleft', 'left', 'off'].includes(position)) hudPos = position;
      if (Number.isFinite(scale)) hudScale = Math.max(.2, Math.min(10, scale));
      if (typeof p.hudCustomPosition?.value === 'boolean') hudCustomPosition = p.hudCustomPosition.value;
      if (typeof p.hudShowClock?.value === 'boolean') hudShowClock = p.hudShowClock.value;
      for (const key of ['hudX', 'hudY']) {
        const value = p[key]?.value;
        if (value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value))) {
          if (key === 'hudX') hudX = hudPercent(Number(value)); else hudY = hudPercent(Number(value));
        }
      }
      const state = `${hudPos}|${hudScale}|${hudCustomPosition}|${hudShowClock}|${hudX}|${hudY}`;
      if (state !== before) { invalidateHudGeometry(); hudText(); }
      for (const [key, setter] of [['tourHudIdleTitle', 'setIdleTitle'], ['tourHudZoneName', 'setZoneName'], ['tourHudTimeZone', 'setZone']]) {
        if (typeof p[key]?.value === 'string') this[setter](p[key].value);
      }
    },
    setPosition(value) { if (['topleft', 'left', 'off'].includes(value) && hudPos !== value) { hudPos = value; invalidateHudGeometry(); hudText(); } },
    setCustomPosition(value, x = hudX, y = hudY) {
      if (typeof value !== 'boolean') return;
      hudCustomPosition = value;
      if (Number.isFinite(x)) hudX = hudPercent(x);
      if (Number.isFinite(y)) hudY = hudPercent(y);
      invalidateHudGeometry(); hudText();
    },
    setShowClock(value) { if (typeof value === 'boolean' && hudShowClock !== value) { hudShowClock = value; invalidateHudGeometry(); hudText(); } },
    diagnostics() { return {...hudGeometry, preset: hudPos, custom: hudCustomPosition, percentX: hudX, percentY: hudY, showClock: hudShowClock, scale: hudScale}; },
    setZone(value) { let z = String(value || '').trim(); const off = /^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})$/i.exec(z); if (off) z = `Etc/GMT${off[1] === '+' ? '-' : '+'}${Number(off[2])}`; if (!z) { hudZone = ''; hudText(); return; } try { new Intl.DateTimeFormat('en', {timeZone: z}); hudZone = z; } catch { hudZone = ''; } hudText(); },
    setIdleTitle(value) { hudIdleTitle = String(value || '').trim().slice(0, 60); hudText(); },
    setZoneName(value) { hudZoneName = String(value || '').trim().slice(0, 40); hudText(); },
    // Compatibility for direct callers only; PoiTour.apply intentionally ignores retired style props.
    setStyle(value) { if (['clock', 'telemetry'].includes(value)) this.setShowClock(value === 'clock'); },
    setScale(value) { if (Number.isFinite(value)) { const scale = Math.max(.2, Math.min(10, value)); if (hudScale !== scale) { hudScale = scale; invalidateHudGeometry(); hudText(); } } },
  };
  root.addEventListener?.('earth-language-change', () => { sync(); hudText(); });
  document.addEventListener('DOMContentLoaded', () => {
    button()?.addEventListener('click', () => running ? stop() : start());
    const space = document.getElementById('space');
    // v0.0.53：WE 把每次点击作为独立单击转发，不触发 dblclick，detail 恒为 1；
    // 自行按「两次按下间隔 ≤420 ms 且位移 ≤12 px」判定双击。
    let lastDown = null;
    function doubleTap(x, y) {
      if (mode === 'return') return;
      if (mode === 'fly') { stop(true); return; }
      const p = poi(), hit = p?.hitTest?.(x, y);
      const spot = hit ? null : p?.pickGlobe?.(x, y);
      const goal = hit || (spot && {id: `pick:${spot.lon.toFixed(3)}:${spot.lat.toFixed(3)}`, lon: spot.lon, lat: spot.lat, pick: true});
      if (goal) { if (mode === 'tour') cancel(); flyTo(goal); }
    }
    space?.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      const now = performance.now();
      const isDouble = lastDown && now - lastDown.t <= 420 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) <= 12;
      lastDown = isDouble ? null : {t: now, x: e.clientX, y: e.clientY};
      if (isDouble) { doubleTap(e.clientX, e.clientY); return; }
      if (mode === 'tour') cancel();
    });
    root.EarthPoiTour_debugDoubleTap = doubleTap;
  });
  function lookBy(dx, dy) {
    if (mode !== 'fly' || !Number.isFinite(dx) || !Number.isFinite(dy)) return false;
    const windowView = !!lastWindowGoal;
    look.goalYaw-=dx*(windowView?.005:.004);
    // Window: drag down looks further down (positive pitch), clamped at the horizon so it can never look up.
    look.goalPitch = windowView ? Math.max(0, Math.min(LOOK_DOWN, look.goalPitch + dy * .004)) : Math.max(-LOOK_UP_FOCUS, Math.min(LOOK_UP_FOCUS, look.goalPitch + dy * .003));
    return true;
  }
  root.EarthPoiTour = {start, stop, cancel, flyTo, apply, look: lookBy, get lookState() { return {...look}; }, get running() { return running; }, get mode() { return mode; },
    get windowLook(){const active=stationWindowView&&isStation(target)&&(mode==='fly'||mode==='return');const fade=mode==='return'?Math.max(0,1-(ret?.t||0)/(2.4/Math.max(.25,speed))):1;return {active,yaw:look.yaw*fade,down:look.pitch*fade};},
    get windowDiagnostics() {
      const st = lab()?.state;
      return {mode, target: target ? {...target} : null, requested: stationWindowView,
        active: mode === 'fly' && !!lastWindowGoal, blend: rig?.stationWindowBlend ?? st?.stationWindowBlend ?? 0,
        reason: mode === 'fly' ? windowReason : mode === 'return' ? 'return' : 'not-manual-station',
        targetAltitudeKm: target?.altitudeKm ?? null,
        eyeAltitudeKm: st && root.EarthStationCamera ? root.EarthStationCamera.eyeAltitudeKm(st) : null,
        goal: lastWindowGoal ? JSON.parse(JSON.stringify(lastWindowGoal.diagnostics)) : null};
    }};
})(typeof window === 'object' ? window : globalThis);
