/* Earth Now v1.2.0 — independent source illuminance controls.
 * Directional/point sources: stated reference-plane illuminance in lux.
 * Emitting surfaces/columns: Eeq=pi*L is a Lambertian-equivalent illuminance,
 * not an assertion that a satellite RGB map measures absolute luminance.
 * Galaxy is normalized by its whole-sphere mean linear Y, Eeq=pi*mean(L).
 */
(function(root){
 'use strict';
 const PI=Math.PI,SCENE_CD_M2=133100/PI;
 const DEFAULTS=Object.freeze({luxSun:133100,luxMoon:.326,luxStar:2.54,luxMilkyWay:.12,luxCity:9.42,luxLightning:1571,luxAurora:.61,luxAirglowAmber:.0352,luxAirglowGreen:.152,luxAirglowRed:.0143});
 const RANGES=Object.freeze({luxSun:[0,200000],luxMoon:[0,2],luxStar:[0,20],luxMilkyWay:[0,2],luxCity:[0,100],luxLightning:[0,10000],luxAurora:[0,20],luxAirglowAmber:[0,1],luxAirglowGreen:[0,2],luxAirglowRed:[0,1]});
 const FULL_MOON_REF_LUX=(133100/PI)*.12*PI*(1737.4/384400)**2;
 function settings(input={}){const out={};for(const key of Object.keys(DEFAULTS)){const n=typeof input[key]==='string'?Number(input[key]):input[key];out[key]=Number.isFinite(n)?Math.max(RANGES[key][0],Math.min(RANGES[key][1],n)):DEFAULTS[key];}return out;}
 function resolve(input={},skyMeanY=.036){
  const v=settings(input),mean=Number.isFinite(skyMeanY)&&skyMeanY>1e-12?skyMeanY:.036;
  const airglowLux=[v.luxAirglowAmber,v.luxAirglowGreen,v.luxAirglowRed].map(x=>x*.001);
  return {values:v,sceneUnitCdM2:SCENE_CD_M2,sunFactor:v.luxSun/133100,moonFactor:v.luxMoon/FULL_MOON_REF_LUX,
   starV0Lux:v.luxStar*1e-6,milkyWayLux:v.luxMilkyWay*.001,milkyWaySceneScale:v.luxMilkyWay*.001/(PI*mean*SCENE_CD_M2),
   cityCdM2:v.luxCity/PI,lightningCdM2:v.luxLightning/PI,auroraLux:v.luxAurora*.001,auroraCdM2:v.luxAurora*.001/PI,
   airglowLux,airglowCdM2:airglowLux.map(x=>x/PI),
   convention:'Independent reference illuminances; emissive controls are Eeq=pi*L, galaxy uses spherical-mean equivalent illuminance; model settings, not measured absolute photometry'};
 }
 const api=Object.freeze({version:'1.2.0',defaults:DEFAULTS,ranges:RANGES,fullMoonReferenceLux:FULL_MOON_REF_LUX,sceneUnitCdM2:SCENE_CD_M2,settings,resolve});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.EarthLightControls=api;
})(typeof window==='object'?window:globalThis);
