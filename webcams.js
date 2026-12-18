// The user-owned catalogue is loaded as data, never as JavaScript.
(function(root){
  'use strict';
  const sources=new Map([['skyline','webcamSkyline'],['hko','webcamHko'],['custom','webcamCustom']]);
  const label=v=>typeof v==='string'&&v.trim()&&v.length<=120&&!/[<>\x00-\x1f]/.test(v)?v.trim():'';
  function decode(row){
    if(!row||typeof row!=='object'||Array.isArray(row))return null;
    const {lat,lon,tier,camera}=row,source=sources.get(row.source);
    const city=label(row.city),title=label(row.title),titleEn=label(row.titleEn)||title;
    if(!source||!['major','city','popular'].includes(tier)||(!city&&tier!=='popular')||!title||
       !Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180||
       (row.enabled!==undefined&&typeof row.enabled!=='boolean'))return null;
    const point={lat,lon,tier,source,city,title,titleEn};
    if(row.source==='skyline'){
      if(!Number.isSafeInteger(camera)||camera<=0)return null;
      return {...point,id:'sky-'+camera,number:camera};
    }
    if(row.source==='hko'){
      if(typeof camera!=='string'||!/^[a-z0-9]{2,8}$/i.test(camera))return null;
      const code=camera.toUpperCase();return {...point,id:'hko-'+code,code};
    }
    if(typeof camera!=='string'||!/^[-_a-z0-9]{1,64}$/i.test(camera)||typeof row.url!=='string'||row.url.length>2048)return null;
    try{
      const url=new URL(row.url);
      if(url.protocol!=='https:'||url.username||url.password)return null;
      return {...point,id:'custom-'+camera,url:url.href,credit:label(row.credit)};
    }catch{return null;}
  }
  function parse(data){
    const {maxVisible=18,maxPerCity=2,cameras}=data||{};
    if(!Array.isArray(cameras)||![maxVisible,maxPerCity].every(n=>Number.isInteger(n)&&n>=1&&n<=256))throw Error('Expected cameras[] and limits 1–256');
    const ids=new Set(),points=[],invalid=[];
    cameras.forEach((row,i)=>{
      if(row?.enabled===false)return;
      const p=decode(row);
      if(!p||ids.has(p.id)){invalid.push(i+1);return;}
      ids.add(p.id);points.push(p);
    });
    if(!points.length&&invalid.length)throw Error('No valid entries');
    return {points,maxVisible,maxPerCity,invalid};
  }
  // Filtering and screen collisions happen before taking a seat. Only accepted markers count.
  function choose(candidates,limits,accept){
    const cities=new Map(),popular=[],used=new Map();let total=0;
    for(const item of candidates){
      const {tier,city}=item.point;
      if(tier==='popular'){popular.push(item);continue;}
      if(!cities.has(city))cities.set(city,{major:[],city:[]});
      cities.get(city)[tier].push(item);
    }
    const take=item=>{
      const city=item.point.city,n=used.get(city)||0;
      if(total>=limits.maxVisible||(city&&n>=limits.maxPerCity)||!accept(item))return false;
      if(city)used.set(city,n+1);total++;return true;
    };
    const one=queue=>{while(queue.length)if(take(queue.shift()))return true;return false;};
    for(const g of cities.values()){if(total>=limits.maxVisible)return;one(g.major);}
    for(const g of cities.values())g.queue=g.major.concat(g.city);
    // Every city gets a chance at its first visible site before anyone gets a second.
    for(let round=0;round<limits.maxPerCity;round++){
      let remaining=false;
      for(const [city,g] of cities){
        if(total>=limits.maxVisible)return;
        if((used.get(city)||0)===round)one(g.queue);
        if(g.queue.length)remaining=true;
      }
      if(!remaining)break;
    }
    for(const item of popular){if(total>=limits.maxVisible)break;take(item);}
  }
  let catalog=parse({cameras:[]}),request=0;
  async function reload(){
    const id=++request;
    try{
      const r=await fetch('webcams.json',{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);
      const data=parse(JSON.parse((await r.text()).replace(/^\uFEFF/,'')));
      if(id!==request)return false;
      catalog=data;
      if(data.invalid.length){console.warn('webcams.json invalid or duplicate entries:',data.invalid);root.EarthEventFeed?.push(`摄像头清单：跳过 ${data.invalid.length} 个无效或重复项`,`Webcam list: skipped ${data.invalid.length} invalid or duplicate entries`);}
      root.dispatchEvent(new Event('earth-webcams-loaded'));return true;
    }catch(e){
      if(id===request){console.warn('webcams.json',e.message);root.EarthEventFeed?.push('摄像头清单读取失败，请检查 webcams.json','Cannot load webcam list. Check webcams.json.');}
      return false;
    }
  }
  root.EarthCameraList={parse,choose,reload,get current(){return catalog;}};
})(window);
