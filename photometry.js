/* Earth Now v1.1.0: photometric unit references and explicit luminance models. Legacy preset API is retained only for compatibility. */
(() => {
  'use strict';
  const AU_KM=149597870.7, EARTH_RADIUS_KM=6371, SUN_RADIUS_KM=695700; // IAU 2015 B3 and 2012 B2
  const SUN_LUX_1_AU=133100; // IES Lighting Library §10.5.2.5.1, extraterrestrial normal illuminance
  const STAR_ZERO_LUX=2.54e-6; // Approximate photopic conversion of Johnson V, Schlyter §7
  const MOON_GEOMETRIC_ALBEDO=.12; // NASA GSFC Moon Fact Sheet; full-phase, not Lambert surface reflectance
  const SUN_ANGULAR_RADIUS_1_AU=Math.asin(SUN_RADIUS_KM/AU_KM);
  const REFERENCE_LUMINANCE=SUN_LUX_1_AU/Math.PI; // unobstructed Lambertian white at subsolar point
  const SUN_DISK_LUMINANCE=SUN_LUX_1_AU/(Math.PI*Math.sin(SUN_ANGULAR_RADIUS_1_AU)**2);
  const MOON_FULL_MEAN_LUMINANCE=REFERENCE_LUMINANCE*MOON_GEOMETRIC_ALBEDO;
  const CITY_ESTIMATED_LUMINANCE=3; // cd/m² nominal unit-emission texel; designer estimate, not satellite photometry
  const CITY_DISPLAY_LINEAR=.10; // tone-map input at unit mask and city strength after preset gain
  const presets=Object.freeze(Object.fromEntries(Object.entries({daylight:.85,balanced:1.60,night:3.20}).map(([preset,gain])=>
    [preset,Object.freeze({preset,gain,cityDisplayScale:CITY_DISPLAY_LINEAR/gain})])));
  const fixedExposure=preset=>Object.prototype.hasOwnProperty.call(presets,preset)?presets[preset]:presets.balanced;
  const refs=Object.freeze({sunLuxAt1AU:SUN_LUX_1_AU,sunAngularRadiusAt1AURad:SUN_ANGULAR_RADIUS_1_AU,
    sunDiskMeanCdM2:SUN_DISK_LUMINANCE,moonFullDiskMeanCdM2At1AU:MOON_FULL_MEAN_LUMINANCE,
    moonGeometricAlbedo:MOON_GEOMETRIC_ALBEDO,starV0Lux:STAR_ZERO_LUX,cityNominalCdM2:CITY_ESTIMATED_LUMINANCE,
    cityCalibration:'relative RGB mask × nominal cd/m²; uncalibrated model, not a measured luminance map',
    moonlightModel:'geometric albedo, Lambert phase, inverse-square distances, centered eclipse approximation',
    moonlightDisplayBoost:1,legacyArtisticMoonlightDisplayBoost:1024,
    sceneUnitCdM2:REFERENCE_LUMINANCE});
  const sources=Object.freeze({solarIlluminance:'https://ies.org/definitions/extraterrestrial-solar-illuminance-constant/',
    solarRadiusAndAU:'https://arxiv.org/html/1510.07674v1',moon:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html',
    stellarV:'https://www.stjarnhimlen.se/comp/radfaq.html#7'});
  const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const norm=v=>Math.hypot(...v), rel=(a,b)=>a.map((x,i)=>x-b[i]), unit=v=>{const n=norm(v);return v.map(x=>x/n);};
  const angle=(a,b)=>Math.acos(clamp(dot(a,b),-1,1));
  const magnitudeToLux=mag=>STAR_ZERO_LUX*10**(-.4*mag);
  const solarLux=distanceAU=>SUN_LUX_1_AU/distanceAU**2;
  function solarReference(bodies){
    const sunDistanceAU=norm(bodies.sun)*EARTH_RADIUS_KM/AU_KM;
    return {sunDistanceAU,solarScale:1/sunDistanceAU**2,sunLuxAtEarth:solarLux(sunDistanceAU)};
  }
  function moonlight(bodies,{eclipseShadow=true}={}){
    const moonToSun=rel(bodies.sun,bodies.moon),moonToEarth=bodies.moon.map(x=>-x);
    const distance=norm(moonToEarth),sunDistance=norm(moonToSun);
    const distanceKm=distance*EARTH_RADIUS_KM,sunDistanceAU=sunDistance*EARTH_RADIUS_KM/AU_KM;
    if(!(bodies.moonRadius>0&&distance>1&&sunDistance>bodies.sunRadius)){
      return {phaseAngleRad:0,phase:0,eclipseTransmission:0,distanceKm,sunDistanceAU,illuminanceLux:0,solarRatio:0};
    }
    const phaseAngleRad=angle(unit(moonToSun),unit(moonToEarth));
    const phase=clamp((Math.sin(phaseAngleRad)+(Math.PI-phaseAngleRad)*Math.cos(phaseAngleRad))/Math.PI,0,1);
    // The Earth center is the observer for phase and supplies the eclipse geometry.
    const eclipseTransmission=eclipseShadow&&distance<sunDistance
      ?diskVisible(Math.asin(bodies.sunRadius/sunDistance),Math.asin(1/distance),phaseAngleRad):1;
    // Full-phase mean lunar luminance times projected disk solid angle.
    const solarRatio=MOON_GEOMETRIC_ALBEDO*phase*eclipseTransmission*(bodies.moonRadius/distance)**2/sunDistanceAU**2;
    return {phaseAngleRad,phase,eclipseTransmission,distanceKm,sunDistanceAU,illuminanceLux:solarRatio*SUN_LUX_1_AU,solarRatio};
  }
  function diskVisible(a,b,c){
    if(c>=a+b)return 1;
    if(c<=Math.abs(a-b))return b>=a?0:1-(b/a)**2;
    const x=(c*c+a*a-b*b)/(2*c*a),y=(c*c+b*b-a*a)/(2*c*b);
    const overlap=a*a*Math.acos(clamp(x,-1,1))+b*b*Math.acos(clamp(y,-1,1))
      -.5*Math.sqrt(Math.max(0,(-c+a+b)*(c+a-b)*(c-a+b)*(c+a+b)));
    return clamp(1-overlap/(Math.PI*a*a),0,1);
  }
  const luminanceModels=Object.freeze({cityUnitMaskCdM2:CITY_ESTIMATED_LUMINANCE,skyBackgroundCdM2:.0002,auroraZenithRayleigh:1000,greenRayleighCdM2:1.94e-7,lightningCloudCdM2:500,calibration:'city, aurora, airglow and lightning use explicit model luminances, not observed absolute photometry'});
  const api=Object.freeze({refs,sources,presets,fixedExposure,magnitudeToLux,solarLux,solarReference,moonlight,luminanceModels});
  if(typeof window==='object')window.EarthPhotometry=api;
  if(typeof module==='object'&&module.exports){
    module.exports=api;
    if(require.main===module){
      // node photometry.js : deterministic offline assertions, no browser or network.
      const assert=require('node:assert/strict'),near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<=e,`${a} ≉ ${b}`);
      const a=AU_KM/EARTH_RADIUS_KM,d=384400/EARTH_RADIUS_KM;
      const sample={moon:[0,0,d],moonRadius:1737.4/EARTH_RADIUS_KM,sunRadius:SUN_RADIUS_KM/EARTH_RADIUS_KM};
      const full={...sample,sun:[0,0,d-a]},quarter={...sample,sun:[a,0,d]},newMoon={...sample,sun:[0,0,d+a]};
      const calculate=bodies=>moonlight(bodies,{eclipseShadow:false});
      near(solarLux(1),133100);near(solarLux(2),33275);near(magnitudeToLux(0),2.54e-6);near(magnitudeToLux(5),2.54e-8);
      near(SUN_DISK_LUMINANCE*Math.PI*Math.sin(SUN_ANGULAR_RADIUS_1_AU)**2,SUN_LUX_1_AU,1e-6);
      assert.ok(SUN_DISK_LUMINANCE>1.9e9&&SUN_DISK_LUMINANCE<2.e9);
      assert.ok(MOON_FULL_MEAN_LUMINANCE>5000&&MOON_FULL_MEAN_LUMINANCE<5200);
      near(solarReference({sun:[0,0,-a]}).solarScale,solarReference({sun:[a,0,0]}).solarScale);
      assert.equal(fixedExposure('bogus'),fixedExposure());
      assert.equal(fixedExposure('constructor'),fixedExposure());
      for(const {preset,gain,cityDisplayScale} of Object.values(presets)){
        assert.equal(fixedExposure(preset).gain,gain);
        near(gain*cityDisplayScale,CITY_DISPLAY_LINEAR);
      }
      const fullLight=calculate(full),quarterLight=calculate(quarter);
      near(fullLight.phase,1);near(quarterLight.phase,1/Math.PI);
      near(calculate(newMoon).solarRatio,0,1e-15);
      near(quarterLight.solarRatio/fullLight.solarRatio,1/Math.PI);
      assert.ok(fullLight.illuminanceLux>.30&&fullLight.illuminanceLux<.35);
      near(moonlight(full).solarRatio,0);
      near(calculate({...full,moon:[0,0,2*d],sun:[0,0,2*d-a]}).solarRatio/fullLight.solarRatio,.25);
      near(calculate({...full,sun:[0,0,d-2*a]}).solarRatio/fullLight.solarRatio,.25);
      console.log(JSON.stringify({ok:true,presets,fullMoonLux:fullLight.illuminanceLux,quarterMoonLux:quarterLight.illuminanceLux}));
    }
  }
})();
