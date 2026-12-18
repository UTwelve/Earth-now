/* Earth Now v1.7.0: condensate-column source conversion. Original kg/m² stays Float32.
 * Geometric-optics sphere proxy: tau = 3 * path / (2 * particleDensity * effectiveRadius), Qext=2.
 * Liquid: rho=1000 kg/m³, re=10µm. Ice: rho=917 kg/m³, spherical-equivalent re=30µm.
 * Ice habit/size distributions and retrieved vertical structure are NOT provided by these fields.
 */
(function(root){
 'use strict';
 const sources=Object.freeze(['layers','tclw','tciw']);
 const models=Object.freeze({tclw:Object.freeze({densityKgM3:1000,effectiveRadiusM:10e-6,extinctionEfficiency:2,coefficientM2Kg:150}),tciw:Object.freeze({densityKgM3:917,effectiveRadiusM:30e-6,extinctionEfficiency:2,coefficientM2Kg:3/(2*917*30e-6)})});
 const word=new Float32Array(1),bits=new Uint32Array(word.buffer);
 function half(v){
  if(!Number.isFinite(v)||v<0)throw new RangeError('Finite nonnegative optical depth required');
  word[0]=Math.min(v,60000);const x=bits[0],e=(x>>>23&255)-127+15,m=x&0x7fffff;
  if(e<=0){if(e< -10)return 0;const mm=(m|0x800000)>>>1-e;return (mm+0xfff+((mm>>>13)&1))>>>13;}
  return Math.min(0x7bff,(e<<10)+((m+0xfff+((m>>>13)&1))>>>13));
 }
 function opticalDepth(path,source){const model=models[source];if(!model)throw new TypeError('Unknown condensate source');if(!Number.isFinite(path)||path<0||path>100)throw new RangeError('Condensate kg/m² out of range');return path*model.coefficientM2Kg;}
 function remapTau(tau,lo=0,hi=1){
  lo=Math.max(0,Math.min(1,lo));hi=Math.max(0,Math.min(1,hi));
  if(lo>=1||hi<=0)return 0;if(lo===0&&hi===1)return tau;
  // Solve the same opacity remapping in transmittance/log space. Do not lose
  // large optical depths when 1-exp(-tau) rounds to 1 in floating point.
  const logOneMinusFloor=Math.log1p(-lo);
  if(tau<=-logOneMinusFloor)return 0;
  if(hi===1)return tau+logOneMinusFloor;
  const a=Math.log1p(-hi),b=Math.log(hi)-tau-logOneMinusFloor,m=Math.max(a,b);
  return Math.max(0,-(m+Math.log(Math.exp(a-m)+Math.exp(b-m))));
 }
 function pixels(water,source,totalMin=0,totalMax=1){
  if(!(water instanceof Float32Array)||water.length%2)throw new TypeError('Interleaved Float32 TCLW/TCIW required');
  if(!models[source])throw new TypeError('Unknown water source');const channel=source==='tclw'?0:1,result=new Uint16Array(water.length*2);
  for(let i=0,j=0;i<water.length;i+=2,j+=4){result[j]=half(remapTau(opticalDepth(water[i+channel],source),totalMin,totalMax));result[j+3]=0x3c00;}
  return result;
 }
 const api=Object.freeze({sources,models,half,opticalDepth,remapTau,pixels,profile:'Normalized single 30 h²(1-h)² shape over the shared cloud shell; no measured phase height'});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.EarthCloudSources=api;
})(typeof window==='object'?window:globalThis);
