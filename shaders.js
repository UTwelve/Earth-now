'use strict';
// v0.0.28：独立IFS线性云量采样与三层艺术剖面；卫星算法保持v027。
window.EARTH_SHADERS={
vertex:`#version 300 es
precision highp float;
const vec2 P[3]=vec2[3](vec2(-1.,-1.),vec2(3.,-1.),vec2(-1.,3.));
void main(){gl_Position=vec4(P[gl_VertexID],0.,1.);}`,
fragment:`#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler2DArray;
out vec4 fragColor;
uniform vec2 uResolution,uProjection,uExposurePair;
// x: solar irradiance scale (0 = artistic), y: fixed gain, z: disk luminance, w: display-scaled city emission.
uniform vec4 uPhotometry;
uniform sampler2D uMoonMap,uMilkyWayMap;
uniform mat3 uWorldToMoon,uWorldToEqj;
uniform float uMoonMapNorm,uMoonSurfaceScale,uLightningCdM2;
uniform vec2 uSkyScale;
uniform bool uSceneLinear;
const float SCENE_CD_M2=133100./3.14159265359;
uniform float uMoonAlbedo,uMoonlight,uDarkSideFill;
uniform bool uPhysicalScale;
uniform mat3 uWorldToEarth;
uniform sampler2D uDay,uNight,uClouds,uSpecular,uLiveClouds,uHeight,uTransmittance;
uniform highp sampler2DArray uDayPolar,uCloudsPolar,uSpecularPolar,uHeightPolar;
uniform bool uLiveCloud,uHistoricalFill,uCloudAtmosShadow,uCloudInputMapped;
uniform sampler2D uForecastClouds;
uniform bool uForecastMode,uForecastActive;
uniform int uForecastLayer,uCloudSource;
uniform float uBaseThreshold;
uniform float uNormalStrength,uParallax;
uniform vec3 uSun,uSunPosition,uMoonPosition;
uniform vec3 uCameraOrigin,uCameraRight,uCameraUp,uCameraForward;
uniform float uSunRadius,uMoonRadius;
uniform bool uMoonVisible,uEclipseShadow;
uniform float uCloudBaseKm,uCloudHeight,uAtmosphereThickness,uCloudRefinement,uCloudJitter,uOceanRoughness;
uniform float uTime,uZoom,uDensity,uCity,uUplight,uExposure,uCloudDrift,uScatter;
uniform vec3 uForecastDensity;
uniform int uSteps,uAtmosSteps,uDebug,uCloudIntegralSamples,uTerrainSamples,uTerrainGradientSamples,uCityBounceSamples;
uniform bool uHasSpecular;
/* v0.3.0：全球闪电（Blitzortung）。uLightning=近期闪电强度图，uFlashes=正在闪的事件（经度,纬度,强度）。 */
uniform float uLightningGain,uLightningRadius;uniform int uFlashCount;uniform vec3 uFlashes[32];
const float PI=3.14159265359;
const float R=1.;
const float KM=1./6371.;
// 艺术几何高度：所有云密度、柱积分、太阳遮挡与云底光共用同一壳层。
#define CLOUD_IN (1.+uCloudBaseKm*KM)
#define CLOUD_OUT (CLOUD_IN+11.8*KM*uCloudHeight)
#define ATM (1.+90.*KM*uAtmosphereThickness)
const vec3 BETA_R=vec3(.005802,.013558,.033100)*6371.;
const vec3 BETA_O=vec3(.000650,.001881,.000085)*6371.;
const float BETA_MS=.003996*6371.;
const float BETA_ME=.004440*6371.;
// 只在分支前计算球面方向导数，不对经度/循环内取导数。
vec3 surfaceDx,surfaceDy,viewDirection,viewOrigin;
float rayFootprint;
float projectionScale(){return uProjection.x>0.?uProjection.x:.82842712;}
vec2 sphere(vec3 ro,vec3 rd,float r){float b=dot(ro,rd);vec3 closest=ro-rd*b;float d=r*r-dot(closest,closest);if(d<0.)return vec2(-1.);d=sqrt(max(d,0.));return vec2(-b-d,-b+d);}
// 远处小球先求射线到球心的垂距，避免 b*b-c 的大数相减。
vec2 bodyHit(vec3 ro,vec3 rd,vec3 center,float radius){vec3 delta=center-ro;float along=dot(delta,rd);float perpendicular=length(cross(delta,rd));if(perpendicular>radius)return vec2(-1.);float halfChord=sqrt(max((radius-perpendicular)*(radius+perpendicular),0.));return vec2(along-halfChord,along+halfChord);}
float firstHit(vec2 hit){return hit.x>0.?hit.x:hit.y>0.?hit.y:1.e20;}
// 日月角半径均从当前采样点计算；圆盘交叠解析面积区分本影、伪本影和半影。
float diskVisibility(vec3 point,vec3 source,float sourceRadius,vec3 blocker,float blockerRadius){
 vec3 s=source-point,b=blocker-point;float ds=length(s),db=length(b);
 if(db<=blockerRadius||ds<=sourceRadius)return 1.;
 if(db>=ds||dot(s,b)<=0.)return 1.;
 // 小角度避免驱动反三角近似的绝对误差放大为半影面积误差。
 float sa=clamp(sourceRadius/ds,0.,1.),sb=clamp(blockerRadius/db,0.,1.),sa2=sa*sa,sb2=sb*sb;
 float a=sa<.1?sa*(1.+sa2*(1./6.+sa2*(3./40.+sa2*5./112.))):asin(sa);
 float r=sb<.1?sb*(1.+sb2*(1./6.+sb2*(3./40.+sb2*5./112.))):asin(sb);
 float sine=length(cross(s/ds,b/db)),cosine=dot(s/ds,b/db),ratio=sine/max(cosine,1.e-20),ratio2=ratio*ratio;
 float d=cosine>0.&&ratio<.1?ratio*(1.+ratio2*(-1./3.+ratio2*(1./5.-ratio2/7.))):atan(sine,cosine);
 if(d>=a+r)return 1.;if(d<=abs(a-r))return r>=a?0.:clamp(1.-r*r/(a*a),0.,1.);
 float x=clamp((d*d+a*a-r*r)/(2.*d*a),-1.,1.),y=clamp((d*d+r*r-a*a)/(2.*d*r),-1.,1.);
 float product=max((-d+a+r)*(d+a-r)*(d-a+r)*(d+a+r),0.);
 float area=a*a*acos(x)+r*r*acos(y)-.5*sqrt(product);
 return clamp(1.-area/(PI*a*a),0.,1.);
}
float eclipseVisibility(vec3 p){return uEclipseShadow&&uMoonVisible?diskVisibility(p,uSunPosition,uSunRadius,uMoonPosition,uMoonRadius):1.;}
vec2 poleUV(vec2 uv){float v=mod(uv.y,2.);bool reflected=v>1.;return vec2(fract(uv.x+(reflected?.5:0.)),reflected?2.-v:v);}
vec3 uvDirection(vec2 uv){uv=poleUV(uv);float a=(uv.x-.5)*2.*PI,b=(uv.y-.5)*PI;return vec3(-cos(b)*cos(a),sin(b),cos(b)*sin(a));}
vec2 directionUV(vec3 n){n=normalize(n);float lon=0.;if(dot(n.xz,n.xz)>1.e-20)lon=atan(n.z,-n.x);return vec2(fract(lon/(2.*PI)+.5),atan(n.y,max(length(n.xz),1.e-20))/PI+.5);}
vec2 geoUV(vec3 p){return directionUV(uWorldToEarth*p);}
uniform vec3 uEnvMode;
vec4 envField(vec2 g){
 return textureLod(uTransmittance,(vec2(fract(g.x)*360.,128.+clamp(1.-g.y,0.,1.)*180.)+.5)/512.,0.);
}
float hash31(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float surfaceFootprint(){return max(max(length(surfaceDx),length(surfaceDy)),1.e-7);}
float physicalFootprint(vec3 p){float distanceToCamera=length(p-viewOrigin),grazing=max(abs(dot(normalize(p),viewDirection)),.015);return min(PI,distanceToCamera*projectionScale()/(max(uResolution.y,1.)*max(length(p),1.)*grazing));}
// 非极区仍沿用经纬图；tap预算不足时提升LOD，避免16tap稀疏采样。
vec4 equirectTexture(sampler2D tex,vec2 uv,float footprint,float extraLod){
 uv=poleUV(uv);vec2 size=vec2(textureSize(tex,0));float angular=max(footprint,PI/size.y);
 float span=min(1.,angular/(2.*PI*max(sin(uv.y*PI),1.e-6)));
 float lod=clamp(max(max(log2(max(angular*size.y/PI,1.)),extraLod),log2(max(span*size.x/16.,1.))),0.,log2(max(size.x,size.y)));
 int taps=int(clamp(ceil(span*size.x/exp2(lod)),1.,16.));vec4 result=vec4(0.);
 for(int i=0;i<taps;i++){float offset=(float(i)+.5)/float(taps)-.5;result+=textureLod(tex,poleUV(uv+vec2(offset*span,0.)),lod);}
 return result/float(taps);
}
// 南北极独立array层，正射坐标在极点无奇点，mipmap不跨半球混色。
vec4 sphericalTexture(sampler2D tex,sampler2DArray polar,vec2 uv,float footprint,float extraLod){
 uv=poleUV(uv);float latitude=abs(uv.y-.5)*180.,blend=smoothstep(60.,70.,latitude);
 vec4 cap=vec4(0.),result=vec4(0.);
 if(blend>0.){
  vec3 n=uvDirection(uv);float capRadius=.57357643635;
  float angular=max(footprint,exp2(extraLod)*PI/float(textureSize(tex,0).y));
  float lod=clamp(log2(max(angular*float(textureSize(polar,0).x)/(2.*capRadius),1.)),0.,log2(float(textureSize(polar,0).x)));
  cap=textureLod(polar,vec3(n.xz/(2.*capRadius)+.5,n.y>=0.?1.:0.),lod);
 }
 // 单一出口避免ANGLE把多层内联的返回值合并成未初始化临时量。
 if(blend<1.)result=mix(equirectTexture(tex,uv,footprint,extraLod),cap,blend);
 else result=cap;
 return result;
}
vec4 periodicTexture(sampler2D tex,sampler2DArray polar,vec2 uv){return sphericalTexture(tex,polar,uv,surfaceFootprint(),0.);}
vec4 cloudTextureAt(sampler2D tex,sampler2DArray polar,vec3 p){return sphericalTexture(tex,polar,geoUV(p),physicalFootprint(p),0.);}
float observationMask(vec3 p){float latitude=abs(geoUV(p).y-.5)*180.;return 1.-smoothstep(65.5,67.5,latitude);}
float cloudMap(vec3 p){
 if(!uLiveCloud&&!uHistoricalFill)return 0.;
 float history=uHistoricalFill?cloudTextureAt(uClouds,uCloudsPolar,p).r:0.;
 if(!uLiveCloud)return history;
 float mask=observationMask(p);
 // 采样后约束覆盖，阻止mipmap/多tap把低纬有效输入漏到零覆盖极区。
 vec2 observed=mask>0.?equirectTexture(uLiveClouds,geoUV(p),physicalFootprint(p),0.).rg:vec2(0.);
 float coverage=min(clamp(observed.g,0.,1.),mask);
 // MUMI直采样在此映射一次；HD合成图已经映射，不能重复去门限。
 float signal=0.;
 if(observed.g>.00001){
  if(uCloudInputMapped)signal=observed.r*(coverage/observed.g);
  else if(uBaseThreshold<1.)signal=clamp((observed.r/observed.g-uBaseThreshold)/(1.-uBaseThreshold),0.,1.)*coverage;
 }
 return signal+history*(1.-coverage);
}
vec2 forecastUV(vec2 g){vec2 size=vec2(textureSize(uForecastClouds,0));return vec2(fract(g.x+.5/size.x),((1.-g.y)*(size.y-1.)+.5)/size.y);}
// Two staggered, smoothly reset traces. Wind drives displacement, not forecast time.
vec3 flowSample(vec2 g){
 vec2 velocity=(envField(g).rg*255.-128.)*.5;
 float c=cos((g.y-.5)*PI);
 // Preserve the vector heading; bound stretch at jets and attenuate near the poles.
 float strength=uEnvMode.x*min(1.,18./max(.01,length(velocity)));
 vec2 delta=velocity*vec2(.5/max(c,.18),1.)*(48000./20015087.)*strength*smoothstep(0.,.18,c);
 // Latitude bands reset at different times, so the whole cloud field never fades at once.
 float a=fract(uEnvMode.z/12.+g.y*1.75),b=fract(a+.5);
 vec2 uvA=forecastUV(g-delta*(a-.5)),uvB=forecastUV(g-delta*(b-.5));
 return mix(textureLod(uForecastClouds,uvA,0.).rgb,textureLod(uForecastClouds,uvB,0.).rgb,smoothstep(.19,.81,abs(2.*a-1.)));
}
vec3 forecastProfiles(float h){
 float q=1.-h;
 // 共享壳层的平滑艺术剖面；每层积分为1，避免几何拉伸放大固定断带。
 return vec3(20.*h*q*q*q,30.*h*h*q*q,20.*h*h*h*q);
}
float densityAt(vec3 p){
 if(uForecastMode){
  if(!uForecastActive)return 0.;
  float h=(length(p)-CLOUD_IN)/(CLOUD_OUT-CLOUD_IN);if(h<0.||h>1.)return 0.;
  // 上传时覆盖率转半浮点艺术柱消光；采样后不重复映射，避免步进内对数。
  vec2 gUV=geoUV(p);
  vec3 tau=uEnvMode.x>0.?flowSample(gUV):textureLod(uForecastClouds,forecastUV(gUV),0.).rgb;
   if(uCloudSource>0){float q=h*(1.-h);return tau.r*(30.*q*q)*uDensity/(CLOUD_OUT-CLOUD_IN);}
  // 多层消光相加采用随机重叠近似；不是卫星透明度/真实层高反演。
  if(uPhysicalScale){
   // WMO temperate reference levels. This is a normalized height profile using predicted coverage.
   // v0.1.2：相邻高度带重叠（低 0-3.5、中 1.5-8、高 5-13 km），平滑钟形 30b^2(1-b)^2，每层积分仍为 1，消除 2 km 断缝。
   vec3 band=clamp((vec3(h*13.)-vec3(0.,1.5,5.))/vec3(3.5,6.5,8.),0.,1.);
   // Reference bands scale with corrected shell thickness; each vertical column stays normalized.
    vec3 bb=band*(1.-band);vec3 profile=30.*bb*bb/(vec3(3.5,6.5,8.)*((11.8*KM*uCloudHeight)/13.));
   return dot(tau*uForecastDensity,profile)*uDensity;
  }
  return dot(tau*uForecastDensity,forecastProfiles(h))*uDensity/(CLOUD_OUT-CLOUD_IN);
 }
 float h=(length(p)-CLOUD_IN)/(CLOUD_OUT-CLOUD_IN);if(h<0.||h>1.)return 0.;
 float m=cloudMap(p),weather=smoothstep(.12,.85,m);
 float top=.19+.76*weather;
 float profile=smoothstep(0.,.14,h)*(1.-smoothstep(top*.56,top,h));
 // Optical proxy, not retrieved extinction or height. No invented observation motion.
 // 密度反比补偿几何拉伸，保持近似垂直柱光学厚度；斜视路径仍随几何变化。
 return pow(max(m-.09,0.),1.2)*profile*uDensity*3200./uCloudHeight;
}
float columnTau(vec3 p){
 int samples=clamp(uCloudIntegralSamples,1,12);vec3 n=normalize(p);
 float dt=(CLOUD_OUT-CLOUD_IN)/float(samples),tau=0.;
 for(int j=0;j<samples;j++)tau+=densityAt(n*(CLOUD_IN+(float(j)+.5)*dt))*dt;
 return tau;
}
// v1.5.1: structured two-interval/two-half quadrature. Same radial nodes and budget as v1.5.0;
// avoid re-entering the generic cursor state machine for every density sample.
float sunCloudIntervals(vec3 p,vec3 direction,vec2 first,vec2 second,int count){
 float b=dot(p,direction),impact=length(p-direction*b),height=CLOUD_OUT-CLOUD_IN;
 int samples=clamp(uCloudIntegralSamples,1,24);float tau=0.;
 if(height<=0.)return 0.;
 for(int segmentIndex=0;segmentIndex<2;segmentIndex++){
  if(segmentIndex>=count)break;
  vec2 interval=segmentIndex==0?first:second;float lo=interval.x,hi=interval.y;
  if(hi<=lo)continue;
  float closest=clamp(-b,lo,hi),segmentTau=0.;
  int halfIndex=closest<=lo?1:0,halfEnd=closest>=hi?1:2;
  for(int branch=0;branch<2;branch++){
   if(branch<halfIndex||branch>=halfEnd)continue;
   float a=branch==0?lo:closest,c=branch==0?closest:hi,side=branch==0?-1.:1.;
   if(c<=a)continue;
   float qa=sqrt(clamp((length(p+direction*a)-CLOUD_IN)/height,0.,1.));
   float qc=sqrt(clamp((length(p+direction*c)-CLOUD_IN)/height,0.,1.)),ta=a;
   for(int j=0;j<24;j++){
    if(j>=samples)break;
    float fraction=float(j+1)/float(samples),q=mix(qa,qc,fraction),r=CLOUD_IN+height*q*q;
    float tb=j==samples-1?c:qa==qc?mix(a,c,fraction):clamp(-b+side*sqrt(max((r-impact)*(r+impact),0.)),ta,c);
    float dt=max(tb-ta,0.);segmentTau+=densityAt(p+direction*((ta+tb)*.5))*dt;ta=tb;
   }
  }
  tau+=segmentTau;
 }
 return tau;
}
float sunCloudTauExact(vec3 p){
 if(uDensity<=0.||(uForecastMode?!uForecastActive:(!uLiveCloud&&!uHistoricalFill)))return 0.;
 vec3 direction=normalize(uSunPosition-p);vec2 outer=sphere(p,direction,CLOUD_OUT);if(outer.y<=0.)return 0.;
 float lo=max(outer.x,0.),hi=outer.y;vec2 inner=sphere(p,direction,CLOUD_IN);
 vec2 first=vec2(lo,hi),second=vec2(0.);int segmentCount=1;
 if(!(inner.y<=lo||inner.x>=hi)){
  first.y=min(hi,inner.x);second=vec2(max(lo,inner.y),hi);segmentCount=2;
 }
 return sunCloudIntervals(p,direction,first,second,segmentCount);
}
// v1.6.0: cache lookup is injected for IFS only; satellite keeps the original integral.
float sunCloudTau(vec3 p){return sunCloudTauExact(p);}
// 边界和 Rayleigh/Mie/臭氧剖面同比缩放；密度除倍数保持垂直柱厚，大气外严格为零。
vec3 airDensity(vec3 p){if(length(p)>ATM)return vec3(0.);float h=max(length(p)-1.,0.)/KM/uAtmosphereThickness;return vec3(exp(-h/8.),exp(-h/1.2),max(0.,1.-abs(h-25.)/15.))/uAtmosphereThickness;}
// v0.0.54：粉末效应密度尺度（以世界单位密度计）。
const float CLOUD_POWDER=6.e3;
vec3 airExtinction(vec3 d){return BETA_R*d.x+vec3(BETA_ME*d.y)+BETA_O*d.z;}
${window.EarthAirglow.glsl}

// 550 nm column distributed over a 1.5 km exponential layer. Dust only changes colour.
vec3 aerosolColumn(vec3 p){
 vec2 data=envField(geoUV(p)).ba;
 float h=max(length(p)-1.,0.)/KM/uAtmosphereThickness;
 return (4.*data.x*data.x*exp(-h/1.5))*mix(vec3(.91,1.,1.13),vec3(.8,1.,1.34),data.y);
}
vec3 directionalAir(vec3 p,vec3 direction,float angularRadius){
 float r=max(length(p),1.000001),mu=dot(p/r,direction),horizon=-sqrt(max(1.-1./(r*r),0.));
 float visible=smoothstep(-angularRadius,angularRadius,asin(clamp(mu,-1.,1.))+acos(1./r));if(visible<=0.)return vec3(0.);
 if(r>ATM){vec2 entry=sphere(p,direction,ATM);if(entry.y<=0.||entry.x<0.)return vec3(visible);p+=direction*entry.x;r=length(p);mu=dot(p/r,direction);horizon=-sqrt(max(1.-1./(r*r),0.));}
 float q=sqrt(clamp((max(mu,horizon)-horizon)/(1.-horizon),0.,1.)),v=pow(clamp((r-1.)/(ATM-1.),0.,1.),.25);
 vec3 trans=textureLod(uTransmittance,(vec2(q,v)*vec2(255.,127.)+.5)/512.,0.).rgb*visible;
 if(uEnvMode.y>0.)trans*=exp(-aerosolColumn(p)/max(mu,.08));
 return trans;
}
vec3 sunAir(vec3 p){return directionalAir(p,normalize(uSunPosition-p),asin(clamp(uSunRadius/length(uSunPosition-p),0.,1.)));}
vec3 moonAir(vec3 p){return directionalAir(p,normalize(uMoonPosition-p),asin(clamp(uMoonRadius/length(uMoonPosition-p),0.,1.)));}
// 艺术照度代理：云只在晨昏窗口提前亮灯，不能把正午厚云当作夜晚。
// 地表灯与云底投影地表使用同一个门控，不推断真实照度或城市用电。
float localCityGate(vec3 surfacePoint,float cloudSolarTau,float visibleSun){
 vec3 n=normalize(surfacePoint),sunDirection=normalize(uSunPosition-surfacePoint);
 float mu=dot(n,sunDirection),geometricNight=1.-smoothstep(-.20,.06,mu);
 float twilightWindow=smoothstep(-.20,-.03,mu)*(1.-smoothstep(.02,.16,mu));
 float cloudOcclusion=1.-exp(-max(cloudSolarTau,0.));
 float totalEclipseGate=(1.-smoothstep(.005,.06,visibleSun))*smoothstep(-.02,.08,mu);
 return clamp(max(geometricNight,max(twilightWindow*cloudOcclusion,totalEclipseGate)),0.,1.);
}
float hg(float c,float g){return (1.-g*g)/max(pow(1.+g*g-2.*g*c,1.5),.001);}
vec3 cityEmission(vec3 c){vec2 warm=max(c.rg-vec2(c.b),vec2(0.));return vec3(warm,min(warm.r,warm.g)*.20);}
// VIIRS is a scalar annual radiance field, never an sRGB photo. Explicit display proxy,
// not a calibrated conversion of nW/cm²/sr into photopic cd/m². Preserve linear ratios.
${window.EarthViirsNight.glsl.replace('uniform highp sampler2D uViirsBase,uViirsPage;', '#define uViirsBase uNight\nuniform highp sampler2D uViirsPage;')}
vec3 viirsDisplayEmission(float radiance){vec3 warm=vec3(1.,.62,.28);return warm*(max(radiance,0.)/1000.);}
vec3 nightEmissionAt(vec2 uv,float footprint){
 if(uViirsReady)return viirsDisplayEmission(viirsRadiance(uv,footprint));
 return cityEmission(equirectTexture(uNight,uv,footprint,0.).rgb);
}
${window.EarthNightBlur?window.EarthNightScatter.glsl.replace("vec3 viirsBlurredNight", "vec3 runtimeNightBlur")+window.EarthNightBlur.glsl:window.EarthNightScatter.glsl}
${window.EarthSurfaceStream?window.EarthSurfaceStream.glsl:'vec3 surfaceDetailAlbedo(vec2 uv,float angularFootprint,vec3 base){return base;}'}
vec3 blurredNight(vec2 uv,float radius){float angular=max(radius,1.)*PI/float(textureSize(uNight,0).y);
 if(uViirsReady)return ${window.EarthNightBlur?"prebakedNight":"viirsBlurredNight"}(uv,radius);
 return cityEmission(equirectTexture(uNight,uv,angular,0.).rgb);
}
float lightningAt(vec3 p){
 /* v0.3.1：只算正在闪的点；uLightningRadius 为闪光照亮的地面半径（km） */
 vec3 g=normalize(uWorldToEarth*p);float flash=0.,r=max(uLightningRadius,5.),cutoff=cos(r*3./6371.);
 for(int f=0;f<32;f++){if(f>=uFlashCount)break;vec3 e=uFlashes[f];float la=radians(e.y),lo=radians(e.x);vec3 q=vec3(-cos(la)*cos(lo),sin(la),cos(la)*sin(lo));float c=dot(g,q);if(c<cutoff)continue;float d=acos(min(c,1.))*6371.;flash+=e.z*exp(-d*d/(2.*r*r));}
 return flash*(uSceneLinear?max(uLightningCdM2,0.)/SCENE_CD_M2:14.)*uLightningGain;
}
vec3 cityBounce(vec3 p){
 float tau=columnTau(p);vec2 uv=geoUV(p);float radius=(4.+min(tau,3.)*7.)*uScatter;
 vec3 c0=vec3(0.),c1=vec3(0.);
 // 固定两次原半径采样共用调用点，保留原加权算术顺序。
 for(int i=0;i<uCityBounceSamples;i++){
  float sampleRadius=i==0?radius:radius*1.9;vec3 value=blurredNight(uv,sampleRadius);
  if(i==0)c0=value;else c1=value;
 }
 vec3 c=c0*.72+c1*.28;float l=dot(c,vec3(.2126,.7152,.0722));return (uSceneLinear?c:mix(c,vec3(1.,.63,.32)*l,.28)/(1.+l*1.8))*exp(-tau*.28);
}
float terrainHeight(vec2 uv,float lod){float footprint=exp2(lod)*PI/float(textureSize(uHeight,0).y);float land=uHasSpecular?1.-sphericalTexture(uSpecular,uSpecularPolar,uv,footprint,lod).r:1.;return sphericalTexture(uHeight,uHeightPolar,uv,footprint,lod).r*land;}
void tangentBasis(vec3 n,out vec3 t,out vec3 b){vec3 axis=abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.);t=normalize(cross(axis,n));b=cross(n,t);}
vec3 terrainGradient(vec3 n,float lod){
 vec3 t,b;tangentBasis(n,t,b);float stepAngle=max(exp2(lod)*PI/float(textureSize(uHeight,0).y),1.e-6);
 // 固定四次有序采样共用一个调用点，减少驱动内联后的纹理调用树。
 vec4 heights=vec4(0.);
 for(int i=0;i<uTerrainGradientSamples;i++){
  vec3 direction=i==0?n+t*stepAngle:i==1?n-t*stepAngle:i==2?n+b*stepAngle:n-b*stepAngle;
  float value=terrainHeight(geoUV(normalize(direction)),lod);
  if(i==0)heights.x=value;else if(i==1)heights.y=value;else if(i==2)heights.z=value;else heights.w=value;
 }
 float dx=heights.x-heights.y,dy=heights.z-heights.w;
 return (t*dx+b*dy)/(2.*stepAngle)*.00100455;
}
void terrainBasis(vec2 uv,out vec3 east,out vec3 north){float a=(uv.x-.5)*2.*PI,b=(uv.y-.5)*PI;east=transpose(uWorldToEarth)*vec3(sin(a),0.,cos(a));north=transpose(uWorldToEarth)*vec3(sin(b)*cos(a),cos(b),-sin(b)*sin(a));}
vec2 terrainUV(vec2 uv,vec3 n,vec3 view,float lod){
 if(uParallax<=0.)return uv;float facing=max(dot(n,view),0.);float fade=smoothstep(.10,.30,facing)*smoothstep(.03,.14,sin(uv.y*PI));
 vec3 east,north;terrainBasis(uv,east,north);
 vec2 offset=vec2(dot(view,east)/(2.*PI*max(sin(uv.y*PI),.12)),dot(view,north)/PI)*(.00100455*uParallax*fade/max(facing,.20));
 float previous=-1.;vec2 prevUV=uv+offset,q=prevUV;
 // 固定传入9，保持原九轮采样，避免驱动静态展开多层地形纹理调用。
 for(int i=0;i<uTerrainSamples;i++){float layer=1.-float(i)/8.;q=uv+offset*layer;float delta=terrainHeight(q,lod)-layer;if(delta>=0.)return mix(q,prevUV,clamp(delta/max(delta-previous,.00001),0.,1.));previous=delta;prevUV=q;}return uv;
}
vec3 terrainNormal(vec2 uv,vec3 base,float lod){
 if(uNormalStrength<=0.)return base;
 vec3 sampleNormal=transpose(uWorldToEarth)*uvDirection(uv),gradient=terrainGradient(sampleNormal,lod);
 return normalize(base-gradient*uNormalStrength);
}
float schlick(float cosine,float f0){return f0+(1.-f0)*pow(1.-clamp(cosine,0.,1.),5.);}
float smithG1(float cosine,float alpha2){return 2.*cosine/max(cosine+sqrt(alpha2+(1.-alpha2)*cosine*cosine),1.e-6);}
float ggxBRDF(vec3 n,vec3 l,vec3 v,float roughness,float f0){
 float nl=max(dot(n,l),0.),nv=max(dot(n,v),0.);if(nl<=0.||nv<=0.)return 0.;
 vec3 halfVector=l+v;float halfLength2=dot(halfVector,halfVector);if(halfLength2<1.e-12)return 0.;
 vec3 h=halfVector*inversesqrt(halfLength2);float nh=max(dot(n,h),0.),vh=max(dot(v,h),0.);
 float alpha=roughness*roughness,alpha2=alpha*alpha,d=nh*nh*(alpha2-1.)+1.;
 float distribution=alpha2/(PI*d*d);
 return distribution*smithG1(nl,alpha2)*smithG1(nv,alpha2)*schlick(vh,f0)/max(4.*nl*nv,1.e-6);
}
float roughDiffuse(vec3 n,vec3 l,vec3 v){
 float nl=max(dot(n,l),0.),nv=max(dot(n,v),0.),sigma2=.4225;
 float A=1.-.5*sigma2/(sigma2+.33),B=.45*sigma2/(sigma2+.09);
 vec3 lp=l-n*nl,vp=v-n*nv;float sl=length(lp),sv=length(vp);
 float azimuth=sl*sv>1.e-6?max(dot(lp,vp)/(sl*sv),0.):0.;
 return nl*(A+B*azimuth*max(sl,sv)*min(sl/max(nl,.001),sv/max(nv,.001)));
}
vec3 surface(vec3 p,vec3 rd,float cloudTau){
 vec3 base=normalize(p);vec2 rawUV=geoUV(p);float lod=clamp(log2(max(surfaceFootprint()*float(textureSize(uHeight,0).y)/PI,1.)),0.,11.);
 vec2 uv=terrainUV(rawUV,base,-rd,lod);vec3 n=terrainNormal(uv,base,lod);vec3 albedo=surfaceDetailAlbedo(uv,surfaceFootprint(),periodicTexture(uDay,uDayPolar,uv).rgb);
 if(uDebug==1)return albedo;
 if(uDebug==2)return n*.5+.5;
 vec3 sunDirection=normalize(uSunPosition-p),v=-rd;float ndl=dot(base,sunDirection),day=smoothstep(-.08,.13,ndl),visibility=eclipseVisibility(p);
 vec3 groundPoint=base*(1.+.001*KM),solar=sunAir(groundPoint)*visibility;
 float solarTau=ndl>-.20||uDebug==5?sunCloudTau(groundPoint):0.,shadow=ndl>-.00465?exp(-solarTau):1.,localTr=exp(-columnTau(p));
 float cityGate=localCityGate(base,solarTau,visibility);
 if(uDebug==4)return vec3(cityGate);
 if(uDebug==5)return vec3(1.-exp(-solarTau));
 float horizon=smoothstep(-.01,.005,ndl);
 // 明确的艺术夜侧底光，不是地照模拟；天空遮蔽随真实积分柱厚变化。
 vec3 ambient=vec3(.008,.015,.026)*day*mix(.18,1.,localTr)+vec3(.004,.006,.010)*(1.-day);
 float water=uHasSpecular?clamp(periodicTexture(uSpecular,uSpecularPolar,uv).r,0.,1.):0.;
 vec3 color;
  // 连续水域权重；海面不添加波浪法线，陆地不继承水面光泽。
  float waterF=schlick(max(dot(base,v),0.),.0204),landF=schlick(max(dot(n,v),0.),.035);
  // PBR: land uses relief normal, ocean the geoid normal. Diffuse = albedo/pi * NdotL (scene unit already folds pi).
  float landNL=max(dot(n,sunDirection),0.)*horizon,seaNL=max(ndl,0.);
  // Ocean texture albedo is ~0.002; true body albedo ~0.06 includes Fresnel+subsurface, so keep the texture as the diffuse term.
  vec3 diffuse=albedo*mix((1.-landF)*mix(landNL,roughDiffuse(n,sunDirection,v),.5),(1.-waterF)*seaNL,water);
  // GGX specular (roughness .8 land F0 .035; ocean F0 .0204). No artistic 0.25 scale: energy follows the BRDF.
  float spec=mix(ggxBRDF(n,sunDirection,v,.8,.035)*landNL,ggxBRDF(base,sunDirection,v,uOceanRoughness,.0204)*seaNL,water);
  color=solar*shadow*horizon*2.5*(diffuse+vec3(PI*spec))+albedo*ambient*mix(1.,.42,water);
  // Sky light: Rayleigh-blue hemisphere irradiance scaled by local solar transmittance (UE SkyLight analogue).
  vec3 reflected=reflect(-v,base);float skyUp=smoothstep(-.1,.8,dot(reflected,base));
  vec3 skyTint=vec3(.30,.52,1.)*dot(solar,vec3(.2126,.7152,.0722));
  vec3 sky=mix(vec3(.008,.014,.022),vec3(.055,.085,.12),skyUp)*day;
  color+=water*waterF*sky*mix(.35,1.,localTr);
 vec3 clearNight=nightEmissionAt(uv,surfaceFootprint());float sharp=exp(-cloudTau*(1.+3.*uScatter));
 if(uSceneLinear){
  // Scene unit: irradiance-derived Lambertian white. Texture is a reflectance proxy.
  // Diffuse sky light: ~8% of the direct irradiance at high sun, blue-tinted, occluded by overlying cloud.
  vec3 diffuseFill=skyTint*.08*day*mix(.18,1.,localTr);
  color=solar*shadow*horizon*uPhotometry.x*(diffuse+vec3(PI*spec));
  color+=albedo*uPhotometry.x*diffuseFill*mix(1.,.42,water);
  color+=water*waterF*sky*mix(.35,1.,localTr)*uPhotometry.x*visibility*.4;
  vec3 scatteredNight=cloudTau>.0001?mix(blurredNight(uv,(3.+min(cloudTau,5.)*16.)*uScatter),clearNight,exp(-3.*cloudTau*uScatter)):clearNight;
   color+=scatteredNight*uPhotometry.w*cityGate; // exactly one view extinction is applied by volume trans
 }
 else{vec3 diffused=cloudTau>.0001?blurredNight(uv,(3.+min(cloudTau,5.)*16.)*uScatter):vec3(0.);color+=mix(diffused*.48*exp(-cloudTau*.65),clearNight,sharp)*uCity*3.2*cityGate;}
 if(uMoonlight>0.){
  vec3 moonDirection=normalize(uMoonPosition-p);
  float moonIncidence=max(dot(base,moonDirection),0.);
  float reliefIncidence=max(dot(n,moonDirection),0.)*smoothstep(0.,.015,moonIncidence);
  // Reality mode keeps the actual moon/sun illuminance ratio; artistic legacy boost is separate.
  color+=albedo*mix(reliefIncidence,.32*moonIncidence,water)*((uSceneLinear?1.:1024.)*uMoonlight)*(uSceneLinear?moonAir(p):vec3(1.));
 }
 if(uDarkSideFill>0.)color+=albedo*vec3(.035,.045,.065)*(uDarkSideFill*(1.-day))*mix(1.,.42,water);
 return color;
}
// Ordered, shared extinction integral: gas and cloud attenuate one another at their real depth.
void volume(vec3 ro,vec3 rd,float limit,out vec3 radiance,out vec3 trans,out float cloudTau){
 radiance=vec3(0.);trans=vec3(1.);cloudTau=0.;vec2 hit=sphere(ro,rd,max(max(CLOUD_OUT,ATM),airglowOuterRadius()));if(hit.y<=0.)return;
 float start=max(hit.x,0.),end=min(hit.y,limit);if(end<=start)return;
 vec2 outer=sphere(ro,rd,CLOUD_OUT),inner=sphere(ro,rd,CLOUD_IN),airHit=sphere(ro,rd,ATM);
 // 排序全部边界并钳制在正向可见区间；负入口表示相机已经在壳内，不丢弃出口。
 float cuts[8];cuts[0]=start;cuts[1]=end;
 cuts[2]=clamp(outer.x,start,end);cuts[3]=clamp(outer.y,start,end);
 cuts[4]=clamp(inner.x,start,end);cuts[5]=clamp(inner.y,start,end);
 cuts[6]=clamp(airHit.x,start,end);cuts[7]=clamp(airHit.y,start,end);
 for(int i=1;i<8;i++)for(int j=0;j<7;j++){if(j>=8-i)break;if(cuts[j]>cuts[j+1]){float v=cuts[j];cuts[j]=cuts[j+1];cuts[j+1]=v;}}
 float cloudLength=max(0.,clamp(outer.y,start,end)-clamp(outer.x,start,end))-max(0.,clamp(inner.y,start,end)-clamp(inner.x,start,end));
 int segmentCount=0;
 for(int boundary=0;boundary<7;boundary++)if(cuts[boundary]<end)segmentCount=boundary+1;
 int segment=0,i=-1,sampleCount=0;
 float lo=0.,hi=0.,closest=0.,left=0.,right=0.,rayPhase=0.,miePhase=0.,cloudPhase=0.,cloudPhase1=0.,cloudPhase2=0.;
 bool cloudy=false;vec3 anchor=vec3(0.),bounce=vec3(0.);float strike=0.;
 // 段与采样共用游标；早停只结束当前段，下一段仍先执行i=-1锚点。
 for(;segment<segmentCount;i++){
  if(i>=sampleCount){segment++;i=-1;sampleCount=0;}
  if(segment>=segmentCount)break;
  if(i<0){
   lo=cuts[segment];hi=cuts[segment+1];float len=hi-lo;if(len<=1.e-7)continue;
   float radius=length(ro+rd*((lo+hi)*.5));cloudy=radius>=CLOUD_IN&&radius<=CLOUD_OUT;
   // Airglow may lie outside the gas boundary; keep the segment, while airDensity still clips at ATM.
    // Ignore Float32 noise just above integral step counts.
   int count=cloudy?max(4,int(ceil(float(uSteps)*len/max(cloudLength,1.e-6)-.00001))):max(8,int(ceil(float(uAtmosSteps)*len/(end-start)-.00001)));
   count=min(count,48);
   int level=int(floor(clamp(uCloudRefinement,0.,1.)*4.+.5));
   sampleCount=cloudy?min(96,(count*(4+level)+3)/4):count;
   float mu=dot(rd,normalize(uSunPosition-ro));
   // 最接近地面处加密；壳内相机与2700km大气也不让近地Mie落在大步长间隙。
   closest=clamp(-dot(ro,rd),lo,hi);left=sqrt(max(closest-lo,0.));right=sqrt(max(hi-closest,0.));
   rayPhase=3.*(1.+mu*mu)/(16.*PI);
   // v0.0.54：Cornette-Shanks 相函数（g=.76），归一化 1/(4π)。
   miePhase=3.*(1.-.5776)*(1.+mu*mu)/(8.*PI*(2.+.5776)*max(pow(1.+.5776-1.52*mu,1.5),.001));
   // v0.0.54：双瓣 HG 归一化混合（前向 .7 + 后向 -.25），各八度相函数逐级趋于各向同性。
   cloudPhase=uSceneLinear?(.75*hg(mu,.7)+.25*hg(mu,-.25))/(4.*PI):.42+.16*(.75*hg(mu,.7)+.25*hg(mu,-.25));
   cloudPhase1=uSceneLinear?(.75*hg(mu,.35)+.25*hg(mu,-.125))/(4.*PI):.42+.16*(.75*hg(mu,.35)+.25*hg(mu,-.125));
   cloudPhase2=uSceneLinear?(.75*hg(mu,.175)+.25*hg(mu,-.0625))/(4.*PI):.42+.16*(.75*hg(mu,.175)+.25*hg(mu,-.0625));
   anchor=normalize(ro+rd*((lo+hi)*.5));bounce=vec3(0.);strike=cloudy&&uLightningGain>0.?lightningAt(anchor):0.;
  }
  bool anchorStep=i<0;
  if(anchorStep&&!(cloudy&&uCity*uUplight>.001))continue;
  if(!anchorStep&&max(max(trans.r,trans.g),trans.b)<.002){i=sampleCount;continue;}
  float anchorMu=0.;bool anchorNeedsTau=false;
  vec3 p=anchor*(1.+.001*KM),air=vec3(0.),ext=vec3(0.),solar=vec3(0.);
  float den=0.,dt=0.,lightEnergy=0.,segmentA=0.,segmentB=0.;
  if(anchorStep){
   anchorMu=dot(anchor,normalize(uSunPosition-anchor));
   anchorNeedsTau=anchorMu>-.20&&anchorMu<.16;
  }else{
  float a=mix(-left,right,float(i)/float(sampleCount)),b=mix(-left,right,float(i+1)/float(sampleCount));
  float ta=cloudy?mix(lo,hi,float(i)/float(sampleCount)):closest+sign(a)*a*a;
  float tb=cloudy?mix(lo,hi,float(i+1)/float(sampleCount)):closest+sign(b)*b*b;dt=tb-ta;segmentA=ta;segmentB=tb;
  // 独立细分增加云段预算，dt覆盖不变；旧固定像素抖动仅实验保留，默认0且无uTime。
  float offset=cloudy?.5+(hash31(vec3(floor(gl_FragCoord.xy),float(i)+17.))-.5)*uCloudJitter:.5;
  p=ro+rd*mix(ta,tb,offset);air=airDensity(p);den=cloudy?densityAt(p):0.;
  ext=airExtinction(air)+vec3(den);
   if(uEnvMode.y>0.&&length(p)<ATM)ext+=aerosolColumn(p)/(1.5*KM*uAtmosphereThickness);
   solar=(cloudy||dot(air,vec3(1.))>0.)?sunAir(p)*eclipseVisibility(p):vec3(0.);lightEnergy=max(max(solar.r,solar.g),solar.b);
  }
  bool cloudSource=uForecastMode?den>0.:den>.005;
  bool needsTau=anchorStep?anchorNeedsTau:lightEnergy>.0001&&(cloudSource||uCloudAtmosShadow);
  float tau=needsTau?sunCloudTau(p):0.;
  if(anchorStep){
   float gate=localCityGate(anchor,tau,eclipseVisibility(anchor));
   if(gate>.001)bounce=cityBounce(anchor)*uCity*uUplight*(uSceneLinear?uPhotometry.w*.22:.7)*gate;
   continue;
  }
  float shadow=needsTau?exp(-min(tau,20.)):1.;
  // v0.0.54：云体多次散射近似（3 个八度：消光与相函数逐级减弱），仅用于云受光，大气阴影仍用单次透射。
  float tauC=min(tau,20.),shadow0=exp(-tauC);
  // Multiple-scattering octaves (Wrenninge): extinction a^k, contribution b^k, phase eccentricity c^k.
  float cloudShadow=needsTau?shadow0+.45*exp(-tauC*.25)+.18*exp(-tauC*.06):1.;
  float msPhase=needsTau?(shadow0*cloudPhase+.45*exp(-tauC*.25)*cloudPhase1+.18*exp(-tauC*.06)*cloudPhase2)/max(cloudShadow,1.e-6):cloudPhase;
  vec3 source=solar*(BETA_R*air.x*rayPhase+vec3(BETA_MS*air.y*miePhase))*(uSceneLinear?PI*uPhotometry.x:2.5)*(uCloudAtmosShadow?shadow:1.);
   if(uEnvMode.y>0.&&length(p)<ATM){
    vec3 aerosol=max(ext-airExtinction(air)-vec3(den),vec3(0.));
    source+=solar*(.91*aerosol*miePhase)*(uSceneLinear?PI*uPhotometry.x:2.5)*(uCloudAtmosShadow?shadow:1.);
   }
  if(cloudSource){
   float solarElevation=dot(normalize(p),uSun);
   float day=smoothstep(-.10,.16,solarElevation),height=clamp((length(p)-CLOUD_IN)/(CLOUD_OUT-CLOUD_IN),0.,1.);
   vec3 sky=uSceneLinear?vec3(.30,.52,1.)*.08*day*lightEnergy*uPhotometry.x:mix(vec3(.0008,.0015,.003),vec3(.08,.12,.18),day);
   // Bounded diffuse-fill approximation; not full physical multiple scattering.
   float diffuseDay=uPhysicalScale?smoothstep(.20,.72,solarElevation)*.82:0.;
   // Neutral diffuse daylight preserves luminance. Low-angle direct light retains its warm transmission.
   vec3 cloudSun=mix(solar,vec3(dot(solar,vec3(.2126,.7152,.0722))),diffuseDay);
   // v0.0.54：粉末效应（薄云边缘向光面变暗、内部变亮的视觉近似），强度受限避免发灰。
   float powder=mix(1.,1.-exp(-den*CLOUD_POWDER),.35*clamp(.5-.5*dot(rd,normalize(uSunPosition-p)),0.,1.));
   // 天空光随高度增加：云底接收的天空散射少于云顶。
   vec3 lighting=cloudSun*(cloudShadow/1.63)*msPhase*(uSceneLinear?PI*uPhotometry.x:1.8)*powder+sky*mix(.55,1.,height)+bounce*exp(-height*4.5);
   if(uMoonlight>0.){
    // Approximate diffuse cloud illumination with geometric Earth-horizon occlusion.
    vec3 moonDirection=normalize(uMoonPosition-p);
    float r=length(p),horizon=-sqrt(max(1.-1./(r*r),0.));
    float incidence=smoothstep(horizon,horizon+.02,dot(p/r,moonDirection));
    if(uSceneLinear){float mm=dot(rd,moonDirection);float mp=(.75*hg(mm,.7)+.25*hg(mm,-.25))/(4.*PI);lighting+=moonAir(p)*(PI*uMoonlight*mp*incidence)*exp(-min(columnTau(p),20.)*.5);}
    else lighting+=vec3(1024.*uMoonlight*.24*incidence);
   }
   if(strike>0.)lighting+=vec3(.72,.78,1.)*strike*exp(-height*2.6)*(uSceneLinear?1.:(1.-day*.85));
   if(uDarkSideFill>0.)lighting+=vec3(.009,.012,.019)*(uDarkSideFill*(1.-day));
   source+=den*lighting;
  }
  // Airglow is an emissive shell, not solar scattering. Polynomial GL5 integration is exact for
   // the unweighted kernel; within-step attenuation is a midpoint approximation using the same ext.
   if(uAirglowEnabled){vec3 emission=airglowPreparedSegment(segmentA,segmentB);float visibility=uAirglowPhysical?1.:mix(1.,.22,smoothstep(-.10,.12,dot(normalize(p),uSun)));radiance+=trans*emission*exp(-max(ext,vec3(0.))*dt*.5)*visibility;}
   if(uSceneLinear&&uMoonlight>0.){vec3 ml=normalize(uMoonPosition-p);float mm=dot(rd,ml),rp=3.*(1.+mm*mm)/(16.*PI),mp=3.*(1.-.5776)*(1.+mm*mm)/(8.*PI*(2.+.5776)*max(pow(1.+.5776-1.52*mm,1.5),.001));source+=moonAir(p)*(BETA_R*air.x*rp+vec3(BETA_MS*air.y*mp))*(PI*uMoonlight);}
   vec3 segmentTr=exp(-max(ext,vec3(0.))*max(dt,0.));
  radiance+=trans*source*(vec3(1.)-segmentTr)/max(ext,vec3(.000001));trans*=segmentTr;cloudTau+=den*dt;
 }
}
// v0.0.46：程序星点移除；真实 BSC5 星表由 sun-lens.js 的点精灵叠加层绘制（不增加本着色器编译量）。
vec3 stars(vec3 rd){
 vec3 q=normalize(uWorldToEqj*rd);vec2 uv=vec2(fract(atan(q.y,q.x)/(2.*PI)),asin(clamp(q.z,-1.,1.))/PI+.5);
 float lod=clamp(log2(max(rayFootprint*float(textureSize(uMilkyWayMap,0).x)/(2.*PI),1.)),0.,12.);
 return textureLod(uMilkyWayMap,uv,lod).rgb*(uSceneLinear?uSkyScale.y:uSkyScale.x);
}
// v0.0.46：日面使用真实角半径（约0.267°，随日地距离变化），逐通道线性临边昏暗；
// 边缘为单像素解析覆盖率，光晕以像素足迹为单位，不随 FOV 或分辨率改变观感宽度。
vec3 solarDisk(vec3 ro,vec3 rd){
 vec3 toSun=uSunPosition-ro;float distanceSun=length(toSun);vec3 s=toSun/distanceSun;
 float angle=atan(length(cross(rd,s)),dot(rd,s));
 float radius=asin(clamp(uSunRadius/distanceSun,0.,1.)),pix=max(rayFootprint,1.e-7);
 float cover=clamp((radius-angle)/pix+.5,0.,1.);
 float rr=clamp(angle/max(radius,1.e-9),0.,1.),mu=sqrt(max(1.-rr*rr,0.));
 vec3 limb=vec3(1.)-vec3(.47,.58,.71)*(1.-mu)-vec3(.13,.13,.11)*(1.-mu)*(1.-mu);
 vec3 disk=vec3(1.,.94,.84)*3.4*limb*cover;
 float px=max(angle-radius,0.)/pix;
 float glow=.50*exp(-px*.60)+.085*exp(-px*.085)+.011*exp(-px*.019);
 if(uSceneLinear){
  // Normalize the quadratic RGB limb-darkening profile to unit mean luminance.
  vec3 average=vec3(1.)-vec3(.47,.58,.71)/3.-vec3(.13,.13,.11)/6.;
  return uPhotometry.z*limb*cover/dot(average,vec3(.2126,.7152,.0722));
 }
 return disk+vec3(1.,.86,.66)*glow*(1.-cover);
}
vec3 moonSurface(vec3 ro,vec3 rd,float distanceMoon){
 vec3 p=ro+rd*distanceMoon,n=normalize((ro-uMoonPosition)+rd*distanceMoon),sunDirection=normalize(uSunPosition-p);
 vec3 q=normalize(uWorldToMoon*n);vec2 uv=vec2(fract(atan(q.x,q.z)/(2.*PI)+.5),asin(clamp(q.y,-1.,1.))/PI+.5);
 float moonLod=clamp(log2(max(rayFootprint*distanceMoon/max(uMoonRadius,1.e-9)*float(textureSize(uMoonMap,0).x)/(2.*PI),1.)),0.,11.);
 vec3 relativeAlbedo=textureLod(uMoonMap,uv,moonLod).rgb/max(uMoonMapNorm,1.e-5);
 float earthShadow=uEclipseShadow?diskVisibility(p,uSunPosition,uSunRadius,vec3(0.),1.):1.;float incidence=max(dot(n,sunDirection),0.);
 // User-provided relative map normalized for full-disk Lambert response; not measured absolute albedo.
 if(uSceneLinear)return relativeAlbedo*uMoonAlbedo*uMoonSurfaceScale*(1.5*incidence*earthShadow);
 return relativeAlbedo*.153*(incidence*earthShadow*2.5+.002);
}
uniform float uHdrPeak;
// v0.0.52：uHdrPeak>1 时为 HDR 软肩曲线（上限为峰值倍数），否则保持原 ACES。
vec3 tone(vec3 c,float exposure){c*=exposure;if(uHdrPeak>1.){vec3 m=max(c,vec3(0.));m=m/(1.+m/uHdrPeak);return pow(m,vec3(1./2.2));}return pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(1./2.2));}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*uResolution)/uResolution.y;float center=uProjection.x>0.?uProjection.y:(uResolution.x/uResolution.y>1.35?.53:.47);p.x-=(center-.5)*uResolution.x/uResolution.y;
 vec3 ro=uCameraOrigin,rd=normalize(uCameraForward+(uCameraRight*p.x+uCameraUp*p.y)*projectionScale());viewDirection=rd;viewOrigin=ro;airglowPrepareRay(ro,rd);rayFootprint=max(length(dFdx(rd)),length(dFdy(rd)));
 vec2 ground=sphere(ro,rd,R);float earthDistance=firstHit(ground);
 float moonDistance=uMoonVisible?firstHit(bodyHit(ro,rd,uMoonPosition,uMoonRadius)):1.e20;
 float sunDistance=firstHit(bodyHit(ro,rd,uSunPosition,uSunRadius));
 bool solid=earthDistance<min(moonDistance,sunDistance);float limit=min(earthDistance,min(moonDistance,sunDistance));
 if(uDebug==3){float visibility=solid?eclipseVisibility(ro+rd*earthDistance):1.;fragColor=vec4(vec3(visibility),1.);return;}
 vec3 tangent=ro+rd*(solid?earthDistance:-dot(ro,rd));
 vec3 safeDirection=tangent/max(length(tangent),1.e-8);
 surfaceDx=dFdx(safeDirection);surfaceDy=dFdy(safeDirection);

 vec3 light=vec3(0.),trans=vec3(1.);float tau=0.;if(uDebug==0)volume(ro,rd,limit,light,trans,tau);
 vec3 background=vec3(0.);
 if(solid)background=surface(ro+rd*earthDistance,rd,tau);
 else if(moonDistance<sunDistance&&moonDistance<1.e19)background=moonSurface(ro,rd,moonDistance);
 else background=stars(rd)+solarDisk(ro,rd);
 if(uDebug>=4&&!solid)background=vec3(0.);
 float exposure=uSceneLinear?uPhotometry.y:uExposure;
 bool skyNearEarth=!(limit<1.e19)&&dot(tangent,tangent)<pow(max(ATM,airglowOuterRadius()),2.);
 if(!uSceneLinear&&uExposurePair.x>0.&&(solid||skyNearEarth)){
  float dayWeight=smoothstep(-.16,.22,dot(safeDirection,uSun));
  exposure=mix(uExposurePair.y,uExposurePair.x,dayWeight);
 }
 if(uSceneLinear&&uDebug==0){vec3 linear=max(light+trans*background,vec3(0.));if(any(isnan(linear))||any(isinf(linear)))linear=vec3(0.);float dayWeight=smoothstep(-.16,.22,dot(safeDirection,normalize(uSunPosition-safeDirection)));
  // Alpha: 0 = sky; 0.5..1 = body pixel with day weight. Overlays add alpha 0 and preserve it.
  float bodyAlpha=solid?.5+.5*dayWeight:(moonDistance<1.e19||sunDistance<1.e19?1.:0.);fragColor=vec4(linear,bodyAlpha);return;}
 vec3 color=uDebug==0?tone(light+trans*background,exposure):uDebug>=4?background:pow(max(background,vec3(0.)),vec3(1./2.2));
 if(uDebug<4)color+=(hash31(vec3(gl_FragCoord.xy,0.))-.5)/255.;
 // Corrupt shading samples are black instead of writing NaN to the display buffer.
 if(any(isnan(color)))color=vec3(0.);
 fragColor=vec4(color,1.);
}`,
 shadowCacheFragment(){
  const source=this.fragmentForMode('ifs');
  const begin=source.indexOf('// v1.6.0: cache lookup');
  if(begin<0)throw Error('Shadow cache source boundary missing');
  return source.slice(0,begin)+window.EarthCloudShadowCache.glslDomain+`
uniform int uShadowCacheLayer,uShadowCacheLayers;
uniform vec2 uShadowCacheSize;
void main(){
 vec2 uv=gl_FragCoord.xy/uShadowCacheSize;
 vec3 n=uvDirection(uv);float radius=cloudShadowCacheLayerRadius(float(uShadowCacheLayer),float(uShadowCacheLayers));
 vec3 p=n*radius;
 float tau=sunCloudTauExact(p);
 vec3 column=textureLod(uForecastClouds,forecastUV(uv),0.).rgb;
 fragColor=vec4(clamp(tau,0.,60000.),column);
}`;
 },
 fragmentForMode(mode,options={}){
 if(!['ifs','satellite'].includes(mode))throw new TypeError('未知云模式：'+mode);
 const pass=options.renderPass;
 if(pass!==undefined&&!['volume','composite'].includes(pass))throw new TypeError('Unknown render pass: '+pass);
 if(pass&&mode!=='ifs')throw new TypeError('Reduced volume resolution requires the IFS shader variant');
 const optimized=options.optimized&&pass!=='composite';
 const forecast=mode==='ifs';let source=this.fragment;
  if(!optimized){
   source=source.replace(window.EarthAirglow.glsl,window.EARTH_AIRGLOW_REFERENCE_GLSL);
   source=source.replace('airglowPrepareRay(ro,rd);','').replace('airglowPreparedSegment(segmentA,segmentB)','airglowSegment(ro,rd,segmentA,segmentB)');
  }
 const densityStart=source.indexOf('float densityAt(vec3 p){'),forecastStart=source.indexOf('\n  if(!uForecastActive)',densityStart),satelliteStart=source.indexOf('\n float h=',forecastStart),densityEnd=source.indexOf('float columnTau',satelliteStart);
 if(densityStart<0||forecastStart<0||satelliteStart<0||densityEnd<0)throw Error('云密度源码边界缺失');
 const body=forecast?source.slice(forecastStart,source.lastIndexOf('\n }',satelliteStart)):source.slice(satelliteStart,source.lastIndexOf('\n}',densityEnd));
 source=source.slice(0,densityStart)+'float densityAt(vec3 p){'+body+'\n}\n'+source.slice(densityEnd);
 source=source.replace('uniform bool uForecastMode,uForecastActive;',`const bool uForecastMode=${forecast};\nuniform bool uForecastActive;`);
 source=source.replace('uForecastMode?!uForecastActive:(!uLiveCloud&&!uHistoricalFill)',forecast?'!uForecastActive':'(!uLiveCloud&&!uHistoricalFill)').replace('uForecastMode?den>0.:den>.005',forecast?'den>0.':'den>.005');
 if(forecast){
  if(optimized)source=source.replace('float sunCloudTau(vec3 p){return sunCloudTauExact(p);}',window.EarthCloudShadowCache?(window.EarthCloudShadowCache.glslDomain+"uniform highp sampler2DArray uCloudShadowCache;uniform highp sampler2DArray uCloudShadowCacheQuality;uniform bool uCloudShadowCacheReady;uniform vec3 uCloudShadowCacheSize;\nbool cloudShadowCacheLookup(vec3 p,out float tau){\n tau=0.;if(!uCloudShadowCacheReady)return false;\n float r=length(p);if(r<CLOUD_IN||r>=cloudShadowCacheDomainOuter())return false;\n vec3 n=uWorldToEarth*(p/r);if(abs(n.y)>.985)return false;\n vec2 uv=geoUV(p);float z=cloudShadowCacheLayerCoordinate(r,uCloudShadowCacheSize.z);\n int z0=min(int(floor(z)),int(uCloudShadowCacheSize.z)-2);\n ivec2 size=ivec2(uCloudShadowCacheSize.xy),cell=ivec2(floor(uv*vec2(size)-.5));cell.x=(cell.x%size.x+size.x)%size.x;cell.y=clamp(cell.y,0,size.y-1);\n if(texelFetch(uCloudShadowCacheQuality,ivec3(cell,z0),0).r<.5)return false;\n float a=textureLod(uCloudShadowCache,vec3(uv,float(z0)),0.).r;\n float b=textureLod(uCloudShadowCache,vec3(uv,float(z0+1)),0.).r;\n tau=max(mix(a,b,clamp(z-float(z0),0.,1.)),0.);return true;\n}\nfloat sunCloudTau(vec3 p){if(dot(p,p)>=CLOUD_OUT*CLOUD_OUT&&dot(p,uSunPosition-p)>=0.)return 0.;float tau;if(cloudShadowCacheLookup(p,tau))return tau;return sunCloudTauExact(p);}"):'float sunCloudTau(vec3 p){return sunCloudTauExact(p);}');
  source=source.slice(0,source.indexOf('vec4 cloudTextureAt'))+source.slice(source.indexOf('vec2 forecastUV'));
  source=source.replace(/float physicalFootprint\([^\n]+\n/,'').replace('uDay,uNight,uClouds,uSpecular,uLiveClouds,uHeight,uTransmittance','uDay,uNight,uSpecular,uHeight,uTransmittance').replace('uDayPolar,uNightPolar,uCloudsPolar,uSpecularPolar,uHeightPolar','uDayPolar,uNightPolar,uSpecularPolar,uHeightPolar').replace('uniform bool uLiveCloud,uHistoricalFill,uCloudAtmosShadow,uCloudInputMapped;','uniform bool uCloudAtmosShadow;').replace('uniform float uBaseThreshold;\n','');
 }else{
  source=source.slice(0,source.indexOf('vec2 forecastUV'))+source.slice(source.indexOf('float densityAt'));
  if(window.EarthSurfaceStream)source=source.replace(window.EarthSurfaceStream.glsl,'vec3 surfaceDetailAlbedo(vec2 uv,float angularFootprint,vec3 base){return base;}');
  source=source.replace('uniform sampler2D uForecastClouds;\n','').replace('uniform bool uForecastActive;\n','').replace('uniform int uForecastLayer;\n','').replace('uniform vec3 uForecastDensity;\n','');
 }
 return pass?window.EarthVolumeResolution.fragment(source,pass):source;
},
cloudComposite:`#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler2DArray;
out vec2 fragColor;
uniform sampler2D uBase,uPage;
uniform sampler2DArray uAtlas;
uniform vec2 uOutputSize,uThresholds[4];
uniform float uBaseThreshold;
uniform bool uHasBase,uHasHD;
float mapped(float signal,float coverage,float threshold){return coverage>.00001&&threshold<1.?clamp((signal/coverage-threshold)/(1.-threshold),0.,1.)*coverage:0.;}
vec4 planeAt(vec2 uv,int plane){
 ivec2 cell=ivec2(floor(clamp(uv,vec2(0.),vec2(.999999))*vec2(80.,40.)));
 vec4 page=floor(texelFetch(uPage,cell+ivec2(plane*80,0),0)*255.+.5);
 if(page.r<.5)return vec4(0.);
 vec2 span=(vec2(mod(page.a,16.),floor(page.a/16.))+1.)*4.5;
 vec2 lower=vec2(-180.+page.g*4.5,-90.+page.b*4.5);
 vec2 local=(uv*vec2(360.,180.)-vec2(180.,90.)-lower)/span;
 float texels=float(textureSize(uAtlas,0).x);
 vec2 footprint=vec2(360.,180.)/uOutputSize/span*texels;
 float lod=clamp(log2(max(max(footprint.x,footprint.y),1.)),0.,10.);
 float inset=.5*exp2(ceil(lod))/texels;
 return textureLod(uAtlas,vec3(clamp(local,vec2(inset),vec2(1.-inset)),page.r-1.),lod);
}
void main(){
 vec2 uv=gl_FragCoord.xy/uOutputSize,base=uHasBase?textureLod(uBase,uv,0.).rg:vec2(0.);
 base=vec2(mapped(base.r,base.g,uBaseThreshold),clamp(base.g,0.,1.));
 vec2 hd=vec2(0.);
 if(uHasHD)for(int plane=0;plane<4;plane++){
  vec4 raw=planeAt(uv,plane);vec2 t=uThresholds[plane];
  hd+=vec2(mapped(raw.r,raw.g,t.x)+mapped(raw.b,raw.a,t.y),raw.g+raw.a);
 }
 // 覆盖而非亮度决定替换；有效晴空R=0仍能覆盖基础云。
 hd.r/=max(1.,hd.g);hd.g=clamp(hd.g,0.,1.);
 float mask=1.-smoothstep(65.5,67.5,abs(uv.y-.5)*180.);
 // 输入覆盖已经包含极区渐隐；只约束上限，不能再次乘mask使基础重复衰减。
 vec2 combined=clamp(hd+base*(1.-hd.g),0.,1.);
 float coverage=min(combined.g,mask);
 fragColor=vec2(combined.g>.00001?combined.r*(coverage/combined.g):0.,coverage);
}`,
polarStrip:`#version 300 es
precision highp float;
out vec4 fragColor;
uniform sampler2D uSource;
uniform bool uCopy;
uniform vec2 uOutputSize;
uniform float uStripRows;
void main(){
 vec2 size=vec2(textureSize(uSource,0));
 if(uCopy){
  float row=floor(gl_FragCoord.y),sourceRow=row<uStripRows?row:size.y-2.*uStripRows+row;
  fragColor=texelFetch(uSource,ivec2(int(gl_FragCoord.x),int(sourceRow)),0);
 }else{
  vec2 uv=gl_FragCoord.xy/uOutputSize,delta=vec2(.25/uOutputSize.x,0.);
  fragColor=(textureLod(uSource,uv-delta,0.)+textureLod(uSource,uv+delta,0.))*.5;
 }
}`,
// 经向独立预滤波保留每一条源纬线；最粗层是当地纬线均值，不是全球mip。
polarCap(levels){
 const samplers=Array.from({length:levels},(_,i)=>'uniform sampler2D uLongitude'+i+';').join('\n');
 const cases=Array.from({length:levels},(_,i)=>'if(level=='+i+')return textureLod(uLongitude'+i+',uv,0.);').join('\n');
 return `#version 300 es
precision highp float;
out vec4 fragColor;
${samplers}
uniform vec2 uSourceSize;
uniform float uStripRows,uHemisphere,uCapSize;
const float PI=3.14159265359;
const float CAP=.57357643635;
vec4 longitudeLevel(int level,vec2 uv){${cases}return vec4(0.);}
vec4 sourceSample(vec2 xy){
 xy*=min(1.,CAP/max(length(xy),1.e-10));
 float r2=dot(xy,xy),y=sqrt(max(1.-r2,1.e-8))*uHemisphere;
 float radius=sqrt(r2),latitude=atan(y,max(radius,1.e-10));
 float v=latitude/PI+.5,sourceRow=clamp(v*uSourceSize.y,.5,uSourceSize.y-.5);
 float stripRow=uHemisphere<0.?sourceRow:sourceRow-uSourceSize.y+2.*uStripRows;
 float u=radius>1.e-10?fract(atan(xy.y,-xy.x)/(2.*PI)+.5):.5;
 float pixelAngle=2.*CAP/uCapSize;
 // 每个子样本覆盖完整目标像素，宁可轻度预滤波，也不留下放射状稀疏tap。
 float span=min(1.,pixelAngle/(2.*PI*max(radius,pixelAngle/(2.*PI))));
 float lod=clamp(log2(max(span*uSourceSize.x,1.)),0.,${levels-1}.);
 int lo=int(floor(lod)),hi=min(lo+1,${levels-1});vec2 uv=vec2(u,stripRow/(2.*uStripRows));
 return mix(longitudeLevel(lo,uv),longitudeLevel(hi,uv),fract(lod));
}
void main(){
 vec4 sum=vec4(0.);
 for(int j=0;j<4;j++)for(int i=0;i<4;i++){
  vec2 pixel=gl_FragCoord.xy+vec2((float(i)+.5)/4.-.5,(float(j)+.5)/4.-.5);
  vec2 xy=(pixel/uCapSize-.5)*(2.*CAP);sum+=sourceSample(xy);
 }
 fragColor=sum/16.;
}`;
},
transmittance:`#version 300 es
precision highp float;
out vec4 fragColor;
uniform float uAtmosphereThickness;
const float KM=1./6371.;
#define ATM (1.+90.*KM*uAtmosphereThickness)
void main(){
 // 四次高度映射：最厚大气仍为近地高浓度区保留足够LUT行，查询端使用四次根。
 vec2 q=clamp((gl_FragCoord.xy-.5)/vec2(255.,127.),0.,1.);float r=1.+pow(q.y,4.)*(ATM-1.);
 float horizon=-sqrt(max(1.-1./(r*r),0.)),mu=mix(horizon,1.,q.x*q.x);
 vec3 ro=vec3(0.,r,0.),rd=vec3(sqrt(max(1.-mu*mu,0.)),mu,0.);
 float b=dot(ro,rd),lengthSun=-b+sqrt(max(b*b-dot(ro,ro)+ATM*ATM,0.));vec3 optical=vec3(0.);
 for(int j=0;j<32;j++){float a=float(j)/32.,c=float(j+1)/32.,lo=a*a*lengthSun,hi=c*c*lengthSun;
  vec3 p=ro+rd*(lo+hi)*.5;if(length(p)>ATM)continue;
  // 与主着色器相同的垂直剖面和柱厚补偿，不只是移动外边界。
  float h=max(length(p)-1.,0.)/KM/uAtmosphereThickness;
  optical+=(vec3(.005802,.013558,.033100)*exp(-h/8.)+vec3(.004440)*exp(-h/1.2)+vec3(.000650,.001881,.000085)*max(0.,1.-abs(h-25.)/15.))*6371.*(hi-lo)/uAtmosphereThickness;
 }
 fragColor=vec4(exp(-optical),1.);
}`};
