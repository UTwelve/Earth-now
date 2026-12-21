/* 地球遥测 / Earth Now v1.17.0 */
'use strict';
(() => {
const $ = id => document.getElementById(id);
const {t:tr,locale,set:setLanguage,localError,errorText}=window.earthI18n;
const earthRadiusKm=6371, defaultCameraAltitudeKm=45000, defaultCameraDistance=1+defaultCameraAltitudeKm/earthRadiusKm, defaultFovDeg=17.61;
const state = { sun:-38,city:40,uplight:10,scatter:2.5,density:.08,densityLiquid:.08,densityIce:.08,lowCloudDensity:1,midCloudDensity:1,highCloudDensity:1,lowCloudFloor:0,midCloudFloor:0,highCloudFloor:0,cloudTotalMin:0,cloudTotalMax:1,exposure:1.22,exposureDay:1.22,exposureNight:1.22,sunLens:.8,rotate:true,rotationSpeed:1,realSun:true,moonVisible:true,eclipseShadow:true,viewMode:'earth',quality:'high',perfDisplay:'off',renderScale:0,cloudSteps:0,atmosphereSteps:0,cloudSunSteps:0,artisticVisuals:true,physicalScale:false,physicalLighting:false,cloudShadowCacheEnabled:true,exposureCompensation:0,exposureAdaptation:1.5,exposureDayEV:-13,exposureNightEV:-6,airglowEnabled:true,airglowHeightKm:95,airglowThicknessKm:10,airglowIntensity:1,airglowAmberMix:.1876,airglowAmberGain:1,airglowGreenGain:1,airglowRedGain:1,airglowLimbFocus:.85,milkyWayBrightness:1,...window.EarthLightControls.defaults,exposurePreset:'balanced',moonlightEnabled:false,darkSideFill:0,motionBlurEnabled:true,spaceSatellites:false,auroraReal:false,windMode:'off',cloudFlowSpeed:1,cloudFlowAmplitude:1,aerosolEnabled:false,auroraEnabled:true,auroraAudioReactive:true,auroraStrength:1,auroraHeight:1,auroraAudioBright:1,auroraAudioLift:1,auroraGreen:1,auroraRed:1,auroraViolet:1,auroraRays:1,auroraWidth:1,auroraNight:1,auroraBurst:1,auroraCloudGlow:1,motionBlurStrength:.65,auroraQuality:'low',auroraCloudLight:true,audioSensitivity:1,bloomEnabled:false,bloomStrength:.6,bloomRadius:12,caEnabled:false,caStrength:2,uiBloomEnabled:false,uiBloomStrength:.8,uiBloomRadius:4,uiCaEnabled:false,uiCaStrength:1,uiAdditive:false,webcamPost:false,yaw:(140.7-90)*Math.PI/180,pitch:0,zoom:defaultCameraDistance,moonZoom:3.35,cameraFovDeg:defaultFovDeg,camTilt:0,camFocus:0,camHeading:0,camRoll:0,stationWindowBlend:0,systemYaw:0,systemPitch:0,hdr:false,hdrPeakNits:600,starBrightness:1,clean:false,liveCloud:true,historicalFill:false,cloudAtmosShadow:true,normalStrength:1,parallax:1,debug:0,cloudBaseKm:20,cloudHeight:20,atmosphereThickness:45,cloudRefinement:.65,cloudJitter:0,oceanRoughness:.42,materialModel:'ggx',volumeResolution:'1',cloudMode:'ifs',forecastSource:'layers',forecastLayer:'all',textureQualitySeason:'2048',surfaceDetail:false,textureQualityNight:'2048',poiEnabled:true,lightningEnabled:false,lightningGain:1,lightningRadius:150 };
const modeStorageKey='earth-cloud-mode-v038',forecastLayers=['all','low','mid','high'];
try{const saved=JSON.parse(window.earthPreferenceStorage()?.getItem(modeStorageKey));if(saved&&typeof saved==='object'){if(['ifs','satellite'].includes(saved.cloudMode))state.cloudMode=saved.cloudMode;if(forecastLayers.includes(saved.forecastLayer))state.forecastLayer=saved.forecastLayer;if(window.EarthCloudSources.sources.includes(saved.forecastSource))state.forecastSource=saved.forecastSource;}}catch{}
function effectiveForecastDensity(state){
 if(state.forecastSource!=='layers')return [1,1,1];
 const layer=forecastLayers.indexOf(state.forecastLayer);
 // v0.0.49：上下限在上传时重映射覆盖率，着色器只做层显隐。
 return [1,1,1].map((gain,index)=>layer===0||layer===index+1?gain:0);
}
// v0.0.52 HDR：浮点绘制缓冲 + 扩展动态范围；宿主不支持时保持 SDR。
let hdrActive=false, hdrBuffer=false, hdrAttempt='';
const hostCamera=window.earthHostCamera={altitudeKm:null,fov:null};
function ensureHdr(){
 const canvas=gl.canvas;
 const display=!!window.matchMedia?.('(dynamic-range: high)').matches;
 const storage=typeof gl.drawingBufferStorage==='function' && typeof canvas.configureHighDynamicRange==='function';
 const key=[state.hdr,state.physicalLighting,state.artisticVisuals,display,storage,canvas.width,canvas.height].join(':');
 if(key===hdrAttempt)return;
 hdrAttempt=key;hdrActive=false;
 try{
  if(state.hdr&&!wantsRealisticBrightness()&&display&&storage){
   gl.drawingBufferStorage(gl.RGBA16F,canvas.width,canvas.height);
   if(gl.getError()===gl.NO_ERROR){hdrBuffer=true;canvas.configureHighDynamicRange({mode:'extended'});hdrActive=true;}
  }
  if(!hdrActive&&hdrBuffer){canvas.configureHighDynamicRange?.({mode:'default'});gl.drawingBufferStorage(gl.RGBA8,canvas.width,canvas.height);hdrBuffer=false;}
 }catch(error){
  if(hdrBuffer){try{gl.drawingBufferStorage(gl.RGBA8,canvas.width,canvas.height);}catch{}hdrBuffer=false;}
  diagnostics.hdrError=String(error.message||error);
 }
 diagnostics.hdr=wantsRealisticBrightness()?'SDR tone mapped from physical RGBA32F scene':hdrActive?'RGBA16F extended':!state.hdr?'off':!display?'SDR display':'HDR canvas unsupported';
}
function saveCloudMode(){try{window.earthPreferenceStorage()?.setItem(modeStorageKey,JSON.stringify({cloudMode:state.cloudMode,forecastLayer:state.forecastLayer,forecastSource:state.forecastSource}));}catch{}}
const layerDensityKeys=['lowCloudDensity','midCloudDensity','highCloudDensity','lowCloudFloor','midCloudFloor','highCloudFloor','cloudTotalMin','cloudTotalMax'],layerDensityStorageKey='earth-layer-remap-v049';
const sourceDensityKeys=Object.freeze({layers:'density',tclw:'densityLiquid',tciw:'densityIce'});
function activeCloudDensityKey(){return sourceDensityKeys[state.forecastSource]||'density';}
function effectiveCloudOpticalMultiplier(){return state[activeCloudDensityKey()];}
function syncCloudDensityLabel(){
 const label=$('densityLabel');if(!label)return;
 const names={layers:['三层云量 · 光学厚度倍率','Three-layer cover · Optical-depth multiplier'],tclw:['云液态水 · 光学厚度倍率','Cloud liquid water · Optical-depth multiplier'],tciw:['云冰 · 光学厚度倍率','Cloud ice · Optical-depth multiplier']};
 const [zh,en]=names[state.forecastSource]||names.layers;label.dataset.en=en;label.textContent=tr(zh,en);
}
function setCloudMultiplier(key, input) {
 const value = typeof input === 'string' && input.trim() ? Number(input) : input;
 // Leave room for both multipliers and the scaled extinction in float32 shader arithmetic.
 if (typeof value !== 'number' || !Number.isFinite(value) || value > 1e15) return;
 if (Object.values(sourceDensityKeys).includes(key)) {state[key]=Math.max(0,Math.min(4,value));return;}
 if (key.endsWith('Floor')) state[key] = Math.max(0, Math.min(1, value));
 else if (key !== 'density') state[key] = Math.max(0, Math.min(1, value));
 else state[key] = Math.max(0, value);
 if (key !== 'density') scheduleForecastRemap();
}
let forecastRemapTimer=0,forecastRawPixels=null,forecastRawWater=null,forecastSourceDirty=false,forecastTextureSource='layers';
function scheduleForecastRemap(){
 if(!forecastRawPixels)return;
 clearTimeout(forecastRemapTimer);
 forecastRemapTimer=setTimeout(()=>{if(forecastRawPixels&&gl&&state.cloudMode==='ifs'&&!contextLost){forecastSourceDirty=true;forecastActive=false;requestDraw();}},60);
}
function saveLayerDensities(){try{window.earthPreferenceStorage()?.setItem(layerDensityStorageKey,JSON.stringify(Object.fromEntries(layerDensityKeys.map(key=>[key,state[key]]))));}catch{}}
try{const saved=JSON.parse(window.earthPreferenceStorage()?.getItem(layerDensityStorageKey));if(saved&&typeof saved==='object'&&!Array.isArray(saved))for(const key of layerDensityKeys)setCloudMultiplier(key,saved[key]);}catch{}
const heightStorageKey='earth-height-v038';
const heightRanges={cloudBaseKm:[.05,480],cloudHeight:[.25,40],atmosphereThickness:[.25,100]};
const heightSafety={cloudBaseKm:[.01,20000],cloudHeight:[.01,1000],atmosphereThickness:[.01,1000]};
const physicalGeometry=Object.freeze({cloudBaseKm:0, cloudHeight:13/11.8, atmosphereThickness:1});
function stationWindowWeight(){const value=Number(state.stationWindowBlend);const b=Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;return b<1.e-4?0:b>1.-1.e-4?1:b;}
function wantsRealisticBrightness(){return !!(state.physicalLighting&&!state.artisticVisuals);}
function effectiveGeometry(){
 const base=state.artisticVisuals?state:physicalGeometry,b=stationWindowWeight();
 if(!b)return base;
 const mix=(x,y)=>x+(y-x)*b;
 return {cloudBaseKm:mix(base.cloudBaseKm,physicalGeometry.cloudBaseKm),cloudHeight:mix(base.cloudHeight,physicalGeometry.cloudHeight),atmosphereThickness:mix(base.atmosphereThickness,physicalGeometry.atmosphereThickness)};
}
function setArtisticVisuals(value){const next=!!value;if(next===state.artisticVisuals)return;state.artisticVisuals=next;state.physicalScale=!next;physicalCamera?.reset();hdrAttempt='';effects?.resetMotion();requestDraw();}
function boundedNumber(input,min,max){
 const value=typeof input==='string'&&input.trim() ? Number(input) : input;
 // v0.1.2：超出范围时钳制到安全边界，而不是忽略用户填写的值。
 return typeof value==='number'&&Number.isFinite(value) ? Math.max(min,Math.min(max,value)) : undefined;
}
function setHeight(key,input){const value=boundedNumber(input,...heightSafety[key]);if(value!==undefined)state[key]=value;}
function saveHeights(){try{window.earthPreferenceStorage()?.setItem(heightStorageKey,JSON.stringify(Object.fromEntries(Object.keys(heightRanges).map(key=>[key,state[key]]))));}catch{}}
try{
 const current=window.earthPreferenceStorage()?.getItem(heightStorageKey);
 if(current!==null){const saved=JSON.parse(current);if(saved&&typeof saved==='object'&&!Array.isArray(saved))for(const key of Object.keys(heightRanges))setHeight(key,saved[key]);}
 else saveHeights();
}catch{} // 新键损坏时保留默认值，不反复读取旧版；存储不可用不影响渲染。
const materialStorageKey='earth-material-v038';
const materialRanges={normalStrength:[0,8],parallax:[0,6],cloudRefinement:[0,1],cloudJitter:[0,1],oceanRoughness:[.12,.65]};
const materialUIKeys=Object.keys(materialRanges).filter(key=>key!=='cloudJitter');
try{
 const current=window.earthPreferenceStorage()?.getItem(materialStorageKey);
 const saved=JSON.parse(current);
 if(saved&&typeof saved==='object'&&!Array.isArray(saved)){
  if(typeof saved.cloudAtmosShadow==='boolean')state.cloudAtmosShadow=saved.cloudAtmosShadow;

  if(typeof saved.uplight==='number'&&Number.isFinite(saved.uplight))state.uplight=Math.max(0,Math.min(10,saved.uplight));
  for(const [key,[min,max]] of Object.entries(materialRanges))if(typeof saved[key]==='number'&&Number.isFinite(saved[key])&&saved[key]>=min&&saved[key]<=max)state[key]=saved[key];
 }
 if(current===null)saveMaterial();
}catch{} // v038独立保存；不迁移或覆盖旧版艺术参数。
function saveMaterial(){try{window.earthPreferenceStorage()?.setItem(materialStorageKey,JSON.stringify({cloudAtmosShadow:state.cloudAtmosShadow,...Object.fromEntries(Object.keys(materialRanges).map(key=>[key,state[key]])),materialModel:state.materialModel,uplight:Math.max(0,Math.min(10,state.uplight))}));}catch{}}
let liveActive=false,cloudTexture=null;
let cloudAtlas=null,emptyCloudTexture=null,forecastTexture=null,forecastActive=false;
let fpsLimit=30,hostPaused=false,userPaused=false,draws=0,elapsed=0,cloudDrift=0,lastTime=null,lastDraw=null,lastActualDraw=null,lastMeter=0,frames=0;
let gl,program,surfaceProgram,vao,surfaceUniforms={},uniforms={},textures=[],resizeNeeded=true,contextLost=false,fullRendering=false;
let physicalCamera=null,sceneLinear=false;
let viirsNight=null,viirsInit=null,legacyNightReleased=false,surfaceStream=null;
let volumeTargets=null,volumePrograms=null,volumeProgramsPending=null,volumeProgramFailure=null;
let nightBlur=null,nightBlurPending=null,nightBlurStarted=false,nightBlurController=null;
const modePrograms=new Map(),modeCompilations=new Map();
let startupCloudMode=null,desiredCloudMode=state.cloudMode,cloudModeRequest=0,cloudModeWait=Promise.resolve(false),mainHasSpecular=false,hostOverlayRequest=0;
const mainUniformNames=['uProjection','uExposurePair','uPhotometry','uMoonAlbedo','uMoonlight','uDarkSideFill','uHdrPeak','uPhysicalScale','uCloudIntegralSamples','uForecastClouds','uForecastMode','uForecastActive','uForecastLayer','uForecastDensity','uSunPosition','uMoonPosition','uCameraOrigin','uCameraRight','uCameraUp','uCameraForward','uSunRadius','uMoonRadius','uMoonVisible','uEclipseShadow','uDayPolar','uNightPolar','uCloudsPolar','uSpecularPolar','uHeightPolar','uCloudBaseKm','uCloudHeight','uCloudRefinement','uCloudJitter','uOceanRoughness','uAtmosphereThickness','uTransmittance','uEnvMode','uDebug','uResolution','uWorldToEarth','uDay','uNight','uClouds','uSpecular','uHeight','uSun','uTime','uZoom','uDensity','uCity','uUplight','uScatter','uExposure','uCloudDrift','uSteps','uAtmosSteps','uTerrainSamples','uTerrainGradientSamples','uCityBounceSamples','uHasSpecular','uLiveClouds','uLiveCloud','uCloudInputMapped','uBaseThreshold','uHistoricalFill','uCloudAtmosShadow','uNormalStrength','uParallax','uLightningGain','uLightningRadius','uFlashCount','uFlashes','uSceneLinear','uAirglowEnabled','uAirglowPhysical','uAirglow','uAirglowRadianceUnit','uAirglowGains','uAirglowLimbFocus','uAirglowLux','uMoonMap','uMilkyWayMap','uWorldToMoon','uWorldToEqj','uMoonMapNorm','uMoonSurfaceScale','uLightningCdM2','uSkyScale','uCloudSource',...window.EarthViirsNight.uniformNames,...window.EarthNightBlur.uniformNames,...(window.EarthSurfaceStream?.uniformNames||[]),...window.EarthVolumeResolution.uniformNames,...window.EarthCloudShadowCache.uniformNames,...window.EarthAirglow.uniformNames];
function mainProgramUniforms(target){return Object.fromEntries(mainUniformNames.map(name=>[name,gl.getUniformLocation(target,name)]));}
function initializeMainSamplers(target,locations){
 const previous=gl.getParameter(gl.CURRENT_PROGRAM);gl.useProgram(target);
 try{
  for(const [name,unit] of Object.entries({uDay:0,uNight:1,uClouds:2,uSpecular:3,uLiveClouds:4,uHeight:5,uTransmittance:7,uForecastClouds:15}))gl.uniform1i(locations[name],unit);
  for(const [key,unit] of Object.entries(polarSlots))gl.uniform1i(locations['u'+key[0].toUpperCase()+key.slice(1)+'Polar'],unit);
  gl.uniform1i(locations.uHasSpecular,mainHasSpecular?1:0);
  gl.uniform1i(locations.uTerrainSamples,9);
  gl.uniform1i(locations.uTerrainGradientSamples,4);
  gl.uniform1i(locations.uCityBounceSamples,2);
 }finally{gl.useProgram(previous);}
}
let pipelineLabel=null,loadingLabel=null,startupFailure=null,startupDegradation=null,astronomyPropertyFailure=null;
function renderLoadingText(){if(loadingLabel)$('loadText').textContent=loadingLabel();}
function loadingProgress(zh,en){loadingLabel=()=>tr(zh,en);renderLoadingText();}
function renderPipelineProgress(){if(pipelineLabel)$('pipelineState').textContent=pipelineLabel();renderLoadingText();}
function pipelineProgress(zh,en){pipelineLabel=loadingLabel=()=>tr(zh,en);renderPipelineProgress();}
function startupErrorText(error){return errorText(error);}
function renderTopStatus(){
 if(contextLost)$('status').textContent=tr('GPU 上下文丢失，等待恢复','GPU context lost · Awaiting recovery');
 else if(startupFailure)$('status').textContent=tr('渲染异常','Rendering error');
 else if(startupDegradation)$('status').textContent=tr('地球已显示 · 云管线失败','Earth visible · Cloud pipeline failed');
 else if(astronomyPropertyFailure)$('status').textContent=tr('天文属性无效：','Invalid astronomy settings: ')+errorText(astronomyPropertyFailure,tr('无法应用天文设置。','Unable to apply astronomy settings.'));
}
let resolveReady,rejectReady,resolveSurface,rejectSurface;
window.earthSurfaceReady=new Promise((resolve,reject)=>{resolveSurface=resolve;rejectSurface=reject;});
window.earthSurfaceReady.catch(()=>{});
window.earthReady=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
// Avoid unhandled rejection before a test harness attaches its listener.
window.earthReady.catch(()=>{});
const diagnostics=window.earthDiagnostics={ready:false,renderer:'',errors:[],frames:0,textureSizes:{},version:'1.17.0',renderPolicy:'交互/异步更新只置脏，与天文和自转共用单一rAF，每回调最多一次主场景提交；实时天文每秒更新，手动暂停且无自转无脏位不重绘。每有效rAF推进真实模拟dt，绘制deadline保留余数；所有dirty也受宿主fpsLimit约束，交互上限min(fpsLimit,60)。后台/暂停恢复时钟复位不跳跃。拖动/滚轮期间HD不发起不提交，保留已有云输入，松手重算wanted后恢复。显式snapshot为即时截图例外并计数，后台/宿主暂停/上下文丢失拒绝截图。天文时间不触发云图下载；质量/窗口尺寸及真实交互起止边界重建画布，交互cap至多150万像素，停手恢复原质量cap，不随pointermove重复分配。',networkRequired:state.cloudMode==='satellite',weather:state.cloudMode==='ifs'?'loading-forecast':'loading-observations',uplightTexture:'shared-4k-night-srgb8-runtime-mipmap-continuous-lod',cityScattering:'view-ray artistic optical depth',atmosphereAlgorithm:'joint gas/cloud extinction; GPU 256x128 solar transmittance LUT; separate Rayleigh/Mie/ozone density',shaderLanguage:'GLSL ES 3.00',cloudAlgorithm:'ray-marched spherical shell',state};
diagnostics.interaction={frames:0,samples:[],limit:240,timing:'CPU提交耗时与rAF间隔；非GPU执行时间；不调用gl.finish'};
diagnostics.interactionRaster={active:false,quality:state.quality,staticCap:2300000,effectiveCap:2300000,actualSize:null,actualPixels:null,allocations:0,transitions:0,policy:'仅pointer或140ms滚轮窗口交互期间cap=min(原质量cap,1500000)；静止恢复原DPR/scale/cap，低档不提高；不修改云步数或GLSL'};
diagnostics.cityGate='地表与云底投影地表共用localCityGate；几何夜侧基线+受云遮光的晨昏窗口+接近全食；艺术照度代理，非真实照度或用电模型';
diagnostics.cloudSampling='独立cloudRefinement量化0–4档，云段1/1.25/1.5/1.75/2倍基础预算、逐段向上取整且最多96样本；默认.65为3档1.75倍，增加成本而非同预算降噪。分段和早停决定实际总步数；气体独立段保持原预算/平方分布。旧cloudJitter保持固定像素实验抖动原义，真实GPU旧第13项条带标准失败，默认0关闭，无uTime动画。';
diagnostics.material='默认GGX/Smith/Schlick水面F0=0.0204，连续水域mask；粗糙陆地漫反射和微弱宽高光；legacy仅供同姿态对照';
diagnostics.cloudGeometry='云底0.05–480km独立；云厚11.8km×cloudHeight；密度反比云厚；v038独立保存，不迁移旧版本参数';
function renderStartupFailure(){if(!startupFailure)return;$('loading').querySelector('h2').textContent=tr('地球暂时未能点亮','Unable to display Earth');renderLoadingText();}
function fail(error){startupFailure=error;diagnostics.errors.push(String(error.message||error));loadingLabel=()=>startupErrorText(error);$('loading').classList.remove('done');renderStartupFailure();renderTopStatus();rejectReady(error);}
function matrix(){const cy=Math.cos(state.yaw),sy=Math.sin(state.yaw),cp=Math.cos(state.pitch),sp=Math.sin(state.pitch);return new Float32Array([cy,0,-sy,sy*sp,cp,cy*sp,sy*cp,-sp,cy*cp]);}
const normalize=v=>{const length=Math.hypot(...v);return v.map(x=>x/length);};
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const scale=(v,s)=>v.map(x=>x*s);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function earthToWorld(m,v){return [m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];}
function celestial(m){
 const sample=window.earthAstronomy?.sample();
 if(!sample||sample.error)throw sample?.errorDetail||localError(Error,'天文时间模块未能载入','The astronomy time module did not load');
 let sun=earthToWorld(m,sample.sunEarth);const moon=earthToWorld(m,sample.moonEarth);
 if(!state.realSun){const a=state.sun*Math.PI/180;sun=scale(normalize([Math.sin(a)*.96,.28,Math.cos(a)*.96]),Math.hypot(...sample.sunEarth));}
 return {sample,sun,moon,sunDirection:normalize(sun),sunRadius:sample.sunRadius,moonRadius:sample.moonRadius};
}
let rollWeight=1,rollAt=null,stationHorizonAngle=null;
function cameraFor(bodies){
 let origin=[0,0,state.zoom],target=[0,0,0];
 if(state.viewMode==='moon'){
  target=bodies.moon;origin=add(target,[0,0,state.moonZoom*bodies.moonRadius]);
 }else if(state.viewMode==='system'){
  // 真实地月距离完整入框：视线垂直地月连线，不压缩距离、不放大月球。
  target=scale(bodies.moon,.5);const axis=normalize(bodies.moon);
  const side=normalize(cross(axis,Math.abs(axis[1])<.9?[0,1,0]:[1,0,0]));
  const distance=Math.hypot(...bodies.moon)*.5+1.;
  const aspect=gl.canvas.width/gl.canvas.height,frameFit=Math.max(1,1/aspect);
  // v0.0.51：拖动绕地月中点环绕：绕地月连线转 systemYaw，再向连线方向抬升 systemPitch。
  const up=normalize(cross(side,axis)),cy=Math.cos(state.systemYaw),sy=Math.sin(state.systemYaw),cp=Math.cos(state.systemPitch),sp=Math.sin(state.systemPitch);
  const ring=add(scale(side,cy),scale(up,sy)),dir=add(scale(ring,cp),scale(axis,sp));
  origin=add(target,scale(dir,distance*Math.max(2.7,state.moonZoom)*frameFit));
 }else if(state.camFocus>0||state.camTilt>0){
  // 斜视取景：瞄准地表点 [0,0,focus]，沿天顶倾斜 camTilt，绕该点法线以 camHeading 环绕。
  const f=Math.max(0,Math.min(1,state.camFocus)),d=Math.max(.002,state.zoom-f),t=Math.max(0,Math.min(1.35,state.camTilt)),h=state.camHeading;
  target=[0,0,f];origin=[d*Math.sin(t)*Math.sin(h),d*Math.sin(t)*Math.cos(h),f+d*Math.cos(t)];
 }
 let forward=normalize(add(target,scale(origin,-1)));
 let right=normalize(cross(forward,Math.abs(forward[1])<.98?[0,1,0]:[1,0,0]));
 let up=cross(right,forward);
 const aspect=gl.canvas.width/gl.canvas.height;
 const earthView=state.viewMode==='earth';
 // v0.2.0：非巡航滚转角。进出巡航/聚焦时按约 0.35 s 时间常数平滑过渡，不再瞬间归零。
 const tourIdle=!window.EarthPoiTour||window.EarthPoiTour.mode==='idle';
 const rollNow=performance.now(),rollDt=rollAt===null?0:Math.min(.1,Math.max(0,rollNow-rollAt)/1000);rollAt=rollNow;
 // v0.2.1：返航动画开始时即同步滚回，不等动画结束。
 const tourMode=window.EarthPoiTour?.mode,rollGoal=(tourIdle||tourMode==='return')?1:0;rollWeight+=(rollGoal-rollWeight)*-Math.expm1(-rollDt/.35);
 if(Math.abs(rollGoal-rollWeight)<1e-3)rollWeight=rollGoal;else requestDraw();
 const roll=earthView?state.camRoll*rollWeight*Math.PI/180:0;
 if(roll){const c=Math.cos(roll),s=Math.sin(roll),r0=right,u0=up;right=add(scale(r0,c),scale(u0,s));up=add(scale(u0,c),scale(r0,-s));}
 const windowWeight=stationWindowWeight();
 if(earthView&&windowWeight>0&&window.EarthStationCamera){
  const orientation=window.EarthStationCamera.orient({origin,forward,right,up},windowWeight,stationHorizonAngle);
  right=orientation.right;up=orientation.up;stationHorizonAngle=orientation.rollAngle;
  const manual=window.EarthPoiTour?.windowLook;
  const viewed=manual?.active?window.EarthStationCamera.applyLook({origin,forward,right,up},manual.yaw,manual.down,windowWeight):null;
  if(viewed?.lookApplied){forward=viewed.forward;right=viewed.right;up=viewed.up;target=add(origin,forward);}
  diagnostics.stationManualLook={applied:!!viewed?.lookApplied,yaw:manual?.yaw||0,down:manual?.down||0,belowHorizonDeg:viewed?.belowHorizonDeg??null};
  const n=normalize(origin);diagnostics.stationCameraOrientation={blend:windowWeight,altitudeKm:(Math.hypot(...origin)-1)*earthRadiusKm,radialUpDot:up.reduce((sum,x,i)=>sum+x*n[i],0)};
 }else{stationHorizonAngle=null;diagnostics.stationCameraOrientation={blend:0};}
 const screenScale=earthView?2*Math.tan(state.cameraFovDeg*Math.PI/360)/Math.min(1,aspect):.82842712;
 return {origin,target,forward,right,up,screenScale,screenCenterX:.5};
}
function setView(mode){if(mode!=='earth')return; // v0.0.52：仅保留地球近景，月球/地月系统见 DEPRECATIONS.md
 state.viewMode=mode;sync();requestDraw();}
function eclipseAt(pointEarth=[0,0,0]){
 if(!Array.isArray(pointEarth)||pointEarth.length!==3||!pointEarth.every(Number.isFinite))throw new TypeError('观测点须为三个有限地固坐标，单位为地球半径。');
 const sample=window.earthAstronomy.sample(),sun=add(sample.sunEarth,scale(pointEarth,-1)),moon=add(sample.moonEarth,scale(pointEarth,-1));
 const ds=Math.hypot(...sun),dm=Math.hypot(...moon),s=normalize(sun),m=normalize(moon);
 const a=Math.asin(sample.sunRadius/ds),b=Math.asin(sample.moonRadius/dm),d=Math.atan2(Math.hypot(...cross(s,m)),s.reduce((sum,x,i)=>sum+x*m[i],0));
 let fraction=1,type='none';
 if(d<a+b&&dm<ds){
  if(d<=Math.abs(a-b)){fraction=b>=a?0:1-b*b/(a*a);type=b>=a?'total':'annular';}
  else{const x=Math.max(-1,Math.min(1,(d*d+a*a-b*b)/(2*d*a))),y=Math.max(-1,Math.min(1,(d*d+b*b-a*a)/(2*d*b)));
   const area=a*a*Math.acos(x)+b*b*Math.acos(y)-.5*Math.sqrt(Math.max(0,(-d+a+b)*(d+a-b)*(d-a+b)*(d+a+b)));fraction=Math.max(0,Math.min(1,1-area/(Math.PI*a*a)));type='partial';}
 }
 return {utc:sample.utc,pointEarth:[...pointEarth],visibleFraction:fraction,type,sunAngularRadius:a,moonAngularRadius:b,separation:d,sunDistance:ds,moonDistance:dm};
}
function celestialDiagnostics(bodies,camera){
 const sunVector=add(bodies.sun,scale(camera.origin,-1)),moonVector=add(bodies.moon,scale(camera.origin,-1));
 const sunDistance=Math.hypot(...sunVector),moonDistance=Math.hypot(...moonVector);
 const direction=normalize(sunVector),projected=direction.reduce((sum,x,i)=>sum+x*camera.forward[i],0);
 const aspect=gl.canvas.width/gl.canvas.height,screenX=direction.reduce((sum,x,i)=>sum+x*camera.right[i],0)/Math.max(projected,1.e-12)/camera.screenScale;
 const screenY=direction.reduce((sum,x,i)=>sum+x*camera.up[i],0)/Math.max(projected,1.e-12)/camera.screenScale;
 diagnostics.astronomy={utc:bodies.sample.utc,ms:bodies.sample.ms,sunEarth:[...bodies.sample.sunEarth],moonEarth:[...bodies.sample.moonEarth],sunWorld:bodies.sun,moonWorld:bodies.moon,sunRadius:bodies.sunRadius,moonRadius:bodies.moonRadius,sunDistance,moonDistance,sunAngularRadius:Math.asin(bodies.sunRadius/sunDistance),moonAngularRadius:Math.asin(bodies.moonRadius/moonDistance),sunInField:projected>0&&Math.abs(screenX)<aspect*.5&&Math.abs(screenY)<.5,realSun:state.realSun,moonSurface:'程序灰色月面示意，非真实纹理',eclipseAlgorithm:'topocentric angular disk analytic overlap; gas LUT independent',distanceUnit:'6371 km / Earth radius',camera,viewMode:state.viewMode};
}
// 初始化诊断记录 CPU 侧阶段和等待时间；重叠阶段不可相加为 GPU 耗时。
function startupStage(name,details={}){const stage={name,...details,startMs:performance.now()-diagnostics.startup.startedAtMs,status:'pending'};diagnostics.startup.stages.push(stage);return stage;}
function finishStartupStage(stage,status='success',error){stage.endMs=performance.now()-diagnostics.startup.startedAtMs;stage.durationMs=stage.endMs-stage.startMs;stage.status=status;if(error)stage.error=String(error.message||error);}
async function createMainProgram(vertexSource,fragmentSource,phase='main'){
 const startup=diagnostics.startup,extension=gl.getExtension('KHR_parallel_shader_compile');
 startup.shaderExtension=extension?'KHR_parallel_shader_compile':null;startup.shaderMode=extension?'parallel-completion-poll':'synchronous-fallback';
 if(!extension)startup.warnings.push('KHR_parallel_shader_compile 不可用：主着色器状态检查同步回退，可能阻塞主线程，180秒限额不能抢占同步驱动调用。');
 const submission=startupStage(phase+'Submission'),shaders=[];let main=null,success=false,completion,status;
 const deadline=performance.now()+startup.shaderTimeoutMs;
 const assertAvailable=()=>{if(!diagnostics.ready)assertStartupAvailable();if(diagnostics.startup.resourcesReleased)throw localError(Error,"完整管线资源已释放","Full renderer resources were released");if(contextLost||gl.isContextLost())throw localError(Error,"主着色器初始化时 GPU 上下文丢失","GPU context lost while initializing the main shader");if(performance.now()>=deadline)throw localError(Error,'主着色器初始化等待超过 '+startup.shaderTimeoutMs+' ms，已停止初始化；未终止进程','Main shader initialization exceeded '+startup.shaderTimeoutMs+' ms. Initialization stopped; the process was not terminated.');};
 try{
  assertAvailable();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]){
   const shaderObject=gl.createShader(type);if(!shaderObject)throw localError(Error,"无法创建主着色器","Unable to create the main shader");shaders.push(shaderObject);gl.shaderSource(shaderObject,source);gl.compileShader(shaderObject);
  }
  main=gl.createProgram();if(!main)throw localError(Error,"无法创建主着色器程序","Unable to create the main shader program");for(const shaderObject of shaders)gl.attachShader(main,shaderObject);gl.linkProgram(main);gl.flush();finishStartupStage(submission);
  const useScheduler=typeof globalThis.scheduler?.postTask==='function';
  completion=startupStage(phase+'Completion',{mode:startup.shaderMode,polls:0,pollScheduler:extension?(useScheduler?'scheduler.postTask':'setTimeout'):'synchronous-fallback',maxPollGapMs:0});
  if(extension)await new Promise((resolve,reject)=>{
   let pending=null,worker=null,workerURL=null,settled=false,lastPollMs=performance.now(),lastWorkerTickMs=lastPollMs;
   const cancelPending=()=>{const task=pending;pending=null;if(task?.controller)task.controller.abort();if(task?.timer!==undefined)clearTimeout(task.timer);};
   const stopWorker=()=>{
    const current=worker;worker=null;
    if(current){current.onmessage=null;current.onerror=null;current.onmessageerror=null;cleanupStartupResource(()=>current.terminate());}
    if(workerURL!==null){const url=workerURL;workerURL=null;cleanupStartupResource(()=>URL.revokeObjectURL(url));}
   };
   const finish=(ok,error)=>{if(settled)return;settled=true;globalThis.document?.removeEventListener('visibilitychange',onVisible);cancelPending();stopWorker();if(ok)resolve();else reject(error);};
   const schedule=()=>{
    if(settled||worker||pending)return;
    const delay=25,task={};pending=task;
    const run=()=>{if(settled||pending!==task)return;pending=null;poll();};
    try{
     if(useScheduler){task.controller=new AbortController();Promise.resolve(globalThis.scheduler.postTask(run,{delay,priority:'user-visible',signal:task.controller.signal})).catch(error=>{if(!settled&&pending===task)finish(false,error);});}
     else task.timer=setTimeout(run,delay);
    }catch(error){finish(false,error);}
   };
   const poll=()=>{
    if(settled)return;
    try{const now=performance.now();completion.maxPollGapMs=Math.max(completion.maxPollGapMs,now-lastPollMs);lastPollMs=now;assertAvailable();completion.polls++;if(gl.getProgramParameter(main,extension.COMPLETION_STATUS_KHR)){finish(true);return;}schedule();}catch(error){finish(false,error);}
   };
   const onVisible=()=>{if(!document.hidden&&!settled){cancelPending();poll();}};
   const workerFallback=error=>{
    if(settled)return;
    stopWorker();completion.pollScheduler=useScheduler?'scheduler.postTask':'setTimeout';
    startup.warnings.push('编译等待 Worker 回退至 '+completion.pollScheduler+'：'+String(error?.message||error));schedule();
   };
   globalThis.document?.addEventListener('visibilitychange',onVisible);
   try{
    // Worker 仅在编译等待期低频唤醒；页面被冻结时仍不能保证主线程执行。
    workerURL=URL.createObjectURL(new Blob(['const deadline=performance.now()+180000;function tick(){if(performance.now()>=deadline){postMessage("expired");close();return;}postMessage("tick");setTimeout(tick,50);}setTimeout(tick,50);'],{type:'text/javascript'}));
    const current=worker=new Worker(workerURL);completion.pollScheduler='worker';
    current.onmessage=event=>{
     if(settled||worker!==current)return;
     if(event.data==='expired'){workerFallback(Error('180秒有限生命周期结束'));return;}
     const now=performance.now();if(event.data!=='tick'||now-lastWorkerTickMs<50)return;
     lastWorkerTickMs=now;poll();
    };
    current.onerror=current.onmessageerror=event=>{if(settled||worker!==current)return;event.preventDefault?.();workerFallback(Error(event.message||'Worker 异步加载或消息失败'));};
   }catch(error){workerFallback(error);}
  });
  else assertAvailable();
  finishStartupStage(completion,extension?'success':'synchronous-fallback');
  status=startupStage(phase+'Status');
  const compiled=shaders.map(shaderObject=>gl.getShaderParameter(shaderObject,gl.COMPILE_STATUS)),linked=gl.getProgramParameter(main,gl.LINK_STATUS);
  const logs={vertex:gl.getShaderInfoLog(shaders[0])||'',fragment:gl.getShaderInfoLog(shaders[1])||'',program:gl.getProgramInfoLog(main)||''};
  startup[phase+'ShaderLogs']=logs;if(phase==='main')startup.shaderLogs=logs;
  assertAvailable();
  if(!compiled.every(Boolean)||!linked){
   const errors=compiled.map((ok,index)=>(index===0?'vertex':'fragment')+' compile='+ok+': '+(logs[index===0?'vertex':'fragment']||'empty driver log'));
   errors.push(phase+' program link='+linked+': '+(logs.program||'empty driver log'));
   throw Error(errors.join('\n')+'; contextLost='+gl.isContextLost()+'; GL='+gl.getError());
  }
  finishStartupStage(status);startup[phase+'ProgramCompletionMs']=status.endMs-submission.startMs;success=true;return main;
 }catch(error){for(const stage of [submission,completion,status])if(stage?.status==='pending')finishStartupStage(stage,'failed',error);throw error;}
 finally{for(const shaderObject of shaders)cleanupStartupResource(()=>gl.deleteShader(shaderObject));if(main&&!success)cleanupStartupResource(()=>gl.deleteProgram(main));}
}
function assertStartupAvailable(){
 if(contextLost||gl.isContextLost())throw localError(Error,"初始化时 GPU 上下文丢失","GPU context lost during initialization");
 if(performance.now()-(diagnostics.startup.fullStartedAtMs??diagnostics.startup.startedAtMs)>=diagnostics.startup.initTimeoutMs)throw localError(Error,'应用初始化超过 '+diagnostics.startup.initTimeoutMs+' ms；已停止等待，CPU 同步驱动调用无法抢占，底层图像解码不保证取消','Application initialization exceeded '+diagnostics.startup.initTimeoutMs+' ms. Stopped waiting; synchronous driver calls and image decoding may still be running.');
}
function waitForStartupDecode(decoded,key){
 return new Promise((resolve,reject)=>{
  const canvas=gl.canvas;let timer=null,settled=false;
  const cleanup=()=>{if(timer!==null){clearTimeout(timer);timer=null;}canvas.removeEventListener('webglcontextlost',onLost);};
  const finish=(error,result)=>{if(settled)return;settled=true;cleanup();if(error)reject(error);else resolve(result);};
  const onLost=()=>finish(localError(Error,'等待纹理解码时 GPU 上下文丢失：'+key,'GPU context lost while decoding texture: '+key));
  const check=()=>{try{assertStartupAvailable();timer=setTimeout(check,50);}catch(error){finish(error);}};
  canvas.addEventListener('webglcontextlost',onLost);
  Promise.resolve(decoded).then(result=>{try{assertStartupAvailable();finish(null,result);}catch(error){finish(error);}},error=>finish(error));
  check();
 });
}
function cleanupStartupResource(operation){try{operation();}catch(error){diagnostics.startup.warnings.push('初始化资源清理失败：'+String(error.message||error));}}
function teardownStartupResources(){
 if(!gl||diagnostics.ready)return;
 cloudShadowCache?.dispose();cloudShadowCache=null;viirsNight?.dispose();viirsNight=null;viirsInit=null;surfaceStream?.dispose();surfaceStream=null;nightBlurController?.abort();nightBlurPending=null;nightBlur?.dispose();nightBlur=null;
 const keepSurface=!!diagnostics.surfaceReady;
 const programs=new Set([program,...[...modePrograms.values()].map(entry=>entry.program),atmosphereLUT?.program,...polarPrograms.values(),...(!keepSurface?[surfaceProgram]:[])]),ownedTextures=new Set([emptyCloudTexture,forecastTexture,atmosphereLUT?.texture,...(keepSurface?textures.slice(2):textures),...Object.values(polarTextures)]);
 cleanupStartupResource(()=>gl.useProgram(null));cleanupStartupResource(()=>gl.bindVertexArray(null));cleanupStartupResource(()=>gl.bindFramebuffer(gl.FRAMEBUFFER,null));
 for(const resource of programs)if(resource)cleanupStartupResource(()=>gl.deleteProgram(resource));
 for(const resource of ownedTextures)if(resource)cleanupStartupResource(()=>gl.deleteTexture(resource));
 if(atmosphereLUT?.fb)cleanupStartupResource(()=>gl.deleteFramebuffer(atmosphereLUT.fb));if(vao&&!keepSurface)cleanupStartupResource(()=>gl.deleteVertexArray(vao));
 modePrograms.clear();cloudModeRequest++;desiredCloudMode=state.cloudMode;showCloudModeProgress(null);program=null;drawStarField=undefined;if(!keepSurface){vao=null;surfaceProgram=null;}fullRendering=false;atmosphereLUT=null;emptyCloudTexture=null;forecastTexture=null;forecastActive=false;textures.length=keepSurface?2:0;polarPrograms.clear();for(const key of Object.keys(polarTextures))delete polarTextures[key];
 diagnostics.startup.resourcesReleased=true;
 for(const image of decodedLocalTextures)releaseLocalTexture(image);
}
let moonMapTexture=null,milkyWayTexture=null;
const decodedLocalTextures=new Set();
function releaseLocalTexture(image){if(decodedLocalTextures.delete(image)){image.width=1;image.height=1;}}
function prepareTextureImage(key,image){
 if(key==='moon'||key==='milkyway'){const max=gl.getParameter(gl.MAX_TEXTURE_SIZE),w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;if(w<=max&&h<=max)return image;const k=Math.min(max/w,max/h),c=document.createElement('canvas');c.width=Math.max(1,Math.floor(w*k));c.height=Math.max(1,Math.floor(h*k));c.getContext('2d').drawImage(image,0,0,c.width,c.height);return c;}
 if(!['day','night','season'].includes(key))return image;/* v0.3.0：只作用于四季与夜光；源已按档提供，尺寸一致时直接使用 */const quality=key==='night'?state.textureQualityNight:state.textureQualitySeason;const target=Math.max(2048,Math.min(8192,Number(quality)||4096));const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;if(w===target&&h===target/2)return image;const max=gl?.getParameter(gl.MAX_TEXTURE_SIZE)||target,tw=Math.min(target,max),th=Math.max(1,Math.floor(tw/2));const c=document.createElement('canvas');c.width=tw;c.height=th;const x=c.getContext('2d');x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.drawImage(image,0,0,tw,th);diagnostics.textureQuality=diagnostics.textureQuality||{};diagnostics.textureQuality[key]={requested:target,actual:[tw,th],source:[w,h],upscaled:target>w};return c;}
