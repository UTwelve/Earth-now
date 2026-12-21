// Status is informational: no modal, no input capture, no synthetic percentages.
(()=>{
  const active=new Map(),status=document.getElementById('downloads');
  const labels={day:['地表','Surface'],night:['夜间灯光','Night lights'],clouds:['云纹理','Clouds'],height:['地形','Terrain'],specular:['反射','Reflections'],moon:['月球','Moon'],milkyway:['星空','Sky'],forecast:['轻量云场','Cloud snapshot'],online:['完整预报','Full forecast'],viirs:['夜光地图','Night map'],blur:['夜光扩散','Light scattering'],wind:['风场','Wind'],clocks:['城市天气','City weather'],earthquakes:['地震','Earthquakes'],storms:['风暴','Storms'],fires:['火点','Fire detections'],stations:['空间站','Space stations'],metar:['机场气象','Airport weather'],buoys:['浮标','Buoys'],volcanoes:['火山','Volcanoes'],airports:['机场','Airports'],hd:['高清云场','HD clouds'],infra:['基础设施','Infrastructure'],space:['卫星轨道','Orbits'],aerosol:['气溶胶','Aerosols'],swpc:['极光预报','Aurora forecast']};
  function paint(){
    const t=window.earthI18n.t, names=[...new Set(active.values())];
    status.hidden=!names.length;
    status.textContent=names.length?t('正在下载 · ','Downloading · ')+names.slice(0,2).map(k=>labels[k]?t(...labels[k]):k).join(' / ')+(names.length>2?` +${names.length-2}`:''):'';
  }
  window.earthDownload=key=>{
    const id=Symbol();active.set(id,key);paint();
    return ()=>{if(active.delete(id))paint()};
  };
  window.addEventListener('earth-language-change',paint);
})();
