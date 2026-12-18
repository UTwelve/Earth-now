(function (root) {
  'use strict';
  const enabled = {infraRoutes:false, infraCables:false, infraPlants:false};
  function apply(properties) {
    for (const key of Object.keys(enabled)) {
      const value = properties?.[key]?.value;
      if (typeof value === 'boolean') enabled[key] = value;
    }
  }

  // Same unit-sphere branch as poi.project, without its per-vertex vector allocations.
  const normals = new WeakMap();
  function vectors(points, stride) {
    let unit = normals.get(points);
    if (unit) return unit;
    unit = new Float64Array(3*points.length/stride);
    for (let i=0, j=0; i<points.length; i+=stride, j+=3) {
      const lon = points[i]*(Math.PI/180), lat = points[i+1]*(Math.PI/180);
      unit[j] = -Math.cos(lat)*Math.cos(lon);
      unit[j+1] = Math.sin(lat);
      unit[j+2] = Math.cos(lat)*Math.sin(lon);
    }
    normals.set(points,unit);
    return unit;
  }
  function surfaceProject({matrix:m,camera,rasterWidth,rasterHeight},w,h) {
    const {origin:o,forward:f,right:r,up:u} = camera;
    const aspect = rasterWidth/rasterHeight, scale = camera.screenScale ?? .82842712;
    const cx = w*(camera.screenCenterX ?? (aspect>1.35 ? .53 : .47));
    return (v,i) => {
      const a=v[i], b=v[i+1], c=v[i+2];
      const x=a*m[0]+b*m[1]+c*m[2], y=a*m[3]+b*m[4]+c*m[5], z=a*m[6]+b*m[7]+c*m[8];
      if (x*o[0]+y*o[1]+z*o[2] <= 1.001) return null;
      const dx=x-o[0], dy=y-o[1], dz=z-o[2], depth=dx*f[0]+dy*f[1]+dz*f[2];
      if (depth<=0) return null;
      return [cx+(dx*r[0]+dy*r[1]+dz*r[2])*w/(aspect*scale*depth),
              h*.5-(dx*u[0]+dy*u[1]+dz*u[2])*h/(scale*depth)];
    };
  }

  // One stroke per dataset limits opacity even where dozens of connections overlap.
  function lines(ctx, project, w, h, paths, limit, color, thickness) {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    for (const path of paths) {
      if (limit < path.length / 2) break;
      limit -= path.length / 2;
      const unit = project.fast && vectors(path,2);
      let prev = null, continuing = false;
      for (let i=0, j=0; i<path.length; i+=2, j+=3) {
        const p = unit ? project.fast(unit,j) : project.map(path[i],path[i+1]);
        // A null sample must break the path, not draw a chord through the globe.
        if (prev && p && !(prev[0]<-1 && p[0]<-1 || prev[0]>w+1 && p[0]>w+1 ||
                           prev[1]<-1 && p[1]<-1 || prev[1]>h+1 && p[1]>h+1)) {
          if (!continuing) ctx.moveTo(prev[0],prev[1]);
          ctx.lineTo(p[0],p[1]);
          continuing = true;
        } else continuing = false;
        prev = p;
      }
    }
    ctx.stroke();
  }

  const occupied = new Set();
  function plants(ctx, project, w, h, points) {
    const cell = Math.max(9, Math.min(w,h)/85), columns = Math.ceil(w/cell);
    occupied.clear();
    ctx.fillStyle = 'rgba(255,213,112,.82)';
    ctx.beginPath();
    const unit = project.fast && vectors(points,3);
    // Capacity descending: the largest visible station wins each screen cell.
    for (let i=0; i<Math.min(points.length, 3200*3) && occupied.size<720; i+=3) {
      const p = unit ? project.fast(unit,i) : project.map(points[i],points[i+1]);
      if (!p || p[0]<0 || p[0]>=w || p[1]<0 || p[1]>=h) continue;
      const key = Math.floor(p[1]/cell)*columns + Math.floor(p[0]/cell);
      if (occupied.has(key)) continue;
      occupied.add(key);
      const size = points[i+2]>=2000 ? 3.5 : points[i+2]>=500 ? 2.5 : 1.75;
      ctx.rect(p[0]-size/2,p[1]-size/2,size,size);
    }
    ctx.fill();
  }

  function draw(ctx, map, width, height, now, pose) {
    const data = root.EarthInfraData;
    if (!data || !(enabled.infraRoutes || enabled.infraCables || enabled.infraPlants)) return;
    const project = {map,fast:pose && surfaceProject(pose,width,height)};
    ctx.save();
    ctx.setLineDash([]);
    if (enabled.infraRoutes) lines(ctx,project,width,height,data.routes,4000,'rgba(211,172,255,.48)',.85);
    if (enabled.infraCables) lines(ctx,project,width,height,data.cables,7800,'rgba(68,231,234,.68)',1.1);
    if (enabled.infraPlants) plants(ctx,project,width,height,data.plants);
    ctx.restore();
  }
  root.EarthInfra = {apply,draw};
})(window);
