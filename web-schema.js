window.webSchema=[
 {
  "label": [
   "常用",
   "Essentials"
  ],
  "items": [
   {
    "key": "earthRotate",
    "type": "bool",
    "label": [
     "地球自转",
     "Rotate globe"
    ],
    "value": true
   },
   {
    "key": "rotationSpeed",
    "type": "slider",
    "label": [
     "自转速度倍率",
     "Rotation speed multiplier"
    ],
    "value": 1,
    "min": 0.05,
    "max": 10,
    "step": 0.05,
    "condition": "earthRotate.value == true"
   },
   {
    "key": "renderQuality",
    "type": "combo",
    "label": [
     "整体渲染质量",
     "Overall rendering quality"
    ],
    "value": "high",
    "options": [
     {
      "label": [
       "低",
       "Low"
      ],
      "value": "low"
     },
     {
      "label": [
       "中",
       "Medium"
      ],
      "value": "medium"
     },
     {
      "label": [
       "高",
       "High"
      ],
      "value": "high"
     }
    ],
    "previousDefault": "low"
   },
   {
    "key": "fpsLimit",
    "type": "slider",
    "label": [
     "帧率上限（FPS）",
     "Frame limit (FPS)"
    ],
    "value": 30,
    "min": 10,
    "max": 60,
    "step": 1
   },
   {
    "key": "perfDisplay",
    "type": "combo",
    "label": [
     "性能读数",
     "Performance meter"
    ],
    "value": "off",
    "options": [
     {
      "label": [
       "关闭",
       "Off"
      ],
      "value": "off"
     },
     {
      "label": [
       "帧率 FPS",
       "FPS"
      ],
      "value": "fps"
     },
     {
      "label": [
       "绘制间隔 ms",
       "Frame interval · ms"
      ],
      "value": "ms"
     }
    ]
   },
   {
    "key": "volumeResolution",
    "type": "combo",
    "label": [
     "体积效果分辨率",
     "Volumetric effects resolution"
    ],
    "value": "1",
    "options": [
     {
      "label": [
       "全分辨率",
       "Full resolution"
      ],
      "value": "1"
     },
     {
      "label": [
       "每边 1/2（像素数为 1/4）",
       "Half per axis (1/4 of pixels)"
      ],
      "value": "0.5"
     },
     {
      "label": [
       "每边 1/4（像素数为 1/16）",
       "Quarter per axis (1/16 of pixels)"
      ],
      "value": "0.25"
     }
    ]
   },
   {
    "key": "textureQualitySeason",
    "type": "combo",
    "label": [
     "四季地表底图分辨率",
     "Seasonal surface base resolution"
    ],
    "value": "2048",
    "options": [
     {
      "label": [
       "2K",
       "2K"
      ],
      "value": "2048"
     },
     {
      "label": [
       "4K",
       "4K"
      ],
      "value": "4096"
     },
     {
      "label": [
       "8K",
       "8K"
      ],
      "value": "8192"
     }
    ],
    "hint": [
     "默认 2K 节省流量。地形细节在下次加载时跟随该档位。",
     "2K saves data. Terrain detail follows this setting on reload."
    ],
    "previousDefault": "4096"
   },
   {
    "key": "textureQualityNight",
    "type": "combo",
    "label": [
     "全球夜光底图分辨率",
     "Global night-light base resolution"
    ],
    "value": "2048",
    "options": [
     {
      "label": [
       "2K",
       "2K"
      ],
      "value": "2048"
     },
     {
      "label": [
       "4K",
       "4K"
      ],
      "value": "4096"
     },
     {
      "label": [
       "8K",
       "8K"
      ],
      "value": "8192"
     }
    ],
    "hint": [
     "4K 和 8K 会额外下载夜光扩散纹理。",
     "4K and 8K download additional night scattering textures."
    ],
    "previousDefault": "4096"
   },
   {
    "key": "themeColor",
    "type": "color",
    "label": [
     "界面主题色",
     "UI accent colour"
    ],
    "value": "1.00000000 0.69019608 0.00000000"
   },
   {
    "key": "eventFeed",
    "type": "bool",
    "label": [
     "显示事件提示",
     "Show event feed"
    ],
    "value": true
   }
  ]
 },
 {
  "label": [
   "云层",
   "Clouds"
  ],
  "items": [
   {
    "key": "cloudSource",
    "type": "combo",
    "label": [
     "ECMWF 云源",
     "ECMWF cloud source"
    ],
    "value": "layers",
    "options": [
     {
      "label": [
       "三层云量（LCC／MCC／HCC）",
       "Three-layer cloud cover (LCC/MCC/HCC)"
      ],
      "value": "layers"
     },
     {
      "label": [
       "云液态水（TCLW）",
       "Cloud liquid water (TCLW)"
      ],
      "value": "tclw"
     },
     {
      "label": [
       "云冰（TCIW）",
       "Cloud ice (TCIW)"
      ],
      "value": "tciw"
     }
    ]
   },
   {
    "type": "bool",
    "key": "fullCloudSample",
    "label": [
     "高清备用云图 · 0.1°",
     "HD fallback clouds · 0.1°"
    ],
    "value": false,
    "hint": [
     "按需下载约 27 MB，非实时。在线预报优先。",
     "Optional ~27 MB snapshot. Live forecasts take priority."
    ]
   },
   {
    "key": "cloudLayer",
    "type": "combo",
    "label": [
     "显示云层",
     "Visible cloud layers"
    ],
    "value": "all",
    "options": [
     {
      "label": [
       "全部",
       "All layers"
      ],
      "value": "all"
     },
     {
      "label": [
       "仅低云",
       "Low only"
      ],
      "value": "low"
     },
     {
      "label": [
       "仅中云",
       "Middle only"
      ],
      "value": "mid"
     },
     {
      "label": [
       "仅高云",
       "High only"
      ],
      "value": "high"
     }
    ],
    "condition": "cloudSource.value == 'layers'"
   },
   {
    "key": "cloudDensity",
    "type": "slider",
    "label": [
     "三层云量 · 光学厚度倍率",
     "Three-layer cloud cover · optical-depth multiplier"
    ],
    "value": 0.08,
    "min": 0,
    "max": 4,
    "step": 0.001,
    "condition": "cloudSource.value == 'layers'"
   },
   {
    "key": "cloudDensityLiquid",
    "type": "slider",
    "label": [
     "云液态水 · 光学厚度倍率",
     "Cloud liquid water · optical-depth multiplier"
    ],
    "value": 0.08,
    "min": 0,
    "max": 4,
    "step": 0.001,
    "condition": "cloudSource.value == 'tclw'"
   },
   {
    "key": "cloudDensityIce",
    "type": "slider",
    "label": [
     "云冰 · 光学厚度倍率",
     "Cloud ice · optical-depth multiplier"
    ],
    "value": 0.08,
    "min": 0,
    "max": 4,
    "step": 0.001,
    "condition": "cloudSource.value == 'tciw'"
   },
   {
    "key": "cloudBase",
    "type": "slider",
    "label": [
     "云底高度（km）",
     "Cloud base (km)"
    ],
    "value": 20,
    "min": 0.05,
    "max": 480,
    "step": 0.05,
    "condition": "realScale.value == true",
    "previousDefault": 1.2
   },
   {
    "key": "cloudThickness",
    "type": "slider",
    "label": [
     "云层厚度倍率",
     "Cloud thickness ×"
    ],
    "value": 20,
    "min": 0.25,
    "max": 40,
    "step": 0.05,
    "condition": "realScale.value == true",
    "previousDefault": 12
   },
   {
    "key": "cloudTotalMin",
    "type": "slider",
    "label": [
     "整体云层校正 · 下限",
     "Overall cloud correction · minimum"
    ],
    "value": 0,
    "min": 0,
    "max": 1,
    "step": 0.005
   },
   {
    "key": "cloudTotalMax",
    "type": "slider",
    "label": [
     "整体云层校正 · 上限",
     "Overall cloud correction · maximum"
    ],
    "value": 1,
    "min": 0,
    "max": 1,
    "step": 0.005
   },
   {
    "key": "cloudLowMin",
    "type": "slider",
    "label": [
     "低云 · 下限",
     "Low · min"
    ],
    "value": 0,
    "min": 0,
    "max": 1,
    "step": 0.005,
    "condition": "cloudSource.value == \"layers\""
   },
   {
    "key": "cloudLowMax",
    "type": "slider",
    "label": [
     "低云 · 上限",
     "Low · max"
    ],
    "value": 1,
    "min": 0,
    "max": 1,
    "step": 0.005,
    "condition": "cloudSource.value == \"layers\""
   },
   {
    "key": "cloudMidMin",
    "type": "slider",
    "label": [
     "中云 · 下限",
     "Mid · min"
    ],
    "value": 0,
    "min": 0,
    "max": 1,
    "step": 0.005,
    "condition": "cloudSource.value == \"layers\""
   },
   {
    "key": "cloudMidMax",
    "type": "slider",
    "label": [
     "中云 · 上限",
     "Mid · max"
    ],
    "value": 1,
    "min": 0,
    "max": 1,
    "step": 0.005,
    "condition": "cloudSource.value == \"layers\""
   },
   {
    "key": "cloudHighMin",
    "type": "slider",
    "label": [
     "高云 · 下限",
     "High · min"
    ],
    "value": 0,
    "min": 0,
    "max": 1,
    "step": 0.005,
    "condition": "cloudSource.value == \"layers\""
   },
   {
    "key": "cloudHighMax",
    "type": "slider",
    "label": [
     "高云 · 上限",
     "High · max"
    ],
    "value": 1,
    "min": 0,
    "max": 1,
    "step": 0.005,
    "condition": "cloudSource.value == \"layers\""
   },
   {
    "key": "cloudShadowAtmos",
    "type": "bool",
    "label": [
     "云影影响大气散射",
     "Cloud shadows affect atmospheric scattering"
    ],
    "value": true,
    "condition": "realScale.value == true"
   }
  ]
 },
 {
  "label": [
   "风场与粒子",
   "Wind & particles"
  ],
  "items": [
   {
    "key": "windMode",
    "type": "combo",
    "label": [
     "全球风场 · 10 米风",
     "Global wind · 10 m"
    ],
    "value": "flow",
    "options": [
     {
      "label": [
       "关闭",
       "Off"
      ],
      "value": "off"
     },
     {
      "label": [
       "风场粒子",
       "Particles"
      ],
      "value": "particles"
     },
     {
      "label": [
       "云层流动贴图",
       "Cloud flow map"
      ],
      "value": "flow"
     },
     {
      "label": [
       "粒子与云层流动",
       "Particles and cloud flow"
      ],
      "value": "both"
     }
    ],
    "hint": [
     "近地风驱动粒子或云纹，不代表实测高空云速。",
     "Surface wind animates particles or clouds, not measured cloud motion."
    ],
    "previousDefault": "off"
   },
   {
    "key": "cloudFlowSpeed",
    "type": "slider",
    "label": [
     "云流速度倍率",
     "Cloud flow speed multiplier"
    ],
    "value": 1,
    "min": 0,
    "max": 4,
    "step": 0.05,
    "condition": "(windMode.value == 'flow' || windMode.value == 'both')"
   },
   {
    "key": "cloudFlowAmplitude",
    "type": "slider",
    "label": [
     "云流位移幅度倍率",
     "Cloud displacement multiplier"
    ],
    "value": 1,
    "min": 0,
    "max": 2.5,
    "step": 0.05,
    "condition": "(windMode.value == 'flow' || windMode.value == 'both')"
   },
   {
    "key": "windParticleSpeed",
    "type": "slider",
    "label": [
     "风场粒子速度倍率",
     "Wind particle speed multiplier"
    ],
    "value": 1,
    "min": 0.1,
    "max": 4,
    "step": 0.05,
    "condition": "(windMode.value == 'particles' || windMode.value == 'both')"
   },
   {
    "key": "windParticleLength",
    "type": "slider",
    "label": [
     "风场最大拖尾长度（px）",
     "Maximum wind trail length (px)"
    ],
    "value": 20,
    "min": 4,
    "max": 64,
    "step": 1,
    "condition": "(windMode.value == 'particles' || windMode.value == 'both')"
   },
   {
    "key": "windParticleWidth",
    "type": "slider",
    "label": [
     "风场线宽（px）",
     "Wind trail width (px)"
    ],
    "value": 1.4,
    "min": 0.5,
    "max": 4,
    "step": 0.1,
    "condition": "(windMode.value == 'particles' || windMode.value == 'both')"
   },
   {
    "key": "windParticleOpacity",
    "type": "slider",
    "label": [
     "风场粒子头部不透明度",
     "Wind particle head opacity"
    ],
    "value": 0.95,
    "min": 0,
    "max": 1,
    "step": 0.05,
    "condition": "(windMode.value == 'particles' || windMode.value == 'both')"
   },
   {
    "key": "windParticleDensity",
    "type": "slider",
    "label": [
     "风场粒子数量倍率",
     "Wind particle count multiplier"
    ],
    "value": 1,
    "min": 0.25,
    "max": 2,
    "step": 0.05,
    "condition": "(windMode.value == 'particles' || windMode.value == 'both')"
   }
  ]
 },
 {
  "label": [
   "相机",
   "Camera"
  ],
  "items": [
   {
    "key": "useDeviceLocation",
    "type": "bool",
    "label": [
     "用设备位置作为起始视角",
     "Start at my location"
    ],
    "value": true,
    "hint": [
     "授权后按位置设置视角和当地时钟。首次请点定位图标；时区在本机估算。",
     "Use the location icon to grant access. The local time zone is estimated on this device."
    ]
   },
   {
    "key": "cameraLongitude",
    "type": "slider",
    "label": [
     "初始经度（°）",
     "Initial longitude (°)"
    ],
    "value": 140.7,
    "min": -180,
    "max": 180,
    "step": 0.1
   },
   {
    "key": "cameraLatitude",
    "type": "slider",
    "label": [
     "初始纬度（°）",
     "Initial latitude (°)"
    ],
    "value": 0,
    "min": -74,
    "max": 74,
    "step": 0.1
   },
   {
    "key": "cameraFov",
    "type": "slider",
    "label": [
     "普通镜头视场角（°）",
     "Normal camera field of view (°)"
    ],
    "value": 17.61,
    "min": 8,
    "max": 90,
    "step": 0.01
   },
   {
    "key": "tourFovDeg",
    "type": "slider",
    "label": [
     "巡航镜头视场角（°）",
     "Tour camera field of view (°)"
    ],
    "value": 30,
    "min": 8,
    "max": 90,
    "step": 0.01
   },
   {
    "key": "cameraAltitude",
    "type": "slider",
    "label": [
     "镜头离地高度（km）",
     "Camera altitude above Earth (km)"
    ],
    "value": 45000,
    "min": 100,
    "max": 70000,
    "step": 0.001
   },
   {
    "key": "cameraRollDeg",
    "type": "slider",
    "label": [
     "镜头滚转角（°，非巡航）",
     "Camera roll (°, outside tours)"
    ],
    "value": 0,
    "min": -180,
    "max": 180,
    "step": 1
   }
  ]
 },
 {
  "label": [
   "光照与曝光",
   "Lighting & exposure"
  ],
  "items": [
   {
    "key": "realScale",
    "type": "bool",
    "label": [
     "艺术视觉模式",
     "Artistic visuals"
    ],
    "value": true,
    "hint": [
     "关闭后使用参考几何尺度，并可开启现实亮度。",
     "Switch off for reference geometry and realistic brightness controls."
    ]
   },
   {
    "key": "physicalLighting",
    "type": "bool",
    "label": [
     "现实亮度（测试阶段）",
     "Realistic brightness (experimental)"
    ],
    "value": false,
    "condition": "realScale.value == false",
    "hint": [
     "开启后使用分半球 EV 曝光，输出为 SDR。",
     "Uses day and night EV controls with SDR output."
    ]
   },
   {
    "key": "exposureDay",
    "type": "slider",
    "label": [
     "日面显示曝光倍率",
     "Day-side display exposure multiplier"
    ],
    "value": 1.22,
    "min": 0.4,
    "max": 2.5,
    "step": 0.01,
    "condition": "(physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "exposureNight",
    "type": "slider",
    "label": [
     "夜面显示曝光倍率",
     "Night-side display exposure multiplier"
    ],
    "value": 1.22,
    "min": 0.4,
    "max": 2.5,
    "step": 0.01,
    "condition": "(physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "moonlightEnabled",
    "type": "bool",
    "label": [
     "月光照亮地球",
     "Moonlight illuminates Earth"
    ],
    "value": false,
    "condition": "(physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "luxMoon",
    "type": "slider",
    "label": [
     "月光亮度（lux，满月参考）",
     "Moonlight (lux, full-Moon reference)"
    ],
    "value": 0.326,
    "min": 0,
    "max": 2,
    "step": 0.001,
    "condition": "moonlightEnabled.value == true || (physicalLighting.value == true && realScale.value == false)"
   },
   {
    "key": "darkSideFill",
    "type": "slider",
    "label": [
     "夜面补光强度",
     "Night-side fill strength"
    ],
    "value": 0,
    "min": 0,
    "max": 1,
    "step": 0.01,
    "condition": "moonlightEnabled.value == false && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "cityLights",
    "type": "slider",
    "label": [
     "城市夜光强度",
     "City night-light intensity"
    ],
    "value": 40,
    "min": 0,
    "max": 100,
    "step": 0.05,
    "condition": "(physicalLighting.value == false || realScale.value == true)",
    "previousDefault": 1.6
   },
   {
    "key": "cloudUnderlight",
    "type": "slider",
    "label": [
     "云底夜光照明强度",
     "Night-light cloud underlighting strength"
    ],
    "value": 10,
    "min": 0,
    "max": 10,
    "step": 0.05,
    "condition": "(physicalLighting.value == false || realScale.value == true)",
    "previousDefault": 2.6
   },
   {
    "key": "nightScatter",
    "type": "slider",
    "label": [
     "云下夜光扩散范围",
     "Night-light diffusion beneath clouds"
    ],
    "value": 2.5,
    "min": 0.25,
    "max": 2.5,
    "step": 0.05,
    "condition": "(physicalLighting.value == false || realScale.value == true)",
    "previousDefault": 1
   },
   {
    "key": "starBrightness",
    "type": "slider",
    "label": [
     "恒星显示亮度",
     "Star display brightness"
    ],
    "value": 1,
    "min": 0,
    "max": 3,
    "step": 0.05,
    "condition": "(physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "lensFlare",
    "type": "slider",
    "label": [
     "太阳镜头光晕",
     "Sun lens flare"
    ],
    "value": 0.8,
    "min": 0,
    "max": 2,
    "step": 0.05,
    "condition": "(physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "exposureDayEV",
    "type": "slider",
    "label": [
     "亮半球曝光（EV）",
     "Day hemisphere exposure (EV)"
    ],
    "value": -13,
    "min": -20,
    "max": 4,
    "step": 0.1,
    "condition": "(physicalLighting.value == true && realScale.value == false)"
   },
   {
    "key": "exposureNightEV",
    "type": "slider",
    "label": [
     "暗半球曝光（EV）",
     "Night hemisphere exposure (EV)"
    ],
    "value": -6,
    "min": -12,
    "max": 12,
    "step": 0.1,
    "condition": "(physicalLighting.value == true && realScale.value == false)"
   },
   {
    "key": "luxSun",
    "type": "slider",
    "label": [
     "太阳照度（lux，1 AU）",
     "Sun illuminance (lux, 1 AU)"
    ],
    "value": 133100,
    "min": 0,
    "max": 200000,
    "step": 100,
    "condition": "(physicalLighting.value == true && realScale.value == false)"
   },
   {
    "key": "luxStar",
    "type": "slider",
    "label": [
     "零等星照度（µlux）",
     "Magnitude-0 star illuminance (µlux)"
    ],
    "value": 2.54,
    "min": 0,
    "max": 20,
    "step": 0.01,
    "condition": "(physicalLighting.value == true && realScale.value == false)"
   },
   {
    "key": "luxCity",
    "type": "slider",
    "label": [
     "城市灯光（lux）",
     "City lights (lux)"
    ],
    "value": 9.42,
    "min": 0,
    "max": 100,
    "step": 0.01,
    "condition": "(physicalLighting.value == true && realScale.value == false)"
   },
   {
    "key": "luxAurora",
    "type": "slider",
    "label": [
     "极光（mlux）",
     "Aurora (mlux)"
    ],
    "value": 0.61,
    "min": 0,
    "max": 20,
    "step": 0.01,
    "condition": "(physicalLighting.value == true && realScale.value == false)"
   },
   {
    "key": "luxAirglowAmber",
    "type": "slider",
    "label": [
     "气辉 · 钠黄光（mlux）",
     "Airglow · sodium yellow (mlux)"
    ],
    "value": 0.0352,
    "min": 0,
    "max": 1,
    "step": 0.0001,
    "condition": "(physicalLighting.value == true && realScale.value == false)"
   },
   {
    "key": "luxAirglowGreen",
    "type": "slider",
    "label": [
     "气辉 · 氧绿光（mlux）",
     "Airglow · oxygen green (mlux)"
    ],
    "value": 0.152,
    "min": 0,
    "max": 2,
    "step": 0.001,
    "condition": "(physicalLighting.value == true && realScale.value == false)"
   },
   {
    "key": "luxAirglowRed",
    "type": "slider",
    "label": [
     "气辉 · 氧红光（mlux）",
     "Airglow · oxygen red (mlux)"
    ],
    "value": 0.0143,
    "min": 0,
    "max": 1,
    "step": 0.0001,
    "condition": "(physicalLighting.value == true && realScale.value == false)"
   }
  ]
 },
 {
  "label": [
   "大气与气辉",
   "Atmosphere & airglow"
  ],
  "items": [
   {
    "key": "atmosThickness",
    "type": "slider",
    "label": [
     "大气厚度倍率",
     "Atmosphere thickness ×"
    ],
    "value": 45,
    "min": 0.25,
    "max": 100,
    "step": 0.05,
    "condition": "realScale.value == true"
   },
   {
    "key": "aerosolEnabled",
    "type": "bool",
    "label": [
     "气溶胶与沙尘散射",
     "Aerosol and dust scattering"
    ],
    "value": false
   },
   {
    "key": "airglowEnabled",
    "type": "bool",
    "label": [
     "显示气辉",
     "Show airglow"
    ],
    "value": true
   },
   {
    "key": "airglowHeightKm",
    "type": "slider",
    "label": [
     "气辉高度（km）",
     "Airglow height (km)"
    ],
    "value": 95,
    "min": 60,
    "max": 9500,
    "step": 1,
    "condition": "airglowEnabled.value == true && realScale.value == true && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "airglowThicknessKm",
    "type": "slider",
    "label": [
     "气辉厚度（km）",
     "Airglow thickness (km)"
    ],
    "value": 10,
    "min": 1,
    "max": 60,
    "step": 1,
    "condition": "airglowEnabled.value == true && realScale.value == true && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "airglowIntensity",
    "type": "slider",
    "label": [
     "气辉强度",
     "Airglow intensity"
    ],
    "value": 1,
    "min": 0,
    "max": 5,
    "step": 0.05,
    "condition": "airglowEnabled.value == true && realScale.value == true && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "airglowAmberGain",
    "type": "slider",
    "label": [
     "钠黄光强度",
     "Sodium yellow"
    ],
    "value": 1,
    "min": 0,
    "max": 4,
    "step": 0.05,
    "condition": "airglowEnabled.value == true && realScale.value == true && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "airglowGreenGain",
    "type": "slider",
    "label": [
     "氧绿光强度",
     "Oxygen green"
    ],
    "value": 1,
    "min": 0,
    "max": 4,
    "step": 0.05,
    "condition": "airglowEnabled.value == true && realScale.value == true && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "airglowRedGain",
    "type": "slider",
    "label": [
     "氧红光强度",
     "Oxygen red"
    ],
    "value": 1,
    "min": 0,
    "max": 4,
    "step": 0.05,
    "condition": "airglowEnabled.value == true && realScale.value == true && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "airglowLimbFocus",
    "type": "slider",
    "label": [
     "气辉边缘集中度",
     "Airglow limb concentration"
    ],
    "value": 0.85,
    "min": 0,
    "max": 1,
    "step": 0.01,
    "condition": "airglowEnabled.value == true && realScale.value == true && (physicalLighting.value == false || realScale.value == true)"
   }
  ]
 },
 {
  "label": [
   "极光",
   "Aurora"
  ],
  "items": [
   {
    "key": "auroraEnabled",
    "type": "bool",
    "label": [
     "南北极光",
     "Polar aurora"
    ],
    "value": true
   },
   {
    "key": "auroraReal",
    "type": "bool",
    "label": [
     "按极光预报分布 · Kp 与太阳风",
     "Forecast aurora · Kp and solar wind"
    ],
    "value": false,
    "condition": "auroraEnabled.value == true"
   },
   {
    "key": "auroraStrength",
    "type": "slider",
    "label": [
     "极光亮度",
     "Aurora brightness"
    ],
    "value": 1,
    "min": 0,
    "max": 5,
    "step": 0.05,
    "condition": "(auroraEnabled.value == true && realScale.value == true) && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "auroraHeight",
    "type": "slider",
    "label": [
     "极光帘幕高度倍率",
     "Aurora curtain height multiplier"
    ],
    "value": 1,
    "min": 0.3,
    "max": 12,
    "step": 0.05,
    "condition": "auroraEnabled.value == true && realScale.value == true"
   },
   {
    "key": "auroraQuality",
    "type": "combo",
    "label": [
     "极光渲染质量",
     "Aurora render quality"
    ],
    "value": "low",
    "condition": "auroraEnabled.value == true",
    "options": [
     {
      "label": [
       "流畅 · 24 步",
       "Fast · 24 steps"
      ],
      "value": "low"
     },
     {
      "label": [
       "均衡 · 48 步",
       "Balanced · 48 steps"
      ],
      "value": "medium"
     },
     {
      "label": [
       "精细 · 96 步",
       "Detailed · 96 steps"
      ],
      "value": "high"
     }
    ]
   },
   {
    "key": "auroraCloudLight",
    "type": "bool",
    "label": [
     "极光照亮下方云层",
     "Aurora lights clouds below"
    ],
    "value": true,
    "condition": "auroraEnabled.value == true"
   },
   {
    "key": "auroraCloudGlow",
    "type": "slider",
    "label": [
     "极光映照云顶强度",
     "Aurora cloud-top illumination strength"
    ],
    "value": 1,
    "min": 0,
    "max": 4,
    "step": 0.05,
    "condition": "(auroraEnabled.value == true && auroraCloudLight.value == true && realScale.value == true) && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "auroraGreen",
    "type": "slider",
    "label": [
     "绿光带强度（氧 557.7 nm）",
     "Green band (O 557.7 nm)"
    ],
    "value": 1,
    "min": 0,
    "max": 3,
    "step": 0.05,
    "condition": "(auroraEnabled.value == true && realScale.value == true) && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "auroraRed",
    "type": "slider",
    "label": [
     "高空红光强度（氧 630 nm）",
     "High red glow (O 630 nm)"
    ],
    "value": 1,
    "min": 0,
    "max": 5,
    "step": 0.05,
    "condition": "(auroraEnabled.value == true && realScale.value == true) && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "auroraViolet",
    "type": "slider",
    "label": [
     "底边紫光强度（氮）",
     "Violet lower fringe (N₂)"
    ],
    "value": 1,
    "min": 0,
    "max": 4,
    "step": 0.05,
    "condition": "(auroraEnabled.value == true && realScale.value == true) && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "auroraRays",
    "type": "slider",
    "label": [
     "垂直射线对比度",
     "Vertical ray contrast"
    ],
    "value": 1,
    "min": 0,
    "max": 2,
    "step": 0.05,
    "condition": "auroraEnabled.value == true && realScale.value == true"
   },
   {
    "key": "auroraWidth",
    "type": "slider",
    "label": [
     "极光帘幕厚度倍率",
     "Aurora curtain thickness multiplier"
    ],
    "value": 1,
    "min": 0.3,
    "max": 4,
    "step": 0.05,
    "condition": "auroraEnabled.value == true && realScale.value == true"
   },
   {
    "key": "auroraNight",
    "type": "slider",
    "label": [
     "子夜扇区增亮",
     "Midnight-sector boost"
    ],
    "value": 1,
    "min": 0,
    "max": 3,
    "step": 0.05,
    "condition": "(auroraEnabled.value == true && realScale.value == true) && (physicalLighting.value == false || realScale.value == true)"
   }
  ]
 },
 {
  "label": [
   "天文与地表",
   "Astronomy & surface"
  ],
  "items": [
   {
    "key": "realSunMoon",
    "type": "bool",
    "label": [
     "按时间计算日月位置",
     "Time-based Sun and Moon positions"
    ],
    "value": true
   },
   {
    "key": "sunAzimuth",
    "type": "slider",
    "label": [
     "太阳方位（°）",
     "Sun azimuth (°)"
    ],
    "value": -38,
    "min": -180,
    "max": 180,
    "step": 1,
    "condition": "realSunMoon.value == false"
   },
   {
    "key": "fixedUtc",
    "type": "textinput",
    "label": [
     "固定模拟时刻（UTC）",
     "Fixed simulation time (UTC)"
    ],
    "value": "",
    "condition": "realSunMoon.value == true",
    "hint": [
     "默认跟随设备当前时间。指定 UTC 仅改变天文和季节，不回放天气。",
     "Uses the device clock by default. A UTC override changes astronomy and seasons, not weather."
    ]
   },
   {
    "key": "timeRate",
    "type": "combo",
    "label": [
     "模拟时间速率",
     "Simulation time rate"
    ],
    "value": "0",
    "condition": "realSunMoon.value == true && fixedUtc.value != ''",
    "options": [
     {
      "label": [
       "倒放 ×3600",
       "Reverse ×3600"
      ],
      "value": "-3600"
     },
     {
      "label": [
       "倒放 ×60",
       "Reverse ×60"
      ],
      "value": "-60"
     },
     {
      "label": [
       "倒放 ×1",
       "Reverse ×1"
      ],
      "value": "-1"
     },
     {
      "label": [
       "静止",
       "Frozen"
      ],
      "value": "0"
     },
     {
      "label": [
       "×1",
       "×1"
      ],
      "value": "1"
     },
     {
      "label": [
       "×60",
       "×60"
      ],
      "value": "60"
     },
     {
      "label": [
       "×3600",
       "×3600"
      ],
      "value": "3600"
     }
    ]
   },
   {
    "key": "moonVisible",
    "type": "bool",
    "label": [
     "显示月球",
     "Show moon"
    ],
    "value": true
   },
   {
    "key": "eclipseShadow",
    "type": "bool",
    "label": [
     "日月食阴影",
     "Eclipse shadows"
    ],
    "value": true,
    "condition": "realSunMoon.value == true && moonVisible.value == true"
   },
   {
    "key": "surfaceSeason",
    "type": "combo",
    "label": [
     "四季地表选择",
     "Seasonal surface selection"
    ],
    "value": "auto",
    "options": [
     {
      "label": [
       "自动（按日期）",
       "Auto (by date)"
      ],
      "value": "auto"
     },
     {
      "label": [
       "春",
       "Spring"
      ],
      "value": "spring"
     },
     {
      "label": [
       "夏",
       "Summer"
      ],
      "value": "summer"
     },
     {
      "label": [
       "秋",
       "Autumn"
      ],
      "value": "autumn"
     },
     {
      "label": [
       "冬",
       "Winter"
      ],
      "value": "winter"
     }
    ]
   },
   {
    "key": "normalStrength",
    "type": "slider",
    "label": [
     "地形法线强度",
     "Terrain normal strength"
    ],
    "value": 1,
    "min": 0,
    "max": 8,
    "step": 0.1,
    "condition": "realScale.value == true"
   },
   {
    "key": "textureParallax",
    "type": "slider",
    "label": [
     "地形视差",
     "Terrain parallax"
    ],
    "value": 1,
    "min": 0,
    "max": 6,
    "step": 0.1,
    "condition": "realScale.value == true"
   },
   {
    "key": "oceanRoughness",
    "type": "slider",
    "label": [
     "海面粗糙度",
     "Ocean roughness"
    ],
    "value": 0.42,
    "min": 0.12,
    "max": 0.65,
    "step": 0.01,
    "previousDefault": 0.27
   }
  ]
 },
 {
  "label": [
   "画面后期",
   "Post-processing"
  ],
  "items": [
   {
    "key": "bloomEnabled",
    "type": "bool",
    "label": [
     "地球画面泛光（Bloom）",
     "Earth-view bloom"
    ],
    "value": false
   },
   {
    "key": "bloomStrength",
    "type": "slider",
    "label": [
     "地球泛光强度",
     "Earth-view bloom strength"
    ],
    "value": 0.6,
    "min": 0,
    "max": 2,
    "step": 0.05,
    "condition": "bloomEnabled.value == true"
   },
   {
    "key": "bloomRadius",
    "type": "slider",
    "label": [
     "地球泛光半径（px）",
     "Earth-view bloom radius (px)"
    ],
    "value": 12,
    "min": 1,
    "max": 40,
    "step": 1,
    "condition": "bloomEnabled.value == true"
   },
   {
    "key": "caEnabled",
    "type": "bool",
    "label": [
     "地球画面色差（CA）",
     "Earth-view chromatic aberration (CA)"
    ],
    "value": false
   },
   {
    "key": "caStrength",
    "type": "slider",
    "label": [
     "地球色差偏移（px）",
     "Earth-view CA offset (px)"
    ],
    "value": 2,
    "min": 0,
    "max": 8,
    "step": 0.25,
    "condition": "caEnabled.value == true"
   },
   {
    "key": "motionBlurEnabled",
    "type": "bool",
    "label": [
     "镜头运动模糊",
     "Camera motion blur"
    ],
    "value": true,
    "condition": "physicalLighting.value == false || realScale.value == true",
    "previousDefault": false
   },
   {
    "key": "motionBlurStrength",
    "type": "slider",
    "label": [
     "镜头运动模糊强度",
     "Camera motion blur strength"
    ],
    "value": 0.65,
    "min": 0,
    "max": 1.5,
    "step": 0.05,
    "condition": "motionBlurEnabled.value == true && (physicalLighting.value == false || realScale.value == true)"
   },
   {
    "key": "hdrOutput",
    "type": "bool",
    "label": [
     "HDR 输出",
     "HDR output"
    ],
    "value": false,
    "condition": "physicalLighting.value == false || realScale.value == true",
    "hint": [
     "需要兼容的显示器和浏览器，否则使用 SDR。",
     "Requires a compatible display and browser; otherwise SDR."
    ]
   },
   {
    "key": "hdrPeakNits",
    "type": "slider",
    "label": [
     "HDR 目标峰值（尼特）",
     "HDR target peak (nits)"
    ],
    "value": 600,
    "min": 220,
    "max": 2000,
    "step": 1,
    "condition": "hdrOutput.value == true && (physicalLighting.value == false || realScale.value == true)"
   }
  ]
 },
 {
  "label": [
   "遥测与界面",
   "Telemetry & UI"
  ],
  "items": [
   {
    "key": "hudCustomPosition",
    "type": "bool",
    "label": [
     "自定义遥测面板位置",
     "Custom telemetry panel position"
    ],
    "value": false
   },
   {
    "key": "hudPosition",
    "type": "combo",
    "label": [
     "遥测面板预设位置",
     "Telemetry panel position preset"
    ],
    "value": "topleft",
    "condition": "hudCustomPosition.value == false",
    "options": [
     {
      "label": [
       "左上",
       "Top left"
      ],
      "value": "topleft"
     },
     {
      "label": [
       "左侧居中",
       "Left, centred"
      ],
      "value": "left"
     },
     {
      "label": [
       "关闭",
       "Off"
      ],
      "value": "off"
     }
    ]
   },
   {
    "key": "hudX",
    "type": "slider",
    "label": [
     "遥测面板水平位置（%）",
     "Telemetry panel horizontal position (%)"
    ],
    "value": 0,
    "min": 0,
    "max": 100,
    "step": 0.1,
    "condition": "hudCustomPosition.value == true"
   },
   {
    "key": "hudY",
    "type": "slider",
    "label": [
     "遥测面板垂直位置（%）",
     "Telemetry panel vertical position (%)"
    ],
    "value": 0,
    "min": 0,
    "max": 100,
    "step": 0.1,
    "condition": "hudCustomPosition.value == true"
   },
   {
    "key": "hudShowClock",
    "type": "bool",
    "label": [
     "显示遥测大时钟",
     "Show telemetry large clock"
    ],
    "value": true,
    "condition": "(hudCustomPosition.value == true || hudPosition.value != 'off')"
   },
   {
    "key": "hudScale",
    "type": "slider",
    "label": [
     "遥测面板缩放",
     "Telemetry panel scale"
    ],
    "value": 1,
    "min": 0.5,
    "max": 2.5,
    "step": 0.05,
    "condition": "(hudCustomPosition.value == true || hudPosition.value != 'off')"
   },
   {
    "key": "hudTimeZone",
    "type": "textinput",
    "label": [
     "遥测时钟时区",
     "Telemetry clock time zone"
    ],
    "value": "",
    "condition": "(hudCustomPosition.value == true || hudPosition.value != 'off')",
    "hint": [
     "留空跟随授权定位，未授权时跟随设备。也可以手动填写 IANA 时区。",
     "Leave blank for location time, or device time without permission. An IANA time zone overrides both."
    ]
   },
   {
    "key": "hudZoneName",
    "type": "textinput",
    "label": [
     "遥测时区显示名",
     "Telemetry time-zone display name"
    ],
    "value": "",
    "condition": "(hudCustomPosition.value == true || hudPosition.value != 'off')"
   },
   {
    "key": "hudIdleTitle",
    "type": "textinput",
    "label": [
     "遥测待机标题",
     "Telemetry idle title"
    ],
    "value": "",
    "condition": "(hudCustomPosition.value == true || hudPosition.value != 'off')"
   },
   {
    "key": "uiBloomEnabled",
    "type": "bool",
    "label": [
     "界面泛光（Bloom）",
     "UI bloom"
    ],
    "value": false
   },
   {
    "key": "uiBloomStrength",
    "type": "slider",
    "label": [
     "界面泛光强度",
     "UI bloom strength"
    ],
    "value": 0.8,
    "min": 0,
    "max": 2,
    "step": 0.05,
    "condition": "uiBloomEnabled.value == true"
   },
   {
    "key": "uiBloomRadius",
    "type": "slider",
    "label": [
     "界面泛光半径（px）",
     "UI bloom radius (px)"
    ],
    "value": 4,
    "min": 1,
    "max": 20,
    "step": 0.5,
    "condition": "uiBloomEnabled.value == true"
   },
   {
    "key": "uiAdditive",
    "type": "bool",
    "label": [
     "界面加法叠加（ADD）",
     "UI additive blending (ADD)"
    ],
    "value": false
   },
   {
    "key": "uiCaEnabled",
    "type": "bool",
    "label": [
     "界面色差（CA）",
     "UI chromatic aberration (CA)"
    ],
    "value": false,
    "condition": "uiAdditive.value == true"
   },
   {
    "key": "uiCaStrength",
    "type": "slider",
    "label": [
     "界面色差偏移（px）",
     "UI CA offset (px)"
    ],
    "value": 1,
    "min": 0,
    "max": 6,
    "step": 0.1,
    "condition": "uiAdditive.value == true && uiCaEnabled.value == true"
   },
   {
    "key": "safeTop",
    "type": "slider",
    "label": [
     "安全区 · 上",
     "Safe area · top"
    ],
    "value": 0,
    "min": 0,
    "max": 400,
    "step": 1
   },
   {
    "key": "safeRight",
    "type": "slider",
    "label": [
     "安全区 · 右",
     "Safe area · right"
    ],
    "value": 0,
    "min": 0,
    "max": 400,
    "step": 1
   },
   {
    "key": "safeBottom",
    "type": "slider",
    "label": [
     "安全区 · 下",
     "Safe area · bottom"
    ],
    "value": 0,
    "min": 0,
    "max": 400,
    "step": 1
   },
   {
    "key": "safeLeft",
    "type": "slider",
    "label": [
     "安全区 · 左",
     "Safe area · left"
    ],
    "value": 0,
    "min": 0,
    "max": 400,
    "step": 1
   }
  ]
 },
 {
  "label": [
   "兴趣点与巡航",
   "Points & tours"
  ],
  "items": [
   {
    "key": "poiEnabled",
    "type": "bool",
    "label": [
     "启用兴趣点",
     "Enable POIs"
    ],
    "value": true,
    "hint": [
     "开启后可选择城市、空间站、卫星和其他图层。",
     "Enable to choose cities, space stations, satellites and other layers."
    ],
    "previousDefault": false
   },
   {
    "key": "poiAutoTour",
    "type": "bool",
    "label": [
     "启动后自动巡航",
     "Auto-start tour"
    ],
    "value": true,
    "condition": "poiEnabled.value == true",
    "previousDefault": false
   },
   {
    "key": "poiTourSpeed",
    "type": "slider",
    "label": [
     "兴趣点巡航速度",
     "POI tour speed"
    ],
    "value": 1,
    "min": 0.25,
    "max": 3,
    "step": 0.05,
    "condition": "poiEnabled.value == true"
   },
   {
    "key": "poiTourDwell",
    "type": "slider",
    "label": [
     "单个兴趣点停留倍率（基准10秒）",
     "POI dwell multiplier (10-second base)"
    ],
    "value": 1,
    "min": 0.25,
    "max": 4,
    "step": 0.05,
    "condition": "poiEnabled.value == true"
   },
   {
    "key": "poiLegend",
    "type": "bool",
    "label": [
     "显示兴趣点图例",
     "Show POI legend"
    ],
    "value": true,
    "condition": "poiEnabled.value == true",
    "previousDefault": false
   }
  ]
 },
 {
  "label": [
   "城市天气",
   "City weather"
  ],
  "items": [
   {
    "key": "cityShow",
    "type": "bool",
    "label": [
     "城市与天气",
     "Cities & weather"
    ],
    "value": true,
    "condition": "poiEnabled.value == true",
    "previousDefault": false
   },
   {
    "key": "cityLabels",
    "type": "bool",
    "label": [
     "城市天气标签",
     "City weather labels"
    ],
    "value": true,
    "condition": "poiEnabled.value == true && cityShow.value == true"
   },
   {
    "key": "cityLabelSize",
    "type": "slider",
    "label": [
     "城市天气标签缩放",
     "City weather label scale"
    ],
    "value": 1,
    "min": 0.5,
    "max": 3,
    "step": 0.05,
    "condition": "poiEnabled.value == true && cityShow.value == true && cityLabels.value == true"
   },
   {
    "key": "cityList",
    "type": "cities",
    "label": [
     "城市列表",
     "City list"
    ],
    "condition": "poiEnabled.value == true && cityShow.value == true",
    "value": [
     "北京",
     "東京",
     "London",
     "New York",
     "Sydney",
     "Москва"
    ],
    "hint": [
     "可输入城市名；查询天气时会将地点发送给气象服务。",
     "Enter a city name. Weather requests send places to providers."
    ]
   },
   {
    "key": "citySize",
    "type": "slider",
    "label": [
     "城市图标缩放",
     "City marker scale"
    ],
    "value": 1,
    "min": 0.25,
    "max": 4,
    "step": 0.05,
    "condition": "poiEnabled.value == true && cityShow.value == true"
   },
   {
    "key": "cityColor",
    "type": "color",
    "label": [
     "城市图标颜色",
     "City marker colour"
    ],
    "value": "0.65098039 0.91372549 1.00000000",
    "condition": "poiEnabled.value == true && cityShow.value == true"
   }
  ]
 },
 {
  "label": [
   "地面观测与事件",
   "Stations & events"
  ],
  "items": [
   {
    "key": "quakeShow",
    "type": "bool",
    "label": [
     "地震",
     "Earthquakes"
    ],
    "value": true,
    "condition": "poiEnabled.value == true",
    "previousDefault": false
   },
   {
    "key": "quakeSize",
    "type": "slider",
    "label": [
     "地震图标缩放",
     "Earthquake marker scale"
    ],
    "value": 1,
    "min": 0.25,
    "max": 4,
    "step": 0.05,
    "condition": "poiEnabled.value == true && quakeShow.value == true"
   },
   {
    "key": "quakeColor",
    "type": "color",
    "label": [
     "地震图标颜色",
     "Earthquake marker colour"
    ],
    "value": "0.38823529 0.86274510 0.90980392",
    "condition": "poiEnabled.value == true && quakeShow.value == true"
   },
   {
    "key": "volcanoShow",
    "type": "bool",
    "label": [
     "火山",
     "Volcanoes"
    ],
    "value": false,
    "condition": "poiEnabled.value == true"
   },
   {
    "key": "volcanoSize",
    "type": "slider",
    "label": [
     "火山图标缩放",
     "Volcano marker scale"
    ],
    "value": 1,
    "min": 0.25,
    "max": 4,
    "step": 0.05,
    "condition": "poiEnabled.value == true && volcanoShow.value == true"
   },
   {
    "key": "volcanoColor",
    "type": "color",
    "label": [
     "火山图标颜色",
     "Volcano marker colour"
    ],
    "value": "1.00000000 0.38431373 0.29411765",
    "condition": "poiEnabled.value == true && volcanoShow.value == true"
   },
   {
    "key": "airportShow",
    "type": "bool",
    "label": [
     "机场",
     "Airports"
    ],
    "value": false,
    "condition": "poiEnabled.value == true"
   },
   {
    "key": "airportSize",
    "type": "slider",
    "label": [
     "机场图标缩放",
     "Airport marker scale"
    ],
    "value": 1,
    "min": 0.25,
    "max": 4,
    "step": 0.05,
    "condition": "poiEnabled.value == true && airportShow.value == true"
   },
   {
    "key": "airportColor",
    "type": "color",
    "label": [
     "机场图标颜色",
     "Airport marker colour"
    ],
    "value": "0.91372549 0.93725490 0.84705882",
    "condition": "poiEnabled.value == true && airportShow.value == true"
   },
   {
    "key": "stormShow",
    "type": "bool",
    "label": [
     "风暴",
     "Storms"
    ],
    "value": true,
    "condition": "poiEnabled.value == true",
    "previousDefault": false
   },
   {
    "key": "stormSize",
    "type": "slider",
    "label": [
     "风暴图标缩放",
     "Storm marker scale"
    ],
    "value": 1,
    "min": 0.25,
    "max": 4,
    "step": 0.05,
    "condition": "poiEnabled.value == true && stormShow.value == true"
   },
   {
    "key": "stormColor",
    "type": "color",
    "label": [
     "风暴图标颜色",
     "Storm marker colour"
    ],
    "value": "1.00000000 1.00000000 1.00000000",
    "condition": "poiEnabled.value == true && stormShow.value == true"
   },
   {
    "key": "fireShow",
    "type": "bool",
    "label": [
     "火点",
     "Fires"
    ],
    "value": true,
    "condition": "poiEnabled.value == true",
    "previousDefault": false
   },
   {
    "key": "fireSize",
    "type": "slider",
    "label": [
     "火点图标缩放",
     "Fire marker scale"
    ],
    "value": 1,
    "min": 0.25,
    "max": 4,
    "step": 0.05,
    "condition": "poiEnabled.value == true && fireShow.value == true"
   },
   {
    "key": "fireColor",
    "type": "color",
    "label": [
     "火点图标颜色",
     "Fire marker colour"
    ],
    "value": "1.00000000 0.50980392 0.41176471",
    "condition": "poiEnabled.value == true && fireShow.value == true"
   },
   {
    "key": "poiBuoys",
    "type": "bool",
    "label": [
     "浮标与海岸站",
     "Buoys and coastal stations"
    ],
    "value": false,
    "condition": "poiEnabled.value == true"
   },
   {
    "key": "poiMetar",
    "type": "bool",
    "label": [
     "机场气象观测",
     "Airport weather (METAR)"
    ],
    "value": false,
    "condition": "poiEnabled.value == true"
   }
  ]
 },
 {
  "label": [
   "空间站与卫星",
   "Space stations & satellites"
  ],
  "items": [
   {
    "key": "stationShow",
    "type": "bool",
    "label": [
     "空间站",
     "Space stations"
    ],
    "value": true,
    "condition": "poiEnabled.value == true",
    "previousDefault": false
   },
   {
    "key": "stationWindowView",
    "type": "bool",
    "label": [
     "空间站舷窗视角",
     "Space-station window view"
    ],
    "value": false,
    "condition": "poiEnabled.value == true && stationShow.value == true"
   },
   {
    "key": "stationTrack",
    "type": "bool",
    "label": [
     "显示空间站预测轨道",
     "Show predicted station orbit"
    ],
    "value": true,
    "condition": "poiEnabled.value == true && stationShow.value == true"
   },
   {
    "key": "stationAltitude",
    "type": "slider",
    "label": [
     "空间站离地高度显示倍率",
     "Space-station altitude display multiplier"
    ],
    "value": 1,
    "min": 1,
    "max": 10,
    "step": 0.5,
    "condition": "poiEnabled.value == true && stationShow.value == true"
   },
   {
    "key": "stationSize",
    "type": "slider",
    "label": [
     "空间站图标缩放",
     "Space station marker scale"
    ],
    "value": 1,
    "min": 0.25,
    "max": 4,
    "step": 0.05,
    "condition": "poiEnabled.value == true && stationShow.value == true"
   },
   {
    "key": "stationColor",
    "type": "color",
    "label": [
     "空间站图标颜色",
     "Space station marker colour"
    ],
    "value": "1.00000000 1.00000000 1.00000000",
    "condition": "poiEnabled.value == true && stationShow.value == true"
   },
   {
    "key": "spaceSatellites",
    "type": "bool",
    "label": [
     "人造卫星 · 分类抽样",
     "Satellites · sampled by group"
    ],
    "value": false,
    "condition": "poiEnabled.value == true"
   },
   {
    "key": "spaceWeather",
    "type": "bool",
    "label": [
     "气象卫星",
     "Weather satellites"
    ],
    "value": true,
    "condition": "poiEnabled.value == true && spaceSatellites.value == true"
   },
   {
    "key": "spaceScience",
    "type": "bool",
    "label": [
     "科学卫星",
     "Science satellites"
    ],
    "value": true,
    "condition": "poiEnabled.value == true && spaceSatellites.value == true"
   },
   {
    "key": "spaceNavigation",
    "type": "bool",
    "label": [
     "导航卫星",
     "Navigation satellites"
    ],
    "value": true,
    "condition": "poiEnabled.value == true && spaceSatellites.value == true"
   },
   {
    "key": "spaceStarlink",
    "type": "bool",
    "label": [
     "星链卫星",
     "Starlink satellites"
    ],
    "value": false,
    "condition": "poiEnabled.value == true && spaceSatellites.value == true"
   },
   {
    "key": "spaceTracks",
    "type": "bool",
    "label": [
     "显示选中卫星的轨道",
     "Show selected satellite orbit"
    ],
    "value": true,
    "condition": "poiEnabled.value == true && spaceSatellites.value == true"
   }
  ]
 },
 {
  "label": [
   "基础设施",
   "Infrastructure"
  ],
  "items": [
   {
    "key": "infraRoutes",
    "type": "bool",
    "label": [
     "全球航线 · 历史示意",
     "Global routes · historical"
    ],
    "value": false,
    "condition": "poiEnabled.value == true"
   },
   {
    "key": "infraCables",
    "type": "bool",
    "label": [
     "海底光缆 · 路径示意",
     "Submarine cables · schematic"
    ],
    "value": false,
    "condition": "poiEnabled.value == true"
   },
   {
    "key": "infraPlants",
    "type": "bool",
    "label": [
     "全球发电站",
     "Global power plants"
    ],
    "value": false,
    "condition": "poiEnabled.value == true"
   }
  ]
 },
 {
  "label": [
   "数据更新",
   "Data refresh"
  ],
  "items": [
   {
    "key": "refreshClouds",
    "type": "combo",
    "label": [
     "云预报更新周期",
     "Cloud forecast refresh interval"
    ],
    "value": "startup",
    "options": [
     {
      "label": [
       "每 3 小时",
       "Every 3 h"
      ],
      "value": "3"
     },
     {
      "label": [
       "每 6 小时",
       "Every 6 h"
      ],
      "value": "6"
     },
     {
      "label": [
       "每 12 小时",
       "Every 12 h"
      ],
      "value": "12"
     },
     {
      "label": [
       "每 24 小时",
       "Every 24 h"
      ],
      "value": "24"
     },
     {
      "label": [
       "仅启动时",
       "At startup only"
      ],
      "value": "startup"
     },
     {
      "label": [
       "从不（用内置预报）",
       "Never (bundled)"
      ],
      "value": "off"
     }
    ],
    "hint": [
     "先显示轻量云图，启动后自动检查一次。新预报会在后台下载；选“从不”可关闭自动检查。",
     "Start with a lightweight snapshot, then check once in the background. New forecasts use extra data. Choose Never to opt out."
    ],
    "previousDefault": "3"
   },
   {
    "key": "refreshWeather",
    "type": "combo",
    "label": [
     "城市天气更新周期",
     "City weather refresh interval"
    ],
    "value": "1800",
    "condition": "poiEnabled.value == true && cityShow.value == true",
    "options": [
     {
      "label": [
       "每 10 分钟",
       "Every 10 min"
      ],
      "value": "600"
     },
     {
      "label": [
       "每 30 分钟",
       "Every 30 min"
      ],
      "value": "1800"
     },
     {
      "label": [
       "每 1 小时",
       "Every 1 h"
      ],
      "value": "3600"
     },
     {
      "label": [
       "每 3 小时",
       "Every 3 h"
      ],
      "value": "10800"
     },
     {
      "label": [
       "仅启动时",
       "At startup only"
      ],
      "value": "startup"
     }
    ]
   },
   {
    "key": "refreshQuakes",
    "type": "combo",
    "label": [
     "地震数据更新周期",
     "Earthquake refresh interval"
    ],
    "value": "600",
    "condition": "poiEnabled.value == true && quakeShow.value == true",
    "options": [
     {
      "label": [
       "每 1 分钟",
       "Every 1 min"
      ],
      "value": "60"
     },
     {
      "label": [
       "每 5 分钟",
       "Every 5 min"
      ],
      "value": "300"
     },
     {
      "label": [
       "每 10 分钟",
       "Every 10 min"
      ],
      "value": "600"
     },
     {
      "label": [
       "每 30 分钟",
       "Every 30 min"
      ],
      "value": "1800"
     },
     {
      "label": [
       "仅启动时",
       "At startup only"
      ],
      "value": "startup"
     }
    ]
   },
   {
    "key": "refreshVolcanoes",
    "type": "combo",
    "label": [
     "火山事件更新周期",
     "Volcano event refresh interval"
    ],
    "value": "1800",
    "condition": "poiEnabled.value == true && volcanoShow.value == true",
    "options": [
     {
      "label": [
       "每 30 分钟",
       "Every 30 min"
      ],
      "value": "1800"
     },
     {
      "label": [
       "每 1 小时",
       "Every 1 h"
      ],
      "value": "3600"
     },
     {
      "label": [
       "每 6 小时",
       "Every 6 h"
      ],
      "value": "21600"
     },
     {
      "label": [
       "仅启动时",
       "At startup only"
      ],
      "value": "startup"
     }
    ]
   },
   {
    "key": "refreshStorms",
    "type": "combo",
    "label": [
     "风暴数据更新周期",
     "Storm refresh interval"
    ],
    "value": "1800",
    "condition": "poiEnabled.value == true && stormShow.value == true",
    "options": [
     {
      "label": [
       "每 30 分钟",
       "Every 30 min"
      ],
      "value": "1800"
     },
     {
      "label": [
       "每 1 小时",
       "Every 1 h"
      ],
      "value": "3600"
     },
     {
      "label": [
       "每 6 小时",
       "Every 6 h"
      ],
      "value": "21600"
     },
     {
      "label": [
       "仅启动时",
       "At startup only"
      ],
      "value": "startup"
     }
    ]
   },
   {
    "key": "refreshFires",
    "type": "combo",
    "label": [
     "火点数据更新周期",
     "Fire detection refresh interval"
    ],
    "value": "10800",
    "condition": "poiEnabled.value == true && fireShow.value == true",
    "options": [
     {
      "label": [
       "每 1 小时",
       "Every 1 h"
      ],
      "value": "3600"
     },
     {
      "label": [
       "每 3 小时",
       "Every 3 h"
      ],
      "value": "10800"
     },
     {
      "label": [
       "每 6 小时",
       "Every 6 h"
      ],
      "value": "21600"
     },
     {
      "label": [
       "仅启动时",
       "At startup only"
      ],
      "value": "startup"
     }
    ]
   },
   {
    "key": "refreshStations",
    "type": "combo",
    "label": [
     "空间站位置更新周期",
     "Space-station position refresh interval"
    ],
    "value": "30",
    "condition": "poiEnabled.value == true && stationShow.value == true",
    "options": [
     {
      "label": [
       "每 10 秒",
       "Every 10 s"
      ],
      "value": "10"
     },
     {
      "label": [
       "每 30 秒",
       "Every 30 s"
      ],
      "value": "30"
     },
     {
      "label": [
       "每 1 分钟",
       "Every 1 min"
      ],
      "value": "60"
     },
     {
      "label": [
       "每 5 分钟",
       "Every 5 min"
      ],
      "value": "300"
     }
    ]
   }
  ]
 },
 {
  "label": [
   "高级渲染",
   "Advanced rendering"
  ],
  "items": [
   {
    "key": "renderScale",
    "type": "combo",
    "label": [
     "渲染比例",
     "Render scale"
    ],
    "value": "0",
    "options": [
     {
      "label": [
       "跟随画质",
       "Use quality preset"
      ],
      "value": "0"
     },
     {
      "label": [
       "25%",
       "25%"
      ],
      "value": "0.25"
     },
     {
      "label": [
       "50%",
       "50%"
      ],
      "value": "0.5"
     },
     {
      "label": [
       "65%",
       "65%"
      ],
      "value": "0.65"
     },
     {
      "label": [
       "75%",
       "75%"
      ],
      "value": "0.75"
     },
     {
      "label": [
       "85%",
       "85%"
      ],
      "value": "0.85"
     },
     {
      "label": [
       "100%",
       "100%"
      ],
      "value": "1"
     }
    ],
    "hint": [
     "仍受画质档位的像素上限约束。",
     "The quality preset still caps pixel count."
    ]
   },
   {
    "key": "cloudSteps",
    "type": "slider",
    "label": [
     "云层采样步数",
     "Cloud steps"
    ],
    "value": 0,
    "min": 0,
    "max": 48,
    "step": 1,
    "auto": true
   },
   {
    "key": "atmosphereSteps",
    "type": "slider",
    "label": [
     "大气采样步数",
     "Atmosphere steps"
    ],
    "value": 0,
    "min": 0,
    "max": 48,
    "step": 1,
    "auto": true
   },
   {
    "key": "cloudSunSteps",
    "type": "slider",
    "label": [
     "云影采样步数",
     "Shadow steps"
    ],
    "value": 0,
    "min": 0,
    "max": 24,
    "step": 1,
    "auto": true
   },
   {
    "key": "cloudRefinement",
    "type": "slider",
    "label": [
     "云层细分强度",
     "Cloud refinement"
    ],
    "value": 0.65,
    "min": 0,
    "max": 1,
    "step": 0.01,
    "hint": [
     "增加云段采样，拖动时暂时降低。",
     "Adds cloud samples; reduced while dragging."
    ]
   },
   {
    "key": "cloudJitter",
    "type": "slider",
    "label": [
     "云层采样抖动",
     "Cloud sample jitter"
    ],
    "value": 0,
    "min": 0,
    "max": 1,
    "step": 0.01,
    "hint": [
     "可减轻色带，也可能增加颗粒感。",
     "May reduce banding at the cost of more grain."
    ]
   },
   {
    "key": "cloudShadowCacheEnabled",
    "type": "bool",
    "label": [
     "允许远景云影缓存",
     "Allow distant shadow caching"
    ],
    "value": true,
    "hint": [
     "仅在适合的三层云远景启用；云流动时使用精确阴影。",
     "Eligible distant layered clouds only. Flow uses exact shadows."
    ]
   }
  ]
 }
];
