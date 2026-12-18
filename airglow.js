/*
 * Earth Now airglow: three polynomial emission shells, separate from scattering.
 * Kernel / exact GL5 approach adapted from the read-only reference
 * Shadertoy/Polynomial airglow approx/Image.fx. Its first line declares:
 *   // Public Domain under http://unlicense.org, see link for details.
 * The reference cites https://www.shadertoy.com/view/MXGSRc for its Gaussian
 * predecessor; neither downloaded HTML nor unknown-license Common/Image is used.
 * This adaptation is likewise dedicated to the public domain (Unlicense).
 *
 * Integration contract:
 * - Load before shaders.js; insert EarthAirglow.glsl AFTER the host's KM constant.
 *   KM is its ONLY external GLSL dependency. All uniforms below MUST be uploaded;
 *   GLSL uniforms have no JavaScript-default fallback (zero lux means zero light).
 * - Call airglowPrepareRay(ro,rd) once after main constructs its ray, before volume.
 *   Per-ray models, line weights, intersections and vertical denominators are then
 *   reused by every parent step via airglowPreparedSegment(lo,hi). This hot entry
 *   requires prepare first (and returns zero safely if preparation was omitted).
 *   airglowSegment lazily prepares for legacy callers
 *   and automatically refreshes when ro or rd changes within an invocation. Uniforms
 *   are constant per draw. airglowOuterRadius is independent and safe before prepare.
 * - Optional host geometry packet: calculateModelUniforms({physical,airglow}) yields
 *   models Float32Array12 / vertical Float32Array3 / key. Upload to uAirglowModels,
 *   uAirglowVertical then set uAirglowPreparedModels=true for the draw. Rebuild when
 *   physical or the effective art height/width changes. Flag false keeps legacy GLSL.
 * - ro, rd and lo/hi use Earth-radius scene units; rd MUST be a unit vector.
 *   airglowSegment integrates only [lo,hi], including both shell lobes. The caller
 *   clips hi to the nearest opaque Earth / Moon / other body intersection.
 * - Extend volume bounds to max(CLOUD_OUT,ATM,airglowOuterRadius()); the high red
 *   shell is emission-only. Do not skip gas-free segments outside ATM. Keep gas
 *   density / LUT bounded by the ORIGINAL ATM, not this emission outer radius.
 * - For EVERY ta/tb parent step, add its integrated source with the foreground
 *   transmittance / extinction BEFORE trans advances, e.g.:
 *     radiance += trans * airglowSegment(ro,rd,ta,tb)
 *                       * airglowSegmentWeight(ext,tb-ta);
 *   This weight assumes constant extinction/source within the short parent step.
 *   The unattenuated polynomial integral is exact in real arithmetic even when
 *   the emitting shell falls entirely between parent sample points. In-step
 *   absorption remains the stated local approximation, not an exact joint solve.
 * - No tone mapping, gamma, noise, sun/day/night gate or implicit body occlusion.
 *
 * Three-layer MODEL BENCHMARK, not measured ISS/image data or live observations:
 *   Layer / display proxy    centre km    FWHM km    default lux-equivalent input
 *   Na amber / orange-yellow     86          6.5             .0352e-3
 *   OI green                     95          7.5             .152e-3
 *   OI red                      220         40               .0143e-3
 *   In both CPU arrays and vec3 uniforms the order is AMBER, GREEN, RED.
 *   These rounded column inputs correspond approximately to 80R / 250R / 100R.
 *   They are lux, NOT millilux. The chosen column conversion is L_v=E_v/pi:
 *   cd/m^2=lux/pi before any artistic controls. The input is a declared equivalent
 *   illuminance for the model's vertical column, not an actual sky hemisphere
 *   integration: a limb-brightened sky need not obey a Lambertian E=pi*L relation.
 *   Each nonnegative linear Rec.709 display proxy is normalized to Y=1; the RGB
 *   proxy is NOT measured spectral color, and ultraviolet is not painted purple.
 *
 * - Physical mode: fixed benchmark heights/widths, incoming lux/pi per layer.
 *   No artistic intensity/gains/focus and no solar visibility gate. A zero lux
 *   component switches off that source; brighter daylight must mask it naturally.
 * - Artistic mode: green height=uAirglow.x (clamped 10..9500km), amber=height-9,
 *   red=height+125; widths=[6.5,7.5,40]*(uAirglow.y/10), subject to model() bounds.
 *   Incoming lux/pi is multiplied by nonnegative per-layer user gains, the
 *   explicit ART-ONLY display balance [amber2.5,green1,red2], overall .z and
 *   ART display compensation is defined once by ART_DISPLAY_GAIN below.
 *   Display balance compensates overlapping projected bands; it is not measured
 *   flux or a physical line ratio. Physical cd/m^2 NEVER includes this balance.
 *   The legacy .w amber mix is accepted but IGNORED, never replacing three colors.
 *   Artistic limb focus is an explicitly nonphysical display choice, per layer:
 *     exp(-120*focus*max(0,1-impact/layerCentreRadius)), focus in [0,1].
 *   Default focus=.85 suppresses central rays by exp(-102), while impact>=R has
 *   weight 1. This factor depends on the SAME whole ray and layer for every
 *   segment, never on a marcher sample: unattenuated segment additivity survives.
 *   focus=0 gives weight 1. Physical mode NEVER applies this directional factor.
 *
 * Polynomial and units:
 *   z=(r*r-R*R)/(R*w); f=max(1-z*z,0)^2, ONLY within shell support.
 *   The line polynomial has degree 8, so GL5 (exact through degree 9) is an
 *   analytic-equivalent definite integral. It is NOT exact for p4/degree16.
 *   a=sqrt(1-1/sqrt(2)), F=FWHM: w=F/a*sqrt(1-F*F/(4*R*R)).
 *   Inner/outer radii: sqrt(R*(R-w)), sqrt(R*(R+w)). Each layer is divided by
 *   its own exact GL5 radial integral, yielding the specified vertical luminance.
 *   1 R = 1e10/(4*pi) photons/(s*m^2*sr); monochromatic conversion:
 *   cd/m^2/R = 683*V(lambda)*h*c/lambda*1e10/(4*pi).
 * Primary unit references (not claims that the benchmark is an observed profile):
 *   Baker & Romick 1976, doi:10.1364/AO.15.001966
 *   https://opg.optica.org/ao/abstract.cfm?uri=ao-15-8-1966
 *   CIE 2019 V(lambda), doi:10.25039/CIE.DS.dktna2s3
 *   https://www.cie.co.at/datatable/cie-spectral-luminous-efficiency-photopic-vision
 */
