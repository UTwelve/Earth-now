'use strict';
/* Prototype only: a true offline blur shares the existing VIIRS page sampler.
 * Page bytes stay at integer (x,y), blur fields occupy rows >=256 in RGBA16F.
 */
(function(root){
 const uniformNames=Object.freeze(['uNightBlurReady','uNightBlurLayout','uNightBlurSigmas[0]']);
 const glsl=`
uniform bool uNightBlurReady;
uniform vec4 uNightBlurLayout; // total width,total height,page rows,field height
uniform float uNightBlurSigmas[8]; // sigma in 512-row reference pixels
float bakedNightLevel(vec2 uv,int level){
 vec2 panel=vec2(uNightBlurLayout.x,uNightBlurLayout.w);
 vec2 p=vec2(fract(uv.x),clamp(1.-uv.y,.5/panel.y,1.-.5/panel.y))*panel;
 p.y+=uNightBlurLayout.z+float(level/4)*panel.y;
 return textureLod(uViirsPage,p/uNightBlurLayout.xy,0.)[level%4]*uViirsScale;
}
vec3 prebakedNight(vec2 uv,float radius){
 float sigma=max(radius,0.)*.125;
 if(!uNightBlurReady||sigma<uNightBlurSigmas[0])return runtimeNightBlur(uv,radius);
 float lat=uv.y*180.-90.;if(lat>uViirsGeo.y||lat<uViirsGeo.w)return vec3(0.);
 int lo=6;for(int i=0;i<7;i++){if(sigma<uNightBlurSigmas[i+1]){lo=i;break;}}
 float a=uNightBlurSigmas[lo],b=uNightBlurSigmas[lo+1];
 float weight=clamp((sigma*sigma-a*a)/(b*b-a*a),0.,1.);
 return viirsDisplayEmission(mix(bakedNightLevel(uv,lo),bakedNightLevel(uv,lo+1),weight));
}`;
 let delivery=null;root.EarthNightBlurData={receive:p=>delivery?.(p)};
 async function load(url,signal){
  let payload;await new Promise((resolve,reject)=>{
   const script=document.createElement('script');let done=false;
   const finish=e=>{if(done)return;done=true;clearTimeout(timer);delivery=null;script.remove();signal?.removeEventListener('abort',abort);e?reject(e):resolve();};
   const abort=()=>finish(Error('Night blur cancelled'));delivery=p=>{payload=p;};
   const timer=setTimeout(()=>finish(Error('Night blur local payload timeout')),30000);
   signal?.addEventListener('abort',abort,{once:true});script.onload=()=>finish(payload?null:Error('Missing night blur payload'));script.onerror=()=>finish(Error('Night blur payload load failed'));script.src=url;document.head.append(script);
  });
  if(payload?.encoding!=='f16le-rgba-radiance-scaled'||payload.scale!==16||payload.width!==1024||payload.height!==1024||payload.pageRows!==256||payload.fieldHeight!==512||payload.channels!==4||payload.byteLength!==8388608||!Array.isArray(payload.sigmasPixels)||payload.sigmasPixels.length!==8||!/^[a-f0-9]{64}$/.test(payload.rawSHA256))throw Error('Invalid prebaked night blur contract');
  signal?.throwIfAborted();
  const packed=Uint8Array.from(atob(payload.deflateBase64),x=>x.charCodeAt(0));const bytes=new Uint8Array(payload.byteLength);
  const reader=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();let n=0;
  try{for(;;){signal?.throwIfAborted();const {done,value}=await reader.read();if(done)break;if(n+value.length>bytes.length){await reader.cancel();throw Error('Night blur payload too large');}bytes.set(value,n);n+=value.length;}}finally{reader.releaseLock();}
  if(n!==bytes.length)throw Error('Night blur payload truncated');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==payload.rawSHA256)throw Error('Night blur SHA mismatch');
  if(new Uint8Array(new Uint16Array([1]).buffer)[0]!==1)for(let i=0;i<bytes.length;i+=2){const a=bytes[i];bytes[i]=bytes[i+1];bytes[i+1]=a;}
  return {data:new Uint16Array(bytes.buffer),sigmas:payload.sigmasPixels,width:1024,height:1280,pageRows:256,fieldHeight:512,sourceSHA:payload.sourceSHA256};
 }
 function create(gl){
  let texture=null,fb=null,program=null,vao=null,lastPage=null,lastRevision=null,disposed=false,error=null;let layout=null,sigmas=null,copies=0,uploadMs=0;
  function enabled(cap,on){on?gl.enable(cap):gl.disable(cap);}
  function save(){const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE0);const s={active,tex:gl.getParameter(gl.TEXTURE_BINDING_2D),program:gl.getParameter(gl.CURRENT_PROGRAM),vao:gl.getParameter(gl.VERTEX_ARRAY_BINDING),fb:gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),viewport:gl.getParameter(gl.VIEWPORT),blend:gl.isEnabled(gl.BLEND),depth:gl.isEnabled(gl.DEPTH_TEST),scissor:gl.isEnabled(gl.SCISSOR_TEST),mask:gl.getParameter(gl.COLOR_WRITEMASK),pbo:gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING),unpack:[gl.UNPACK_ALIGNMENT,gl.UNPACK_ROW_LENGTH,gl.UNPACK_IMAGE_HEIGHT,gl.UNPACK_SKIP_PIXELS,gl.UNPACK_SKIP_ROWS,gl.UNPACK_SKIP_IMAGES,gl.UNPACK_FLIP_Y_WEBGL,gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL].map(k=>[k,gl.getParameter(k)])};return s;}
  function restore(s){gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,s.fb);gl.viewport(...s.viewport);gl.useProgram(s.program);gl.bindVertexArray(s.vao);enabled(gl.BLEND,s.blend);enabled(gl.DEPTH_TEST,s.depth);enabled(gl.SCISSOR_TEST,s.scissor);gl.colorMask(...s.mask);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,s.tex);gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,s.pbo);for(const[k,v]of s.unpack)gl.pixelStorei(k,v);gl.activeTexture(s.active);}
  const check=()=>{const e=gl.getError();if(e!==gl.NO_ERROR)throw Error('Night blur GL '+e);};
  function cleanup(){if(texture)gl.deleteTexture(texture);if(fb)gl.deleteFramebuffer(fb);if(program)gl.deleteProgram(program);if(vao)gl.deleteVertexArray(vao);texture=fb=program=vao=null;layout=null;lastPage=lastRevision=null;}
  function install(pack){
   if(disposed)return false;const s=save(),t=performance.now();try{
    cleanup();if(!gl.getExtension('EXT_color_buffer_float'))throw Error('Night blur needs float rendering');
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,null);for(const[k]of s.unpack)gl.pixelStorei(k,k===gl.UNPACK_ALIGNMENT?1:0);
    texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA16F,pack.width,pack.height);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,pack.pageRows,pack.width,pack.fieldHeight*2,gl.RGBA,gl.HALF_FLOAT,pack.data);
    for(const[k,v]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.REPEAT],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
    fb=gl.createFramebuffer();gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);gl.drawBuffers([gl.COLOR_ATTACHMENT0]);if(gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Night blur framebuffer incomplete');
    const compile=(type,source)=>{const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){const log=gl.getShaderInfoLog(sh);gl.deleteShader(sh);throw Error(log);}return sh;};
    const vs=compile(gl.VERTEX_SHADER,'#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}');
    const fs=compile(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float;uniform sampler2D sourcePage;out vec4 colour;void main(){colour=texelFetch(sourcePage,ivec2(gl_FragCoord.xy),0);}');
    try{program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));}finally{gl.deleteShader(vs);gl.deleteShader(fs);}
    vao=gl.createVertexArray();layout=[pack.width,pack.height,pack.pageRows,pack.fieldHeight];sigmas=new Float32Array(pack.sigmas);check();uploadMs=performance.now()-t;error=null;return true;
   }catch(e){error=String(e.message||e);cleanup();return false;}finally{restore(s);}
  }
  function bind(u,{pageUnit=14,revision=0,pageSize=[1,1]}={}){
   if(!u||u.uNightBlurReady==null)return false;
   gl.uniform1i(u.uNightBlurReady,0);if(!texture||disposed||error)return false;
   const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE0+pageUnit);const page=gl.getParameter(gl.TEXTURE_BINDING_2D);gl.activeTexture(active);
   if(!page||page===texture)return false;
   try{
    if(page!==lastPage||revision!==lastRevision){const s=save();try{
     gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,page);
     // Caller supplies original page dimensions: the copy is bounded to the reserved page rows.
     const size=pageSize;if(size[0]>layout[0]||size[1]>layout[2])throw Error('VIIRS page exceeds blur reserve');
     gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fb);gl.viewport(0,0,size[0],size[1]);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.disable(gl.SCISSOR_TEST);gl.colorMask(true,true,true,true);gl.useProgram(program);gl.bindVertexArray(vao);gl.uniform1i(gl.getUniformLocation(program,'sourcePage'),0);gl.drawArrays(gl.TRIANGLES,0,3);check();lastPage=page;lastRevision=revision;copies++;
    }finally{restore(s);}}
    gl.activeTexture(gl.TEXTURE0+pageUnit);gl.bindTexture(gl.TEXTURE_2D,texture);gl.activeTexture(active);gl.uniform1i(u.uNightBlurReady,1);gl.uniform4fv(u.uNightBlurLayout,layout);gl.uniform1fv(u['uNightBlurSigmas[0]'],sigmas);return true;
   }catch(e){error=String(e.message||e);gl.activeTexture(gl.TEXTURE0+pageUnit);gl.bindTexture(gl.TEXTURE_2D,page);gl.activeTexture(active);return false;}
  }
  return Object.freeze({install,bind,dispose(){cleanup();disposed=true;},diagnostics:()=>({ready:!!texture&&!error&&!disposed,error,bytes:texture?layout[0]*layout[1]*8:0,pageCopies:copies,uploadCpuMs:uploadMs,kind:'offline spherical-diffusion blur approximation, not RGB photometry'})});
 }
 const api=Object.freeze({create,load,glsl,uniformNames});if(typeof module==='object'&&module.exports)module.exports=api;else root.EarthNightBlur=api;
})(typeof window==='object'?window:globalThis);
