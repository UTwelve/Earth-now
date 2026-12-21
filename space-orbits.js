// Earth Now · CelesTrak public GP samples + satellite.js 6.0.1 (MIT; see space-satellite-LICENSE.md).
// Geocentric coordinates match the renderer's 6371 km sphere, not WGS-84 terrain heights.
(function(root){
  'use strict';
  const sat=root.satellite, R=6371, DAY=86400000;
  const options={spaceSatellites:false,spaceWeather:true,spaceNavigation:true,spaceScience:true,spaceStarlink:false,spaceTracks:true};
  const groups=[['weather','spaceWeather','气象','Weather',24],['science','spaceScience','科学','Science',24],['gnss','spaceNavigation','导航','Navigation',32],['starlink','spaceStarlink','星链','Starlink',48]]
    .map(([id,key,zh,en,limit])=>({id,key,zh,en,limit,objects:[],next:0,origin:'missing',controller:null,error:null}));
  let paused=false,timer=0,last=-Infinity,points=[],track=null;
  const enabled=g=>options.spaceSatellites&&options[g.key];
  function validLine(s,n){
    if(!s||s.length!==69||!s.startsWith(n+' ')||!/^\d$/.test(s[68]))return false;
    let sum=0;for(let i=0;i<68;i++)sum+=s[i]==='-'?1:(Number(s[i])||0);
    return sum%10===Number(s[68]);
  }
  function parse(g,text){
    if(typeof text!=='string'||text.length>5000000)throw Error('TLE size');
    const rows=text.trim().split(/\r?\n/),count=rows.length/3,valid=[],seen=new Set();
    if(!Number.isInteger(count)||count<g.limit/2)throw Error('Incomplete TLE');
    for(let i=0;i<rows.length;i+=3){
      const name=rows[i].trim(),a=rows[i+1],b=rows[i+2],id=a.slice(2,7);
      if(!name||name.length>80||/[<>\x00-\x1f]/.test(name)||!validLine(a,1)||!validLine(b,2)||id!==b.slice(2,7)||!/^\d{5}$/.test(id)||seen.has(id))continue;
      seen.add(id);valid.push({id,name,a,b});
    }
    if(valid.length<count*.8)throw Error('Invalid TLE checksums or IDs');
    // Even sampling bounds propagation cost, especially for the 10k+ Starlink group.
    const objects=[],size=Math.min(g.limit,valid.length);
    for(let i=0;i<size;i++){
      const {id,name,a,b}=valid[Math.floor(i*valid.length/size)];
      try{
        const rec=sat.twoline2satrec(a,b),epoch=(rec.jdsatepoch-2440587.5)*DAY;
        if(!Number.isFinite(epoch)||!(rec.ecco>=0&&rec.ecco<1)||!(rec.no>0&&rec.no<.09)||rec.error)continue;
        objects.push({id,name,epoch,rec});
      }catch{} // Corrupt objects do not prevent propagating other valid elements.
    }
    if(objects.length<size*.75)throw Error('Unusable orbit elements');
    return objects;
  }
  function median(objects){return objects.map(o=>o.epoch).sort((a,b)=>a-b)[objects.length>>1]||0;}
  function invalidate(){last=-Infinity;track=null;points=[];}
  async function refresh(g){
    const controller=g.controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),25000);
    try{
      const response=await fetch(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${g.id}&FORMAT=tle`,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if(!response.ok||Number(response.headers.get('content-length'))>5000000)throw Error('GP HTTP '+response.status);
      const objects=parse(g,await response.text());
      if(g.controller!==controller||controller.signal.aborted||!enabled(g)||paused)return;
      if(median(objects)<median(g.objects)||median(objects)>Date.now()+DAY)throw Error('GP batch out of sequence');
      g.objects=objects;g.origin='online';g.updated=Date.now();g.error=null;invalidate();
    }catch(e){if(g.controller===controller)g.error=controller.signal.aborted?'timeout':String(e.message||e);}
    finally{clearTimeout(timeout);if(g.controller===controller){g.controller=null;schedule();}}
  }
  function schedule(){
    const samples=root.SpaceSamples;
    clearTimeout(timer);let next=Infinity;const now=Date.now();
    for(const g of groups){
      if(paused||!enabled(g)){
        if(g.controller){g.controller.abort();g.controller=null;g.next=now+60000;}
        continue;
      }
      if(!g.objects.length&&samples?.[g.id]&&sat){
        try{g.objects=parse(g,samples[g.id].tle);g.origin='bundled';g.updated=Date.parse(samples[g.id].downloaded);}catch(e){g.error=e.message;}
      }
      if(!sat){g.error='satellite.js unavailable';continue;}
      if(!g.controller&&now>=g.next){g.next=now+2*3600000;void refresh(g);}
      if(!g.controller)next=Math.min(next,g.next);
    }
    if(Number.isFinite(next))timer=setTimeout(schedule,Math.max(1000,next-now));
  }
  function position(o,at,gmst){
    const p=sat.propagate(o.rec,new Date(at))?.position;if(!p)return null;
    const {x,y,z}=sat.eciToEcf(p,gmst),r=Math.hypot(x,y,z);
    if(!Number.isFinite(r)||r<R+80||r>500000)return null;
    return {lon:Math.atan2(y,x)*180/Math.PI,lat:Math.asin(z/r)*180/Math.PI,altitudeKm:r-R};
  }
  function current(now=Date.now()){
    if(!options.spaceSatellites||paused||!sat)return [];
    if(now>=last&&now-last<1000)return points;
    const gmst=sat.gstime(new Date(now)),used=new Set(),out=[];
    for(const g of groups){if(!enabled(g))continue;
      for(const o of g.objects){
        // Do not present a decayed orbit, future element or a weeks-old estimate as current.
        const age=now-o.epoch;if(age>14*DAY||age< -DAY||used.has(o.id))continue;
        const pos=position(o,now,gmst);if(!pos)continue;
        used.add(o.id);const stale=age>3*DAY,stamp=new Date(o.epoch).toISOString().slice(0,16).replace('T',' ')+'Z';
        const desc=`${Math.round(pos.altitudeKm)} km · SGP4 · TLE ${stamp}`;
        out.push({...pos,id:o.id,title:o.name,titleEn:o.name,positionTime:now,source:g.id,epoch:o.epoch,
          subtitle:`${g.zh} · ${stale?'旧轨道估算 · ':''}${desc}`,subtitleEn:`${g.en} · ${stale?'Stale estimate · ':''}${desc}`});
      }
    }
    last=now;points=out;return points;
  }
  function draw(ctx,project,width,height,now=Date.now(),selection=null){
    const id=selection?.startsWith('satellites:')?selection.slice(11):null;
    if(!id||!options.spaceTracks||!options.spaceSatellites||paused){track=null;return;}
    const point=current(now).find(p=>p.id===id);
    if(!point){track=null;return;}
    if(track?.id!==id||now<track.at||now-track.at>=30000){
      const object=groups.find(g=>g.id===point.source)?.objects.find(o=>o.id===id);
      if(!object){track=null;return;}
      // One orbital revolution at the current Earth orientation, only for this selection.
      const period=2*Math.PI/object.rec.no*60000,gmst=sat.gstime(new Date(now)),path=[];
      for(let j=0;j<=96;j++)path.push(position(object,now+(j/96-.5)*period,gmst));
      track={id,at:now,path};
    }
    ctx.save();ctx.lineWidth=1;ctx.strokeStyle='rgba(131,220,255,.55)';ctx.beginPath();
    let prev=null;
    for(const p of track.path){
      const xy=p&&project(p.lon,p.lat,1+p.altitudeKm/R,true);
      if(xy){if(prev&&Math.hypot(xy[0]-prev[0],xy[1]-prev[1])<Math.max(width,height)*.4)ctx.lineTo(...xy);else ctx.moveTo(...xy);}
      prev=xy;
    }
    ctx.stroke();ctx.restore();
  }
  function apply(props){let changed=false;
    for(const k of Object.keys(options)){const v=props?.[k]?.value;if(typeof v==='boolean'&&options[k]!==v){options[k]=v;changed=true;}}
    if(changed){invalidate();schedule();}
  }
  function setPaused(value){if(paused!==!!value){paused=!!value;invalidate();schedule();}}
  const diagnostics=()=>({options:{...options},paused,points:points.length,tracks:track?1:0,trackId:track?.id??null,groups:groups.map(g=>({id:g.id,enabled:enabled(g),origin:g.origin,updated:g.updated,epoch:median(g.objects),count:g.objects.length,visibleCandidates:points.filter(p=>p.source===g.id).length,pending:!!g.controller,error:g.error,next:g.next}))});
  root.SpaceOrbits=Object.freeze({apply,points:current,draw,setPaused,diagnostics});
})(window);
