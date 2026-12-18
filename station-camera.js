'use strict';
// Optional station-window preset. All geometry is in Earth radii; never uses POI glyph altitudeScale.
(function (root) {
  const R = 6371, RAD = Math.PI / 180, TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const scale = (a, s) => a.map(x => x * s);
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const vec = v => v && v.length === 3 && Array.from(v).every(Number.isFinite);
  const norm = v => { const n = vec(v) ? Math.hypot(...v) : 0; return n > 1e-12 ? Array.from(v, x => x / n) : null; };
  const validLL = p => Number.isFinite(p?.lon) && Math.abs(p.lon) <= 180 && Number.isFinite(p?.lat) && Math.abs(p.lat) <= 90;
  const toVec = p => { const a = p.lat * RAD, b = p.lon * RAD; return [Math.cos(a)*Math.cos(b), Math.cos(a)*Math.sin(b), Math.sin(a)]; };
  const unwrap = (a, previous) => Number.isFinite(previous) ? a + TAU * Math.round((previous - a) / TAU) : a;
  const tangent = (v, s) => vec(v) ? add(Array.from(v), scale(s, -dot(v, s))) : null;

  // Exact app.js coordinates: geo([X,Y,Z])=[-X,Z,Y], then matrix(viewOf(Q)).
  function worldAt(v, lon, lat) {
    const yaw = (lon - 90) * RAD, pitch = -lat * RAD;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const [x, y, z] = [-v[0], v[2], v[1]];
    return [cy*x-sy*z, sy*sp*x+cp*y+cy*sp*z, sy*cp*x-sp*y+cy*cp*z];
  }

  /**
   * windowGoal(current, future, {previousDirection?, previousHeading?}) -> standard rig goal | null.
   * current={lon,lat,altitudeKm}; future is a direction sample (normally +4s), NEVER observer position.
   * Proof: |S|=|T|=1, S.T=0. O=rS, beta=acos(1/r), F=cos(beta+8deg)T-sin(beta+8deg)S.
   * The tangent ray has depression beta, so F is precisely 8deg below the visible horizon.
   * |O+tF|²=1 => t=-O.F-sqrt((O.F)²-(r²-1)); use the near root, stable rational form below.
   * Q=O+tF is on the unit sphere. In app world Q=[0,0,1]; d=world(O)-Q.
   * d=|d|[sin(tilt)sin(heading),sin(tilt)cos(heading),cos(tilt)] is cameraFor's exact inverse.
   */
  function windowGoal(current, future, options = {}) {
    if (!validLL(current) || !Number.isFinite(current.altitudeKm) || current.altitudeKm <= 0) return null;
    const S = toVec(current), r = 1 + current.altitudeKm / R;
    if (!Number.isFinite(r) || r <= 1) return null;
    let T = null, directionSource = 'future';
    if (validLL(future)) {
      const difference = add(toVec(future), scale(S, -1)), projected = tangent(difference, S);
      // Less than ~6mm of displacement cannot establish an orbital direction reliably.
      if (Math.hypot(...projected) > 1e-9) T = norm(projected);
    }
    if (!T) { T = norm(tangent(options.previousDirection, S)); directionSource = 'previous'; }
    if (!T) { T = [-Math.sin(current.lon * RAD), Math.cos(current.lon * RAD), 0]; directionSource = 'east-fallback'; }
    const lookYaw = Number.isFinite(options.lookYaw) ? options.lookYaw : 0;
    const lookDown = Number.isFinite(options.lookDown) ? Math.max(0, options.lookDown) : 0;
    if (lookYaw) { const B = cross(S, T), c = Math.cos(lookYaw), s = Math.sin(lookYaw); T = norm(add(scale(T, c), scale(B, s))); }
    // Never above the 8-degree baseline: the window look can only rotate sideways or downward.
    const beta = Math.acos(1 / r), depression = Math.min(Math.PI / 2 - 1e-3, beta + 8 * RAD + lookDown);
    if (depression >= Math.PI / 2) return null;
    const O = scale(S, r), F = add(scale(T, Math.cos(depression)), scale(S, -Math.sin(depression)));
    const b = dot(O, F), c = (r - 1) * (r + 1), discriminant = b*b - c;
    if (!(discriminant >= 0)) return null;
    const t = c / (-b + Math.sqrt(discriminant));
    if (!(t > 0) || !Number.isFinite(t)) return null;
    const Q = add(O, scale(F, t));
    const lon = Math.atan2(Q[1], Q[0]) / RAD, lat = Math.asin(clamp(Q[2], -1, 1)) / RAD;
    // createRig.state retains the legacy +/-1.3-radian pitch clamp. Do not claim an exact eye beyond it.
    if (Math.abs(lat * RAD) > 1.3) return null;
    const worldO = worldAt(O, lon, lat), d = add(worldO, [0, 0, -1]), distance = Math.hypot(...d);
    const tilt = Math.acos(clamp(d[2] / distance, -1, 1));
    // A low/invalid orbit that cannot be expressed by the host's 1.35-radian cap falls back to legacy.
    if (!Number.isFinite(tilt) || tilt > 1.35 || distance < .002) return null;
    const heading = unwrap(Math.atan2(d[0], d[1]), options.previousHeading);
    return {lon, lat, distKm: distance * R, fov: 65, focus: 1, tilt, heading,
      posSmooth: 1.2, distSmooth: 2.2, tiltSmooth: 2.2, stationWindowBlend: 1, direction: T,
      diagnostics: {observer: O, surface: Q, forward: F, normal: S, direction: T, directionSource,
        altitudeKm: current.altitudeKm, eyeAltitudeKm: (Math.hypot(...O) - 1) * R,
        horizonDepressionDeg: beta / RAD, belowHorizonDeg: 8 + lookDown / RAD, lookYawDeg: lookYaw / RAD, distanceKm: distance * R}};
  }

  // ALT for the ACTUAL rig eye, including an in-progress focus/tilt transition.
  function eyeAltitudeKm(state) {
    const f = clamp(state.camFocus || 0, 0, 1), d = Math.max(.002, state.zoom - f);
    const t = clamp(state.camTilt || 0, 0, 1.35);
    return (Math.sqrt(f*f + 2*f*d*Math.cos(t) + d*d) - 1) * R;
  }

  /**
   * orient({origin,forward,right,up}, blend, previousAngle?) -> {right,up,rollAngle,correctionWeight}.
   * Pass the unmodified camera basis each frame; save rollAngle, NOT a previously corrected basis.
   * rollAngle is the full unwrapped correction. blend=0 returns the original basis exactly.
   * radial projection defines screen up: projected(radial).up>0 => Earth centre is below the optical axis.
   * Projection smoothly disables correction near nadir/zenith, where a horizon direction is undefined.
   */
  function orient(camera, blend, previousAngle) {
    const b = Number.isFinite(blend) ? clamp(blend, 0, 1) : 0;
    const result = {right: Array.from(camera.right), up: Array.from(camera.up),
      rollAngle: Number.isFinite(previousAngle) ? previousAngle : 0, correctionWeight: 0};
    if (!b) return result;
    const f = norm(camera.forward), radial = norm(camera.origin);
    if (!f || !radial) return result;
    const p = tangent(radial, f), n = Math.hypot(...p), desired = norm(p);
    if (!desired) return result;
    const baseUp = norm(tangent(camera.up, f));
    if (!baseUp) return result;
    const angle = unwrap(Math.atan2(dot(f, cross(baseUp, desired)), clamp(dot(baseUp, desired), -1, 1)), previousAngle);
    const u = clamp(n / .08, 0, 1), weight = u*u*(3-2*u), applied = angle * b * weight;
    const rotate = v => add(add(scale(v, Math.cos(applied)), scale(cross(f, v), Math.sin(applied))), scale(f, dot(f, v)*(1-Math.cos(applied))));
    return {right: rotate(camera.right), up: rotate(camera.up), rollAngle: angle, correctionWeight: weight};
  }
  // Apply manual view rotation around the actual observer. Eye and orbit remain unchanged.
  function applyLook(camera,yaw=0,down=0,blend=1){
    const radial=norm(camera.origin),f=norm(camera.forward);if(!radial||!f||(!yaw&&!down))return {...camera,lookApplied:false};
    const w=clamp(blend,0,1),t=norm(tangent(f,radial));if(!t)return {...camera,lookApplied:false};
    const a=yaw*w,h=norm(add(scale(t,Math.cos(a)),scale(cross(radial,t),Math.sin(a))));
    const radius=Math.hypot(...camera.origin),base=Math.asin(clamp(-dot(f,radial),-1,1));
    const horizon=Math.acos(clamp(1/radius,0,1))+8*RAD;
    const depression=clamp(Math.max(base,horizon)+Math.max(0,down)*w,horizon,Math.PI/2-1e-3);
    const forward=norm(add(scale(h,Math.cos(depression)),scale(radial,-Math.sin(depression))));
    const right=norm(cross(forward,radial)),up=norm(cross(right,forward));
    return {...camera,forward,right,up,lookApplied:true,belowHorizonDeg:(depression-Math.acos(clamp(1/radius,0,1)))/RAD};
  }
  const api = {R, windowGoal, orient, eyeAltitudeKm, unwrap,applyLook};
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.EarthStationCamera = api;
})(typeof window === 'object' ? window : globalThis);
