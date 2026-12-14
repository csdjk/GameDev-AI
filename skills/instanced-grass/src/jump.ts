import { MathUtils, Vector3 } from "three";

const { smoothstep, clamp } = MathUtils;
const loadTime = 0.115,
  recovery = 0.26,
  launch = 5.65,
  gravity = 17;
type Phase = "ground" | "load" | "rise" | "apex" | "fall" | "land";

// Only the controller moves the root. Poses can stretch in time to fit an
// uphill landing without changing the arc or moving feet through the ground.
export class JumpMotor {
  phase: Phase = "ground";
  private time = 0;
  private pending = 0;
  private grace = 0;
  private fallSpeed = 0;
  speed = 0;
  height = 0;
  impact = 0;

  get flying() {
    return this.phase === "rise" || this.phase === "apex" || this.phase === "fall";
  }
  get active() {
    return this.phase !== "ground" || this.pending > 0;
  }
  get contact() {
    return 1 - smoothstep(this.height, 0.015, 0.29);
  }
  get air() {
    return smoothstep(this.height, 0, 0.53);
  }
  get ascent() {
    return clamp(this.speed / launch, -1, 1);
  }
  get compression() {
    if (this.phase === "load") {
      const u = this.time / loadTime;
      return smoothstep(u, 0, 0.55) * (1 - smoothstep(u, 0.55, 1)) * 0.78;
    }
    if (this.phase !== "land") return 0;
    return this.fallSpeed * smoothstep(this.time, 0, 0.065) * (1 - smoothstep(this.time, 0.065, recovery));
  }
  // Native robot clip: takeoff at key 4, apex at 8, contact at 12.
  get clipFrame() {
    if (this.phase === "load") return (4 * this.time) / loadTime;
    if (this.phase === "land") return 12 + (5 * this.time) / recovery;
    if (this.flying) return 8 - 4 * this.ascent;
    return 0;
  }
  request() {
    this.pending = this.flying ? 0.22 : 0.13;
  }
  cancelInput() {
    this.pending = 0;
  }
  reset() {
    Object.assign(this, new JumpMotor());
  }
  snapshot() {
    const state = { ...this };
    return () => Object.assign(this, state);
  }
  step(dt: number, player: Vector3, floor: number) {
    this.impact = 0;
    if (!dt) return;
    if (this.phase === "ground" && player.y - floor > 0.065) {
      this.phase = "fall";
      this.grace = 0.08;
      this.time = 0;
    }
    if (
      this.pending > 0 &&
      (this.phase === "ground" || this.grace > 0 || (this.phase === "land" && this.time >= 0.11))
    ) {
      if (this.grace > 0) {
        this.phase = "rise";
        this.speed = launch;
        this.time = 0;
      } else {
        // Use landing compression as the next anticipation instead of
        // popping upright for a frame on a buffered re-launch.
        this.time = this.phase === "land" ? loadTime * 0.55 : 0;
        this.phase = "load";
      }
      this.grace = this.pending = 0;
    }
    this.pending = Math.max(0, this.pending - dt);
    this.grace = Math.max(0, this.grace - dt);
    this.time += dt;
    let flightDt = dt;
    if (this.phase === "load" && this.time >= loadTime) {
      flightDt = this.time - loadTime;
      this.time = flightDt;
      this.phase = "rise";
      this.speed = launch;
    }
    if (this.flying) {
      player.y += (this.speed - 0.5 * gravity * flightDt) * flightDt;
      this.speed -= gravity * flightDt;
      this.phase = this.speed > 0.65 ? "rise" : this.speed < -0.65 ? "fall" : "apex";
      if (player.y <= floor && this.speed <= 0) {
        this.impact = this.fallSpeed = clamp(-this.speed / launch, 0.35, 1.18);
        this.speed = this.time = this.grace = 0;
        this.phase = "land";
      }
    } else if (this.phase === "land" && this.time >= recovery) {
      this.phase = "ground";
    }
    player.y = this.flying ? Math.max(player.y, floor) : floor;
    this.height = player.y - floor;
  }
}
