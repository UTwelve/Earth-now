/* Screen-space lens response from the visible solar disk. */
(() => {
  'use strict';
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const relative = (a, b) => a.map((v, i) => v-b[i]);
  const length = v => Math.hypot(...v);
  const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
  const smooth = (lo,hi,x) => { const t = clamp((x-lo)/(hi-lo),0,1); return t*t*(3-2*t); };

  function diskVisibility(sunAngle, blockerAngle, separation) {
    if (separation >= sunAngle+blockerAngle) return 1;
    if (separation <= Math.abs(sunAngle-blockerAngle)) {
      return blockerAngle >= sunAngle ? 0 : 1-(blockerAngle/sunAngle)**2;
    }
    const x = separation*separation + sunAngle*sunAngle - blockerAngle*blockerAngle;
    const y = separation*separation + blockerAngle*blockerAngle - sunAngle*sunAngle;
    const lens = Math.max(0,(-separation+sunAngle+blockerAngle)*(separation+sunAngle-blockerAngle)*
      (separation-sunAngle+blockerAngle)*(separation+sunAngle+blockerAngle));
    const overlap = sunAngle**2*Math.acos(clamp(x/(2*separation*sunAngle),-1,1)) +
      blockerAngle**2*Math.acos(clamp(y/(2*separation*blockerAngle),-1,1)) - .5*Math.sqrt(lens);
    return clamp(1-overlap/(Math.PI*sunAngle**2),0,1);
  }

  function projectSun(camera, bodies, aspect, {moonVisible=true, atmosphereThickness=1, fixedExposure=false}={}) {
    const toSun = relative(bodies.sun,camera.origin);
    const distance = length(toSun), z = dot(toSun,camera.forward);
    if (z <= 0 || distance <= bodies.sunRadius) return null;
    const projection=camera.screenScale??.82842712;
    const center=camera.screenCenterX??(aspect>1.35?.53:.47);
    const x=dot(toSun,camera.right)/(projection*z);
    const y=dot(toSun,camera.up)/(projection*z);
    const edge=Math.max(Math.abs(x/aspect+center-.5),Math.abs(y));
    if (edge >= .61 && !fixedExposure) return null;
    const direction = toSun.map(v=>v/distance);
    const sunAngle = Math.asin(bodies.sunRadius/distance);
    let visibility = 1;
    let limbTint = 0;
    const blockers = [{vector:camera.origin.map(v=>-v), radius:1, atmosphere:true}];
    if (moonVisible) blockers.push({vector:relative(bodies.moon,camera.origin),radius:bodies.moonRadius});
    for (const blocker of blockers) {
      const r = length(blocker.vector), along = dot(direction,blocker.vector);
      if (along <= 0 || along >= distance) continue;
      if (r <= blocker.radius) return null;
      const separation = Math.acos(clamp(along/r,-1,1));
      const angularRadius = Math.asin(blocker.radius/r);
      visibility = Math.min(visibility,diskVisibility(sunAngle,angularRadius,separation));
      if (blocker.atmosphere) {
        const outer = Math.asin(Math.min(.9999,(1+90/6371*atmosphereThickness)/r));
        // Smooth optical response through the projected limb of the atmosphere.
        limbTint = 1-smooth(angularRadius-sunAngle*.2,Math.max(outer,angularRadius+sunAngle*.25)+sunAngle*.5,separation);
      }
    }
    // Fixed mode keeps irradiance independent of screen position. Cull when the optical effect is offscreen.
    const radius=Math.tan(sunAngle)/projection;
    if(fixedExposure&&(Math.abs(x+(center-.5)*aspect)>.5*aspect+radius+.16||Math.abs(y)>.5+radius+.16))return null;
    const framing=fixedExposure?1:1-smooth(.46,.61,edge);
    return {x,y,center,radius,
      power:visibility*(1-.53*limbTint)*framing,limbTint,visibility};
  }

  const fragment = `#version 300 es
precision highp float;
out vec4 fragColor;
uniform vec2 resolution;
uniform vec2 sun;
uniform float intensity, radius, limbTint, centerX;

vec2 ghosts(vec2 p, float center, float r) {
  vec2 q = p - sun*center;
  float d = length(q);
  vec2 axis = sun/max(length(sun),.001);
  float blade = max(abs(q.x),max(abs(dot(q,vec2(.5,.8660254))),abs(dot(q,vec2(.5,-.8660254)))));
  float rimDistance = (blade-r)/(r*.20+.001);
  float ring = exp(-rimDistance*rimDistance);
  float core = (1.-smoothstep(r*.5,r*1.04,d))*.22;
  float rim = mix(.4,1.,smoothstep(-.7,.9,dot(q,axis)/max(r,.001)));
  return vec2(core,ring*rim);
}
void main() {
  float aspect = resolution.x/resolution.y;
  vec2 p = gl_FragCoord.xy/resolution.y - vec2(centerX*aspect,.5);
  vec2 q = p-sun;
  float d = length(q);
  // v0.0.46：光晕从日面边缘起算、以像素为单位，FOV 缩小（日面变大）时不再膨胀成整块亮斑，也不叠加到日面内部。
  float px = max(d-radius,0.)*resolution.y;
  float outside = smoothstep(radius-1./resolution.y,radius+1.5/resolution.y,d);
  float core = exp(-px/7.)*.30*outside;
  float e = max(d-radius,0.);
  float glow = (exp(-e/.034)*.135 + exp(-e/.093)*.026)*mix(.35,1.,outside);
  float streak = exp(-abs(q.y)/.0022 - abs(q.x)/.125)*.075;
  float star = exp(-abs(q.x)/.0025-abs(q.y)/.048)*.039;
  vec3 tint = mix(vec3(1.,.83,.63),vec3(1.,.52,.25),limbTint);
  vec3 result = (core+glow)*tint + streak*vec3(.70,.84,1.) + star*tint;
  float axisWeight = smoothstep(.018,.21,length(sun));
  vec2 a = ghosts(p,-.32,.017), b = ghosts(p,-.70,.031), c = ghosts(p,.27,.010);
  float wide = length(p+sun*.95);
  float ringDistance = (wide-.072)/.007;
  float ring = exp(-ringDistance*ringDistance)*.018;
  result += axisWeight*(vec3(1.,.56,.31)*dot(a,vec2(.13,.06)) + vec3(.39,.8,.84)*dot(b,vec2(.08,.067))
      + vec3(.64,.74,1.)*dot(c,vec2(.12,.07)) + ring*vec3(.49,.67,1.));
  fragColor = vec4(result*intensity,0.);
}`;

  function create(gl, vertex, shader) {
    let vs, fs, program;
    try {
      vs=shader(gl.VERTEX_SHADER,vertex);
      fs=shader(gl.FRAGMENT_SHADER,fragment);
      program=gl.createProgram();
      if (!program) throw Error('无法创建太阳镜头光晕程序');
      gl.attachShader(program,vs);
      gl.attachShader(program,fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)||'无法链接太阳镜头光晕程序');
    } catch (error) {
      if (program) gl.deleteProgram(program);
      throw error;
    } finally {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
    }
    const location = Object.fromEntries(['resolution','sun','intensity','radius','limbTint','centerX'].map(name=>[name,gl.getUniformLocation(program,name)]));
    return function draw(lens, strength, sceneProgram) {
      // All scene passes render without blending. Restore the default blend function after the overlay.
      gl.useProgram(program);
      try {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE,gl.ONE);
        gl.uniform2f(location.resolution,gl.canvas.width,gl.canvas.height);
        gl.uniform2f(location.sun,lens.x,lens.y);
        gl.uniform1f(location.intensity,strength*lens.power);
        gl.uniform1f(location.radius,lens.radius);
        gl.uniform1f(location.limbTint,lens.limbTint);
        gl.uniform1f(location.centerX,lens.center);
        gl.drawArrays(gl.TRIANGLES,0,3);
      } finally {
        gl.blendFunc(gl.ONE,gl.ZERO);
        gl.disable(gl.BLEND);
        gl.useProgram(sceneProgram);
      }
    };
  }

  // ---- v0.0.46 real star field (Yale BSC5, assets/stars-bsc5.js) ----
  // Stars are J2000 EQJ unit vectors; the matrix maps EQJ -> world with exactly the
  // astronomy-time.js chain used for Sun/Moon: Rotation_EQJ_EQD, sidereal time,
  // Earth-fixed [-x, z, y], then app.js earthToWorld(m,.).
  function bvColor(bv) {
    const t = 4600*(1/(.92*bv+1.7)+1/(.92*bv+.62)), h = Math.max(1000,Math.min(40000,t))/100;
    // Tanner Helland blackbody fit, normalised and slightly desaturated for display.
    let r = h<=66 ? 1 : clamp(329.7*Math.pow(h-60,-.1332)/255,0,1);
    let g = h<=66 ? clamp((99.47*Math.log(h)-161.12)/255,0,1) : clamp(288.1*Math.pow(h-60,-.0755)/255,0,1);
    let b = h>=66 ? 1 : h<=19 ? 0 : clamp((138.52*Math.log(h-10)-305.04)/255,0,1);
    const m = Math.max(r,g,b,1e-6); r/=m; g/=m; b/=m;
    return [.35+.65*r,.35+.65*g,.35+.65*b];
  }
  function decodeCatalog(catalog) {
    const bin = typeof atob==='function' ? Uint8Array.from(atob(catalog.data),c=>c.charCodeAt(0)) : new Uint8Array(Buffer.from(catalog.data,'base64'));
    const view = new DataView(bin.buffer,bin.byteOffset,bin.byteLength), n = catalog.count, out = new Float32Array(n*7);
    for (let i=0;i<n;i++) {
      const o=i*catalog.stride, ra=view.getUint16(o,true)/65536*2*Math.PI, de=view.getInt16(o+2,true)/32767*Math.PI/2;
      const v=bin[o+4]/20-2, bv=bin[o+5]/80-.5, c=bvColor(bv), k=i*7;
      out[k]=Math.cos(de)*Math.cos(ra); out[k+1]=Math.cos(de)*Math.sin(ra); out[k+2]=Math.sin(de);
      out[k+3]=c[0]; out[k+4]=c[1]; out[k+5]=c[2]; out[k+6]=v;
    }
    return out;
  }
  function eqjToWorld(A, date, m) {
    const rotation=A.Rotation_EQJ_EQD(date), theta=A.SiderealTime(date)*Math.PI/12, c=Math.cos(theta), s=Math.sin(theta);
    const cols=[[1,0,0],[0,1,0],[0,0,1]].map(e=>{
      const v=A.RotateVector(rotation,new A.Vector(e[0],e[1],e[2],A.MakeTime(date)));
      const x=c*v.x+s*v.y, y=-s*v.x+c*v.y, f=[-x,v.z,y];
      return [m[0]*f[0]+m[1]*f[1]+m[2]*f[2],m[3]*f[0]+m[4]*f[1]+m[5]*f[2],m[6]*f[0]+m[7]*f[1]+m[8]*f[2]];
    });
    return new Float32Array([...cols[0],...cols[1],...cols[2]]);
  }
  const starVertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 aDir;
