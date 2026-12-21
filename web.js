// Browser-only controls. Preferences stay in this browser, not in the repository.
(() => {
  'use strict';
  const $=id=>document.getElementById(id), groups=window.webSchema, key='earth-now:pages:1';
  const panel=$('webSettings'), list=$('webGroups'), search=$('webSearch'), host=window.wallpaperPropertyListener;
  const items=groups.flatMap(g=>g.items), controls=new Map(), store=Object.create(null);
  const compact=matchMedia('(max-width: 700px)');
  let saved={},onlyChanged=false,storageOK=true,savedAt=0;
  try { saved=JSON.parse(localStorage.getItem(key))||{}; } catch { storageOK=false; }
  const tr=(zh,en)=>store.language==='en'?en:zh;
  const maxCities=window.EarthPoiPlaces.citySlotCount;
  const normalizeCity=s=>s.normalize('NFKC').trim().toLowerCase();
  const same=(a,b)=>Array.isArray(a)?JSON.stringify(a)===JSON.stringify(b):a===b;
  if(!saved||typeof saved!=='object'||Array.isArray(saved))saved={};
  if(!Array.isArray(saved.cityList)&&Object.hasOwn(saved,'city1')){
    saved.cityList=Array.from({length:10},(_,i)=>saved['city'+(i+1)]).filter(s=>typeof s==='string'&&s.trim()).map(s=>s.trim().slice(0,80));
  }
  function valid(v,x){
    if(v.type==='cities')return Array.isArray(x)&&x.length<=maxCities&&x.every(s=>typeof s==='string'&&s.length<=80&&s.trim());
    if(v.type==='slider')return Number.isFinite(x)&&x>=v.min&&x<=v.max;
    if(v.type==='combo')return v.options.some(o=>o.value===x);
    if(v.type==='bool')return typeof x==='boolean';
    if(typeof x!=='string'||x.length>100)return false;
    if(v.type==='color')return x.split(' ').length===3&&x.split(' ').every(n=>n!==''&&Number(n)>=0&&Number(n)<=1);
    if(v.key==='fixedUtc'&&x)return /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z?$/.test(x)&&Number.isFinite(Date.parse(x.replace(/Z?$/,'Z')))&&+x.slice(0,4)>=1900&&+x.slice(0,4)<=2100;
    if(v.key==='hudTimeZone'&&x){try{new Intl.DateTimeFormat('en',{timeZone:x});}catch{return false;}}
    return true;
  }
  // Earlier web builds saved every key, even untouched defaults. Keep explicit differences.
  if(!saved.webDefaults2)for(const v of items){
    if(Object.hasOwn(v,'previousDefault')&&saved[v.key]===v.previousDefault)delete saved[v.key];
  }
  // v2 saved the old disabled default along with every unrelated setting.
  if(!saved.webDefaults3&&saved.webDefaults2&&saved.refreshClouds==='off')delete saved.refreshClouds;
  store.webDefaults2=true;store.webDefaults3=true;
  for(const v of items)store[v.key]=valid(v,saved[v.key])?saved[v.key]:v.value;
  store.language=saved.language==='en'||saved.language!=='zh'&&!navigator.language.startsWith('zh')?'en':'zh';
  // Load data scripts only when a feature actually needs its bundled sample.
  const loading=new Map();
  window.loadEarthScript=path=>{
    if(!loading.has(path))loading.set(path,new Promise((resolve,reject)=>{
      const resource=path.includes('ifs-')?'hd':path.split('-')[0];
      const finish=window.earthDownload(resource);
      const script=document.createElement('script');script.src=path;script.async=true;
      script.onload=()=>{finish();resolve()};script.onerror=()=>{finish();loading.delete(path);script.remove();reject(Error('Unavailable: '+path));};
      document.head.append(script);
    }));
    return loading.get(path);
  };
  const optional={windMode:'wind-data.js',aerosolEnabled:'aerosol-data.js',spaceSatellites:'space-sample.js',infraRoutes:'infra-data.js',infraCables:'infra-data.js',infraPlants:'infra-data.js'};
  const loaded=new Set();
  window.addEventListener('earth-sample-failed',()=>{
    reflect('fullCloudSample',false);window.EarthEventFeed?.push('高清样本载入失败，保留当前云图','HD sample unavailable. Current clouds retained.');
  });
  let locatedZone='';
  const deviceZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  function setLocalZone(zone){
    locatedZone=zone;
    if(!store.hudTimeZone)apply({hudTimeZone:''});
    const input=$('web-hudTimeZone');if(input)input.placeholder=zone||deviceZone();
  }
  function apply(patch){
    const values={...patch};
    if('hudTimeZone' in values&&!values.hudTimeZone)values.hudTimeZone=locatedZone;
    if('useDeviceLocation' in values&&!values.useDeviceLocation&&locatedZone)setLocalZone('');
    if('fullCloudSample' in values){window.earthForecast.setFullSample(values.fullCloudSample);delete values.fullCloudSample;}
    for(const [k,path] of Object.entries(optional)){
      const poi=k==='spaceSatellites'||k.startsWith('infra');
      if(poi&&'poiEnabled' in patch)values[k]=store[k]&&store.poiEnabled;
      if(!(k in values)||!values[k]||values[k]==='off'||loaded.has(path))continue;
      if(poi&&!store.poiEnabled){values[k]=false;continue;}
      delete values[k];
      loadEarthScript(path).then(()=>{
        loaded.add(path);
        if(!poi||store.poiEnabled)apply({[k]:store[k]});
      }).catch(()=>{
        const off=k==='windMode'?'off':false;reflect(k,off);apply({[k]:off});
        window.EarthEventFeed?.push('图层资源下载失败，请重试','Layer unavailable. Please retry.');
      });
    }
    if('fpsLimit' in values){host.applyGeneralProperties({fps:values.fpsLimit});delete values.fpsLimit;}
    if('hudScale' in values&&compact.matches)values.hudScale*=.68;
    if('fixedUtc' in values)values.timeRate=store.timeRate;
    if(Object.keys(values).length)host.applyUserProperties(Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}])));
  }
  function save(){
    try{localStorage.setItem(key,JSON.stringify(store));storageOK=true;savedAt=Date.now();}catch{storageOK=false;}
    $('webSave').textContent=storageOK?tr('已保存','Saved'):tr('仅本次有效','Session only');
  }
  function change(k,value){
    if(same(store[k],value))return;
    if(k==='cameraLongitude'||k==='cameraLatitude'){
      if(store.useDeviceLocation){store.useDeviceLocation=false;setLocalZone('');controls.get('useDeviceLocation')?.sync();}
      cancelLocation();
      Object.assign(store,{[k]:value});apply({cameraLongitude:store.cameraLongitude,cameraLatitude:store.cameraLatitude});
      save();controls.get(k).sync();update();return;
    }
    if(k==='useDeviceLocation'){
      if(value)locate(true);else{cancelLocation();apply({cameraLongitude:store.cameraLongitude,cameraLatitude:store.cameraLatitude});}
    }
    store[k]=value;apply({[k]:value});save();
    if(controls.size){controls.get(k)?.sync();update();}
  }
  // Conditions come from the checked-in schema, not from local storage.
  function visible(expr){
    if(!expr)return true;
    let s=expr.replace(/(\w+)\.value\s*(==|!=)\s*('[^']*'|"[^"]*"|true|false)/g,(_,k,op,x)=>String((String(store[k])===x.replace(/['"]/g,''))===(op==='=='))).replace(/\s/g,'');
    const test=t=>t.split('||').some(part=>part.split('&&').every(x=>x==='true'));
    while(/\([^()]*\)/.test(s))s=s.replace(/\(([^()]*)\)/g,(_,part)=>String(test(part)));
    return test(s);
  }
  function make(parent,tag,txt='',cls=''){
    const e=document.createElement(tag);e.textContent=txt;if(cls)e.className=cls;
    if(tag==='button')e.type='button';parent.append(e);return e;
  }
  const hex=s=>'#'+s.split(' ').map(x=>Math.round(+x*255).toString(16).padStart(2,'0')).join('');
  function createCities(section,g,v){
    const k=v.key,row=make(section,'div','','webRow webCities'),label=make(row,'label',tr(...v.label));
    const reset=make(row,'button','↺','webUndo');reset.setAttribute('aria-label',tr('重置城市','Reset cities'));
    const names=make(row,'div','','cityNames');
    const form=make(row,'form','','cityAdd'),input=make(form,'input');input.type='text';input.maxLength=80;input.autocomplete='off';
    input.id=label.htmlFor='web-'+k;input.placeholder=tr('输入城市名，按回车添加','Enter a city and press Enter');
    const plus=make(form,'button','+');plus.type='submit';plus.setAttribute('aria-label',tr('添加城市','Add city'));
    const hint=make(row,'small',tr(...v.hint)),needs=make(row,'small','','webNeeds');needs.hidden=true;
    input.oninput=()=>input.setCustomValidity('');
    form.onsubmit=e=>{
      e.preventDefault();const name=input.value.trim();if(!name||store[k].length>=maxCities)return;
      if(store[k].some(n=>normalizeCity(n)===normalizeCity(name))){input.setCustomValidity(tr('已在列表中','Already listed'));input.reportValidity();return;}
      input.value='';change(k,[...store[k],name]);input.focus();
    };
    function sync(){
      const cities=store[k];reset.disabled=same(cities,v.value);names.replaceChildren();
      label.textContent=tr(...v.label)+'  '+cities.length+' / '+maxCities;
      cities.forEach((name,i)=>{
        const item=make(names,'div','','cityEntry');make(item,'span',name);
        const remove=make(item,'button','−');remove.setAttribute('aria-label',tr('删除 ','Remove ')+name);
        remove.onclick=()=>{change(k,cities.filter((_,j)=>j!==i));(names.children[Math.min(i,names.children.length-1)]?.querySelector('button')||input).focus()};
      });
      if(!cities.length)make(names,'small',tr('尚未添加城市','No cities added'));
    }
    reset.onclick=()=>{input.value='';input.setCustomValidity('');change(k,v.value.slice());sync()};sync();
    controls.set(k,{v,row,section,sync,words:[...g.label,...v.label,k,'城市 添加 删除 city add remove'].join(' ').toLowerCase(),deps:['poiEnabled','cityShow'],input,needs});
  }
  function createControl(section,g,v){
    if(v.type==='cities')return createCities(section,g,v);
    const k=v.key, row=make(section,'div','','webRow'), title=tr(...v.label),label=make(row,'label',title);
    label.htmlFor='web-'+k;
    const input=make(row,v.type==='combo'?'select':'input');input.id=label.htmlFor;
    let number=null;
    if(v.type==='combo'){
      for(const o of v.options)input.add(new Option(tr(...o.label),o.value));
    }else if(v.type==='slider'){
      number=make(row,'input','','webNumber');number.type='number';number.inputMode=v.min<0?'text':'decimal';number.setAttribute('aria-label',title+tr(' · 数值',' · Value'));
      input.type='range';input.className='webRange';
      for(const el of [number,input])Object.assign(el,{min:v.min,max:v.max,step:v.step,title:`${v.min} – ${v.max} · ${tr('步长','Step')} ${v.step}`});
      number.onchange=()=>{
        if(Number.isFinite(number.valueAsNumber)){
          input.value=number.value;change(k,input.valueAsNumber);
        }
        sync();
      };
      number.onkeydown=e=>{if(e.key==='Enter')number.blur()};
      input.oninput=()=>change(k,input.valueAsNumber);
    }else{
      input.type=k==='fixedUtc'?'datetime-local':v.type==='color'?'color':v.type==='bool'?'checkbox':'text';
      if(k==='fixedUtc')Object.assign(input,{min:'1900-01-01T00:00',max:'2100-12-31T23:59:59',step:1});
      if(input.type==='text')input.maxLength=100;
    }
    if(!number){
      input.oninput=()=>input.setCustomValidity('');
      input.onchange=()=>{
        const x=v.type==='bool'?input.checked:v.type==='color'?input.value.slice(1).match(/../g).map(n=>parseInt(n,16)/255).join(' '):input.value.trim();
        if(!valid(v,x)||!input.validity.valid){input.setCustomValidity(tr('请检查输入格式或范围','Check the format or range'));input.reportValidity();return;}
        change(k,x);
      };
    }
    const reset=make(row,'button','↺','webUndo');reset.title=tr('重置：','Reset: ')+title;reset.setAttribute('aria-label',reset.title);
    reset.onclick=()=>{input.setCustomValidity('');change(k,v.value);sync();};
    const hint=v.auto?tr('0 跟随画质','0 uses quality preset'):v.hint&&tr(...v.hint);
    if(k==='hudTimeZone')input.placeholder=locatedZone||deviceZone();
    if(k==='useDeviceLocation'){
      const locateButton=make(row,'button',tr('定位到我的位置','Locate me'),'locateInSettings');
      locateButton.onclick=()=>{panel.close();locate(true)};
    }
    if(hint){const el=make(row,'small',hint);el.id='hint-'+k;input.setAttribute('aria-describedby',el.id);}
    const needs=make(row,'small','','webNeeds');needs.hidden=true;
    function sync(){
      const x=store[k];
      if(v.type==='bool')input.checked=x;
      else input.value=v.type==='color'?hex(x):k==='fixedUtc'?x.replace(/Z$/,''):x;
      if(number){number.value=x;input.style.setProperty('--pct',100*(x-v.min)/(v.max-v.min)+'%');}
      reset.disabled=x===v.value;row.classList.toggle('edited',!reset.disabled);
    }
    sync();
    const deps=Array.from(new Set(Array.from((v.condition||'').matchAll(/(\w+)\.value/g),m=>m[1])));
    const words=[...g.label,...v.label,k,...(v.options||[]).flatMap(o=>o.label)].join(' ').toLowerCase();
    controls.set(k,{v,row,section,sync,words,deps,input,number,needs});
  }
  function build(){
    $('webTitle').textContent=tr('地球设置','Earth settings');search.placeholder=tr('搜索名称或参数键','Search settings or keys');search.setAttribute('aria-label',search.placeholder);
    $('webLang').textContent=tr('English','中文');$('webCredits').textContent=tr('来源与许可','Credits');$('webReset').textContent=tr('全部重置','Reset all');
    $('webSave').textContent=storageOK?(savedAt?tr('已保存','Saved'):tr('本机保存','Local settings')):tr('仅本次有效','Session only');
    const opened=new Set([...list.querySelectorAll('details[open]')].map(e=>e.id));
    list.replaceChildren();controls.clear();$('webShortcuts').replaceChildren();
    for(const [i,g] of groups.entries()){
      const section=make(list,'details');section.id='group-'+i;section.open=opened.size?opened.has(section.id):i===0;
      const heading=make(section,'summary',tr(...g.label));make(heading,'span','','groupCount');
      for(const v of g.items)createControl(section,g,v);
    }
    make(list,'p',tr('没有匹配项，试试其他关键词。','No results. Try another term.'),'webEmpty').id='webEmpty';
    for(const [k,zh,en] of [['renderQuality','画质','Quality'],['cloudSource','云层','Clouds'],['windMode','风场','Wind'],['poiEnabled','图层','Layers'],['cloudSteps','高级','Advanced']]){
      const b=make($('webShortcuts'),'button',tr(zh,en));b.onclick=()=>{
        onlyChanged=false;search.value='';update();const group=controls.get(k).section;group.open=true;group.scrollIntoView({block:'start'});
      };
    }
    update();
  }
  function update(){
    const query=search.value.trim().toLowerCase(),filter=!!query||onlyChanged;
    const shown=new Set(),matched=new Set();let modified=0;
    function include(k){if(shown.has(k)||!controls.has(k))return;shown.add(k);for(const d of controls.get(k).deps)include(d);}
    for(const [k,c] of controls){
      const edited=!same(store[k],c.v.value);if(edited)modified++;
      if(filter&&(!onlyChanged||edited)&&(c.words.includes(query)||k==='cityList'&&store.cityList.some(n=>n.toLowerCase().includes(query)))){matched.add(k);include(k);}
    }
    const counts=new Map();
    for(const [k,c] of controls){
      const active=visible(c.v.condition),show=filter?shown.has(k):active;
      c.row.hidden=!show;
      if(!show)continue;
      c.input.disabled=!active;if(c.number)c.number.disabled=!active;
      if(k==='cityList'){
        const full=store.cityList.length>=maxCities;
        c.input.disabled=!active||full;c.row.querySelector('.cityAdd button').disabled=!active||full;
        c.row.querySelectorAll('.cityEntry button').forEach(b=>b.disabled=!active);
      }
      c.needs.hidden=active;
      if(!active)c.needs.textContent=tr('请先调整：','First adjust: ')+c.deps.map(d=>tr(...controls.get(d).v.label)).join(' · ');
      c.row.classList.toggle('prerequisite',filter&&!matched.has(k));
      counts.set(c.section,(counts.get(c.section)||0)+1);
    }
    for(const section of list.querySelectorAll('details')){
      const n=counts.get(section)||0;section.hidden=!n;section.querySelector('.groupCount').textContent=n;
      if(filter&&n)section.open=true;
    }
    $('webChanged').textContent=tr('已修改','Changed')+' '+modified;$('webChanged').setAttribute('aria-pressed',String(onlyChanged));
    $('webEmpty').hidden=counts.size>0;
  }
  $('openSettings').onclick=()=>{if(!controls.size)build();panel.showModal();$('webClose').focus({preventScroll:true});};
  $('webClose').onclick=()=>panel.close();
  search.oninput=()=>{update();list.scrollTop=0;};$('webChanged').onclick=()=>{onlyChanged=!onlyChanged;update();list.scrollTop=0;};
  $('webLang').onclick=()=>{change('language',tr('en','zh'));build();};
  $('webCredits').onclick=()=>{panel.close();$('sources').click()};
  $('webReset').onclick=()=>{if(confirm(tr('恢复全部参数并重新载入？语言不变。','Reset all settings and reload? Language will be kept.'))){try{localStorage.setItem(key,JSON.stringify({language:store.language}));}catch{}location.reload();}};
  panel.addEventListener('click',e=>{if(e.target===panel){const b=panel.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)panel.close();}});
  function reflect(k,x){if(store[k]===x)return;store[k]=x;save();if(controls.size){controls.get(k).sync();update();}}
  $('earthRotateToggle').addEventListener('click',()=>reflect('earthRotate',earthLab.state.rotate));
  $('space').addEventListener('pointermove',e=>{if(e.buttons&&EarthPoiTour.mode==='idle')reflect('earthRotate',earthLab.state.rotate)});
  window.addEventListener('earth-source-restored',()=>reflect('cloudSource',earthLab.state.forecastSource));
  compact.addEventListener('change',()=>apply({hudScale:store.hudScale}));
  // Only request permission on a user action. Never persist geolocation in settings.
  let locationRequest=0,noticeTimer;
  const notice=$('locationStatus');
  function locationNote(message){
    clearTimeout(noticeTimer);notice.textContent=message;notice.hidden=!message;
    if(message)noticeTimer=setTimeout(()=>{notice.hidden=true},6500);
  }
  function cancelLocation(){locationRequest++;$('locateMe').disabled=false;locationNote('');}
  function locate(manual){
    const id=++locationRequest,button=$('locateMe');
    if(!isSecureContext||!navigator.geolocation){locationNote(tr('定位需要 HTTPS 或 localhost，可手动设置经纬度。','Location requires HTTPS or localhost. Set coordinates manually.'));return;}
    if(manual&&EarthPoiTour.mode!=='idle')EarthPoiTour.cancel();
    button.disabled=true;locationNote(tr('正在获取设备位置…','Locating…'));
    const fail=e=>{
      if(id!==locationRequest)return;button.disabled=false;setLocalZone('');
      locationNote(e?.code===1?tr('定位未授权，仍可手动设置位置。','Location denied. Manual coordinates are available.'):tr('暂时无法定位，保留当前视角。','Location unavailable. View unchanged.'));
    };
    try{navigator.geolocation.getCurrentPosition(({coords})=>{
      if(id!==locationRequest)return;
      const {latitude,longitude}=coords;
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180){fail();return;}
      button.disabled=false;
      // Resolve in the browser; never send the user's coordinates to a time-zone service.
      try{
        const zone=tzlookup(latitude,longitude);
        setLocalZone(new Intl.DateTimeFormat('en',{timeZone:zone}).resolvedOptions().timeZone);
      }catch{setLocalZone('');}
      if(EarthPoiTour.mode!=='idle'){
        locationNote(tr('已更新当地时区，保持当前镜头','Local time zone updated. View unchanged.'));return;
      }
      const lat=Math.max(-74,Math.min(74,latitude));
      apply({cameraLatitude:lat,cameraLongitude:longitude});
      // Repeated Locate must recenter even if the browser reports the same coordinates.
      earthLab.set({yaw:(longitude-90)*Math.PI/180,pitch:-lat*Math.PI/180});
      if(manual){apply({earthRotate:false});reflect('earthRotate',false);}
      locationNote(lat!==latitude?tr('高纬位置已按镜头范围居中。','View limited to the polar camera range.'):tr('已定位到设备附近','Centered near your location'));
    },fail,{enableHighAccuracy:false,timeout:10000,maximumAge:60000});}catch{fail();}
  }
  $('locateMe').onclick=()=>locate(true);
  $('space').addEventListener('pointerdown',cancelLocation);
  $('space').addEventListener('wheel',cancelLocation,{passive:true});
  apply({...store,surfaceDetail:false,signalCaptureVisible:false,lightningEnabled:false,poiWebcams:false,aircraftShow:false,auroraAudioReactive:false,milkyWayBrightness:0});
  if(store.useDeviceLocation&&navigator.permissions?.query){
    const initial=locationRequest;
    navigator.permissions.query({name:'geolocation'}).then(p=>{
      p.onchange=()=>{if(p.state!=='granted'){cancelLocation();setLocalZone('');}};
      if(p.state==='granted'&&locationRequest===initial&&store.useDeviceLocation)earthReady.then(()=>{if(locationRequest===initial&&store.useDeviceLocation)locate(false)}).catch(()=>{});
      else if(p.state==='prompt'&&locationRequest===initial)earthReady.then(()=>{if(locationRequest===initial)locationNote(tr('点击定位图标，可将视角移到你的位置。','Use the location icon to center on your position.'))}).catch(()=>{});
    }).catch(()=>{});
  }
})();
