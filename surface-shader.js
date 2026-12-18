'use strict';
// 启动首帧专用；完整云、大气与天体使用 EARTH_SHADERS.fragment。
window.EARTH_SURFACE_FRAGMENT=`#version 300 es
precision highp float;
out vec4 fragColor;
uniform vec2 uResolution,uProjection,uExposurePair;
uniform mat3 uWorldToEarth;
uniform vec3 uCameraOrigin,uCameraRight,uCameraUp,uCameraForward,uSunPosition,uMoonPosition;
uniform sampler2D uDay,uNight;
uniform float uExposure,uCity,uMoonlight,uDarkSideFill;
const float MOONLIGHT_DISPLAY_BOOST=1024.;
uniform vec4 uPhotometry;uniform bool uSceneLinear;
const float PI=3.14159265359;
 vec3 tone(vec3 x){return pow(clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.),vec3(1./2.2));}
 float surfaceLod(vec3 g,float angularFootprint,sampler2D tex){
  float latCos=max(length(g.xz),.02);vec2 size=vec2(textureSize(tex,0));
  float rho=max(angularFootprint*size.y/PI,angularFootprint*size.x/(2.*PI*latCos));
  return clamp(log2(max(rho,1.)),0.,log2(max(size.x,size.y)));
 }
${window.EarthViirsNight.glsl.replace('uniform highp sampler2D uViirsBase,uViirsPage;', '#define uViirsBase uNight\nuniform highp sampler2D uViirsPage;')}
void main(){
 vec2 screen=(gl_FragCoord.xy-.5*uResolution)/uResolution.y;
 float scale=uProjection.x>0.?uProjection.x:.82842712;
 float center=uProjection.x>0.?uProjection.y:(uResolution.x/uResolution.y>1.35?.53:.47);
 screen.x-=(center-.5)*uResolution.x/uResolution.y;
 vec3 rd=normalize(uCameraForward+scale*(screen.x*uCameraRight+screen.y*uCameraUp));
 // Ray derivatives must be evaluated before any sphere-hit branch diverges.
 float rayAngularFootprint=max(max(length(dFdx(rd)),length(dFdy(rd))),1.e-7);
 float b=dot(uCameraOrigin,rd),d=1.-dot(uCameraOrigin-rd*b,uCameraOrigin-rd*b);
 if(d<0.){vec3 sky=vec3(.65,.75,1.)*(.0002/((133100./PI)*.74678));fragColor=vec4(uSceneLinear?sky:vec3(.001,.002,.005),uSceneLinear?0.:1.);return;}
 float t=-b-sqrt(max(d,0.));if(t<=0.){fragColor=vec4(0.,0.,0.,1.);return;}
 vec3 p=uCameraOrigin+rd*t,n=normalize(p),g=normalize(uWorldToEarth*n);
 vec2 uv=vec2(fract(atan(g.z,-g.x)/(2.*PI)+.5),atan(g.y,length(g.xz))/PI+.5);
 // Explicit LOD is stable at the longitude seam and after the ray-hit branch diverges across quads.
 float footprint=min(PI,rayAngularFootprint*t/max(abs(dot(n,rd)),.015));
 float dayLod=surfaceLod(g,footprint,uDay),nightLod=surfaceLod(g,footprint,uNight);
 vec3 dayTex=textureLod(uDay,uv,dayLod).rgb,nightTex=textureLod(uNight,uv,nightLod).rgb;
 if(uViirsReady)nightTex=vec3(1.,.62,.28)*(max(viirsRadiance(uv,footprint),0.)/1000.);
 float sunlight=dot(n,normalize(uSunPosition-p)),day=smoothstep(-.08,.13,sunlight);
 vec3 color=dayTex*(max(sunlight,0.)*1.8+vec3(.004,.006,.010));
 color+=nightTex*uCity*3.2*(1.-day);
 float exposure=uExposurePair.x>0.?mix(uExposurePair.y,uExposurePair.x,smoothstep(-.16,.22,sunlight)):uExposure;
 if(uSceneLinear){
   float incidence=max(sunlight,0.);
   vec3 night=max(nightTex,vec3(0.));
   vec2 warm=max(night.rg-vec2(night.b),vec2(0.));
   color=dayTex*(uPhotometry.x*(incidence+vec3(.003,.006,.012)*day));
   color+=(uViirsReady?nightTex:vec3(warm,min(warm.r,warm.g)*.20))*uCity*uPhotometry.w*(1.-day);
   exposure=uPhotometry.y;
  }
  if(uMoonlight>0.)color+=dayTex*((uSceneLinear?1.:MOONLIGHT_DISPLAY_BOOST)*uMoonlight*max(dot(n,normalize(uMoonPosition-p)),0.));
  if(uDarkSideFill>0.)color+=dayTex*vec3(.035,.045,.065)*(uDarkSideFill*(1.-day));
  fragColor=vec4(uSceneLinear?max(color,vec3(0.)):tone(color*exposure),1.);
}`;