async function decodeLocalTexture(src){
 const isFile=typeof src==='string'&&(/^assets\/lite\/(?:clouds\.jpg|specular\.jpg|height\.png|moon\.jpg)$/.test(src)||/^(?:assets\/(?:clouds\.jpg|specular\.jpg|height\.png))$/.test(src)||/^assets\/surface\/(?:[a-z]+-(?:2048|4096|8192)\.jpg|moon\.jpg|milkyway\.webp)$/.test(src));
 if(typeof src!=='string'||(!isFile&&!/^data:image\/(?:jpeg|png);base64,/.test(src)))throw localError(Error,"本地纹理格式无效","Invalid local texture format");
 let expired=false,timer,image;
 const work=(async()=>{
  if(!isFile&&typeof createImageBitmap==='function'){
   const blob=await (await fetch(src)).blob();if(expired)return;
   const bitmap=await createImageBitmap(blob,{premultiplyAlpha:'none'});
   try{
    if(expired)return;
    const canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(bitmap.width,bitmap.height):document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const context=canvas.getContext('2d');if(!context)throw localError(Error,"无法创建本地纹理解码画布","Unable to create a canvas to decode the local texture");context.drawImage(bitmap,0,0);decodedLocalTextures.add(canvas);return canvas;
   }finally{bitmap.close();}
  }
  return await new Promise((resolve,reject)=>{image=new Image();image.onload=()=>{if(!expired)resolve(image);};image.onerror=()=>reject(localError(Error,"本地纹理解码失败："+(isFile?src:''),"Unable to decode the local texture "+(isFile?src:'')));image.decoding='async';image.src=src;});
 })();
 try{return await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(localError(Error,"本地纹理解码超过60秒","Decoding the local texture took longer than 60 seconds")),60000);})]);}
 finally{expired=true;clearTimeout(timer);if(image){image.onload=null;image.onerror=null;}}
}
/* v0.3.0：四季与夜光按质量档载入文件（来源：NASA BMNG 21600 / SSS 8K，见 assets/surface/manifest.json） */
function surfaceTexturePath(key){const q=key==='night'?state.textureQualityNight:state.textureQualitySeason;const tier=['2048','4096','8192'].includes(q)?q:'8192';return 'assets/surface/'+key+'-'+tier+'.jpg';}
function initialSeasonKey(){let m=hostSeason;try{const s=window.earthPreferenceStorage?.()?.getItem('earth-season-v038');if(s)m=s;}catch{}if(['winter','spring','summer','autumn'].includes(m))return m;const d=window.earthAstronomy?.getTime?.()||new Date(),mo=d.getUTCMonth()+1;return mo===12||mo<3?'winter':mo<6?'spring':mo<9?'summer':'autumn';}
function startTextureDecode(key){
 const stage=startupStage('textureDecode',{key}),finishDownload=earthDownload(key);
 // 立刻为每个并行任务挂接拒绝处理，失败结果留给串行上传入口消费。
 return (async()=>{
  let src=key==='moon'?'assets/surface/moon.jpg':key==='milkyway'?'assets/surface/milkyway.webp':key==='night'?surfaceTexturePath('night'):window.EARTH_TEXTURES?.[key];
  if(key==='day'){/* v0.3.0：直接载入当前季节的质量档文件 */const season=initialSeasonKey();src=surfaceTexturePath(season);diagnostics.initialSeason=season;diagnostics.initialSeasonTier=state.textureQualitySeason;}if(!src){if(key==='specular')return {image:null,missing:true};throw localError(Error,'缺少本地纹理：'+key+'，请保持 assets 文件夹完整。','Missing local texture: '+key+'. Keep the assets folder intact.');}
  if(state.textureQualitySeason==='2048'&&['moon','clouds','specular','height'].includes(key))src='assets/lite/'+src.split('/').pop();
  const image=await decodeLocalTexture(src);if(diagnostics.startup.resourcesReleased){releaseLocalTexture(image);throw localError(Error,"初始化已停止","Initialization stopped");}return {image};
 })().then(result=>{finishStartupStage(stage,result.missing?'optional-missing':'success');return result;},error=>{finishStartupStage(stage,'failed',error);return {error};}).finally(finishDownload);
}
function shader(type,source){
 const s=gl.createShader(type);let success=false;
 try{if(!s)throw localError(Error,"无法创建辅助着色器","Unable to create auxiliary shader");gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('Shader compile '+(type===gl.FRAGMENT_SHADER?'fragment':'vertex')+': '+(gl.getShaderInfoLog(s)||'empty driver log')+'; contextLost='+gl.isContextLost()+'; GL='+gl.getError());success=true;return s;}
 finally{if(s&&!success)cleanupStartupResource(()=>gl.deleteShader(s));}
}
const polarSlots={day:8,night:9,clouds:10,specular:11,height:12},polarTextures={};
const polarPrograms=new Map(),capSize=1024;
function polarProgram(fragment){
 if(polarPrograms.has(fragment))return polarPrograms.get(fragment);
 let vs=null,fs=null,p=null,success=false;
 try{
  vs=shader(gl.VERTEX_SHADER,EARTH_SHADERS.vertex);fs=shader(gl.FRAGMENT_SHADER,fragment);p=gl.createProgram();if(!p)throw localError(Error,"无法创建极区着色器程序","Unable to create the polar shader program");
  gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p)||'empty driver log');
  polarPrograms.set(fragment,p);success=true;return p;
 }finally{if(vs)cleanupStartupResource(()=>gl.deleteShader(vs));if(fs)cleanupStartupResource(()=>gl.deleteShader(fs));if(p&&!success)cleanupStartupResource(()=>gl.deleteProgram(p));}
}
function buildPolarTexture(source,width,height,key){
 // 只预处理源图两极各35°；经向单独降采样，纬向从未取全球粗mip。
 const levels=Math.ceil(Math.log2(width))+1,rows=Math.min(Math.ceil(height*35/180)+2,Math.floor(height/2));
 if(levels>gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS))throw localError(Error,"极区预过滤需要更多纹理单元","Polar prefiltering needs more texture units");
 const active=gl.getParameter(gl.ACTIVE_TEXTURE),fb=gl.getParameter(gl.FRAMEBUFFER_BINDING),viewport=gl.getParameter(gl.VIEWPORT),currentProgram=gl.getParameter(gl.CURRENT_PROGRAM),currentVAO=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
 const bindings=[],strips=[],framebuffer=gl.createFramebuffer(),srgb=key==='day'||key==='night',format=srgb?gl.SRGB8_ALPHA8:gl.RGBA8;
 let cap=null,success=false,arrayBinding;
 try{
  for(let i=0;i<levels;i++){gl.activeTexture(gl.TEXTURE0+i);bindings.push(gl.getParameter(gl.TEXTURE_BINDING_2D));}
  gl.activeTexture(gl.TEXTURE15);arrayBinding=gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
  const stripProgram=polarProgram(EARTH_SHADERS.polarStrip);gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);gl.bindVertexArray(vao);gl.useProgram(stripProgram);
  gl.uniform1i(gl.getUniformLocation(stripProgram,'uSource'),0);gl.uniform1f(gl.getUniformLocation(stripProgram,'uStripRows'),rows);
  let previous=source,w=width;
  for(let level=0;level<levels;level++){
   const strip=gl.createTexture();strips.push(strip);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,strip);
   gl.texImage2D(gl.TEXTURE_2D,0,format,w,rows*2,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,strip,0);
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw localError(Error,"极区预过滤帧缓冲不完整","Polar prefilter framebuffer is incomplete");
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,previous);gl.viewport(0,0,w,rows*2);
   gl.uniform1i(gl.getUniformLocation(stripProgram,'uCopy'),level===0?1:0);gl.uniform2f(gl.getUniformLocation(stripProgram,'uOutputSize'),w,rows*2);gl.drawArrays(gl.TRIANGLES,0,3);
   previous=strip;w=Math.max(1,Math.ceil(w/2));
  }
  const capProgram=polarProgram(EARTH_SHADERS.polarCap(levels));gl.useProgram(capProgram);
  for(let i=0;i<levels;i++){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,strips[i]);gl.uniform1i(gl.getUniformLocation(capProgram,'uLongitude'+i),i);}
  gl.uniform2f(gl.getUniformLocation(capProgram,'uSourceSize'),width,height);gl.uniform1f(gl.getUniformLocation(capProgram,'uStripRows'),rows);gl.uniform1f(gl.getUniformLocation(capProgram,'uCapSize'),capSize);
  cap=gl.createTexture();gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D_ARRAY,cap);
  // cap保存源采样解码后的线性强度，主着色器只读取、不再做sRGB解码。
  gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA8,capSize,capSize,2,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.viewport(0,0,capSize,capSize);
  for(let layer=0;layer<2;layer++){
   gl.framebufferTextureLayer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,cap,0,layer);
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw localError(Error,"极区cap帧缓冲不完整","Polar cap framebuffer is incomplete");
   gl.uniform1f(gl.getUniformLocation(capProgram,'uHemisphere'),layer===0?-1:1);gl.drawArrays(gl.TRIANGLES,0,3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  const error=gl.getError();if(error!==gl.NO_ERROR)throw localError(Error,'极区cap生成失败 / WebGL '+error,'Polar cap generation failed / WebGL '+error);
  success=true;return cap;
 }finally{
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(...viewport);gl.useProgram(currentProgram);gl.bindVertexArray(currentVAO);
  for(let i=0;i<bindings.length;i++){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,bindings[i]);}
  gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D_ARRAY,arrayBinding??null);gl.activeTexture(active);
  for(const strip of strips)gl.deleteTexture(strip);gl.deleteFramebuffer(framebuffer);if(!success&&cap)gl.deleteTexture(cap);
 }
}
function bindPolarTexture(key,texture){gl.activeTexture(gl.TEXTURE0+polarSlots[key]);gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);}
async function reloadNightTexture(){
 if(viirsNight){await viirsNight.setTier(state.textureQualityNight).finally(earthDownload('viirs'));requestDraw();return true;}
 if(!gl||contextLost)return false;const image=await decodeLocalTexture(surfaceTexturePath('night'));
 try{if(hostPaused||document.hidden||contextLost)return false;const upload=prepareTextureImage('night',image);const active=gl.getParameter(gl.ACTIVE_TEXTURE),flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);let next=null,cap=null,ok=false;
  try{gl.activeTexture(gl.TEXTURE1);const previous=gl.getParameter(gl.TEXTURE_BINDING_2D);next=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,next);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,upload);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
   if(gl.getError()!==gl.NO_ERROR)throw Error('夜光纹理上传失败');cap=buildPolarTexture(next,upload.width,upload.height,'night');bindPolarTexture('night',cap);
   const oldCap=polarTextures.night;polarTextures.night=cap;const idx=textures.indexOf(previous);if(idx>=0)textures[idx]=next;ok=true;if(oldCap)gl.deleteTexture(oldCap);if(previous)gl.deleteTexture(previous);diagnostics.textureSizes.night=[upload.width,upload.height];requestDraw();return true;
  }finally{if(!ok){if(next)gl.deleteTexture(next);if(cap)gl.deleteTexture(cap);}gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);gl.activeTexture(active);if(upload!==image){upload.width=1;upload.height=1;}}
 }finally{releaseLocalTexture(image);}
}
function replaceDayTexture(image){
 if(hostPaused||document.hidden)return false;
 if(!gl||contextLost)throw Error('GPU context unavailable');
 const uploadImage=prepareTextureImage('season',image);
 const active=gl.getParameter(gl.ACTIVE_TEXTURE),flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);let previous,next=null,cap=null,committed=false;
 try{
  gl.activeTexture(gl.TEXTURE0);previous=gl.getParameter(gl.TEXTURE_BINDING_2D);next=gl.createTexture();if(!next)throw Error('无法创建季节纹理');
  gl.bindTexture(gl.TEXTURE_2D,next);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,uploadImage);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
  const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('季节纹理上传失败 / WebGL '+error);
  cap=buildPolarTexture(next,uploadImage.width,uploadImage.height,'day');bindPolarTexture('day',cap);
  const commitError=gl.getError();if(commitError!==gl.NO_ERROR)throw Error('季节极区纹理绑定失败 / WebGL '+commitError);
  if(!polarTextures.specular){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,next);bindPolarTexture('specular',cap);}
  const previousCap=polarTextures.day;polarTextures.day=cap;committed=true;
  if(previousCap)gl.deleteTexture(previousCap);if(previous)gl.deleteTexture(previous);
  diagnostics.textureSizes.day=[uploadImage.width,uploadImage.height];diagnostics.polarTextures.updates++;return true;
 }finally{
  if(!committed){gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,previous);bindPolarTexture('day',polarTextures.day);if(next)gl.deleteTexture(next);if(cap)gl.deleteTexture(cap);}
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);if(uploadImage!==image){uploadImage.width=1;uploadImage.height=1;}gl.activeTexture(active);
 }
}
async function loadTexture(key,index,decoded=startTextureDecode(key),preparePolar=true){
 const waiting=startupStage('textureDecodeWait',{key});let result;
 try{result=await waitForStartupDecode(decoded,key);if(result.error)throw result.error;finishStartupStage(waiting,result.missing?'optional-missing':'success');}catch(error){finishStartupStage(waiting,'failed',error);throw error;}
 if(result.missing)return false;
 assertStartupAvailable();
 const image=result.image,uploadImage=prepareTextureImage(key,image),width=uploadImage.width,height=uploadImage.height,upload=startupStage('textureUpload',{key});let tex=null,polar=null,success=false,stage=upload;
 try{
  tex=gl.createTexture();if(!tex)throw localError(Error,'无法创建纹理：'+key,'Unable to create texture: '+key);gl.activeTexture(gl.TEXTURE0+index);gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  // DOM图像使用RGBA上传以兼容ANGLE；4K夜光由硬件解码并在线性光强生成mipmap。
  gl.texImage2D(gl.TEXTURE_2D,0,(['night','day','moon','milkyway'].includes(key))?gl.SRGB8_ALPHA8:gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,uploadImage);
  const uploadError=gl.getError();if(uploadError!==gl.NO_ERROR)throw localError(Error,'纹理上传失败 '+key+' / WebGL '+uploadError,'Unable to upload texture '+key+' / WebGL '+uploadError);finishStartupStage(upload);
  stage=startupStage('textureMipmap',{key});
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
  const ext=gl.getExtension('EXT_texture_filter_anisotropic');if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));finishStartupStage(stage);
  if(preparePolar){stage=startupStage('texturePolar',{key});polar=buildPolarTexture(tex,width,height,key);bindPolarTexture(key,polar);finishStartupStage(stage);}
  assertStartupAvailable();polarTextures[key]=polar;textures.push(tex);diagnostics.textureSizes[key]=[width,height];success=true;return true;
 }catch(error){if(stage.status==='pending')finishStartupStage(stage,'failed',error);throw error;}
 finally{if(uploadImage!==image){uploadImage.width=1;uploadImage.height=1;}releaseLocalTexture(image);if(!success){if(polar)cleanupStartupResource(()=>gl.deleteTexture(polar));if(tex)cleanupStartupResource(()=>gl.deleteTexture(tex));}}
}
let atmosphereLUT=null,cloudShadowCache=null,forecastRevision=0;
let cloudShadowProgram=null,cloudShadowProgramPending=null,cloudShadowProgramFailure=null,cloudShadowBakeProgram=null,cloudShadowQualityProgram=null;
function prepareCloudShadowProgram(){
 if(cloudShadowProgram||cloudShadowProgramPending||cloudShadowProgramFailure)return;
 cloudShadowProgramPending=Promise.allSettled([
  createMainProgram(EARTH_SHADERS.vertex,EARTH_SHADERS.fragmentForMode('ifs',{optimized:true}),'shadow-cache-main'),
  createMainProgram(EARTH_SHADERS.vertex,EARTH_SHADERS.shadowCacheFragment(),'shadow-cache-bake'),
  createMainProgram(EarthCloudShadowCache.qualityVertex,EarthCloudShadowCache.qualityFragment,'shadow-cache-quality')
 ]).then(results=>{
  if(results.some(r=>r.status!=='fulfilled')){for(const r of results)if(r.status==='fulfilled')gl.deleteProgram(r.value);throw results.find(r=>r.status!=='fulfilled').reason;}
  const [target,bake,quality]=results.map(r=>r.value);
  if(contextLost||gl.isContextLost()){gl.deleteProgram(target);gl.deleteProgram(bake);gl.deleteProgram(quality);return;}
  const locations=mainProgramUniforms(target);initializeMainSamplers(target,locations);
  cloudShadowProgram={program:target,uniforms:locations};cloudShadowBakeProgram=bake;cloudShadowQualityProgram=quality;requestDraw();
 }).catch(error=>{cloudShadowProgramFailure=String(error.message||error);diagnostics.shadowCacheWarning=cloudShadowProgramFailure;requestDraw();}).finally(()=>{cloudShadowProgramPending=null;});
}
function updateCloudShadowCache(bodies,camera){
 const geometry=effectiveGeometry(),near=Math.hypot(...camera.origin)<1.3,thin=!state.artisticVisuals||geometry.cloudHeight<2;
 const eligible=state.cloudShadowCacheEnabled&&!envMode[0]&&state.forecastSource==='layers'&&state.cloudMode==='ifs'&&forecastActive&&effectiveCloudOpticalMultiplier()>0&&effectiveCloudOpticalMultiplier()<=.12&&state.debug===0&&!near&&!thin&&!wantsRealisticBrightness()&&fpsLimit>=24;
 if(!window.EarthCloudShadowCache)return;
 if(eligible&&!diagnostics.ready)requestDraw();
 if(eligible&&diagnostics.ready&&!cloudShadowProgramFailure)prepareCloudShadowProgram();
 if(!cloudShadowBakeProgram){const entry=modePrograms.get(state.cloudMode);if(entry){program=entry.program;uniforms=entry.uniforms;}diagnostics.cloudShadowCache={supported:!cloudShadowProgramFailure,valid:false,pending:eligible&&!cloudShadowProgramFailure,eligible,programPending:!!cloudShadowProgramPending,programError:cloudShadowProgramFailure,selectedProgram:'exact',reason:cloudShadowProgramFailure?'program-failed':(eligible?'preparing-programs':'ineligible'),gate:{source:state.forecastSource,mode:state.cloudMode,forecastActive,density:effectiveCloudOpticalMultiplier(),debug:state.debug,near,thin,realistic:wantsRealisticBrightness(),fpsLimit}};if(cloudShadowProgramPending)requestDraw();return;}
 cloudShadowCache??=window.EarthCloudShadowCache.create(gl,{vertex:EARTH_SHADERS.vertex,fragment:EARTH_SHADERS.shadowCacheFragment(),preparedProgram:cloudShadowBakeProgram,takeOwnership:true,preparedQualityProgram:cloudShadowQualityProgram,takeQualityOwnership:true,qualityMask:true,tauOnly:true,linearFiltering:true,width:1024,height:512,layers:64,rowsPerUpdate:256,maxTauCornerRange:2,maxForecastCornerDelta:60000});
 const result=cloudShadowCache.update({mode:state.cloudMode,enabled:eligible,sunEarth:worldToEarthVector(matrix(),bodies.sun),forecastTexture,forecastRevision,cloudSource:window.EarthCloudSources.sources.indexOf(state.forecastSource),cloudBaseKm:geometry.cloudBaseKm,cloudHeight:geometry.cloudHeight,atmosphereThickness:geometry.atmosphereThickness,density:effectiveCloudOpticalMultiplier(),physicalScale:!state.artisticVisuals,forecastDensity:effectiveForecastDensity(state),steps:state.cloudSunSteps||24,now:performance.now()});
 const use=eligible&&result.valid&&state.cloudShadowCacheEnabled&&!!cloudShadowProgram;
 const entry=use?cloudShadowProgram:modePrograms.get(state.cloudMode);if(entry){program=entry.program;uniforms=entry.uniforms;}
 diagnostics.cloudShadowCache={...cloudShadowCache.diagnostics(),usageEnabled:use,eligible,nearFallback:near,thinFallback:thin,programPending:!!cloudShadowProgramPending,programError:cloudShadowProgramFailure,selectedProgram:use?'cached':'exact'};
 if(result.pending||cloudShadowProgramPending)requestDraw();
}
function ensureViirsNight(){
 if(viirsNight||!gl||contextLost||!window.EarthViirsNight)return;
 try{
  viirsNight=window.EarthViirsNight.create(gl,{manifest:window.EARTH_VIIRS_MANIFEST,assetRoot:'assets/viirs/',maxSlots:48,uploadsPerFrame:2,concurrent:2,requestDraw,onError:error=>{diagnostics.nightStreamingWarning=String(error.message||error);requestDraw();}});
  viirsInit=viirsNight.init({tier:state.textureQualityNight}).finally(earthDownload('viirs')).then(ok=>{diagnostics.viirsNight=viirsNight?.diagnostics();if(ok)diagnostics.nightSource='EOG VIIRS VNL V2.2 annual 2025';requestDraw();}).catch(error=>{diagnostics.nightStreamingWarning=String(error.message||error);requestDraw();});
 }catch(error){diagnostics.nightStreamingWarning=String(error.message||error);}
}
function updateSurfaceStream(camera,m){
 if(!surfaceStream&&gl&&!contextLost&&window.EarthSurfaceStream&&window.EARTH_SURFACE_TILES_MANIFEST){try{surfaceStream=window.EarthSurfaceStream.create(gl,{maxSlots:32,uploadsPerFrame:2,concurrent:2,idleTrimMs:15000,requestDraw,onError:error=>{diagnostics.surfaceStreamWarning=String(error.message||error);}});}catch(error){diagnostics.surfaceStreamWarning=String(error.message||error);return;}}
 if(!surfaceStream)return;
 surfaceStream.update({camera,worldToEarth:m,viewportWidth:gl.canvas.width,viewportHeight:gl.canvas.height,season:diagnostics.season?.current||null,enabled:!!state.surfaceDetail&&state.cloudMode==='ifs'&&!state.debug,interacting:isInteracting(),paused:hostPaused||document.hidden});
 diagnostics.surfaceStream=surfaceStream.diagnostics();
}
// Unit 10: IFS programs use it for uSurfaceAtlas; the satellite program uses it for uCloudsPolar.
function bindSurfaceStream(u){if(state.cloudMode!=='ifs'){if(polarTextures.clouds)bindPolarTexture('clouds',polarTextures.clouds);return;}surfaceStream?.bind(u,10);}
function updateViirsNight(camera,m){
 ensureViirsNight();if(!viirsNight)return;
 viirsNight.update({camera,worldToEarth:m,viewportWidth:gl.canvas.width,viewportHeight:gl.canvas.height,interacting:isInteracting(),paused:hostPaused||document.hidden});
 diagnostics.viirsNight=viirsNight.diagnostics();
 if(diagnostics.viirsNight?.ready){diagnostics.textureSizes.night=diagnostics.viirsNight.baseSize;
  if(diagnostics.ready&&!legacyNightReleased&&textures[1]){
   // Keep the initially visible legacy globe, then retire the full RGB night image
   // only after the scalar source has successfully committed. Quality reloads keep its last good base.
   const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE1);const tiny=gl.createTexture();
   gl.bindTexture(gl.TEXTURE_2D,tiny);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.deleteTexture(textures[1]);textures[1]=tiny;legacyNightReleased=true;gl.activeTexture(active);diagnostics.legacyNightReleased=true;
  }
 }
}
function updateNightBlur(){
 if(!window.EarthNightBlur||!diagnostics.ready||!diagnostics.viirsNight?.ready||hostPaused||document.hidden||isInteracting()||contextLost)return;
 if(!nightBlurStarted&&state.textureQualityNight!=='2048'){
  nightBlurStarted=true;nightBlurController=new AbortController();nightBlur=EarthNightBlur.create(gl);
  EarthNightBlur.load("assets/viirs/night-blur-data.js",nightBlurController.signal).finally(earthDownload('blur')).then(pack=>{if(nightBlurController.signal.aborted||contextLost)return;nightBlurPending=pack;requestDraw();}).catch(error=>{diagnostics.nightBlurWarning=String(error.message||error);});
 }
 if(nightBlurPending){const pack=nightBlurPending;nightBlurPending=null;nightBlur.install(pack);}
 diagnostics.nightBlur=nightBlur?.diagnostics();
}
function bindViirsNight(locations){
 if(!viirsNight)return;viirsNight.bind(locations,{baseUnit:1,tileUnit:9,pageUnit:14});
 const d=diagnostics.viirsNight;
 if(nightBlur&&d?.ready){const levels=window.EARTH_VIIRS_MANIFEST.levels;
  const pageSize=d.detailReady?[Math.max(...levels.map(x=>x.cols)),levels.reduce((sum,x)=>sum+x.rows,0)]:[1,1];
  nightBlur.bind(locations,{pageUnit:14,revision:d.uploads,pageSize});diagnostics.nightBlur=nightBlur.diagnostics();
 }
}
function bindCloudShadowCache(u=uniforms){
 if(!diagnostics.cloudShadowCache?.usageEnabled)return;
 cloudShadowCache.bind(u,2,4);
}
function worldToEarthVector(m,v){return [m[0]*v[0]+m[3]*v[1]+m[6]*v[2],m[1]*v[0]+m[4]*v[1]+m[7]*v[2],m[2]*v[0]+m[5]*v[1]+m[8]*v[2]];}
function buildTransmittance(){
 let vs=null,fs=null,lutProgram=null,tex=null,fb=null,active,success=false;
 try{
  vs=shader(gl.VERTEX_SHADER,EARTH_SHADERS.vertex);fs=shader(gl.FRAGMENT_SHADER,EARTH_SHADERS.transmittance);lutProgram=gl.createProgram();if(!lutProgram)throw localError(Error,"无法创建大气 LUT 程序","Unable to create the atmospheric LUT program");
  gl.attachShader(lutProgram,vs);gl.attachShader(lutProgram,fs);gl.linkProgram(lutProgram);
  if(!gl.getProgramParameter(lutProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(lutProgram)||'empty driver log');
  active=gl.getParameter(gl.ACTIVE_TEXTURE);tex=gl.createTexture();if(!tex)throw localError(Error,"无法创建大气 LUT 纹理","Unable to create the atmospheric LUT texture");gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,512,512,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  fb=gl.createFramebuffer();if(!fb)throw localError(Error,"无法创建大气 LUT 帧缓冲","Unable to create the atmospheric LUT framebuffer");gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(active);
  if(!complete)throw localError(Error,"大气 LUT 帧缓冲不完整","Atmospheric LUT framebuffer is incomplete");
  const lut={program:lutProgram,texture:tex,fb,uniform:gl.getUniformLocation(lutProgram,'uAtmosphereThickness'),thickness:null};
  gl.useProgram(program);gl.uniform1i(uniforms.uTransmittance,7);
  diagnostics.atmosphereLUT={size:[256,128],solarSamples:32,generatedOnGPU:true,updates:0};atmosphereLUT=lut;solarGrid=weatherWind=weatherDust=null;success=true;
 }finally{
  if(vs)cleanupStartupResource(()=>gl.deleteShader(vs));if(fs)cleanupStartupResource(()=>gl.deleteShader(fs));
  if(!success){if(active!==undefined){cleanupStartupResource(()=>gl.bindFramebuffer(gl.FRAMEBUFFER,null));cleanupStartupResource(()=>gl.activeTexture(active));}if(fb)cleanupStartupResource(()=>gl.deleteFramebuffer(fb));if(tex)cleanupStartupResource(()=>gl.deleteTexture(tex));if(lutProgram)cleanupStartupResource(()=>gl.deleteProgram(lutProgram));}
 }
}
// Unit 7 atlas: 256x128 transmission, 361x181 weather, 361x181 OVATION.
// Repeated last column interpolates across the antimeridian without sampling a neighbour panel.
let solarGrid,weatherWind,weatherDust,flowClock=0;
const envMode=new Float32Array(3),spaceGain=new Float32Array([0,1,1]);
function uploadPanel(y,bytes){
 const unit=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE7);
 const flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL),pre=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL),align=gl.getParameter(gl.UNPACK_ALIGNMENT);
 try{gl.bindTexture(gl.TEXTURE_2D,atmosphereLUT.texture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
 gl.texSubImage2D(gl.TEXTURE_2D,0,0,y,361,181,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
 }finally{gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,pre);gl.pixelStorei(gl.UNPACK_ALIGNMENT,align);gl.activeTexture(unit);}
}
function syncEnvPause(){
 const paused=hostPaused||document.hidden;
 window.EarthSWPC.set(state.auroraEnabled&&state.auroraReal,paused);
 window.EarthWind?.setPaused(paused);window.EarthAerosol?.setPaused(paused);
}
document.addEventListener('visibilitychange',syncEnvPause);
function updateEnvironment(){
 const sw=window.EarthSWPC.field();
 if(sw&&sw.grid!==solarGrid){
  const b=new Uint8Array(361*181*4);
  for(let j=0;j<181;j++)for(let i=0;i<=360;i++)b[(j*361+i)*4]=sw.grid[j*360+i%360];
  uploadPanel(309,b);solarGrid=sw.grid;
 }
 spaceGain[0]=sw?1:0;
 if(sw){spaceGain[1]=.9+.1*sw.kp;spaceGain[2]=Math.max(.6,Math.min(2,sw.speed/400));}
 diagnostics.spaceWeather=window.EarthSWPC.status();
 const wind=['flow','both'].includes(state.windMode)&&state.cloudMode==='ifs'?window.EarthWind?.field():null;
 const dust=state.aerosolEnabled?window.EarthAerosol?.field():null;
 if((wind||dust)&&(wind!==weatherWind||dust!==weatherDust)){
  uploadPanel(128,window.environmentPixels(wind,dust));weatherWind=wind;weatherDust=dust;
 }
 envMode[0]=wind?state.cloudFlowAmplitude:0;envMode[1]=dust?1:0;envMode[2]=flowClock;
 diagnostics.environment={windMode:state.windMode,flow:!!envMode[0],flowClock,flowSpeed:state.cloudFlowSpeed,flowAmplitude:state.cloudFlowAmplitude,aerosol:!!dust,windTime:wind?.time,dustTime:dust?.time,atlasBytes:1048576};
}
function updateTransmittance(){
 const thickness=effectiveGeometry().atmosphereThickness;
 if(!atmosphereLUT||atmosphereLUT.thickness===thickness)return;
 // 在每个实际 draw 入口核对，内部异步上传/季节回调也不会使用过期 LUT；资源仅分配一次。
 const lut=atmosphereLUT,fb=gl.getParameter(gl.FRAMEBUFFER_BINDING),viewport=gl.getParameter(gl.VIEWPORT);
 try{gl.bindFramebuffer(gl.FRAMEBUFFER,lut.fb);gl.viewport(0,0,256,128);gl.useProgram(lut.program);gl.bindVertexArray(vao);
  gl.uniform1f(lut.uniform,thickness);gl.drawArrays(gl.TRIANGLES,0,3);
   lut.thickness=thickness;diagnostics.atmosphereLUT.thickness=lut.thickness;diagnostics.atmosphereLUT.updates++;
 }finally{gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(...viewport);gl.useProgram(program);}
}
function resize(){
 const canvas=$('space');const dpr=Math.min(devicePixelRatio||1,state.quality==='high'?1.7:1.25);
 const scale=state.renderScale||(state.quality==='low'?.65:state.quality==='medium'?.85:1);
 // Bound pixel count, especially on ultrawide and 4K desktops.
 let w=Math.round(innerWidth*dpr*scale),h=Math.round(innerHeight*dpr*scale);
 const staticCap=state.quality==='high'?4200000:state.quality==='low'?1000000:2300000,active=isInteracting(),maxPixels=active?Math.min(staticCap,1500000):staticCap;
 const fit=Math.min(1,Math.sqrt(maxPixels/(w*h))),round=active&&maxPixels<staticCap&&fit<1?Math.floor:Math.round;w=Math.max(1,round(w*fit));h=Math.max(1,round(h*fit));
 canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);diagnostics.resolution=[w,h];Object.assign(diagnostics.interactionRaster,{active,quality:state.quality,staticCap,effectiveCap:maxPixels,actualSize:[w,h],actualPixels:w*h,allocations:diagnostics.interactionRaster.allocations+1});resizeNeeded=false;
}
function draw(){requestDraw();}
let effects, effectsFailed=false;
function setPhysicalLighting(value){const next=!!value;if(state.physicalLighting!==next){state.physicalLighting=next;physicalCamera?.reset();effects?.resetMotion();hdrAttempt='';}requestDraw();}
function beginPhysicalScene(){
 sceneLinear=false;ensureHdr();
 if(!wantsRealisticBrightness())diagnostics.physicalWarning='';
 if(wantsRealisticBrightness()&&!state.debug){
  physicalCamera??=window.EarthPhysicalCamera?.create(gl);
  sceneLinear=!!physicalCamera?.begin({enabled:true,width:gl.canvas.width,height:gl.canvas.height,now:performance.now(),radianceUnit:window.EarthPhotometry.refs.sceneUnitCdM2,surfaceWeighted:true,highlightMetering:true,compensationEV:state.exposureCompensation,adaptationSeconds:state.exposureAdaptation,manualDayEV:state.exposureDayEV,manualNightEV:state.exposureNightEV});
  diagnostics.physicalCamera=physicalCamera?.diagnostics()||{supported:false,reason:'Physical camera module unavailable'};
  diagnostics.physicalWarning=sceneLinear?'':tr('现实亮度不可用，使用艺术显示','Realistic brightness unavailable; using artistic display');
 }
 renderPhysicalNotice();return sceneLinear;
}
function renderPhysicalNotice(){const el=$('physicalModeNotice');if(!el)return;const text=!wantsRealisticBrightness()?'':diagnostics.physicalWarning||(state.hdr?tr('现实亮度当前以 SDR 色调映射输出','Realistic brightness currently uses SDR tone mapping'):'');if(el.textContent!==text)el.textContent=text;el.hidden=!text;}
function finishPhysicalScene(){
 if(!sceneLinear)return;
 const ok=physicalCamera.finish({now:performance.now(),hdr:false,peak:1});
 diagnostics.physicalCamera=physicalCamera.diagnostics();
 if(!ok)diagnostics.physicalWarning=tr('测光失败，保留上次有效曝光','Metering failed; last valid exposure retained');
 if(diagnostics.photometry){diagnostics.photometry.camera=diagnostics.physicalCamera;diagnostics.photometry.readback=diagnostics.physicalCamera.measurementValid;}
}
function currentLightControls(){return window.EarthLightControls.resolve(state,window.EarthCelestialAssets.info.milkyWay.linearMeanY);}
function framePhotometry(bodies){
 const api=window.EarthPhotometry;
 if(!sceneLinear||!api)return diagnostics.photometry={requested:state.physicalLighting,enabled:false,blockedByArt:!!(state.physicalLighting&&state.artisticVisuals),mode:'artistic',reason:state.physicalLighting&&state.artisticVisuals?'custom-artistic-visuals-enabled':state.physicalLighting?diagnostics.physicalWarning:null};
 const controls=currentLightControls(),solar=api.solarReference(bodies);
 const references={...api.refs,starV0Lux:controls.starV0Lux,sunDiskMeanCdM2:api.refs.sunDiskMeanCdM2*controls.sunFactor,cityNominalCdM2:controls.cityCdM2};
 return diagnostics.photometry={requested:true,enabled:true,mode:'hdr-scene-auto-exposure',...solar,solarScale:solar.solarScale*controls.sunFactor,sunLuxAtEarth:solar.sunLuxAtEarth*controls.sunFactor,baseSolarScale:solar.solarScale,controls,exposure:1,cityDisplayScale:controls.cityCdM2/api.refs.sceneUnitCdM2,references,models:{...api.luminanceModels,cityUnitMaskCdM2:controls.cityCdM2,lightningCloudCdM2:controls.lightningCdM2,auroraCdM2:controls.auroraCdM2,airglowCdM2:controls.airglowCdM2},readback:false,hdrClaim:false};
}
function uploadPhotometry(u,p,bodies){
 gl.uniform1i(u.uSceneLinear,p.enabled?1:0);
 if(p.enabled){const r=p.references;gl.uniform4f(u.uPhotometry,p.solarScale,1,r.sunDiskMeanCdM2/r.sceneUnitCdM2,p.cityDisplayScale);if(u.uMoonAlbedo)gl.uniform1f(u.uMoonAlbedo,r.moonGeometricAlbedo);if(u.uMoonSurfaceScale)gl.uniform1f(u.uMoonSurfaceScale,p.baseSolarScale*p.controls.moonFactor);}
 else gl.uniform4f(u.uPhotometry,0,0,0,0);
 const referenceMoon=(p.enabled?state.moonVisible:state.moonlightEnabled)?window.EarthPhotometry?.moonlight(bodies,{eclipseShadow:state.eclipseShadow}):null;
 const factor=p.enabled?p.controls.moonFactor:currentLightControls().moonFactor,moon=referenceMoon?{...referenceMoon,illuminanceLux:referenceMoon.illuminanceLux*factor,solarRatio:referenceMoon.solarRatio*factor}:null;
 const fill=p.enabled||state.moonlightEnabled?0:state.darkSideFill;
 gl.uniform1f(u.uMoonlight,moon?.solarRatio??0);gl.uniform1f(u.uDarkSideFill,fill);
 diagnostics.nightLighting={moonlight:moon??null,fill,displayBoost:p.enabled?1:1024};
}
function uploadAirglow(u){
 const artistic=state.artisticVisuals&&!sceneLinear,base=window.EarthAirglow.defaults,windowWeight=stationWindowWeight(),mix=(x,y)=>x+(y-x)*windowWeight;
 const lights=sceneLinear?currentLightControls():window.EarthLightControls.resolve();
 gl.uniform1i(u.uAirglowEnabled,state.airglowEnabled?1:0);gl.uniform1i(u.uAirglowPhysical,sceneLinear?1:0);
 gl.uniform4f(u.uAirglow,artistic?mix(state.airglowHeightKm,base.airglow[0]):base.airglow[0],artistic?mix(state.airglowThicknessKm,base.airglow[1]):base.airglow[1],artistic?state.airglowIntensity:base.airglow[2],0);
 gl.uniform3f(u.uAirglowGains,artistic?state.airglowAmberGain:1,artistic?state.airglowGreenGain:1,artistic?state.airglowRedGain:1);
 gl.uniform1f(u.uAirglowLimbFocus,artistic?state.airglowLimbFocus:base.limbFocus);gl.uniform3f(u.uAirglowLux,...lights.airglowLux);
 gl.uniform1f(u.uAirglowRadianceUnit,window.EarthPhotometry.refs.sceneUnitCdM2);
 const modelPacket=window.EarthAirglow.calculateModelUniforms({physical:sceneLinear,airglow:[artistic?mix(state.airglowHeightKm,base.airglow[0]):base.airglow[0],artistic?mix(state.airglowThicknessKm,base.airglow[1]):base.airglow[1],1,0]});
 gl.uniform4fv(u['uAirglowModels[0]'],modelPacket.models);gl.uniform3fv(u.uAirglowVertical,modelPacket.vertical);gl.uniform1i(u.uAirglowPreparedModels,1);
 diagnostics.airglow={enabled:state.airglowEnabled,physical:sceneLinear,artistic,configuredHeightKm:state.airglowHeightKm,effectiveHeightKm:artistic?mix(state.airglowHeightKm,base.airglow[0]):base.airglow[0],fwhmKm:artistic?mix(state.airglowThicknessKm,base.airglow[1]):base.airglow[1],stationWindowBlend:windowWeight,gains:artistic?[state.airglowAmberGain,state.airglowGreenGain,state.airglowRedGain]:[1,1,1],limbFocus:sceneLinear?0:artistic?state.airglowLimbFocus:base.limbFocus,lux:lights.airglowLux,layers:['sodium-yellow','oxygen-green','oxygen-red'],model:'three n=2 polynomial emitting shells, ordered extinction; ART-only ray-based limb concentration',opticalWeight:'within-step midpoint transmission approximation'};
}
function uploadCelestialMaps(u,bodies,m,p){
 const api=window.EarthCelestialAssets,frame=api.transforms(window.Astronomy,bodies.sample.date,m,bodies.moon),skySlot=state.cloudMode==='ifs'?13:15,skyAvailable=false,active=gl.getParameter(gl.ACTIVE_TEXTURE);
 gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,moonMapTexture);gl.activeTexture(gl.TEXTURE0+skySlot);gl.bindTexture(gl.TEXTURE_2D,milkyWayTexture);gl.activeTexture(active);
 gl.uniform1i(u.uMoonMap,6);gl.uniform1i(u.uMilkyWayMap,skySlot);gl.uniformMatrix3fv(u.uWorldToMoon,false,frame.worldToMoon);gl.uniformMatrix3fv(u.uWorldToEqj,false,frame.worldToEqj);
 gl.uniform1f(u.uMoonMapNorm,api.info.moon.fullMoonNormalizationY);
 gl.uniform2f(u.uSkyScale,skyAvailable?state.milkyWayBrightness*.06:0,skyAvailable&&p.enabled?p.controls.milkyWaySceneScale:0);diagnostics.celestialMaps={moon:api.info.moon,milkyWay:api.info.milkyWay,milkyWayAvailable:skyAvailable,milkyWayReason:skyAvailable?null:"Web edition: panorama not distributed",moonFrameModel:frame.moonFrameModel,moonUnit:6,milkyWayUnit:skySlot,relativeMaps:true};
}
function renderSurface(dt=0){
 if(!surfaceProgram||contextLost)return;if(resizeNeeded)resize();beginPhysicalScene();
 const previous=gl.getParameter(gl.CURRENT_PROGRAM),m=matrix(),bodies=celestial(m),camera=cameraFor(bodies),u=surfaceUniforms,p=framePhotometry(bodies);updateViirsNight(camera,m);
 try{gl.useProgram(surfaceProgram);gl.bindVertexArray(vao);uploadPhotometry(u,p,bodies);
  gl.uniform2f(u.uResolution,gl.canvas.width,gl.canvas.height);gl.uniformMatrix3fv(u.uWorldToEarth,false,m);gl.uniform3fv(u.uSunPosition,bodies.sun);gl.uniform3fv(u.uMoonPosition,bodies.moon);
  for(const [name,value] of [['uCameraOrigin',camera.origin],['uCameraRight',camera.right],['uCameraUp',camera.up],['uCameraForward',camera.forward]])gl.uniform3fv(u[name],value);
  gl.uniform2f(u.uProjection,camera.screenScale,camera.screenCenterX);gl.uniform2f(u.uExposurePair,state.exposureDay,state.exposureNight);
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,textures[0]);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,textures[1]);
  gl.uniform1i(u.uDay,0);gl.uniform1i(u.uNight,1);gl.uniform1f(u.uCity,state.city);gl.uniform1f(u.uExposure,state.exposure);bindViirsNight(u);gl.drawArrays(gl.TRIANGLES,0,3);draws++;diagnostics.frames=draws;
 }finally{finishPhysicalScene();gl.useProgram(previous);}
}
async function yieldSurfaceFrame(){
 const stage=startupStage('surfacePaintOpportunity');
 const via=await new Promise(resolve=>{let done=false;const finish=via=>{if(done)return;done=true;clearTimeout(timer);resolve(via);};const timer=setTimeout(()=>finish('timer-hidden-safe'),100);requestAnimationFrame(()=>setTimeout(()=>finish('animation-frame-and-task'),0));});
 stage.via=via;finishStartupStage(stage);
}
let drawSolarLens;
let drawStarField;
function renderStars(bodies,camera,m,photometry){
 if(state.viewMode!=='earth'&&state.viewMode!=='system'&&state.viewMode!=='moon')return;
 if(photometry?photometry.references.starV0Lux<=0:state.starBrightness===0){diagnostics.stars={count:0,gain:0,source:'BSC5 V<=6.5'};return;}
 if(state.debug||!window.EarthSunLens?.createStars||!window.EARTH_STAR_CATALOG||drawStarField===false)return;
 try{
  drawStarField??=window.EarthSunLens.createStars(gl,shader);
  diagnostics.stars={count:drawStarField(camera,bodies,m,{date:bodies.sample.date,moonVisible:state.moonVisible,atmosphereThickness:effectiveGeometry().atmosphereThickness,gain:photometry?1:state.starBrightness,photometry,sceneProgram:program,sceneVao:vao}),source:'BSC5 V<=6.5',gain:state.starBrightness};
 }catch(error){drawStarField=false;diagnostics.stars={error:String(error.message||error)};}
}
function renderSolarLens(bodies,camera,photometry){
 const strength=photometry?0:state.sunLens; // no uncalibrated lens overlay in the physical scene
 if(strength<=0||state.debug||!window.EarthSunLens){diagnostics.sunLens={strength,power:0};return;}
 const lens=window.EarthSunLens.projectSun(camera,bodies,gl.canvas.width/gl.canvas.height,{fixedExposure:!!photometry,moonVisible:state.moonVisible,atmosphereThickness:effectiveGeometry().atmosphereThickness});
 diagnostics.sunLens={strength,power:0,...lens};
 if(!lens||lens.power<.0005||drawSolarLens===false)return;
 try{
  drawSolarLens??=window.EarthSunLens.create(gl,EARTH_SHADERS.vertex,shader);
  const exposureScale=photometry?Math.min(1,.45*Math.sqrt(photometry.solarScale*photometry.exposure)):1;
   drawSolarLens(lens,strength*exposureScale,program);
   if(photometry)diagnostics.sunLens.exposureScale=exposureScale; // Display-space effect, not a calibrated lens.
 }catch(error){drawSolarLens=false;diagnostics.sunLens.error=String(error.message||error);}
}
function uploadSceneUniforms(u,bodies,camera,m,photometry,width,height,useCache=false){
 gl.uniform3fv(u.uEnvMode,envMode);
  gl.uniform2f(u.uResolution,width,height);gl.uniformMatrix3fv(u.uWorldToEarth,false,m);gl.uniform3fv(u.uSun,bodies.sunDirection);
 gl.uniform3fv(u.uSunPosition,bodies.sun);gl.uniform3fv(u.uMoonPosition,bodies.moon);gl.uniform1f(u.uSunRadius,bodies.sunRadius);gl.uniform1f(u.uMoonRadius,bodies.moonRadius);
 gl.uniform3fv(u.uCameraOrigin,camera.origin);gl.uniform3fv(u.uCameraRight,camera.right);gl.uniform3fv(u.uCameraUp,camera.up);gl.uniform3fv(u.uCameraForward,camera.forward);
 gl.uniform1i(u.uMoonVisible,state.moonVisible?1:0);gl.uniform1i(u.uEclipseShadow,state.eclipseShadow?1:0);celestialDiagnostics(bodies,camera);
 const geometry=effectiveGeometry();
 gl.uniform2f(u.uProjection,camera.screenScale,camera.screenCenterX);
 gl.uniform2f(u.uExposurePair,state.exposureDay,state.exposureNight);
 gl.uniform1i(u.uPhysicalScale,state.artisticVisuals?0:1);uploadAirglow(u);
 gl.uniform1f(u.uCloudBaseKm,geometry.cloudBaseKm);gl.uniform1f(u.uCloudHeight,geometry.cloudHeight);gl.uniform1f(u.uAtmosphereThickness,geometry.atmosphereThickness);
 diagnostics.cloudCorrection={scope:'all-visual-modes',thicknessMultiplier:geometry.cloudHeight,thicknessScope:'artistic-only',requestedThicknessMultiplier:state.cloudHeight,opticalMultiplier:effectiveCloudOpticalMultiplier(),source:state.forecastSource,sourceMultipliers:{layers:state.density,tclw:state.densityLiquid,tciw:state.densityIce},total:[state.cloudTotalMin,state.cloudTotalMax],layers:[[state.lowCloudFloor,state.lowCloudDensity],[state.midCloudFloor,state.midCloudDensity],[state.highCloudFloor,state.highCloudDensity]]};
 diagnostics.effectiveScale={enabled:state.physicalScale||stationWindowWeight()===1,artisticRequested:state.artisticVisuals,stationWindowBlend:stationWindowWeight(),cloudBaseKm:geometry.cloudBaseKm,cloudThicknessKm:11.8*geometry.cloudHeight,atmosphereKm:90*geometry.atmosphereThickness};
 const interactionActive=isInteracting(),cloudRefinement=interactionActive?0:state.cloudRefinement;
 gl.uniform1f(u.uCloudRefinement,cloudRefinement);gl.uniform1f(u.uCloudJitter,state.cloudJitter);gl.uniform1f(u.uOceanRoughness,state.oceanRoughness);
 ensureHdr();gl.uniform1f(u.uHdrPeak,hdrActive?state.hdrPeakNits/203:1);gl.uniform1f(u.uTime,elapsed);gl.uniform1f(u.uZoom,state.zoom);gl.uniform1f(u.uDensity,effectiveCloudOpticalMultiplier());gl.uniform3f(u.uForecastDensity,...effectiveForecastDensity(state));
 gl.uniform1f(u.uCity,sceneLinear?1:state.city);gl.uniform1f(u.uUplight,sceneLinear?1:state.uplight);gl.uniform1f(u.uExposure,state.exposure);gl.uniform1f(u.uCloudDrift,cloudDrift);
 gl.uniform1f(u.uScatter,sceneLinear?1:state.scatter);
 gl.uniform1i(u.uCloudAtmosShadow,sceneLinear||!state.artisticVisuals?1:state.cloudAtmosShadow?1:0);gl.uniform1f(u.uNormalStrength,state.artisticVisuals?state.normalStrength:1);gl.uniform1f(u.uParallax,state.artisticVisuals?state.parallax:1);
 const cloudSteps=state.cloudSteps||(state.quality==='low'?16:state.quality==='high'?44:28);
 const atmosphereSteps=state.atmosphereSteps||(state.quality==='low'?20:state.quality==='high'?48:32);
 const cloudSunSteps=state.cloudSunSteps||24;
 diagnostics.cloudSunSteps=cloudSunSteps;
 gl.uniform1i(u.uCloudIntegralSamples,cloudSunSteps);gl.uniform1i(u.uDebug,state.debug||0);gl.uniform1i(u.uSteps,cloudSteps);gl.uniform1i(u.uAtmosSteps,atmosphereSteps);
 diagnostics.cloudSteps=cloudSteps;diagnostics.atmosphereSteps=atmosphereSteps;
 diagnostics.cloudRefinement={requestedValue:state.cloudRefinement,effectiveValue:cloudRefinement,value:cloudRefinement,valueMeaning:'value与effectiveValue均为本次GPU uniform有效值，不是用户请求值',interactionActive,level:Math.floor(Math.max(0,Math.min(1,cloudRefinement))*4+.5),budget:'交互临时0档，停止后第一绘制恢复用户请求值；逐云段ceil(count*(4+level)/4)，最多96；cloudSteps为不变基础预算，独立大气段不变，分段/早停改变实际次数；150万交互像素预算不变',jitter:state.cloudJitter};
 const activeTexture=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D,forecastTexture);gl.activeTexture(activeTexture);
 gl.uniform1i(u.uCloudSource,window.EarthCloudSources.sources.indexOf(state.forecastSource));gl.uniform1i(u.uForecastClouds,15);gl.uniform1i(u.uForecastMode,state.cloudMode==='ifs'?1:0);gl.uniform1i(u.uForecastActive,forecastActive?1:0);gl.uniform1i(u.uForecastLayer,forecastLayers.indexOf(state.forecastLayer));
 gl.uniform1i(u.uLiveCloud,liveActive&&state.liveCloud?1:0);gl.uniform1i(u.uHistoricalFill,state.historicalFill?1:0);
 uploadLightning(u);uploadCelestialMaps(u,bodies,m,photometry);
 gl.uniform1i(u.uCloudInputMapped,cloudComposite?1:0);gl.uniform1f(u.uBaseThreshold,cloudThresholds.mumi??.18);
 if(useCache)bindCloudShadowCache(u);bindViirsNight(u);bindSurfaceStream(u);

 gl.uniform2f(u.uVolumeFullSize,gl.canvas.width,gl.canvas.height);
}
function prepareVolumePrograms(){
 if(volumePrograms||volumeProgramsPending||volumeProgramFailure)return;
 const variants=[['volume',{renderPass:'volume'}],['composite',{renderPass:'composite'}],['volumeCached',{renderPass:'volume',optimized:true}]];
 volumeProgramsPending=Promise.allSettled(variants.map(([name,options])=>createMainProgram(EARTH_SHADERS.vertex,EARTH_SHADERS.fragmentForMode('ifs',options),'volume-'+name))).then(results=>{
  const failure=results.find(r=>r.status==='rejected');if(failure){for(const r of results)if(r.status==='fulfilled')gl.deleteProgram(r.value);throw failure.reason;}
  volumePrograms=Object.fromEntries(results.map((r,i)=>{const u=mainProgramUniforms(r.value);initializeMainSamplers(r.value,u);return [variants[i][0],{program:r.value,uniforms:u}]}));requestDraw();
 }).catch(error=>{volumeProgramFailure=String(error.message||error);diagnostics.volumeWarning=volumeProgramFailure;}).finally(()=>{volumeProgramsPending=null;});
}
function renderReducedVolume(bodies,camera,m,photometry){
 const factor=Number(state.volumeResolution);if(factor===1||state.debug||state.cloudMode!=='ifs'){if(factor===1&&volumeTargets)volumeTargets.resize(gl.canvas.width,gl.canvas.height,{factor:1,physical:sceneLinear});return false;}
 prepareVolumePrograms();if(!volumePrograms){diagnostics.volumeResolution={requested:factor,active:1,pending:!!volumeProgramsPending,error:volumeProgramFailure};if(volumeProgramsPending)requestDraw();return false;}
 volumeTargets??=EarthVolumeResolution.create(gl);if(!volumeTargets.resize(gl.canvas.width,gl.canvas.height,{factor,physical:sceneLinear})){diagnostics.volumeResolution={...volumeTargets.diagnostics(),requested:factor,active:1};return false;}
 const cached=!!diagnostics.cloudShadowCache?.usageEnabled,vp=cached?volumePrograms.volumeCached:volumePrograms.volume,cp=volumePrograms.composite;
 try{if(!volumeTargets.beginVolume())return false;gl.useProgram(vp.program);gl.bindVertexArray(vao);uploadPhotometry(vp.uniforms,photometry,bodies);uploadSceneUniforms(vp.uniforms,bodies,camera,m,photometry,...volumeTargets.size,cached);gl.drawArrays(gl.TRIANGLES,0,3);}finally{volumeTargets.endVolume();}
 gl.useProgram(cp.program);gl.bindVertexArray(vao);uploadPhotometry(cp.uniforms,photometry,bodies);uploadSceneUniforms(cp.uniforms,bodies,camera,m,photometry,gl.canvas.width,gl.canvas.height,false);volumeTargets.bindComposite(cp.uniforms);gl.drawArrays(gl.TRIANGLES,0,3);
 diagnostics.volumeResolution={...volumeTargets.diagnostics(),requested:factor,active:factor,pending:false,lowPassShadow:cached?'cached':'exact'};gl.useProgram(program);return true;
}
function renderFrame(dt=0){
 if(!gl||contextLost)return;if(!fullRendering){renderSurface(dt);return;}if(!atmosphereLUT)return;if(resizeNeeded)resize();flushForecastSource();flushPendingCloudComposite();updateTransmittance();updateEnvironment();beginPhysicalScene();
 const m=matrix(),bodies=celestial(m),camera=cameraFor(bodies),photometry=framePhotometry(bodies);updateViirsNight(camera,m);updateNightBlur();updateSurfaceStream(camera,m);updateCloudShadowCache(bodies,camera);gl.useProgram(program);gl.bindVertexArray(vao);uploadPhotometry(uniforms,photometry,bodies);
 if(!renderReducedVolume(bodies,camera,m,photometry)){uploadSceneUniforms(uniforms,bodies,camera,m,photometry,gl.canvas.width,gl.canvas.height,true);gl.drawArrays(gl.TRIANGLES,0,3);diagnostics.volumeResolution={requested:Number(state.volumeResolution),active:1,pending:!!volumeProgramsPending,error:volumeProgramFailure};}draws++;diagnostics.frames=draws;

 renderStars(bodies,camera,m,photometry.enabled?photometry:null);
 try{
  if(!effectsFailed&&(state.auroraEnabled||state.motionBlurEnabled||effects)){
   effects??=window.EarthEffects?.create(gl);
   const custom=state.artisticVisuals,customLight=custom&&!sceneLinear;
   effects?.drawAurora(camera,m,bodies,elapsed,{spaceGain,enabled:state.auroraEnabled&&!state.debug,physical:sceneLinear,radianceUnit:window.EarthPhotometry.refs.sceneUnitCdM2,lux:sceneLinear?photometry.controls.auroraLux:.00061,strength:sceneLinear?1:.72*(custom?state.auroraStrength:1),height:custom?state.auroraHeight+(1-state.auroraHeight)*stationWindowWeight():1,audioBright:customLight?state.auroraAudioBright:0,audioLift:customLight?state.auroraAudioLift*(1-stationWindowWeight()):0,k:{kGreen:customLight?state.auroraGreen:1,kRed:customLight?state.auroraRed:1,kFringe:customLight?state.auroraViolet:1,kRays:custom?state.auroraRays:1,kWidth:custom?state.auroraWidth:1,kNight:customLight?state.auroraNight:1,kBurst:customLight?state.auroraBurst:0,kCloud:customLight?state.auroraCloudGlow:1},quality:state.auroraQuality,cloudsBound:!!forecastTexture,cloudLight:state.auroraCloudLight,audioReactive:customLight&&state.auroraAudioReactive,moonVisible:state.moonVisible});
  }
 }catch(error){effectsFailed=true;diagnostics.effectsError=String(error.message||error);}
 renderSolarLens(bodies,camera,photometry.enabled?photometry:null);
 finishPhysicalScene();
 if(effects&&!effectsFailed){try{
  if(effects.drawMotionBlur(camera,{enabled:state.motionBlurEnabled&&!sceneLinear&&!state.debug,strength:state.motionBlurStrength,time:performance.now(),viewMode:state.viewMode,hdr:hdrActive,worldToEarth:m,bodies,moonVisible:state.moonVisible}))requestDraw();
  diagnostics.effects=effects.diagnostics;
 }catch(error){effectsFailed=true;diagnostics.effectsError=String(error.message||error);}}
 window.EarthPoi?.draw(m,camera,gl.canvas.width,gl.canvas.height,state.viewMode,requestDraw);
}
/* v0.3.1：闪光 uniform（最多 32 个同时闪） */
const flashBuffer=new Float32Array(96);
function uploadLightning(u){
 const L=window.EarthLightning,on=!!(state.poiEnabled&&state.lightningEnabled&&L);
 gl.uniform1f(u.uLightningGain,on?(sceneLinear?1:state.lightningGain):0);gl.uniform1f(u.uLightningRadius,state.artisticVisuals?state.lightningRadius:15);
 let count=0;flashBuffer.fill(0);
 if(on){const f=L.flashes(32);count=Math.min(32,f.length/3);flashBuffer.set(f.slice(0,count*3));}
 gl.uniform1i(u.uFlashCount,count);gl.uniform3fv(u.uFlashes,flashBuffer);gl.uniform1f(u.uLightningCdM2,sceneLinear?currentLightControls().lightningCdM2:500);
 diagnostics.lightning=L?L.diagnostics():null;
}
let drawRequested=true;
function requestDraw(){drawRequested=true;}
let meterMs=0,meterIntervals=0;
function animate(t){
 requestAnimationFrame(animate);
 if(hostPaused||document.hidden||contextLost){lastTime=null;lastDraw=null;lastActualDraw=null;return;}
 // 模拟时钟每个有效rAF推进，不依赖是否绘制；后台恢复首tick从零起步。
 const dt=lastTime===null?0:Math.max(0,t-lastTime)/1000;lastTime=t;
 updateCameraHome(t);
 if(!userPaused){elapsed+=dt;
  if(fullRendering&&(state.windMode==='flow'||state.windMode==='both'))flowClock=(flowClock+dt*state.cloudFlowSpeed)%12;
  if(state.rotate)state.yaw+=dt*.007*state.rotationSpeed;}
 const timeState=window.earthAstronomy||{mode:'live',rate:0};
 const timeMoving=timeState.mode==='live'||(timeState.mode==='manual'&&Number(timeState.rate)!==0);
 const rotating=!userPaused&&state.rotate,interacting=isInteracting();
 const auroraMoving=!userPaused&&fullRendering&&state.auroraEnabled&&!state.debug&&!effectsFailed;
 const lightningMoving=!userPaused&&fullRendering&&state.poiEnabled&&state.lightningEnabled&&!!window.EarthLightning;
 const exposureMoving=!userPaused&&fullRendering&&state.windMode!=='off',envActive=state.auroraReal||state.aerosolEnabled||state.windMode!=='off'||state.spaceSatellites; // v1.17.0: manual hemisphere EV, no adaptation loop
 const continuous=exposureMoving||!!cameraHomeTween||lightningMoving||auroraMoving||rotating||(timeState.mode==='manual'&&timeMoving);
 const interval=drawRequested||resizeNeeded||continuous||interacting?1000/Math.min(fpsLimit,interacting?60:fpsLimit):1000;
 if(lastDraw!==null&&t-lastDraw+1.e-6<interval)return;
 if(!drawRequested&&!resizeNeeded&&!rotating&&!timeMoving&&!auroraMoving&&!lightningMoving&&!exposureMoving&&!envActive)return;
 const start=performance.now(),gap=lastActualDraw===null?0:t-lastActualDraw;
 // 保留deadline余数，不因144Hz离散tick把60fps长期量化成48fps；诊断另记实际时间。
 lastDraw=lastDraw===null?t:lastDraw+Math.floor((t-lastDraw+1.e-6)/interval)*interval;lastActualDraw=t;
 drawRequested=false;renderFrame(gap/1000);frames++;
 if(interacting){const d=diagnostics.interaction;d.frames++;d.samples.push({at:t,gapMs:gap,submitMs:performance.now()-start});if(d.samples.length>240)d.samples.shift();}
 if(gap>0){meterMs+=gap;meterIntervals++;}
 if(!lastMeter)lastMeter=t;
 if(t-lastMeter>1400){
  const fps=frames*1000/(t-lastMeter), ms=meterIntervals?meterMs/meterIntervals:null;
  diagnostics.timing={drawSubmissionFPS:fps,drawIntervalMs:ms};
  $('fps').textContent=Math.round(fps)+' FPS';
  renderPerformance();
  frames=meterMs=meterIntervals=0;lastMeter=t;
 }
}
function renderPerformance(){
 const display=$('perfDisplay'),timing=diagnostics.timing;
 if(!display||display.hidden||!timing)return;
 const {drawSubmissionFPS:fps,drawIntervalMs:ms}=timing;
 display.textContent=state.perfDisplay==='ms'?(ms===null?'— ms':`${ms.toFixed(1)} ms · ${tr('提交间隔','Draw interval')}`):`${Math.round(fps)} FPS · ${tr('绘制提交','Draw submissions')}`;
}
function setSwitch(key,value){state[key]=!!value;const el=$(key);if(el){el.classList.toggle('on',state[key]);el.setAttribute('aria-checked',String(state[key]));}if(key==='realSun'){$('sun').disabled=state.realSun;$('sun').style.opacity=state.realSun?'.3':'1';}}
function sync(){
 syncCloudDensityLabel();
 if($('volumeResolution'))$('volumeResolution').value=state.volumeResolution;
 for(const key of ['sun','city','uplight','scatter','density','exposure',...layerDensityKeys,...materialUIKeys,...Object.keys(heightRanges)]){
  const el=$(key),value=key==='density'?effectiveCloudOpticalMultiplier():state[key];el.value=value;let text=value.toFixed(2);
  if(key==='sun')text=(state.sun>0?'+':'')+Math.round(state.sun)+'°';
  else if(key==='cloudBaseKm')text+=' km';
  else if(key==='cloudHeight'){const thickness=(11.8*state.cloudHeight).toFixed(2),top=(state.cloudBaseKm+11.8*state.cloudHeight).toFixed(2);text+=tr(`× · 厚 ${thickness} km · 顶 ${top} km`,`× · ${thickness} km thick · Top ${top} km`);}
  else if(key==='atmosphereThickness')text+='× · '+(90*state[key]).toFixed(2)+' km';
  else if(key==='cloudRefinement'){const level=Math.floor(state[key]*4+.5),budget=(1+level/4).toFixed(2);text=state[key].toFixed(2)+tr(` · ${level}档 / ${budget}×预算`,` · Level ${level} / ${budget}× budget`);}
  else if(key.endsWith('Floor')||key==='cloudTotalMin')text=state[key].toFixed(3)+' → 0';else if(layerDensityKeys.includes(key))text='1 → '+state[key].toFixed(3);else if(key==='density')text=value.toFixed(3)+'×';
  else if(['normalStrength','parallax'].includes(key))text=state[key].toFixed(1)+'×';
  $(key+'Out').textContent=text;el.style.setProperty('--pct',100*Math.max(0,Math.min(1,(value-Number(el.min))/(Number(el.max)-Number(el.min))))+'%');
 }
 for(const key of ['rotate','realSun','liveCloud','historicalFill','cloudAtmosShadow','moonVisible','eclipseShadow'])setSwitch(key,state[key]);
 for(const [id,mode] of [['viewEarth','earth'],['viewMoon','moon'],['viewSystem','system']]){const button=$(id);if(button){button.classList.toggle('active',state.viewMode===mode);button.setAttribute('aria-pressed',String(state.viewMode===mode));}}
 $('quality').value=state.quality;$('debugView').value=String(state.debug);document.body.classList.toggle('clean',state.clean);
 const perf=$('perfDisplay');
 if(perf)perf.hidden=state.perfDisplay==='off';
 const scale=$('effectiveScale');
 if(scale){
  scale.hidden=!state.physicalScale;
  scale.textContent=state.cloudMode==='ifs'?tr('物理尺度 · 大气计算上边界 90 km · 云层 0–13 km（温带参考）','Physical scale · Atmosphere upper boundary 90 km · Cloud layers 0–13 km (temperate reference)'):tr('物理尺度 · 大气计算上边界 90 km · 云壳 0–13 km（参考）','Physical scale · Atmosphere upper boundary 90 km · Cloud shell 0–13 km (reference)');
 }
}
function preset(name){
 const presets={blue:{sun:-38,city:1.6,uplight:2.6,exposure:1.22,density:1.15,yaw:.04,pitch:-.16},day:{sun:-12,city:1.3,uplight:1.8,exposure:1.12,density:1.12,yaw:.12,pitch:-.18},night:{sun:-118,city:2.2,uplight:2.9,exposure:1.34,density:1.18,yaw:.15,pitch:-.16}};
 Object.assign(state,presets[name]||presets.blue);saveMaterial();setSwitch('realSun',false);document.querySelectorAll('[data-preset]').forEach(b=>b.classList.toggle('active',b.dataset.preset===name));sync();draw();
}
$('volumeResolution').addEventListener('change',event=>{if(['1','0.5','0.25'].includes(event.target.value)){state.volumeResolution=event.target.value;requestDraw();}});
for(const key of ['sun','city','uplight','scatter','exposure'])$(key).addEventListener('input',event=>{const value=Number(event.target.value);if(key==='uplight'){if(!Number.isFinite(value))return;state.uplight=Math.max(0,Math.min(10,value));saveMaterial();}else state[key]=value;sync();requestDraw();});
for(const key of ['density',...layerDensityKeys])$(key).addEventListener('input',event=>{
 setCloudMultiplier(key==='density'?activeCloudDensityKey():key,Number(event.target.value));
 if(key!=='density')saveLayerDensities();
 sync();
 requestDraw();
});
for(const key of materialUIKeys)$(key).addEventListener('input',event=>{const [min,max]=materialRanges[key],value=Number(event.target.value);if(!Number.isFinite(value)||value<min||value>max)return;state[key]=value;saveMaterial();sync();requestDraw();});
for(const key of Object.keys(heightRanges))$(key).addEventListener('input',event=>{setHeight(key,Number(event.target.value));saveHeights();sync();requestDraw();});
$('debugView').addEventListener('change',event=>{state.debug=Math.max(0,Math.min(5,Number(event.target.value)||0));requestDraw();});
$('cloudAtmosShadow').addEventListener('click',()=>{setSwitch('cloudAtmosShadow',!state.cloudAtmosShadow);saveMaterial();draw();});
let satelliteStarted=false;
function syncCloudUpdates(){
 const satellite=state.cloudMode==='satellite',paused=hostPaused||document.hidden||!state.liveCloud;
 window.earthClouds?.setPaused(!diagnostics.ready||!satellite||paused);
 if(diagnostics.ready&&satellite&&!paused&&!satelliteStarted&&window.earthClouds){satelliteStarted=true;Promise.resolve(window.earthClouds.start()).catch(error=>{satelliteStarted=false;diagnostics.cloudPropertyError=String(error);});}
 window.earthForecast?.setPaused?.(satellite||hostPaused||document.hidden);
 window.earthForecast?.updateDisplay();
 window.earthSeason?.setPaused?.(hostPaused||document.hidden);
 if(viirsNight&&(hostPaused||document.hidden)){viirsNight.update({paused:true});diagnostics.viirsNight=viirsNight.diagnostics();}
}
let cloudModeProgressError=null;
function showCloudModeProgress(mode,error=null){
 cloudModeProgressError=error;
 const name=value=>value==='ifs'?'IFS':tr('卫星','Satellite');
 const next=name(mode),active=name(state.cloudMode),detail=error?errorText(error):'';
 diagnostics.modeProgram={...diagnostics.modeProgram,active:state.cloudMode,requested:desiredCloudMode,pending:mode,error:detail,cached:[...modePrograms.keys()]};
 const select=$('cloudMode');if(select){select.value=mode||state.cloudMode;select.setAttribute('aria-busy',String(!!mode));select.title=mode?tr(`正在准备 ${next}，当前画面保持 ${active}`,`Preparing ${next} · Keeping ${active} visible`):detail;}
 if(!diagnostics.ready)return;
 const el=$('pipelineState');if(el){
  el.hidden=!mode&&!error;el.textContent=error?tr(`云模式切换失败，保留 ${active} · ${detail}`,`Cloud mode switch failed · Keeping ${active} · ${detail}`):mode?tr(`正在编译 ${next} 云模式 · 保留 ${active} `,`Compiling ${next} cloud mode · Keeping ${active} `):'';el.setAttribute('role','status');el.setAttribute('aria-live','polite');
  if(mode){const cancel=document.createElement('button');cancel.type='button';cancel.textContent=tr('取消切换','Cancel switch');cancel.onclick=()=>setCloudMode(state.cloudMode);el.append(cancel);}
 }
}
function commitCloudMode(mode,entry){
 if(entry){program=entry.program;uniforms=entry.uniforms;}
 const changed=state.cloudMode!==mode;state.cloudMode=mode;diagnostics.networkRequired=mode==='satellite';saveCloudMode();
 diagnostics.weather=mode==='ifs'?(forecastActive?'model-forecast':'loading-forecast'):(liveActive?'satellite-observation':'loading-observations');
 if(mode==='ifs'&&changed)Promise.resolve(window.earthClouds?.setOverlay(false)).catch(error=>{diagnostics.cloudPropertyError=String(error);});
 syncCloudUpdates();window.earthForecast?.updateDisplay();requestDraw();
}
function prepareModeProgram(mode){
 if(modePrograms.has(mode))return Promise.resolve(modePrograms.get(mode));
 if(modeCompilations.has(mode))return modeCompilations.get(mode);
 const pending=(async()=>{
  const target=await createMainProgram(window.EARTH_SHADERS.vertex,window.EARTH_SHADERS.fragmentForMode(mode),'mode-'+mode);
  let success=false;
  try{
   if(contextLost||gl.isContextLost()||diagnostics.startup.resourcesReleased)throw localError(Error,'云模式 GPU 上下文不可用','GPU context unavailable for the cloud mode');
   const locations=mainProgramUniforms(target);initializeMainSamplers(target,locations);
   const entry={program:target,uniforms:locations};modePrograms.set(mode,entry);success=true;return entry;
  }finally{if(!success)cleanupStartupResource(()=>gl.deleteProgram(target));}
 })();
 modeCompilations.set(mode,pending);pending.then(()=>modeCompilations.delete(mode),()=>modeCompilations.delete(mode));return pending;
}
function setCloudMode(mode){mode='ifs'; // v0.0.52：云源固定 IFS
 
 if(!['ifs','satellite'].includes(mode))return false;
 const changed=state.cloudMode!==mode,request=++cloudModeRequest;desiredCloudMode=mode;diagnostics.cloudModeError='';
 if(!changed){showCloudModeProgress(null);cloudModeWait=Promise.resolve(false);return false;}
 // 编译开始前可直接选择启动模式；锁定后 state 只表示已安装的程序。
 if(startupCloudMode===null){commitCloudMode(mode);showCloudModeProgress(null);cloudModeWait=Promise.resolve(true);return true;}
 showCloudModeProgress(mode);
 cloudModeWait=(async()=>{
  try{
   if(!diagnostics.ready)await window.earthReady;
   if(request!==cloudModeRequest||desiredCloudMode!==mode)return false;
   showCloudModeProgress(mode);
   const entry=await prepareModeProgram(mode);
   if(request!==cloudModeRequest||desiredCloudMode!==mode)return false;
   if(contextLost||gl.isContextLost())throw localError(Error,'云模式 GPU 上下文不可用','GPU context unavailable for the cloud mode');
   commitCloudMode(mode,entry);showCloudModeProgress(null);return true;
  }catch(error){
   if(request===cloudModeRequest){desiredCloudMode=state.cloudMode;diagnostics.cloudModeError=String(error.message||error);showCloudModeProgress(null,error);}
   return false;
  }
 })();return changed;
}
function setForecastSource(source){
 if(!window.EarthCloudSources.sources.includes(source))return false;
 const changed=state.forecastSource!==source;if(!changed)return false;
 state.forecastSource=source;forecastSourceDirty=forecastSourceDirty||!!forecastActive;
 // Never draw old-source optical depth with a newly selected phase profile.
 if(forecastSourceDirty)forecastActive=false;
 saveCloudMode();sync();requestDraw();window.earthForecast?.updateDisplay();return true;
}
function flushForecastSource(){
 if(!forecastSourceDirty||!forecastRawPixels||!forecastRawWater)return;
 try{const next=createForecastTexture(forecastRawPixels,forecastGrid.width,forecastGrid.height),old=forecastTexture;forecastTexture=next;forecastRevision++;forecastActive=true;forecastSourceDirty=false;forecastTextureSource=state.forecastSource;if(old)gl.deleteTexture(old);diagnostics.forecastError=null;updateForecastSourceDiagnostics();window.earthForecast?.setRenderingError?.('');}
 catch(error){diagnostics.forecastError=String(error.message||error);state.forecastSource=forecastTextureSource;window.dispatchEvent(new Event('earth-source-restored'));forecastSourceDirty=false;forecastActive=!!forecastTexture;sync();saveCloudMode();window.earthForecast?.setRenderingError?.(diagnostics.forecastError);}
}
function setForecastLayer(layer){
 if(!forecastLayers.includes(layer))return false;
 const changed=state.forecastLayer!==layer;state.forecastLayer=layer;saveCloudMode();window.earthForecast?.updateDisplay();requestDraw();return changed;
}
for(const key of ['rotate','realSun','liveCloud','historicalFill'])$(key).addEventListener('click',()=>{setSwitch(key,!state[key]);if(key==='liveCloud')syncCloudUpdates();window.earthClouds?.updateDisplay();window.earthForecast?.updateDisplay();draw();});
for(const key of ['moonVisible','eclipseShadow'])$(key)?.addEventListener('click',()=>{setSwitch(key,!state[key]);requestDraw();});
for(const [id,mode] of [['viewEarth','earth'],['viewMoon','moon'],['viewSystem','system']])$(id)?.addEventListener('click',()=>setView(mode));
addEventListener('earth-time-change',()=>{clock();requestDraw();});
const refreshButton=$('refreshClouds');
let manualRefresh=false;
const showEvent=(zh,en)=>window.EarthEventFeed?.push(zh,en);
const feedNames={clocks:['城市天气','City weather'],earthquakes:['地震','Earthquakes'],volcanoes:['火山','Volcanoes'],aircraft:['飞机','Aircraft'],airports:['机场','Airports'],storms:['风暴','Storms'],fires:['火点','Fires'],stations:['空间站','Space stations']};
async function refreshEnabledSources(){
 if(manualRefresh||hostPaused||document.hidden||!diagnostics.ready)return;
 manualRefresh=true;refreshButton.disabled=true;refreshButton.setAttribute('aria-busy','true');
 const forecast=window.earthForecast;
 const release=forecast?.holdAutoRefresh?.();
 const before=async()=>{
  showEvent('正在检查 IFS 云图','Checking IFS clouds');
  const changed=await forecast?.refresh(true);
  const status=forecast?.lastCheckResult;
  if(status==='failed')showEvent('IFS 云图更新失败；保留现有数据','IFS update failed; existing data retained');
  else if(status==='interrupted'||document.hidden||hostPaused)showEvent('IFS 云图检查已中断','IFS check interrupted');
  else if(status==='staged')showEvent('IFS 云图已下载，等待应用','IFS forecast downloaded; waiting to apply');
  else if(changed||status==='updated')showEvent('IFS 云图已更新','IFS clouds updated');
  else if(status==='no-new-frame')showEvent('IFS 暂无新预报','No new IFS forecast');
 };
 try{
  if(!window.EarthPoi?.refreshEnabled){await before();return;}
  const batch=await window.EarthPoi.refreshEnabled(({id,status})=>{
   const [zh,en]=feedNames[id]??[id,id];
   if(status==='updated')showEvent(`${zh}已更新`,`${en} updated`);
   else if(status==='failed')showEvent(`${zh}更新失败`,`${en} update failed`);
  },{before});
  showEvent(batch.status==='interrupted'?'更新已中断':'更新检查结束',batch.status==='interrupted'?'Refresh interrupted':'Refresh checks finished');
 }catch(error){diagnostics.cloudPropertyError=String(error);showEvent('更新检查失败','Refresh check failed');}
 finally{release?.(); manualRefresh=false; refreshButton.disabled=false;refreshButton.removeAttribute('aria-busy');}
}
refreshButton.onclick=refreshEnabledSources;
$('quality').addEventListener('change',e=>{state.quality=e.target.value;resizeNeeded=true;draw();});
$('presets').addEventListener('click',e=>{const b=e.target.closest('[data-preset]');if(b)preset(b.dataset.preset);});
function syncCollapse(){const collapsed=$('panel').classList.contains('collapsed'),button=$('collapse');button.textContent=collapsed?'+':'−';button.setAttribute('aria-expanded',String(!collapsed));button.title=collapsed?tr('展开面板','Expand panel'):tr('收起面板','Collapse panel');button.setAttribute('aria-label',button.title);}
$('collapse').onclick=()=>{$('panel').classList.toggle('collapsed');syncCollapse();};
function updateSourceStatus(){
 const status=$('currentDataStatus');
 const waiting=tr('等待数据','Waiting for data');
 const format=value=>value?new Date(value).toLocaleString(locale(),{hourCycle:'h23'}):waiting;
 const lines=[];
 if(state.cloudMode==='ifs'){
  const forecast=diagnostics.forecast;
  if(forecast){
   lines.push(`IFS · ${tr('有效','Valid')} ${format(forecast.validUTC)} · ${tr('上次检查','Last check')} ${format(forecast.checkedAt)}${forecast.stale?tr(' · 帧已过期',' · Forecast expired'):''}${forecast.error?tr(' · 更新失败',' · Update failed'):''}`);
  }
 }else{
  const base=window.earthCloudBase?.metadata;
  if(base)lines.push(`${tr('卫星底层','Satellite base layer')} · ${base.source||'MUMI'} · ${tr('产品','Product time')} ${format(base.observedAt)} · ${tr('获取','Retrieved')} ${format(base.retrievedAt)}`);
  const stream=diagnostics.cloudStream;
  if(stream?.source!=='legacy'&&stream?.observedTimes?.length)lines.push(`Himawari · ${tr('产品','Product time')} ${format(stream.observedTimes.at(-1))}${stream.lastError?tr(' · 部分更新失败',' · Partial update failure'):''}`);
 }
 const snapshot=tr('随包快照','Bundled snapshot'),online=tr('在线','Online');
 const sw=window.EarthSWPC.status(),wind=window.EarthWind.status(),aero=window.EarthAerosol.diagnostics();
 if(sw.enabled){
  lines.push(`${tr('极光预报','Aurora forecast')} · ${sw.source==='network'?online:snapshot} · ${format(sw.time)}${sw.stale?tr(' · 过期',' · Stale'):''}`);
  lines.push(`Kp ${sw.kp} · ${format(sw.kpTime)} · ${tr('太阳风','Solar wind')} ${sw.speed} km/s · ${format(sw.speedTime)} · Bz ${sw.bz} nT · ${format(sw.bzTime)}`);
 }
 if(wind.mode!=='off')lines.push(`${tr('10 米风','10 m wind')} · ${wind.online?online:snapshot} · ${format(wind.time)}`);
 if(aero.enabled)lines.push(`${tr('气溶胶和沙尘','Aerosol and dust')} · ${aero.origin==='bundled'?snapshot:online} · ${format(aero.time)}${aero.stale?tr(' · 过期',' · Stale'):''}`);
 if(state.spaceSatellites)for(const g of window.SpaceOrbits.diagnostics().groups)if(g.enabled)lines.push(`TLE · ${g.id} · ${g.origin==='online'?online:snapshot} · ${format(g.epoch)}`);
 for(const layer of Object.values(window.EarthPoi?.layerStatus()||{})){
  if(!layer.enabled||!layer.updatedAt&&!layer.error&&!layer.pending)continue;
  const seconds=layer.intervalMs/1000;
  const interval=seconds<60?`${seconds} ${tr('秒','s')}`:seconds<3600?`${seconds/60} ${tr('分钟','min')}`:`${seconds/3600} ${tr('小时','h')}`;
  const condition=layer.error?tr(' · 更新失败',' · Update failed'):layer.cached?tr(' · 含缓存',' · Includes cached data'):layer.pending?tr(' · 正在检查',' · Checking'):'';
  lines.push(`${layer.source} · ${interval} · ${tr('上次成功','Last successful update')} ${format(layer.updatedAt)}${condition}`);
 }
 if(hostPaused||document.hidden)lines.push(tr('当前在线检查已暂停','Online checks are paused'));
 status.textContent=lines.join('\n')||waiting;
}
$('sources').onclick=()=>{updateSourceStatus();$('sourceDialog').showModal();};$('closeSources').onclick=()=>$('sourceDialog').close();
$('inspectClouds').onclick=()=>state.cloudMode==='ifs'?window.earthForecast?.open():window.earthCloudInspector?.open();
let pointer=null,wheelTimer=null,interactionRasterActive=false;
const interactionWaiters=new Set();
function isInteracting(){return pointer!==null||wheelTimer!==null;}
function syncInteractionRaster(){const active=isInteracting();if(active===interactionRasterActive)return;interactionRasterActive=active;diagnostics.interactionRaster.active=active;diagnostics.interactionRaster.transitions++;resizeNeeded=true;requestDraw();}
function whenInteractionIdle(signal){
 if(!isInteracting()||signal?.aborted)return Promise.resolve();
 return new Promise(resolve=>{const finish=()=>{interactionWaiters.delete(finish);signal?.removeEventListener('abort',finish);resolve();};interactionWaiters.add(finish);signal?.addEventListener('abort',finish,{once:true});});
}
function interactionEnded(notify=true){syncInteractionRaster();if(isInteracting())return;if(notify)dispatchEvent(new Event('earth-interaction-end'));for(const resolve of [...interactionWaiters])resolve();}
function clearInteraction(notify=false){
 const captured=pointer;pointer=null;if(wheelTimer!==null)clearTimeout(wheelTimer);wheelTimer=null;
 if(captured)try{const canvas=$('space');if(canvas.hasPointerCapture(captured.id))canvas.releasePointerCapture(captured.id);}catch{}
 interactionEnded(notify);
}
function resetFrameClock(){effects?.resetMotion();lastTime=null;lastDraw=null;lastActualDraw=null;frames=meterMs=meterIntervals=lastMeter=0;}
let cameraHomeTween=null;
function cameraControlStatus(){
 const mode=window.EarthPoiTour?.mode||'idle';
 const idle=mode==='idle'&&state.viewMode==='earth';
 const ready=!!diagnostics.ready&&!contextLost&&!hostPaused&&!userPaused&&!document.hidden;
 const free=ready&&idle&&!pointer&&!wheelTimer&&!cameraHomeTween;
 const lon=Number.isFinite(hostCamera.initialLon)?hostCamera.initialLon:140.7;
 const lat=Number.isFinite(hostCamera.initialLat)?hostCamera.initialLat:0;
 const targetYaw=(lon-90)*Math.PI/180,targetPitch=-lat*Math.PI/180;
 const deltaYaw=Math.atan2(Math.sin(targetYaw-state.yaw),Math.cos(targetYaw-state.yaw));
 return {canRotate:free,rotating:ready&&idle&&state.rotate,canHome:free&&!state.rotate&&(Math.abs(deltaYaw)>1e-5||Math.abs(targetPitch-state.pitch)>1e-5),homeBusy:!!cameraHomeTween,mode,targetYaw,targetPitch,deltaYaw};
}
function toggleCameraRotation(){
 const s=cameraControlStatus();if(!s.canRotate)return false;
 setSwitch('rotate',!state.rotate);sync();requestDraw();return true;
}
function returnInitialCamera(){
 const s=cameraControlStatus();if(!s.canHome)return false;
 cameraHomeTween={at:performance.now(),yaw:state.yaw,pitch:state.pitch,delta:s.deltaYaw,targetPitch:s.targetPitch};
 effects?.resetMotion();requestDraw();return true;
}
function updateCameraHome(now){
 if(!cameraHomeTween)return;
 if(state.rotate||(window.EarthPoiTour?.mode||'idle')!=='idle'){cameraHomeTween=null;return;}
 const h=cameraHomeTween,k=Math.max(0,Math.min(1,(now-h.at)/650)),ease=k*k*(3-2*k);
 state.yaw=h.yaw+h.delta*ease;state.pitch=h.pitch+(h.targetPitch-h.pitch)*ease;
 requestDraw();if(k>=1)cameraHomeTween=null;
}
window.EarthCameraControls=Object.freeze({status:cameraControlStatus,toggleRotation:toggleCameraRotation,home:returnInitialCamera});
$('space').addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0||pointer||hostPaused||document.hidden||contextLost)return;cameraHomeTween=null;pointer={x:e.clientX,y:e.clientY,id:e.pointerId};try{e.currentTarget.setPointerCapture(e.pointerId);}catch{clearInteraction();return;}syncInteractionRaster();});
$('space').addEventListener('pointermove',e=>{if(!pointer||pointer.id!==e.pointerId||!e.isPrimary)return;if(window.EarthPoiTour&&window.EarthPoiTour.mode!=='idle'){const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;pointer.x=e.clientX;pointer.y=e.clientY;window.EarthPoiTour.look?.(dx,dy);return;}if((e.clientX!==pointer.x||e.clientY!==pointer.y)&&state.rotate){setSwitch('rotate',false);}
 if(state.viewMode==='system'){state.systemYaw-=(e.clientX-pointer.x)*.006;state.systemPitch=Math.max(-1.45,Math.min(1.45,state.systemPitch+(e.clientY-pointer.y)*.006));pointer.x=e.clientX;pointer.y=e.clientY;requestDraw();return;}{const rr=state.camRoll*rollWeight*Math.PI/180,c=Math.cos(rr),s=Math.sin(rr),dx=e.clientX-pointer.x,dy=e.clientY-pointer.y,sx=dx*c+dy*s,sy=dy*c-dx*s;
// v0.2.1：屏幕位移逆旋转回未滚转坐标系（v0.2.0 符号相反导致方向不一致）。
state.yaw-=sx*.005;state.pitch=Math.max(-1.3,Math.min(1.3,state.pitch-sy*.004));}pointer.x=e.clientX;pointer.y=e.clientY;requestDraw();});
for(const event of ['pointerup','pointercancel','lostpointercapture'])$('space').addEventListener(event,e=>{if(!pointer||pointer.id!==e.pointerId)return;pointer=null;interactionEnded();});
$('space').addEventListener('wheel',e=>{e.preventDefault();if(hostPaused||document.hidden||contextLost)return;if(wheelTimer!==null)clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>{wheelTimer=null;interactionEnded();},140);syncInteractionRaster();if(state.viewMode==='earth'){
 const height=Math.max(10,Math.min(1000000,(state.zoom-1)*earthRadiusKm*Math.exp(Math.max(-2,Math.min(2,e.deltaY*.001)))));
 state.zoom=1+height/earthRadiusKm;
}else state.moonZoom=Math.max(1.55,Math.min(12,state.moonZoom+e.deltaY*.0015));
requestDraw();},{passive:false});
addEventListener('resize',()=>{resizeNeeded=true;});
addEventListener('blur',()=>{clearInteraction();resetFrameClock();});
addEventListener('pagehide',()=>{clearInteraction();resetFrameClock();});
addEventListener('visibilitychange',()=>{resetFrameClock();if(document.hidden)clearInteraction();else requestDraw();syncCloudUpdates();});
$('space').addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;cloudModeRequest++;desiredCloudMode=state.cloudMode;modePrograms.clear();showCloudModeProgress(null);clearInteraction();resetFrameClock();renderTopStatus();});
$('space').addEventListener('webglcontextrestored',()=>{location.reload();});
let hostSeason = 'auto';
let hostHimawariOverlay = false;
window.wallpaperPropertyListener={
 applyUserProperties(properties){
  properties=window.earthAliasProps?window.earthAliasProps(properties):properties;
  if(typeof properties.language?.value==='string')setLanguage(properties.language.value);
  // v0.0.52：视角固定地球近景、云源固定 IFS、验收视图移除（见 DEPRECATIONS.md）。
  properties={...properties};
  if(properties.viewMode)properties.viewMode={...properties.viewMode,value:'earth'};
  if(properties.cloudMode)properties.cloudMode={...properties.cloudMode,value:'ifs'};
  delete properties.debugView;
  if(typeof properties.hdr?.value==='boolean')state.hdr=properties.hdr.value;
  const peak=boundedNumber(properties.hdrPeakNits?.value,220,10000);
  if(peak!==undefined)state.hdrPeakNits=peak;
  const stars=boundedNumber(properties.starBrightness?.value,0,12);
  if(stars!==undefined)state.starBrightness=stars;
  if(typeof properties.eventFeed?.value==='boolean')window.EarthEventFeed?.setEnabled(properties.eventFeed.value);
  for(const [key,css] of [['safeTop','--safe-t'],['safeRight','--safe-r'],['safeBottom','--safe-b'],['safeLeft','--safe-l']]){const v=Number(properties[key]?.value);if(properties[key]&&Number.isFinite(v))document.documentElement.style.setProperty(css,Math.max(0,Math.min(4000,v))+'px');}
  if(typeof properties.poiEnabled?.value==='boolean')state.poiEnabled=properties.poiEnabled.value;
  for(const key of ['spaceSatellites','auroraReal','aerosolEnabled','auroraEnabled'])if(typeof properties[key]?.value==='boolean')state[key]=properties[key].value;
  if(['off','particles','both','flow'].includes(properties.windMode?.value))state.windMode=properties.windMode.value;
  for(const key of ['cloudFlowSpeed','cloudFlowAmplitude']){
   const n=properties[key]?.value;
   if(Number.isFinite(n))state[key]=Math.max(0,Math.min(key==='cloudFlowSpeed'?4:2.5,n));
  }
  window.EarthWind?.apply(properties);window.EarthAerosol?.apply(properties);
  syncEnvPause();window.EarthPoi?.apply(properties);
  window.EarthPoiTour?.apply(properties);
  const theme=properties.themeColor?.value;
  if(typeof theme==='string'){const c=theme.trim().split(/\s+/).map(Number);if(c.length>=3&&c.slice(0,3).every(Number.isFinite)){const hex='#'+c.slice(0,3).map(v=>Math.round(Math.max(0,Math.min(1,v))*255).toString(16).padStart(2,'0')).join('');document.documentElement.style.setProperty('--accent',hex);}}
  const lensValue=properties.sunLens?.value;
  if(typeof lensValue==='number'&&Number.isFinite(lensValue))state.sunLens=Math.max(0,Math.min(2,lensValue));
  const interval=String(properties.ifsUpdateInterval?.value??'');
  if(['3','6','12','24','startup','off'].includes(interval)){
   state.ifsUpdateInterval=interval;
   window.earthForecast?.setUpdateInterval(interval);
  }else if(typeof properties.ifsAutoUpdate?.value==='boolean'){
   state.ifsAutoUpdate=properties.ifsAutoUpdate.value;
   window.earthForecast?.setAutoUpdate(state.ifsAutoUpdate);
  }
  const fov=boundedNumber(properties.cameraFovDeg?.value,1,150);
  if(fov!==undefined){hostCamera.fov=fov;if(!window.EarthPoiTour||window.EarthPoiTour.mode==='idle')state.cameraFovDeg=fov;}
  const altitude=boundedNumber(properties.cameraAltitudeKm?.value,10,1000000);
  if(altitude!==undefined){hostCamera.altitudeKm=altitude;if(!window.EarthPoiTour||window.EarthPoiTour.mode==='idle')state.zoom=1+altitude/earthRadiusKm;}
  if(typeof properties.physicalLighting?.value==='boolean')setPhysicalLighting(properties.physicalLighting.value);
   if(typeof properties.artisticVisuals?.value==='boolean')setArtisticVisuals(properties.artisticVisuals.value);else if(typeof properties.physicalScale?.value==='boolean')setArtisticVisuals(!properties.physicalScale.value);
   if(typeof properties.airglowEnabled?.value==='boolean')state.airglowEnabled=properties.airglowEnabled.value;
   for(const [key,[lo,hi]] of Object.entries(window.EarthLightControls.ranges)){const n=boundedNumber(properties[key]?.value,lo,hi);if(n!==undefined)state[key]=n;}
   for(const [key,lo,hi] of [['airglowHeightKm',60,9500],['airglowThicknessKm',1,60],['airglowIntensity',0,5],['airglowAmberMix',0,1],['exposureCompensation',-8,8],['exposureAdaptation',.1,8],['exposureDayEV',-20,4],['exposureNightEV',-12,12],['airglowAmberGain',0,4],['airglowGreenGain',0,4],['airglowRedGain',0,4],['airglowLimbFocus',0,1],['milkyWayBrightness',0,4]]){const n=boundedNumber(properties[key]?.value,lo,hi);if(n!==undefined)state[key]=n;}
  // v0.2.1：极光倍数、音频灵敏度、Bloom/CA 后期。
  {const n=boundedNumber(properties.auroraStrength?.value,0,5);if(n!==undefined)state.auroraStrength=n;}
  {const n=boundedNumber(properties.auroraHeight?.value,.3,12);if(n!==undefined)state.auroraHeight=n;}
  {const n=boundedNumber(properties.auroraAudioBright?.value,0,2);if(n!==undefined)state.auroraAudioBright=n;}
  {const n=boundedNumber(properties.auroraAudioLift?.value,0,2);if(n!==undefined)state.auroraAudioLift=n;}
  for(const [key,min,max] of [["auroraGreen",0,3],["auroraRed",0,5],["auroraViolet",0,4],["auroraRays",0,2],["auroraWidth",0.3,4],["auroraNight",0,3],["auroraBurst",0,3],["auroraCloudGlow",0,4],["motionBlurStrength",0,1.5]]){const n=boundedNumber(properties[key]?.value,min,max);if(n!==undefined)state[key]=n;}
  if(['low','medium','high'].includes(properties.auroraQuality?.value))state.auroraQuality=properties.auroraQuality.value;
  if(typeof properties.auroraCloudLight?.value==='boolean')state.auroraCloudLight=properties.auroraCloudLight.value;
  {const n=boundedNumber(properties.audioSensitivity?.value,0,5);if(n!==undefined){state.audioSensitivity=n;window.EarthMedia?.setSensitivity?.(n);}}
  {const n=boundedNumber(properties.bloomStrength?.value,0,2);if(n!==undefined)state.bloomStrength=n;}
  {const n=boundedNumber(properties.bloomRadius?.value,1,40);if(n!==undefined)state.bloomRadius=n;}
  {const n=boundedNumber(properties.caStrength?.value,0,8);if(n!==undefined)state.caStrength=n;}
  if(typeof properties.signalCaptureVisible?.value==='boolean')window.EarthSignal?.setVisible?.(properties.signalCaptureVisible.value);
  {const n=boundedNumber(properties.uiBloomStrength?.value,0,2);if(n!==undefined)state.uiBloomStrength=n;}
  {const n=boundedNumber(properties.uiBloomRadius?.value,1,20);if(n!==undefined)state.uiBloomRadius=n;}
  {const n=boundedNumber(properties.uiCaStrength?.value,0,6);if(n!==undefined)state.uiCaStrength=n;}
  for(const key of ['bloomEnabled','caEnabled','uiBloomEnabled','uiCaEnabled','uiAdditive','webcamPost'])if(typeof properties[key]?.value==='boolean')state[key]=properties[key].value;
  window.EarthPost?.apply?.(state);
  for(const key of ['moonlightEnabled','motionBlurEnabled','auroraEnabled','auroraAudioReactive']){
   if(typeof properties[key]?.value==='boolean')state[key]=properties[key].value;
  }
  if(typeof properties.mediaStatusVisible?.value==='boolean')window.EarthMedia?.setVisible?.(properties.mediaStatusVisible.value);
  const fill=boundedNumber(properties.darkSideFill?.value,0,1);
  if(fill!==undefined)state.darkSideFill=fill;
  {const q=String(properties.textureQualitySeason?.value??'');if(['2048','4096','8192'].includes(q)&&q!==state.textureQualitySeason){state.textureQualitySeason=q;if(diagnostics.surfaceReady)window.earthSeason?.reload?.().catch(error=>{diagnostics.seasonPropertyError=String(error);});}}
  {const q=String(properties.textureQualityNight?.value??'');if(['2048','4096','8192'].includes(q)&&q!==state.textureQualityNight){state.textureQualityNight=q;if(diagnostics.surfaceReady)reloadNightTexture().catch(error=>{diagnostics.nightTextureError=String(error);});}}
  if(typeof properties.lightningEnabled?.value==='boolean')state.lightningEnabled=properties.lightningEnabled.value;
  {const n=boundedNumber(properties.lightningGain?.value,0,4);if(n!==undefined)state.lightningGain=n;}
  {const n=boundedNumber(properties.lightningRadius?.value,10,200);if(n!==undefined)state.lightningRadius=n;}
  window.EarthLightning?.configure({enabled:state.lightningEnabled,poiEnabled:state.poiEnabled});requestDraw();
  if(['daylight','balanced','night'].includes(properties.exposurePreset?.value))state.exposurePreset=properties.exposurePreset.value;
  // v0.1.8：初始经纬度只在载入或该设置本身被修改时定位，不作为巡航/聚焦退出的回位目标。
  const lon=boundedNumber((properties.initialLongitude??properties.cameraLongitude)?.value,-180,180),lat=boundedNumber((properties.initialLatitude??properties.cameraLatitude)?.value,-74,74);
  const idleCam=!window.EarthPoiTour||window.EarthPoiTour.mode==='idle';
  let moved=false;
  if(lon!==undefined&&lon!==hostCamera.initialLon){hostCamera.initialLon=lon;if(idleCam){state.yaw=(lon-90)*Math.PI/180;moved=true;}}
  if(lat!==undefined&&lat!==hostCamera.initialLat){hostCamera.initialLat=lat;if(idleCam){state.pitch=-lat*Math.PI/180;moved=true;}}
  if(moved)effects?.resetMotion();
  const rollDeg=boundedNumber(properties.cameraRollDeg?.value,-180,180);
  if(rollDeg!==undefined){state.camRoll=rollDeg;requestDraw();}
  const legacyExposure=boundedNumber(properties.exposure?.value,.001,1000);
  if(legacyExposure!==undefined){state.exposure=legacyExposure;}
  for(const key of ['exposureDay','exposureNight']){
   const value=boundedNumber(properties[key]?.value,.001,1000);
   if(value!==undefined)state[key]=value;
   else if(!properties[key]&&legacyExposure!==undefined)state[key]=legacyExposure;
  }
  if(['off','fps','ms'].includes(properties.perfDisplay?.value)){
   state.perfDisplay=properties.perfDisplay.value;
   const output=$('perfDisplay');
   if(output)output.textContent='—';
  }
  if(typeof properties.surfaceDetail?.value==='boolean'){state.surfaceDetail=properties.surfaceDetail.value;requestDraw();}
  if(['1','0.5','0.25'].includes(String(properties.volumeResolution?.value)))state.volumeResolution=String(properties.volumeResolution.value);
  if(typeof properties.cloudShadowCacheEnabled?.value==='boolean')state.cloudShadowCacheEnabled=properties.cloudShadowCacheEnabled.value;
  const rotationSpeed=boundedNumber(properties.rotationSpeed?.value,.05,10);
  if(rotationSpeed!==undefined)state.rotationSpeed=rotationSpeed;
  const requestedScale=boundedNumber(properties.renderScale?.value,0,1);
  if(requestedScale!==undefined){state.renderScale=requestedScale===0?0:Math.max(.25,requestedScale);resizeNeeded=true;}
  for(const [key,max] of [['cloudSteps',48],['atmosphereSteps',48],['cloudSunSteps',24]]){
   const steps=boundedNumber(properties[key]?.value,0,max);
   if(Number.isInteger(steps))state[key]=steps;
  }
  if(properties.cloudMode)setCloudMode(properties.cloudMode.value);
  if(properties.forecastLayer)setForecastLayer(properties.forecastLayer.value);
  if(properties.cloudSource)setForecastSource(properties.cloudSource.value);
   if(['low','medium','high'].includes(properties.quality?.value) && state.quality!==properties.quality.value){
    state.quality=properties.quality.value;
    resizeNeeded=true;
   }
   if(['auto','spring','summer','autumn','winter'].includes(properties.season?.value)){
    hostSeason=properties.season.value;
    window.earthSeason?.setMode(hostSeason).catch(error=>{diagnostics.seasonPropertyError=String(error);});
   }
  for(const key of ['density','densityLiquid','densityIce',...layerDensityKeys])if(properties[key])setCloudMultiplier(key,properties[key].value);
  if(layerDensityKeys.some(key=>properties[key]))saveLayerDensities();
  for(const key of ['city','uplight','scatter','sun'])if(properties[key]){const value=Number(properties[key].value);const el=$(key);if(Number.isFinite(value))state[key]=Math.max(Number(el.min),Math.min(Number(el.max),value));}
  for(const key of ['rotate','realSun','liveCloud','historicalFill','moonVisible','eclipseShadow'])if(properties[key])setSwitch(key,properties[key].value);
  if(properties.viewMode&&['earth','moon','system'].includes(properties.viewMode.value))state.viewMode=properties.viewMode.value;
  if(!properties.realSun&&typeof properties.astronomyMode?.value==='boolean')setSwitch('realSun',properties.astronomyMode.value);
  if(properties.fixedTime||properties.timeRate){
   try{
    const astronomy=window.earthAstronomy,hasTime=!!properties.fixedTime,fixedTime=hasTime?String(properties.fixedTime.value??'').trim():null;
    const applyRate=fixedTime!==''&&(hasTime||astronomy.mode==='manual');
    const rate=properties.timeRate?Number(properties.timeRate.value):0;
    if(applyRate&&properties.timeRate&&((typeof properties.timeRate.value==='string'&&!properties.timeRate.value.trim())||!Number.isFinite(rate)||Math.abs(rate)>86400))throw localError(RangeError,'宿主天文播放倍率必须是 −86400 至 86400 的有限数字。','Wallpaper Engine playback speed must be a finite number from −86400 to 86400.');
    if(hasTime){if(fixedTime==='')astronomy.resetNow();else{astronomy.setTime(/(?:Z|[+-]\d{2}:\d{2})$/i.test(fixedTime)?fixedTime:fixedTime+'Z');astronomy.setRate(rate);}}
    else if(properties.timeRate&&astronomy.mode==='manual')astronomy.setRate(rate);
    astronomyPropertyFailure=null;diagnostics.astronomyPropertyError='';
   }catch(error){astronomyPropertyFailure=error;diagnostics.astronomyPropertyError=String(error.message||error);renderTopStatus();}
  }
  for(const [key,[min,max]] of Object.entries(materialRanges)){const value=properties[key]?.value;if(typeof value==='number'&&Number.isFinite(value))state[key]=Math.max(min,Math.min(max,value));}
  if(typeof properties.cloudAtmosShadow?.value==='boolean')setSwitch('cloudAtmosShadow',properties.cloudAtmosShadow.value);

  if(properties.debugView){const value=Number(properties.debugView.value);if(Number.isInteger(value)&&value>=0&&value<=5)state.debug=value;}
  if(properties.cloudAtmosShadow||properties.uplight||properties.materialModel||Object.keys(materialRanges).some(key=>properties[key]))saveMaterial();
  if(properties.clean)state.clean=!!properties.clean.value;
  for(const key of Object.keys(heightRanges))if(properties[key])setHeight(key,properties[key].value);
  if(Object.keys(heightRanges).some(key=>properties[key]))saveHeights();
  if(properties.himawariChannel)Promise.resolve(window.earthClouds?.setChannel?.(String(properties.himawariChannel.value))).catch(error=>{diagnostics.cloudPropertyError=String(error);});
  if(typeof properties.himawariOverlay?.value==='boolean') hostHimawariOverlay=properties.himawariOverlay.value;
  if(properties.himawariOverlay||properties.cloudMode||properties.liveCloud){
   const overlayRequest=++hostOverlayRequest,modeRequest=cloudModeRequest,waiting=desiredCloudMode!==state.cloudMode;
   Promise.resolve(waiting?cloudModeWait:true).then(success=>{
    if(!success||overlayRequest!==hostOverlayRequest||modeRequest!==cloudModeRequest||contextLost)return;
    return window.earthClouds?.setOverlay?.(state.cloudMode==='satellite'&&state.liveCloud&&hostHimawariOverlay);
   }).catch(error=>{diagnostics.cloudPropertyError=String(error);});
  }
  for(const sourceId of ['himawari-vis','himawari-ir','mumi']){
   const property=properties['cloudThreshold_'+sourceId.replaceAll('-','_')];if(property&&Number.isFinite(Number(property.value)))window.earthClouds?.setThreshold?.(Math.max(0,Math.min(1,Number(property.value))),{sourceId});
  }
  // 旧属性仅作用于当前选择来源，不覆盖其余八个独立阈值。
  if(properties.cloudthreshold&&Number.isFinite(Number(properties.cloudthreshold.value)))window.earthClouds?.setThreshold?.(Math.max(0,Math.min(1,Number(properties.cloudthreshold.value))));
  sync();syncCloudUpdates();window.earthClouds?.updateDisplay();window.earthForecast?.updateDisplay();requestDraw();
 },
 applyGeneralProperties(properties){if(properties.fps)fpsLimit=Math.max(1,Math.min(60,Number(properties.fps)||30));diagnostics.fpsLimit=fpsLimit;},
 setPaused(value){hostPaused=!!value;diagnostics.hostPaused=hostPaused;window.EarthPoi?.setPaused(hostPaused);syncEnvPause();syncCloudUpdates();resetFrameClock();if(hostPaused)clearInteraction();else requestDraw();}
};
const cloudFamilies=['fci','himawari','goes-east','goes-west'];
let cloudComposite=null;
let cloudThresholds=Object.fromEntries(['himawari-vis','himawari-ir','mumi'].map(key=>[key,.18]));
const compositeDiagnostics={size:null,format:'RG8 premultiplied signal/coverage',updates:0,dirty:false,lastError:null,base:false,hd:false};
function initCloudComposite(){
 const max=gl.getParameter(gl.MAX_TEXTURE_SIZE),width=Math.min(8192,2**Math.floor(Math.log2(max))),height=width/2;
 const compositeProgram=polarProgram(EARTH_SHADERS.cloudComposite),fb=gl.createFramebuffer();
 const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE4);const previous=gl.getParameter(gl.TEXTURE_BINDING_2D);
 const targets=[];
 try{if(!fb)throw Error('无法创建Himawari合成帧缓冲');for(let i=0;i<2;i++){
  const texture=gl.createTexture();if(!texture)throw Error('无法创建Himawari合成纹理');targets.push(texture);gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texStorage2D(gl.TEXTURE_2D,Math.floor(Math.log2(width))+1,gl.RG8,width,height);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 }
 const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('云合成目标分配失败 / WebGL '+error);
 cloudComposite={program:compositeProgram,fb,width,height,front:targets[0],back:targets[1]};compositeDiagnostics.size=[width,height];
 }catch(error){for(const texture of targets)gl.deleteTexture(texture);gl.deleteFramebuffer(fb);throw error;}
 finally{gl.bindTexture(gl.TEXTURE_2D,previous);gl.activeTexture(active);}
 rebuildCloudComposite();
}
function rebuildCloudComposite(base=cloudTexture,page=cloudAtlas?.page,hasHD=!!cloudAtlas?.active){
 if(!cloudComposite||contextLost||gl.isContextLost())throw Error('云合成GPU上下文不可用');
 const c=cloudComposite,active=gl.getParameter(gl.ACTIVE_TEXTURE),fb=gl.getParameter(gl.FRAMEBUFFER_BINDING),viewport=gl.getParameter(gl.VIEWPORT),previousProgram=gl.getParameter(gl.CURRENT_PROGRAM),previousVAO=gl.getParameter(gl.VERTEX_ARRAY_BINDING),bindings=[];
 let success=false;
 try{
  for(const unit of [4,6,13]){gl.activeTexture(gl.TEXTURE0+unit);bindings.push([unit,gl.getParameter(gl.TEXTURE_BINDING_2D)]);}
  gl.bindFramebuffer(gl.FRAMEBUFFER,c.fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,c.back,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('云合成帧缓冲不完整');
  gl.viewport(0,0,c.width,c.height);gl.useProgram(c.program);gl.bindVertexArray(vao);
  const location=name=>gl.getUniformLocation(c.program,name);
  gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,base||page);gl.uniform1i(location('uBase'),6);
  gl.activeTexture(gl.TEXTURE13);gl.bindTexture(gl.TEXTURE_2D,page);gl.uniform1i(location('uPage'),13);gl.uniform1i(location('uAtlas'),14);
  gl.uniform2f(location('uOutputSize'),c.width,c.height);gl.uniform1i(location('uHasBase'),base?1:0);gl.uniform1i(location('uHasHD'),hasHD?1:0);
  gl.uniform1f(location('uBaseThreshold'),cloudThresholds.mumi??.18);
  gl.uniform2fv(location('uThresholds[0]'),new Float32Array(cloudFamilies.flatMap(family=>[cloudThresholds[family+'-vis']??.18,cloudThresholds[family+'-ir']??.18])));
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,c.back);gl.generateMipmap(gl.TEXTURE_2D);
  const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('云合成失败 / WebGL '+error);
  [c.front,c.back]=[c.back,c.front];success=true;liveActive=!!base||hasHD;
  compositeDiagnostics.updates++;compositeDiagnostics.dirty=false;compositeDiagnostics.lastError=null;compositeDiagnostics.base=!!base;compositeDiagnostics.hd=hasHD;
 }catch(error){compositeDiagnostics.lastError=error.message;throw error;}
 finally{
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(...viewport);gl.useProgram(previousProgram);gl.bindVertexArray(previousVAO);
  for(const [unit,texture] of bindings){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,unit===4&&success?c.front:texture);}gl.activeTexture(active);
 }
 return true;
}
function flushPendingCloudComposite(){
 if(!cloudComposite||!compositeDiagnostics.dirty||contextLost||isInteracting())return false;
 try{return rebuildCloudComposite();}catch(error){console.warn('保留上一帧云合成图',error);return false;}
}
const cloudCompositeAPI={
 setThresholds(map){
  if(!map||typeof map!=='object')throw new TypeError('云阈值必须是来源与门限映射');
  const next={...cloudThresholds};for(const [key,value] of Object.entries(map)){if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1)throw new RangeError('云阈值必须在0至1之间');next[key]=value;}
  if(JSON.stringify(next)===JSON.stringify(cloudThresholds))return false;cloudThresholds=next;this.invalidate();return true;
 },
 invalidate(){compositeDiagnostics.dirty=!!cloudComposite;requestDraw();},
 diagnostics(){return {...compositeDiagnostics,allocated:!!cloudComposite,inputMode:cloudComposite?'mapped-composite':'raw-base',base:!!cloudTexture,hd:!!cloudAtlas?.active,thresholds:{...cloudThresholds},estimatedMiB:cloudComposite?cloudComposite.width*cloudComposite.height*2*2*4/3/1048576:0};}
};
function bindCloudInput(){
 if(!gl||contextLost)return;
 const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE4);
 gl.bindTexture(gl.TEXTURE_2D,cloudComposite?.front||cloudTexture||emptyCloudTexture);gl.activeTexture(active);
 liveActive=!!cloudTexture||!!cloudAtlas?.active;
 diagnostics.cloudInput=cloudComposite?'himawari-composite':'mumi-direct';
}
function disposeHDResources(){
 const atlas=cloudAtlas,composite=cloudComposite;cloudAtlas=null;cloudComposite=null;
 bindCloudInput();
 if(composite){gl.deleteTexture(composite.front);gl.deleteTexture(composite.back);gl.deleteFramebuffer(composite.fb);}
 if(atlas){gl.deleteTexture(atlas.atlas);gl.deleteTexture(atlas.page);gl.deleteTexture(atlas.sparePage);}
 diagnostics.cloudAtlas={allocated:false,resident:0,estimatedMiB:0};
 Object.assign(compositeDiagnostics,{size:null,base:!!cloudTexture,hd:false,dirty:false,lastError:null});
 requestDraw();
}
function ensureHDResources(){
 if(state.cloudMode!=='satellite')throw Error('IFS模式不分配卫星高清资源');
 if(!gl||contextLost||!diagnostics.ready)throw Error('地球尚未就绪，不能分配Himawari资源');
 if(cloudAtlas&&cloudComposite)return true;
 try{initCloudAtlas();initCloudComposite();bindCloudInput();return true;}
 catch(error){disposeHDResources();throw error;}
}
function initCloudAtlas(){
 const size=1024,slots=48,layers=49,levels=11;
 const atlas=gl.createTexture(),page=gl.createTexture(),sparePage=gl.createTexture();
 cloudAtlas={active:false,atlas,page,sparePage,size,slots,layers,entries:new Map(),stamp:0};
 if(!atlas||!page||!sparePage)throw Error('无法分配Himawari纹理');
 gl.activeTexture(gl.TEXTURE14);gl.bindTexture(gl.TEXTURE_2D_ARRAY,atlas);
 gl.texStorage3D(gl.TEXTURE_2D_ARRAY,levels,gl.RGBA8,size,size,layers);
 gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.activeTexture(gl.TEXTURE13);gl.bindTexture(gl.TEXTURE_2D,page);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,320,40,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(320*40*4));
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.bindTexture(gl.TEXTURE_2D,sparePage);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,320,40,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(320*40*4));
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.bindTexture(gl.TEXTURE_2D,page);
 const allocationError=gl.getError();if(allocationError!==gl.NO_ERROR)throw Error('Himawari图集分配失败 / WebGL '+allocationError);
 diagnostics.cloudAtlas={allocated:true,slots,stagingLayers:1,size,estimatedMiB:261.34,page:[320,40],familyPlanes:4,encoding:'R=visSignal*visCov G=visCov B=irSignal*irCov A=irCov',coverageGuard:'whole-tile-separate-min-max-G-and-A-all-mips',method:'独立family四plane；暂存slot及双page与GPU预合成成功后原子提交；有效晴空按覆盖替换'};
}
function updateCloudPages(nextEntries=cloudAtlas.entries){
 const bytes=new Uint8Array(320*40*4),selected=new Map(),entries=[...nextEntries.values()].sort((a,b)=>Math.max(b.rect[2]-b.rect[0],b.rect[3]-b.rect[1])-Math.max(a.rect[2]-a.rect[0],a.rect[3]-a.rect[1])||a.stamp-b.stamp);
 for(const e of entries){const [west,south,east,north]=e.rect,x=Math.round((west+180)/4.5),y=Math.round((south+90)/4.5),nx=Math.round((east-west)/4.5),ny=Math.round((north-south)/4.5);
  const family=cloudFamilies.indexOf(e.metadata.family);if(family<0)throw Error('云图缺少有效family');
  for(let row=y;row<y+ny;row++)for(let col=x;col<x+nx;col++){const p=(row*320+family*80+col)*4,prior=selected.get(p);
   // Guard input coverage, not cloud brightness. Whole-tile extrema across all mips
   // conservatively bound every page and filtering footprint; partial fine input may
   // retain a coarser page instead of punching a hole. No historical pixels are baked.
   if(prior&&(e.coverageMinVis<prior.coverageMaxVis||e.coverageMinIR<prior.coverageMaxIR))continue;
   selected.set(p,e);bytes[p]=e.slot+1;bytes[p+1]=x;bytes[p+2]=y;bytes[p+3]=(nx-1)+16*(ny-1);}}
 gl.activeTexture(gl.TEXTURE13);gl.bindTexture(gl.TEXTURE_2D,cloudAtlas.sparePage);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
 try{gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,320,40,gl.RGBA,gl.UNSIGNED_BYTE,bytes);const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('云page上传失败 / WebGL '+error);
  rebuildCloudComposite(cloudTexture,cloudAtlas.sparePage,nextEntries.size>0);
 }catch(error){gl.activeTexture(gl.TEXTURE13);gl.bindTexture(gl.TEXTURE_2D,cloudAtlas.page);throw error;}
 const previous=cloudAtlas.page;cloudAtlas.page=cloudAtlas.sparePage;cloudAtlas.sparePage=previous;cloudAtlas.entries=nextEntries;
 diagnostics.cloudAtlas.resident=entries.length;diagnostics.cloudAtlas.tiles=entries.map(e=>({key:e.key,rect:e.rect,slot:e.slot,metadata:e.metadata}));
}
const cloudAtlasAPI={
 ensure:ensureHDResources,
 dispose:disposeHDResources,
 reset(){if(!cloudAtlas)return;updateCloudPages(new Map());cloudAtlas.active=false;draw();},
 remove(key){if(!cloudAtlas?.entries.has(key))return;const next=new Map(cloudAtlas.entries);next.delete(key);updateCloudPages(next);cloudAtlas.active=next.size>0;draw();},
 info(){return cloudAtlas?{allocated:true,slots:cloudAtlas.slots,size:cloudAtlas.size,keys:[...cloudAtlas.entries.keys()]}:{allocated:false,slots:48,size:1024,keys:[]};},
 put(key,canvas,rect,metadata={}){
  if(state.cloudMode!=='satellite'||hostPaused||document.hidden)return false;
  if(!gl||contextLost||!cloudAtlas)throw Error('GPU atlas unavailable');
  if(!Array.isArray(rect)||rect.length!==4||!rect.every(Number.isFinite))throw Error('Invalid tile rectangle');
  const [w,s,e,n]=rect,span=e-w;
  if(w< -180||s< -90||e>180||n>90||span<=0||span>72||n-s<=0||n-s>72||[w+180,s+90,span,n-s].some(v=>Math.abs(v/4.5-Math.round(v/4.5))>.001))throw Error('Tile rectangle must align to 4.5 degree page grid inside globe');
  const used=new Set([...cloudAtlas.entries.values()].map(e=>e.slot)),slot=Array.from({length:cloudAtlas.layers},(_,i)=>i).find(i=>!used.has(i));
  if(slot===undefined)throw Error('Cloud staging slot unavailable');
  // Upload into a free staging layer. Failed uploads leave prior pixels and page entries intact.
  const replace=cloudAtlas.entries.has(metadata.replacesKey)?metadata.replacesKey:!cloudAtlas.entries.has(key)&&cloudAtlas.entries.size>=cloudAtlas.slots?[...cloudAtlas.entries.values()].sort((a,b)=>a.stamp-b.stamp)[0].key:null;
  if(!cloudFamilies.includes(metadata.family))throw Error('云图缺少有效family');
  // A为IR覆盖而非透明度；原始RGBA必须绕过Canvas2D的Alpha预乘与缩放。
  const source=canvas.data||canvas.rgba;
  const sourceSize=canvas.width;
  if(![512,1024].includes(sourceSize)||canvas.height!==sourceSize||!(source instanceof Uint8Array||source instanceof Uint8ClampedArray)||source.length!==sourceSize*sourceSize*4)throw Error('HD云图须为512²或1024²原始RGBA像素对象，不能使用透明Canvas作为载体');
  gl.activeTexture(gl.TEXTURE14);gl.bindTexture(gl.TEXTURE_2D_ARRAY,cloudAtlas.atlas);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  let coverageMinVis=255,coverageMaxVis=0,coverageMinIR=255,coverageMaxIR=0,pixels=new Uint8Array(1024*1024*4);
  if(sourceSize===1024){for(let y=0;y<1024;y++)pixels.set(source.subarray(y*4096,(y+1)*4096),(1023-y)*4096);}
  else for(let y=0;y<1024;y++)for(let x=0;x<1024;x++){
   const from=((y>>1)*512+(x>>1))*4,to=((1023-y)*1024+x)*4;
   pixels[to]=source[from];pixels[to+1]=source[from+1];pixels[to+2]=source[from+2];pixels[to+3]=source[from+3];
  }
  for(let level=0,size=1024;level<11;level++,size=Math.max(1,size>>1)){
   if(level){const previousSize=size*2,next=new Uint8Array(size*size*4);for(let y=0;y<size;y++)for(let x=0;x<size;x++)for(let c=0;c<4;c++){
    const i=((y*2)*previousSize+x*2)*4+c;next[(y*size+x)*4+c]=Math.round((pixels[i]+pixels[i+4]+pixels[i+previousSize*4]+pixels[i+previousSize*4+4])*.25);
   }pixels=next;}
   for(let i=1;i<pixels.length;i+=4){coverageMinVis=Math.min(coverageMinVis,pixels[i]);coverageMaxVis=Math.max(coverageMaxVis,pixels[i]);coverageMinIR=Math.min(coverageMinIR,pixels[i+2]);coverageMaxIR=Math.max(coverageMaxIR,pixels[i+2]);}
   gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,level,0,0,slot,size,size,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  }
  const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('Cloud atlas GPU upload '+error);
  const next=new Map(cloudAtlas.entries);if(replace)next.delete(replace);
  next.set(key,{key,slot,rect:[...rect],metadata,coverageMinVis,coverageMaxVis,coverageMinIR,coverageMaxIR,stamp:cloudAtlas.stamp+1});updateCloudPages(next);cloudAtlas.stamp++;cloudAtlas.active=true;liveActive=true;diagnostics.cloudMetadata=metadata;draw();return true;
 }
};
const fullGrid={width:3600,height:1801,west:-180,east:179.9,north:90,south:-90,dx:.1,dy:.1,rowOrder:'north-to-south'};
let forecastGrid=fullGrid;
function updateForecastSourceDiagnostics(){
 const source=state.forecastSource,model=window.EarthCloudSources.models[source];
 diagnostics.forecastInput={...diagnostics.forecastInput,grid:forecastGrid,source,revision:forecastRevision,units:source==='layers'?'1':'kg m-2',model:model||null,extinction:source==='layers'?'tau=-ln(max(1-remappedCoverage,0.005)) per layer':'tau=raw kg/m² times sphere-equivalent mass extinction coefficient; global bounds remap transmittance in log space, then shared optical multiplier',encoding:source==='layers'?'RGBA16F RGB three-layer optical depth':'RGBA16F R=raw column mass times stated extinction coefficient; GB=0',geometry:source==='layers'?'Existing low/middle/high normalized profiles':window.EarthCloudSources.profile,availableSources:[...window.EarthCloudSources.sources]};
}
function forecastRemapTables(){
 // Each layer is remapped first, then the total bounds, then converted to optical extinction.
 if(!window.EarthCloudRemap)throw Error('Cloud remapping module is unavailable');
 return [['lowCloudFloor','lowCloudDensity'],['midCloudFloor','midCloudDensity'],['highCloudFloor','highCloudDensity']].map(([f,u])=>window.EarthCloudRemap.table(state[f],state[u],state.cloudTotalMin,state.cloudTotalMax));
}
function forecastExtinctionPixels(pixels){
 const [t0,t1,t2]=forecastRemapTables(),mapped=new Uint16Array(pixels.length);
 for(let i=0;i<pixels.length;i+=4){mapped[i]=t0[pixels[i]];mapped[i+1]=t1[pixels[i+1]];mapped[i+2]=t2[pixels[i+2]];mapped[i+3]=15360;}
 return mapped;
}
function createForecastTexture(pixels,width,height,source=state.forecastSource,water=forecastRawWater){
 const active=gl.getParameter(gl.ACTIVE_TEXTURE),buffer=gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING);
 const stores=[gl.UNPACK_FLIP_Y_WEBGL,gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.UNPACK_ALIGNMENT,gl.UNPACK_ROW_LENGTH,gl.UNPACK_IMAGE_HEIGHT,gl.UNPACK_SKIP_PIXELS,gl.UNPACK_SKIP_ROWS,gl.UNPACK_SKIP_IMAGES].map(key=>[key,gl.getParameter(key)]);
 gl.activeTexture(gl.TEXTURE15);const binding=gl.getParameter(gl.TEXTURE_BINDING_2D);let next=null,success=false;
 try{
  next=gl.createTexture();if(!next)throw localError(Error,"无法创建IFS纹理","Unable to create the IFS texture");gl.bindTexture(gl.TEXTURE_2D,next);gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,null);
  for(const [key,value] of [[gl.UNPACK_FLIP_Y_WEBGL,false],[gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false],[gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE],[gl.UNPACK_ALIGNMENT,1],[gl.UNPACK_ROW_LENGTH,0],[gl.UNPACK_IMAGE_HEIGHT,0],[gl.UNPACK_SKIP_PIXELS,0],[gl.UNPACK_SKIP_ROWS,0],[gl.UNPACK_SKIP_IMAGES,0]])gl.pixelStorei(key,value);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,width,height,0,gl.RGBA,gl.HALF_FLOAT,(source==='layers'||width===1?forecastExtinctionPixels(pixels):window.EarthCloudSources.pixels(water,source,state.cloudTotalMin,state.cloudTotalMax)));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_BASE_LEVEL,0);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,0);
  const error=gl.getError();if(error!==gl.NO_ERROR||gl.isContextLost())throw localError(Error,'IFS纹理上传失败 / WebGL '+error,'IFS texture upload failed / WebGL '+error);
  success=true;return next;
 }finally{
  gl.bindTexture(gl.TEXTURE_2D,binding);for(const [key,value] of stores)gl.pixelStorei(key,value);gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,buffer);gl.activeTexture(active);
  if(!success&&next)gl.deleteTexture(next);
 }
}
function uploadForecastCloud(pixels,metadata,water){
 const grid=metadata?.mode==='lightweight-local-sample'?window.IFS_LITE.grid:fullGrid;
 const {width,height}=grid;
 if(!(pixels instanceof Uint8Array)||pixels.length!==width*height*4)throw new TypeError('Invalid IFS pixel count');
 if(!metadata?.grid||metadata.width!==width||metadata.height!==height||Object.entries(grid).some(([key,value])=>metadata.grid[key]!==value))throw new TypeError('Invalid IFS grid');
 if(state.cloudMode!=='ifs'||hostPaused||document.hidden||!diagnostics.ready||!gl||contextLost)return false;
 const nextMetadata={...metadata,grid:{...grid}};
 try{
  if(!(water instanceof Float32Array)||water.length!==width*height*2)throw new TypeError('IFS source frame requires two Float32 condensate fields');
   const next=createForecastTexture(pixels,width,height,state.forecastSource,water),previous=forecastTexture;forecastGrid=grid;forecastRawPixels=pixels;forecastRawWater=water;forecastTexture=next;forecastActive=true;forecastSourceDirty=false;forecastTextureSource=state.forecastSource;forecastRevision++;if(previous)gl.deleteTexture(previous);
  diagnostics.forecastMetadata=nextMetadata;updateForecastSourceDiagnostics();diagnostics.textureSizes.forecastCloud=[width,height];diagnostics.weather='model-forecast';diagnostics.forecastError=null;
  window.earthForecast?.updateDisplay();requestDraw();return true;
 }catch(error){diagnostics.forecastError=String(error.message||error);throw error;}
}
window.earthLab={get contextLost(){return contextLost;},get hostSeason(){return hostSeason;},get initialSeason(){return diagnostics.initialSeason;},get initialSeasonTier(){return diagnostics.initialSeasonTier;},waitForCloudMode:()=>cloudModeWait,decodeLocalTexture,releaseLocalTexture,uploadForecastCloud,isForecastActive:()=>forecastActive,setCloudMode,setForecastSource,setForecastLayer,cloudAtlas:cloudAtlasAPI,cloudComposite:cloudCompositeAPI,state,preset,draw,isInteracting,whenInteractionIdle,view:setView,diagnostics:()=>diagnostics,eclipseAt,replaceDayTexture,buildPolarTexture(source,width,height,key='clouds'){if(!gl||contextLost)throw Error('GPU context unavailable');return buildPolarTexture(source,width,height,key);},pause(value=true){userPaused=value;},snapshot(){if(hostPaused||document.hidden||contextLost)throw Error('后台、宿主暂停或上下文丢失时不能即时截图');diagnostics.explicitSnapshots=(diagnostics.explicitSnapshots||0)+1;renderFrame();return $('space').toDataURL('image/png');},set(values){const previousQuality=state.quality;for(const key of Object.keys(state))if(Object.hasOwn(values,key)){if(key==='cloudMode')setCloudMode(values[key]);else if(key==='forecastLayer')setForecastLayer(values[key]);else if(key==='forecastSource')setForecastSource(values[key]);else if(Object.values(sourceDensityKeys).includes(key)||layerDensityKeys.includes(key))setCloudMultiplier(key,values[key]);else if(key in heightRanges)setHeight(key,values[key]);else if(key in materialRanges){const value=values[key],[min,max]=materialRanges[key];if(typeof value==='number'&&Number.isFinite(value))state[key]=Math.max(min,Math.min(max,value));}else if(key==='materialModel'){if(['ggx','legacy'].includes(values[key]))state[key]=values[key];}else if(key==='debug'){if(Number.isInteger(values[key])&&values[key]>=0&&values[key]<=5)state.debug=values[key];}else if(key==='physicalLighting'){if(typeof values[key]==='boolean')setPhysicalLighting(values[key]);}else if(key==='artisticVisuals'){setArtisticVisuals(values[key]);}else if(key==='physicalScale'){setArtisticVisuals(!values[key]);}else state[key]=values[key];}if(layerDensityKeys.some(key=>Object.hasOwn(values,key)))saveLayerDensities();if(Object.keys(heightRanges).some(key=>Object.hasOwn(values,key)))saveHeights();if(['materialModel',...Object.keys(materialRanges)].some(key=>Object.hasOwn(values,key)))saveMaterial();if(state.quality!==previousQuality)resizeNeeded=true;sync();if(Object.hasOwn(values,'liveCloud'))syncCloudUpdates();window.earthClouds?.updateDisplay();window.earthForecast?.updateDisplay();if(Object.keys(heightRanges).some(key=>Object.hasOwn(values,key)))requestDraw();else draw();},
 uploadObservedCloud(canvas,metadata){
  if(state.cloudMode!=='satellite'||hostPaused||document.hidden)return false;
  if(!gl||contextLost)throw Error('GPU context unavailable');
  const active=gl.getParameter(gl.ACTIVE_TEXTURE),flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL),premultiply=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);gl.activeTexture(gl.TEXTURE6);const binding=gl.getParameter(gl.TEXTURE_BINDING_2D),next=gl.createTexture();let committed=false;
  try{
   if(!next)throw Error('无法分配基础云图');
   gl.bindTexture(gl.TEXTURE_2D,next);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,canvas);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
   const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('基础云图上传失败 / WebGL '+error);
   if(cloudComposite)rebuildCloudComposite(next);const previous=cloudTexture;cloudTexture=next;committed=true;bindCloudInput();if(previous)gl.deleteTexture(previous);
   diagnostics.cloudMetadata=metadata;diagnostics.textureSizes.baseCloud=[canvas.width,canvas.height];diagnostics.weather='satellite-observation';draw();
  }finally{if(!committed)gl.deleteTexture(next);gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,committed?cloudTexture:binding);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,premultiply);gl.activeTexture(active);}
 },
 deactivateObservedCloud(){if(!cloudTexture)return;if(cloudComposite)rebuildCloudComposite(null);const previous=cloudTexture;cloudTexture=null;bindCloudInput();gl.deleteTexture(previous);diagnostics.weather=liveActive?'satellite-observation':state.historicalFill?'historical-fallback':'no-valid-observation';draw();},
 isBaseActive(){return !!cloudTexture;},
 isLiveActive(){return liveActive;}
};
function clock(){
 const date=window.earthAstronomy?.getTime?.()||new Date();
 $('clock').textContent=new Date(date).toISOString().slice(0,19).replace('T',' / ')+' UTC';
 if($('sourceDialog').open)updateSourceStatus();
}
window.addEventListener('earth-language-change',()=>{
 sync();syncCollapse();renderPerformance();clock();
 if(!diagnostics.ready||startupFailure||startupDegradation)renderPipelineProgress();
 else if(desiredCloudMode!==state.cloudMode||cloudModeProgressError)showCloudModeProgress(desiredCloudMode!==state.cloudMode?desiredCloudMode:null,cloudModeProgressError);
 renderStartupFailure();renderTopStatus();
});
clock();setInterval(clock,1000);
sync();
(async()=>{
 diagnostics.startup={startedAtMs:performance.now(),timeOrigin:performance.timeOrigin,scope:'app-init-to-surfaceReady-then-earthReady',timing:'阶段时间相对 app init 开始，单位毫秒；surfaceReady是轻量地表首帧提交，earthReady仍是完整管线首帧提交。云数据和季节在earthReady后准备，不代表整页全部就绪。两段各自240秒限额：地表从startedAtMs计时，完整管线从首帧让出绘制机会后的fullStartedAtMs计时；每个程序编译限额180秒。firstFrame与surfaceFirstFrame均为CPU侧绘制提交，不保证GPU完成或屏幕呈现；阶段重叠不可相加。限额仅停止等待并释放句柄，不能取消驱动内部编译或底层解码；同步GL调用无法被计时器抢占，返回后才检查deadline。',shaderTimeoutMs:180000,initTimeoutMs:240000,shaderExtension:null,shaderMode:'pending',stages:[],warnings:[]};
 try{
  const webgl=startupStage('webgl');gl=$('space').getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
  if(!gl)throw localError(Error,"当前环境不支持 WebGL 2。请启用浏览器硬件加速。","WebGL 2 is unavailable. Enable browser hardware acceleration.");finishStartupStage(webgl);
  if(!window.EARTH_SHADERS)throw localError(Error,"shaders.js 未能载入。请保持文件夹完整。","shaders.js could not load. Keep the project folder intact.");
  if(!window.EARTH_SURFACE_FRAGMENT)throw localError(Error,"surface-shader.js 未能载入","surface-shader.js could not load");
  // Texture requests begin before the deferred settings UI starts.
  try{
   const saved=JSON.parse(localStorage.getItem('earth-now:pages:1'));
   for(const k of ['textureQualitySeason','textureQualityNight'])if(['2048','4096','8192'].includes(saved?.[k]))state[k]=saved[k];
  }catch{}
  const decoded=Object.fromEntries(['day','night'].map(key=>[key,startTextureDecode(key)]));
  pipelineProgress('正在下载资源 · 地表和夜光','Downloading resources · Surface and night maps');
  await new Promise(resolve=>setTimeout(resolve,0));
  surfaceProgram=await createMainProgram(window.EARTH_SHADERS.vertex,window.EARTH_SURFACE_FRAGMENT,'surface');
  vao=gl.createVertexArray();gl.bindVertexArray(vao);
  for(const name of ['uResolution','uWorldToEarth','uCameraOrigin','uCameraRight','uCameraUp','uCameraForward','uSunPosition','uMoonPosition','uDay','uNight','uCity','uExposure','uProjection','uExposurePair','uPhotometry','uMoonlight','uDarkSideFill','uSceneLinear',...window.EarthViirsNight.uniformNames])surfaceUniforms[name]=gl.getUniformLocation(surfaceProgram,name);
  await loadTexture('day',0,decoded.day,false);await loadTexture('night',1,decoded.night,false);
  const surfaceFrame=startupStage('surfaceFirstFrame');renderSurface();const surfaceError=gl.getError();if(surfaceError!==gl.NO_ERROR)throw localError(Error,'地表首帧 WebGL '+surfaceError,'First surface frame WebGL error '+surfaceError);finishStartupStage(surfaceFrame);
  diagnostics.surfaceReady=true;diagnostics.startup.surfaceReadyMs=surfaceFrame.endMs;pipelineProgress('2/4 · 地球已显示，准备完整云与大气','2/4 · Earth visible · Preparing clouds and atmosphere');resolveSurface(diagnostics);requestAnimationFrame(animate);
  await yieldSurfaceFrame();
  diagnostics.startup.fullStartedAtMs=performance.now();
  Object.assign(decoded,Object.fromEntries(['clouds','specular','height','moon','milkyway'].map(key=>[key,startTextureDecode(key)])));
  pipelineProgress('3/4 · 地球已显示，编译完整云与大气','3/4 · Earth visible · Compiling clouds and atmosphere');
  const progressTimer=setInterval(()=>{const seconds=Math.floor((performance.now()-diagnostics.startup.fullStartedAtMs)/1000);pipelineProgress(`3/4 · 地球已显示，云与大气编译中 · ${seconds}秒`,`3/4 · Earth visible · Compiling clouds and atmosphere · ${seconds} s`);},1000);
  startupCloudMode=state.cloudMode;
  try{program=await createMainProgram(window.EARTH_SHADERS.vertex,window.EARTH_SHADERS.fragmentForMode(startupCloudMode));}finally{clearInterval(progressTimer);}
  uniforms=mainProgramUniforms(program);modePrograms.set(startupCloudMode,{program,uniforms});
  diagnostics.modeProgram={active:startupCloudMode,requested:desiredCloudMode,pending:desiredCloudMode!==startupCloudMode?desiredCloudMode:null,error:'',cached:[startupCloudMode]};
  gl.useProgram(program);
  loadingProgress('主着色器就绪，生成大气透射 LUT','Main shader ready · Generating atmospheric transmittance LUT');
  const lutStage=startupStage('transmittanceLUT');buildTransmittance();finishStartupStage(lutStage);
  emptyCloudTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,emptyCloudTexture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  forecastTexture=createForecastTexture(new Uint8Array(4),1,1);gl.uniform1i(uniforms.uForecastClouds,15);
  diagnostics.forecastInput={encoding:'RGBA16F柱消光: RGB=-ln(max(1-原始低中高覆盖率,0.005)); A ignored; 原始RGBA8覆盖率保留于样本与查看器',grid:{...forecastGrid},textureUnit:15,flipY:false,mipmap:false,lod:0,geometry:'v038共享支持归一化Beta艺术剖面；低/中/高峰值位于壳厚25%/50%/75%，非实测云高',extinction:'tau=-ln(max(1-coverage,0.005));低/中/高独立0–4倍并乘总倍率；两者均1时单层垂直alpha≈coverage，上限99.5%；多层采用随机重叠艺术假设，非卫星透明度反演'};
  diagnostics.cloudAtlas={allocated:false,resident:0,estimatedMiB:0};bindCloudInput();
  diagnostics.polarTextures={size:[capSize,capSize,2],projection:'orthographic',latitudeBlend:[60,70],sourcePrefilter:'longitude-only per-latitude linear-light pyramid + 4x4 supersampling',updates:0};
  for(const key of Object.keys(polarSlots))gl.uniform1i(uniforms['u'+key[0].toUpperCase()+key.slice(1)+'Polar'],polarSlots[key]);
  const uploadSerial=startupStage('serialTexturePreparation');
  pipelineProgress('4/4 · 完整程序就绪，准备云层纹理与极区采样','4/4 · Renderer ready · Preparing cloud textures and polar sampling');
  for(const [key,index] of [['day',0],['night',1]]){const size=diagnostics.textureSizes[key],stage=startupStage('texturePolar',{key});polarTextures[key]=buildPolarTexture(textures[index],...size,key);bindPolarTexture(key,polarTextures[key]);finishStartupStage(stage);}
  loadingProgress('上传历史云纹理','Uploading historical cloud textures');await loadTexture('clouds',2,decoded.clouds);
  loadingProgress('准备反射纹理','Preparing reflection texture');const hasSpec=await loadTexture('specular',3,decoded.specular);
  loadingProgress('上传地形高度','Uploading terrain elevation');await loadTexture('height',5,decoded.height);
   await loadTexture('moon',6,decoded.moon,false);moonMapTexture=textures.at(-1);
   await loadTexture('milkyway',13,decoded.milkyway,false);milkyWayTexture=textures.at(-1);finishStartupStage(uploadSerial);
  mainHasSpecular=hasSpec;initializeMainSamplers(program,uniforms);gl.useProgram(program);
  bindCloudInput();
  // Keep every sampler complete even when the optional reflection map is absent.
  if(!hasSpec){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,textures[0]);bindPolarTexture('specular',polarTextures.day);}
  const rendererInfo=gl.getExtension('WEBGL_debug_renderer_info');diagnostics.renderer=rendererInfo?gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);diagnostics.maxTextureSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  assertStartupAvailable();const firstFrame=startupStage('firstFrame');fullRendering=true;renderFrame();drawRequested=false;const error=gl.getError();if(error!==gl.NO_ERROR)throw localError(Error,'WebGL 初始化错误 '+error,'WebGL initialization error '+error);assertStartupAvailable();finishStartupStage(firstFrame);diagnostics.startup.firstFrameMs=firstFrame.endMs;
  diagnostics.ready=true;diagnostics.startup.readyMs=performance.now()-diagnostics.startup.startedAtMs;diagnostics.startup.appInitDurationMs=diagnostics.startup.readyMs;const readyStage=startupStage('ready');finishStartupStage(readyStage);$('status').textContent=state.cloudMode==='ifs'?tr('等待 IFS 三层预报','Waiting for the three-layer IFS forecast'):tr('等待卫星云图 · 历史补全默认关闭','Waiting for satellite clouds · Historical fill is off by default');$('loading').classList.add('done');pipelineProgress('地球与完整云管线已就绪','Earth and cloud pipeline ready');$('pipelineState').hidden=true;gl.deleteProgram(surfaceProgram);surfaceProgram=null;showCloudModeProgress(desiredCloudMode!==state.cloudMode?desiredCloudMode:null);resolveReady(diagnostics);showEvent('地球已就绪','Earth ready');syncCloudUpdates();if(state.cloudMode==='ifs')Promise.resolve(window.earthClouds?.setOverlay(false)).catch(error=>{diagnostics.cloudPropertyError=String(error);});
 }catch(e){for(const stage of diagnostics.startup.stages)if(stage.status==='pending'&&stage.name!=='textureDecode')finishStartupStage(stage,'failed',e);diagnostics.startup.failedMs=performance.now()-diagnostics.startup.startedAtMs;teardownStartupResources();if(diagnostics.surfaceReady){diagnostics.fullPipelineError=String(e.message||e);startupDegradation=e;pipelineLabel=loadingLabel=()=>tr('云与大气未能启用，已保留地球 · ','Clouds and atmosphere could not start · Earth remains visible · ')+startupErrorText(e);renderPipelineProgress();renderTopStatus();rejectReady(e);requestDraw();}else{rejectSurface(e);fail(e);}}
})();
})();
