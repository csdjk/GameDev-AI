import { motionEnabled } from "./motion";

// Analytic damped oscillator. A new target keeps the current velocity, even
// when pointer events arrive more quickly than the screen can refresh.
const active = new Set<Spring>();
let frame = 0;
function tick(now: number) {
  frame = 0;
  for (const spring of active) spring.step(now);
  if (active.size) frame = requestAnimationFrame(tick);
}
function finish() {
  cancelAnimationFrame(frame);
  frame = 0;
  for (const spring of active) spring.snap();
}
if (typeof document !== "undefined") {
  for (const event of ["ui-motion-change", "visibilitychange", "gallerypreviewvisibility"])
    document.addEventListener(event, finish);
  window.addEventListener("pagehide", finish);
}

export class Spring {
  private target: number[];
  private velocity: number[];
  private previous = 0;
  private done?: () => void;
  constructor(private value: number[], private paint: (coords: number[]) => void,
    private decay = 21, private frequency = 17) {
    this.target = value.slice();
    this.velocity = value.map(() => 0);
  }
  move(target: number[], done?: () => void) {
    this.target = target;
    this.done = done;
    if (!motionEnabled()) return this.snap();
    if (!active.has(this)) {
      this.previous = performance.now();
      active.add(this);
      if (!frame) frame = requestAnimationFrame(tick);
    }
  }
  snap() {
    active.delete(this);
    this.velocity.fill(0);
    this.value = this.target.slice();
    this.paint(this.value);
    const done = this.done;
    this.done = undefined;
    done?.();
  }
  step(now: number) {
    const dt = Math.max(0, now - this.previous) * .001;
    this.previous = now;
    const d = this.decay, w = this.frequency;
    const fade = Math.exp(-d * dt), c = Math.cos(w * dt), s = Math.sin(w * dt) / w;
    let moving = false;
    for (let i = 0; i < this.value.length; i++) {
      const x = this.value[i] - this.target[i], v = this.velocity[i];
      const next = fade * (x * c + (v + d * x) * s);
      this.velocity[i] = fade * (v * c - (v * d + x * (w * w + d * d)) * s);
      this.value[i] = this.target[i] + next;
      if (Math.abs(next) > .025 || Math.abs(this.velocity[i]) > .35) moving = true;
    }
    if (moving) this.paint(this.value);
    else this.snap();
  }
}
