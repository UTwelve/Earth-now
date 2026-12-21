'use strict';
(()=>{
 const months={winter:1,spring:4,summer:7,autumn:10},labels={winter:['冬 · 1月','Winter · Jan'],spring:['春 · 4月','Spring · Apr'],summer:['夏 · 7月','Summer · Jul'],autumn:['秋 · 10月','Autumn · Oct']};
 const earthI18n=window.earthI18n||{t:zh=>zh},label=key=>earthI18n.t(labels[key][0],labels[key][1]);
 let mode=window.earthLab.hostSeason,current=null,loadedTier=null,sequence=0,ready=false,pending=null,staged=null,lastError=null;
 try{const s=window.earthPreferenceStorage()?.getItem('earth-season-v038');if(s==='auto'||Object.hasOwn(months,s))mode=s;}catch{}
 const row=document.createElement('div');row.className='quality';row.innerHTML='<label for="season"></label><select id="season"><option value="auto"></option><option value="spring"></option><option value="summer"></option><option value="autumn"></option><option value="winter"></option></select>';
 function renderLabels(){row.querySelector('label').textContent=earthI18n.t('地表季节','Surface season');for(const option of row.querySelectorAll('option'))option.textContent=option.value==='auto'?earthI18n.t('按日期自动 · UTC','Automatic by date · UTC'):label(option.value);}
 renderLabels();
 document.getElementById('presets').after(row);const note=document.createElement('p');note.id='seasonNotice';note.style.cssText='font-size:11px;color:#b8cad5;line-height:1.5;margin:8px 0';row.after(note);
 function simulationTime(){return window.earthAstronomy?.getTime()||new Date();}
 function resolve(date=simulationTime()){const m=date.getUTCMonth()+1;return m===12||m<3?'winter':m<6?'spring':m<9?'summer':'autumn';}
 function blocked(){return document.hidden||!!window.earthDiagnostics?.hostPaused;}
 function discard(){if(staged){earthLab.releaseLocalTexture(staged.image);staged=null;}}
 function display(){
  document.getElementById('season').value=mode;
  const surface=current?earthI18n.t('地表 · ','Surface · ')+label(current):lastError?earthI18n.t('基础地表保留','Base surface kept'):earthI18n.t('季节图载入中','Loading seasonal map');
  note.textContent=surface+earthI18n.t('；自动按模拟 UTC 选月；不回放天气，云图时效与缺测以云源状态为准。北半球季节入口，南半球对应相反季节。','. Automatic mode picks the month from simulated UTC. Weather is not replayed; cloud age and gaps follow the cloud source status. Seasons refer to the Northern Hemisphere; the Southern Hemisphere has the opposite season. ')+(staged?earthI18n.t('已解码，等待恢复后提交。','Decoded; waiting to apply after resume. '):'')+(lastError?earthI18n.t('切换失败，保留原地表：','Switch failed; keeping the previous surface: ')+lastError:earthI18n.t('历史月合成，非实时地表。','Historical monthly composite, not a live surface.'));
 }
 function commit(){
  if(!staged||!ready||blocked())return false;
  const next=mode==='auto'?resolve():mode;
  if(staged.id!==sequence||staged.key!==next){discard();return false;}
  const {image,key,tier:stagedTier}=staged;
  try{if(earthLab.replaceDayTexture(image)===false)return false;}catch(e){lastError=String(e);discard();display();throw e;}
  current=key;loadedTier=stagedTier;lastError=null;earthDiagnostics.season={mode,current,tier:loadedTier,month:months[key],year:2004,texture:[image.naturalWidth||image.width,image.naturalHeight||image.height]};discard();display();earthLab.draw();return true;
 }
 async function refresh(date=simulationTime()){
  if(!ready)return;const next=mode==='auto'?resolve(date):mode;
  const tier=()=>{const q=earthLab.state.textureQualitySeason;return ['2048','4096','8192'].includes(q)?q:'4096';};
  if(current===null&&loadedTier===null&&earthLab.initialSeason){current=earthLab.initialSeason;loadedTier=earthLab.initialSeasonTier||tier();earthDiagnostics.season={mode,current,month:months[current],year:2004,initial:true};}
  if(next===current&&loadedTier===tier()){if(pending||staged){sequence++;pending=null;discard();}lastError=null;display();return;}
  if(staged?.key===next&&staged.tier===tier()){commit();display();return;}
  if(pending?.key===next&&pending.tier===tier())return pending.promise;
  const id=++sequence;discard();lastError=null;
  const promise=Promise.resolve().then(async()=>{try{
   const want=tier(),src='assets/surface/'+next+'-'+want+'.jpg';
   const image=await earthLab.decodeLocalTexture(src).finally(window.earthDownload('day'));if(id!==sequence){earthLab.releaseLocalTexture(image);return;}
   staged={image,key:next,id,tier:want};commit();display();
  }catch(e){if(id!==sequence)return;lastError=String(e);discard();display();throw e;}
  finally{if(pending?.id===id)pending=null;}});
  pending={key:next,id,promise,tier:tier()};display();return promise;
 }
 async function setMode(v){if(v!=='auto'&&!Object.hasOwn(months,v))return;if(v===mode)return refresh();mode=v;sequence++;pending=null;discard();try{window.earthPreferenceStorage()?.setItem('earth-season-v038',v);}catch{}display();return refresh();}
 function setPaused(value){if(!value)refresh().catch(()=>{});}
 document.getElementById('season').onchange=e=>setMode(e.target.value).catch(()=>{});
 async function reload(){sequence++;pending=null;discard();return refresh();}
 window.earthSeason={resolve,setMode,refresh,setPaused,reload,get current(){return current;},get mode(){return mode;}};
 display();window.earthSeasonReady=earthReady.then(async()=>{ready=true;await refresh();});window.earthSeasonReady.catch(()=>{});
 setInterval(()=>{if(mode==='auto'&&!blocked())refresh().catch(()=>{});},1000);addEventListener('earth-time-change',()=>{if(mode==='auto')refresh().catch(()=>{});});addEventListener('visibilitychange',()=>{if(!document.hidden)setPaused(false);});addEventListener('earth-language-change',()=>{renderLabels();display();});
})();