(() => {
  'use strict';
  const EARTH_RADIUS_KM=6371;
  const KM=1/EARTH_RADIUS_KM;
  const A=Math.sqrt(1-1/Math.sqrt(2));
  const RADIANCE_UNIT=133100/Math.PI;
  const LAYER_ORDER=Object.freeze(['amber','green','red']);
  const HEIGHTS=Object.freeze([86,95,220]),FWHMS=Object.freeze([6.5,7.5,40]);
  const DEFAULT_LUX=Object.freeze([.0352e-3,.152e-3,.0143e-3]);
  const VERTICAL_CD=Object.freeze(DEFAULT_LUX.map(x=>x/Math.PI));
  // Artist-selected display compensation; NEVER a physical emission multiplier.
  const ART_DISPLAY_GAIN=1200000,LIMB_FOCUS_STRENGTH=120;
  const ART_DISPLAY_BALANCE=Object.freeze([2.5,1,2]);
  const Y=Object.freeze([.2126,.7152,.0722]);
  const yNormalize=v=>Object.freeze(v.map(x=>x/v.reduce((s,c,i)=>s+c*Y[i],0)));
  // Visible Na-yellow gamut proxy (not measured spectral data). Projected-band
  // artistic balance is kept separate above; it never changes physical hue/Y.
  const AMBER_RGB=yNormalize([1,.20,.002]);
  const GREEN_RGB=yNormalize([.16,1,.015]);
  const RED_RGB=yNormalize([1,.015,.004]);
  const COLORS=Object.freeze([AMBER_RGB,GREEN_RGB,RED_RGB]);
  const NODES=Object.freeze([-.9061798459386640,-.5384693101056831,0,.5384693101056831,.9061798459386640]);
  const WEIGHTS=Object.freeze([.2369268850561891,.4786286704993665,.5688888888888889,.4786286704993665,.2369268850561891]);
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  function gl5(fn,lo,hi){
    if(!(hi>lo))return 0;
    const c=lo+(hi-lo)*.5,d=(hi-lo)*.5;
    let sum=0;for(let i=0;i<5;i++)sum+=WEIGHTS[i]*fn(c+d*NODES[i]);
    return d*sum;
  }
  function kernelRadius(r,m){
    if(r<m.inner||r>m.outer)return 0;
    const z=(r-m.R)*(r+m.R)/m.Rw,q=Math.max(0,1-z*z);
    return q*q;
  }
  function model(heightKm=95,fwhmKm=7.5){
    if(!Number.isFinite(heightKm)||!Number.isFinite(fwhmKm))throw new TypeError('Finite airglow dimensions required');
    const height=clamp(heightKm,1,9700),fwhm=clamp(fwhmKm,.05,Math.min(200,height));
    const R=1+height*KM,F=fwhm*KM,w=F/A*Math.sqrt(1-F*F/(4*R*R)),Rw=R*w;
    const m={heightKm:height,fwhmKm:fwhm,R,w,Rw,inner:Math.sqrt(R*(R-w)),outer:Math.sqrt(R*(R+w))};
    m.verticalIntegral=gl5(r=>kernelRadius(r,m),m.inner,m.outer);
    return Object.freeze(m);
  }
  function rayFrame(ro,rd,lo,hi){
    if(![...ro,...rd,lo,hi].every(Number.isFinite))throw new TypeError('Finite airglow ray and bounds required');
    if(Math.abs(dot(rd,rd)-1)>1e-7)throw new RangeError('airglow rd must be normalized');
    return {b:dot(ro,rd),impact:Math.hypot(...cross(ro,rd))};
  }
  function intervalsFromFrame(frame,lo,hi,m){
    if(!(hi>lo))return [];
    const D=(m.R-frame.impact)*(m.R+frame.impact),outer2=D+m.Rw;
    if(!(outer2>0))return [];
    const outer=Math.sqrt(outer2),inner=Math.sqrt(Math.max(0,D-m.Rw));
    const a=lo+frame.b,b=hi+frame.b,out=[];
    const l0=Math.max(a,-outer),h0=Math.min(b,-inner);
    const l1=Math.max(a,inner),h1=Math.min(b,outer);
    if(h0>l0)out.push([l0,h0]);if(h1>l1)out.push([l1,h1]);
    return out;
  }
  function shellIntervals(ro,rd,lo,hi,m){
    const frame=rayFrame(ro,rd,lo,hi);
    return intervalsFromFrame(frame,lo,hi,m).map(([a,b])=>[a-frame.b,b-frame.b]);
  }
  function integrateFromFrame(frame,lo,hi,m){
    const D=(m.R-frame.impact)*(m.R+frame.impact),root=Math.sqrt(Math.max(0,D));
    const density=x=>{
      // Factor near radial crossings, avoiding x*x-D cancellation.
      const z=(D>=0?(Math.abs(x)-root)*(Math.abs(x)+root):x*x-D)/m.Rw;
      const q=Math.max(0,1-z*z);return q*q;
    };
    return intervalsFromFrame(frame,lo,hi,m).reduce((sum,[a,b])=>sum+gl5(density,a,b),0);
  }
  function integrateLayer(ro,rd,lo,hi,m){return integrateFromFrame(rayFrame(ro,rd,lo,hi),lo,hi,m);}
  // Constant for a whole ray + layer. Never evaluate with a per-step position.
  function limbWeight(impact,m,focus){return Math.exp(-LIMB_FOCUS_STRENGTH*clamp(focus,0,1)*Math.max(0,1-impact/m.R));}
  const PHYSICAL_MODELS=Object.freeze(HEIGHTS.map((h,k)=>model(h,FWHMS[k])));
  const DEFAULTS=Object.freeze({enabled:true,physical:false,radianceUnit:RADIANCE_UNIT,
    airglow:Object.freeze([95,10,1,.1876]),gains:Object.freeze([1,1,1]),limbFocus:.85,lux:DEFAULT_LUX});
  function finiteVector(value,length,name){
    if((!Array.isArray(value)&&!ArrayBuffer.isView(value))||value.length!==length||!Array.from(value).every(Number.isFinite))
      throw new TypeError(name+' needs '+length+' finite components');
    return Array.from(value);
  }
  function resolve(options={}){
    const physical=options.physical===undefined?DEFAULTS.physical:!!options.physical;
    const enabled=options.enabled===undefined?DEFAULTS.enabled:!!options.enabled;
    const radianceUnit=options.radianceUnit===undefined?RADIANCE_UNIT:options.radianceUnit;
    if(!Number.isFinite(radianceUnit)||radianceUnit<=0)throw new RangeError('airglow radianceUnit must be positive cd/m^2 per scene unit');
    const lux=finiteVector(options.lux===undefined?DEFAULTS.lux:options.lux,3,'airglow lux').map(x=>Math.max(0,x));
    const baseCd=lux.map(x=>x/Math.PI);
    if(physical)return {enabled,physical,radianceUnit,models:PHYSICAL_MODELS,cd:baseCd,baseCd,lux,
      gains:[1,1,1],limbFocus:0,layerOrder:LAYER_ORDER};
    const v=finiteVector(options.airglow===undefined?DEFAULTS.airglow:options.airglow,4,'airglow');
    const gains=finiteVector(options.gains===undefined?DEFAULTS.gains:options.gains,3,'airglow gains').map(x=>clamp(x,0,1e6));
    const focus=options.limbFocus===undefined?DEFAULTS.limbFocus:options.limbFocus;
    if(!Number.isFinite(focus))throw new TypeError('Finite airglow limbFocus required');
    const h=clamp(v[0],10,9500),width=clamp(v[1],.05,200)/10,gain=clamp(v[2],0,1e6)*ART_DISPLAY_GAIN;
    return {enabled,physical,radianceUnit,models:[model(h-9,6.5*width),model(h,7.5*width),model(h+125,40*width)],
      cd:baseCd.map((x,k)=>x*ART_DISPLAY_BALANCE[k]*gains[k]*gain),baseCd,lux,gains,limbFocus:clamp(focus,0,1),layerOrder:LAYER_ORDER};
  }
  // Geometry-only uniform packet. A single-entry cache avoids per-frame model/GL5 work.
  // Consumers must treat the cached typed arrays as read-only; lux/gains/focus never affect key.
  let lastModelPacket=null;
  function calculateModelUniforms(options={}){
    const physical=options.physical===undefined?DEFAULTS.physical:!!options.physical;
    let h=95,width=1;
    if(!physical){
      const v=options.airglow===undefined?DEFAULTS.airglow:options.airglow;
      if((!Array.isArray(v)&&!ArrayBuffer.isView(v))||v.length!==4)throw new TypeError('airglow geometry needs four finite components');
      for(let i=0;i<4;i++)if(!Number.isFinite(v[i]))throw new TypeError('airglow geometry needs four finite components');
      h=clamp(v[0],10,9500);width=clamp(v[1],.05,200)/10;
    }
    const key=(physical?'physical':'art')+':'+h+','+width;
    if(lastModelPacket&&lastModelPacket.key===key)return lastModelPacket;
    const source=physical?PHYSICAL_MODELS:[model(h-9,6.5*width),model(h,7.5*width),model(h+125,40*width)];
    const models=new Float32Array(12),vertical=new Float32Array(3);
    source.forEach((m,k)=>{models.set([m.R,m.Rw,m.inner,m.outer],4*k);vertical[k]=m.verticalIntegral;});
    lastModelPacket=Object.freeze({models,vertical,key});return lastModelPacket;
  }
  function outerRadius(options={}){
    const p=resolve(options);let outer=1;
    if(p.enabled)for(let k=0;k<3;k++)if(p.cd[k]>0)outer=Math.max(outer,p.models[k].outer);
    return outer;
  }
  function segment(ro,rd,lo,hi,options={}){
    const p=resolve(options);if(!p.enabled||!(hi>lo))return [0,0,0];
    const frame=rayFrame(ro,rd,lo,hi),out=[0,0,0];
    for(let k=0;k<3;k++){
      if(!(p.cd[k]>0))continue;
      const m=p.models[k],gate=p.physical?1:limbWeight(frame.impact,m,p.limbFocus);
      const amount=integrateFromFrame(frame,lo,hi,m)/m.verticalIntegral*p.cd[k]*gate/p.radianceUnit;
      for(let c=0;c<3;c++)out[c]+=COLORS[k][c]*amount;
    }
    return out;
  }
  // Segment-average transmittance: (1-exp(-tau))/tau, stable at tau=0.
  function segmentWeight(ext,dt){return ext.map(e=>{const tau=Math.max(0,e)*Math.max(0,dt);return tau<.001?1-tau*.5+tau*tau/6:-Math.expm1(-tau)/tau;});}
  const glsl="\n// EarthAirglow v1.6.0 frame-model-only candidate. Insert after KM.\nuniform vec4 uAirglow; // art: green centre km, width scale base10km, intensity, IGNORED legacy amber mix\nuniform bool uAirglowEnabled;\nuniform bool uAirglowPhysical; // fixed benchmark models; lux inputs still apply\nuniform float uAirglowRadianceUnit; // cd/m^2 per scene linear unit; default133100/pi\nuniform vec3 uAirglowGains; // art-only: amber,green,red; upload default(1,1,1)\nuniform float uAirglowLimbFocus; // art-only directional display choice; upload default.85\nuniform vec3 uAirglowLux; // actual lux-equivalent columns, NOT mlux; upload(.0352e-3,.152e-3,.0143e-3)\n// Optional per-frame geometry uniforms. Flag false preserves legacy shader geometry.\nuniform bool uAirglowPreparedModels;\nuniform vec4 uAirglowModels[3];\nuniform vec3 uAirglowVertical;\n\n// Nonnegative RGB display proxies with Y=1, not measured line spectra.\nvec3 eagnColor(int layer){\n vec3 c=layer==0?vec3(1.,.20,.002):(layer==1?vec3(.16,1.,.015):vec3(1.,.015,.004));\n return c/dot(c,vec3(.2126,.7152,.0722));\n}\nvec4 eagnModel(float heightKm,float fwhmKm){\n float h=clamp(heightKm,1.,9700.);\n float R=1.+h*KM,F=clamp(fwhmKm,.05,min(200.,h))*KM;\n float w=F/0.5411961001461970*sqrt(max(0.,1.-F*F/(4.*R*R)));\n return vec4(R,R*w,sqrt(R*(R-w)),sqrt(R*(R+w)));\n}\nvec4 eagnLayer(int layer){\n if(uAirglowPreparedModels)return uAirglowModels[layer];\n float h=uAirglowPhysical?95.:clamp(uAirglow.x,10.,9500.);\n float width=uAirglowPhysical?1.:clamp(uAirglow.y,.05,200.)/10.;\n float offset=layer==0?-9.:(layer==1?0.:125.);\n float fwhm=layer==0?6.5:(layer==1?7.5:40.);\n return eagnModel(h+offset,fwhm*width);\n}\nvec3 eagnCd(){\n vec3 cd=max(uAirglowLux,vec3(0.))*0.3183098861837907;\n // Explicit ART-ONLY layer display balance; incoming lux remains physical.\n if(!uAirglowPhysical)cd*=vec3(2.5,1.,2.)*clamp(uAirglowGains,vec3(0.),vec3(1.e6))*clamp(uAirglow.z,0.,1.e6)*1200000.0;\n return cd;\n}\nfloat airglowOuterRadius(){\n if(!uAirglowEnabled)return 1.;\n vec3 cd=eagnCd();float outer=1.;\n for(int k=0;k<3;k++)if(cd[k]>0.)outer=max(outer,eagnLayer(k).w);\n return outer;\n}\nfloat eagnValue(float x,float D,float rootD,float Rw){\n float ax=abs(x),z=(D>=0.?(ax-rootD)*(ax+rootD):x*x-D)/Rw;\n float q=max(0.,1.-z*z);return q*q;\n}\nfloat eagnGL5(float lo,float hi,float D,float rootD,float Rw){\n if(hi<=lo)return 0.;\n float d=(hi-lo)*.5,c=lo+d;\n float s=.5688888888888889*eagnValue(c,D,rootD,Rw);\n s+=.2369268850561891*(eagnValue(c-.9061798459386640*d,D,rootD,Rw)+eagnValue(c+.9061798459386640*d,D,rootD,Rw));\n s+=.4786286704993665*(eagnValue(c-.5384693101056831*d,D,rootD,Rw)+eagnValue(c+.5384693101056831*d,D,rootD,Rw));\n return d*s;\n}\nfloat eagnColumn(vec4 m,float impact,float rayB,float lo,float hi){\n float D=(m.x-impact)*(m.x+impact),outer2=D+m.y;\n if(outer2<=0.)return 0.;\n float xo=sqrt(outer2),xi=sqrt(max(0.,D-m.y)),rootD=sqrt(max(0.,D));\n float l=lo+rayB,h=hi+rayB;\n float v=eagnGL5(max(l,-xo),min(h,-xi),D,rootD,m.y);\n v+=eagnGL5(max(l,xi),min(h,xo),D,rootD,m.y);\n if(v<=0.)return 0.; // Most parent steps do not cross this thin emitting layer.\n float vertical=eagnGL5(m.z,m.w,m.x*m.x,m.x,m.y);\n return v/max(vertical,1.e-12);\n}\n// v1.6.0 frame-only candidate: no per-layer cache arrays/vectors cross the parent march.\n// Per-fragment globals are private to the invocation and never survive a draw.\nbool eagnRayReady=false;\nfloat eagnRayB=0.,eagnRayImpact=0.;\nvoid airglowPrepareRay(vec3 ro,vec3 rd){\n if(!uAirglowEnabled||uAirglowRadianceUnit<=0.)return;\n eagnRayB=dot(ro,rd);eagnRayImpact=length(cross(ro,rd));eagnRayReady=true;\n}\nfloat eagnFrameColumn(vec4 m,float impact,float rayB,float lo,float hi,float preparedVertical){\n float D=(m.x-impact)*(m.x+impact),outer2=D+m.y;\n if(outer2<=0.)return 0.;\n float xo=sqrt(outer2),xi=sqrt(max(0.,D-m.y)),rootD=sqrt(max(0.,D));\n float l=lo+rayB,h=hi+rayB;\n float v=eagnGL5(max(l,-xo),min(h,-xi),D,rootD,m.y);\n v+=eagnGL5(max(l,xi),min(h,xo),D,rootD,m.y);\n if(v<=0.)return 0.;\n float vertical=uAirglowPreparedModels?preparedVertical:eagnGL5(m.z,m.w,m.x*m.x,m.x,m.y);\n return v/max(vertical,1.e-12);\n}\nvec3 airglowPreparedSegment(float lo,float hi){\n if(!eagnRayReady||!uAirglowEnabled||hi<=lo||uAirglowRadianceUnit<=0.)return vec3(0.);\n vec3 cd=eagnCd(),emission=vec3(0.);\n for(int k=0;k<3;k++){\n  if(cd[k]<=0.)continue;\n  vec4 m=eagnLayer(k);\n  float gate=uAirglowPhysical?1.:exp(-120.*clamp(uAirglowLimbFocus,0.,1.)*max(0.,1.-eagnRayImpact/m.x));\n  emission+=eagnColor(k)*(eagnFrameColumn(m,eagnRayImpact,eagnRayB,lo,hi,uAirglowVertical[k])*cd[k]*gate);\n }\n return emission/uAirglowRadianceUnit;\n}\nvec3 airglowSegment(vec3 ro,vec3 rd,float lo,float hi){\n if(!uAirglowEnabled||hi<=lo||uAirglowRadianceUnit<=0.)return vec3(0.);\n // Re-prepare explicitly for every compatibility call, so changing a ray inside an\n // invocation remains safe without storing six extra origin/direction scalars.\n airglowPrepareRay(ro,rd);return airglowPreparedSegment(lo,hi);\n}\nvec3 airglowSegmentWeight(vec3 extinction,float dt){\n vec3 tau=max(extinction,vec3(0.))*max(dt,0.),outWeight=vec3(1.);\n for(int c=0;c<3;c++){\n  float t=tau[c];outWeight[c]=t<.001?1.-t*.5+t*t/6.:(1.-exp(-t))/t;\n }\n return outWeight;\n}\n";
  const api=Object.freeze({version:'1.2.0',glsl,model,kernelRadius,gl5,shellIntervals,integrateLayer,limbWeight,
    segment,segmentWeight,outerRadius,resolve,calculateModelUniforms,defaults:DEFAULTS,
    uniformNames:Object.freeze(['uAirglowPreparedModels','uAirglowModels[0]','uAirglowVertical']),
    constants:Object.freeze({earthRadiusKm:EARTH_RADIUS_KM,km:KM,fwhmRoot:A,radianceUnit:RADIANCE_UNIT,
      layerOrder:LAYER_ORDER,layerHeightsKm:HEIGHTS,layerFwhmKm:FWHMS,lux:DEFAULT_LUX,verticalCdM2:VERTICAL_CD,
      greenRayleigh:250,amberRayleigh:80,redRayleigh:100,
      greenCdPerRayleigh:1.94e-7,amberCdPerRayleigh:1.4e-7,redCdPerRayleigh:4.55e-8,
      greenVerticalCdM2:VERTICAL_CD[1],amberVerticalCdM2:VERTICAL_CD[0],redVerticalCdM2:VERTICAL_CD[2],
      artDisplayGain:ART_DISPLAY_GAIN,artDisplayBalance:ART_DISPLAY_BALANCE,limbFocusStrength:LIMB_FOCUS_STRENGTH,
      greenRGB:GREEN_RGB,amberRGB:AMBER_RGB,redRGB:RED_RGB,colors:COLORS,y:Y,nodes:NODES,weights:WEIGHTS}),
    license:'Unlicense / public domain',reference:'Shadertoy/Polynomial airglow approx/Image.fx',
    colorModel:'Nonnegative linear Rec.709 RGB proxies with Y=1; not measured spectra',
    profileModel:'Illustrative three-layer Na amber / OI green / OI red benchmark; not an observational product',
    illuminanceModel:'Input is lux-equivalent vertical column; cd/m^2=lux/pi, not a whole-sky illuminance measurement',
    artisticModel:'Intensity/user gains times explicit ART_DISPLAY_GAIN and ART-only balance[amber2.5,green1,red2], plus ray-constant limb focus; not physical emission',
    attenuationModel:'Exact unattenuated polynomial column; parent short-step constant-extinction/source approximation'});
  if(typeof window==='object')window.EarthAirglow=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})();
