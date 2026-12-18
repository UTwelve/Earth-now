# Earth Now · 地球遥测

[Open the globe / 打开三维地球](https://utwelve.github.io/earth-now/)

An interactive WebGL 2 globe by UTwelve. Drag to rotate, scroll to zoom and double-click to focus. Open Settings for seasonal maps, forecast clouds, wind, lighting, time, aurora, satellites and observation layers. Language and preferences are stored in this browser.

拖动旋转，滚轮缩放，双击地表聚焦，再次双击返回。点击设置，调整预报云、风场、时间、季节、光照和兴趣点。设置保存在当前浏览器中。需要支持 WebGL 2 和硬件加速。首次载入会下载数十 MB 的纹理及预报样本，并在本机编译着色器。若设备较慢，请在通用设置里选择 2K 纹理和较低体积分辨率。

## Settings · 设置

Open **Settings** in the top-right (bottom-right on phones). The web edition groups settings into 17 sections. Use the location icon to request browser geolocation (HTTPS or localhost). The view can start at your device location if permission is already granted. Coordinates are used for the camera, not saved in preferences. The clock follows your device unless a display time zone is set. Under Points & tours → City weather, enable cities and use + / − to edit up to 32 entries. Only the selected satellite shows an orbit. Station tracks have a separate switch. Search by English/Chinese label or key. Search also shows prerequisite switches for unavailable controls. Edit a slider numerically, use ↺ to revert a single value or select **Changed** to review your edits. Values stay in the browser for this site. In Advanced rendering, zero sample steps follow the selected quality preset.

点击右上角「设置」（窄屏在右下角），可搜索中文、英文或参数键。搜索禁用项时会同时列出上级开关。滑杆支持直接输入数值，↺ 只重置该项，「已修改」筛选非默认参数。高级渲染的采样步数设为 0 时跟随画质。模拟时间使用 UTC，留空恢复当前时间。

点击定位图标可请求浏览器授权，已获授权时可自动定位。定位坐标只用于镜头，不写入偏好设置。默认使用设备当前时间和时区。打开兴趣点和城市天气后，用 ＋ / − 增删城市，最多 32 个。普通卫星仅显示当前选中对象的轨道，空间站轨迹单独控制。

## Hosting

Static site, no build step. Serve this directory via HTTPS or localhost, not `file://`. For example, use `python -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000/. GitHub Pages uses the root of the `main` branch.

## Limits

- The web edition uses 2K–8K base maps instead of the desktop tile archives. Desktop audio, the private sky panorama, third-party webcam feeds, aircraft tracking and lightning are not shipped as active web features.
- Weather and orbital layers may use bundled, dated samples when a provider is unavailable or a browser blocks cross-origin access. Wind displacement is illustrative, not a forecast of cloud evolution. Do not use for navigation or safety decisions.
- External data requests go directly to providers. No account or API key is required by this site. Do not enter secrets or private addresses in the city fields.
- Public, non-commercial visualization. [Data sources and licences](CREDITS.md). Third-party content retains its own terms.
