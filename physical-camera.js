/* Earth Now v1.1.0: scene-referred, GPU-metered physical camera.
 * Interface: EarthPhysicalCamera.create(gl) -> {supported,begin,finish,diagnostics,reset,dispose}.
 * begin({enabled,width,height,now,radianceUnit,compensationEV,adaptationSeconds,surfaceWeighted,highlightMetering}) -> boolean.
 * highlightMetering defaults false. When enabled, the same reduction additionally
 * accumulates weight*min(Y,100000) and exposes to max(geometricMean,0.5*clippedMean).
 * Its 100000 cd/m^2 cap and 0.5 factor are display/camera policies, not physics.
 * B is then a weighted luminance sum instead of a peak; peakCdM2 is null.
 * surfaceWeighted defaults false. When true, scene alpha selects per-pixel meter
 * weight mix(0.02,1,clamp(alpha,0,1)); the RGB log is computed BEFORE weighting.
 * The nonzero background weight and 0.18 key are camera/display choices, not
 * physical constants or EV100. RGB additive overlays should preserve scene alpha.
 * now is performance.now() milliseconds. Scene RGB MUST be linear, additive radiance;
 * radianceUnit converts one scene unit to cd/m^2 (the main renderer supplies Lref).
 * begin clears and binds an RGBA32F scene DRAW_FRAMEBUFFER, retaining the caller's
 * READ_FRAMEBUFFER and all other rendering state. finish({now,hdr,peak}) presents
 * to the DRAW_FRAMEBUFFER and viewport that preceded begin, and restores the state
 * present at finish entry (except those deliberately restored framebuffer/viewport).
 * The 0.18 exposure key is an explicit display policy, not a source-light calibration.
 * HDR output is deliberately unverified: output is ACES-fit SDR + standard sRGB.
 * Float requirements: https://registry.khronos.org/webgl/extensions/EXT_color_buffer_float/
 * and https://registry.khronos.org/webgl/extensions/EXT_float_blend/ .
 */
