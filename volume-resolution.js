'use strict';
(function(root){
 // v1.9.0: radiance and transmittance share one 2-layer array, so composite needs one sampler unit.
 const uniformNames=Object.freeze(['uVolumeFullSize','uVolume']);
 const guide=`
// Separate logarithmic depth bands for sky, Earth, Moon, and Sun.
float volumeDepthGuide(float earth,float moon,float sun){
 float distance=min(earth,min(moon,sun));
 if(distance>=1.e19)return 0.;
 float body=earth<min(moon,sun)?1.:(moon<sun?2.:3.);
 return 32.*body+log2(1.+min(distance,1.e6));
}`;
 const upsample=`
uniform highp sampler2DArray uVolume; // layer 0 radiance+depth guide, layer 1 transmittance+tau
bool readVolume(float guide,inout vec3 light,inout vec3 trans,inout float tau){
 ivec2 size=textureSize(uVolume,0).xy;
 vec2 pixel=gl_FragCoord.xy*vec2(size)/uResolution-.5;
 ivec2 origin=ivec2(floor(pixel));vec2 blend=fract(pixel);
 vec3 radiance=vec3(0.);vec4 transmittance=vec4(0.);
 for(int i=0;i<4;i++){
  ivec2 offset=ivec2(i%2,i/2);
  float weight=(offset.x==0?1.-blend.x:blend.x)*(offset.y==0?1.-blend.y:blend.y);
  if(weight<=0.)continue;
  ivec2 samplePixel=clamp(origin+offset,ivec2(0),size-1);
  vec4 sampleValue=texelFetch(uVolume,ivec3(samplePixel,0),0);
  // A mixed footprint or depth jump takes the full-resolution integration.
  if(floor(sampleValue.a/32.)!=floor(guide/32.)||abs(sampleValue.a-guide)>.18)return false;
  radiance+=weight*sampleValue.rgb;
  transmittance+=weight*texelFetch(uVolume,ivec3(samplePixel,1),0);
 }
 light=radiance;trans=clamp(transmittance.rgb,0.,1.);tau=max(transmittance.a,0.);
 return true;
}`;
 const volumeCall='if(uDebug==0)volume(ro,rd,limit,light,trans,tau);';
 function fragment(source,pass){
  const index=source.lastIndexOf('void main(){');
  const prefix=source.slice(0,index),main=source.slice(index);
  if(index<0||!main.includes(volumeCall))throw Error('Volume source boundary missing');
  const depth='volumeDepthGuide(earthDistance,moonDistance,sunDistance)';
  if(pass==='composite')return prefix+guide+upsample+main.replace(volumeCall,
   `if(uDebug==0&&!readVolume(${depth},light,trans,tau))volume(ro,rd,limit,light,trans,tau);`);
  const end=main.indexOf(' vec3 background='),cameraEnd=main.indexOf('\n vec3 ro=');
  if(pass!=='volume'||end<0||cameraEnd<0)throw Error('Volume integration boundary missing');
  return prefix.replace('out vec4 fragColor;',
   'layout(location=0) out vec4 fragColor;\nlayout(location=1) out vec4 volumeTrans;\nuniform vec2 uVolumeFullSize;')+guide+`
void main(){
 vec2 viewport=max(uVolumeFullSize,vec2(1.));
 vec2 pixel=gl_FragCoord.xy*viewport/uResolution;
 vec2 p=(pixel-.5*viewport)/viewport.y;
 float center=uProjection.x>0.?uProjection.y:(viewport.x/viewport.y>1.35?.53:.47);
 p.x-=(center-.5)*viewport.x/viewport.y;`+main.slice(cameraEnd,end).replace(/ if\(uDebug==3\)[^\n]+\n/,'')+`
 if(any(isnan(light))||any(isinf(light)))light=vec3(0.);
 if(any(isnan(trans))||any(isinf(trans)))trans=vec3(1.);
 if(isnan(tau)||isinf(tau))tau=0.;
 fragColor=vec4(clamp(light,0.,60000.),${depth});
 volumeTrans=vec4(clamp(trans,0.,1.),min(max(tau,0.),60000.));
}`;
 }
 function create(gl){
  let target=null,active=null,failedKey=null,error=null,disposed=false;
  const supported=!!gl.getExtension('EXT_color_buffer_float')&&gl.getParameter(gl.MAX_DRAW_BUFFERS)>=2&&gl.getParameter(gl.MAX_COLOR_ATTACHMENTS)>=2;
  function remove(value){
   if(!value)return;
   if(value.fb)gl.deleteFramebuffer(value.fb);
   for(const texture of value.textures)if(texture)gl.deleteTexture(texture);
  }
  function resize(fullWidth,fullHeight,{factor=1,physical=false}={}){
   if(active||disposed||gl.isContextLost())return false;
   if(factor===1){remove(target);target=null;failedKey=null;error=null;return false;}
   if(!supported||![.5,.25].includes(factor)||!Number.isInteger(fullWidth)||!Number.isInteger(fullHeight)||fullWidth<1||fullHeight<1)return false;
   const width=Math.ceil(fullWidth*factor),height=Math.ceil(fullHeight*factor);
   const key=`${width}x${height}/${physical?'32f':'16f'}`;
   if(target?.key===key){error=null;return true;}
   if(key===failedKey){error='Previous allocation failed for '+key;return false;}
   const previousDraw=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),previousTexture=gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
   const next={fb:null,textures:[],width,height,key,physical:!!physical};
   let retired=null;
   try{
    next.fb=gl.createFramebuffer();
    if(!next.fb)throw Error('Volume framebuffer allocation failed');
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,next.fb);
    const texture=gl.createTexture();next.textures.push(texture);
    if(!texture)throw Error('Volume texture allocation failed');
    gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,physical?gl.RGBA32F:gl.RGBA16F,width,height,2);
    for(const [key,value] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D_ARRAY,key,value);
    for(let i=0;i<2;i++)gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,texture,0,i);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
    const status=gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER),code=gl.getError();
    if(status!==gl.FRAMEBUFFER_COMPLETE||code!==gl.NO_ERROR)throw Error(`Volume framebuffer incomplete (${status}, WebGL ${code})`);
    retired=target;target=next;failedKey=null;error=null;
    return true;
   }catch(reason){error=String(reason.message||reason);failedKey=key;remove(next);return false;}
   finally{
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,previousDraw);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY,retired?.textures.includes(previousTexture)?null:previousTexture);
    remove(retired);
   }
  }
  function beginVolume(){
   if(active||!target||error||disposed||gl.isContextLost())return false;
   active={framebuffer:gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),viewport:gl.getParameter(gl.VIEWPORT),
    blend:gl.isEnabled(gl.BLEND),scissor:gl.isEnabled(gl.SCISSOR_TEST),mask:gl.getParameter(gl.COLOR_WRITEMASK)};
   gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,target.fb);
   gl.viewport(0,0,target.width,target.height);
   gl.disable(gl.BLEND);gl.disable(gl.SCISSOR_TEST);gl.colorMask(true,true,true,true);
   return true;
  }
  function endVolume(){
   if(!active)return;
   const previous=active;active=null;
   gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,previous.framebuffer);gl.viewport(...previous.viewport);
   if(previous.blend)gl.enable(gl.BLEND);
   if(previous.scissor)gl.enable(gl.SCISSOR_TEST);
   gl.colorMask(...previous.mask);
  }
  function bindComposite(locations,{unit,radiance}={}){
   if(active||!target||error||disposed||gl.isContextLost())return false;
   const slot=Number.isInteger(unit)?unit:Number.isInteger(radiance)?radiance:2,previous=gl.getParameter(gl.ACTIVE_TEXTURE);
   try{
    gl.activeTexture(gl.TEXTURE0+slot);gl.bindTexture(gl.TEXTURE_2D_ARRAY,target.textures[0]);gl.uniform1i(locations.uVolume,slot);
    return true;
   }finally{gl.activeTexture(previous);}
  }
  function dispose(){endVolume();remove(target);target=null;disposed=true;}
  return Object.freeze({resize,beginVolume,endVolume,bindComposite,dispose,
   get size(){return target?[target.width,target.height]:null;},
   diagnostics(){return {supported,ready:!!target&&!error&&!disposed,size:target?[target.width,target.height]:null,
    format:target?(target.physical?'RGBA32F':'RGBA16F'):null,
    bytes:target?target.width*target.height*(target.physical?32:16):0,layout:'2-layer TEXTURE_2D_ARRAY (0 radiance+guide, 1 trans+tau)',error};}});
 }
 const api=Object.freeze({create,uniformNames,fragment});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.EarthVolumeResolution=api;
})(typeof window==='object'?window:globalThis);
