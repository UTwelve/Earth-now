/* JMA B13/TBB grayscale display tiles. Independent implementation; no temperature inversion. */
'use strict';
(() => {
 const ROOT = 'https://www.jma.go.jp/bosai/himawari/data/satimg/';
 const localError = window.earthI18n?.localError || ((Type, zh) => new Type(zh));
 const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
 const mercatorY = lat => (1 - Math.asinh(Math.tan(clamp(lat, -85.05112878, 85.05112878) * Math.PI / 180)) / Math.PI) / 2;
 const latitude = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;
 function timestamp(s) {
  if (!/^\d{14}$/.test(s || '')) return NaN;
  const value = s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)+'T'+s.slice(8,10)+':'+s.slice(10,12)+':'+s.slice(12,14)+'Z';
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().replace(/\D/g,'').slice(0,14) === s ? ms : NaN;
 }
 function parseTimes(text, now = Date.now()) {
  const rows = JSON.parse(text);
  if (!Array.isArray(rows)) throw localError(Error,'JMA时次索引不是数组','JMA time index is not an array');
  const valid = rows.filter(r => r.basetime === r.validtime && Number.isFinite(timestamp(r.validtime)) && timestamp(r.validtime) <= now + 300000 && now - timestamp(r.validtime) < 10800000).sort((a,b) => b.validtime.localeCompare(a.validtime));
  if (!valid.length) throw localError(Error,'JMA未列出三小时内的明确实况产品时次','JMA lists no explicit observation product time within three hours');
  const r = valid[0];
  return { records: { 'himawari-ir': { id:'himawari-ir', observedAt:new Date(timestamp(r.validtime)).toISOString(), basetime:r.basetime, validtime:r.validtime, retrievedAt:new Date(now).toISOString(), layer:'JMA B13/TBB grayscale', matrix:'WebMercator XYZ 256', timeMeaning:'官方产品名义时次，不是逐像素观测时间' } }, errors:{} };
 }
 function specs(record, task) {
  const z = clamp(task.level + 1, 3, 5), n = 2 ** z, r = task.rect;
  const x0 = Math.floor((r[0]+180)/360*n-.5/256), x1 = Math.floor((r[2]+180)/360*n+.5/256);
  const y0 = clamp(Math.floor(mercatorY(r[3])*n-.5/256),0,n-1), y1 = clamp(Math.floor(mercatorY(r[1])*n+.5/256),0,n-1);
  const result = [];
  for (let y=y0;y<=y1;y++) for(let rawX=x0;rawX<=x1;rawX++) {const x=((rawX%n)+n)%n;if(result.some(p=>p.x===x&&p.y===y))continue;result.push({ key:['jma-b13-gray-v021',record.observedAt,z,x,y].join('|'), url:ROOT+record.basetime+'/fd/'+record.validtime+'/B13/TBB/'+z+'/'+x+'/'+y+'.jpg', rect:[x/n*360-180,latitude((y+1)/n),(x+1)/n*360-180,latitude(y/n)], size:256, level:z, x, y, projection:'EPSG:3857', providerId:'himawari-ir', observedAt:record.observedAt });}
  return result;
 }
 async function raster(input, target, size, beforeHeavy = null) {
  const decoded = new Map(), discardedWhitePartKeys = [];
  for (const part of input.parts) {
   const url = URL.createObjectURL(part.blob);
   try {
    const image = new Image(); image.src=url; await image.decode();
    if(beforeHeavy)await beforeHeavy();
    if(image.width!==256 || image.height!==256) throw localError(Error,'JMA瓦片尺寸异常','Unexpected JMA tile size');
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,256,256).data;
    // Reject pseudo-colour at source resolution BEFORE resampling; do not silently desaturate.
    for(let i=0;i<pixels.length;i+=4) if(Math.max(pixels[i],pixels[i+1],pixels[i+2])-Math.min(pixels[i],pixels[i+1],pixels[i+2])>2) throw localError(Error,'JMA B13源不再是灰度，拒绝当作红外强度','JMA B13 source is no longer grayscale; refusing to use it as infrared intensity');
    // A full-white JPEG can be an out-of-domain placeholder. Treat the entire
    // ambiguous tile as unknown, not as clear sky; individual cold white pixels remain valid.
    let allWhite=true;for(let i=0;i<pixels.length;i+=4) if(pixels[i]!==255 || pixels[i+1]!==255 || pixels[i+2]!==255){allWhite=false;break;}
    if (!allWhite) decoded.set(part.x+','+part.y,pixels); else discardedWhitePartKeys.push(part.key);
   } finally {URL.revokeObjectURL(url);}
  }
  if(beforeHeavy)await beforeHeavy();
  const z=input.parts[0].level,n=2**z, out=new Uint8ClampedArray(size*size*4);
  // Pixel-centre inverse Mercator; bilinear interpolation across source tile boundaries.
  for(let y=0;y<size;y++) {
   const lat=target[3]-(y+.5)/size*(target[3]-target[1]),py=mercatorY(lat)*n*256-.5, y0=Math.floor(py),fy=py-y0;
   for(let x=0;x<size;x++) {
    const lon=target[0]+(x+.5)/size*(target[2]-target[0]),px=(lon+180)/360*n*256-.5,x0=Math.floor(px),fx=px-x0;
    let sum=0,w=0;
    for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++) {
     const xx=(((x0+dx)%(n*256))+n*256)%(n*256),yy=clamp(y0+dy,0,n*256-1),d=decoded.get(Math.floor(xx/256)+','+Math.floor(yy/256));
     const q=(dx?fx:1-fx)*(dy?fy:1-fy);if(!d || q===0)continue;
     sum+=d[((yy%256)*256+xx%256)*4]*q;w+=q;
    }
    const i=(y*size+x)*4;
    if(w>.999) {out[i]=out[i+1]=out[i+2]=Math.round(sum/w);out[i+3]=255;}
   }
  }
  return {data:out,width:size,height:size,discardedWhitePartKeys};
 }
 window.earthJmaIR=Object.freeze({ROOT,timeURL:ROOT+'targetTimes_fd.json',timestamp,parseTimes,specs,raster,mercatorY,latitude});
})();
