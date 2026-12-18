(function installEarthIfsDecode(root, wasmBase64) {
  'use strict';

  // Strictly recognized ECMWF cloud fields. Coverage is a fraction; column water is kg m^-2.
  const maxMessageBytes = 16 * 1024 * 1024;
  const maxPoints = 7_000_000;
  const millisecondsByUnit = {0: 60000, 1: 3600000, 2: 86400000, 10: 10800000, 11: 21600000,
    12: 43200000, 13: 1000, 14: 900000, 15: 1800000};
  // GRIB2 discipline/category/number + fixed-surface pair identify both quantity and units.
  // ECMWF open-data encodes total column liquid/ice from surface (1) to atmosphere top (8),
  // not as a fabricated cloud-cover field or an arbitrary single entire-atmosphere level (10).
  const parameters = Object.freeze({
    '6:193': Object.freeze({param:'lcc',units:'1',quantity:'low cloud cover',firstSurface:1,secondSurface:255,maxValue:1}),
    '6:194': Object.freeze({param:'mcc',units:'1',quantity:'medium cloud cover',firstSurface:1,secondSurface:255,maxValue:1}),
    '6:195': Object.freeze({param:'hcc',units:'1',quantity:'high cloud cover',firstSurface:1,secondSurface:255,maxValue:1}),
    '1:69': Object.freeze({param:'tclw',units:'kg m^-2',quantity:'total column cloud liquid water',firstSurface:1,secondSurface:8,maxValue:100}),
    '1:70': Object.freeze({param:'tciw',units:'kg m^-2',quantity:'total column cloud ice water',firstSurface:1,secondSurface:8,maxValue:100})
  });
  const windParameters = {
    '2:2': {param:'10u',units:'m s^-1',quantity:'10 metre eastward wind',firstSurface:103,secondSurface:255,maxValue:150},
    '2:3': {param:'10v',units:'m s^-1',quantity:'10 metre northward wind',firstSurface:103,secondSurface:255,maxValue:150}
  };
  let codec;

  function requireGrib(condition, message) {
    if (!condition) throw new Error(`IFS GRIB2: ${message}`);
  }

  function inspect(input, wind) {
    const bytes = ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
    const size = bytes.byteLength;
    const view = new DataView(bytes.buffer, bytes.byteOffset, size);
    const u8 = offset => view.getUint8(offset);
    const u16 = offset => view.getUint16(offset);
    const u32 = offset => view.getUint32(offset);
    const signedMagnitude = (number, signBit) => number < signBit ? number : -(number - signBit);

    requireGrib(size >= 16 + 4 && size <= maxMessageBytes, 'invalid message size');
    requireGrib(u32(0) === 0x47524942 && u8(7) === 2 && u32(size - 4) === 0x37373737, 'unexpected header or trailer');
    requireGrib(u8(6) === 0, 'expected the meteorological discipline');
    requireGrib(u32(8) === 0 && u32(12) === size, 'message length does not match input');

    const sections = new Map();
    const order = [1, 2, 3, 4, 5, 6, 7];
    for (let offset = 16, index = 0; offset < size - 4;) {
      requireGrib(offset + 5 <= size - 4, 'incomplete section header');
      const length = u32(offset), number = u8(offset + 4);
      if (order[index] === 2 && number !== 2) index++;
      requireGrib(number === order[index++] && length >= 5 && length <= size - 4 - offset, 'invalid section order or length');
      sections.set(number, {offset, length});
      offset += length;
    }
    for (const [section, length] of [[1, 21], [3, 72], [4, 34], [5, 25], [6, 6], [7, 5]]) {
      requireGrib(sections.get(section)?.length >= length, `missing or incomplete section ${section}`);
    }
    const identification = sections.get(1).offset;
    requireGrib(u16(identification + 5) === 98, 'expected ECMWF centre 98');
    const year = u16(identification + 12), month = u8(identification + 14), day = u8(identification + 15);
    const hour = u8(identification + 16), minute = u8(identification + 17), second = u8(identification + 18);
    const run = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    requireGrib(run.getUTCFullYear() === year && run.getUTCMonth() + 1 === month && run.getUTCDate() === day
      && run.getUTCHours() === hour && run.getUTCMinutes() === minute && run.getUTCSeconds() === second,
    'invalid forecast reference time');

    const grid = sections.get(3).offset;
    requireGrib(sections.get(3).length === 72 && u8(grid + 5) === 0 && u8(grid + 10) === 0 && u16(grid + 12) === 0,
      'expected regular latitude/longitude grid template 3.0');
    const width = u32(grid + 30), height = u32(grid + 34), count = width * height;
    requireGrib(width > 0 && height > 0 && count <= maxPoints && u32(grid + 6) === count, 'invalid grid dimensions');
    const basicAngle = u32(grid + 38), subdivisions = u32(grid + 42);
    const units = basicAngle && basicAngle !== 0xffffffff ? basicAngle / subdivisions : 0.000001;
    requireGrib(units > 0 && Number.isFinite(units) && (!basicAngle || basicAngle === 0xffffffff || subdivisions !== 0xffffffff), 'invalid grid angle scale');
    const degreeAt = offset => signedMagnitude(u32(grid + offset), 0x80000000) * units;
    const firstLat = degreeAt(46), firstLon = degreeAt(50), lastLat = degreeAt(55), lastLon = degreeAt(59);
    const dx = u32(grid + 63) * units, dy = u32(grid + 67) * units;
    const scanMode = u8(grid + 71);
    requireGrib(Math.abs(firstLat) <= 90.000001 && Math.abs(lastLat) <= 90.000001
      && Math.abs(firstLon) <= 360.000001 && Math.abs(lastLon) <= 360.000001
      && dx > 0 && dx <= 360 && dy > 0 && dy <= 180 && (scanMode & 15) === 0,
    'invalid grid geometry or unsupported scan flags');

    const product = sections.get(4).offset;
    const category=u8(product+9),number=u8(product+10),parameter=(wind?windParameters:parameters)[`${category}:${number}`];
    requireGrib(sections.get(4).length===34 && u16(product+5)===0 && u16(product+7)===0 && !!parameter,
      wind ? 'expected ECMWF 10u/10v using forecast template 4.0' : 'expected one of ECMWF lcc/mcc/hcc/tclw/tciw using forecast template 4.0');
    if (wind) requireGrib(!(u8(grid+54)&8), 'expected east/north wind components');
    requireGrib(u8(product+22)===parameter.firstSurface && u8(product+28)===parameter.secondSurface
      && u8(product+23)===(wind?0:255) && u32(product+24)===(wind?10:0xffffffff)
      && u8(product+29)===255 && u32(product+30)===0xffffffff,
      'unexpected fixed surfaces or level values for '+parameter.param);
    const {param,units:fieldUnits,quantity,maxValue}=parameter;
    const timeUnit = millisecondsByUnit[u8(product + 17)];
    const forecastDuration = signedMagnitude(u32(product + 18), 0x80000000) * timeUnit;
    const valid = new Date(run.getTime() + forecastDuration);
    requireGrib(forecastDuration >= 0 && Number.isFinite(valid.getTime()), 'invalid forecast lead time');

    const representation = sections.get(5).offset;
    requireGrib(sections.get(5).length === 25 && u32(representation + 5) === count && u16(representation + 9) === 42,
      'expected grid point data representation template 5.42');
    const reference = view.getFloat32(representation + 11);
    const binaryScale = 2 ** signedMagnitude(u16(representation + 15), 0x8000);
    const decimalScale = 10 ** -signedMagnitude(u16(representation + 17), 0x8000);
    const bits = u8(representation + 19), flags = u8(representation + 21);
    const block = u8(representation + 22), rsi = u16(representation + 23);
    const samples = sections.get(7);
    requireGrib(Number.isFinite(reference) && binaryScale > 0 && Number.isFinite(binaryScale)
      && decimalScale > 0 && Number.isFinite(decimalScale), 'invalid packing scales');
    requireGrib(sections.get(6).length === 6 && u8(sections.get(6).offset + 5) === 255, 'bitmaps are unsupported');
    requireGrib(bits === 0 ? samples.length === 5 : samples.length > 5 && bits <= 32
      && (flags & 0x81) === 0 && [8, 16, 32, 64].includes(block) && rsi > 0 && rsi <= 4096,
    'invalid or unsupported CCSDS packing parameters');

    return {width, height, firstLon, firstLat, lastLon, lastLat, dx, dy, scanMode,
      iScansNegatively: Boolean(scanMode & 0x80), jScansPositively: Boolean(scanMode & 0x40),
      jPointsAreConsecutive: Boolean(scanMode & 0x20), alternativeRowScanning: Boolean(scanMode & 0x10),
      runUTC: run.toISOString(), forecastHours: forecastDuration / 3600000, validUTC: valid.toISOString(), param,
      units:fieldUnits,quantity,physicalRange:[wind?-maxValue:0,maxValue],
      count, input: bytes.subarray(samples.offset + 5, samples.offset + samples.length), reference, binaryScale, decimalScale,
      bits, flags, block, rsi};
  }

  function decode(input) { return decodeField(input,false); }
  function decodeWind(input) { return decodeField(input,true); }

  async function decodeField(input,wind) {
    requireGrib(input instanceof ArrayBuffer || ArrayBuffer.isView(input), 'expected an ArrayBuffer or typed-array view');
    const {count,input:packed,reference,binaryScale,decimalScale,bits,flags,block,rsi,...grid}=inspect(input,wind);
    const {param,units:fieldUnits,quantity,physicalRange}=grid,[minAllowed,maxAllowed]=physicalRange;
    const rangeError=`${param} physical value outside ${minAllowed}..${maxAllowed} ${fieldUnits}`;
    const values = new Float32Array(count);
    if (bits === 0) {
      // ecCodes returns the unscaled reference for constant template-42 fields.
      requireGrib(Number.isFinite(reference)&&reference>=minAllowed&&reference<=maxAllowed,rangeError);
      values.fill(reference);
      return {...grid,values,observedMin:reference,observedMax:reference};
    }
    codec ??= WebAssembly.instantiate(Uint8Array.from(atob(wasmBase64), c => c.charCodeAt(0)))
      .then(({instance}) => instance.exports);
    const wasm = await codec;
    const base = wasm.heap_base();
    const start = Math.ceil((base + packed.length) / 4) * 4;
    const widthBytes = bits <= 8 ? 1 : bits <= 16 ? 2 : 4;
    const outBytes = count * widthBytes;
    const growPages = Math.ceil((start + outBytes - wasm.memory.buffer.byteLength) / 65536);
    if (growPages > 0) wasm.memory.grow(growPages);
    new Uint8Array(wasm.memory.buffer, base, packed.length).set(packed);
    const status = wasm.decode(base, packed.length, start, outBytes, bits, flags, block, rsi);
    requireGrib(status === 0, `CCSDS decode failed (${status})`);
    const Samples = widthBytes === 1 ? Uint8Array : widthBytes === 2 ? Uint16Array : Uint32Array;
    const unpacked = new Samples(wasm.memory.buffer, start, count);
    const maxCode = 2 ** bits - 1;
    const maxValue = Math.fround((maxCode * binaryScale + reference) * decimalScale);
    const minValue = Math.fround(reference * decimalScale);
    requireGrib(Number.isFinite(maxValue) && Number.isFinite(minValue), 'decoded values would overflow Float32');
    let observedMin=Infinity,observedMax=-Infinity;
    for (let i = 0; i < count; i++) {
      const value=(unpacked[i]*binaryScale+reference)*decimalScale;
      requireGrib(Number.isFinite(value)&&value>=minAllowed&&value<=maxAllowed,rangeError);
      values[i]=value;observedMin=Math.min(observedMin,value);observedMax=Math.max(observedMax,value);
    }
    return {...grid,values,observedMin,observedMax};
  }

  const api = Object.freeze({decode, decodeWind, workerSource: `(${installEarthIfsDecode.toString()})(globalThis,${JSON.stringify(wasmBase64)});`});
  root.EarthIfsDecode = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis,
  // libaec v1.1.6, 50b1537986a7394d5079ec427295614179d3eed6. See ifs-decode-LICENSE.txt.
  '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'
);
