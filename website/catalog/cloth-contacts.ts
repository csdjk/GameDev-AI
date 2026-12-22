// A particle's exclusion radius covers the gaps between the yarns of a resting
// grid. Only resolve contacts between patches that can fold over each other.
export function clothContacts(spacing: number, pos: Float32Array, previous: Float32Array,
    neighbors: (u: number, v: number) => boolean) {
  const gap = spacing * 1.08, reach = spacing * 1.85;
  const head = new Int32Array(32 ** 3), next = new Int32Array(pos.length / 3);
  const pairs: number[] = [];
  let count = 0;
  function cell(x: number, y: number, z: number) {
    return (x & 31) | ((y & 31) << 5) | ((z & 31) << 10);
  }
  function collect() {
    // Hash the predicted positions once per substep. Keep a margin for motion
    // during the constraint sweeps and reject distant hash aliases by distance.
    head.fill(-1);
    count = 0;
    for (let v = 0; v < next.length; v++) {
      const i = 3*v, x = pos[i], y = pos[i+1], z = pos[i+2];
      const cx = Math.floor(x/reach), cy = Math.floor(y/reach), cz = Math.floor(z/reach);
      for (let a = cx-1; a <= cx+1; a++)
        for (let b = cy-1; b <= cy+1; b++)
          for (let c = cz-1; c <= cz+1; c++) {
            for (let u = head[cell(a,b,c)]; u >= 0; u = next[u]) {
              const j = 3*u, dx = x-pos[j], dy = y-pos[j+1], dz = z-pos[j+2];
              if (dx*dx + dy*dy + dz*dz < reach*reach && !neighbors(u,v)) {
                pairs[count++] = i;
                pairs[count++] = j;
              }
            }
          }
      const bucket = cell(cx,cy,cz);
      next[v] = head[bucket];
      head[bucket] = v;
    }
  }
  function separate() {
    for (let k = 0; k < count; k += 2) {
      const i = pairs[k], j = pairs[k+1];
      let x = pos[i]-pos[j], y = pos[i+1]-pos[j+1], z = pos[i+2]-pos[j+2];
      const d2 = x*x + y*y + z*z;
      if (d2 >= gap*gap) continue;
      const px = previous[i]-previous[j], py = previous[i+1]-previous[j+1], pz = previous[i+2]-previous[j+2];
      const dot = px*x + py*y + pz*z;
      let scale: number;
      if (dot <= 0) {
        // A fast pull crossed the contact plane. Restore the original ordering.
        const length = Math.sqrt(px*px + py*py + pz*pz);
        if (length < 1e-8) continue;
        scale = .5 * (gap - dot / length) / length;
        x = px; y = py; z = pz;
      } else {
        scale = .5 * (gap / Math.sqrt(d2) - 1);
      }
      pos[i] += x*scale; pos[j] -= x*scale;
      pos[i+1] += y*scale; pos[j+1] -= y*scale;
      pos[i+2] += z*scale; pos[j+2] -= z*scale;
    }
  }
  return { collect, separate };
}
