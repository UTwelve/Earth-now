# Earth Now · 地球遥测

[Open the globe / 打开三维地球](https://utwelve.github.io/earth-now/)

An interactive WebGL 2 globe by UTwelve. Drag to rotate, scroll to zoom and double-click to focus. Open Settings for seasonal maps, forecast clouds, wind, lighting, time, aurora, satellites and observation layers. Language and preferences are stored in this browser.

拖动旋转，滚轮缩放，双击地表聚焦，再次双击返回。点击设置，调整预报云、风场、时间、季节、光照和兴趣点。设置保存在当前浏览器中。需要支持 WebGL 2 和硬件加速。首次访问默认加载 2K 地表和夜光、0.4° 预报样本，约 5.4 MB（本地冷启动站内静态响应体，不含联网图层）。云图是带日期的样本，不是当前天气。点刷新可下载完整在线预报，也可在「数据更新」开启自动更新。高清备用云图、高清纹理与额外图层按需下载；保留已保存的画质与更新偏好。

Default visits use high rendering quality, 2K maps and a dated 0.4° forecast snapshot. The initial static files are about 5.4 MB in an uncompressed local test; optional resources and online feeds use additional bandwidth. Use Refresh for online forecasts, or enable automatic checks under Data refresh. Higher resolutions and optional layers increase transfer. Saved preferences are respected.

## Settings · 设置

Open **Settings** in the top-right (bottom-right on phones). The web edition groups settings into 17 sections. Use the location icon to request browser geolocation (HTTPS or localhost). The view can start at your device location if permission is already granted. Coordinates are used for the camera, not saved in preferences. With browser permission the clock follows the location via a local time-zone lookup. Otherwise it follows your device. A manual time zone takes priority. Under Points & tours → City weather, enable cities and use + / − to edit up to 32 entries. Only the selected satellite shows an orbit. Station tracks have a separate switch. Search by English/Chinese label or key. Search also shows prerequisite switches for unavailable controls. Edit a slider numerically, use ↺ to revert a single value or select **Changed** to review your edits. Values stay in the browser for this site. In Advanced rendering, zero sample steps follow the selected quality preset.

点击右上角「设置」（窄屏在右下角），可搜索中文、英文或参数键。搜索禁用项时会同时列出上级开关。滑杆支持直接输入数值，↺ 只重置该项，「已修改」筛选非默认参数。高级渲染的采样步数设为 0 时跟随画质。模拟时间使用 UTC，留空恢复当前时间。

点击定位图标可请求浏览器授权，已获授权时可自动定位。定位坐标只用于镜头，不写入偏好设置。时钟使用当前时间，默认优先使用授权定位所在时区，未授权时使用设备时区，手动填写时区可覆盖。打开兴趣点和城市天气后，用 ＋ / − 增删城市，最多 32 个。普通卫星仅显示当前选中对象的轨道，空间站轨迹单独控制。

自动巡航、兴趣点图例、城市天气、地震、风暴、火点、空间站及云流动贴图默认开启。下载提示说明正在获取的资源，数据在后台更新。火点采用压缩的 NASA FIRMS 全球表，在 Worker 中解析。已保存的非默认设置优先。

## Hosting

Static site, no build step. Serve this directory via HTTPS or localhost, not `file://`. For example, use `python -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000/. GitHub Pages uses the root of the `gh-pages` branch.

## Limits

- The web edition uses 2K–8K base maps instead of the desktop tile archives. Desktop audio, the private sky panorama, third-party webcam feeds, aircraft tracking and lightning are not shipped as active web features.
- Weather and orbital layers may use bundled, dated samples when a provider is unavailable or a browser blocks cross-origin access. Wind displacement is illustrative, not a forecast of cloud evolution. Do not use for navigation or safety decisions.
- External data requests go directly to providers. No account or API key is required by this site. Do not enter secrets or private addresses in the city fields.
- Public, non-commercial visualization. [Data sources and licences](CREDITS.md). Third-party content retains its own terms.
