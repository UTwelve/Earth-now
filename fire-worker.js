'use strict';
// Read only the attribute table in the public FIRMS 24-hour shapefile. No files are extracted to disk.
async function readDetections(buffer, now) {
  const bytes=new Uint8Array(buffer), view=new DataView(buffer), text=new TextDecoder('ascii');
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  let offset=0,table;
  for(let i=0;i<12&&offset+30<bytes.length&&u32(offset)===0x04034b50;i++){
    if(u16(offset+6)&9)throw Error('Unsupported ZIP record');
    const n=u16(offset+26),start=offset+30+n+u16(offset+28),end=start+u32(offset+18);
    if(end>bytes.length||end<=offset)throw Error('Invalid FIRMS ZIP length');
    const name=text.decode(bytes.subarray(offset+30,offset+30+n));
    if(name==='J1_VIIRS_C2_Global_24h.dbf'){
      const size=u32(offset+22);if(size<65||size>96000000||u16(offset+8)!==8)throw Error('Invalid fire table');
      const reader=new Blob([bytes.subarray(start,end)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      table=new Uint8Array(size);let at=0;
      while(true){const {value,done}=await reader.read();if(done)break;table.set(value,at);at+=value.length;}
      if(at!==size)throw Error('Incomplete fire data');break;
    }
    offset=end;
  }
  if(!table)throw Error('Fire data missing');
  const db=new DataView(table.buffer),first=db.getUint16(8,true),width=db.getUint16(10,true),count=db.getUint32(4,true);
  if(first<65||first+width*count>table.length||count>400000)throw Error('Invalid DBF records');
  const fields=new Map();let pos=1;
  for(let i=32;i+32<=first;i+=32){const name=text.decode(table.subarray(i,i+11)).split('\0')[0],len=table[i+16];fields.set(name,[pos,pos+len]);pos+=len;}
  if(pos!==width)throw Error('Invalid fire row');
  const columns=['LONGITUDE','LATITUDE','ACQ_DATE','ACQ_TIME','FRP','CONFIDENCE'].map(k=>fields.get(k));
  if(columns.some(c=>!c))throw Error('Missing fire column');
  const hits=new Map();
  for(let i=0;i<count;i++){
    const start=first+i*width;if(table[start]===42)continue;
    const [x,y,date,utc,power,quality]=columns.map(([l,r])=>text.decode(table.subarray(start+l,start+r)).trim());
    if(!x||!y||!power||!/^\d{8}$/.test(date)||!/^\d{4}$/.test(utc)||/^(l|low)$/i.test(quality)||(/^\d+$/.test(quality)&&+quality<30))continue;
    const time=Date.parse(`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6)}T${utc.slice(0,2)}:${utc.slice(2)}:00Z`),lon=+x,lat=+y,frp=+power;
    if(![time,lon,lat,frp].every(Number.isFinite)||time<now-86400000||time>now+300000||Math.abs(lon)>180||Math.abs(lat)>90||frp<0)continue;
    const id=`firms:j1:${time}:${lon}:${lat}`;
    if(!hits.has(id)||hits.get(id).frp<frp)hits.set(id,{id,time,lon,lat,frp});
  }
  return [...hits.values()].sort((a,b)=>b.frp-a.frp||b.time-a.time).slice(0,1500).map(({frp,...p})=>({...p,title:'卫星火点',titleEn:'Satellite fire detection',subtitle:`火辐射功率 ${frp.toFixed(1)} MW · NASA FIRMS NOAA-20`,subtitleEn:`Fire radiative power ${frp.toFixed(1)} MW · NASA FIRMS NOAA-20`}));
}
self.onmessage=async()=>{
  try{
    const url='https://firms2.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/shapes/zips/J1_VIIRS_C2_Global_24h.zip';
    const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});
    if(!r.ok||+r.headers.get('content-length')>20000000)throw Error('FIRMS HTTP '+r.status);
    const buffer=await r.arrayBuffer();if(buffer.byteLength>20000000)throw Error('Fire file too large');
    self.postMessage({points:await readDetections(buffer,Date.now())});
  }catch(e){self.postMessage({error:String(e.message||e)})}
};
