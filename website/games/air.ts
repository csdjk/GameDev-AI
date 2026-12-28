// Lengths are in film widths. The height field shares the film's top-left origin.
const W = 200,
  H = 420,
  R = 0.128;
const directions = Array.from({ length: 16 }, (_, i) => ({
  x: Math.cos((i * Math.PI) / 8),
  y: Math.sin((i * Math.PI) / 8),
}));

function inside(x: number, y: number) {
  const dx = Math.max(0, Math.abs(x - 0.5) - (0.5 - R));
  const dy = Math.max(0, Math.abs(y - 1.05) - (1.05 - R));
  return dx * dx + dy * dy <= R * R && x >= 0 && y >= 0 && x < 1 && y < 2.1;
}

// Both rounded rectangles are convex, so their overlap has at most one
// interval per row. Rasterize these limits once instead of rotating pixels.
function overlap(contains: typeof inside) {
  const left = new Uint16Array(H),
    right = new Uint16Array(H);
  for (let j = 0; j < H; ++j) {
    const y = (j + 0.5) / W;
    let lo = 0,
      hi = W;
    while (lo < hi && !contains((lo + 0.5) / W, y)) ++lo;
    while (hi > lo && !contains((hi - 0.5) / W, y)) --hi;
    left[j] = lo;
    right[j] = hi;
  }
  return { contains, left, right };
}

const aligned = overlap(inside);

// The trapped volume of a shallow cap scales with footprint times height.
// The film limits peak height for large pockets. Constants common to all
// pockets cancel when dividing or combining volumes.
const heightLimit = 0.11;
const volume = (r: number) => r * r * Math.sqrt(Math.min(1, r / heightLimit));
const radius = (v: number) => (v < heightLimit ** 2 ? Math.pow(v * Math.sqrt(heightLimit), 0.4) : Math.sqrt(v));

type Pocket = {
  x: number;
  y: number;
  r: number;
  // Traceless strain matrix [a b; b -a]. Compression is positive.
  a: number;
  b: number;
  // Vector to the open edge while venting.
  outletX: number;
  outletY: number;
};

function pocket(x: number, y: number, r: number): Pocket {
  return { x, y, r, a: 0, b: 0, outletX: 0, outletY: 0 };
}

function venting(p: Pocket) {
  return p.outletX !== 0 || p.outletY !== 0;
}

// Residual film tension gently stretches the contact line as a pocket moves
// across the adhesive. Use the same transform for the surface and its outlets.
const strainX = (p: Pocket) => p.a + 0.072 * Math.sin(23 * p.x + 18 * p.y);
const strainY = (p: Pocket) => p.b + 0.078 * Math.cos(7 * p.x - 11 * p.y);

// Low harmonics of the pinned contact line, normalized by its mean square
// radius. The footprint can change shape without pumping air into the cap.
function contactLine(p: Pocket) {
  const phase = 6 * p.x + 11 * p.y;
  const a = 0.049 + 0.055 * Math.sin(19 * p.y - 14 * p.x);
  const b = 0.053 * Math.cos(phase * 1.8);
  const scale = 1 / Math.sqrt(1 + 0.5 * (a * a + b * b));
  const c = Math.cos(phase),
    s = Math.sin(phase);
  return (u: number, v: number, rr: number) => {
    if (rr < 1e-8) return 1;
    const x = (u * u - v * v) / rr,
      y = (2 * u * v) / rr;
    const third = (x * (u * c + v * s) + y * (u * s - v * c)) / Math.sqrt(rr);
    return scale * (1 + a * third + b * ((x * x - y * y) * s + 2 * x * y * c));
  };
}

export class AirFilm {
  readonly width = W;
  readonly height = H;
  readonly data = new Uint8Array(W * H);
  private bounds = aligned;
  private readonly pockets: Pocket[] = [];
  private sites: { x: number; y: number; r: number; fill: number; bias: number }[] = [];
  private front = 0;
  private focusX = 0.5;
  private dirty = false;

