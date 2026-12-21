// CAMS global forecast via Open-Meteo. Attribution, limits and sample provenance: aerosol-credits.json.
(function(root){
  'use strict';
  const width=48,height=24,N=width*height,HOUR=3600000,step=144;
  let enabled=false,paused=false,timer,job,nextTry=0,lastError=null,partial=null,nextBatch=0;
  let frames=root.EarthAerosolData || [],origin='bundled',selected=null,working=null;
  function choose(now){
    if(!frames.length&&root.EarthAerosolData)frames=root.EarthAerosolData;
    const row=frames.findLast(f=>f[0]<=now) || frames[0];
    if(row===selected)return;
    selected=row;
    working=row?{width,height,time:row[0],aod:Float32Array.from(row[1]),dust:Float32Array.from(row[2]),origin}:null;
  }
  function parse(rows,offset,output){
    if(!Array.isArray(rows)||rows.length!==step)throw Error('Incomplete CAMS batch');
    rows.forEach((r,j)=>{
      const i=offset+j,h=r.hourly,u=r.hourly_units;
      if(!Number.isFinite(r.latitude)||!Number.isFinite(r.longitude)||Math.abs(r.latitude-(86.25-Math.floor(i/width)*7.5))>.21||Math.abs(r.longitude-(-176.25+i%width*7.5))>.21||(r.location_id??0)!==j||r.utc_offset_seconds!==0||u?.time!=='unixtime'||u.aerosol_optical_depth!==''||u.dust!=='μg/m³')throw Error('Unexpected CAMS location or units');
      if(!Array.isArray(h?.time)||h.time.length!==48||h.aerosol_optical_depth?.length!==48||h.dust?.length!==48)throw Error('Invalid CAMS hourly axis');
      h.time.forEach((t,k)=>{
        const a=h.aerosol_optical_depth[k],d=h.dust[k];
        if(!Number.isSafeInteger(t)||t%3600!==0||t!==h.time[0]+3600*k||!Number.isFinite(a)||a<0||a>100||!Number.isFinite(d)||d<0||d>1e6)throw Error('Invalid CAMS forecast sample');
        if(i===0)output.push([t*1000,new Float32Array(N),new Float32Array(N)]);
        if(output[k][0]!==t*1000)throw Error('CAMS time mismatch');
        output[k][1][i]=a;output[k][2][i]=d;
      });
    });
  }
  function cancel(){
    clearTimeout(timer);
    if(job){clearTimeout(job.wait);job.controller.abort();job=null;}
  }
  function schedule(){
    clearTimeout(timer);
    if(!enabled||paused||job)return;
    const now=Date.now();choose(now);
    if(nextTry>now){timer=setTimeout(schedule,Math.min(nextTry-now,HOUR-now%HOUR+100));return;}
    const task=job={controller:new AbortController(),offset:0,data:[]};
    async function batch(){
      if(task!==job)return;
      const lat=[],lon=[];
      for(let i=task.offset;i<task.offset+step;i++){lat.push(86.25-Math.floor(i/width)*7.5);lon.push(-176.25+i%width*7.5);}
      const url=`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.join(',')}&longitude=${lon.join(',')}&hourly=aerosol_optical_depth,dust&domains=cams_global&forecast_days=2&timeformat=unixtime&cell_selection=nearest`;
      const timeout=setTimeout(()=>task.controller.abort(),30000);
      try{
        const r=await fetch(url,{signal:task.controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
        if(!r.ok)throw Error('Open-Meteo HTTP '+r.status);
        const rows=await r.json();if(job!==task)return;
        parse(rows,task.offset,task.data);task.offset+=step;
        // 144 locations/request, spaced out below the shared free 600 locations/minute budget.
        if(task.offset<N){task.wait=setTimeout(batch,21000);return;}
        const now=Date.now();
        if(!task.data.some(f=>f[0]===Math.floor(now/HOUR)*HOUR))throw Error('CAMS current hour missing');
        frames=task.data;origin='open-meteo';lastError=null;choose(now);nextTry=now+12*HOUR;
      }catch(e){
        if(job!==task)return;
        lastError=String(e.message||e);nextTry=Date.now()+6*HOUR;
      }finally{clearTimeout(timeout);}
      job=null;schedule();
    }
    batch();
  }
  root.EarthAerosol=Object.freeze({
    apply(props){const on=props?.aerosolEnabled?.value;if(typeof on!=='boolean'||on===enabled)return;enabled=on;if(!on)cancel();else schedule();},
    setPaused(value){if(paused===!!value)return;paused=!!value;if(paused)cancel();else schedule();},
    field:()=>enabled?working:null,
    diagnostics(){return {enabled,paused,width,height,origin,time:working?.time??null,stale:!working||Date.now()-working.time>=HOUR||Date.now()<working.time,lastError,nextTry,loading:!!job,received:job?.offset??0};}
  });
})(window);
