/* Optional WebGL2 effects. Audio samples are reduced to a transient envelope. */
(function(root){
 'use strict';
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const vs=`#version 300 es
 void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}`;
 const common=`#version 300 es
 precision highp float;
 out vec4 color;
 uniform vec2 size,projection;
 uniform vec3 eye,right,up,forward;
 vec3 ray(){vec2 uv=(gl_FragCoord.xy-size*.5)/size.y;uv.x-=(projection.y-.5)*size.x/size.y;
 return normalize(forward+projection.x*(uv.x*right+uv.y*up));}
 vec2 hits(vec3 p,vec3 d,float r){float b=dot(p,d), h=r*r-dot(p-b*d,p-b*d);return h<0.?vec2(-1.):vec2(-b-sqrt(h),-b+sqrt(h));}
 `;
 const aurora=common+`
 uniform vec3 sun,moon; uniform float moonRadius,clock,gain,audio,flow,heightScale,burst,burstAge,burstLon,audioBright,audioLift; uniform mat3 earth;
 uniform highp sampler2D spaceWeather;
 uniform vec3 spaceGain;
 float probability(vec3 g){
   float x=dot(g.xz,g.xz)>1.e-12?atan(g.z,-g.x):0.;
   vec2 cell=vec2(fract(x/6.283185307+.5)*360.,399.-asin(clamp(g.y,-1.,1.))*57.2957795);
   return textureLod(spaceWeather,(cell+.5)/512.,0.).r;
 }
 uniform int steps,cloudMode; uniform sampler2D clouds; uniform bool physical;uniform float radianceUnit,auroraLux; uniform float kGreen,kRed,kFringe,kRays,kWidth,kNight,kBurst,kCloud; /* v0.2.6：开放系数，默认 1 */
 /* v0.2.5：按实拍重做。100 km 处锐利绿色底边（O 557.7 nm），向上拉出垂直射线并羽化，
    200–300 km 以上为暗红（O 630 nm），底沿有一点 N2 紫边；从太空看是一条蜿蜒的细帘幕。 */
 float h1(float x){return fract(sin(x*127.1)*43758.5453);}
 float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
 float fbm(float x){return .5*n1(x)+.3*n1(x*2.07+7.3)+.2*n1(x*4.13+13.1);}
 float cloudAt(vec3 g){float lon=atan(g.z,-g.x);vec2 uv=vec2(fract(lon/6.2831853+.5),atan(g.y,max(length(g.xz),1e-6))/3.14159265+.5);vec3 c=texture(clouds,uv).rgb;return clamp(max(c.r,max(c.g,c.b)),0.,1.);}
 float tt;
 float centre(float lon,float hemi){return 1.165+.034*sin(2.*lon+tt*.8+hemi)+.018*sin(5.*lon-1.3*tt+2.*hemi)+.014*(fbm(lon*7.+tt*1.5+hemi*5.)-.5)-.035*audio;}
 void main(){
  tt=clock*.025+flow*.12;
  float wave0=burst*exp(-burstAge*1.1);
  float H=max(.2,heightScale*(1.+audioLift*(.5*audio+.9*wave0))); /* 音量把帘幕向上拉高 */
  const float R=6371.;
  // v1.5.0: H scales the whole curtain (base 95H km, top 425H km) so it can be lifted above raised clouds; H=1 is unchanged.
  float top=1.+(425.*H)/R;
  vec3 rd=ray();vec2 ext=hits(eye,rd,top);float a=max(0.,ext.x),b=ext.y;
  vec2 ground=hits(eye,rd,1.);if(ground.x>0.)b=min(b,ground.x);
  if(moonRadius>0.){vec2 occult=hits(eye-moon,rd,moonRadius);if(occult.x>0.)b=min(b,occult.x);}
  if(b<=a)discard;
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+fract(clock*7.31));
  float dt=(b-a)/float(steps);
  float veil=0.,tc=-1.;
  if(cloudMode==1){vec2 cs=hits(eye,rd,1.0019);tc=cs.x>0.?cs.x:-1.;if(tc>0.)veil=cloudAt(earth*normalize(eye+rd*tc));}
  vec3 em=vec3(0.);
  for(int i=0;i<128;i++){if(i>=steps)break;
   float t=a+(float(i)+jitter)*dt;vec3 p=eye+rd*t;float r=length(p);float h=(r-1.)*R;
   if(h<88.*H)continue;
   vec3 n=p/r,g=earth*n;float hemi=sign(g.y);
   float lat=asin(clamp(abs(g.y),0.,1.)),lon=atan(g.z,-g.x);
   float night=clamp(-dot(n,sun)*1.8,0.,1.); /* 夜侧（子夜扇区）极光卵更靠赤道、更宽更亮 */
   float dl=(lat-centre(lon,hemi)+.03*night)*R; /* 横越帘幕的距离 km */
   float prob=0.;
   if(spaceGain.x>0.){
    prob=probability(g);if(prob<=0.)continue;
    // Fine folds follow magnetic latitude, while OVATION sets the emitting footprint.
    float ml=asin(clamp(abs(dot(g,vec3(-.049,.987,-.153))),0.,1.));
    float warp=.07*(fbm(lon*3.2+tt*.56+hemi*5.)-.5)+.012*sin(lon*13.+tt);
    dl=sin((ml+warp)*29.+.9*fbm(lon*14.-tt))*105.;
   }else if(abs(dl)>420.*max(kWidth,1.))continue;
   float d2=dl-160.-60.*sin(3.*lon-tt);
   float sheet=exp(-dl*dl/(45.*45.*kWidth*kWidth))+.55*exp(-d2*d2/(30.*30.*kWidth*kWidth))+.10*exp(-dl*dl/(150.*150.));
   /* 垂直射线：只沿帘幕方向变化，与高度无关，因此在侧视中成为一根根竖直光柱 */
   if(spaceGain.x>0.)sheet=(.18+sheet)*sqrt(prob)*spaceGain.y;
   float sx=lon*170.+tt*9.*spaceGain.z;
   float rays=.25+1.6*pow(fbm(sx),3.)+.45*n1(sx*3.7+tt*20.);rays=max(0.,mix(1.,rays,kRays));
   float hs=h/H;
   float green=smoothstep(92.,104.,hs)*exp(-max(hs-108.,0.)/38.);
   float tall=smoothstep(104.,135.,hs);
   green*=mix(1.,rays,tall);
   float red=smoothstep(150.,240.,hs)*exp(-max(hs-260.,0.)/110.)*(.55+.45*rays);
   float fringe=exp(-pow((hs-96.)/4.,2.));
   float dw=abs(mod(lon-burstLon+3.14159265,6.2831853)-3.14159265);
   float wave=burst*exp(-pow((dw-burstAge*2.4)*2.6,2.))*exp(-burstAge*1.1);
   vec3 col=vec3(.16,1.,.42)*green*2.2*kGreen*(1.+3.*kBurst*wave)+vec3(.95,.10,.18)*red*.12*kRed+vec3(.55,.22,.95)*fringe*.35*kFringe*(1.+2.*kBurst*wave);
   float dark=physical?1.:1.-smoothstep(-.22,.06,dot(n,sun));
   float occl=(cloudMode==1&&tc>0.&&tc<t)?1.-.85*veil:1.;
   float clump=.3+.95*pow(fbm(lon*2.3+tt*.35+hemi*4.),1.4); /* 沿弧的亮度斑块，避免均匀火圈 */
   em+=col*(sheet*dark*occl*dt*R*.018)*clump*(.55+.9*kNight*night);
  }
  float bright=gain*(1.+audioBright*(1.1*audio+1.8*kBurst*wave0));
  /* 与云结合：帘幕下方的云顶被映成绿色 */
  if(cloudMode==1&&tc>0.){vec3 q=normalize(eye+rd*tc),g=earth*q;float hemi=sign(g.y);float lat=asin(clamp(abs(g.y),0.,1.)),lon=atan(g.z,-g.x);
   float dl=(lat-centre(lon,hemi))*R;float k=exp(-dl*dl/(260.*260.))*(1.-smoothstep(-.22,.06,dot(q,sun)));
   if(spaceGain.x>0.)k=sqrt(probability(g))*spaceGain.y*(1.-smoothstep(-.22,.06,dot(q,sun)));
   em+=vec3(.06,.42,.2)*cloudAt(g)*k*.35*kCloud;}
  vec3 c=em*bright;
  color=vec4(physical?c*((max(auroraLux,0.)/3.14159265359)/(.018*38.*2.2*.7152))/max(heightScale,.2)/max(radianceUnit,1.):c/(1.+c),0.);
 }`;
 const blur=common+`
 uniform sampler2D frame;uniform mat3 earth,oldEarth;
 uniform vec3 oldEye,oldRight,oldUp,oldForward;
 uniform vec2 oldProjection;uniform float strength;
 void main(){
  vec2 uv=gl_FragCoord.xy/size;vec3 rd=ray();vec2 hit=hits(eye,rd,1.012);
  if(hit.x<=0.)discard;
  vec3 point=transpose(oldEarth)*earth*(eye+rd*hit.x)-oldEye;
  float depth=dot(point,oldForward);
  if(depth<=.001)discard;
  vec2 prev=vec2(oldProjection.y,.5)+vec2(dot(point,oldRight)*size.y/size.x,dot(point,oldUp))/(depth*oldProjection.x);
  vec2 d=(uv-prev)*strength;float n=length(d*size);
  if(n>16.)d*=16./n;
  vec4 base=texture(frame,uv);
   vec3 sum=base.rgb*2.;
  for(int i=1;i<=5;i++)sum+=texture(frame,clamp(uv+d*float(i)/5.,0.,1.)).rgb;
  color=vec4(sum/7.,base.a);
 }`;
 let flowPhase=0, flowAt; // v0.2.1：音频驱动的极光飘动相位
 let slowEnv=0, burst=0, burstAge=9, burstLon=0; // v0.2.2：爆发状态
 let lastAudio=-Infinity, target=0, envelope=0, audioTime=0, registered=false, samples=0;
 function level(bands){
  if(!bands||bands.length!==128)return 0;
  let sum=0;
  for(let i=0;i<64;i++)for(const j of [i,i+64]){const x=clamp(Number(bands[j])||0,0,1);sum+=x*x;}
  return clamp(Math.sqrt(sum/128)*2.3,0,1);
 }
 function receive(bands){if(!bands||bands.length!==128)return;target=level(bands);lastAudio=root.performance.now();samples++;}
 function audio(now){
  const wanted=now-lastAudio<300?target:0,dt=clamp((now-audioTime)/1000,0,.12);audioTime=now;
  envelope+=(wanted-envelope)*-Math.expm1(-dt/(wanted>envelope?.065:.27));return envelope;
 }
 function create(gl){
  let glow;
  let smear, motionTexture, previous;
  const vao=gl.createVertexArray(), diagnostics={audio:0,audioSamples:0,audioRegistered:registered,aurora:false,blur:false,motionBlur:{status:'idle',failures:0,lastFailure:null}};
  function make(fragment,names){
   const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(msg);}return s;};
   const a=compile(gl.VERTEX_SHADER,vs),b=compile(gl.FRAGMENT_SHADER,fragment),p=gl.createProgram();
   gl.attachShader(p,a);gl.attachShader(p,b);gl.linkProgram(p);gl.deleteShader(a);gl.deleteShader(b);
   if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const msg=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error(msg);}
   return {p,u:Object.fromEntries(names.split(' ').map(n=>[n,gl.getUniformLocation(p,n)]))};
  }
  const cameraNames='size projection eye right up forward earth';
  function bind(pass,cam,m){
   const u=pass.u;gl.useProgram(pass.p);gl.bindVertexArray(vao);
   gl.uniform2f(u.size,gl.drawingBufferWidth,gl.drawingBufferHeight);
   gl.uniform2f(u.projection,cam.screenScale,cam.screenCenterX);gl.uniform3fv(u.eye,cam.origin);
   for(const n of ['right','up','forward'])gl.uniform3fv(u[n],cam[n]);
   gl.uniformMatrix3fv(u.earth,false,m);
  }
  function state(fn){
   const p=gl.getParameter(gl.CURRENT_PROGRAM), v=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
   try{return fn();}finally{gl.useProgram(p);gl.bindVertexArray(v);}
  }
  function drawAurora(cam,m,bodies,clock,options){
   diagnostics.aurora=false;
   // v0.1.8：音频由 EarthMedia 统一接入（自适应增益）；缺失时回退旧监听。
   const now=root.performance.now(),media=root.EarthMedia?.read?.(now);
   const env=media?media.audio:audio(now);
   diagnostics.audio=env;diagnostics.audioRegistered=media?media.audioRegistered:registered;diagnostics.audioSamples=media?media.audioSamples:samples;diagnostics.audioSource=media?'EarthMedia':'legacy';
   if(!options.enabled||!options.strength)return;
   glow??=make(aurora,cameraNames+' spaceWeather spaceGain sun moon moonRadius clock gain audio flow heightScale burst burstAge burstLon audioBright audioLift steps cloudMode clouds physical radianceUnit auroraLux kGreen kRed kFringe kRays kWidth kNight kBurst kCloud');
   state(()=>{
    const on=gl.isEnabled(gl.BLEND), factors=[gl.BLEND_SRC_RGB,gl.BLEND_DST_RGB,gl.BLEND_SRC_ALPHA,gl.BLEND_DST_ALPHA].map(n=>gl.getParameter(n));
    const equations=[gl.BLEND_EQUATION_RGB,gl.BLEND_EQUATION_ALPHA].map(n=>gl.getParameter(n));
    try{
     bind(glow,cam,m);const u=glow.u;
     gl.uniform1i(u.spaceWeather,7);gl.uniform3fv(u.spaceGain,options.spaceGain||[0,1,1]);
     gl.uniform3fv(u.sun,bodies.sunDirection);gl.uniform3fv(u.moon,bodies.moon);
     gl.uniform1f(u.moonRadius,options.moonVisible?bodies.moonRadius:0);
     gl.uniform1f(u.clock,clock%10000);
     const audioLevel=options.audioReactive?Math.min(2,Math.max(0,env)):0;
     gl.uniform1f(u.audio,audioLevel);
     const flowNow=root.performance.now(),flowDt=flowAt===undefined?0:Math.min(.1,Math.max(0,(flowNow-flowAt)/1000));flowAt=flowNow;
     flowPhase=(flowPhase+flowDt*audioLevel)%6283.1853;gl.uniform1f(u.flow,flowPhase);
     slowEnv+=(audioLevel-slowEnv)*Math.min(1,flowDt*1.8);burstAge+=flowDt;
      if(options.audioReactive&&audioLevel-slowEnv>.18&&burstAge>.35){burst=Math.min(1.5,(audioLevel-slowEnv)*3);burstAge=0;burstLon=Math.random()*6.2831853-3.14159265;}
      gl.uniform1f(u.heightScale,options.height??1);
      { const q=options.quality||'low'; gl.uniform1i(u.steps,q==='high'?96:q==='medium'?48:24); gl.uniform1f(u.audioBright,options.audioReactive?(options.audioBright??1):0); gl.uniform1f(u.audioLift,options.audioReactive?(options.audioLift??1):0); gl.uniform1i(u.cloudMode,options.cloudLight!==false&&options.cloudsBound?1:0); gl.uniform1i(u.clouds,15); }gl.uniform1f(u.burst,burstAge<4?burst:0);gl.uniform1f(u.burstAge,burstAge);gl.uniform1f(u.burstLon,burstLon);
      gl.uniform1f(u.gain,options.strength);gl.uniform1i(u.physical,options.physical?1:0);gl.uniform1f(u.radianceUnit,options.radianceUnit??1.);gl.uniform1f(u.auroraLux,options.lux??.00061);
      for(const k of ["kGreen","kRed","kFringe","kRays","kWidth","kNight","kBurst","kCloud"])gl.uniform1f(u[k],options.k?.[k]??1);
     gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);gl.blendFuncSeparate(gl.ONE,gl.ONE,gl.ZERO,gl.ONE);
     gl.drawArrays(gl.TRIANGLES,0,3);diagnostics.aurora=true;
    }finally{gl.blendEquationSeparate(...equations);gl.blendFuncSeparate(...factors);if(!on)gl.disable(gl.BLEND);}
   });
  }
  function resetMotion(){previous=null;}
   function drawMotionBlur(cam,options){
    diagnostics.blur=false;
    const d=diagnostics.motionBlur;
    d.change=d.basisChange=null;
    const skip=status=>{d.status=status;return false;};
    if(!options.enabled||options.hdr||options.viewMode!=='earth'||!Number.isFinite(options.strength)||options.strength<=0){resetMotion();return skip('inactive');}
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const m=options.worldToEarth, {time}=options;
    const vectors=[[cam.origin,3],[cam.right,3],[cam.up,3],[cam.forward,3],[m,9]];
    if(!w||!h||!Number.isFinite(time)||!Number.isFinite(cam.screenScale)||cam.screenScale<=0||!Number.isFinite(cam.screenCenterX)||vectors.some(([v,n])=>v?.length!==n||!Array.from(v).every(Number.isFinite))){
     resetMotion();return skip('invalid-input');
    }
    const last=previous;
    // Snapshot the complete basis, not caller-owned arrays (roll can change right/up only).
    const [origin,right,up,forward,earth]=vectors.map(([v])=>Array.from(v));
    previous={origin,right,up,forward,earth,time,w,h,screenScale:cam.screenScale,screenCenterX:cam.screenCenterX};
    if(!last||last.w!==w||last.h!==h||time<last.time||time-last.time>200)return skip('warming-up');
    const diff=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
    d.basisChange=Math.max(diff(right,last.right),diff(up,last.up),diff(forward,last.forward));
    d.change=Math.max(diff(earth,last.earth),diff(origin,last.origin),d.basisChange,Math.abs(cam.screenScale-last.screenScale),Math.abs(cam.screenCenterX-last.screenCenterX));
    if(d.change<.0002)return skip('stationary');
    if(d.change>.45)return skip('camera-cut');
    let stage='pre-existing';
    const check=()=>{
     const errors=[];
     // WebGL commands that raise an error do not execute. Drain at explicit boundaries
     // so a failed capture/setup cannot become a successful draw sampling black/stale texels.
     for(let i=0;i<16;i++){const code=gl.getError();if(code===gl.NO_ERROR)break;errors.push('0x'+code.toString(16));}
     if(errors.length)throw Error(errors.join(', '));
    };
    try{
     check();
     stage='program';
     if(!vao)throw Error('Could not create motion blur vertex array');
     smear??=make(blur,cameraNames+' frame oldEarth oldEye oldRight oldUp oldForward oldProjection strength');
     check();
     stage='state';
     const alpha=gl.getContextAttributes()?.alpha;
     if(alpha==null)throw Error('Default framebuffer unavailable');
     d.format=alpha?'RGBA8':'RGB8';
     const savedRead=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),savedDraw=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
     const unit=gl.getParameter(gl.ACTIVE_TEXTURE),viewport=gl.getParameter(gl.VIEWPORT),mask=gl.getParameter(gl.COLOR_WRITEMASK);
     const caps=[gl.BLEND,gl.SCISSOR_TEST,gl.DEPTH_TEST,gl.STENCIL_TEST,gl.CULL_FACE,gl.RASTERIZER_DISCARD,gl.SAMPLE_COVERAGE,gl.SAMPLE_ALPHA_TO_COVERAGE];
     const enabled=caps.filter(cap=>gl.isEnabled(cap));
     return state(()=>{
      let savedTexture,savedSampler,readBuffer,drawBuffer;
      try{
       gl.activeTexture(gl.TEXTURE0);
       savedTexture=gl.getParameter(gl.TEXTURE_BINDING_2D);
       savedSampler=gl.getParameter(gl.SAMPLER_BINDING);gl.bindSampler(0,null);
       gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
       readBuffer=gl.getParameter(gl.READ_BUFFER);gl.readBuffer(gl.BACK);
       check();
       stage='texture';
       if(!motionTexture||motionTexture.w!==w||motionTexture.h!==h){
        const tex=gl.createTexture();if(!tex)throw Error('Could not create motion blur texture');
        try{
         gl.bindTexture(gl.TEXTURE_2D,tex);
         gl.texStorage2D(gl.TEXTURE_2D,1,alpha?gl.RGBA8:gl.RGB8,w,h);
         gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
         gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
         gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
         gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
         check();
        }catch(error){gl.deleteTexture(tex);throw error;}
        if(motionTexture)gl.deleteTexture(motionTexture.tex);
        motionTexture={tex,w,h};
       }else gl.bindTexture(gl.TEXTURE_2D,motionTexture.tex);
       stage='capture';
       gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
       check();
       stage='setup';
       gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
       drawBuffer=gl.getParameter(gl.DRAW_BUFFER0);gl.drawBuffers([gl.BACK]);
       gl.viewport(0,0,w,h);gl.colorMask(true,true,true,true);
       for(const cap of enabled)gl.disable(cap);
       bind(smear,cam,m);const u=smear.u;
       gl.uniform1i(u.frame,0);gl.uniformMatrix3fv(u.oldEarth,false,last.earth);
       gl.uniform3fv(u.oldEye,last.origin);gl.uniform3fv(u.oldRight,last.right);
       gl.uniform3fv(u.oldUp,last.up);gl.uniform3fv(u.oldForward,last.forward);
       gl.uniform2f(u.oldProjection,last.screenScale,last.screenCenterX);
       gl.uniform1f(u.strength,options.strength);
       check();
       stage='draw';
       // This is the only command that writes pixels; an invalid draw is ignored by GL.
       gl.drawArrays(gl.TRIANGLES,0,3);
       check();
       diagnostics.blur=true;d.status='applied';return true;
      }finally{
       if(drawBuffer!==undefined)gl.drawBuffers([drawBuffer]);
       gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,savedDraw);
       if(readBuffer!==undefined)gl.readBuffer(readBuffer);
       gl.bindFramebuffer(gl.READ_FRAMEBUFFER,savedRead);
       gl.viewport(...viewport);gl.colorMask(...mask);
       for(const cap of enabled)gl.enable(cap);
       if(savedSampler!==undefined)gl.bindSampler(0,savedSampler);
       if(savedTexture!==undefined)gl.bindTexture(gl.TEXTURE_2D,savedTexture);
       gl.activeTexture(unit);
      }
     });
    }catch(error){
     d.failures++;d.lastFailure={stage,error:String(error.message||error)};
     return skip('failed');
    }
   }
  return {drawAurora,drawMotionBlur,resetMotion,diagnostics};
 }
 root.EarthEffects=Object.freeze({create,level});
 if(!root.EarthMedia&&typeof root.wallpaperRegisterAudioListener==='function'){
  root.wallpaperRegisterAudioListener(receive);registered=true;
 }
})(typeof window==='object'?window:globalThis);
