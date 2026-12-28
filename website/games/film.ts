import { AirFilm } from "./air.ts";

// All distances are in phone widths, in the same coordinates as the shader.
export type Point = { x: number; y: number };
export const H = 2.1;
export const pressureRadius = 0.163;
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const maxTilt = Math.PI / 40;
type Step = "peel" | "align" | "lay" | "press" | "lifting";
type Stroke = {
  origin: Point;
  last: Point;
  moved: boolean;
  from: number;
  offset: Point;
  angle: number;
  rotate: boolean;
  undo: () => void;
};

export const maxAlignment = 90;
export const maxBubbles = 100 - maxAlignment;
type Result = { alignment: number; bubbles: number; total: number };

// Measure the worst displacement of the four rounded corner centres. The
// allowance (~1 px on a phone) affects scoring only, never the film's pose.
export function alignmentPoints(offset: Point, angle: number) {
  const c = Math.cos(angle) - 1,
    s = Math.sin(angle);
  let worst = 0;
  for (const x of [-0.372, 0.372])
    for (const y of [-0.922, 0.922]) {
      worst = Math.max(worst, Math.hypot(offset.x + c * x - s * y, offset.y + s * x + c * y));
    }
  return maxAlignment - clamp(Math.ceil((worst - 0.004) * 550), 0, maxAlignment);
}

// Each new liner starts off-centre with a slight tilt. A re-lift keeps the
// player's pose so the next adjustment can be as small as they want.
function initialPose(seed: number) {
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const signed = (min: number, range: number) => (random() < 0.5 ? -1 : 1) * (min + random() * range);
  return { offset: { x: signed(0.045, 0.043), y: signed(0.035, 0.041) }, angle: signed(0.021, 0.038) };
}

export class Film {
  readonly seed: number;
  air: AirFilm;
  step: Step = "peel";
  offset: Point;
  angle: number;
  result?: Result;
  focusX = 0.5;
  travel = 0;
  private target = 0;
  private attached = 0;
  private initialVolume = 0;
  private drag?: Stroke;
  private settling = false;
  private changed = true;
  private played = false;

  constructor(seed = Math.floor(Math.random() * 4294967296)) {
    this.seed = seed;
    this.air = new AirFilm(seed, 0);
    const pose = initialPose(seed);
    this.offset = pose.offset;
    this.angle = pose.angle;
  }

  get backing() {
    return this.step === "peel" ? this.travel : H;
  }
  get front() {
    if (this.step === "lifting") return this.attached * (1 - this.travel / H);
    if (this.step === "press") return H;
    return this.step === "lay" ? this.travel : 0;
  }
  get canLift() {
    return this.step === "lay" || this.step === "press";
  }
  get clear() {
    return this.step === "press" && !this.drag && this.air.empty;
  }
  get showHint() {
    return this.step !== "press" || (!this.played && !this.drag?.moved && !this.result);
  }
  get finger() {
    return this.drag?.last;
  }
  // The same pivot and angle drive the film, hit test and air displacement.
  local(point: Point) {
    const dx = point.x - 0.5 - this.offset.x,
      dy = point.y - H * 0.5 - this.offset.y;
    const c = Math.cos(this.angle),
      s = Math.sin(this.angle);
    return { x: 0.5 + dx * c + dy * s, y: H * 0.5 + dy * c - dx * s };
  }
  accepts(p: Point) {
    if (this.result || this.clear) return false;
    const local = this.local(p);
    const near = (p: Point) => p.x >= -0.085 && p.x <= 1.085 && p.y >= -0.085 && p.y <= H + 0.085;
    return near(local) || near(p);
  }

  // Only the explicit confirmation bonds the first strip. No correction,
  // even if the film travelled across the target or was barely moved.
  apply() {
    if (this.step !== "align" || this.drag) return;
    this.air.setScreen(this.offset, this.angle);
    this.step = "lay";
    this.focusX = 0.5;
    this.target = 0.08;
    this.changed = true;
  }

  nudge(dx: number, dy: number, angle: number) {
    if (this.step !== "align" || this.drag) return;
    this.setPose(this.offset.x + dx, this.offset.y + dy, this.angle + angle);
    this.changed = true;
  }

  private setPose(x: number, y: number, angle: number) {
    this.offset = { x: clamp(x, -0.1, 0.1), y: clamp(y, -0.096, 0.096) };
    this.angle = clamp(angle, -maxTilt, maxTilt);
  }

