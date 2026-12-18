/* Earth Now v1.0.0 — live camera controls beside the POI legend. */
(function (root) {
  'use strict';
  const doc = root.document;
  const group = doc.createElement('div');
  group.id = 'earthCameraControls';
  group.setAttribute('role', 'group');
  group.innerHTML = '<button id="earthRotateToggle" type="button" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 5c-4 3-4 11 0 14M12 5c4 3 4 11 0 14M5 12h14M3 6l3 1-1-3M3 6c1.8-2.8 5.1-4.3 8.4-4"/></svg><span></span></button><button id="earthHome" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1 8M4 4v6h6"/><path d="M12 8v4l3 2"/></svg><span></span></button>';
  const parent = doc.getElementById('hudBottomLeft');
  if (!parent) return;
  parent.prepend(group);
  const rotate = doc.getElementById('earthRotateToggle');
  const home = doc.getElementById('earthHome');
  function render() {
    const api = root.EarthCameraControls, s = api?.status?.();
    const en = root.earthI18n?.locale?.() === 'en';
    group.setAttribute('aria-label', en ? 'Camera controls' : '镜头快捷控制');
    group.hidden = !s || doc.body.classList.contains('clean');
    if (!s) return;
    rotate.disabled = !s.canRotate;
    rotate.setAttribute('aria-pressed', String(s.rotating));
    rotate.classList.toggle('active', s.rotating);
    const rotateText = en ? (s.rotating ? 'Rotation on' : 'Rotation off') : (s.rotating ? '自转中' : '自转已停');
    rotate.querySelector('span').textContent = rotateText;
    rotate.title = en ? (s.canRotate ? 'Toggle Earth rotation' : 'Rotation unavailable during camera movement') : (s.canRotate ? '切换地球自转' : '镜头操作期间不可切换自转');
    rotate.setAttribute('aria-label', rotate.title);
    home.disabled = !s.canHome;
    home.querySelector('span').textContent = en ? 'Initial view' : '初始位置';
    home.title = en ? (s.canHome ? 'Return to initial longitude and latitude' : 'Stop rotation and finish camera movement to return') : (s.canHome ? '返回初始经纬度' : '停止自转并结束镜头操作后可返回');
    home.setAttribute('aria-label', home.title);
  }
  rotate.addEventListener('click', () => { root.EarthCameraControls?.toggleRotation(); render(); });
  home.addEventListener('click', () => { root.EarthCameraControls?.home(); render(); });
  root.addEventListener('earth-language-change', render);
  root.addEventListener('visibilitychange', render);
  // Read primitives only; no layout measurement and no additional scene render loop.
  root.setInterval(render, 100);
  render();
})(window);
