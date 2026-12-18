/* Earth Now v1.9.0: bounded, local-only native Blue Marble NG seasonal surface detail.
 * One sampler: a single SRGB8_ALPHA8 2D array. Layer 0 = page table (alpha = linear code,
 * RGB = sRGB mean colour for uniform cells), layers 1..N = 514x514 tiles (512 + 1 px gutter).
 * Page alpha code: 0 not resident, 1..254 resident in layer code, 255 uniform cell (RGB valid).
 * The global 8K uDay remains the base and the fallback; this module only refines it near the camera.
 */
(function(root){
 'use strict';
 const VERSION='1.9.0',INTERIOR=512,OUTER=514,MAX_LEVELS=3;
 const UNIFORMS=Object.freeze(['uSurfaceAtlas','uSurfaceDetailReady','uSurfaceLevelInfo[0]','uSurfaceLevelCount','uSurfaceSize']);
 const GLSL=`
uniform highp sampler2DArray uSurfaceAtlas;
uniform bool uSurfaceDetailReady;
uniform vec4 uSurfaceLevelInfo[3]; // level width, height, page row offset, factor
uniform int uSurfaceLevelCount;
uniform vec2 uSurfaceSize; // native width,height
// Returns false when no detail texel exists at this level; colour is linear (sRGB-decoded).
bool surfaceLevelSample(vec2 uv,int level,out vec3 colour){
 colour=vec3(0.);
 vec4 info=uSurfaceLevelInfo[level];
 vec2 pixel=vec2(fract(uv.x)*info.x,(1.-uv.y)*info.y);
 ivec2 cell=ivec2(floor(pixel/${INTERIOR}.));ivec2 across=ivec2(ceil(info.xy/${INTERIOR}.));
 cell.x=(cell.x%across.x+across.x)%across.x;if(cell.y<0||cell.y>=across.y)return false;
 vec4 entry=texelFetch(uSurfaceAtlas,ivec3(cell.x,cell.y+int(info.z),0),0);int code=int(floor(entry.a*255.+.5));
 if(code==255){colour=entry.rgb;return true;}
 if(code<1)return false;
 vec2 local=pixel-vec2(cell)*${INTERIOR}.;
 colour=textureLod(uSurfaceAtlas,vec3((local+1.)/${OUTER}.,float(code)),0.).rgb;return true;
}
// Base albedo is the existing global sample (already sRGB-decoded, polar cap blended).
// Detail fades in by the continuous wanted level; a missing coarser level never forces a seam.
vec3 surfaceDetailAlbedo(vec2 uv,float angularFootprint,vec3 base){
 if(!uSurfaceDetailReady||uSurfaceLevelCount<1)return base;
 float lat=uv.y*180.-90.;float cosLat=max(cos(radians(lat)),.02);
 float pixelAngle=6.28318530718/uSurfaceSize.x;
 float wanted=log2(max(1.e-6,max(angularFootprint/pixelAngle,angularFootprint/(pixelAngle*cosLat))));
 float last=float(uSurfaceLevelCount);
 if(wanted>=last)return base;
 // Fade the last detail level into the base over its final octave.
 float level=max(wanted,0.);int first=int(floor(level));float frac=level-float(first);
 vec3 fine,coarse;bool hasFine=false,hasCoarse=false;
 for(int i=0;i<3;i++){if(i<first||i>=uSurfaceLevelCount)continue;if(surfaceLevelSample(uv,i,fine)){hasFine=true;first=i;frac=i==int(floor(level))?frac:0.;break;}}
 if(!hasFine)return base;
 int next=first+1;
 if(frac<=0.)return fine;
 if(next>=uSurfaceLevelCount){coarse=base;hasCoarse=true;}
 else hasCoarse=surfaceLevelSample(uv,next,coarse);
 return hasCoarse?mix(fine,coarse,frac):fine;
}
`;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),finite=(v,d)=>Number.isFinite(v)?v:d;
 function normalizeManifest(m){
  if(!m||!Array.isArray(m.levels)||m.levels.length<1||m.levels.length>MAX_LEVELS)throw Error('Surface manifest needs 1–3 levels');
  if(m.width!==86400||m.height!==43200||m.interior!==INTERIOR||m.outer!==OUTER)throw Error('Unexpected surface tile geometry');
  let y=0;const levels=m.levels.map((l,i)=>{if(l.factor!==2**i||l.width!==m.width/l.factor||l.height!==m.height/l.factor)throw Error('Invalid surface level geometry');const out={...l,pageY:y};y+=l.rows;return out;});
  const seasons={};for(const[name,s]of Object.entries(m.seasons||{})){if(!Array.isArray(s.levels)||s.levels.length!==levels.length)throw Error('Season '+name+' level count mismatch');
   seasons[name]=s.levels.map((sl,i)=>{const occ=Uint8Array.from(atob(sl.occupancyBase64),c=>c.charCodeAt(0)),uni=Uint8Array.from(atob(sl.uniformRGBBase64),c=>c.charCodeAt(0)),l=levels[i];
    if(occ.length<Math.ceil(l.cols*l.rows/8)||uni.length!==l.cols*l.rows*3)throw Error('Season '+name+' tables truncated');return {occ,uni};});}
  return {raw:m,levels,seasons,width:m.width,height:m.height,pageW:Math.max(...levels.map(l=>l.cols)),pageH:y};
 }
 const isFile=(t,l,x,y)=>{const i=y*l.cols+x;return !!(t.occ[i>>>3]&(1<<(i&7)));};
 const normalize=v=>{const n=Math.hypot(...v);return n>0?v.map(x=>x/n):null;};
 // Same view sampling contract as viirs-night.js (copied, not imported, so either module can fail alone).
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
 // Native pixel of the equirect grid: x from the 180W edge, y from the north edge.
 const pointPixel=(lon,lat,m)=>[Math.min(m.width-1e-9,((((lon+180)%360)+360)%360)/360*m.width),clamp((90-lat)/180*m.height,0,m.height-1e-9)];
 function selectTiles(m,season,input,maxSlots){
  const table=m.seasons[season];if(!table)return {level:null,tiles:[],reason:'unknown-season'};
  const points=sampleView(input.camera,input.worldToEarth,input.viewportWidth,input.viewportHeight).map(p=>({...p,pixel:pointPixel(p.lon,p.lat,m)}));
  if(!points.length)return {level:null,tiles:[],reason:'no-visible-surface'};
  const pixelAngle=2*Math.PI/m.width;
  const ratios=points.map(p=>p.footprint/(pixelAngle*Math.max(.03,Math.cos(p.lat*Math.PI/180)))).sort((a,b)=>a-b);
  const wantedF=Math.log2(Math.max(1e-6,ratios[Math.floor(ratios.length*.35)]));
  if(wantedF>=m.levels.length)return {level:null,tiles:[],reason:'global-base-sufficient'};
  const wanted=clamp(Math.floor(wantedF),0,m.levels.length-1);
  const anchor=points.reduce((a,b)=>a.priority<b.priority?a:b).pixel[0];let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(const p of points){let x=p.pixel[0];while(x-anchor>m.width/2)x-=m.width;while(x-anchor< -m.width/2)x+=m.width;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,p.pixel[1]);maxY=Math.max(maxY,p.pixel[1]);}
  const rect=level=>{const l=m.levels[level],t=table[level],span=INTERIOR*l.factor,loX=Math.floor(minX/span)-1,hiX=Math.floor(maxX/span)+1,loY=Math.max(0,Math.floor(minY/span)-1),hiY=Math.min(l.rows-1,Math.floor(maxY/span)+1),tiles=[],seen=new Set();
   if(hiX-loX+1>l.cols||(hiX-loX+1)*(hiY-loY+1)>4096)return null;
   for(let y=loY;y<=hiY;y++)for(let ux=loX;ux<=hiX;ux++){const x=((ux%l.cols)+l.cols)%l.cols,key=season+'/L'+level+'/'+x+'/'+y;if(seen.has(key))continue;seen.add(key);if(!isFile(t,l,x,y))continue;const cx=(ux+.5)*span,cy=(y+.5)*span;tiles.push({key,season,level,x,y,priority:level*1e6+((cx-anchor)/span)**2+((cy-(minY+maxY)/2)/span)**2});}
   return tiles;};
  for(let level=wanted;level<m.levels.length;level++){
   const tiles=rect(level);if(!tiles||tiles.length>maxSlots)continue;
   // Spend leftover slots on the next coarser level so the continuous LOD blend has its partner.
   let extra=[];if(level+1<m.levels.length){const c=rect(level+1);if(c&&tiles.length+c.length<=maxSlots)extra=c;}
   return {level,tiles:[...tiles,...extra].sort((a,b)=>a.priority-b.priority),reason:level===wanted?'native-footprint':'bounded-coarser-level',visibleSamples:points.length};
  }
  return {level:null,tiles:[],reason:'view-exceeds-detail-budget'};
 }
 const deliveries=new Map();let loaderSequence=0;
 const receiver=root.EarthSurfaceData||{};receiver.receive=function(key,payload){const d=deliveries.get(key);if(d)d(payload);};root.EarthSurfaceData=receiver;
 function localPayload(key,url,signal,timeoutMs=20000){
  return new Promise((resolve,reject)=>{if(signal?.aborted){reject(Error('Surface load cancelled'));return;}let value,done=false;const script=document.createElement('script'),token=++loaderSequence;
   const finish=error=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);if(deliveries.get(key)===receive)deliveries.delete(key);script.onload=script.onerror=null;script.remove();if(error)reject(error);else resolve(value);};
   const receive=p=>{value=p;};deliveries.set(key,receive);const abort=()=>finish(Error('Surface load cancelled'));
   const timer=setTimeout(()=>finish(Error('Surface local payload timeout: '+key)),timeoutMs);signal?.addEventListener('abort',abort,{once:true});script.async=true;script.src=url;
   script.onload=()=>value?finish():finish(Error('Surface script did not deliver expected key '+key));script.onerror=()=>finish(Error('Surface local payload unavailable: '+key));script.dataset.surfaceLoad=String(token);(document.head||document.documentElement).appendChild(script);
  });
 }
 async function decodePayload(payload,key){
  if(!payload||payload.format!=='webp'||payload.width!==OUTER||payload.height!==OUTER||typeof payload.base64!=='string')throw Error('Invalid surface payload '+key);
  const binary=atob(payload.base64),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  if(/^[a-f0-9]{64}$/i.test(payload.sha256||'')&&root.crypto?.subtle){const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(h!==payload.sha256.toLowerCase())throw Error('Surface payload SHA-256 mismatch '+key);}
  const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/webp'}),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
  if(bitmap.width!==OUTER||bitmap.height!==OUTER){bitmap.close?.();throw Error('Surface tile decoded to wrong size '+key);}
  return bitmap;
 }
 function create(gl,options={}){
  let m=null,disposed=false,atlas=null,dummy=null,pageData=null,pageDirty=false,paused=false,interacting=false,enabled=options.enabled!==false,season=null,tick=0,lastWantedAt=-Infinity,epoch=0;
  const maxSlots=clamp(Math.floor(finite(options.maxSlots,32)),4,96),concurrent=clamp(Math.floor(finite(options.concurrent,2)),1,4),uploadsPerFrame=clamp(Math.floor(finite(options.uploadsPerFrame,2)),1,4),idleTrimMs=Math.max(200,finite(options.idleTrimMs,15000)),rootPath=options.assetRoot||'assets/surface-tiles/';
  const clock=options.now||(()=>performance.now()),requestDraw=()=>{if(!disposed&&!paused&&!interacting)options.requestDraw?.();};
  const entries=new Map(),requests=new Map(),activeJobs=new Set(),failures=new Map(),completed=[],slots=Array.from({length:maxSlots},(_,i)=>({layer:i+1,key:null,lastUsed:0}));
  let wanted=new Map(),selection={level:null,reason:'not-updated'},queue=[];
  const stats={version:VERSION,supported:true,source:'NASA Blue Marble NG 2004 native 86400x43200',format:'SRGB8_ALPHA8 array, layer 0 page table',maxSlots,concurrent,uploadsPerFrame,idleTrimMs,loads:0,decoded:0,uploads:0,evictions:0,cancelled:0,errors:0,staleDiscarded:0,trims:0,maxResident:0,uploadMsTotal:0,uploadMsMax:0,atlasBytes:0,lastError:null};
  function error(e){stats.lastError=String(e?.message||e);stats.errors++;options.onError?.(stats.lastError);}
  function check(label){if(gl.isContextLost())throw Error('Surface GPU context lost');const e=gl.getError();if(e!==gl.NO_ERROR)throw Error('Surface GPU error '+e+' in '+label);}
  function saveState(){const a=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE0);return {active:a,texA:gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY),pbo:gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING),unpack:[gl.UNPACK_ALIGNMENT,gl.UNPACK_ROW_LENGTH,gl.UNPACK_IMAGE_HEIGHT,gl.UNPACK_SKIP_PIXELS,gl.UNPACK_SKIP_ROWS,gl.UNPACK_SKIP_IMAGES,gl.UNPACK_FLIP_Y_WEBGL,gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,gl.UNPACK_COLORSPACE_CONVERSION_WEBGL].map(k=>[k,gl.getParameter(k)])};}
  function restoreState(s){gl.bindTexture(gl.TEXTURE_2D_ARRAY,s.texA);gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,s.pbo);for(const[k,v]of s.unpack)gl.pixelStorei(k,v);gl.activeTexture(s.active);}
  function unpack(){gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,null);for(const k of [gl.UNPACK_ROW_LENGTH,gl.UNPACK_IMAGE_HEIGHT,gl.UNPACK_SKIP_PIXELS,gl.UNPACK_SKIP_ROWS,gl.UNPACK_SKIP_IMAGES])gl.pixelStorei(k,0);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);}
  function params(){for(const[k,v]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D_ARRAY,k,v);}
  try{
   if(!gl||typeof gl.texStorage3D!=='function')throw Error('Surface detail requires WebGL2');
   m=normalizeManifest(options.manifest||root.EARTH_SURFACE_TILES_MANIFEST);
   if(m.pageW>OUTER||m.pageH>OUTER)throw Error('Surface page table exceeds one layer');
   const s=saveState();try{unpack();dummy=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,dummy);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,gl.SRGB8_ALPHA8,1,1,1);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,0,1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));params();check('dummy');}finally{restoreState(s);}
  }catch(e){stats.supported=false;error(e);}
  function resetPage(){
   pageData=new Uint8Array(m.pageW*m.pageH*4);const table=m.seasons[season];
   if(table)m.levels.forEach((l,i)=>{const t=table[i];for(let y=0;y<l.rows;y++)for(let x=0;x<l.cols;x++){if(isFile(t,l,x,y))continue;const idx=y*l.cols+x,o=((l.pageY+y)*m.pageW+x)*4;pageData[o]=t.uni[idx*3];pageData[o+1]=t.uni[idx*3+1];pageData[o+2]=t.uni[idx*3+2];pageData[o+3]=255;}});
   pageDirty=true;
  }
  function setPage(entry,code){const l=m.levels[entry.level],o=((l.pageY+entry.y)*m.pageW+entry.x)*4;pageData[o]=pageData[o+1]=pageData[o+2]=0;pageData[o+3]=code;pageDirty=true;}
  function allocate(){
   if(atlas)return true;const s=saveState();
   try{unpack();atlas=gl.createTexture();if(!atlas)throw Error('Surface atlas allocation failed');gl.bindTexture(gl.TEXTURE_2D_ARRAY,atlas);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,gl.SRGB8_ALPHA8,OUTER,OUTER,maxSlots+1);params();check('atlas');stats.atlasBytes=OUTER*OUTER*4*(maxSlots+1);resetPage();return true;}
   catch(e){if(atlas)gl.deleteTexture(atlas);atlas=null;stats.atlasBytes=0;error(e);return false;}finally{restoreState(s);}
  }
  function cancelAll(){
   // Abort cannot interrupt createImageBitmap. Invalidate its result and retain its
   // job reservation until finally runs, so resume never exceeds the decode budget.
   epoch++;for(const r of requests.values())r.controller.abort();stats.cancelled+=requests.size;requests.clear();
   for(const c of completed)c.bitmap?.close?.();completed.length=0;queue=[];
  }
  function trim(reason){
   cancelAll();
   if(atlas){gl.deleteTexture(atlas);atlas=null;stats.trims++;}
   for(const s of slots){s.key=null;s.lastUsed=0;}entries.clear();pageData=null;pageDirty=false;stats.atlasBytes=0;selection={level:null,reason};
  }
  function evictFor(){let best=null;for(const s of slots){if(!s.key)return s;if(wanted.has(s.key))continue;if(!best||s.lastUsed<best.lastUsed)best=s;}if(best){entries.delete(best.key);const e=best.entry;if(e)setPage(e,0);best.key=null;stats.evictions++;}return best;}
  function pump(){
   if(disposed||paused||interacting||!enabled||!stats.supported)return;
   // Include uninterruptible cancelled jobs and decoded bitmaps. A decoded tile
   // awaiting upload is not a new request candidate.
   while(activeJobs.size<concurrent&&activeJobs.size+completed.length<concurrent+uploadsPerFrame&&queue.length){
    const tile=queue.shift();
    if(entries.has(tile.key)||requests.has(tile.key)||completed.some(c=>c.tile.key===tile.key)||!wanted.has(tile.key))continue;
    const fail=failures.get(tile.key);if(fail!==undefined&&clock()-fail<30000)continue;
    const controller=new AbortController(),version=epoch,url=rootPath+tile.season+'/'+tile.level+'/'+tile.x+'-'+tile.y+'.js';
    const job={controller,tile,version};requests.set(tile.key,job);activeJobs.add(job);stats.loads++;
    const current=()=>!disposed&&!controller.signal.aborted&&version===epoch&&requests.get(tile.key)===job&&wanted.has(tile.key);
    Promise.resolve().then(()=>{
     if(!current())return null;
     return (options.loadPayload||localPayload)(tile.key,url,controller.signal);
    }).then(payload=>{
     if(!payload||!current())return null;
     return decodePayload(payload,tile.key);
    }).then(bitmap=>{
     if(!bitmap)return;
     if(!current()){bitmap.close?.();stats.staleDiscarded++;return;}
     stats.decoded++;completed.push({tile,bitmap});requestDraw();
    }).catch(e=>{
     if(!current())return;
     failures.set(tile.key,clock());error(e);
    }).finally(()=>{
     // A late old job must never delete the new request with the same key.
     if(requests.get(tile.key)===job)requests.delete(tile.key);
     activeJobs.delete(job);pump();requestDraw();
    });
   }
  }
  function upload(){
   let n=0;if(!completed.length||!allocate())return 0;const s=saveState();
   try{unpack();gl.bindTexture(gl.TEXTURE_2D_ARRAY,atlas);
    while(n<uploadsPerFrame&&completed.length){const {tile,bitmap}=completed.shift();if(!wanted.has(tile.key)||entries.has(tile.key)){bitmap.close?.();continue;}const slot=evictFor();if(!slot){bitmap.close?.();continue;}
     const t0=clock();gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,slot.layer,OUTER,OUTER,1,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);bitmap.close?.();check('tile');const ms=clock()-t0;stats.uploadMsTotal+=ms;stats.uploadMsMax=Math.max(stats.uploadMsMax,ms);
     slot.key=tile.key;slot.entry=tile;slot.lastUsed=tick;entries.set(tile.key,slot);setPage(tile,slot.layer);stats.uploads++;n++;}
    if(pageDirty&&pageData){gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,0,m.pageW,m.pageH,1,gl.RGBA,gl.UNSIGNED_BYTE,pageData);check('page');pageDirty=false;}
   }catch(e){error(e);}finally{restoreState(s);}
   stats.maxResident=Math.max(stats.maxResident,entries.size);return n;
  }
  function setSeason(next){if(!m||!m.seasons[next]||next===season)return;season=next;trim('season-changed');}
  function update(input={}){
   if(disposed||!stats.supported)return;tick++;const now=clock();
   paused=!!input.paused;interacting=!!input.interacting;enabled=input.enabled!==false;
   if(input.season)setSeason(input.season);
   if(!enabled||!season){if(atlas||entries.size||requests.size)trim(enabled?'no-season':'disabled');return;}
   if(paused){cancelAll();if(atlas&&now-lastWantedAt>idleTrimMs)trim('paused-idle');return;}
   if(interacting){for(const s of slots)if(s.key&&wanted.has(s.key))s.lastUsed=tick;return;}
   selection=selectTiles(m,season,input,maxSlots);wanted=new Map(selection.tiles.map(t=>[t.key,t]));
   if(wanted.size)lastWantedAt=now;else if((atlas||entries.size)&&now-lastWantedAt>idleTrimMs){trim('far-view-idle');return;}
   for(const s of slots)if(s.key&&wanted.has(s.key))s.lastUsed=tick;
   for(const [key,r] of requests)if(!wanted.has(key)){r.controller.abort();requests.delete(key);stats.cancelled++;}
   queue=selection.tiles.filter(t=>!entries.has(t.key)&&!requests.has(t.key)&&!completed.some(c=>c.tile.key===t.key));pump();
   if(upload())requestDraw();
   if(atlas&&pageDirty&&pageData){const s=saveState();try{unpack();gl.bindTexture(gl.TEXTURE_2D_ARRAY,atlas);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,0,m.pageW,m.pageH,1,gl.RGBA,gl.UNSIGNED_BYTE,pageData);check('page');pageDirty=false;}catch(e){error(e);}finally{restoreState(s);}}
   if(queue.length||requests.size||completed.length)requestDraw();
  }
  function bind(u,unit=10){
   if(!u||u.uSurfaceAtlas==null)return;const ready=!!atlas&&!pageDirty&&stats.supported&&enabled;
   const a=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D_ARRAY,ready?atlas:dummy);gl.activeTexture(a);
   gl.uniform1i(u.uSurfaceAtlas,unit);gl.uniform1i(u.uSurfaceDetailReady,ready?1:0);
   if(m){const info=new Float32Array(12);m.levels.forEach((l,i)=>info.set([l.width,l.height,l.pageY,l.factor],i*4));gl.uniform4fv(u['uSurfaceLevelInfo[0]'],info);gl.uniform1i(u.uSurfaceLevelCount,m.levels.length);gl.uniform2f(u.uSurfaceSize,m.width,m.height);}
  }
  function dispose(){if(disposed)return;trim('disposed');disposed=true;if(dummy)gl.deleteTexture(dummy);dummy=null;}
  function diagnostics(){return {...stats,enabled,season,paused,interacting,ready:!!atlas&&!pageDirty,resident:entries.size,pending:requests.size,activeJobs:activeJobs.size,trackedTileBuffers:activeJobs.size+completed.length,maxTileBuffers:concurrent+uploadsPerFrame,completed:completed.length,queued:queue.length,wanted:wanted.size,selectionLevel:selection.level,selectionReason:selection.reason,uploadMsMean:stats.uploads?stats.uploadMsTotal/stats.uploads:0,estimatedGpuBytes:stats.atlasBytes,residentKeys:Array.from(entries.keys())};}
  return Object.freeze({update,bind,setSeason,trim:()=>trim('manual'),dispose,diagnostics});
 }
 const api=Object.freeze({version:VERSION,uniformNames:UNIFORMS,glsl:GLSL,create,normalizeManifest,selectTiles,sampleView,pointPixel,decodePayload,localPayload});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.EarthSurfaceStream=api;
})(typeof window==='object'?window:globalThis);
