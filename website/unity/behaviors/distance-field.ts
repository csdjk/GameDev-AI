// Exact separable squared Euclidean distance transform for a 1-D row or column.
function edt(
  f: Float64Array,
  out: Float64Array,
  n: number,
  v: Int32Array,
  z: Float64Array,
) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let cut = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]));
    while (cut <= z[k]) {
      k--;
      cut = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]));
    }
    k++;
    v[k] = q;
    z[k] = cut;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    out[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}
export function distanceToSite(mask: Uint8Array, w: number, h: number, site: number) {
  const n = Math.max(w, h),
    f = new Float64Array(n),
    o = f.slice(),
    v = new Int32Array(n),
    z = new Float64Array(n + 1),
    d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = mask[y * w + x] === site ? 0 : 1e10;
    edt(f, o, w, v, z);
    for (let x = 0; x < w; x++) d[y * w + x] = o[x];
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = d[y * w + x];
    edt(f, o, h, v, z);
    for (let y = 0; y < h; y++) d[y * w + x] = Math.sqrt(o[y]);
  }
  return d;
}
