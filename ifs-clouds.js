'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const {t, locale} = window.earthI18n;
  const localError = window.earthI18n.localError || ((Type, zh) => new Type(zh));
  const lite=window.IFS_LITE;
  let fullRequested=false,qualityRequest=0,baseFrame=null;
  const sourceLabels={layers:['三层云量','Three-layer cloud cover'],tclw:['整层云液态水 TCLW','Column cloud liquid water · TCLW'],tciw:['整层云冰 TCIW','Column cloud ice · TCIW']};
  const layerLabels = {all:['三层合成','Three layers'],low:['低云','Low clouds'],mid:['中云','Middle clouds'],high:['高云','High clouds']};
  const hour = 3600000;
  const updateIntervals = new Set(['3', '6', '12', '24', 'startup', 'off']);
  const initialSettings = window.earthLab.state;
  const formats = Object.fromEntries(['zh-CN','en'].map(lang => [lang,new Intl.DateTimeFormat(lang, {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})]));
  let pendingFrame = null, installed = null, sampleLoad = null, workerJob = null, timer = null, autoHolds = 0;
  let explicitUpdateInterval = updateIntervals.has(initialSettings.ifsUpdateInterval);
  let updateInterval = explicitUpdateInterval ? initialSettings.ifsUpdateInterval : 'startup';
  let startupReady=false, checkCount=0;
  let startupCheckStarted = false, paused = false, error = '', checkedAt = 0, lastCheckResult = 'pending';

  function dateText(value) {
    const ms = typeof value === 'number' ? value : Date.parse(value);
    return Number.isFinite(ms) ? formats[locale()].format(ms) : '—';
  }

  function automaticDueAt() {
    if (!startupReady || updateInterval === 'off') return null;
    if (updateInterval === 'startup') return startupCheckStarted ? null : 0;
    return checkedAt ? checkedAt + Number(updateInterval) * hour : 0;
  }

  function updateDisplay() {
    const lab = window.earthLab;
    if (!lab) return;
    const active = lab.state.cloudMode === 'ifs';
    const metadata = installed?.metadata || lite;
    const stale = Date.now() - Date.parse(metadata.validUTC) > 6 * hour;
    const dueAt = canUpdate() && !workerJob && !autoHolds ? automaticDueAt() : null;
    const nextCheckAt = dueAt === null ? null : Math.max(dueAt, Date.now());
    window.earthDiagnostics.forecast = {
      ...metadata, selectedSource:lab.state.forecastSource,selectedFields:lab.state.forecastSource==='layers'?['lcc','mcc','hcc']:[lab.state.forecastSource],sourceUnits:lab.state.forecastSource==='layers'?'1':'kg m-2', active:active && !!installed, loading:active && (!!workerJob || !installed), error, stale,
      autoUpdate:updateInterval !== 'off', updateInterval, startupCheckStarted, checkCount,
      checkedAt, lastCheckResult, nextCheckAt, pendingBytes:pendingFrame?.pixels.length || 0
    };
    document.body.classList.toggle('ifs-mode', active);
    $('cloudMode').value = lab.state.cloudMode;
    $('forecastLayer').value = lab.state.forecastLayer;
    $('forecastSource').value=lab.state.forecastSource;
    const waterMode=lab.state.forecastSource!=='layers';
    $('forecastLayer').closest('.quality').hidden=waterMode;
    for(const id of ['lowCloudFloor','lowCloudDensity','midCloudFloor','midCloudDensity','highCloudFloor','highCloudDensity'])$(id).closest('label').hidden=waterMode;
    $('cloudPhaseNote').hidden=!waterMode;$('cloudLayerRemapHeading').hidden=waterMode;$('cloudLayerRemapNote').hidden=waterMode;
    $('forecastControls').hidden = !active;
    $('satelliteControls').hidden = active;
    for (const id of ['liveCloud','himawariOverlay','himawariChannel','cloudThresholdSource','cloudThreshold','sourceFocus','historicalFill']) $(id).disabled = active;
    $('inspectClouds').setAttribute('aria-controls', active ? 'forecastInspector' : 'cloudInspector');
    if (!active) return;
    const label = t(...layerLabels[lab.state.forecastLayer]);
    const suffix = metadata.online ? stale ? t(' · 上次预报', ' · Previous forecast') : (lab.state.forecastLayer==='all' ? '' : ' · '+label) : t(' · 样本 '+metadata.validUTC.slice(0,10), ' · Sample '+metadata.validUTC.slice(0,10));
    const text = installed ? `IFS ${metadata.grid.dx}° · `+t(...sourceLabels[lab.state.forecastSource])+suffix : t('IFS · 载入云量', 'IFS · Loading cloud cover');
    if (!window.earthDiagnostics.fullPipelineError && !window.earthDiagnostics.errors.length && !window.earthDiagnostics.astronomyPropertyError && !lab.contextLost) {
      $('status').textContent = workerJob ? text+t(' · 更新中', ' · Updating') : text;
    }
    $('cloudState').textContent = text;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const period = `${dateText(metadata.runUTC)} · ${t('有效','Valid')} ${dateText(metadata.validUTC)}`;
    $('cloudObserved').textContent = t('起报','Run') + ` ${period} (${timeZone}, +${metadata.forecastHours}h)`;
    $('cloudFetched').textContent = metadata.online ? `${t('获取','Retrieved')} ${dateText(metadata.fetchedUTC)} (${timeZone})` : t('随网页附带的备用预报', 'Bundled fallback forecast');
    $('cloudNotice').textContent = waterMode?t('ECMWF 整层凝结水质量（kg/m²），按假设粒径换算消光；高度分布为归一剖面，并非观测云高。低/中/高层控制不作用于此模式，总倍率仍适用。','ECMWF column condensate mass (kg/m²), converted to extinction using assumed particle sizes. The normalized height profile is not retrieved cloud height. Low/mid/high controls do not apply; overall multiplier is retained.'):t('ECMWF 模式预报。颜色按低、中、高云覆盖率计算，云层几何和消光经过艺术处理。', 'ECMWF model forecast. Colours are based on low, middle and high cloud cover. Cloud geometry and extinction use artistic approximations.');
    const policy = updateInterval === 'off' ? t('关闭自动检查', 'Automatic checks are off') : updateInterval === 'startup' ? t('仅在本次启动时自动检查一次', 'Checks automatically at startup only') : t(`启动时检查，随后每 ${updateInterval} 小时检查`, `Checks at startup and every ${updateInterval} hours`);
    $('cloudSourceNote').textContent = policy + t('。ECMWF 每 6 小时起报，近时段每 3 小时有一个预报有效时次。', '. ECMWF starts a run every 6 hours. Near-term valid times are 3 hours apart.');
    let checkState = checkedAt ? `${t('上次检查','Last check')} ${dateText(checkedAt)} (${timeZone})` : t('尚未检查','No checks yet');
    if (workerJob) checkState = t('正在检查同一时次的云量、云液态水和云冰', 'Checking cloud cover, liquid water and ice for the same forecast time');
    else if (lastCheckResult === 'interrupted') checkState = t('检查已中断，可手动检查', 'Check interrupted. You can check manually.');
    else if (error) checkState = t('更新失败，保留上次云层。', 'Update failed. Keeping the previous cloud layers.');
    else if (lastCheckResult === 'no-new-frame') checkState += t(' · 暂无更新的预报帧', ' · No newer forecast available');
    const next = nextCheckAt !== null && nextCheckAt > Date.now() ? ` · ${t('下次检查','Next check')} ${dateText(nextCheckAt)} (${timeZone})` : '';
    $('cloudBaseState').textContent = checkState + next;
    $('cloudStreamState').textContent = t(`全球 ${metadata.width}×${metadata.height} · 北至南`, `Global ${metadata.width}×${metadata.height} · North to south`);
    $('forecastFrameStatus').textContent = ['cloudObserved','cloudFetched','cloudSourceNote','cloudBaseState'].map(id => $(id).textContent).join(' · ');
    window.earthDiagnostics.weather = installed ? (metadata.online ? 'model-forecast-online' : 'model-forecast-fixed-sample') : 'forecast-not-ready';
  }

  function commit() {
    if (!pendingFrame || paused || document.hidden || window.earthDiagnostics.hostPaused) return false;
    const frame = pendingFrame;
    if (!earthLab.uploadForecastCloud(frame.pixels, frame.metadata,frame.water)) return false;
    installed = frame;
    pendingFrame = null;
    if ($('forecastInspector').open) showImages();
    updateDisplay();
    return true;
  }

  async function fullSample(){
      await Promise.all([loadEarthScript('assets/ifs-sample.js'),loadEarthScript('assets/ifs-water-sample.js')]);
      const sample=window.IFS_SAMPLE, waterSample=window.IFS_WATER_SAMPLE;
      const bytes = Uint8Array.from(atob(sample.deflateBase64), c => c.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
      const pixels = new Uint8Array(await new Response(stream).arrayBuffer());
      if (pixels.length !== sample.metadata.width * sample.metadata.height * 4) throw localError(Error,'IFS 备用样本长度不符','IFS fallback sample length mismatch');
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels)),x=>x.toString(16).padStart(2,'0')).join('');
      if (hash !== sample.metadata.packedSHA256) throw localError(Error,'IFS 备用样本 SHA256 不符','IFS fallback sample SHA256 mismatch');
      if(!waterSample)throw localError(Error,'云水备用样本未载入','Condensate fallback sample not loaded');
       if(waterSample.metadata.runUTC!==sample.metadata.runUTC||waterSample.metadata.validUTC!==sample.metadata.validUTC)throw Error('Cloud cover / condensate sample time mismatch');
       const compressed=Uint8Array.from(atob(waterSample.deflateBase64),c=>c.charCodeAt(0));
       const waterBytes=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
       if(waterBytes.byteLength!==pixels.length*2)throw Error('Condensate sample length mismatch');
       const waterHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',waterBytes)),x=>x.toString(16).padStart(2,'0')).join('');
       if(waterHash!==(waterSample.metadata.waterSHA256||waterSample.metadata.packedSHA256))throw Error('Condensate sample SHA256 mismatch');
       const water=new Float32Array(waterBytes);
      return {pixels,water,metadata:{...sample.metadata,waterSHA256:waterHash}};
  }
  async function setFullSample(enabled){
    if(fullRequested===enabled)return;
    fullRequested=enabled;const request=++qualityRequest;
    await sampleLoad.catch(()=>{});
    if(request!==qualityRequest||installed?.metadata.online||pendingFrame?.metadata.online)return;
    try{
      const frame=enabled?await fullSample():baseFrame;
      if(request!==qualityRequest||installed?.metadata.online||pendingFrame?.metadata.online)return;
      pendingFrame=frame;commit();
    }catch(e){
      if(request!==qualityRequest)return;
      fullRequested=false;pendingFrame=null;error=String(e.message);updateDisplay();
      window.dispatchEvent(new Event('earth-sample-failed'));
    }
  }
  function load(){
    if(sampleLoad)return sampleLoad;
    sampleLoad=(async()=>{
      const downloaded=earthDownload('forecast');
      let data;try{
      const response=await fetch('assets/lite/clouds.bin');
      if(!response.ok)throw Error('Cloud sample HTTP '+response.status);
      const stream=response.body.pipeThrough(new DecompressionStream('deflate'));
      data=new Uint8Array(await new Response(stream).arrayBuffer());
      }finally{downloaded()}
      const n=lite.width*lite.height;
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
      if(data.length!==6*n||hash!==lite.packedSHA256)throw Error('Invalid compact cloud data');
      const pixels=data.subarray(0,n*4),water=new Float32Array(2*n);
      const table=Float32Array.from({length:256},(_,i)=>Math.expm1(i*Math.log1p(100000)/255)*.001);
      for(let i=0;i<water.length;i++)water[i]=table[data[4*n+i]];
      baseFrame={pixels,water,metadata:lite};
      await window.earthReady;
      if(!installed&&!pendingFrame)pendingFrame=baseFrame;
      commit();schedule();
    })();
    return sampleLoad;
  }

  function canUpdate() {
    return window.earthDiagnostics?.ready && earthLab.state.cloudMode === 'ifs' && !paused && !document.hidden && !window.earthDiagnostics.hostPaused;
  }

  function stopJob() {
    if (!workerJob) return;
    const job = workerJob;
    workerJob = null;
    // A visibility interruption is not a completed startup check.
    if(!checkedAt)startupCheckStarted=false;
    lastCheckResult = 'interrupted';
    job.controller.abort();
  }

  function fromWorker(now, current, signal) {
    const decoder = window.EarthIfsDecode?.workerSource;
    const updater = window.EarthIfsOnline?.workerSource;
    if (!decoder || !updater) return Promise.reject(localError(Error,'IFS 解码器未载入','IFS decoder not loaded'));
    const source = `${decoder}\n${updater}\nonmessage=async({data})=>{try{const result=await EarthIfsOnline.refresh(data.now,data.current,AbortSignal.timeout(75000));postMessage({result},result?[result.pixels.buffer,result.water.buffer]:[]);}catch(error){postMessage({error:String(error.message||error)});}};`;
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const url = URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      let worker;
      try { worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
      const timeout = setTimeout(() => finish(reject,localError(Error,'IFS 下载或解码超时','IFS download or decoding timed out')),80000);
      function finish(callback,value) {
        clearTimeout(timeout);
        worker.terminate();
        signal.removeEventListener('abort',abort);
        callback(value);
      }
      const abort = () => finish(reject,signal.reason);
      signal.addEventListener('abort',abort,{once:true});
      worker.onerror = event => finish(reject,localError(Error,event.message || 'IFS 解码进程无法启动',event.message || 'IFS decoding worker could not start'));
      worker.onmessage = ({data}) => data.error ? finish(reject,Error(data.error)) : finish(resolve,data.result);
      worker.postMessage({now,current});
    });
  }

  function refresh(manual = false) {
    if (!canUpdate() || (!manual && autoHolds)) return Promise.resolve(false);
    if (workerJob) {
      if (manual) workerJob.manual = true;
      return workerJob.promise;
    }
    if (!manual) {
      const dueAt = automaticDueAt();
      if (dueAt === null || dueAt > Date.now()) {
        schedule();
        return Promise.resolve(false);
      }
    }
    const currentMetadata = pendingFrame?.metadata || installed?.metadata;
    const current = currentMetadata ? {run:Date.parse(currentMetadata.runUTC),valid:Date.parse(currentMetadata.validUTC)} : null;
    const job = {controller:new AbortController(), manual};
    workerJob = job;
    startupCheckStarted=true;checkCount++;
    job.promise = (async () => {
      let frame;
      try {
        frame = await fromWorker(Date.now(), current, job.controller.signal).finally(earthDownload('online'));
        if (workerJob !== job) return false;
        error = '';
        if (!frame) {
          lastCheckResult = 'no-new-frame';
          return false;
        }
        pendingFrame = frame;
        const committed = commit();
        lastCheckResult = committed ? 'updated' : 'staged';
        if(committed&&!job.manual){
          const stamp=dateText(frame.metadata.validUTC);
          window.EarthEventFeed?.push(`云图已更新 · 有效 ${stamp}`,`Clouds updated · Valid ${stamp}`);
        }
        return committed;
      } catch (failure) {
        if (workerJob !== job) return false;
        lastCheckResult = 'failed';
        error = String(failure?.message || failure);
        if(!job.manual)window.EarthEventFeed?.push('在线预报更新失败，保留现有云图','Forecast update failed. Keeping the current clouds.');
        if (frame && pendingFrame === frame) pendingFrame = null;
        return false;
      } finally {
        if (workerJob === job) {
          checkedAt = Date.now();
          workerJob = null;
          schedule();
        }
      }
    })();
    updateDisplay();
    return job.promise;
  }

  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (canUpdate() && !workerJob && !autoHolds) {
      const dueAt = automaticDueAt();
      if (dueAt !== null) timer = setTimeout(() => refresh(), Math.max(0, dueAt - Date.now()));
    }
    updateDisplay();
  }

  // Suspend only automatic starts; manual checks can still join an in-flight worker.
  function holdAutoRefresh() {
    autoHolds++;
    schedule();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      autoHolds--;
      schedule();
    };
  }

  function setPaused(value) {
    paused = !!value;
    if (!canUpdate()) stopJob();
    else {
      try {
        if (commit() && lastCheckResult === 'staged') lastCheckResult = 'updated';
      } catch (failure) {
        error = String(failure?.message || failure);
        if (pendingFrame?.metadata.online) lastCheckResult = 'failed';
        pendingFrame = null;
      }
    }
    schedule();
  }

  function applyUpdateInterval(value) {
    if (updateInterval === value) return;
    updateInterval = value;
    if (value === 'off' && workerJob && !workerJob.manual) stopJob();
    schedule();
  }

  function setUpdateInterval(value) {
    if (!updateIntervals.has(value)) return;
    explicitUpdateInterval = true;
    applyUpdateInterval(value);
  }

  function setAutoUpdate(value) {
    if (explicitUpdateInterval || typeof value !== 'boolean') return;
    applyUpdateInterval(value ? '3' : 'off');
  }

  const layerCaptions = {
    lcc:['低云覆盖率','Low cloud cover'], mcc:['中云覆盖率','Middle cloud cover'],
    hcc:['高云覆盖率','High cloud cover'],tclw:['整层云液态水（kg/m²，对数显示）','Column cloud liquid water (kg/m², logarithmic view)'],tciw:['整层云冰（kg/m²，对数显示）','Column cloud ice (kg/m², logarithmic view)'], tcc:['总云覆盖率（仅对照）','Total cloud cover (comparison only)']
  };

  function translateImages() {
    for (const figure of $('forecastImages').querySelectorAll('figure[data-channel]')) {
      const label = t(...layerCaptions[figure.dataset.channel]);
      figure.querySelector('figcaption .name').textContent = label;
      const image = figure.querySelector('img,canvas');
      image.setAttribute(image.tagName === 'IMG' ? 'alt' : 'aria-label', label);
    }
  }

  function showImages() {
    const grid = $('forecastImages');
    if(!installed)return;
    grid.replaceChildren();
    grid.style.setProperty('--n', installed?.metadata.online ? 5 : 6);
    const online = installed.metadata.online;
    const entries = online ? ['lcc','mcc','hcc','tclw','tciw'] : ['lcc','mcc','hcc','tcc','tclw','tciw'];
    for (const [channel,name] of entries.entries()) {
      const label = t(...layerCaptions[name]);
      const figure = document.createElement('figure');
      figure.dataset.channel = name;
      const caption = document.createElement('figcaption');
      const code=document.createElement('span'),title=document.createElement('span'),size=document.createElement('span');
      code.className='code';code.textContent=name.toUpperCase();title.className='name';title.textContent=label;size.textContent=name==='tcc'?'3600×1801':`${installed.metadata.width}×${installed.metadata.height}`;
      caption.append(code,title,size);
      figure.append(caption);
      if (online || name!=='tcc') {
        const {pixels,metadata}=installed;
        const canvas = document.createElement('canvas');
        canvas.width=metadata.width;
        canvas.height=metadata.height;
        canvas.style.width='100%';
        const ctx = canvas.getContext('2d');
        const image = ctx.createImageData(canvas.width,canvas.height);
        for(let i=0;i<pixels.length;i+=4){let v;if(name==='tclw'||name==='tciw'){const raw=installed.water[(i/4)*2+(name==='tclw'?0:1)];v=Math.round(255*Math.min(1,Math.log1p(raw/.001)/Math.log1p(1/.001)));}else v=pixels[i+channel];image.data[i]=image.data[i+1]=image.data[i+2]=v;image.data[i+3]=255;}
        ctx.putImageData(image,0,0);
        canvas.setAttribute('role','img');
        canvas.setAttribute('aria-label',label);
        figure.append(canvas);
      } else {
        const image = new Image();
        image.alt=label;
        image.loading='lazy';image.src='assets/ifs/tcc.png';
        figure.append(image);
      }
      const scale=document.createElement('div');scale.className='scale';scale.innerHTML='<span>0</span><i></i><span>'+(['tclw','tciw'].includes(name)?'1 kg/m² · log':'1')+'</span>';figure.append(scale);
      grid.append(figure);
    }
  }

  function open() {
    showImages();
    $('forecastInspector').showModal();
  }

  window.earthForecast={setFullSample,setRenderingError(message){error=String(message);updateDisplay();},load,refresh,holdAutoRefresh,open,setPaused,setUpdateInterval,setAutoUpdate,updateDisplay,
    get lastCheckResult(){return lastCheckResult;},get error(){return error;},
    get metadata(){return installed?.metadata||lite;},get ready(){return !!installed;}};
  $('cloudMode').onchange = e => earthLab.setCloudMode(e.target.value);
  $('forecastLayer').onchange = e => earthLab.setForecastLayer(e.target.value);
  $('forecastSource').onchange=e=>earthLab.setForecastSource(e.target.value);
  $('forecastClose').onclick = () => $('forecastInspector').close();
  $('forecastInspector').addEventListener('close',()=>$('forecastImages').replaceChildren());
  $('forecastFocus').onclick=()=>{const lon=95*Math.PI/180,lat=32*Math.PI/180;earthLab.set({viewMode:'earth',rotate:false,yaw:lon-Math.PI/2,pitch:-lat,zoom:2.8,realSun:false,sun:-12});};
  window.addEventListener('earth-language-change', () => { updateDisplay(); translateImages(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopJob();
    schedule();
  });
  window.earthForecastReady=load();
  // Let the lightweight globe paint first. Never let a hung fallback prevent the online check.
  window.earthReady.then(()=>{
    Promise.race([sampleLoad.catch(()=>{}),new Promise(resolve=>setTimeout(resolve,5000))]).then(()=>{
      requestAnimationFrame(()=>requestAnimationFrame(()=>{startupReady=true;schedule();}));
    });
  }).catch(()=>{});
  window.earthForecastReady.catch(failure=>{error=String(failure.message||failure);schedule();$('status').textContent=t('云样本未能载入，点击刷新','Cloud sample unavailable · Refresh');});
  updateDisplay();
})();
