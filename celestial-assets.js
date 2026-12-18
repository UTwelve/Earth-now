/* v1.2.0 celestial texture metadata and pure orientation math. No GL or asset I/O. */
(() => {
  'use strict';
  const root = typeof window === 'object' ? window : globalThis;
  const PI = Math.PI;
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  function vector3(value,label='vector') {
    const v = value && typeof value.x === 'number' ? [value.x,value.y,value.z] : Array.from(value || []);
    if (v.length !== 3 || !v.every(Number.isFinite)) throw new TypeError(label+' must contain three finite components');
    return v;
  }
  function normalize(value,label) {
    const v=vector3(value,label), length=Math.hypot(...v);
    if (!(length>1e-15)) throw new RangeError((label||'vector')+' must be nonzero');
    return v.map(x=>x/length);
  }
  function matrix3(value,label='matrix') {
    if (!value || value.length!==9 || !Array.from(value).every(Number.isFinite)) throw new TypeError(label+' must contain nine finite components');
    return value;
  }
  // All matrices consumed/emitted below are GL column-major, except earthMatrix,
  // which is passed unchanged to the existing EarthSunLens EQJ-to-world helper.
  function transpose3(m) {
    matrix3(m);
    return new Float32Array([m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]]);
  }
  function transform3(m,v) {
    return [m[0]*v[0]+m[3]*v[1]+m[6]*v[2],m[1]*v[0]+m[4]*v[1]+m[7]*v[2],m[2]*v[0]+m[5]*v[1]+m[8]*v[2]];
  }
  function deepFreeze(value) {
    for (const child of Object.values(value)) if (child && typeof child==='object') deepFreeze(child);
    return Object.freeze(value);
  }
  const info = deepFreeze({
    schemaVersion: 1,
    version: '1.2.0',
    moon: {
      path: 'assets/surface/moon.jpg', width: 2048, height: 1024, bytes: 890793,
      sha256: 'ee1362b4c5540480efce08a4f92c5a53fc581053a532459bd1daa4d8583570df',
      linearMeanY: 0.4821938517435928,
      linearMeanRGB: [0.5039970335021354,0.47756388070276756,0.46385588562909247],
      colorEncoding: 'sRGB; exact piecewise decode; Rec.709 luminance Y',
      projection: 'equirectangular', northAtImageTop: true, frontCenterU: 0.5,
      fullMoonNormalizationY: 0.3805559412846398,
      fullMoonNormalizationMethod: '1.5 * sum(Y * integral_texel(mu^2 dOmega)) / sum(integral_texel(mu dOmega)); mu=max(0,cos(lat)*cos(lon)); exact texel-cell integrals'
    },
    milkyWay: {
      path: 'assets/surface/milkyway.webp', width: 16, height: 8, bytes: 34,
      sha256: 'e2449801cc5e041cb18f329239ba91af4091243c46405d115f6e75d438119dd9',
      linearMeanY: 0.0358892852746629,
      linearMeanRGB: [0.04096057351580309,0.034992879755978104,0.029836007530823896],
      colorEncoding: 'sRGB; exact piecewise decode; Rec.709 luminance Y',
      projection: 'equirectangular', northAtImageTop: true
    },
    normalization: {
      status: 'estimated-relative-texture-normalization',
      disclaimer: 'Image-derived relative normalization only; not measured geometric albedo, surface reflectance, spectral radiance, or calibrated sky brightness. No plate solve was performed.',
      linearization: 'c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)^2.4, per sRGB channel in [0,1]',
      luminance: 'Y = 0.2126*Rlinear + 0.7152*Glinear + 0.0722*Blinear',
      sphericalMean: 'sum_xy(Y_xy*cos(lat_row_center)) / (sum_y(cos(lat_row_center))*width)',
      fullMoon: '1.5*integral_visible(Y*mu^2*dOmega)/integral_visible(mu*dOmega), evaluated with exact texel-cell integrals; mu=cos(lat)*cos(lon), lon=2*pi*(u-.5)',
      moonShaderUse: 'linearTextureRGB / fullMoonNormalizationY * geometricAlbedo * 1.5 * max(0, incidence)',
      textureSampling: 'UNPACK_FLIP_Y_WEBGL=true; moon u=atan(local.x,local.z)/(2*pi)+.5, v=asin(local.y)/pi+.5; milkyWay u=fract(atan(eqj.y,eqj.x)/(2*pi)), v=asin(eqj.z)/pi+.5'
    },
    orientation: {
      worldToEqj: 'transpose(EarthSunLens.eqjToWorld(A,date,earthMatrix)), GL column-major',
      moon: 'tidal-locked approximation: near=-normalize(moonPosition), north=EQJ lunar rotation axis projected orthogonal to near, east=cross(north,near); no calibrated lunar longitude registration or optical libration',
      moonFallback: 'Fixed EQJ north [0,0,1] if RotationAxis is absent; a deterministic auxiliary EQJ axis resolves a degenerate projected pole',
      milkyWay: 'Assumed J2000 equatorial equirectangular orientation. User-reported bright core near u=.738, image-top-v=.646 is a rough consistency check only, not a precise plate solve.'
    },
    analysis: {
      tool: 'bundled Python/Pillow/numpy; CPU offline; images opened read-only',
      python: '3.12.14', pillow: '12.3.0', numpy: '2.3.5', chunkRows: 64,
      accumulator: 'float64',
      solidAngleTreatment: 'mean: row-center cos(lat); full moon: analytic visible-texel integrals',
      dateUtc: '2026-12-01'
    }
  });

  function frameFromNorth(eqjToWorld,moonPosition,northEqj,model) {
    matrix3(eqjToWorld,'eqjToWorld');
    const near=normalize(moonPosition,'moonPosition').map(x=>-x);
    let northWorld=normalize(transform3(eqjToWorld,normalize(northEqj,'northEqj')),'northWorld');
    let projected=northWorld.map((x,i)=>x-dot(northWorld,near)*near[i]);
    if (Math.hypot(...projected)<1e-10) {
      // At a mathematically pole-on position, north has no unique projection.
      // Pick the least parallel EQJ basis vector, record the extra convention.
      const candidates=[[1,0,0],[0,1,0],[0,0,1]].map(v=>normalize(transform3(eqjToWorld,v)));
      northWorld=candidates.reduce((a,b)=>Math.abs(dot(a,near))<=Math.abs(dot(b,near))?a:b);
      projected=northWorld.map((x,i)=>x-dot(northWorld,near)*near[i]);
      model+='+degenerate-pole-auxiliary-EQJ-axis';
    }
    const north=normalize(projected,'projected north');
    const east=normalize(cross(north,near),'east');
    // Rows are east/north/near, serialized column-major for uniformMatrix3fv.
    const worldToMoon=new Float32Array([east[0],north[0],near[0],east[1],north[1],near[1],east[2],north[2],near[2]]);
    return {worldToMoon,moonFrameModel:model};
  }

  function transforms(A,date,earthMatrix,moonPosition) {
    if (!A) throw new TypeError('Astronomy API is required');
    matrix3(earthMatrix,'earthMatrix');
    const helper=root.EarthSunLens;
    if (!helper || typeof helper.eqjToWorld!=='function') throw new Error('EarthSunLens.eqjToWorld must be loaded before calling EarthCelestialAssets.transforms');
    const eqjToWorld=matrix3(helper.eqjToWorld(A,date,earthMatrix),'EarthSunLens.eqjToWorld result');
    let northEqj=[0,0,1], model='tidal-locked-approx/earth-EQJ-axis-fallback';
    if (typeof A.RotationAxis==='function') {
      // Astronomy Engine RotationAxis().north is in J2000 equatorial (EQJ).
      // Deliberately ignore spin: near-side longitude is set by the Earth direction,
      // not Earth's daily rotation and not a claimed accurate lunar libration model.
      northEqj=vector3(A.RotationAxis(A.Body?.Moon||'Moon',date).north,'Moon RotationAxis north');
      model='tidal-locked-approx/lunar-RotationAxis-EQJ';
    }
    const frame=frameFromNorth(eqjToWorld,moonPosition,northEqj,model);
    return {worldToEqj:transpose3(eqjToWorld),worldToMoon:frame.worldToMoon,moonFrameModel:frame.moonFrameModel};
  }

  const srgbToLinear=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
  const linearLuminance=rgb=>.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  // Small pure reference integrator for grey/quadrature regression, not runtime I/O.
  function gridStats(width,height,sampleLinearY) {
    if (!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0||typeof sampleLinearY!=='function') throw new TypeError('positive grid dimensions and linear-Y sampler required');
    let sum=0, rowWeightSum=0, diskNum=0, diskDen=0;
    const clip=x=>Math.max(-PI/2,Math.min(PI/2,x));
    const f3=x=>Math.sin(x)-Math.sin(x)**3/3;
    const f2=x=>x/2+Math.sin(2*x)/4;
    for (let y=0;y<height;y++) {
      const top=PI*(.5-y/height), bottom=PI*(.5-(y+1)/height);
      const weight=Math.cos((top+bottom)/2), latMu2=f3(top)-f3(bottom), latMu=f2(top)-f2(bottom);
      rowWeightSum+=weight;
      for (let x=0;x<width;x++) {
        const Y=sampleLinearY(x,y);
        if (!Number.isFinite(Y)) throw new TypeError('sampleLinearY must return finite values');
        sum+=Y*weight;
        const left=clip(2*PI*(x/width-.5)), right=clip(2*PI*((x+1)/width-.5));
        const lonMu2=(right-left)/2+(Math.sin(2*right)-Math.sin(2*left))/4;
        const lonMu=Math.sin(right)-Math.sin(left);
        diskNum+=Y*latMu2*lonMu2;
        diskDen+=latMu*lonMu;
      }
    }
    return {linearMeanY:sum/(rowWeightSum*width),fullMoonNormalizationY:1.5*diskNum/diskDen};
  }
  const testsHelper=Object.freeze({transpose3,transform3,dot,cross,normalize,frameFromNorth,srgbToLinear,linearLuminance,gridStats});
  const api=Object.freeze({info,transforms,testsHelper});
  root.EarthCelestialAssets=api;
  if (typeof module==='object' && module.exports) module.exports=api;
})();
