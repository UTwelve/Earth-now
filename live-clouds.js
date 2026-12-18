'use strict';
// Same-frame raw products and visual extraction inspection; never refetch on inspection.
(()=>{
const WMS='https://view.eumetsat.int/geoserver/wms',LAYERS=['mumi:worldcloudmap_ir108','mumi:wideareacoverage_rgb_dust'],ONLINE='https://clouds.matteason.co.uk/images/4096x2048/clouds-alpha.png';
const HOUR=3600000,MAX_AGE=24*HOUR,CHECK=300000;
let meta=null,busy=false,paused=false,started=false,timer,dbPromise,frame=null,sequence=0,epoch=0,effectiveKey='',effectiveTask=Promise.resolve(),threshold=.18,processing=Promise.resolve(),refreshTask=null,refreshEpoch=0,inspectionOpen=false,inspectionEpoch=0,inspectionTask=null;
const controllers=new Set();
try{const v=window.earthPreferenceStorage()?.getItem('earth-cloud-v038-base-threshold');if(v!==null&&Number.isFinite(Number(v)))threshold=Math.max(0,Math.min(1,Number(v)));}catch{}
// Retain the established visual extraction. Uncalibrated Dust RGB colors do not
// establish cloud-top temperature, height, or a validated green-channel cloud mask.
const diag={attempts:[],mode:'loading',busy:false,lastError:null,cacheAvailable:false,extraction:'v008-visual-baseline',heightSource:'artistic-profile-not-retrieved'};
const earthI18n=window.earthI18n||{t:zh=>zh,localError:(Type,zh)=>new Type(zh)};
const $=id=>document.getElementById(id),state=()=>window.earthLab.state,utc=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC',emit=()=>dispatchEvent(new Event('earth-cloud-frame'));
function valid(m,now=Date.now()){if(!m)return false;const age=now-Date.parse(m.observedAt||m.retrievedAt);return Number.isFinite(age)&&age>=-300000&&age<(m.observedAt?MAX_AGE:6*HOUR);}
function updateDisplay(){
 if(!window.earthLab)return;
 if(state().cloudMode==='ifs'){window.earthForecast?.updateDisplay();return;}
 if(meta&&!valid(meta)&&!frame?.expired){earthLab.deactivateObservedCloud();if(frame)frame.expired=true;}
 const available=!!frame&&!frame.expired&&valid(meta),active=state().liveCloud&&available;
 diag.mode=active?(meta.observedAt?'observed':'unknown-time'):'fallback';
 const baseState=$('cloudBaseState');if(baseState){baseState.textContent=busy?earthI18n.t('MUMI基础 · 正在检查卫星数据…','MUMI base · Checking satellite data…'):available?earthI18n.t('MUMI基础 · ','MUMI base · ')+meta.source+' · '+(meta.observedAt?earthI18n.t('官方名义时次 ','Official nominal time ')+utc(meta.observedAt):earthI18n.t('时次未知（获取 ','Time unknown (retrieved ')+utc(meta.retrievedAt)+earthI18n.t('）',')')):earthI18n.t('MUMI基础 · 无有效云帧','MUMI base · No valid cloud frame');baseState.dataset.mode=available?(meta.observedAt?'live':'unknown'):'error';}
 if(inspectionOpen&&frame?.inspectionThreshold===threshold)refreshEffective();
 if(window.earthStream&&window.earthStream.source!=='legacy')return;
 const card=document.querySelector('.cloud-card');if(card)card.dataset.mode=active?(meta.observedAt?'live':'unknown'):'error';
 let label=active?(meta.observedAt?earthI18n.t('卫星合成云形 · 官方名义时次','Satellite composite cloud shape · Official nominal time'):earthI18n.t('在线卫星合成 · 时次未知','Online satellite composite · Time unknown')):(state().historicalFill?earthI18n.t('历史云底图 · 非当前天气','Historical cloud base map · Not current weather'):earthI18n.t('无有效云输入 · 缺测不当晴空','No valid cloud input · Missing data is not clear sky'));
 if(!state().liveCloud)label=state().historicalFill?earthI18n.t('在线云已关闭 · 历史底图','Online clouds off · Historical base map'):earthI18n.t('在线云已关闭 · 不补历史云','Online clouds off · No historical fill');
 $('status').textContent=label;$('cloudState').textContent=busy?earthI18n.t('正在检查卫星数据…','Checking satellite data…'):label;
 $('cloudObserved').textContent=earthI18n.t('产品名义时次：','Nominal product time: ')+(active&&meta.observedAt?utc(meta.observedAt):active?earthI18n.t('供应方未提供，天气年龄未知','Not provided by the supplier; weather age unknown'):'—');
 $('cloudFetched').textContent=earthI18n.t('获取时间：','Retrieved: ')+(meta?utc(meta.retrievedAt):'—');
 let note=active?(meta.observedAt?earthI18n.t('EUMETSAT RGB/红外保守视觉提取；不是科学云分类，名义时次不保证像素同步。','Conservative visual extraction from EUMETSAT RGB/infrared; not a scientific cloud classification. Nominal time does not guarantee synchronous pixels.'):earthI18n.t('Mat Eason 合成图 alpha 为云形代理，时次与内部有效覆盖未知，冷地表/雪仍可能误判。','Mat Eason composite alpha is a cloud-shape proxy; time and internal valid coverage are unknown, and cold ground or snow may still be misread.')):earthI18n.t('没有有效在线云帧。','No valid online cloud frame.');
 if(active&&meta.observedAt&&Date.now()-Date.parse(meta.observedAt)>6*HOUR)note+=earthI18n.t(' 名义时次超过6小时。',' Nominal time is more than 6 hours old.');
 note+=earthI18n.t(' 云高仍为艺术剖面，未接入实测分层。',' Cloud height is still an artistic profile; no measured layering is used.');note+=earthI18n.t(' 云信号起点 ',' Cloud signal threshold ')+threshold.toFixed(2)+earthI18n.t('（可能漏薄云）。',' (thin clouds may be missed).');note+=state().historicalFill?earthI18n.t(' 历史补全已开启，非当前天气。',' Historical fill is on; it is not current weather.'):earthI18n.t(' 历史补全关闭，不添加旧云。',' Historical fill is off; no old clouds are added.');
 if(diag.lastError)note+=earthI18n.t(' 更新失败，保留仍有效同帧。',' Update failed; the still-valid frame is kept.');
 $('cloudNotice').textContent=note;$('refreshClouds').disabled=busy;
 window.earthDiagnostics.weather=active?(meta.observedAt?'satellite-observation':'online-composite-time-unknown'):state().historicalFill?'historical-fallback':'no-valid-observation';
 diag.mode=active?(meta.observedAt?'observed':'unknown-time'):'fallback';
}
async function fetchTimed(url,type,timeout=18000,token=epoch){
 if(token!==epoch||paused)throw new DOMException('请求已取消','AbortError');
 const controller=new AbortController();let timedOut=false;const handle=setTimeout(()=>{timedOut=true;controller.abort();},timeout);controllers.add(controller);
 try{const r=await fetch(url,{mode:'cors',credentials:'omit',cache:'no-cache',signal:controller.signal});if(!r.ok)throw Error('HTTP '+r.status);if(type==='image'&&!(r.headers.get('content-type')||'').startsWith('image/'))throw Error('Non-image response');const result=type==='image'?await r.blob():await r.text();if(token!==epoch||paused||controller.signal.aborted)throw new DOMException('请求已取消','AbortError');return result;}
 catch(error){if(token!==epoch||paused)throw error;if(timedOut){const failure=earthI18n.localError(Error,'请求超时（'+timeout+'ms）：'+url,'Request timed out ('+timeout+' ms): '+url);failure.name='TimeoutError';throw failure;}throw error;}
 finally{clearTimeout(handle);controllers.delete(controller);}
}
function cancelRequests(){epoch++;sequence++;for(const controller of controllers)controller.abort();}
function times(xml){
 const doc=new DOMParser().parseFromString(xml,'text/xml');if(doc.querySelector('parsererror'))throw Error('Invalid capabilities XML');const all=[...doc.getElementsByTagNameNS('*','Layer')];
 const result=LAYERS.slice(0,2).map(name=>{const layer=all.find(l=>[...l.children].find(x=>x.localName==='Name')?.textContent===name),dim=[...(layer?.children||[])].find(x=>x.localName==='Dimension'&&x.getAttribute('name')==='time');if(!dim)throw Error('Missing time dimension '+name);return dim.textContent.trim().split(',').flatMap(s=>{if(!s.includes('/'))return [Date.parse(s.trim())];const [a,b,step]=s.trim().split('/');if(step!=='PT3H')throw Error('Unsupported time grid');return Array.from({length:10},(_,i)=>Date.parse(b)-i*3*HOUR).filter(t=>t>=Date.parse(a));}).filter(Number.isFinite);});
 return result[0].filter(t=>result.every(a=>a.includes(t))&&Date.now()-t<MAX_AGE&&t<=Date.now()+300000).sort((a,b)=>b-a).slice(0,2);
}
function wmsURL(layer,time){return WMS+'?'+new URLSearchParams({service:'WMS',request:'GetMap',version:'1.3.0',layers:layer,styles:'',format:'image/png',transparent:'true',crs:'CRS:84',bbox:'-180,-90,180,90',width:'2048',height:'1024',time:new Date(time).toISOString()});}
async function pixels(blob,w,h){const url=URL.createObjectURL(blob);try{const image=new Image();image.src=url;await image.decode();if(image.width!==w||image.height!==h)throw Error('Unexpected satellite raster size');const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);return ctx.getImageData(0,0,w,h);}finally{URL.revokeObjectURL(url);}}
function smooth(a,b,x){const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);}
function observationMask(latitude){return 1-smooth(65.5,67.5,Math.abs(latitude));}
function effectiveCoverage(coverage,latitude,active=true){return active?Math.min(Math.max(coverage,0),observationMask(latitude)):0;}
function effectiveSignal(candidate,coverage,history,t=threshold){return filtered(candidate,t)*coverage+history*(1-coverage);}
function analyze(input,online=false){
 const w=input[0].width,h=input[0].height,count=w*h,candidate=new Uint8Array(count),coverage=new Uint8Array(count),screen=(a,b)=>1-(1-a)*(1-b),[ir,dust]=input.map(a=>a.data);
 for(let y=0;y<h;y++){
  const polar=observationMask(90-(y+.5)/h*180);
  for(let x=0;x<w;x++){
   const p=y*w+x,i=p*4;let cov=polar,next=0;
   if(online)next=ir[i+3]/255;
   else{
    cov*=Math.min(ir[i+3],dust[i+3])/255;
    const dr=dust[i]/255,db=dust[i+2]/255,irSignal=Math.max(0,Math.min(1,(ir[i]-72)/106));
    // 保留当前保守视觉提取，不添加Dust底色或gamma拉亮；不是科学云分类。
    const dustEvidence=dr*(1-db)*smooth(.02,.18,dr-db);next=screen(dustEvidence*.65,irSignal*.80);
   }
   candidate[p]=Math.round(next*255);coverage[p]=Math.round(cov*255);
  }
 }
 return {width:w,height:h,candidate,coverage};
}
function validateCoverage(a,online=false){if(!online&&!a.coverage.some(v=>v>0))throw Error('No valid satellite coverage; retaining previous frame');return true;}
function filtered(value,t=threshold){if(t>=1)return 0;return Math.max(0,Math.min(1,(value-t)/(1-t)));}
function encoded(a,t=threshold){const c=document.createElement('canvas');c.width=a.width;c.height=a.height;const ctx=c.getContext('2d'),img=ctx.createImageData(c.width,c.height),out=img.data;for(let p=0;p<a.candidate.length;p++){const i=p*4;out[i]=Math.round(filtered(a.candidate[p]/255,t)*a.coverage[p]);out[i+1]=a.coverage[p];out[i+2]=0;out[i+3]=255;}ctx.putImageData(img,0,0);return c;}
function compose(input,online=false,t=threshold){return encoded(analyze(input,online),t);}
const blobOf=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG encoding failed')),'image/png'));
async function preview(a,key,[title,titleEn],[description,descriptionEn],values,missing=true){const c=document.createElement('canvas');c.width=a.width;c.height=a.height;const ctx=c.getContext('2d'),img=ctx.createImageData(c.width,c.height);for(let p=0;p<values.length;p++){const i=p*4,v=values[p];if(missing&&a.coverage[p]===0){img.data[i]=59;img.data[i+1]=28;img.data[i+2]=68;}else img.data[i]=img.data[i+1]=img.data[i+2]=v;img.data[i+3]=255;}ctx.putImageData(img,0,0);return {key,title,titleEn,description,descriptionEn,blob:await blobOf(c)};}
async function makeDerived(a,t,current=()=>true){
 if(!current())return [];const render=Uint8Array.from(a.candidate,v=>Math.round(filtered(v/255,t)*255)),items=[];
 items.push(await preview(a,'rendered',['当前在线云形（门限后）','Current online cloud shape (after threshold)'],['白=强信号，黑=弱/无信号，紫=已识别缺测；灰度是视觉强度，不是科学云量。','White = strong signal, black = weak/no signal, purple = identified missing data. Gray levels are visual intensity, not scientific cloud cover.'],render));
 if(!current())return [];items.push(await preview(a,'candidate',['候选信号（门限前）','Candidate signal (before threshold)'],['保守视觉信号；仍可能误判雪/地表，也可能漏低云。','Conservative visual signal; snow or ground may still be misread, and low clouds may be missed.'],a.candidate));
 if(!current())return [];items.push(await preview(a,'coverage',['输入有效覆盖（非云量）','Valid input coverage (not cloud cover)'],['白=输入有效，黑=已识别缺测/极区。备用源内部缺测未知，白不代表质量认证。','White = valid input, black = identified missing data/polar region. Internal gaps of the fallback source are unknown; white is not a quality certification.'],a.coverage,false));return current()?items:[];
}
function db(){if(!dbPromise)dbPromise=new Promise(resolve=>{try{const r=indexedDB.open('earth-cloud-v008',1);r.onupgradeneeded=()=>r.result.createObjectStore('frames');r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);}catch{resolve(null);}});return dbPromise;}
async function saveCache(f){try{const d=await db();if(!d)return;await new Promise((res,rej)=>{const t=d.transaction('frames','readwrite');t.objectStore('frames').put({meta:f.metadata,raw:f.raw,online:f.online,extraction:'v008'},'latest');t.oncomplete=res;t.onerror=rej;});diag.cacheAvailable=true;}catch(e){diag.cacheError=String(e);}}
function install(raw,m,online=false,save=true){const token=epoch;processing=processing.catch(()=>{}).then(()=>token===epoch&&!paused?installFrame(raw,m,online,save):null);return processing;}
async function installFrame(raw,m,online=false,save=true){
 const id=++sequence,pp=await Promise.all(raw.map(item=>pixels(item.blob,m.width,m.height))),a=analyze(pp,online);
 validateCoverage(a,online);
 m.coverageMeaning=online?'unknown-internal-coverage-visual-composite':'IR-and-Dust-valid-alpha';
 const rawItems=raw.map((r,i)=>({key:'raw-'+i,title:r.title,titleEn:r.titleEn,description:'本次已获取原始产品，未调整颜色/门限；透明区显示棋盘。'+(online?'这是上游处理后合成图，不是原始辐射数据。':'这是供应方展示产品，不是原始辐射数据。'),descriptionEn:'Original product retrieved this time; colours and threshold unchanged. Transparent areas show a checkerboard. '+(online?'This is an upstream processed composite, not raw radiance data.':'This is a provider display product, not raw radiance data.'),blob:r.blob}));
 if(id!==sequence||paused)return null;
 const uploaded=await earthLab.uploadObservedCloud(encoded(a,0),m);if(uploaded===false)throw earthI18n.localError(Error,'基础云帧GPU安装失败','Base cloud frame GPU install failed');
 if(id!==sequence||paused)return null;
 meta=m;const installed=frame={id,metadata:m,raw,online,analysis:a,items:rawItems,threshold};inspectionEpoch++;effectiveKey='';diag.lastError=null;diag.lastSuccess=m.retrievedAt;
 if(save)await saveCache(installed);updateDisplay();emit();if(inspectionOpen)prepareInspection();return m;
}
async function restoreCache(){try{const d=await db();if(!d)return;const entry=await new Promise(r=>{const q=d.transaction('frames').objectStore('frames').get('latest');q.onsuccess=()=>r(q.result);q.onerror=()=>r(null);});if(!entry||!valid(entry.meta)||entry.extraction!=='v008')return;const restored=await install(entry.raw,entry.meta,entry.online,false);if(restored){diag.cacheAvailable=true;diag.restored=true;}}catch(e){diag.cacheError=String(e);}}
let historyPromise;
async function historyPixels(w,h){if(!historyPromise)historyPromise=(async()=>{const img=new Image();img.src=window.EARTH_TEXTURES.clouds;await img.decode();return img;})();const img=await historyPromise,c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,w,h);return ctx.getImageData(0,0,w,h).data;}
async function refreshEffective(){
 if(!inspectionOpen||!frame||!window.earthLab)return;const f=frame,token=inspectionEpoch,t=f.threshold,active=state().liveCloud&&!f.expired&&valid(meta),fill=state().historicalFill,key=[f.id,t,active,fill,token].join(':');if(key===effectiveKey)return effectiveTask;effectiveKey=key;
 const current=()=>inspectionOpen&&inspectionEpoch===token&&frame===f&&effectiveKey===key;
 effectiveTask=(async()=>{try{const a=f.analysis,hist=fill?await historyPixels(a.width,a.height):null;if(!current())return;const values=new Uint8Array(a.candidate.length);for(let p=0;p<values.length;p++){const latitude=90-(Math.floor(p/a.width)+.5)/a.height*180,g=effectiveCoverage(a.coverage[p]/255,latitude,active);values[p]=Math.round(Math.min(1,effectiveSignal(a.candidate[p]/255,g,hist?hist[p*4]/255:0,t))*255);}if(!current())return;const item=await preview(a,'effective',['MUMI基础云形合成（CPU预览）','MUMI base cloud-shape composite (CPU preview)'],['仅预览MUMI基础层，不包含HD叠加；静态历史补全'+(fill?'已开启（非当前天气）':'关闭')+'。不模拟GPU屏幕足迹和mipmap；后续仍有艺术厚度挤出。','Previews the MUMI base layer only, without the HD overlay; static historical fill is '+(fill?'on (not current weather)':'off')+'. GPU screen footprint and mipmaps are not simulated; artistic thickness extrusion still follows.'],values,false);if(current()){f.items=f.items.filter(x=>x.key!=='effective').concat(item);f.effective={active,historicalFill:fill};emit();}}catch(e){if(current()){diag.inspectionError=String(e);effectiveKey='';f.items=f.items.filter(x=>x.key!=='effective');f.effective={active,historicalFill:fill,error:String(e)};historyPromise=null;emit();}}})();return effectiveTask;
}
function setInspectionOpen(value){const next=!!value;if(next!==inspectionOpen){inspectionOpen=next;inspectionEpoch++;effectiveKey='';inspectionTask=null;}return inspection();}
function prepareInspection(){
 setInspectionOpen(true);const f=frame;if(!f)return Promise.resolve(inspection());const t=threshold,token=inspectionEpoch;
 if(inspectionTask?.frame===f&&inspectionTask.threshold===t&&inspectionTask.token===token)return inspectionTask.promise;
 const current=()=>inspectionOpen&&inspectionEpoch===token&&frame===f&&threshold===t;
 const task={frame:f,threshold:t,token,promise:null};
 task.promise=(async()=>{try{if(f.inspectionThreshold!==t){const derived=await makeDerived(f.analysis,t,current);if(!current())return inspection();f.items=f.items.filter(x=>!['candidate','rendered','coverage','effective'].includes(x.key)).concat(derived);f.inspectionThreshold=t;effectiveKey='';}if(current())await refreshEffective();if(current())diag.inspectionError=null;}catch(e){if(current())diag.inspectionError=String(e);}return inspection();})().finally(()=>{if(inspectionTask===task)inspectionTask=null;});inspectionTask=task;return task.promise;
}
function setThreshold(value,{previewOnly=false}={}){
 const requested=Number(value);if(!Number.isFinite(requested))return Promise.reject(Error('Invalid threshold'));const t=Math.max(0,Math.min(1,requested));
 if(t!==threshold){threshold=t;inspectionEpoch++;effectiveKey='';inspectionTask=null;if(frame){frame.threshold=t;frame.inspectionThreshold=null;frame.items=frame.items.filter(x=>x.key.startsWith('raw-'));delete frame.effective;}}
 try{window.earthPreferenceStorage()?.setItem('earth-cloud-v038-base-threshold',String(t));}catch{}window.earthLab?.draw();
 if(previewOnly)return Promise.resolve(inspection());if(inspectionOpen)return prepareInspection();updateDisplay();emit();return Promise.resolve(inspection());
}
function inspection(){return {available:!!frame,reason:frame?'':'尚未获取可用云图；打开查看器不会下载另一帧冒充当前帧。',reasonEn:frame?'':'No usable cloud map yet; opening the viewer will not download another frame as a substitute.',metadata:meta,threshold,open:inspectionOpen,items:frame?.items||[],effective:frame?.effective};}
function refresh(){
 if(paused||!window.earthDiagnostics?.ready||!state().liveCloud)return;
 if(refreshTask)return refreshEpoch===epoch?refreshTask:refreshTask.then(()=>refresh());
 refreshEpoch=epoch;const task=refreshFrame().finally(()=>{if(refreshTask===task)refreshTask=null;});refreshTask=task;return task;
}
async function refreshFrame(){
 busy=true;diag.busy=true;updateDisplay();const errors=[],token=epoch;
 try{
  try{const candidates=times(await fetchTimed(WMS+'?service=WMS&request=GetCapabilities&version=1.3.0','text',18000,token));if(token!==epoch||paused)return;
   for(const time of candidates){if(token!==epoch||paused)return;if(meta?.source==='EUMETSAT WMS'&&Date.parse(meta.observedAt)===time&&valid(meta)){diag.lastError=null;return meta;}
    try{const urls=LAYERS.slice(0,2).map(layer=>wmsURL(layer,time)),settled=await Promise.allSettled(urls.map(url=>fetchTimed(url,'image',18000,token))),bad=settled.find(r=>r.status==='rejected');if(bad)throw bad.reason;
     const raw=settled.map((r,i)=>({blob:r.value,title:['原图 · IR10.8 红外展示','原图 · Dust RGB 展示'][i],titleEn:['Original · IR10.8 infrared display','Original · Dust RGB display'][i],url:urls[i]})),m={source:'EUMETSAT WMS',observedAt:new Date(time).toISOString(),retrievedAt:new Date().toISOString(),width:2048,height:1024,products:LAYERS,intervalHours:3,nominalTimeVerified:true,ageVerified:false,timeMeaning:'common product nominal time, not synchronous pixels',notice:'Conservative visual proxy, not scientific cloud classification',attribution:'Contains modified EUMETSAT data'};
     if(token!==epoch||paused)return;const installed=await install(raw,m);if(!installed){if(token!==epoch||paused)return;throw earthI18n.localError(Error,'基础云帧未安装','Base cloud frame not installed');}diag.attempts.push({source:installed.source,observedAt:installed.observedAt,ok:true});return installed;
    }catch(e){if(token!==epoch||paused||e.name==='AbortError')return;errors.push(String(e));diag.attempts.push({source:'EUMETSAT WMS',time:new Date(time).toISOString(),error:String(e)});}
   }
  }catch(e){if(token!==epoch||paused||e.name==='AbortError')return;errors.push(String(e));}
  if(token!==epoch||paused)return;
  if(meta?.observedAt&&valid(meta)){diag.lastError=errors.join('; ');return meta;}
  const blob=await fetchTimed(ONLINE,'image',25000,token),m={source:'Mat Eason / EUMETSAT',observedAt:null,retrievedAt:new Date().toISOString(),width:4096,height:2048,intervalHours:3,ageVerified:false,url:ONLINE,notice:'Observation age and internal valid coverage unknown; alpha is visual cloud proxy, not coverage',attribution:'Contains modified EUMETSAT data'};
  if(token!==epoch||paused)return;
  const installed=await install([{blob,title:'原图 · 供应方透明合成PNG',titleEn:'Original · Provider transparent composite PNG',url:ONLINE}],m,true);if(!installed){if(token!==epoch||paused)return;throw earthI18n.localError(Error,'备用基础云帧未安装','Fallback base cloud frame not installed');}diag.attempts.push({source:installed.source,ok:true,observationTimeUnknown:true});return installed;
 }catch(e){if(token!==epoch||paused||e.name==='AbortError')return;errors.push(String(e));diag.lastError=errors.join('; ');}
 finally{busy=false;diag.busy=false;diag.attempts=diag.attempts.slice(-16);updateDisplay();}
}
function ensureTimer(){if(timer!=null)return;timer=setInterval(()=>{updateDisplay();if(!document.hidden&&!paused&&state().liveCloud)refresh();},CHECK);}
window.earthCloudBase=window.earthClouds={diagnostics:diag,get metadata(){return meta;},inspection,prepareInspection,setInspectionOpen,getThreshold:()=>threshold,setThreshold,refresh,updateDisplay,valid,parseTimes:times,compose,analyze,validateCoverage,filtered,observationMask,effectiveCoverage,effectiveSignal,refreshEffective,
 async start(){if(!paused)ensureTimer();if(started)return refresh();started=true;const token=epoch;await restoreCache();if(token!==epoch||paused)return;window.earthCloudReady=refresh();return window.earthCloudReady;},
 setPaused(v){paused=!!v;if(paused){clearInterval(timer);timer=null;cancelRequests();}else if(started){ensureTimer();updateDisplay();refresh();}},stop(){clearInterval(timer);timer=null;paused=true;cancelRequests();}
};
addEventListener('online',()=>refresh());addEventListener('earth-language-change',()=>updateDisplay());addEventListener('visibilitychange',()=>{if(!document.hidden){updateDisplay();refresh();}});
})();
