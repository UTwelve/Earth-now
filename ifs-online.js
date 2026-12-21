(function installIfsOnline(root) {
  'use strict';
  const source='https://data.ecmwf.int/forecasts/';
  const hour=3600000;
  // Self-contained Worker implementation; the decoder is injected separately by ifs-clouds.
  const localError=(Type,zh,en)=>root.earthI18n?.localError?root.earthI18n.localError(Type,zh,en):new Type(zh);
  const fields=Object.freeze(['lcc','mcc','hcc','tclw','tciw']);
  const coverFields=Object.freeze(['lcc','mcc','hcc']),waterFields=Object.freeze(['tclw','tciw']);
  const units=Object.freeze({lcc:'1',mcc:'1',hcc:'1',tclw:'kg m^-2',tciw:'kg m^-2'});
  const grid=Object.freeze({width:3600,height:1801,west:-180,east:179.9,north:90,south:-90,dx:.1,dy:.1,rowOrder:'north-to-south'});

  function candidates(now) {
    const first=Math.floor((now-7*hour)/(6*hour))*6*hour;
    const result=[];
    for(let cycle=0;cycle<3;cycle++){
      const run=first-cycle*6*hour,iso=new Date(run).toISOString();
      const day=iso.slice(0,10).replaceAll('-',''),cycleHour=iso.slice(11,13),step=Math.floor((now-run)/(3*hour))*3;
      for(const forecastHours of [step,step-3]){
        const url=`${source}${day}/${cycleHour}z/ifs/0p1/oper/${day}${cycleHour}0000-${forecastHours}h-oper-fc-sfc`;
        result.push({day,cycleHour,run,forecastHours,valid:run+forecastHours*hour,url});
      }
    }
    return result;
  }

  function cloudRanges(text,candidate,requested=fields) {
    if(!Array.isArray(requested)||!requested.length||new Set(requested).size!==requested.length||requested.some(param=>!fields.includes(param)))
      throw localError(Error,'IFS 请求字段列表无效','Invalid IFS requested field list');
    const records=text.trim().split(/\r?\n/).map(line=>JSON.parse(line));
    return requested.map(param=>{
      const matching=records.filter(record=>record.param===param&&record.levtype==='sfc'&&record.stream==='oper'&&record.type==='fc');
      if(matching.length!==1)throw localError(Error,`IFS 索引缺少唯一的 ${param} 字段`,`IFS index lacks a unique ${param} field`);
      const {date,time,step,_offset:offset,_length:length}=matching[0];
      if(String(date)!==candidate.day||Number(time)!==Number(candidate.cycleHour)*100||Number(step)!==candidate.forecastHours||
        !Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<100||length>12000000||!Number.isSafeInteger(offset+length))
        throw localError(Error,`IFS 索引中的 ${param} 时次或字节范围无效`,`IFS index has an invalid ${param} time or byte range`);
      return {param,offset,length};
    });
  }

  async function discover(now,current,signal) {
    let failed;
    for(const candidate of candidates(now)){
      signal?.throwIfAborted();
      if(current&&(candidate.run<current.run||candidate.valid<current.valid||(candidate.run===current.run&&candidate.valid===current.valid)))continue;
      // Unpublished indexes may return a 404 without CORS headers (reported as TypeError).
      let response;
      try{response=await fetch(candidate.url+'.index',{signal,cache:'no-store',credentials:'omit'});}
      catch(e){signal?.throwIfAborted();failed=e;continue;}
      if(response.status===404)continue;
      if(!response.ok)throw localError(Error,`IFS 索引 HTTP ${response.status}`,`IFS index HTTP ${response.status}`);
      const text=await response.text();
      if(text.length>500000)throw localError(Error,'IFS 索引过大','IFS index too large');
      // All five ranges must exist in one index before any field download starts.
      return {...candidate,ranges:cloudRanges(text,candidate),index:text,published:response.headers.get('Last-Modified')};
    }
    if(failed)throw failed;
    return null;
  }

  async function download(candidate,range,signal) {
    const end=range.offset+range.length-1,url=`${candidate.url}.grib2?field=${range.param}`;
    const response=await fetch(url,{signal,cache:'no-store',credentials:'omit',headers:{Range:`bytes=${range.offset}-${end}`}});
    const contentRange=response.headers.get('Content-Range');
    if(response.status!==206||!contentRange?.startsWith(`bytes ${range.offset}-${end}/`)){
      await response.body?.cancel();
      throw localError(Error,`IFS ${range.param} 字节范围响应无效（HTTP ${response.status}，收到 ${contentRange||'无 Content-Range'}）`,`Invalid IFS ${range.param} byte-range response`);
    }
    const data=await response.arrayBuffer();
    if(data.byteLength!==range.length)throw localError(Error,`IFS ${range.param} 字段长度不符`,`IFS ${range.param} field length mismatch`);
    return data;
  }

  async function decodeField(candidate,range,data){
    const decoded=await root.EarthIfsDecode.decode(data);
    if(decoded.param!==range.param||decoded.units!==units[range.param]||Date.parse(decoded.runUTC)!==candidate.run||decoded.forecastHours!==candidate.forecastHours||Date.parse(decoded.validUTC)!==candidate.valid)
      throw localError(Error,`IFS ${range.param} 字段身份、单位或时次不符`,`IFS ${range.param} identity, units or time mismatch`);
    return decoded;
  }

  function gridStart(decoded) {
    const {width,height,values,firstLon,firstLat,lastLon,lastLat,dx,dy,iScansNegatively,jScansPositively,jPointsAreConsecutive,alternativeRowScanning}=decoded;
    if(width!==grid.width||height!==grid.height||!values||values.length!==width*height||!Number.isFinite(firstLon)||!Number.isFinite(firstLat)||!Number.isFinite(dx)||!Number.isFinite(dy)||Math.abs(firstLat-90)>.001||Math.abs(dx-.1)>1e-6||Math.abs(dy-.1)>1e-6||
      (lastLat!==undefined&&(!Number.isFinite(lastLat)||Math.abs(lastLat+90)>.001))||
      (lastLon!==undefined&&(!Number.isFinite(lastLon)||Math.abs((((lastLon-firstLon-(width-1)*dx)%360)+540)%360-180)>.001))||
      iScansNegatively||jScansPositively||jPointsAreConsecutive||alternativeRowScanning)
      throw localError(Error,'IFS 预报网格或扫描顺序变化','IFS forecast grid or scan order changed');
    const shift=Math.round((grid.west-firstLon)/dx);
    if(!Number.isFinite(shift)||Math.abs(grid.west-firstLon-shift*dx)>.001)throw localError(Error,'IFS 起始经度未对齐','IFS start longitude is misaligned');
    return (shift%width+width)%width;
  }

  function writeLayer(pixels,channel,decoded) {
    // Legacy coverage API keeps its unsigned-byte RGBA mapping and small roundoff tolerance.
    if(!Number.isInteger(channel)||channel<0||channel>2||!(pixels instanceof Uint8Array)||pixels.length!==grid.width*grid.height*4)
      throw localError(Error,'IFS 云量输出缓冲无效','Invalid IFS coverage output buffer');
    if(decoded.param!==undefined&&decoded.param!==coverFields[channel])throw localError(Error,'IFS 云量通道身份不符','IFS cloud cover channel identity mismatch');
    if(decoded.units!==undefined&&decoded.units!=='1')throw localError(Error,'IFS 云量单位无效','Invalid IFS cloud cover units');
    const start=gridStart(decoded),{width,height,values}=decoded;
    for(let y=0;y<height;y++){
      let col=start;
      for(let x=0;x<width;x++){
        const value=values[y*width+col];
        if(!(value>=-.001&&value<=1.001))throw localError(Error,'IFS 云覆盖率超范围或缺测','IFS cloud cover out of range or missing');
        pixels[(y*width+x)*4+channel]=Math.round(Math.max(0,Math.min(1,value))*255);
        if(++col===width)col=0;
      }
    }
  }

  function writeWater(water,channel,decoded) {
    if(!Number.isInteger(channel)||channel<0||channel>1||!(water instanceof Float32Array)||water.length!==grid.width*grid.height*2)
      throw localError(Error,'IFS 水路径输出缓冲无效','Invalid IFS column-water output buffer');
    if(decoded.param!==waterFields[channel]||decoded.units!=='kg m^-2')throw localError(Error,'IFS 水路径身份或单位无效','Invalid IFS column-water identity or units');
    const start=gridStart(decoded),{width,height,values}=decoded;
    for(let y=0;y<height;y++){
      let col=start;
      for(let x=0;x<width;x++){
        const value=values[y*width+col];
        if(!Number.isFinite(value)||value<0||value>100)throw localError(Error,'IFS 水路径超范围或缺测（0–100 kg m^-2）','IFS column water out of range or missing (0–100 kg m^-2)');
        water[(y*width+x)*2+channel]=value;
        if(++col===width)col=0;
      }
    }
  }

  async function refresh(now,current,signal) {
    if(!root.EarthIfsDecode?.decode)throw localError(Error,'IFS GRIB2 解码器未载入','IFS GRIB2 decoder not loaded');
    const candidate=await discover(now,current,signal);
    if(!candidate)return null;
    const pointCount=grid.width*grid.height,pixels=new Uint8Array(pointCount*4),water=new Float32Array(pointCount*2);
    // Keep just one complete compressed GRIB bundle. Always check the live index first.
    const cacheKey=source+'earth-now-ifs-v1', total=candidate.ranges.reduce((n,r)=>n+r.length,0);
    let cache,cached,tag;
    try{
      cache=await root.caches.open('earth-now-ifs-v1');
      const signature=new TextEncoder().encode(candidate.url+'|'+candidate.published+'|'+candidate.index);
      tag=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',signature))).join('-');
      const entry=await cache.match(cacheKey);
      if(entry?.headers.get('x-ifs-index')===tag){
        const bytes=await entry.arrayBuffer();if(bytes.byteLength===total)cached=bytes;
      }
    }catch{cache=null;} // Quota and storage policies cannot disable online forecasts.
    const chunks=[];
    async function collect(bundle){
      let offset=0;
      for(let channel=0;channel<fields.length;channel++){
        signal?.throwIfAborted();
        const range=candidate.ranges[channel];
        const data=bundle?bundle.slice(offset,offset+range.length):await download(candidate,range,signal);
        if(!bundle&&cache)chunks.push(data);
        const decoded=await decodeField(candidate,range,data);signal?.throwIfAborted();
        if(channel<3)writeLayer(pixels,channel,decoded);else writeWater(water,channel-3,decoded);
        offset+=range.length;
      }
    }
    if(cached){try{await collect(cached);}catch{signal?.throwIfAborted();cached=null;}}
    if(!cached){
      await collect(null);
      if(cache)try{await cache.put(cacheKey,new Response(new Blob(chunks),{headers:{'x-ifs-index':tag}}));}catch{}
    }
    signal?.throwIfAborted();
    return {pixels,water,metadata:{model:'ECMWF IFS',kind:'model forecast',mode:'online',grid,...grid,online:true,
      fields:[...fields],units:{...units},pointCount,waterLength:water.length,waterLayout:'interleaved[tclw,tciw]',waterType:'Float32Array',
      waterConversion:'Raw GRIB kg m^-2 retained as Float32; no display normalization or 8-bit quantization; longitude wrapped to west=-180, north-first rows.',
      coverageConversion:'lcc/mcc/hcc fractional cover clamped only for ±0.001 roundoff and rounded to uint8 RGB; alpha unchanged.',
      runUTC:new Date(candidate.run).toISOString(),validUTC:new Date(candidate.valid).toISOString(),forecastHours:candidate.forecastHours,
      fetchedUTC:new Date().toISOString(),publishedUTC:candidate.published,sourceURL:candidate.url+'.index',reusedForecast:!!cached,downloadBytes:cached?0:total}};
  }

  root.EarthIfsOnline=Object.freeze({refresh,candidates,cloudRanges,writeLayer,writeWater,fields,units,grid,workerSource:`(${installIfsOnline.toString()})(globalThis);`});
  if(typeof module==='object'&&module.exports)module.exports=root.EarthIfsOnline;
})(globalThis);
