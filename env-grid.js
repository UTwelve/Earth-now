// 1 degree display atlas, longitude wraps; source resolution stays unchanged.
(function(root){
 'use strict';
 function sampler(field,values){
  const {width:w,height:h,dx=360/w,dy=180/h,lon0=-180+dx/2,lat0=90-dy/2}=field;
  if(!(dx>0&&dy>0&&w>1&&h>1&&values.length===w*h))throw Error('Invalid field dimensions');
  return (lon,lat)=>{
   const x=((lon-lon0)/dx%w+w)%w,y=Math.min(h-1,Math.max(0,(lat0-lat)/dy)),i=Math.floor(x),j=Math.floor(y),k=(i+1)%w,a=j*w,b=Math.min(j+1,h-1)*w;
   const top=values[a+i]+(values[a+k]-values[a+i])*(x-i),bottom=values[b+i]+(values[b+k]-values[b+i])*(x-i);
   return top+(bottom-top)*(y-j);
  };
 }
 root.environmentPixels=(wind,dust)=>{
  const bytes=new Uint8ClampedArray(361*181*4),east=wind&&sampler(wind,wind.u),north=wind&&sampler(wind,wind.v),aod=dust&&sampler(dust,dust.aod),sand=dust&&sampler(dust,dust.dust);
  for(let j=0;j<=180;j++)for(let i=0;i<=360;i++){
   const lon=i-180,lat=90-j,n=4*(j*361+i);
   bytes[n]=wind?128+2*east(lon,lat):128;bytes[n+1]=wind?128+2*north(lon,lat):128;
   if(dust){const ug=Math.max(0,sand(lon,lat));bytes[n+2]=255*Math.sqrt(Math.max(0,aod(lon,lat))/4);bytes[n+3]=255*ug/(ug+80);}
  }
  return new Uint8Array(bytes.buffer);
 };
})(window);
