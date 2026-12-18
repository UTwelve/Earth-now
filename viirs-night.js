/* Earth Now v1.9.0: bounded, local-only VIIRS radiance streaming.
 * Disk and GPU payloads use R16F radiance/16. Legacy Float32 inputs are supported.
 * IEEE half relative rounding <=~0.049% for normal values; smallest nonzero decoded
 * radiance is 16*2^-24 = 9.536743e-7. Values below half that may round to zero.
 * No radiometric conversion to visible cd/m², exposure or RGB is performed here.
 */
(function(root){
 'use strict';
 const VERSION='1.9.0',SCALE=16,UNIFORMS=Object.freeze(['uViirsBase','uViirsTiles','uViirsPage','uViirsReady','uViirsDetailReady','uViirsScale','uViirsGeo','uViirsSourceSize','uViirsUVTransform','uViirsTileShape','uViirsLevelInfo[0]','uViirsLevelCount','uViirsPageSize']);
 const GLSL=`
uniform highp sampler2D uViirsBase,uViirsPage;
uniform highp sampler2DArray uViirsTiles;
uniform bool uViirsReady,uViirsDetailReady;
uniform float uViirsScale;
uniform vec4 uViirsGeo; // west edge, north edge, native pixel degrees, south edge
uniform vec2 uViirsSourceSize,uViirsTileShape,uViirsPageSize; // native size; interior/outer
uniform vec4 uViirsUVTransform; // x/y global cell scale, exact half-cell offsets
uniform vec4 uViirsLevelInfo[5]; // level width,height,page y offset,factor
uniform int uViirsLevelCount;
float viirsBaseRadiance(vec2 uv,float angularFootprint){
 if(!uViirsReady)return 0.;float lat=uv.y*180.-90.;if(lat>uViirsGeo.y||lat<uViirsGeo.w)return 0.;
 vec2 size=vec2(textureSize(uViirsBase,0));float latitude=max(cos(radians(lat)),.02);
 float footprint=max(angularFootprint,0.);float lod=clamp(log2(max(1.,max(footprint*size.y/3.14159265359,footprint*size.x/(6.28318530718*latitude)))),0.,log2(max(size.x,size.y)));
 return max(0.,textureLod(uViirsBase,vec2(fract(uv.x),1.-uv.y),lod).r)*uViirsScale;
}
float viirsRadiance(vec2 uv,float angularFootprint){
 float base=viirsBaseRadiance(uv,angularFootprint);if(!uViirsReady||!uViirsDetailReady)return base;
 float lat=uv.y*180.-90.;if(lat>uViirsGeo.y||lat<uViirsGeo.w)return 0.;
 vec2 native=vec2(mod(fract(uv.x)*uViirsUVTransform.x+uViirsUVTransform.z,uViirsSourceSize.x),(1.-uv.y)*uViirsUVTransform.y-uViirsUVTransform.w);
 if(native.y<0.||native.y>=uViirsSourceSize.y)return 0.;
 float pixelAngle=radians(uViirsGeo.z),cosLat=max(cos(radians(lat)),.02);
 float wanted=max(0.,log2(max(1.,max(angularFootprint/pixelAngle,angularFootprint/(pixelAngle*cosLat)))));
 if(wanted>=float(uViirsLevelCount))return base;
 int first=int(floor(wanted));
 for(int level=0;level<5;level++){
  if(level<first||level>=uViirsLevelCount)continue;
  vec4 info=uViirsLevelInfo[level];float factor=info.w;vec2 pixel=native/factor;ivec2 cell=ivec2(floor(pixel/uViirsTileShape.x));
  ivec2 across=ivec2(ceil(info.xy/uViirsTileShape.x));if(cell.x<0||cell.y<0||cell.x>=across.x||cell.y>=across.y)continue;
  vec4 entry=texelFetch(uViirsPage,ivec2(cell.x,cell.y+int(info.z)),0);ivec4 page=ivec4(floor(entry*255.+.5));
  if(page.g==2)return 0.;if(page.g!=1||page.r<1)continue;
  vec2 local=pixel-vec2(cell)*uViirsTileShape.x;float gutter=(uViirsTileShape.y-uViirsTileShape.x)*.5;
  vec2 tc=(local+gutter)/uViirsTileShape.y;
  float fine=max(0.,textureLod(uViirsTiles,vec3(tc,float(page.r-1)),0.).r)*uViirsScale;
  // Gutter pixels are real adjacent samples, so fully resident neighbour tiles
  // use exactly the same bilinear signal at their common edge. Do not always
  // fade to the coarse base: that would draw dark grid lines through bright cities.
  float fade=1.;
  if(local.x<2.||local.x>uViirsTileShape.x-2.){int dx=local.x<2.?-1:1;int nx=(cell.x+dx+across.x)%across.x;int status=int(floor(texelFetch(uViirsPage,ivec2(nx,cell.y+int(info.z)),0).g*255.+.5));if(status==0)fade*=smoothstep(0.,2.,dx<0?local.x:uViirsTileShape.x-local.x);}
  if(local.y<2.||local.y>uViirsTileShape.x-2.){int dy=local.y<2.?-1:1;int ny=cell.y+dy;if(ny>=0&&ny<across.y){int status=int(floor(texelFetch(uViirsPage,ivec2(cell.x,ny+int(info.z)),0).g*255.+.5));if(status==0)fade*=smoothstep(0.,2.,dy<0?local.y:uViirsTileShape.x-local.y);}}
  return mix(base,fine,fade);
 }
 return base;
}
`;
 const f32=new Float32Array(1),u32=new Uint32Array(f32.buffer);
 function half(v){f32[0]=v;const x=u32[0],e=((x>>>23)&255)-112,m=x&0x7fffff;if(e<=0){if(e< -10)return 0;const a=(m|0x800000)>>>(1-e);return (a+4095+((a>>>13)&1))>>>13;}if(e>=31)return 0x7bff;return Math.min(0x7bff,(e<<10)+((m+4095+((m>>>13)&1))>>>13));}
 function toHalf(values){const h=new Uint16Array(values.length);let max=0,zeros=0;for(let i=0;i<values.length;i++){const v=values[i];if(!Number.isFinite(v)||v<0||v>1048064)throw Error('VIIRS payload contains invalid radiance');max=Math.max(max,v);h[i]=half(v/SCALE);if(v>0&&h[i]===0)zeros++;}return {data:h,max,underflowPixels:zeros};}
 async function toHalfBatched(values,cancelled){const result=new Uint16Array(values.length);let max=0,underflowPixels=0;for(let begin=0;begin<values.length;begin+=262144){if(cancelled?.())throw Error('VIIRS conversion cancelled');const converted=toHalf(values.subarray(begin,Math.min(values.length,begin+262144)));result.set(converted.data,begin);max=Math.max(max,converted.max);underflowPixels+=converted.underflowPixels;if(begin+262144<values.length)await new Promise(resolve=>setTimeout(resolve,0));}return {data:result,max,underflowPixels};}
 const finite=(v,d)=>Number.isFinite(v)?v:d,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 function normalizeManifest(m){
  if(!m||!Array.isArray(m.levels)||m.levels.length<1||m.levels.length>5)throw Error('VIIRS manifest needs 1–5 levels');
  const levels=m.levels.map((l,i)=>{const factor=l.factor,width=l.width,height=l.height,cols=l.tilesAcross??l.cols??Math.ceil(width/512),rows=l.tilesDown??l.rows??Math.ceil(height/512);if(![factor,width,height,cols,rows].every(Number.isInteger)||factor!==2**i||width<1||height<1)throw Error('Invalid VIIRS level geometry');let occupancy=null;if(l.occupancyBase64){const binary=atob(l.occupancyBase64);occupancy=Uint8Array.from(binary,c=>c.charCodeAt(0));if(occupancy.length<Math.ceil(cols*rows/8))throw Error('VIIRS occupancy map is truncated');}return {...l,level:l.level??i,factor,width,height,cols,rows,occupancy,pathTemplate:l.pathTemplate||'tiles/{level}/{x}-{y}.js'};});
  const fine=levels[0],pixelSize=finite(fine.pixelSizeDeg,1/240),west=finite(fine.west,-180-pixelSize/2),north=finite(fine.north,75+pixelSize/2),south=north-fine.height*pixelSize;
  if(Math.abs(fine.width*pixelSize-360)>1e-5||!(south< north))throw Error('VIIRS detail coverage is not a periodic full longitude grid');
  const bases=m.bases||m.base||m.baseLayers;return {raw:m,levels,pixelSize,west,north,south,width:fine.width,height:fine.height,bases,interior:512,outer:514};
 }
 function occupied(level,x,y){if(x<0||x>=level.cols||y<0||y>=level.rows)return false;if(!level.occupancy)return true;const i=y*level.cols+x;return !!(level.occupancy[i>>>3]&(1<<(i&7)));}
 function pointPixel(lon,lat,m){if(!Number.isFinite(lon)||!Number.isFinite(lat)||lat>m.north||lat<m.south)return null;const x=(((lon-m.west)%360)+360)%360/m.pixelSize,y=(m.north-lat)/m.pixelSize;if(y>=m.height)return null;return [Math.min(m.width-1e-9,x),Math.max(0,y)];}
 const normalize=v=>{const n=Math.hypot(...v);return n>0?v.map(x=>x/n):null;};
 function sampleView(camera,matrix,width,height){
  const c=camera||{},eye=c.origin||c.eye,right=c.right,up=c.up,forward=c.forward,scale=c.screenScale??c.projection?.[0],centre=c.screenCenterX??c.projection?.[1]??.5;
  if(![eye,right,up,forward].every(v=>v?.length===3&&Array.from(v).every(Number.isFinite))||!matrix||matrix.length!==9||!Number.isFinite(scale)||scale<=0||!(width>0&&height>0))return [];
  const points=[],aspect=width/height;
  for(let iy=0;iy<=8;iy++)for(let ix=0;ix<=12;ix++){
   const x=(ix/12-.5-(centre-.5))*aspect,y=iy/8-.5,d=normalize(forward.map((v,i)=>v+scale*(x*right[i]+y*up[i])));if(!d)continue;
   const b=eye.reduce((s,v,i)=>s+v*d[i],0),closest=eye.map((v,i)=>v-d[i]*b),det=1-closest.reduce((s,v)=>s+v*v,0);if(det<0)continue;
   const delta=Math.sqrt(det),t=-b-delta>0?-b-delta:-b+delta;if(t<=0)continue;
   const p=eye.map((v,i)=>v+d[i]*t),n=[matrix[0]*p[0]+matrix[3]*p[1]+matrix[6]*p[2],matrix[1]*p[0]+matrix[4]*p[1]+matrix[7]*p[2],matrix[2]*p[0]+matrix[5]*p[1]+matrix[8]*p[2]];
   const lon=Math.atan2(n[2],-n[0])*180/Math.PI,lat=Math.atan2(n[1],Math.hypot(n[0],n[2]))*180/Math.PI;
   const grazing=Math.max(.015,Math.abs(p.reduce((s,v,i)=>s+v*d[i],0))),footprint=t*scale/(height*grazing);points.push({lon,lat,footprint,priority:(ix/12-.5)**2+(iy/8-.5)**2});
  }
  return points;
 }
 function selectTiles(manifest,input,maxSlots=48){
  const m=manifest.levels?.[0]?.occupancy!==undefined?manifest:normalizeManifest(manifest),points=sampleView(input.camera,input.worldToEarth,input.viewportWidth??input.width,input.viewportHeight??input.height).map(p=>({...p,pixel:pointPixel(p.lon,p.lat,m)})).filter(p=>p.pixel);
  if(!points.length)return {level:null,tiles:[],reason:'no-visible-covered-pixels'};
  const footprints=points.map(p=>p.footprint/(m.pixelSize*Math.PI/180*Math.max(.03,Math.cos(p.lat*Math.PI/180)))).sort((a,b)=>a-b),wanted=clamp(Math.floor(Math.log2(Math.max(1,footprints[Math.floor(footprints.length*.35)]))),0,m.levels.length);
  if(wanted>=m.levels.length)return {level:null,tiles:[],reason:'global-base-sufficient'};
  // Unwrap longitudes around the centre-priority sample, preserving antimeridian views.
  const anchor=points.reduce((a,b)=>a.priority<b.priority?a:b).pixel[0];let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(const p of points){let x=p.pixel[0];while(x-anchor>m.width/2)x-=m.width;while(x-anchor< -m.width/2)x+=m.width;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,p.pixel[1]);maxY=Math.max(maxY,p.pixel[1]);}
  for(let level=wanted;level<m.levels.length;level++){
   const l=m.levels[level],span=512*l.factor,loX=Math.floor(minX/span)-1,hiX=Math.floor(maxX/span)+1,loY=Math.max(0,Math.floor(minY/span)-1),hiY=Math.min(l.rows-1,Math.floor(maxY/span)+1),tiles=[],seen=new Set();
   // A whole visible rectangle, not only sparse sample points, prevents unrequested holes.
   if(hiX-loX+1>l.cols||((hiX-loX+1)*(hiY-loY+1)>4096))continue;
   for(let y=loY;y<=hiY;y++)for(let ux=loX;ux<=hiX;ux++){const x=((ux%l.cols)+l.cols)%l.cols,key='L'+level+'/'+x+'/'+y;if(seen.has(key))continue;seen.add(key);if(!occupied(l,x,y))continue;const cx=(ux+.5)*span,cy=(y+.5)*span;tiles.push({key,level,x,y,priority:((cx-anchor)/span)**2+((cy-(minY+maxY)/2)/span)**2});}
   if(tiles.length<=maxSlots){tiles.sort((a,b)=>a.priority-b.priority);return {level,tiles,reason:level===wanted?'native-footprint':'bounded-coarser-level',visibleSamples:points.length};}
  }
  return {level:null,tiles:[],reason:'view-exceeds-detail-budget'};
 }
 // The broker exists independently of any renderer instance; payload scripts never run a fetch.
 const deliveries=new Map();let loaderSequence=0;
 const receiver=root.EarthViirsData||{};receiver.receive=function(key,payload){const d=deliveries.get(key);if(d)d(payload);};root.EarthViirsData=receiver;
 function localPayload(key,url,signal,timeoutMs=20000){
  return new Promise((resolve,reject)=>{if(signal?.aborted){reject(Error('VIIRS load cancelled'));return;}let value,done=false;const script=document.createElement('script'),token=++loaderSequence;
   const finish=(error)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);if(deliveries.get(key)===receive)deliveries.delete(key);script.onload=script.onerror=null;script.remove();if(error)reject(error);else resolve(value);};
   const receive=p=>{value=p;};deliveries.set(key,receive);const abort=()=>finish(Error('VIIRS load cancelled'));
   const timer=setTimeout(()=>finish(Error('VIIRS local payload timeout: '+key)),timeoutMs);signal?.addEventListener('abort',abort,{once:true});script.async=true;script.src=url;script.onload=()=>value?finish():finish(Error('VIIRS script did not deliver expected key '+key));script.onerror=()=>finish(Error('VIIRS local payload unavailable: '+key));script.dataset.viirsLoad=String(token);(document.head||document.documentElement).appendChild(script);
  });
 }
 async function decodePayload(payload,expected={},signal){
  const gpuReady=payload?.encoding==='f16le-radiance-scaled';
  if(!payload||(gpuReady?payload.scale!==SCALE:payload.encoding!=='f32le-radiance')||payload.unit!=='nW cm-2 sr-1'||payload.compression&&payload.compression!=='deflate'||!Number.isInteger(payload.width)||!Number.isInteger(payload.height)||payload.width<1||payload.height<1||typeof payload.deflateBase64!=='string')throw Error('Invalid VIIRS payload contract');
  for(const key of ['level','x','y'])if(expected[key]!==undefined&&payload[key]!==expected[key])throw Error('VIIRS tile identity mismatch: '+key);
  if(expected.width&&payload.width!==expected.width||expected.height&&payload.height!==expected.height)throw Error('VIIRS payload shape mismatch');
  if(payload.width*payload.height>8192*4096||payload.deflateBase64.length>Math.ceil(128*1024*1024/3)*4)throw Error('VIIRS payload exceeds bounded decode size');
  const expectedBytes=payload.width*payload.height*(gpuReady?2:4);
  if(payload.byteLength!==undefined&&payload.byteLength!==expectedBytes)throw Error('VIIRS uncompressed byte length mismatch');
  const expectedHash=payload.rawSHA256?.toLowerCase();
  if(!/^[a-f0-9]{64}$/.test(expectedHash||'')||expected.rawSHA256&&expected.rawSHA256!==expectedHash)throw Error('VIIRS payload has no matching raw SHA-256');
  const max=payload.maxSourceRadiance,underflowPixels=payload.underflowPixels;
  if(gpuReady&&(!Number.isFinite(max)||max<0||max>1048064||!Number.isSafeInteger(underflowPixels)||underflowPixels<0||underflowPixels>expectedBytes/2))throw Error('Invalid VIIRS GPU metadata');
  signal?.throwIfAborted();
  const packed=typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(payload.deflateBase64):Uint8Array.from(atob(payload.deflateBase64),c=>c.charCodeAt(0));
  payload=null;
  if(typeof DecompressionStream!=='function')throw Error('VIIRS needs Deflate decompression support');
  const output=new Uint8Array(expectedBytes),reader=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const cancel=()=>{reader.cancel().catch(()=>{});};
  signal?.addEventListener('abort',cancel,{once:true});
  let received=0;
  try{
   for(;;){
    signal?.throwIfAborted();
    const {done,value}=await reader.read();
    if(done)break;
    if(received+value.byteLength>expectedBytes){await reader.cancel();throw Error('VIIRS inflated payload exceeds declared size');}
    output.set(value,received);received+=value.byteLength;
   }
  }finally{signal?.removeEventListener('abort',cancel);reader.releaseLock();}
  signal?.throwIfAborted();
  if(received!==expectedBytes)throw Error('VIIRS uncompressed byte length mismatch');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',output.buffer)),x=>x.toString(16).padStart(2,'0')).join('');
  signal?.throwIfAborted();
  if(hash!==expectedHash)throw Error('VIIRS payload SHA-256 mismatch');
  if(new Uint8Array(new Uint16Array([1]).buffer)[0]!==1){
   const step=gpuReady?2:4;
   for(let i=0;i<output.length;i+=step)output.subarray(i,i+step).reverse();
  }
  return gpuReady?{data:new Uint16Array(output.buffer),max,underflowPixels,hash}:{values:new Float32Array(output.buffer),hash};
 }
 function create(gl,options={}){
  let m,disposed=false,ready=false,detailReady=false,base=null,atlas=null,page=null,dummyPage=null,dummyArray=null,tier=null,baseEpoch=0,epoch=0,paused=false,interacting=false,idleTimer=null,idleDeadline=null,activeDecodes=0;
  const maxSlots=clamp(Math.floor(finite(options.maxSlots,48)),4,96),concurrent=clamp(Math.floor(finite(options.concurrent,2)),1,4),uploadsPerFrame=clamp(Math.floor(finite(options.uploadsPerFrame,2)),1,4),rootPath=options.assetRoot||'assets/viirs/';
  const idleTrimMs=Math.max(0,finite(options.idleTrimMs,15000)),maxTileBuffers=concurrent+uploadsPerFrame;
  const requestDraw=()=>{if(!disposed&&!paused&&!interacting)options.requestDraw?.();},entries=new Map(),requests=new Map(),failures=new Map(),completed=[],slots=Array.from({length:maxSlots},(_,i)=>({slot:i,key:null,lastUsed:0}));let wanted=new Map(),selection={level:null,reason:'not-updated'},tick=0,queue=[],baseController=null,basePromise=null,pageData=null,pageW=1,pageH=1,levelInfo=new Float32Array(20),baseSize=[1,1],baseLevels=1;
  const stats={version:VERSION,supported:true,ready:false,detailReady:false,source:'VIIRS VNL V2.2 annual2025',format:'R16F',gpuRadianceDivisor:SCALE,normalRelativeRoundingBound:.000489,smallestNonzeroRadiance:SCALE*2**-24,maxSlots,concurrent,uploadsPerFrame,loads:0,decoded:0,uploads:0,evictions:0,cancelled:0,errors:0,staleDiscarded:0,resident:0,wanted:0,pending:0,queued:0,maxResident:0,underflowPixels:0,maxSourceRadiance:0,baseBytes:0,detailBytes:0,pageBytes:0,trimCount:0,basePayloadBytes:0,gpuReadyUploads:0,lastError:null,filter:'linear with explicit LOD',diskMode:'local script payloads only, no HTTP or FilePicker'};
  function error(e){stats.lastError=String(e?.message||e);stats.errors++;options.onError?.(stats.lastError);}
  function state(){const a=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE0);return {active:a,tex2:gl.getParameter(gl.TEXTURE_BINDING_2D),texA:gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY),pbo:gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING),unpack:[gl.UNPACK_ALIGNMENT,gl.UNPACK_ROW_LENGTH,gl.UNPACK_IMAGE_HEIGHT,gl.UNPACK_SKIP_PIXELS,gl.UNPACK_SKIP_ROWS,gl.UNPACK_SKIP_IMAGES,gl.UNPACK_FLIP_Y_WEBGL,gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL].map(k=>[k,gl.getParameter(k)])};}
  function restore(s){gl.bindTexture(gl.TEXTURE_2D,s.tex2);gl.bindTexture(gl.TEXTURE_2D_ARRAY,s.texA);gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,s.pbo);for(const[k,v]of s.unpack)gl.pixelStorei(k,v);gl.activeTexture(s.active);}
  function unpack(){gl.activeTexture(gl.TEXTURE0);gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,null);for(const k of [gl.UNPACK_ROW_LENGTH,gl.UNPACK_IMAGE_HEIGHT,gl.UNPACK_SKIP_PIXELS,gl.UNPACK_SKIP_ROWS,gl.UNPACK_SKIP_IMAGES])gl.pixelStorei(k,0);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);}
  function params(target,min=gl.LINEAR){gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,min);gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(target,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(target,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);}
  function check(){if(gl.isContextLost())throw Error('VIIRS GPU context lost');const e=gl.getError();if(e!==gl.NO_ERROR)throw Error('VIIRS GPU upload error '+e);}
  try{
   if(!gl||typeof gl.texStorage3D!=='function')throw Error('VIIRS requires WebGL2');if(gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)<15)throw Error('VIIRS requires 15 fragment texture units');
   const s=state();try{unpack();dummyPage=gl.createTexture();if(!dummyPage)throw Error('VIIRS dummy allocation failed');gl.bindTexture(gl.TEXTURE_2D,dummyPage);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));params(gl.TEXTURE_2D,gl.NEAREST);dummyArray=gl.createTexture();if(!dummyArray)throw Error('VIIRS array dummy allocation failed');gl.bindTexture(gl.TEXTURE_2D_ARRAY,dummyArray);gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.R8,1,1,1,0,gl.RED,gl.UNSIGNED_BYTE,new Uint8Array(1));params(gl.TEXTURE_2D_ARRAY,gl.NEAREST);check();}finally{restore(s);}m=normalizeManifest(options.manifest||root.EARTH_VIIRS_MANIFEST);
   // R16F is filterable in WebGL2, but generateMipmap additionally requires the
   // floating format to be colour-renderable. Enable that extension explicitly;
   // another optional HDR/cache pipeline may not have requested it at startup.
   if(!gl.getExtension('EXT_color_buffer_float'))throw Error('VIIRS R16F mip generation requires EXT_color_buffer_float');
  }catch(e){stats.supported=false;error(e);}
  function baseDefinition(requestTier){let defs=m.bases,d=Array.isArray(defs)?defs.find(b=>String(b.width??b.tier)===String(requestTier)):defs?.[requestTier]||defs?.['base-'+requestTier];return {key:d?.key||'base-'+requestTier,file:d?.file||'base-'+requestTier+'.js',width:Number(requestTier),height:Number(requestTier)/2,rawSHA256:d?.rawSHA256};}
  function setTier(requestTier='8192'){
   const next=String(requestTier);if(!['2048','4096','8192'].includes(next))return Promise.reject(Error('Invalid VIIRS base tier'));
   if(disposed||!stats.supported)return Promise.resolve(false);if(tier===next&&ready){if(baseController){++baseEpoch;baseController.abort();baseController=null;}stats.requestedTier=next;return Promise.resolve(true);}if(stats.requestedTier===next&&basePromise)return basePromise;
   stats.requestedTier=next;const version=++baseEpoch,previous=basePromise;baseController?.abort();const controller=baseController=new AbortController(),def=baseDefinition(next);
   basePromise=(async()=>{try{await previous;controller.signal.throwIfAborted();const decoded=await decodePayload(await (options.loadPayload||localPayload)(def.key,rootPath+def.file,controller.signal),def,controller.signal);if(disposed||version!==baseEpoch){stats.staleDiscarded++;return false;}const converted=decoded.data?decoded:await toHalfBatched(decoded.values,()=>disposed||version!==baseEpoch||controller.signal.aborted);if(disposed||version!==baseEpoch||controller.signal.aborted){stats.staleDiscarded++;return false;}const s=state();let texture=null;try{unpack();texture=gl.createTexture();if(!texture)throw Error('VIIRS base allocation failed');gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.R16F,def.width,def.height,0,gl.RED,gl.HALF_FLOAT,converted.data);params(gl.TEXTURE_2D,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.generateMipmap(gl.TEXTURE_2D);check();const old=base;base=texture;texture=null;tier=next;ready=true;baseSize=[def.width,def.height];baseLevels=1+Math.floor(Math.log2(Math.max(def.width,def.height)));stats.baseBytes=Math.ceil(def.width*def.height*2*4/3);stats.basePayloadBytes=decoded.data?.byteLength??decoded.values.byteLength+converted.data.byteLength;if(decoded.data)stats.gpuReadyUploads++;stats.underflowPixels+=converted.underflowPixels;stats.maxSourceRadiance=Math.max(stats.maxSourceRadiance,converted.max);if(old)gl.deleteTexture(old);}finally{if(texture)gl.deleteTexture(texture);restore(s);}requestDraw();return true;}catch(e){if(controller.signal.aborted){stats.cancelled++;return false;}error(e);return false;}finally{if(version===baseEpoch){basePromise=null;baseController=null;}}})();return basePromise;
  }
  function cancelIdleTrim(){
   if(idleTimer!==null)clearTimeout(idleTimer);
   idleTimer=idleDeadline=null;
  }
  function releaseDetails(){
   cancelIdleTrim();
   if(!atlas)return;
   gl.deleteTexture(atlas);gl.deleteTexture(page);
   atlas=page=pageData=null;
   detailReady=false;pageW=pageH=1;
   levelInfo.fill(0);
   entries.clear();
   for(const slot of slots){slot.key=null;slot.lastUsed=0;}
   stats.detailBytes=stats.pageBytes=stats.resident=0;
   stats.trimCount++;
  }
  function scheduleIdleTrim(){
   if(!atlas)return;
   if(idleDeadline===null)idleDeadline=Date.now()+idleTrimMs;
   const remaining=idleDeadline-Date.now();
   if(remaining<=0){releaseDetails();return;}
   if(idleTimer===null)idleTimer=setTimeout(()=>{idleTimer=null;requestDraw();},remaining);
  }
  function allocateDetails(){
   if(atlas)return;const s=state();let nextAtlas=null,nextPage=null;
   try{unpack();const n=m.outer;nextAtlas=gl.createTexture();nextPage=gl.createTexture();if(!nextAtlas||!nextPage)throw Error('VIIRS detail allocation failed');gl.bindTexture(gl.TEXTURE_2D_ARRAY,nextAtlas);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,gl.R16F,n,n,maxSlots);params(gl.TEXTURE_2D_ARRAY);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_R,gl.CLAMP_TO_EDGE);
    pageW=Math.max(...m.levels.map(l=>l.cols));pageH=m.levels.reduce((s,l)=>s+l.rows,0);pageData=new Uint8Array(pageW*pageH*4);let y=0;levelInfo=new Float32Array(20);
    for(let i=0;i<m.levels.length;i++){const l=m.levels[i];l.pageY=y;levelInfo.set([l.width,l.height,y,l.factor],i*4);for(let ty=0;ty<l.rows;ty++)for(let tx=0;tx<l.cols;tx++)if(!occupied(l,tx,ty))pageData[((y+ty)*pageW+tx)*4+1]=2;y+=l.rows;}
    gl.bindTexture(gl.TEXTURE_2D,nextPage);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,pageW,pageH,0,gl.RGBA,gl.UNSIGNED_BYTE,pageData);params(gl.TEXTURE_2D,gl.NEAREST);check();atlas=nextAtlas;page=nextPage;nextAtlas=nextPage=null;detailReady=true;stats.detailBytes=n*n*maxSlots*2;stats.pageBytes=pageData.byteLength;
   }finally{if(nextAtlas)gl.deleteTexture(nextAtlas);if(nextPage)gl.deleteTexture(nextPage);restore(s);}
  }
  function pageEntry(key,slot,flag){const t=key.split('/'),level=m.levels[+t[0].slice(1)],x=+t[1],y=+t[2],i=((level.pageY+y)*pageW+x)*4;pageData[i]=slot+1;pageData[i+1]=flag;return [x,level.pageY+y,pageData.subarray(i,i+4)];}
  function uploadPage(changes){gl.bindTexture(gl.TEXTURE_2D,page);for(const[x,y,data]of changes)gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,data);}
  function cancelStale(){for(const[key,r]of requests)if(!wanted.has(key)){r.controller.abort();requests.delete(key);stats.cancelled++;}queue=queue.filter(t=>wanted.has(t.key));for(let i=completed.length-1;i>=0;i--)if(!wanted.has(completed[i].key)){completed.splice(i,1);stats.staleDiscarded++;}}
  function startLoads(){
   if(disposed||paused||interacting||!ready)return;
   while(activeDecodes<concurrent&&activeDecodes+completed.length<maxTileBuffers&&queue.length){const tile=queue.shift();if(entries.has(tile.key)||requests.has(tile.key)||!wanted.has(tile.key))continue;const failed=failures.get(tile.key);if(failed&&Date.now()-failed<30000)continue;if(failed)failures.delete(tile.key);const controller=new AbortController(),generation=epoch;requests.set(tile.key,{controller,generation});stats.loads++;activeDecodes++;
    const level=m.levels[tile.level],file=level.pathTemplate.replace('{level}',tile.level).replace('{x}',tile.x).replace('{y}',tile.y);
    Promise.resolve().then(()=>(options.loadPayload||localPayload)(tile.key,rootPath+file,controller.signal)).then(payload=>decodePayload(payload,{width:m.outer,height:m.outer,level:tile.level,x:tile.x,y:tile.y},controller.signal)).then(decoded=>{if(disposed||controller.signal.aborted||!wanted.has(tile.key)||generation!==epoch){stats.staleDiscarded++;return;}const h=decoded.data?decoded:toHalf(decoded.values);stats.underflowPixels+=h.underflowPixels;stats.maxSourceRadiance=Math.max(stats.maxSourceRadiance,h.max);completed.push({...tile,data:h.data,gpuReady:!!decoded.data,epoch:generation});stats.decoded++;}).catch(e=>{if(!controller.signal.aborted){failures.set(tile.key,Date.now());error(e);}}).finally(()=>{activeDecodes--;if(requests.get(tile.key)?.controller===controller)requests.delete(tile.key);requestDraw();startLoads();});
   }
  }
  function installCompleted(){
   if(!completed.length||paused||interacting)return;const s=state();try{allocateDetails();unpack();gl.bindTexture(gl.TEXTURE_2D_ARRAY,atlas);
    for(let i=0;i<uploadsPerFrame&&completed.length;i++){const tile=completed.shift();if(tile.epoch!==epoch||!wanted.has(tile.key)){stats.staleDiscarded++;continue;}let target=slots.find(s=>s.key===null)||slots.filter(s=>!wanted.has(s.key)).sort((a,b)=>a.lastUsed-b.lastUsed)[0];if(!target){completed.unshift(tile);break;}
     const changes=[];if(target.key){entries.delete(target.key);changes.push(pageEntry(target.key,-1,0));stats.evictions++;}gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,target.slot,m.outer,m.outer,1,gl.RED,gl.HALF_FLOAT,tile.data);check();changes.push(pageEntry(tile.key,target.slot,1));uploadPage(changes);check();target.key=tile.key;target.lastUsed=tick;entries.set(tile.key,target);stats.uploads++;if(tile.gpuReady)stats.gpuReadyUploads++;
    }
   }catch(e){detailReady=false;error(e);}finally{restore(s);}stats.resident=entries.size;stats.maxResident=Math.max(stats.maxResident,stats.resident);if(completed.length)requestDraw();
  }
  function update(input={}){
   if(disposed||!stats.supported)return;paused=!!input.paused;interacting=!!input.interacting;tick++;
   if(paused){epoch++;for(const r of requests.values())r.controller.abort();stats.cancelled+=requests.size;requests.clear();queue=[];completed.length=0;wanted.clear();selection.keys=null;releaseDetails();return;}
   if(!ready)return;
   const picked={tiles:[],level:null,reason:"web-base-only"},keys=picked.tiles.map(t=>t.key).sort().join('|');
   if(keys!==selection.keys){epoch++;selection={...picked,keys};wanted=new Map(picked.tiles.map(t=>[t.key,t]));cancelStale();for(const r of requests.values()){r.controller.abort();stats.cancelled++;}requests.clear();completed.length=0;queue=picked.tiles.filter(t=>!entries.has(t.key));}
   if(wanted.size)cancelIdleTrim();else scheduleIdleTrim();
   for(const key of wanted.keys())if(entries.has(key))entries.get(key).lastUsed=tick;
   if(!interacting){installCompleted();startLoads();}
   stats.wanted=wanted.size;stats.pending=requests.size;stats.queued=queue.length;stats.selectionLevel=selection.level;stats.selectionReason=selection.reason;stats.epoch=epoch;
  }
  function bind(uniforms,units={}){
   if(!gl||disposed)return false;const baseUnit=units.baseUnit??1,tileUnit=units.tileUnit??9,pageUnit=units.pageUnit??14,active=gl.getParameter(gl.ACTIVE_TEXTURE);const u=uniforms||{};
   try{gl.uniform1i(u.uViirsBase,baseUnit);gl.uniform1i(u.uViirsTiles,tileUnit);gl.uniform1i(u.uViirsPage,pageUnit);gl.uniform1i(u.uViirsReady,ready?1:0);gl.uniform1i(u.uViirsDetailReady,detailReady?1:0);gl.uniform1f(u.uViirsScale,SCALE);
    gl.uniform4f(u.uViirsGeo,m?.west??-180,m?.north??75,m?.pixelSize??1/240,m?.south??-65);gl.uniform2f(u.uViirsSourceSize,m?.width??86400,m?.height??33600);gl.uniform4f(u.uViirsUVTransform,m?.width??86400,180/(m?.pixelSize??1/240),(-180-(m?.west??(-180-1/480)))/(m?.pixelSize??1/240),(90-(m?.north??(75+1/480)))/(m?.pixelSize??1/240));gl.uniform2f(u.uViirsTileShape,m?.interior??512,m?.outer??514);gl.uniform4fv(u['uViirsLevelInfo[0]'],levelInfo);gl.uniform1i(u.uViirsLevelCount,m?.levels.length??0);gl.uniform2f(u.uViirsPageSize,pageW,pageH);
    // Preserve legacy JPG+polar bindings until the scalar base is actually ready.
    if(ready){gl.activeTexture(gl.TEXTURE0+baseUnit);gl.bindTexture(gl.TEXTURE_2D,base);gl.activeTexture(gl.TEXTURE0+tileUnit);gl.bindTexture(gl.TEXTURE_2D_ARRAY,atlas||dummyArray);}else{gl.activeTexture(gl.TEXTURE0+tileUnit);if(!gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY))gl.bindTexture(gl.TEXTURE_2D_ARRAY,dummyArray);}
    gl.activeTexture(gl.TEXTURE0+pageUnit);gl.bindTexture(gl.TEXTURE_2D,page||dummyPage);
   }finally{gl.activeTexture(active);}return ready;
  }
  function dispose(){if(disposed)return;disposed=true;cancelIdleTrim();epoch++;baseEpoch++;baseController?.abort();for(const r of requests.values())r.controller.abort();requests.clear();completed.length=queue.length=0;entries.clear();for(const t of [base,atlas,page,dummyPage,dummyArray])if(t)gl.deleteTexture(t);base=atlas=page=dummyPage=dummyArray=null;ready=detailReady=false;}
  function diagnostics(){return {...stats,idleTrimMs,maxTileBuffers,activeDecodes,trackedTileBuffers:activeDecodes+completed.length,trackedReadyTileBytes:completed.reduce((sum,tile)=>sum+tile.data.byteLength,0),ready,detailReady,disposed,tier,requestedTier:stats.requestedTier||null,baseSize:[...baseSize],baseLevels,epoch,paused,interacting,resident:entries.size,pending:requests.size,completed:completed.length,queued:queue.length,wanted:wanted.size,selectionLevel:selection.level,selectionReason:selection.reason,estimatedGpuBytes:stats.baseBytes+stats.detailBytes+stats.pageBytes,residentKeys:Array.from(entries.keys())};}
  return Object.freeze({init:({tier='8192'}={})=>setTier(tier),setTier,update,bind,dispose,diagnostics});
 }
 const api=Object.freeze({version:VERSION,uniformNames:UNIFORMS,glsl:GLSL,create,normalizeManifest,selectTiles,sampleView,pointPixel,toHalf,decodePayload,localPayload,radianceDivisor:SCALE});if(typeof module==='object'&&module.exports)module.exports=api;else root.EarthViirsNight=api;
})(typeof window==='object'?window:globalThis);