  constructor(seed = 14271, front = 2.1) {
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const count = 14 + ((seed >>> 8) % 4);
    for (let i = 0; i < count; ++i) {
      const r =
        i === 0 ? 0.119 : i < 3 ? 0.077 + random() * 0.017 : i < 8 ? 0.04 + random() * 0.025 : 0.019 + random() * 0.016;
      const margin = r * 1.45 + 0.039;
      let x: number, y: number;
      do {
        x = margin + random() * (1 - 2 * margin);
        y = margin + random() * (2.1 - 2 * margin);
      } while (this.sites.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r + 0.06));
      this.sites.push({ x, y, r, fill: 0, bias: 0 });
    }
    this.lay(front, 0.5);
  }

  /** Fix the phone's footprint in film coordinates before the first lay. */
  setScreen({ x, y }: { x: number; y: number }, angle: number) {
    if (x === 0 && y === 0 && angle === 0) {
      this.bounds = aligned;
      return;
    }
    const c = Math.cos(angle),
      s = Math.sin(angle);
    this.bounds = overlap(
      (u, v) =>
        inside(u, v) && inside(0.5 + x + c * (u - 0.5) - s * (v - 1.05), 1.05 + y + s * (u - 0.5) + c * (v - 1.05)),
    );
  }

  // The same curved adhesion front used to draw the sheet.
  private boundary(x: number) {
    const bend = Math.min(1, Math.min(this.front, 2.1 - this.front) / 0.2);
    return this.front - 0.19 * (x - this.focusX) ** 2 * bend;
  }

  /** A shallow ridge of air follows the advancing film, then rounds out as
   * it seals. Weight finger pressure by newly covered area, not event count. */
  lay(front: number, focusX: number) {
    if (front < this.front || this.front === 2.1 || (front === this.front && focusX === this.focusX)) return;
    this.front = Math.min(front, 2.1);
    this.focusX = focusX;
    this.pockets.length = 0;
    this.data.fill(0);
    for (const s of this.sites) {
      const span = 1.45 * s.r;
      const fill = Math.max(s.fill, Math.min(1, 0.5 + (this.boundary(s.x) - s.y) / (2 * span)));
      if (!fill) continue;
      s.bias += (fill - s.fill) * (focusX * 2 - 1);
      s.fill = fill;
      const x = s.x - 0.22 * s.r * s.bias;
      const y = s.y - span * (1 - fill) * (1 - 0.9 * fill);
      const p = pocket(x, y, s.r * fill * (1 - 0.24 * (s.x - 0.5) * s.bias));
      p.a = -0.38 * (1 - fill);
      p.b = 0.25 * (x - focusX) * (1 - fill);
      // Air at an exposed edge can escape while laying the sheet.
      if (this.bounds !== aligned && this.openEdge(p)) continue;
      this.pockets.push(p);
      this.paint(p);
    }
    if (this.front === 2.1) this.sites.length = 0;
  }

  get empty() {
    return this.pockets.length === 0;
  }

  /** A pocket stops trapping air as soon as it opens to the rim, even while
   * the last of its air is still visible escaping under the film. */
  get trappedVolume(): number {
    let total = 0;
    for (const p of this.pockets) if (!venting(p)) total += volume(p.r);
    return total;
  }

  /** Capture just the air state so cancelling a gesture costs no texture copies. */
  checkpoint(): () => void {
    const pockets = this.pockets.map((p) => ({ ...p }));
    const sites = this.sites.map((s) => ({ ...s }));
    const { front, focusX, bounds } = this;
    const dirty = this.dirty;
    return () => {
      this.front = front;
      this.focusX = focusX;
      this.bounds = bounds;
      this.sites = sites.map((s) => ({ ...s }));
      this.pockets.length = 0;
      this.data.fill(0);
      for (const p of pockets) {
        this.pockets.push({ ...p });
        this.paint(p);
      }
      this.dirty = dirty;
    };
  }

  private openEdge(p: Pocket) {
    if (venting(p)) return 0;
    const a = strainX(p),
      b = strainY(p);
    const radiusAt = contactLine(p);
    const span = (p.r * 1.04 + 1 / W) / Math.sqrt(1 - a * a - b * b);
    for (const n of directions) {
      const k = span * radiusAt(n.x, n.y, 1);
      const dx = k * ((1 - a) * n.x - b * n.y);
      const dy = k * ((1 + a) * n.y - b * n.x);
      if (!this.bounds.contains(p.x + dx, p.y + dy)) {
        p.outletX = dx;
        p.outletY = dy;
        return volume(p.r);
      }
    }
    return 0;
  }

  private join() {
    const list = this.pockets;
    for (let i = 0; i < list.length; ++i) {
      const p = list[i];
      if (venting(p)) continue;
      for (let j = list.length - 1; j > i; --j) {
        const q = list[j];
        if (venting(q)) continue;
        const dx = q.x - p.x,
          dy = q.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > (p.r + q.r) ** 2 * 0.84) continue;
        const v = volume(p.r) + volume(q.r),
          fraction = volume(q.r) / v;
        p.x += dx * fraction;
        p.y += dy * fraction;
        p.r = radius(v);
        // Preserve the stretched profile immediately after two lobes unite.
        const strain = (1.36 * fraction * (1 - fraction)) / Math.max(d2, 1e-8);
        p.a = (dy * dy - dx * dx) * strain;
        p.b = -2 * dx * dy * strain;
        list.splice(j, 1);
      }
    }
  }

  /** Substep long pointer events so even a fast swipe catches a small
   * pocket. The pad of the finger extends ahead of the touch point. */
  sweep(x0: number, y0: number, x1: number, y1: number, halfWidth: number) {
    const dx = x1 - x0,
      dy = y1 - y0;
    const length = Math.hypot(dx, dy);
    if (this.front < 2.1 || !length || !this.pockets.length) return 0;
    const nx = dx / length,
      ny = dy / length;
    const steps = Math.ceil(length / 0.014),
      ds = length / steps;
    const compression = 0.38,
      lead = halfWidth * 0.36;
    const ax = nx * nx - ny * ny,
      ay = 2 * nx * ny;
    let released = 0;
    for (let j = 1; j <= steps; j++) {
      const x = x0 + nx * j * ds,
        y = y0 + ny * j * ds;
      let moved = false;
      for (let i = this.pockets.length - 1; i >= 0; --i) {
        const p = this.pockets[i];
        if (venting(p)) continue;
        const along = (p.x - x) * nx + (p.y - y) * ny;
        const side = (p.y - y) * nx - (p.x - x) * ny;
        const cut = (Math.abs(side) - halfWidth) / p.r;
        // A fingertip covers a small area behind the leading edge. Catch
        // small pockets there even if the stroke starts slightly off center.
        if (along > p.r + lead || along + ds < -Math.max(halfWidth * 0.56, p.r) || cut >= 1.24) continue;
        moved = true;
        const sign = side < 0 ? -1 : 1;
        // The tip can pinch off a lobe. Divide by the area of the circular
        // segment on either side and leave the outside lobe behind the tip.
        const indentation = (p.a * ax + p.b * ay) / compression + ds / p.r;
        if (p.r > 0.097 && Math.abs(cut) < 0.14 && along > -p.r * 0.3 && indentation > 0.24) {
          const f = (Math.acos(cut) - cut * Math.sqrt(1 - cut * cut)) / Math.PI;
          const v = volume(p.r),
            left = radius(v * (1 - f));
          p.r = radius(v * f);
          const gap = sign * (p.r + left) * 1.04;
          this.pockets.push(pocket(p.x - ny * gap * f, p.y + nx * gap * f, left));
          p.x += ny * gap * (1 - f);
          p.y -= nx * gap * (1 - f);
        }
        // A small pocket under the fingertip is displaced to the leading
        // edge more readily than a large one, which spreads sideways first.
        const small = Math.max(0, 1 - p.r / 0.055);
        const hit = Math.min(1, (1.24 - cut) * (1.16 + small));
        const push = Math.min(ds * (1.55 + small * 1.5), Math.max(0, p.r * 0.76 + lead - along)) * hit;
        const slip = sign * ds * hit * (1 - hit) * 1.65;
        p.x += nx * push - ny * slip;
        p.y += ny * push + nx * slip;
        const weight = Math.min(1, (push / p.r) * 2.5);
        p.a += (ax * compression - p.a) * weight;
        p.b += (ay * compression - p.b) * weight;
        released += this.openEdge(p);
      }
      if (moved) {
        this.join();
        this.dirty = true;
      }
    }
    return released;
  }

  /** Return true while the membrane is relaxing or air is still escaping. */
  tick(dt: number, onVent?: (amount: number) => void) {
    if (!this.dirty) return false;
    const relax = Math.exp(-dt * 11);
    let released = 0;
    this.data.fill(0);
    this.dirty = false;
    for (let i = this.pockets.length - 1; i >= 0; i--) {
      const p = this.pockets[i];
      if (venting(p)) {
        const fraction = Math.min(1, (dt * 0.9) / p.r);
        p.x += p.outletX * fraction;
        p.y += p.outletY * fraction;
        p.outletX *= 1 - fraction;
        p.outletY *= 1 - fraction;
        p.r *= 1 - fraction;
        if (p.r < 0.003) {
          this.pockets.splice(i, 1);
          continue;
        }
        this.dirty = true;
      }
      p.a *= relax;
      p.b *= relax;
      if (Math.abs(p.a) + Math.abs(p.b) > 0.002) this.dirty = true;
      else p.a = p.b = 0;
      // A compressed pocket can reach the rim as it rounds out on release.
      released += this.openEdge(p);
      this.paint(p);
    }
    if (released) {
      this.dirty = true;
      onVent?.(released);
    }
    return this.dirty;
  }

  private paint(p: Pocket) {
    const { x, y, r } = p;
    const a = strainX(p),
      b = strainY(p);
    const strain = Math.hypot(a, b);
    const scale = 1 / (r * Math.sqrt(1 - strain * strain));
    const range = (1 + strain) * r * r * scale * 1.24;
    const x0 = Math.max(0, Math.floor((x - range) * W)),
      x1 = Math.min(W, Math.ceil((x + range) * W));
    const y0 = Math.max(0, Math.floor((y - range) * W)),
      y1 = Math.min(H, Math.ceil((y + range) * W));
    const peak = 252 * Math.sqrt(Math.min(1, r / heightLimit));
    const radiusAt = contactLine(p);
    for (let j = y0; j < y1; j++) {
      const dy = ((j + 0.5) / W - y) * scale;
      const end = Math.min(x1, this.bounds.right[j]);
      for (let i = Math.max(x0, this.bounds.left[j]); i < end; i++) {
        const index = j * W + i;
        if (this.front < 2.1 && (j + 0.5) / W > this.boundary((i + 0.5) / W)) continue;
        const dx = ((i + 0.5) / W - x) * scale;
        const u = (1 + a) * dx + b * dy,
          v = (1 - a) * dy + b * dx;
        const rr = u * u + v * v;
        if (rr > 1.54) continue;
        const span = radiusAt(u, v, rr);
        const t = 1 - rr / (span * span);
        if (t > 0) this.data[index] = Math.max(this.data[index], Math.round(peak * t * (1.68 - 0.68 * t)));
      }
    }
  }
}
