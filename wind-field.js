'use strict';
(() => {
  const grid = {width:360,height:180,lon0:-179.5,lat0:89.5,dx:1,dy:1};
  let mode = 'off', paused = false, current = null, job = null, timer, next = 0, error = '';
  const hour = 3600000;

  // Average 4x4 quarter-degree cells, including half weights on shared edges.
  function reduceWind({values,width,height,firstLon,firstLat,lastLon,lastLat,dx,dy,scanMode}) {
    if (width!==1440 || height!==721 || Math.abs(firstLon)!==180 || lastLon!==179.75 || firstLat!==90 || lastLat!==-90 ||
        dx!==.25 || dy!==.25 || scanMode!==0 || values.length!==1440*721) throw Error('Unexpected IFS wind grid');
    const field = new Float32Array(360*180);
    for (let y=0;y<180;y++) for (let x=0;x<360;x++) {
      let sum=0;
      for (let r=0;r<=4;r++) {
        const k=(4*y+r)*1440+4*x;
        sum+=(r===0||r===4?.5:1)*(.5*values[k]+values[k+1]+values[k+2]+values[k+3]+.5*values[k+(x===359?-1436:4)]);
      }
      field[y*360+x]=sum/16;
    }
    return field;
  }

  // Runs only in the decoder worker. Both records must belong to a single run and valid hour.
  async function downloadWind(now) {
    const hour=3600000, valid=Math.floor(now/(3*hour))*3*hour;
    const first=Math.floor((now-8*hour)/(12*hour))*12*hour;
    const opts={cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(55000)};
    for (const run of [first,first-12*hour]) {
      const iso=new Date(run).toISOString(), day=iso.slice(0,10).replaceAll('-',''), cycle=iso.slice(11,13), step=(valid-run)/hour;
      const url=`https://data.ecmwf.int/forecasts/${day}/${cycle}z/ifs/0p25/oper/${day}${cycle}0000-${step}h-oper-fc`;
      const index=await fetch(url+'.index',opts);
      if (index.status===404) continue;
      if (!index.ok) throw Error('IFS wind index HTTP '+index.status);
      const text=await index.text();
      if (text.length>500000) throw Error('Oversized wind index');
      const records=text.trim().split(/\r?\n/).map(line=>JSON.parse(line));
      const result={runUTC:iso,time:new Date(valid).toISOString(),online:true};
      for (const param of ['10u','10v']) {
        const rows=records.filter(r=>r.param===param && r.levtype==='sfc' && r.type==='fc' && r.stream==='oper');
        const {date,time,step:lead,_offset:start,_length:size}=rows[0]||{}, end=start+size-1;
        if (rows.length!==1 || String(date)!==day || String(time)!==cycle+'00' || Number(lead)!==step ||
            !Number.isSafeInteger(start) || start<0 || !Number.isSafeInteger(size) || size<200 || size>4000000 || !Number.isSafeInteger(end)) throw Error('Bad wind index: '+param);
        const res=await fetch(url+'.grib2?field='+param,{...opts,headers:{Range:`bytes=${start}-${end}`}});
        if (res.status!==206 || !res.headers.get('Content-Range')?.startsWith(`bytes ${start}-${end}/`)) {
          await res.body?.cancel(); throw Error('Bad wind range: '+param);
        }
        const raw=await res.arrayBuffer();
        if (raw.byteLength!==size) throw Error('Truncated wind field');
        const data=await EarthIfsDecode.decodeWind(raw);
        if (data.param!==param || data.units!=='m s^-1' || data.runUTC!==iso || data.validUTC!==result.time) throw Error('Inconsistent wind fields');
        result[param[2]]=reduceWind(data);
      }
      return result;
    }
    throw Error('IFS wind forecast unavailable');
  }

  function field() {
    if (current) return current;
    const sample=window.EarthWindSample;
    if (!sample) return null;
    const data=atob(sample.uv), n=grid.width*grid.height;
    if (data.length!==4*n) return null;
    const u=new Float32Array(n), v=new Float32Array(n);
    function value(i) { return ((data.charCodeAt(i+1)<<24 | data.charCodeAt(i)<<16)>>16)/100; }
    for (let i=0;i<n;i++) { u[i]=value(4*i); v[i]=value(4*i+2); }
    current={...grid,time:sample.time,runUTC:sample.runUTC,online:false,u,v};
    return current;
  }

  function schedule() {
    clearTimeout(timer);
    if (paused || mode==='off') {
      if (job) { job.done();clearTimeout(job.timeout); job.worker.terminate(); job=null; }
      return;
    }
    if (job) return;
    const now=Date.now();
    if (now<next) { timer=setTimeout(schedule,Math.min(next-now,3*hour)); return; }
    const request=job={done:window.earthDownload('wind')};
    function finish(result,reason) {
      if (job!==request) return;
      job.done();clearTimeout(job.timeout); job.worker?.terminate(); job=null;
      error=reason || '';
      if (result && (!current || result.time>=current.time)) { current={...grid,...result}; particles.length=0; }
      next=Date.now()+(error?hour:3*hour);
      schedule();
    }
    try {
      field();
      const src=[window.EarthIfsDecode.workerSource,reduceWind.toString(),downloadWind.toString(),
        'onmessage=({data})=>downloadWind(data).then(r=>postMessage({result:r},[r.u.buffer,r.v.buffer]),e=>postMessage({error:String(e)}));'].join('\n');
      const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
      try { job.worker=new Worker(url); } finally { URL.revokeObjectURL(url); }
      job.timeout=setTimeout(()=>finish(null,'Wind update timed out'),60000);
      job.worker.onerror=e=>finish(null,e.message||'Wind worker unavailable');
      job.worker.onmessage=({data})=>finish(data.result,data.error);
      job.worker.postMessage(now);
    } catch (e) { finish(null,String(e)); }
  }

  const particles=[];
  const settings={windParticleSpeed:1,windParticleLength:20,windParticleOpacity:.95,windParticleDensity:1,windParticleWidth:1.4};
  const range={windParticleSpeed:[.1,4],windParticleLength:[4,64],windParticleOpacity:[0,1],windParticleDensity:[.25,2],windParticleWidth:[.5,4]};
  let last=0, drawn=0;
  const wrap=x=>(x+540)%360-180;
  function seed(p) {
    p.lon=Math.random()*360-180; p.lat=Math.asin(Math.random()*2-1)*180/Math.PI;
    p.life=3+Math.random()*6;
  }
  function draw(ctx,project,width,height,now) {
    if (paused || (mode!=='particles' && mode!=='both')) return;
    const g=field(); if (!g) return;
    const dt=last?Math.min(.1,Math.max(0,(now-last)/1000)):0;
    last=now; drawn=0;
    if(!settings.windParticleOpacity)return;
    const count=Math.round(settings.windParticleDensity*Math.min(1450,Math.max(450,Math.round(width*height/1750))));
    if(particles.length>count)particles.length=count;
    while (particles.length<count) { const p={}; seed(p); particles.push(p); }
    ctx.save();ctx.lineCap='round';ctx.lineWidth=settings.windParticleWidth;ctx.globalAlpha*=settings.windParticleOpacity;
    for (let i=0;i<count;i++) {
      const p=particles[i];
      if ((p.life-=dt)<=0 || Math.abs(p.lat)>89) seed(p);
      const x=(p.lon-g.lon0+360)%360, y=Math.max(0,Math.min(178.99999,g.lat0-p.lat));
      const a=Math.floor(y)*360+Math.floor(x), b=a+(a%360===359?-359:1), fx=x%1, fy=y%1;
      const blend=f=>(f[a]*(1-fx)+f[b]*fx)*(1-fy)+(f[a+360]*(1-fx)+f[b+360]*fx)*fy;
      // Accelerated display: one real second represents six forecast hours of displacement.
      const vx=blend(g.u)*21600/111195/Math.max(.06,Math.cos(p.lat*Math.PI/180)), vy=blend(g.v)*21600/111195;
      const step=dt*settings.windParticleSpeed;
      p.lon=wrap(p.lon+vx*step); p.lat+=vy*step;
      if (Math.abs(p.lat)>89) continue;
      const tip=project(p.lon,p.lat);
      if (!tip || tip[0]<0 || tip[0]>width || tip[1]<0 || tip[1]>height) continue;
      // Project a short upstream probe; keep a readable screen-space trail at globe scale.
      const tail=project(wrap(p.lon-vx*.25),p.lat-vy*.25);
      if(!tail)continue;
      const dx=tail[0]-tip[0],dy=tail[1]-tip[1],dist=Math.hypot(dx,dy);
      if(dist<.025||dist>Math.max(width,height)*.3)continue;
      const len=settings.windParticleLength*Math.min(1,.38+dist*.24);
      // Bound the extrapolation by a second visible surface sample at grazing angles.
      const span=Math.min(2.5,.25*len/dist),lat=p.lat-vy*span;
      if(Math.abs(lat)>=90)continue;
      const anchor=project(wrap(p.lon-vx*span),lat);
      if(!anchor)continue;
      const ax=anchor[0]-tip[0],ay=anchor[1]-tip[1];
      const trim=Math.min(1,len/Math.max(.01,Math.hypot(ax,ay)));
      const tx=tip[0]+ax*trim,ty=tip[1]+ay*trim;
      const gradient=ctx.createLinearGradient(tx,ty,tip[0],tip[1]);
      gradient.addColorStop(0,'rgba(164,240,255,0)');
      gradient.addColorStop(.62,'rgba(164,240,255,.38)');
      gradient.addColorStop(1,'#c4f8ff');
      ctx.strokeStyle=gradient;ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(tip[0],tip[1]);ctx.stroke();drawn++;
    }
    ctx.restore();
  }
  function apply(props) {
    for(const key of Object.keys(settings)){
      const n=props?.[key]?.value,[lo,hi]=range[key];
      if(Number.isFinite(n))settings[key]=Math.max(lo,Math.min(hi,n));
    }
    const value=props?.windMode?.value;
    if (value===mode || !['off','particles','flow','both'].includes(value)) return;
    mode=value; last=0; drawn=0; schedule();
  }
  function setPaused(value) {
    if (paused===!!value) return;
    paused=!!value; last=0; drawn=0; schedule();
  }
  window.EarthWind=Object.freeze({apply,setPaused,field,draw,status:()=>({mode,paused,drawn,settings:{...settings},loading:!!job,error,next,time:current?.time,online:!!current?.online})});
})();
