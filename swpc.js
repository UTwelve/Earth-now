// NOAA SWPC OVATION: integer-degree grid, west -180, row 0 north. Forecast, not imagery.
(function(root){
 const {bytes,...sample}=root.SWPCSample;
 let field={...sample,grid:Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)),source:'snapshot'},enabled=false,paused=false,timer,job;
 const date=t=>Date.parse(t.endsWith('Z')?t:t+'Z');
 function decode(a){
  const grid=new Uint8Array(65160),seen=new Uint8Array(grid.length);
  if(a.coordinates?.length!==grid.length||!Number.isFinite(date(a['Forecast Time']))||!Number.isFinite(date(a['Observation Time'])))throw Error('OVATION format');
  for(const [x,y,p] of a.coordinates){
   const i=(90-y)*360+(x+180)%360;
   if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>359||Math.abs(y)>90||seen[i]||!Number.isFinite(p)||p<0||p>100)throw Error('OVATION cell');
   seen[i]=1;grid[i]=Math.round(p*255/100);
  }
  return {time:a['Forecast Time'],observation:a['Observation Time'],grid,source:'network'};
 }
 const base='https://services.swpc.noaa.gov/';
 const products=[['products/noaa-planetary-k-index.json','Kp','kp',0,9],['json/rtsw/rtsw_wind_1m.json','proton_speed','speed',0,5000],['json/rtsw/rtsw_mag_1m.json','bz_gsm','bz',-500,500]];
 async function update(){
  if(!enabled||paused||job)return;
  const ctrl=job=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),30000);
  const get=async path=>{const r=await fetch(base+path,{signal:ctrl.signal,credentials:'omit'});if(!r.ok)throw Error(String(r.status));return r.json()};
  const results=await Promise.allSettled([get('json/ovation_aurora_latest.json').then(decode),...products.map(async ([path,key,k,min,max])=>{
   const rows=await get(path),last=rows.filter(x=>x.active!==false&&Number.isFinite(x[key])&&x[key]>=min&&x[key]<=max&&Number.isFinite(date(x.time_tag))).sort((a,b)=>date(b.time_tag)-date(a.time_tag))[0];
   if(!last)throw Error(key);return {[k]:last[key],[k+'Time']:new Date(date(last.time_tag)).toISOString()};
  })]);clearTimeout(timeout);if(job!==ctrl)return;job=null;
  for(const r of results)if(r.status==='fulfilled'){
   const stamp=Object.keys(r.value).find(k=>k==='time'||k.endsWith('Time'));
   if(date(r.value[stamp])>=date(field[stamp]))field={...field,...r.value};
  }
  field.failures=results.filter(r=>r.status==='rejected').length;
  timer=setTimeout(update,600000);
 }
 function set(on,hold){if(enabled===on&&paused===hold)return;enabled=on;paused=hold;clearTimeout(timer);job?.abort();job=null;update();}
 function status(){const {grid,...info}=field;return {...info,enabled,paused,stale:Date.now()-date(field.time)>3*3600000};}
 root.EarthSWPC={set,status,field:()=>enabled?field:null,decode};
})(window);