  finish() {
    if (this.step !== "press" || this.drag || this.result) return;
    const left = this.air.trappedVolume;
    if (!left && !this.air.empty) return; // wait for the final vent to close
    const alignment = alignmentPoints(this.offset, this.angle);
    const bubbles = left
      ? clamp(Math.floor(maxBubbles * (1 - left / this.initialVolume)), 0, maxBubbles - 1)
      : maxBubbles;
    this.result = { alignment, bubbles, total: alignment + bubbles };
  }

  resume() {
    if (!this.result || this.clear) return;
    this.result = undefined;
    this.changed = true;
  }

  lift() {
    if (!this.canLift || this.drag) return;
    this.result = undefined;
    this.attached = this.front;
    this.step = "lifting";
    this.focusX = 0.74;
    this.travel = 0;
    this.target = 0.17;
    this.changed = true;
  }

  begin(p: Point, rotate = false) {
    if (this.drag || !this.accepts(p)) return;
    if (this.target === H) {
      this.advance(H);
      this.changed = true;
    }
    const { step, offset, angle, focusX, travel, target, settling } = this;
    const restore = step === "press" || step === "lay" ? this.air.checkpoint() : undefined;
    this.drag = {
      origin: p,
      last: p,
      moved: false,
      from: this.target,
      offset,
      angle,
      rotate,
      undo: () => {
        restore?.();
        this.step = step;
        this.offset = offset;
        this.angle = angle;
        this.travel = travel;
        this.target = target;
        this.focusX = focusX;
        this.settling = settling;
      },
    };
  }

  move(p: Point) {
    const drag = this.drag;
    if (!drag) return;
    const { last, origin, from, offset } = drag;
    const distance = Math.hypot(p.x - last.x, p.y - last.y);
    if (distance < (this.step === "align" ? 0.00001 : 0.002)) return;
    drag.last = p;
    drag.moved = true;
    this.changed = true;
    let vented = 0;
    if (this.step === "align") {
      const dx = p.x - origin.x;
      if (drag.rotate) {
        // The bottom grip travels right when the film turns anticlockwise.
        this.setPose(offset.x, offset.y, drag.angle - dx * 0.42);
      } else {
        this.setPose(offset.x + dx, offset.y + p.y - origin.y, drag.angle);
      }
    } else {
      const point = this.local(p);
      if (this.step === "press") {
        const start = this.local(last);
        this.settling = true;
        vented = this.air.sweep(start.x, start.y, point.x, point.y, pressureRadius);
      } else {
        const dy = point.y - this.local(origin).y;
        const next = clamp(from + (this.step === "lifting" ? -dy : dy) * 1.08, 0, H);
        if (next > this.target) {
          this.focusX = clamp(point.x);
          this.target = next;
        }
      }
    }
    return { distance, vented };
  }
  end(cancelled: boolean) {
    const drag = this.drag;
    if (!drag) return;
    this.drag = undefined;
    this.changed = true;
    if (cancelled) {
      drag.undo();
      return;
    }
    if (this.step === "align") return;
    if (this.step === "press") {
      if (drag.moved) this.played = true;
      if (this.clear) this.finish();
      return;
    }
    const threshold = this.step === "lay" ? 0.55 : 0.14;
    if (this.target - drag.from > threshold || this.target > H - 0.2) this.target = H;
    if (this.travel === H) this.advance(H);
  }

  private advance(next: number) {
    this.travel = next;
    if (this.step === "lay") this.air.lay(next, this.focusX);
    if (next < H || this.drag) return;
    if (this.step === "lifting") {
      this.air = new AirFilm(this.seed, 0);
      this.settling = false;
      this.played = false;
    }
    if (this.step === "lay") {
      this.initialVolume = this.air.trappedVolume;
      this.step = "press";
    } else this.step = "align";
    this.travel = this.target = 0;
    this.focusX = 0.5;
  }

  // Even the frame on which the last pocket disappears must reach the GPU.
  tick(dt: number, onVent?: (amount: number) => void, motion = true) {
    let changed = this.changed;
    this.changed = false;
    if (this.travel < this.target) {
      const speed = this.drag ? 12 : this.step === "lay" ? 3.9 : 5.5;
      this.advance(motion ? Math.min(this.target, this.travel + dt * speed) : this.target);
      changed = true;
    }
    if (this.settling && this.step === "press" && !this.result) {
      this.settling = this.air.tick(dt, onVent);
      if (this.clear) this.finish();
      changed = true;
    }
    return changed;
  }
}
