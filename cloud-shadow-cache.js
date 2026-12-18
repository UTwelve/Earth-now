/* Earth Now v1.6.0 — IFS longitude × latitude × nonlinear-height solar optical-depth cache.
 * The host supplies the bake fragment generated from its ORIGINAL 24-node sunCloudTau.
 * This module schedules/owns storage; it never replaces the exact fallback or modifies scene settings.
 * Layout: RGBA16F array, R = solar optical depth; GBA = unmodified local IFS column RGB.
 * Optional tauOnly=true selects R16F storage and deliberately discards GBA; the host must
 * choose a tau-only lookup/gate (the default raw-column guarded GLSL is not appropriate).
 * Height nodes: piecewise q^2 across cloud bottom -> cloud top -> max(cloud top, atmosphere top).
 * Coordinates are Earth-fixed, so changing camera yaw/pitch does not invalidate this texture.
 * Lookup is approximate and deliberately conservative; the host must retain exact fallback.
 * Solar reuse policy: compare current sun with captured build sun, <=0.05 degree and <=1e-4
 * relative distance by default. This is a declared cache approximation, not identical sunlight.
 */
(function(root){
 'use strict';
 const VERSION='1.7.0',IDENTITY=new Float32Array([1,0,0,0,1,0,0,0,1]);
 const UNIFORMS=Object.freeze(['uCloudShadowCache','uCloudShadowCacheReady','uCloudShadowCacheSize','uCloudShadowCacheLimits','uCloudShadowCacheQuality']);
 const DEFAULTS=Object.freeze({width:512,height:256,layers:16,rowsPerUpdate:64,stableMs:100,sunAngleToleranceDeg:.05,sunDistanceRelativeTolerance:1e-4,minSunMu:.25,maxTauCornerRange:.02,maxForecastCornerDelta:.02,maxTau:60000,linearFiltering:false,qualityMask:false,tauOnly:false});
 const BAKE_UNIFORMS=Object.freeze(['uShadowCacheLayer','uShadowCacheSize','uShadowCacheLayers','uForecastClouds','uCloudSource','uForecastActive','uCloudBaseKm','uCloudHeight','uAtmosphereThickness','uDensity','uPhysicalScale','uForecastDensity','uCloudIntegralSamples','uSunPosition','uWorldToEarth']);
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const finite=(v,d)=>typeof v==='number'&&Number.isFinite(v)?v:d;
 const list3=v=>v&&v.length===3&&Array.from(v).every(x=>typeof x==='number'&&Number.isFinite(x))?Array.from(v):null;
 const clock=()=>typeof performance==='object'?performance.now():Date.now();
 function config(options){
  const width=finite(options.width,DEFAULTS.width),height=finite(options.height,DEFAULTS.height),layers=finite(options.layers,DEFAULTS.layers);
  if(![width,height,layers].every(Number.isInteger)||width<2||height<2||layers<2)throw new RangeError('Cloud shadow cache requires integer width/height/layers >= 2');
  const rowsPerUpdate=finite(options.rowsPerUpdate,Math.min(DEFAULTS.rowsPerUpdate,height));
  if(!Number.isInteger(rowsPerUpdate)||rowsPerUpdate<1)throw new RangeError('rowsPerUpdate must be a positive integer');
  return {width,height,layers,tauOnly:options.tauOnly===true,qualityMask:options.qualityMask===true,qualityRowsPerUpdate:clamp(Math.floor(finite(options.qualityRowsPerUpdate,height)),1,height),linearFiltering:options.linearFiltering===true||options.qualityMask===true,rowsPerUpdate:Math.min(height,rowsPerUpdate),stableMs:Math.max(0,finite(options.stableMs,DEFAULTS.stableMs)),
   sunAngleToleranceDeg:clamp(finite(options.sunAngleToleranceDeg,DEFAULTS.sunAngleToleranceDeg),0,.1),
   sunDistanceRelativeTolerance:clamp(finite(options.sunDistanceRelativeTolerance,DEFAULTS.sunDistanceRelativeTolerance),0,.001),
   minSunMu:clamp(finite(options.minSunMu,DEFAULTS.minSunMu),0,1),maxTauCornerRange:Math.max(0,finite(options.maxTauCornerRange,DEFAULTS.maxTauCornerRange)),
   maxForecastCornerDelta:Math.max(0,finite(options.maxForecastCornerDelta,DEFAULTS.maxForecastCornerDelta)),maxTau:clamp(finite(options.maxTau,DEFAULTS.maxTau),0,60000)};
 }
 function sunDifference(a,b){
  if(!a||!b)return {angleDeg:Infinity,distanceRelative:Infinity};
  const ra=Math.hypot(...a),rb=Math.hypot(...b);if(!(ra>0&&rb>0))return {angleDeg:Infinity,distanceRelative:Infinity};
  const na=a.map(x=>x/ra),nb=b.map(x=>x/rb),cross=[na[1]*nb[2]-na[2]*nb[1],na[2]*nb[0]-na[0]*nb[2],na[0]*nb[1]-na[1]*nb[0]],dot=na.reduce((s,x,i)=>s+x*nb[i],0);
  return {angleDeg:Math.atan2(Math.hypot(...cross),clamp(dot,-1,1))*180/Math.PI,distanceRelative:Math.abs(rb-ra)/ra};
 }
 const GLSL_DOMAIN=`
// Shared by bake main and lookup: cloud detail receives the lower half of layer nodes,
// atmosphere-above-cloud receives the upper half. No duplicate/zero-length upper interval.
float cloudShadowCacheDomainOuter(){return max(CLOUD_OUT,1.+90.*KM*uAtmosphereThickness);}
float cloudShadowCacheLayerRadius(float layer,float count){
 float last=max(count-1.,1.),outer=cloudShadowCacheDomainOuter();
 if(last<2.){float q=clamp(layer/last,0.,1.);return CLOUD_IN+(outer-CLOUD_IN)*q*q;}
 if(outer<=CLOUD_OUT+1.e-7){
  float q=clamp(layer/last,0.,1.);return CLOUD_IN+(CLOUD_OUT-CLOUD_IN)*q*q;
 }
 float split=floor(last*.5);
 if(layer<=split){float q=clamp(layer/split,0.,1.);return CLOUD_IN+(CLOUD_OUT-CLOUD_IN)*q*q;}
 float q=clamp((layer-split)/(last-split),0.,1.);return CLOUD_OUT+(outer-CLOUD_OUT)*q*q;
}
float cloudShadowCacheLayerCoordinate(float radius,float count){
 float last=max(count-1.,1.),outer=cloudShadowCacheDomainOuter();
 if(last<2.)return sqrt(clamp((radius-CLOUD_IN)/max(outer-CLOUD_IN,1.e-12),0.,1.))*last;
 if(outer<=CLOUD_OUT+1.e-7)return sqrt(clamp((radius-CLOUD_IN)/max(CLOUD_OUT-CLOUD_IN,1.e-12),0.,1.))*last;
 float split=floor(last*.5);
 if(radius<=CLOUD_OUT)return sqrt(clamp((radius-CLOUD_IN)/max(CLOUD_OUT-CLOUD_IN,1.e-12),0.,1.))*split;
 return split+sqrt(clamp((radius-CLOUD_OUT)/max(outer-CLOUD_OUT,1.e-12),0.,1.))*(last-split);
}
bool cloudShadowCacheGeometryEligible(vec3 p,float radius,vec3 sunDirection,float minCloudMu){
 float mu=dot(p/max(radius,1.e-12),sunDirection);
 if(radius<CLOUD_OUT)return mu>=minCloudMu;
 // Solar ray points inward from the atmosphere but must miss solid Earth.
 // Outward rays are an exact zero handled by the host before consulting this cache.
 if(mu>=0.)return false;
 return length(cross(p,sunDirection))>1.001;
}
`;
 // No implicit derivatives and no 2D column/mu approximation. Eight texel corners verify the
 // local optical-depth range; current raw IFS RGB must agree with EVERY corner's raw RGB.
 const GLSL=GLSL_DOMAIN+`
// EarthCloudShadowCache v1.6.0. Requires CLOUD_IN/CLOUD_OUT, geoUV(), forecastUV(),
// uWorldToEarth, uSunPosition, uForecastClouds. False => caller MUST run exact original shadow.
uniform highp sampler2DArray uCloudShadowCache;
uniform bool uCloudShadowCacheReady;
uniform vec3 uCloudShadowCacheSize; // width,height,layers (actual allocated shape)
uniform vec4 uCloudShadowCacheLimits; // min mu, max tau corner range, max raw IFS delta, max tau
bool cloudShadowCacheLookup(vec3 p,out float tau){
 tau=0.;
 if(!uCloudShadowCacheReady)return false;
 float r=length(p),thickness=CLOUD_OUT-CLOUD_IN;
 if(thickness<=0.||r<CLOUD_IN||r>=cloudShadowCacheDomainOuter())return false;
 vec3 n=p/max(r,1.e-12),sunDirection=normalize(uSunPosition-p);
 if(!cloudShadowCacheGeometryEligible(p,r,sunDirection,uCloudShadowCacheLimits.x))return false;
 vec3 earthN=uWorldToEarth*n;
 // A coarse longitude grid cannot resolve polar texel convergence reliably.
 if(abs(earthN.y)>.985)return false;
 vec2 uv=geoUV(p);
 ivec3 size=ivec3(uCloudShadowCacheSize+.5);
 if(any(lessThan(size,ivec3(2))))return false;
 float layer=cloudShadowCacheLayerCoordinate(r,float(size.z));
 vec2 xy=uv*vec2(size.xy)-.5;ivec2 lo=ivec2(floor(xy));vec2 f=fract(xy);
 int z0=min(int(floor(layer)),size.z-2);float fz=clamp(layer-float(z0),0.,1.);
 // The texture stores raw columns before density or per-layer visibility multipliers.
 vec3 current=textureLod(uForecastClouds,forecastUV(uv),0.).rgb;
 float minTau=1.e30,maxTau=-1.e30,weighted=0.;
 for(int zi=0;zi<2;zi++)for(int yi=0;yi<2;yi++)for(int xi=0;xi<2;xi++){
  int x=((lo.x+xi)%size.x+size.x)%size.x,y=clamp(lo.y+yi,0,size.y-1);
  vec4 c=texelFetch(uCloudShadowCache,ivec3(x,y,z0+zi),0);
  if(any(isnan(c))||any(isinf(c))||c.r<0.||c.r>uCloudShadowCacheLimits.w)return false;
  vec3 delta=abs(c.gba-current);
  if(max(delta.r,max(delta.g,delta.b))>uCloudShadowCacheLimits.z)return false;
  minTau=min(minTau,c.r);maxTau=max(maxTau,c.r);
  float weight=(xi==0?1.-f.x:f.x)*(yi==0?1.-f.y:f.y)*(zi==0?1.-fz:fz);
  weighted+=c.r*weight;
 }
 if(maxTau-minTau>uCloudShadowCacheLimits.y)return false;
 tau=max(weighted,0.);return true;
}
`;
 // Optional performance experiment. This is NOT the eight-corner conservative bound:
 // only the two bilinearly filtered HEIGHT samples are checked. Host image/temporal acceptance
 // is required before selecting it; maxTauCornerRange is interpreted as height-pair spread.
 const GLSL_LINEAR=GLSL_DOMAIN+`
// EarthCloudShadowCache experimental 2-filtered-layer lookup. Same uniforms as glsl.
uniform highp sampler2DArray uCloudShadowCache;
uniform bool uCloudShadowCacheReady;
uniform vec3 uCloudShadowCacheSize;
uniform vec4 uCloudShadowCacheLimits;
bool cloudShadowCacheLookup(vec3 p,out float tau){
 tau=0.;if(!uCloudShadowCacheReady)return false;
 float r=length(p),thickness=CLOUD_OUT-CLOUD_IN;
 if(thickness<=0.||r<CLOUD_IN||r>=cloudShadowCacheDomainOuter())return false;
 vec3 n=p/max(r,1.e-12),sunDirection=normalize(uSunPosition-p);
 if(!cloudShadowCacheGeometryEligible(p,r,sunDirection,uCloudShadowCacheLimits.x))return false;
 if(abs((uWorldToEarth*n).y)>.985)return false;
 int layers=int(uCloudShadowCacheSize.z+.5);if(layers<2)return false;
 vec2 uv=geoUV(p);
 float layer=cloudShadowCacheLayerCoordinate(r,float(layers));
 int z0=min(int(floor(layer)),layers-2);float fz=clamp(layer-float(z0),0.,1.);
 // RGBA16F linear texture filtering is core WebGL2; no derivatives across divergent branches.
 vec4 a=textureLod(uCloudShadowCache,vec3(uv,float(z0)),0.);
 vec4 b=textureLod(uCloudShadowCache,vec3(uv,float(z0+1)),0.);
 if(any(isnan(a))||any(isinf(a))||any(isnan(b))||any(isinf(b)))return false;
 if(min(a.r,b.r)<0.||max(a.r,b.r)>uCloudShadowCacheLimits.w||abs(a.r-b.r)>uCloudShadowCacheLimits.y)return false;
 vec3 current=textureLod(uForecastClouds,forecastUV(uv),0.).rgb;
 if(any(isnan(current))||any(isinf(current)))return false;
 vec4 value=mix(a,b,fz);vec3 delta=abs(value.gba-current);
 if(max(delta.r,max(delta.g,delta.b))>uCloudShadowCacheLimits.z)return false;
 tau=max(value.r,0.);return true;
}
`;
 // Precomputed 8-corner quality gate: half of the raw-column allowance is reserved
 // for spatial/height interpolation, half for current-source mismatch. For a convex weighted
 // raw value this guarantees the original per-corner raw-column gate by triangle inequality.
 const MASK_VERTEX='#version 300 es\nconst vec2 P[3]=vec2[3](vec2(-1.,-1.),vec2(3.,-1.),vec2(-1.,3.));void main(){gl_Position=vec4(P[gl_VertexID],0.,1.);}';
 const MASK_FRAGMENT=`#version 300 es
precision highp float;precision highp int;precision highp sampler2DArray;
uniform sampler2DArray uSource;uniform ivec2 uSize;uniform int uLayer;uniform vec3 uLimits;
out vec4 color;
void main(){
 ivec2 cell=ivec2(gl_FragCoord.xy);float minTau=1.e30,maxTau=-1.e30;
 vec3 low=vec3(1.e30),high=vec3(-1.e30);bool safe=true;
 for(int zi=0;zi<2;zi++)for(int yi=0;yi<2;yi++)for(int xi=0;xi<2;xi++){
  int x=(cell.x+xi)%uSize.x,y=clamp(cell.y+yi,0,uSize.y-1);
  vec4 c=texelFetch(uSource,ivec3(x,y,uLayer+zi),0);
  if(any(isnan(c))||any(isinf(c))||c.r<0.||c.r>uLimits.z)safe=false;
  minTau=min(minTau,c.r);maxTau=max(maxTau,c.r);low=min(low,c.gba);high=max(high,c.gba);
 }
 vec3 span=high-low;
 if(maxTau-minTau>uLimits.x||max(span.r,max(span.g,span.b))>uLimits.y*.5)safe=false;
 color=vec4(safe?1.:0.,0.,0.,1.);
}`;
 const GLSL_MASKED=GLSL_DOMAIN+`
// R8 precomputed cell quality, nearest texelFetch. Parent must bind a dummy complete array
// to the quality unit while unallocated, exactly like the main cache's dummy array.
uniform highp sampler2DArray uCloudShadowCache;
uniform highp sampler2DArray uCloudShadowCacheQuality;
uniform bool uCloudShadowCacheReady;
uniform vec3 uCloudShadowCacheSize;
uniform vec4 uCloudShadowCacheLimits;
bool cloudShadowCacheLookup(vec3 p,out float tau){
 tau=0.;if(!uCloudShadowCacheReady)return false;
 float r=length(p),thickness=CLOUD_OUT-CLOUD_IN;
 if(thickness<=0.||r<CLOUD_IN||r>=cloudShadowCacheDomainOuter())return false;
 vec3 n=p/max(r,1.e-12),sunDirection=normalize(uSunPosition-p);
 if(!cloudShadowCacheGeometryEligible(p,r,sunDirection,uCloudShadowCacheLimits.x)||abs((uWorldToEarth*n).y)>.985)return false;
 ivec3 size=ivec3(uCloudShadowCacheSize+.5);if(any(lessThan(size,ivec3(2))))return false;
 vec2 uv=geoUV(p);float layer=cloudShadowCacheLayerCoordinate(r,float(size.z));
 int z0=min(int(floor(layer)),size.z-2);float fz=clamp(layer-float(z0),0.,1.);
 ivec2 cell=ivec2(floor(uv*vec2(size.xy)-.5));cell.x=(cell.x%size.x+size.x)%size.x;cell.y=clamp(cell.y,0,size.y-1);
 if(texelFetch(uCloudShadowCacheQuality,ivec3(cell,z0),0).r<.5)return false;
 vec4 a=textureLod(uCloudShadowCache,vec3(uv,float(z0)),0.);
 vec4 b=textureLod(uCloudShadowCache,vec3(uv,float(z0+1)),0.);
 vec3 current=textureLod(uForecastClouds,forecastUV(uv),0.).rgb;
 if(any(isnan(a))||any(isinf(a))||any(isnan(b))||any(isinf(b))||any(isnan(current))||any(isinf(current)))return false;
 vec4 value=mix(a,b,fz);vec3 delta=abs(value.gba-current);
 if(max(delta.r,max(delta.g,delta.b))>uCloudShadowCacheLimits.z*.5)return false;
 tau=max(value.r,0.);return true;
}
`;
 function create(gl,options={}){
  let cfg,disposed=false,supported=false,program=null,programOwned=false,vao=null,fb=null,texture=null,uniforms=null,qualityTexture=null,qualityProgram=null,qualityProgramOwned=false,qualityUniforms=null;
  let request=null,key=null,candidateSince=0,lastAdvanceAt=-Infinity,layer=0,row=0,qualityLayer=0,qualityRow=0,startAt=null,valid=false,failureKey=null;
  let invalidations=0,builds=0,completed=0,blocks=0,qualityBlocks=0,failed=0,draws=0,lastReason=null,lastKey=null,lastInputError=null,reason='uninitialized';
  let lastCpuMs=0,maxCpuMs=0,totalCpuMs=0,buildCpuMs=0,completedBuildCpuMs=0,completedBuildElapsedMs=null;
  const identities=new WeakMap();let identitySequence=0;
  const info={version:VERSION,supported:false,format:'RGBA16F',heightMapping:'piecewise q^2: cloud bottom -> cloud top -> max(cloud top, 90km*atmosphereThickness); same shared GLSL bake and inverse',
   inputCoordinates:'Earth-fixed positions in Earth radii',sourceAlgorithm:'Host-supplied original IFS sunCloudTau quadrature (no rewritten shadow approximation)',
   reusePolicy:'Compare current sun against captured build sun; geometry, forecast revision/identity, density, physicalScale and per-layer multipliers are exact-key inputs.',
   timingScope:'CPU submission time only; no GPU duration or FPS claim',lookupPolicy:cfg?.linearFiltering?'Experimental 2 bilinear height samples and weighted-column check; no horizontal-corner variance bound':'8 corner tau/column checks, sun elevation and polar guards; false keeps exact fallback'};
  function errorText(error){return String(error&&error.message||error);}
  try{
   cfg=config(options);
   if(!gl||typeof gl.texStorage3D!=='function')throw Error('WebGL2 required');
   if(!gl.getExtension('EXT_color_buffer_float'))throw Error('EXT_color_buffer_float unavailable; use exact cloud shadow');
   if(cfg.width>gl.getParameter(gl.MAX_TEXTURE_SIZE)||cfg.height>gl.getParameter(gl.MAX_TEXTURE_SIZE)||cfg.layers>gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS))throw Error('Cache shape exceeds WebGL limits');
   const prepared=options.preparedProgram||null;
   if(prepared){
    if(!gl.isProgram(prepared)||!gl.getProgramParameter(prepared,gl.LINK_STATUS))throw Error('preparedProgram must be a linked program from this WebGL context');
   }else if(typeof options.vertex!=='string'||typeof options.fragment!=='string'||!options.vertex||!options.fragment)throw Error('Provide a linked preparedProgram or host vertex + original-shadow bake fragment');
   if(options.preparedQualityProgram&&(!gl.isProgram(options.preparedQualityProgram)||!gl.getProgramParameter(options.preparedQualityProgram,gl.LINK_STATUS)))throw Error('preparedQualityProgram must be a linked program from this WebGL context');
   supported=true;reason='awaiting-inputs';
  }catch(error){supported=false;reason=errorText(error);}
  function textureId(t){if(!t||typeof t!=='object')return null;if(!identities.has(t))identities.set(t,++identitySequence);return identities.get(t);}
  function snapshot(){
   const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE0);
   const state={active,tex2D:gl.getParameter(gl.TEXTURE_BINDING_2D),texArray:gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY),sampler:gl.getParameter(gl.SAMPLER_BINDING),
    program:gl.getParameter(gl.CURRENT_PROGRAM),vao:gl.getParameter(gl.VERTEX_ARRAY_BINDING),draw:gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),read:gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),
    viewport:Array.from(gl.getParameter(gl.VIEWPORT)),scissor:Array.from(gl.getParameter(gl.SCISSOR_BOX)),mask:Array.from(gl.getParameter(gl.COLOR_WRITEMASK)),
    enables:[gl.BLEND,gl.DEPTH_TEST,gl.CULL_FACE,gl.SCISSOR_TEST,gl.STENCIL_TEST,gl.DITHER,gl.RASTERIZER_DISCARD].map(k=>[k,gl.isEnabled(k)])};
   gl.activeTexture(active);return state;
  }
  function restore(s){
   gl.useProgram(s.program);gl.bindVertexArray(s.vao);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,s.draw);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,s.read);
   gl.viewport(...s.viewport);gl.scissor(...s.scissor);gl.colorMask(...s.mask);
   for(const[k,on]of s.enables)if(on)gl.enable(k);else gl.disable(k);
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,s.tex2D);gl.bindTexture(gl.TEXTURE_2D_ARRAY,s.texArray);gl.bindSampler(0,s.sampler);gl.activeTexture(s.active);
  }
  function clean(){
   if(program&&programOwned)gl.deleteProgram(program);if(vao)gl.deleteVertexArray(vao);if(fb)gl.deleteFramebuffer(fb);if(texture)gl.deleteTexture(texture);
   if(qualityTexture)gl.deleteTexture(qualityTexture);if(qualityProgram&&qualityProgramOwned)gl.deleteProgram(qualityProgram);
   program=vao=fb=texture=uniforms=qualityTexture=qualityProgram=qualityUniforms=null;
  }
  function compile(type,src){const sh=gl.createShader(type);if(!sh)throw Error('Shader allocation failed');try{gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error('Cache shader compile: '+gl.getShaderInfoLog(sh));return sh;}catch(error){gl.deleteShader(sh);throw error;}}
  function allocate(){
   if(program&&texture)return;
   let v=null,f=null,p=null;
   try{
    if(options.preparedProgram){
     program=options.preparedProgram;programOwned=options.takeOwnership===true;
     uniforms=Object.fromEntries(BAKE_UNIFORMS.map(n=>[n,options.preparedUniforms&&Object.prototype.hasOwnProperty.call(options.preparedUniforms,n)?options.preparedUniforms[n]:gl.getUniformLocation(program,n)]));
    }else{
     v=compile(gl.VERTEX_SHADER,options.vertex);f=compile(gl.FRAGMENT_SHADER,options.fragment);p=gl.createProgram();if(!p)throw Error('Program allocation failed');
     gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('Cache program link: '+gl.getProgramInfoLog(p));
     program=p;programOwned=true;p=null;uniforms=Object.fromEntries(BAKE_UNIFORMS.map(n=>[n,gl.getUniformLocation(program,n)]));
    }
    for(const required of ['uShadowCacheLayer','uForecastClouds','uSunPosition'])if(uniforms[required]===null||uniforms[required]===undefined)throw Error('Bake program missing required uniform '+required);
    vao=gl.createVertexArray();fb=gl.createFramebuffer();texture=gl.createTexture();if(!vao||!fb||!texture)throw Error('Cache resource allocation failed');
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);gl.bindSampler(0,null);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,cfg.tauOnly?gl.R16F:gl.RGBA16F,cfg.width,cfg.height,cfg.layers);
    for(const n of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D_ARRAY,n,cfg.linearFiltering?gl.LINEAR:gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_R,gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fb);gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,texture,0,0);gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    if(gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error((cfg.tauOnly?'R16F':'RGBA16F')+' cloud shadow framebuffer incomplete');
    if(cfg.qualityMask){
     let qv=null,qf=null;
     try{
      if(options.preparedQualityProgram){qualityProgram=options.preparedQualityProgram;qualityProgramOwned=options.takeQualityOwnership===true;}
       else{qv=compile(gl.VERTEX_SHADER,MASK_VERTEX);qf=compile(gl.FRAGMENT_SHADER,MASK_FRAGMENT);qualityProgram=gl.createProgram();qualityProgramOwned=true;if(!qualityProgram)throw Error('Mask program allocation failed');
      gl.attachShader(qualityProgram,qv);gl.attachShader(qualityProgram,qf);gl.linkProgram(qualityProgram);if(!gl.getProgramParameter(qualityProgram,gl.LINK_STATUS))throw Error('Quality mask link: '+gl.getProgramInfoLog(qualityProgram));}
      qualityUniforms=Object.fromEntries(['uSource','uSize','uLayer','uLimits'].map(n=>[n,gl.getUniformLocation(qualityProgram,n)]));
     }finally{if(qv)gl.deleteShader(qv);if(qf)gl.deleteShader(qf);}
     qualityTexture=gl.createTexture();if(!qualityTexture)throw Error('Quality texture allocation failed');gl.bindTexture(gl.TEXTURE_2D_ARRAY,qualityTexture);
     gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,gl.R8,cfg.width,cfg.height,cfg.layers-1);
     for(const n of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D_ARRAY,n,gl.NEAREST);
     gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
     gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,qualityTexture,0,0);
     if(gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('R8 quality framebuffer incomplete');
    }
    const e=gl.getError();if(e!==gl.NO_ERROR)throw Error('Cache allocation GL error '+e);
   }catch(error){if(p)gl.deleteProgram(p);clean();throw error;}
   finally{if(v)gl.deleteShader(v);if(f)gl.deleteShader(f);}
  }
  function invalidate(why,nextKey,now){
   if(key!==null||valid||layer||row)invalidations++;
   valid=false;reason=why;lastReason=why;key=nextKey;lastKey=nextKey;candidateSince=now;lastAdvanceAt=-Infinity;layer=row=qualityLayer=qualityRow=0;startAt=null;buildCpuMs=0;failureKey=null;
  }
  function inputs(value){
   const sun=list3(value.sunEarth),forecastDensity=list3(value.forecastDensity||[1,1,1]),id=textureId(value.forecastTexture);
   if(!sun||Math.hypot(...sun)<=0)throw Error('sunEarth must be a finite nonzero Earth-fixed vector');
   if(!id)throw Error('forecastTexture required');
   const cloudBaseKm=finite(value.cloudBaseKm,NaN),cloudHeight=finite(value.cloudHeight,NaN),atmosphereThickness=finite(value.atmosphereThickness,1),density=finite(value.density,NaN);
   if(!Number.isFinite(cloudBaseKm)||cloudBaseKm<0||!Number.isFinite(cloudHeight)||cloudHeight<=0||!Number.isFinite(atmosphereThickness)||atmosphereThickness<=0||!Number.isFinite(density)||density<0||!forecastDensity||forecastDensity.some(v=>v<0))throw Error('Finite nonnegative cloud geometry/density and layer multipliers required');
   const steps=clamp(Math.floor(finite(value.steps,24)),1,24),physicalScale=!!value.physicalScale,cloudSource=clamp(Math.floor(finite(value.cloudSource,0)),0,2);
   const revision=value.forecastRevision===undefined?0:value.forecastRevision;
   if(typeof revision!=='number'&&typeof revision!=='string')throw Error('forecastRevision must be a number or string');
   return {sunEarth:sun,forecastDensity,texture:value.forecastTexture,key:JSON.stringify({forecastTexture:id,forecastRevision:revision,cloudSource,cloudBaseKm,cloudHeight,atmosphereThickness,density,physicalScale,forecastDensity,steps,mode:'ifs'}),cloudBaseKm,cloudHeight,atmosphereThickness,density,physicalScale,steps,cloudSource};
  }
  function update(value={}){
   if(disposed)return {pending:false,valid:false,reason:'disposed'};
   if(!supported)return {pending:false,valid:false,reason};
   const now=finite(value.now,clock()),enabled=value.enabled!==false&&(value.mode===undefined||value.mode==='ifs');
   if(!enabled){if(key!==null||valid)invalidate('disabled',null,now);request=null;reason='disabled';return {pending:false,valid:false,reason};}
   let next;try{next=inputs(value);lastInputError=null;}catch(error){valid=false;request=null;key=null;lastInputError=errorText(error);reason='invalid-inputs: '+lastInputError;return {pending:false,valid:false,reason};}
   if(next.key!==key){invalidate('inputs-changed',next.key,now);request=next;}
   else{
    const drift=sunDifference(request.sunEarth,next.sunEarth);
    if(drift.angleDeg>cfg.sunAngleToleranceDeg+1e-10||drift.distanceRelative>cfg.sunDistanceRelativeTolerance){invalidate('sun-expired',next.key,now);request=next;}
   }
   if(failureKey===key)return {pending:false,valid:false,reason};
   if(valid){reason='valid';return {pending:false,valid:true,reason};}
   if(now<candidateSince){candidateSince=now;lastAdvanceAt=-Infinity;}
   if(now-candidateSince<cfg.stableMs){reason='waiting-for-stable-inputs';return {pending:true,valid:false,reason};}
   if(now===lastAdvanceAt)return {pending:true,valid:false,reason:'already-advanced-this-frame'};
   if(gl.isContextLost()){valid=false;reason='context-lost';failureKey=key;return {pending:false,valid:false,reason};}
   const existing=gl.getError();if(existing!==gl.NO_ERROR){valid=false;failed++;reason='pre-existing GL error '+existing;failureKey=key;return {pending:false,valid:false,reason};}
   const beginCpu=clock();let state;
   try{
    state=snapshot();allocate();
    const baking=layer<cfg.layers;
    gl.useProgram(baking?program:qualityProgram);gl.bindVertexArray(vao);gl.activeTexture(gl.TEXTURE0);gl.bindSampler(0,null);
    if(baking)gl.bindTexture(gl.TEXTURE_2D,request.texture);else gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fb);gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,baking?texture:qualityTexture,0,baking?layer:qualityLayer);gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    if(gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Cloud shadow layer framebuffer incomplete');
    gl.viewport(0,0,cfg.width,cfg.height);for(const n of [gl.BLEND,gl.DEPTH_TEST,gl.CULL_FACE,gl.STENCIL_TEST,gl.DITHER,gl.RASTERIZER_DISCARD])gl.disable(n);
    const rows=Math.min(baking?cfg.rowsPerUpdate:cfg.qualityRowsPerUpdate,cfg.height-(baking?row:qualityRow));
    gl.enable(gl.SCISSOR_TEST);gl.scissor(0,baking?row:qualityRow,cfg.width,rows);gl.colorMask(true,true,true,true);
    if(baking){
     gl.uniform1i(uniforms.uShadowCacheLayer,layer);gl.uniform2f(uniforms.uShadowCacheSize,cfg.width,cfg.height);gl.uniform1i(uniforms.uShadowCacheLayers,cfg.layers);
     gl.uniform1i(uniforms.uForecastClouds,0);gl.uniform1i(uniforms.uCloudSource,request.cloudSource);gl.uniform1i(uniforms.uForecastActive,1);gl.uniform1f(uniforms.uCloudBaseKm,request.cloudBaseKm);gl.uniform1f(uniforms.uCloudHeight,request.cloudHeight);gl.uniform1f(uniforms.uAtmosphereThickness,request.atmosphereThickness);gl.uniform1f(uniforms.uDensity,request.density);gl.uniform1i(uniforms.uPhysicalScale,request.physicalScale?1:0);
     gl.uniform3fv(uniforms.uForecastDensity,request.forecastDensity);gl.uniform1i(uniforms.uCloudIntegralSamples,request.steps);gl.uniform3fv(uniforms.uSunPosition,request.sunEarth);gl.uniformMatrix3fv(uniforms.uWorldToEarth,false,IDENTITY);
    }else{
     gl.uniform1i(qualityUniforms.uSource,0);gl.uniform2i(qualityUniforms.uSize,cfg.width,cfg.height);gl.uniform1i(qualityUniforms.uLayer,qualityLayer);gl.uniform3f(qualityUniforms.uLimits,cfg.maxTauCornerRange,cfg.maxForecastCornerDelta,cfg.maxTau);
    }
    if(startAt===null){startAt=now;builds++;}
    gl.drawArrays(gl.TRIANGLES,0,3);draws++;const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('Cloud shadow '+(baking?'bake':'quality')+' GL error '+error);
    lastAdvanceAt=now;
    if(baking){row+=rows;blocks++;if(row>=cfg.height){row=0;layer++;}}
    else{qualityRow+=rows;qualityBlocks++;if(qualityRow>=cfg.height){qualityRow=0;qualityLayer++;}}
    if(layer===cfg.layers&&(!cfg.qualityMask||qualityLayer===cfg.layers-1)){valid=true;reason='valid';completed++;completedBuildElapsedMs=now-startAt;}
    else reason=baking?'building':'building-quality-mask';
   }catch(error){valid=false;failed++;reason=errorText(error);lastReason=reason;failureKey=key;}
   finally{
    if(state)try{restore(state);}catch(error){valid=false;failed++;reason='State restore failed: '+errorText(error);failureKey=key;}
    lastCpuMs=Math.max(0,clock()-beginCpu);maxCpuMs=Math.max(maxCpuMs,lastCpuMs);totalCpuMs+=lastCpuMs;buildCpuMs+=lastCpuMs;if(valid)completedBuildCpuMs=buildCpuMs;
   }
   return {pending:!valid&&failureKey!==key,valid,reason};
  }
  function bind(locations,unit=2,qualityUnit=4){
   const ready=!!(supported&&!disposed&&valid);
   if(!gl||disposed||typeof gl.uniform1i!=='function')return ready;
   const u=locations||{};
   // Only the requested array texture unit is intentionally changed; caller's active unit is retained.
   const max=gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS);if(!Number.isInteger(unit)||unit<0||unit>=max){valid=false;reason='Invalid cloud shadow sampler unit '+unit;if(u.uCloudShadowCacheReady!==undefined)gl.uniform1i(u.uCloudShadowCacheReady,0);return false;}
   if(texture){const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);gl.activeTexture(active);}
   if(qualityTexture){
    if(!Number.isInteger(qualityUnit)||qualityUnit<0||qualityUnit>=max||qualityUnit===unit){valid=false;reason='Invalid quality sampler unit '+qualityUnit;if(u.uCloudShadowCacheReady!==undefined)gl.uniform1i(u.uCloudShadowCacheReady,0);return false;}
    const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE0+qualityUnit);gl.bindTexture(gl.TEXTURE_2D_ARRAY,qualityTexture);gl.activeTexture(active);
   }
   if(u.uCloudShadowCacheQuality!==undefined)gl.uniform1i(u.uCloudShadowCacheQuality,qualityUnit);
   if(u.uCloudShadowCache!==undefined)gl.uniform1i(u.uCloudShadowCache,unit);
   if(u.uCloudShadowCacheReady!==undefined)gl.uniform1i(u.uCloudShadowCacheReady,ready?1:0);
   if(cfg&&u.uCloudShadowCacheSize!==undefined)gl.uniform3f(u.uCloudShadowCacheSize,cfg.width,cfg.height,cfg.layers);
   if(cfg&&u.uCloudShadowCacheLimits!==undefined)gl.uniform4f(u.uCloudShadowCacheLimits,cfg.minSunMu,cfg.maxTauCornerRange,cfg.maxForecastCornerDelta,cfg.maxTau);
   return ready;
  }
  function diagnostics(){return {...info,format:cfg?.tauOnly?'R16F':'RGBA16F',tauOnly:cfg?.tauOnly??false,supported,disposed,valid,pending:!!(supported&&!disposed&&!valid&&request&&failureKey!==key),reason,lastReason,lastInputError,
   width:cfg?.width??0,height:cfg?.height??0,layers:cfg?.layers??0,rowsPerUpdate:cfg?.rowsPerUpdate??0,stableMs:cfg?.stableMs??0,
   filtering:cfg?.linearFiltering?'LINEAR':'NEAREST',qualityMask:cfg?.qualityMask??false,qualityAllocated:!!qualityTexture,qualityRowsPerUpdate:cfg?.qualityRowsPerUpdate??0,lookupPolicy:cfg?.tauOnly?'R16F tau only; host scalar-only lookup required; raw-column guards unavailable':cfg?.qualityMask?'R8 precomputed 8-corner tau/raw range; 2 filtered layers/current raw half-tolerance':cfg?.linearFiltering?'Experimental 2 bilinear height samples and weighted-column check; no horizontal-corner variance bound':info.lookupPolicy,
   allocated:!!texture,storageBytes:(texture?cfg.width*cfg.height*cfg.layers*(cfg.tauOnly?2:8):0)+(qualityTexture?cfg.width*cfg.height*(cfg.layers-1):0),plannedStorageBytes:cfg?cfg.width*cfg.height*(cfg.layers*(cfg.tauOnly?2:8)+(cfg.qualityMask?cfg.layers-1:0)):0,
   layer,row,qualityLayer,qualityRow,progress:valid?1:cfg?(layer*cfg.height+row+qualityLayer*cfg.height+qualityRow)/(cfg.height*(cfg.layers+(cfg.qualityMask?cfg.layers-1:0))):0,builds,completedBuilds:completed,invalidations,blocks,qualityBlocks,draws,failures:failed,
   lastKey,lastCpuMs,maxCpuMs,totalCpuMs,lastBuildCpuMs:completedBuildCpuMs,lastBuildElapsedMs:completedBuildElapsedMs,
   atmosphereThickness:request?.atmosphereThickness??null,sunCaptured:request?.sunEarth?.slice()??null,sunAngleToleranceDeg:cfg?.sunAngleToleranceDeg??0,sunDistanceRelativeTolerance:cfg?.sunDistanceRelativeTolerance??0,
   lookupLimits:cfg?{minSunMu:cfg.minSunMu,maxTauCornerRange:cfg.maxTauCornerRange,maxForecastCornerDelta:cfg.maxForecastCornerDelta,maxTau:cfg.maxTau}:null};}
  function dispose(){if(disposed)return;valid=false;request=null;key=null;failureKey=null;disposed=true;reason='disposed';if(gl)try{clean();}catch{};}
  return Object.freeze({update,bind,diagnostics,dispose});
 }
 const api=Object.freeze({version:VERSION,qualityVertex:MASK_VERTEX,qualityFragment:MASK_FRAGMENT,defaults:DEFAULTS,uniformNames:UNIFORMS,bakeUniformNames:BAKE_UNIFORMS,glsl:GLSL,glslLinear:GLSL_LINEAR,glslMasked:GLSL_MASKED,glslDomain:GLSL_DOMAIN,create,sunDifference});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.EarthCloudShadowCache=api;
})(typeof window==='object'?window:globalThis);
