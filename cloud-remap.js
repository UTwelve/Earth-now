/* Earth Now v1.0.0: bounded cloud-coverage remapping, shared by all three layers. */
(function (root) {
  'use strict';
  const unit = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
  function coverage(value, lower = 0, upper = 1) {
    const c = unit(value), lo = unit(lower), hi = unit(upper);
    // A floor of one removes the layer, including exact full coverage. No division by zero.
    return lo >= 1 || hi === 0 ? 0 : unit((c - lo) / (1 - lo)) * hi;
  }
  function combined(value, layerLower, layerUpper, totalLower = 0, totalUpper = 1) {
    return coverage(coverage(value, layerLower, layerUpper), totalLower, totalUpper);
  }
  function extinctionHalf(value) {
    const tau = -Math.log(Math.max(1 - unit(value), .005));
    if (tau < 6.2e-5) return 0;
    const exponent = Math.floor(Math.log2(tau));
    return (exponent + 15) * 1024 + Math.round((tau / 2 ** exponent - 1) * 1024);
  }
  function table(layerLower, layerUpper, totalLower = 0, totalUpper = 1) {
    const result = new Uint16Array(256);
    for (let i = 0; i < 256; i++) result[i] = extinctionHalf(combined(i / 255, layerLower, layerUpper, totalLower, totalUpper));
    return result;
  }
  const api = Object.freeze({ coverage, combined, extinctionHalf, table });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EarthCloudRemap = api;
})(typeof window === 'object' ? window : globalThis);