layout(location=1) in vec3 aColor;
layout(location=2) in float aMag;
uniform mat3 uEqjToWorld;
uniform vec3 uOrigin,uRight,uUp,uForward,uMoon;
uniform float uProjection,uCenterX,uAspect,uPixelScale,uOccluder,uMoonRadius,uGain;
  // x: photopic V=0 lux, y: scene exposure, z: radians per center pixel, w: luminance per scene unit.
  uniform vec4 uStarPhotometry;
vec3 stellarLinear(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
out vec3 vColor; out float vSigma; out float vSize; out float vPhysical;
bool hits(vec3 ro,vec3 rd,vec3 c,float r){vec3 d=c-ro;float t=dot(d,rd);return t>0.&&dot(d,d)-t*t<r*r;}
void main(){
  vec3 d=normalize(uEqjToWorld*aDir);float z=dot(d,uForward);
  gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;vColor=vec3(0.);vSigma=1.;vSize=1.;vPhysical=0.;
  if(z<=1.e-4||hits(uOrigin,d,vec3(0.),uOccluder)||(uMoonRadius>0.&&hits(uOrigin,d,uMoon,uMoonRadius)))return;
  vec2 p=vec2(dot(d,uRight),dot(d,uUp))/(uProjection*z);
  // Perceptual magnitude response (flux^0.45): Sirius ~1.0 peak, V=6.5 ~0.04.
  float b=.34*pow(10.,-.18*aMag)*uGain;
  float sigma=uPixelScale*(.60+.17*max(0.,4.5-aMag));
  vSize=clamp(ceil(sigma*6.)+1.,2.,32.);
  vColor=aColor*b;vSigma=sigma;gl_PointSize=vSize;
  if(uStarPhotometry.x>0.){
   // A point source has integrated illuminance, not a surface luminance. Distribute it over
   // a normalized PSF; the rectilinear solid-angle Jacobian is z^3.
   float stellarLux=uStarPhotometry.x*pow(10.,-.4*aMag);
   float effectivePSFSolidAngle=6.28318530718*sigma*sigma*pow(uStarPhotometry.z,2.)*z*z*z;
   float peak=stellarLux/max(effectivePSFSolidAngle*uStarPhotometry.w,1.e-12);
   vec3 linearColor=stellarLinear(aColor);vColor=linearColor/dot(linearColor,vec3(.2126,.7152,.0722))*peak*uGain;
   vPhysical=1.;
  }
  gl_Position=vec4(2.*(p.x+uCenterX*uAspect)/uAspect-1.,2.*p.y,0.,1.);
}`;
  const starFragment = `#version 300 es
precision highp float;
in vec3 vColor; in float vSigma; in float vSize; in float vPhysical; out vec4 fragColor;
void main(){
  vec2 q=(gl_PointCoord-.5)*vSize;
  vec3 c=vColor*exp(-.5*dot(q,q)/(vSigma*vSigma));
   // Physical stars remain linear and share the final scene exposure/tone pass.
   fragColor=vec4(c,0.);
}`;
  function createStars(gl, shader, catalog = (typeof window==='object'?window.EARTH_STAR_CATALOG:null)) {
    if (!catalog) throw Error('星表资产未载入');
    const data=decodeCatalog(catalog);
    let vs, fs, program;
    try {
      vs=shader(gl.VERTEX_SHADER,starVertex); fs=shader(gl.FRAGMENT_SHADER,starFragment);
      program=gl.createProgram(); if (!program) throw Error('无法创建星表程序');
      gl.attachShader(program,vs); gl.attachShader(program,fs); gl.linkProgram(program);
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)||'无法链接星表程序');
    } catch (error) { if (program) gl.deleteProgram(program); throw error; }
    finally { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); }
    const previousVao=gl.getParameter(gl.VERTEX_ARRAY_BINDING), vao=gl.createVertexArray(), buffer=gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER,buffer); gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,3,gl.FLOAT,false,28,12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2,1,gl.FLOAT,false,28,24);
    gl.bindVertexArray(previousVao); gl.bindBuffer(gl.ARRAY_BUFFER,null);
    const names=['uEqjToWorld','uOrigin','uRight','uUp','uForward','uMoon','uProjection','uCenterX','uAspect','uPixelScale','uOccluder','uMoonRadius','uGain','uStarPhotometry'];
    const u=Object.fromEntries(names.map(n=>[n,gl.getUniformLocation(program,n)]));
    let cachedMs=NaN, cachedKey='', matrix=null;
    return function drawStars(camera, bodies, m, {date, moonVisible=true, atmosphereThickness=1, gain=1, photometry=null, sceneProgram=null, sceneVao=null}={}) {
      const A=typeof window==='object'?window.Astronomy:null; if (!A||!date||gain<=0) return 0;
      const ms=+date, key=Array.from(m).join(',');
      // Sidereal motion is ~15"/s; refresh once per second or whenever the view matrix changes.
      if (!matrix||Math.abs(ms-cachedMs)>1000||key!==cachedKey) { matrix=eqjToWorld(A,date,m); cachedMs=ms; cachedKey=key; }
      gl.useProgram(program); gl.bindVertexArray(vao);
      try {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE);
        gl.uniformMatrix3fv(u.uEqjToWorld,false,matrix);
        gl.uniform3fv(u.uOrigin,camera.origin); gl.uniform3fv(u.uRight,camera.right); gl.uniform3fv(u.uUp,camera.up); gl.uniform3fv(u.uForward,camera.forward);
        gl.uniform3fv(u.uMoon,bodies.moon); gl.uniform1f(u.uMoonRadius,moonVisible?bodies.moonRadius:0);
        gl.uniform1f(u.uProjection,camera.screenScale??.82842712); gl.uniform1f(u.uCenterX,camera.screenCenterX??.5); gl.uniform1f(u.uAspect,gl.canvas.width/gl.canvas.height);
        gl.uniform1f(u.uPixelScale,Math.max(1,gl.canvas.height/1080)); gl.uniform1f(u.uOccluder,photometry?1:1+90/6371*atmosphereThickness); gl.uniform1f(u.uGain,gain);
        gl.uniform4f(u.uStarPhotometry,photometry?.references.starV0Lux??0,photometry?.exposure??0,
          (camera.screenScale??.82842712)/gl.canvas.height,photometry?.references.sceneUnitCdM2??1);
        gl.drawArrays(gl.POINTS,0,catalog.count);
      } finally {
        gl.blendFunc(gl.ONE,gl.ZERO); gl.disable(gl.BLEND);
        gl.bindVertexArray(sceneVao); gl.useProgram(sceneProgram);
      }
      return catalog.count;
    };
  }

  const api = {create,projectSun,diskVisibility,createStars,decodeCatalog,eqjToWorld,bvColor};
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
    if(require.main===module){
      const assert=require('node:assert/strict');
      const camera={origin:[0,0,8],forward:[0,0,-1],right:[1,0,0],up:[0,1,0],screenScale:.82,screenCenterX:.5};
      const bodies={sun:[6000,0,-23000],sunRadius:109,moon:[0,0,0],moonRadius:.27};
      const rotate=theta=>({...camera,forward:[Math.sin(theta),0,-Math.cos(theta)],right:[Math.cos(theta),0,Math.sin(theta)]});
      const centered=rotate(.255),edge=rotate(-.34);
      const fixed={fixedExposure:true};
      assert.equal(projectSun(centered,bodies,1.6,fixed).power,1);
      assert.equal(projectSun(edge,bodies,1.6,fixed).power,1);
      assert.ok(projectSun(edge,bodies,1.6).power<1);
      assert.equal(projectSun(rotate(-.8),bodies,1.6,fixed),null);
      const behindEarth={...bodies,sun:[0,0,-23000]};
      assert.equal(projectSun(camera,behindEarth,1.6,fixed).power,0);
      const occulted={...bodies,moon:[12,0,8+(bodies.sun[2]-8)*.002]};
      assert.equal(projectSun(centered,occulted,1.6,fixed).power,0);
      assert.equal(projectSun(centered,occulted,1.6,{...fixed,moonVisible:false}).power,1);
      console.log('Fixed solar lens and occultation checks passed');
    }
  }
  if (typeof window === 'object') window.EarthSunLens = api;
})();