(function(root){
 'use strict';
 const METER_FLOOR=1e-6, KEY=.18, BACKGROUND_WEIGHT=.02, HIGHLIGHT_CAP=1e5, HIGHLIGHT_FACTOR=.5, READ_INTERVAL_MS=100;
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const finite=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
 const clock=()=>root.performance?root.performance.now():Date.now();
 const VS=`#version 300 es
 precision highp float;
 out vec2 uv;
 void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
 const REDUCE=`#version 300 es
 precision highp float;
 precision highp int;
 uniform sampler2D source;
 uniform ivec2 sourceSize;
 uniform int firstLevel,surfaceWeighted,highlightMetering;
 uniform float radianceUnit,meterFloor,backgroundWeight,highlightCap;
 out vec4 result;
 void main(){
  ivec2 base=ivec2(gl_FragCoord.xy)*4;
  vec4 acc=vec4(0.);
  for(int y=0;y<4;y++)for(int x=0;x<4;x++){
   ivec2 p=base+ivec2(x,y);
   if(any(greaterThanEqual(p,sourceSize)))continue;
   vec4 t=texelFetch(source,p,0);
   if(firstLevel!=0){
    bool invalid=any(isnan(t.rgb))||any(isinf(t.rgb));
    bool invalidAlpha=surfaceWeighted!=0&&(isnan(t.a)||isinf(t.a));
    vec3 rgb=invalid?vec3(0.):max(t.rgb,vec3(0.));
    float Y=dot(rgb,vec3(.2126,.7152,.0722))*radianceUnit;
    invalid=invalid||invalidAlpha||isnan(Y)||isinf(Y);
    if(invalid)Y=0.;
    float weight=surfaceWeighted!=0?mix(backgroundWeight,1.,clamp(invalidAlpha?0.:t.a,0.,1.)):1.;
    acc+=vec4(weight*log2(max(Y,meterFloor)),weight,0.,invalid?1.:0.);
    if(highlightMetering!=0)acc.b+=weight*min(Y,highlightCap);else acc.b=max(acc.b,Y);
   }else{
    acc.rg+=t.rg;if(highlightMetering!=0)acc.b+=t.b;else acc.b=max(acc.b,t.b);acc.a+=t.a;
   }
  }
  result=acc;
 }`;
 const TONE=`#version 300 es
 precision highp float;
 precision highp int;
 in vec2 uv;
 uniform sampler2D source;
 uniform ivec2 sourceSize;
 uniform float radianceUnit,exposure,nightExposure;
 uniform bool manual;
 out vec4 result;
 vec3 aces(vec3 x){
  // Narkowicz ACES fitted SDR shoulder. Limit arguments before x*x overflows.
  x=min(x,vec3(1e10));
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
 }
 vec3 srgb(vec3 x){
  return mix(12.92*x,1.055*pow(x,vec3(1./2.4))-.055,greaterThan(x,vec3(.0031308)));
 }
 void main(){
  ivec2 p=clamp(ivec2(uv*vec2(sourceSize)),ivec2(0),sourceSize-1);
  vec4 s=texelFetch(source,p,0);vec3 c=s.rgb;
  if(any(isnan(c))||any(isinf(c)))c=vec3(0.);
  // Manual: alpha 0.5..1 encodes a body pixel and its day weight; sky (alpha 0) uses the night EV.
  float gain=exposure;if(manual){float day=s.a>=.5?clamp((s.a-.5)*2.,0.,1.):0.;gain=exp2(mix(log2(nightExposure),log2(exposure),day));}
  result=vec4(srgb(aces(max(c,vec3(0.))*radianceUnit*gain)),1.);
 }`;
 const PROBE=`#version 300 es
 precision highp float;
 uniform vec4 value;
 out vec4 result;
 void main(){result=value;}`;
 function create(gl){
  let supported=false,disposed=false,lost=false,active=null,scene=null,levels=[];
  let reduce=null,tone=null,vao=null,lastMeter=-Infinity,lastFrame=null,logExposure=null,maxTargetSize=0;
  const images=new Set(),programs=new Set(),pixel=new Float32Array(4);
  const d={supported:false,reason:'not-initialized',capabilityReason:'not-initialized',
   metering:'GPU log-average HDR',meteringStatus:'uninitialized',actualformat:null,
   measuredCdM2:null,peakCdM2:null,exposureGain:null,exposureEV:null,targetExposure:null,
   targetExposureEV:null,measurementValid:false,readbacks:0,readbackCpuMs:0,
   readbackCpuMsTotal:0,readbackCpuMsMax:0,meterFloorCdM2:METER_FLOOR,
   exposureKey:KEY,readbackIntervalMs:READ_INTERVAL_MS,settling:false,
   surfaceWeighted:false,backgroundWeight:BACKGROUND_WEIGHT,meteredWeight:null,
   highlightMetering:false,clippedArithmeticCdM2:null,exposureMeterCdM2:null,
   highlightCapCdM2:HIGHLIGHT_CAP,highlightArithmeticFactor:HIGHLIGHT_FACTOR,
   reductionChannels:'R=sum(weight*log2(max(Y,floor))), G=sum(weight), B=max(Y), A=invalidCount',
   weightingPolicy:'uniform image pixels',
   displayPolicy:'Camera choices: exposure key 0.18; optional alpha-based 0.02 to 1 weights; optional max(geometric mean,0.5*arithmetic mean clipped at 100000 cd/m^2). These are not physical constants or EV100.',
   hdrRequested:false,hdrOutput:false,outputTransfer:'sRGB',outputMode:'SDR',
   hdrReason:'HDR framebuffer, transfer function and output color space are not verified',
   width:0,height:0,reductionLevels:0,reductionDraws:0,frames:0,
   resources:{textures:0,framebuffers:0,programs:0,vertexArrays:0}};
  const capNames=['BLEND','DEPTH_TEST','STENCIL_TEST','SCISSOR_TEST','CULL_FACE',
   'RASTERIZER_DISCARD','DITHER','SAMPLE_ALPHA_TO_COVERAGE','SAMPLE_COVERAGE'];
  function capture(){
   const s={program:gl.getParameter(gl.CURRENT_PROGRAM),vao:gl.getParameter(gl.VERTEX_ARRAY_BINDING),
    draw:gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),read:gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),
    viewport:Array.from(gl.getParameter(gl.VIEWPORT)),activeTexture:gl.getParameter(gl.ACTIVE_TEXTURE),
    colorMask:Array.from(gl.getParameter(gl.COLOR_WRITEMASK)),
    blendEquation:[gl.getParameter(gl.BLEND_EQUATION_RGB),gl.getParameter(gl.BLEND_EQUATION_ALPHA)],
    blendFunc:[gl.getParameter(gl.BLEND_SRC_RGB),gl.getParameter(gl.BLEND_DST_RGB),
     gl.getParameter(gl.BLEND_SRC_ALPHA),gl.getParameter(gl.BLEND_DST_ALPHA)],
    packBuffer:gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING),
    pack:[gl.getParameter(gl.PACK_ALIGNMENT),gl.getParameter(gl.PACK_ROW_LENGTH),
     gl.getParameter(gl.PACK_SKIP_PIXELS),gl.getParameter(gl.PACK_SKIP_ROWS)],
    caps:capNames.map(n=>gl.isEnabled(gl[n]))};
   gl.activeTexture(gl.TEXTURE0);
   s.texture=gl.getParameter(gl.TEXTURE_BINDING_2D);s.sampler=gl.getParameter(gl.SAMPLER_BINDING);
   gl.activeTexture(s.activeTexture);
   return s;
  }
  function restore(s,output){
   if(gl.isContextLost())return;
   gl.useProgram(s.program);gl.bindVertexArray(s.vao);
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,s.texture);gl.bindSampler(0,s.sampler);
   gl.activeTexture(s.activeTexture);
   gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,output?output.draw:s.draw);
   gl.bindFramebuffer(gl.READ_FRAMEBUFFER,s.read);
   gl.viewport(...(output?output.viewport:s.viewport));
   gl.colorMask(...s.colorMask);
   gl.blendEquationSeparate(...s.blendEquation);gl.blendFuncSeparate(...s.blendFunc);
   capNames.forEach((n,i)=>s.caps[i]?gl.enable(gl[n]):gl.disable(gl[n]));
   gl.bindBuffer(gl.PIXEL_PACK_BUFFER,s.packBuffer);
   [gl.PACK_ALIGNMENT,gl.PACK_ROW_LENGTH,gl.PACK_SKIP_PIXELS,gl.PACK_SKIP_ROWS]
    .forEach((n,i)=>gl.pixelStorei(n,s.pack[i]));
  }
  function prepare(){
   gl.bindVertexArray(vao);gl.activeTexture(gl.TEXTURE0);gl.bindSampler(0,null);
   capNames.forEach(n=>gl.disable(gl[n]));gl.colorMask(true,true,true,true);
  }
  function cleanPack(){
   gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
   gl.pixelStorei(gl.PACK_ALIGNMENT,1);gl.pixelStorei(gl.PACK_ROW_LENGTH,0);
   gl.pixelStorei(gl.PACK_SKIP_PIXELS,0);gl.pixelStorei(gl.PACK_SKIP_ROWS,0);
  }
  function makeProgram(fragment,names){
   let a=null,b=null,p=null;
   function shader(type,source){
    const s=gl.createShader(type);if(!s)throw Error('shader allocation failed');
    gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){
     const why=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error('shader compile: '+why);
    }
    return s;
   }
   try{
    a=shader(gl.VERTEX_SHADER,VS);b=shader(gl.FRAGMENT_SHADER,fragment);p=gl.createProgram();
    if(!p)throw Error('program allocation failed');
    gl.attachShader(p,a);gl.attachShader(p,b);gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('program link: '+gl.getProgramInfoLog(p));
    const result={p,u:Object.fromEntries(names.map(n=>[n,gl.getUniformLocation(p,n)]))};
    programs.add(result);return result;
   }catch(error){if(p)gl.deleteProgram(p);throw error;}
   finally{if(a)gl.deleteShader(a);if(b)gl.deleteShader(b);}
  }
  function deleteProgram(p){if(!p)return;gl.deleteProgram(p.p);programs.delete(p);}
  function makeImage(width,height){
   const t=gl.createTexture(),f=gl.createFramebuffer();
   if(!t||!f){if(t)gl.deleteTexture(t);if(f)gl.deleteFramebuffer(f);throw Error('float target allocation failed');}
   const image={t,f,width,height};
   try{
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,width,height);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,f);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
    const status=gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER);
    if(status!==gl.FRAMEBUFFER_COMPLETE)throw Error('RGBA32F framebuffer incomplete: 0x'+status.toString(16));
    images.add(image);return image;
   }catch(error){gl.deleteTexture(t);gl.deleteFramebuffer(f);throw error;}
  }
  function deleteImage(image){if(!image)return;gl.deleteTexture(image.t);gl.deleteFramebuffer(image.f);images.delete(image);}
  function resources(){d.resources={textures:images.size,framebuffers:images.size,programs:programs.size,vertexArrays:vao?1:0};}
  function release(contextLost){
   if(!contextLost){for(const image of Array.from(images))deleteImage(image);
    for(const p of Array.from(programs))deleteProgram(p);if(vao)gl.deleteVertexArray(vao);}
   images.clear();programs.clear();scene=null;levels=[];reduce=null;tone=null;vao=null;resources();
  }
  function fail(reason){supported=false;d.supported=false;d.reason=reason;d.capabilityReason=reason;d.meteringStatus='unsupported';}
  function initialize(){
   d.actualformat=null;d.probe=null;
   if(disposed||!gl||typeof gl.texStorage2D!=='function'||typeof gl.createVertexArray!=='function'){
    fail(disposed?'disposed':'WebGL2 is required');return;
   }
   if(gl.isContextLost()){lost=true;fail('WebGL context lost');return;}
   const extensions={colorBufferFloat:!!gl.getExtension('EXT_color_buffer_float'),
    floatBlend:!!gl.getExtension('EXT_float_blend')};d.extensions=extensions;
   if(!extensions.colorBufferFloat||!extensions.floatBlend){
    fail('Missing '+[!extensions.colorBufferFloat&&'EXT_color_buffer_float',!extensions.floatBlend&&'EXT_float_blend'].filter(Boolean).join(' + '));return;
   }
   maxTargetSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
   const saved=capture();let test=null,probe=null;
   try{
    vao=gl.createVertexArray();if(!vao)throw Error('VAO allocation failed');
    prepare();test=makeImage(1,1);
    const redBits=gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.FRAMEBUFFER_ATTACHMENT_RED_SIZE);
    const componentType=gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE);
    if(redBits!==32||componentType!==gl.FLOAT)throw Error('actual framebuffer is not 32-bit float');
    probe=makeProgram(PROBE,['value']);gl.useProgram(probe.p);gl.viewport(0,0,1,1);
    gl.clearBufferfv(gl.COLOR,0,new Float32Array(4));
    gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);gl.blendFunc(gl.ONE,gl.ONE);
    gl.uniform4f(probe.u.value,2,65536,.25,1);gl.drawArrays(gl.TRIANGLES,0,3);
    gl.uniform4f(probe.u.value,3,65536,.75,1);gl.drawArrays(gl.TRIANGLES,0,3);
    gl.disable(gl.BLEND);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,test.f);gl.readBuffer(gl.COLOR_ATTACHMENT0);cleanPack();
    pixel.fill(NaN);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,pixel);
    const expected=[5,131072,1,2],actual=Array.from(pixel);
    d.probe={passed:actual.every((v,i)=>Number.isFinite(v)&&Math.abs(v-expected[i])<=Math.abs(expected[i])*1e-6),
     additiveFloatValues:actual,expected,redBits,componentType:'FLOAT',floatReadback:true};
    if(!d.probe.passed)throw Error('RGBA32F additive blend / FLOAT readPixels probe failed: '+actual.join(','));
    d.actualformat='RGBA32F';
    reduce=makeProgram(REDUCE,['source','sourceSize','firstLevel','radianceUnit','meterFloor','surfaceWeighted','backgroundWeight','highlightMetering','highlightCap']);
    tone=makeProgram(TONE,['source','sourceSize','radianceUnit','exposure','nightExposure','manual']);
    supported=true;lost=false;d.supported=true;d.reason=null;d.capabilityReason=null;d.meteringStatus='awaiting-scene';
   }catch(error){release(false);fail(String(error.message||error));}
   finally{deleteImage(test);deleteProgram(probe);restore(saved);resources();}
  }
  function resize(width,height){
   if(scene&&scene.width===width&&scene.height===height)return;
   const created=[];
   try{
    const nextScene=makeImage(width,height);created.push(nextScene);
    const nextLevels=[];let w=width,h=height;
    do{w=Math.ceil(w/4);h=Math.ceil(h/4);const image=makeImage(w,h);created.push(image);nextLevels.push(image);}while(w>1||h>1);
    deleteImage(scene);levels.forEach(deleteImage);scene=nextScene;levels=nextLevels;
    d.width=width;d.height=height;d.reductionLevels=levels.length;lastMeter=-Infinity;
    resources();
   }catch(error){created.forEach(deleteImage);resources();throw error;}
  }
  function begin(options){
   options=options||{};
   if(!options.enabled||disposed||!supported||active||gl.isContextLost())return false;
   const width=Number(options.width),height=Number(options.height),unit=Number(options.radianceUnit);
   if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>maxTargetSize||height>maxTargetSize||!Number.isFinite(unit)||unit<=0){
    d.reason='begin requires positive integer dimensions and finite positive radianceUnit';d.meteringStatus='invalid-options';return false;
   }
   const output={draw:gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),viewport:Array.from(gl.getParameter(gl.VIEWPORT))};
   try{
    // Texture/program/pack state is inspected only during an actual allocation;
    // the steady-state begin path touches just framebuffer, viewport and clear masks.
    if(!scene||scene.width!==width||scene.height!==height){
     const saved=capture();try{resize(width,height);}finally{restore(saved);}
    }
    const scissor=gl.isEnabled(gl.SCISSOR_TEST),mask=Array.from(gl.getParameter(gl.COLOR_WRITEMASK));
    try{
     gl.disable(gl.SCISSOR_TEST);gl.colorMask(true,true,true,true);
     gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,scene.f);gl.clearBufferfv(gl.COLOR,0,new Float32Array(4));
    }finally{gl.colorMask(...mask);if(scissor)gl.enable(gl.SCISSOR_TEST);}
    active={draw:output.draw,viewport:output.viewport,now:finite(options.now,clock()),radianceUnit:unit,
     compensationEV:clamp(finite(options.compensationEV,0),-32,32),
     adaptationSeconds:clamp(finite(options.adaptationSeconds,1),0,120),surfaceWeighted:!!options.surfaceWeighted,
     highlightMetering:!!options.highlightMetering,manualDayEV:Number.isFinite(options.manualDayEV)?options.manualDayEV:null,manualNightEV:Number.isFinite(options.manualNightEV)?options.manualNightEV:null};
    if(d.surfaceWeighted!==active.surfaceWeighted||d.highlightMetering!==active.highlightMetering)lastMeter=-Infinity;
    d.surfaceWeighted=active.surfaceWeighted;d.highlightMetering=active.highlightMetering;
    if(active.highlightMetering)d.peakCdM2=null;
    d.reductionChannels=active.highlightMetering?'R=sum(weight*log2(max(Y,floor))), G=sum(weight), B=sum(weight*min(Y,100000)), A=invalidCount':'R=sum(weight*log2(max(Y,floor))), G=sum(weight), B=max(Y), A=invalidCount';
    d.weightingPolicy=active.surfaceWeighted?'alpha-weighted image pixels: mix(0.02,1,clamp(scene.a,0,1))':'uniform image pixels';
    d.radianceUnit=unit;d.compensationEV=active.compensationEV;d.adaptationSeconds=active.adaptationSeconds;
   }catch(error){
    d.reason='scene target: '+String(error.message||error);d.meteringStatus='failed';
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,output.draw);gl.viewport(...output.viewport);return false;
   }
   gl.viewport(0,0,width,height);return true;
  }
  function meter(now,frame){
   gl.useProgram(reduce.p);const u=reduce.u;
   gl.uniform1i(u.source,0);gl.uniform1f(u.radianceUnit,frame.radianceUnit);gl.uniform1f(u.meterFloor,METER_FLOOR);
   gl.uniform1i(u.surfaceWeighted,frame.surfaceWeighted?1:0);gl.uniform1f(u.backgroundWeight,BACKGROUND_WEIGHT);
   gl.uniform1i(u.highlightMetering,frame.highlightMetering?1:0);gl.uniform1f(u.highlightCap,HIGHLIGHT_CAP);
   let source=scene;
   for(let i=0;i<levels.length;i++){
    const target=levels[i];gl.bindTexture(gl.TEXTURE_2D,source.t);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,target.f);gl.viewport(0,0,target.width,target.height);
    gl.uniform2i(u.sourceSize,source.width,source.height);gl.uniform1i(u.firstLevel,i===0?1:0);
    gl.drawArrays(gl.TRIANGLES,0,3);source=target;d.reductionDraws++;
   }
   gl.bindFramebuffer(gl.READ_FRAMEBUFFER,source.f);gl.readBuffer(gl.COLOR_ATTACHMENT0);cleanPack();pixel.fill(NaN);
   const start=clock();gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,pixel);const elapsed=clock()-start;
   d.readbacks++;d.readbackCpuMs=elapsed;d.readbackCpuMsTotal+=elapsed;d.readbackCpuMsMax=Math.max(d.readbackCpuMsMax,elapsed);
   lastMeter=now;
   const values=Array.from(pixel);d.lastReduction=values;d.meteredWeight=pixel[1];
   const pixelCount=scene.width*scene.height,minWeight=pixelCount*(frame.surfaceWeighted?BACKGROUND_WEIGHT:1);
   const weightTolerance=Math.max(1e-6,pixelCount*2e-7);
   if(!values.every(Number.isFinite)||pixel[1]<=0||pixel[1]<minWeight-weightTolerance||pixel[1]>pixelCount+weightTolerance){
    d.measurementValid=false;d.meteringStatus='failed-float-readback';d.reason='Invalid GPU reduction readback or pixel weight';return false;
   }
   if(pixel[3]!==0){d.measurementValid=false;d.meteringStatus='failed-invalid-scene-radiance';d.reason='Non-finite linear scene radiance: '+pixel[3]+' pixels';return false;}
   d.measuredCdM2=Math.pow(2,pixel[0]/pixel[1]);
   d.clippedArithmeticCdM2=frame.highlightMetering?pixel[2]/pixel[1]:null;
   d.exposureMeterCdM2=frame.highlightMetering?Math.max(d.measuredCdM2,HIGHLIGHT_FACTOR*d.clippedArithmeticCdM2):d.measuredCdM2;
   d.peakCdM2=frame.highlightMetering?null:pixel[2];
   d.measurementValid=true;d.meteringStatus='measured';d.reason=null;d.lastMeasurementAt=now;return true;
  }
  function finish(options){
   if(!active||disposed)return false;
   const frame=active;active=null;
   if(gl.isContextLost()){lost=true;fail('WebGL context lost');return false;}
   options=options||{};const saved=capture(),now=finite(options.now,frame.now);
   d.hdrRequested=!!options.hdr;d.requestedPeak=finite(options.peak,null);
   d.hdrOutput=false;d.outputMode='SDR';d.outputTransfer='sRGB';
   try{
    prepare();
    const manual=frame.manualDayEV!==null&&frame.manualNightEV!==null;
    if(manual){
     if(now<lastMeter||now-lastMeter>=READ_INTERVAL_MS){try{meter(now,frame);}catch{}}
     // Fixed photographic EV per hemisphere: gain = 2^EV relative to the 0.18 key at 1 cd/m^2.
     d.exposureStatus='manual-hemisphere-ev';d.measurementValid=true;d.meteringStatus='manual';d.settling=false;
     d.exposureEV=frame.manualDayEV;d.exposureGain=Math.pow(2,frame.manualDayEV);d.nightExposureEV=frame.manualNightEV;d.nightExposureGain=Math.pow(2,frame.manualNightEV);
     gl.useProgram(tone.p);gl.bindTexture(gl.TEXTURE_2D,scene.t);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,frame.draw);gl.viewport(...frame.viewport);
     gl.uniform1i(tone.u.source,0);gl.uniform2i(tone.u.sourceSize,scene.width,scene.height);gl.uniform1f(tone.u.radianceUnit,frame.radianceUnit);
     gl.uniform1f(tone.u.exposure,d.exposureGain);gl.uniform1f(tone.u.nightExposure,d.nightExposureGain);gl.uniform1i(tone.u.manual,1);
     gl.drawArrays(gl.TRIANGLES,0,3);d.frames++;return true;
    }
    if(now<lastMeter||now-lastMeter>=READ_INTERVAL_MS)meter(now,frame);
    if(d.measuredCdM2===null){d.settling=false;return false;}
    d.targetExposureEV=clamp(Math.log2(KEY)-Math.log2(Math.max(d.exposureMeterCdM2,METER_FLOOR))+frame.compensationEV,-48,32);
    d.targetExposure=Math.pow(2,d.targetExposureEV);
    const gap=lastFrame===null?0:now-lastFrame;
    const dt=gap>1000||gap<0?0:Math.min(.25,gap/1000);d.adaptationDeltaSeconds=dt;
    if(logExposure===null)logExposure=d.targetExposureEV;
    else logExposure+=(d.targetExposureEV-logExposure)*(frame.adaptationSeconds===0?1:-Math.expm1(-dt/frame.adaptationSeconds));
    lastFrame=now;d.exposureEV=logExposure;d.exposureGain=Math.pow(2,logExposure);
    d.settling=Math.abs(logExposure-d.targetExposureEV)>.005;
    d.exposureStatus=d.measurementValid?'metered':'holding-last-valid-measurement';
    gl.useProgram(tone.p);gl.bindTexture(gl.TEXTURE_2D,scene.t);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,frame.draw);gl.viewport(...frame.viewport);
    gl.uniform1i(tone.u.source,0);gl.uniform2i(tone.u.sourceSize,scene.width,scene.height);
    gl.uniform1f(tone.u.radianceUnit,frame.radianceUnit);gl.uniform1f(tone.u.exposure,d.exposureGain);gl.uniform1f(tone.u.nightExposure,d.exposureGain);gl.uniform1i(tone.u.manual,0);
    gl.drawArrays(gl.TRIANGLES,0,3);d.frames++;return d.measurementValid;
   }catch(error){d.measurementValid=false;d.reason='physical camera finish: '+String(error.message||error);d.meteringStatus='failed';return false;}
   finally{restore(saved,frame);resources();}
  }
  function reset(){
   // Call on a camera discontinuity or an explicit exposure restart. Pauses >1s
   // also reset the frame clock in finish without jumping the adapted exposure.
   lastMeter=-Infinity;lastFrame=null;logExposure=null;
   Object.assign(d,{measuredCdM2:null,peakCdM2:null,meteredWeight:null,clippedArithmeticCdM2:null,exposureMeterCdM2:null,exposureGain:null,exposureEV:null,
    targetExposure:null,targetExposureEV:null,measurementValid:false,settling:false,
    exposureStatus:'awaiting-scene',meteringStatus:supported?'awaiting-scene':'unsupported'});
  }
  function contextLost(){
   lost=true;active=null;release(true);reset();d.actualformat=null;fail('WebGL context lost');
  }
  function contextRestored(){if(disposed)return;lost=false;reset();initialize();}
  const canvas=gl&&gl.canvas;
  if(canvas&&canvas.addEventListener){canvas.addEventListener('webglcontextlost',contextLost);canvas.addEventListener('webglcontextrestored',contextRestored);}
  function dispose(){
   if(disposed)return;
   if(active&&!gl.isContextLost()){
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,active.draw);gl.viewport(...active.viewport);
   }
   active=null;release(lost||!gl||gl.isContextLost());disposed=true;supported=false;d.supported=false;d.reason='disposed';d.meteringStatus='disposed';
   if(canvas&&canvas.removeEventListener){canvas.removeEventListener('webglcontextlost',contextLost);canvas.removeEventListener('webglcontextrestored',contextRestored);}
  }
  initialize();
  return {get supported(){return supported;},begin,finish,reset,dispose,
   diagnostics(){resources();return JSON.parse(JSON.stringify(d));}};
 }
 root.EarthPhysicalCamera=Object.freeze({create});
})(typeof window!=='undefined'?window:globalThis);
