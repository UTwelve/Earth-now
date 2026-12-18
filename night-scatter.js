/* Earth Now v1.9.0: VIIRS runtime scatter approximation.
 * Samples the existing area-average mip pyramid with overlapping normalized taps.
 * This is NOT a separately prebaked Gaussian texture, and costs five lookups.
 * Longitude UV spans 360 degrees while latitude UV spans 180 degrees: corrected
 * offset ratio avoids the equatorial 1.85x horizontal variance of the failed version.
 * Tests cover tier consistency, constant radiance, impulses and the antimeridian;
 * these do not establish globally isotropic spherical Gaussian scattering.
 */
(function (root) {
 'use strict';
 const LEGACY = !!root.EARTH_NIGHT_SCATTER_LEGACY;
 const pyramid = `
vec3 viirsBlurredNight(vec2 uv, float radius) {
 // Outside the VIIRS latitude band there is no data.
 float lat = uv.y * 180.0 - 90.0;
 if (lat > uViirsGeo.y || lat < uViirsGeo.w) return vec3(0.0);
 vec2 size = vec2(textureSize(uViirsBase, 0));
 float maxLod = log2(max(size.x, size.y));
 // radius is expressed in 2048-row reference texels (shaders.js call sites); convert to an
 // angular fraction of the latitude span, then to texels at THIS tier for a consistent blur.
 float angular = max(radius, 0.0) / 2048.0;            // fraction of the 180-degree span
 float texels  = angular * size.y;                     // tier-correct kernel size in texels
 if (texels <= 1.0) {
  // Sharpest request: a single prefiltered tap at base resolution, no cross.
  return viirsDisplayEmission(max(0.0, textureLod(uViirsBase, vec2(fract(uv.x), 1.0 - uv.y), 0.0).r) * uViirsScale);
 }
 float lod = clamp(log2(texels), 0.0, maxLod);
 // Add four overlapping prefiltered taps around the central trilinear sample,
 // one mip level finer than the centre. The result is an
 // overlapping area-filtered approximation; not a true Gaussian bake.
 float inner = clamp(lod - 1.0, 0.0, maxLod);
 float cosLat = max(cos(radians(lat)), 0.05);
 float du = (angular * 0.25) / cosLat;                  // half-kernel in u (longitude), lat-corrected
 float dv = angular * 0.5;                             // half-kernel in v (latitude)
 vec2 st = vec2(fract(uv.x), 1.0 - uv.y);
 float r = (1.0 / 3.0) * max(0.0, textureLod(uViirsBase, st, lod).r);
 r += (1.0 / 6.0) * max(0.0, textureLod(uViirsBase, vec2(fract(st.x + du), st.y), inner).r);
 r += (1.0 / 6.0) * max(0.0, textureLod(uViirsBase, vec2(fract(st.x - du), st.y), inner).r);
 r += (1.0 / 6.0) * max(0.0, textureLod(uViirsBase, vec2(st.x, clamp(st.y + dv, 0.0, 1.0)), inner).r);
 r += (1.0 / 6.0) * max(0.0, textureLod(uViirsBase, vec2(st.x, clamp(st.y - dv, 0.0, 1.0)), inner).r);
 return viirsDisplayEmission(r * uViirsScale);
}
`;
 // Retained legacy 5-tap (tangent-plane offsets) for A/B comparison and as a safety net.
 const legacy = `
vec3 viirsBlurredNight(vec2 uv, float radius) {
 const float latSpan = 3.141592653589793;
 float angularRadius = clamp(radius * (latSpan / 2048.0), 0.0, 0.24);
 if (angularRadius <= 0.0) return viirsDisplayEmission(viirsBaseRadiance(uv, 0.0));
 float footprint = angularRadius * 0.72;
 float latitudeCos = max(sin(uv.y * latSpan), 0.20);
 vec2 offset = vec2(0.36 * angularRadius / (latSpan * latitudeCos), 0.72 * angularRadius / latSpan);
 float radiance = 0.40 * viirsBaseRadiance(uv, footprint);
 for (int tap = 0; tap < 4; tap++) {
   vec2 axis = tap < 2 ? vec2(offset.x, 0.0) : vec2(0.0, offset.y);
   vec2 sampleUv = uv + ((tap & 1) == 0 ? axis : -axis);
   radiance += 0.15 * viirsBaseRadiance(sampleUv, footprint);
 }
 return viirsDisplayEmission(radiance);
}
`;
 const api = Object.freeze({ glsl: LEGACY ? legacy : pyramid, pyramidGlsl: pyramid, legacyGlsl: legacy });
 if (typeof module === 'object' && module.exports) module.exports = api;
 else root.EarthNightScatter = api;
})(typeof window === 'object' ? window : globalThis);
