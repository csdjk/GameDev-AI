/** Pure, deterministic models used by the concept laboratories.
 * Sources:
 * https://www.w3.org/TR/WCAG22/#dfn-relative-luminance
 * https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
 * https://www.physics.hmc.edu/~saeta/courses/p111/uploads/Y2013/lec131023-DSHO.pdf
 * https://unity.com/how-to/best-practices-for-profiling-game-performance
 */
const finite = (value: number, fallback = 0) => Number.isFinite(value) ? value : fallback;
export const clampUnit = (value: number) => Math.max(0, Math.min(1, finite(value)));
const nonnegative = (value: number) => Math.max(0, finite(value));

export function normalizeHex(value: string): string | null {
  const hex = value.trim().replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(hex) ? "#" + hex.toLowerCase() : null;
}

export function relativeLuminance(hex: string): number {
  const normalized = normalizeHex(hex);
  if (!normalized) throw new RangeError("Expected a six-digit sRGB hexadecimal color.");
  const channels = [1, 3, 5].map(offset => parseInt(normalized.slice(offset, offset + 2), 16) / 255);
  const [r, g, b] = channels.map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground), b = relativeLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export type EasingKind = "linear" | "in-quad" | "out-quad" | "smoothstep";
/** Velocity is d(position)/d(normalized time), not world units per second. */
export function easingSample(kind: EasingKind, progress: number) {
  const t = clampUnit(progress);
  switch (kind) {
    case "in-quad": return { position: t * t, velocity: 2 * t };
    case "out-quad": return { position: t * (2 - t), velocity: 2 * (1 - t) };
    case "smoothstep": return { position: t * t * (3 - 2 * t), velocity: 6 * t * (1 - t) };
    default: return { position: t, velocity: 1 };
  }
}

export type DifficultyPoint = { level: number; baseline: number; challenge: number; recovery: boolean };
/** A deliberately chosen teaching curve, not a player model or balancing algorithm. */
export function difficultyCurve(growth: number, recoveryAmount: number, interval: number, count = 20): DifficultyPoint[] {
  const rate = nonnegative(growth), reduction = clampUnit(recoveryAmount);
  const cadence = Math.max(2, Math.floor(finite(interval, 5)));
  return Array.from({ length: Math.max(1, Math.min(200, Math.floor(finite(count, 20)))) }, (_, index) => {
    const level = index + 1, baseline = 2 + rate * index, recovery = level % cadence === 0;
    return { level, baseline, challenge: baseline * (recovery ? 1 - reduction : 1), recovery };
  });
}

export type EconomyPoint = {
  turn: number; stock: number; earned: number; spent: number; unmet: number;
  totalEarned: number; totalSpent: number;
};
/** Fixed rates; receive this turn's source before satisfying its sink. No debt. */
export function resourceEconomy(source: number, sink: number, initialStock: number, count = 24): EconomyPoint[] {
  const earned = nonnegative(source), demand = nonnegative(sink);
  let stock = nonnegative(initialStock), totalEarned = 0, totalSpent = 0;
  const rows: EconomyPoint[] = [{ turn: 0, stock, earned: 0, spent: 0, unmet: 0, totalEarned, totalSpent }];
  for (let turn = 1; turn <= Math.max(1, Math.min(200, Math.floor(finite(count, 24)))); turn++) {
    const spent = Math.min(stock + earned, demand);
    stock = Math.max(0, stock + earned - spent);
    totalEarned += earned; totalSpent += spent;
    rows.push({ turn, stock, earned, spent, unmet: Math.max(0, demand - spent), totalEarned, totalSpent });
  }
  return rows;
}

export type AttackPhase = "windup" | "active" | "recovery" | "complete";
export function attackPhase(progress: number, windup: number, active: number, recovery: number) {
  const durations = [windup, active, recovery].map(value => Math.max(0.001, nonnegative(value)));
  const total = durations.reduce((sum, value) => sum + value, 0);
  const time = clampUnit(progress) * total;
  const phase: AttackPhase = progress >= 1 ? "complete"
    : time < durations[0] ? "windup"
    : time < durations[0] + durations[1] ? "active" : "recovery";
  return { phase, time, total, durations };
}

export type GuardState = "patrol" | "chase" | "attack";
export function guardState(distance: number, visible: boolean): GuardState {
  if (!visible || nonnegative(distance) > 12) return "patrol";
  return nonnegative(distance) <= 3 ? "attack" : "chase";
}

export type SpringSample = { displacement: number; velocity: number };
/** x'' + 2*zeta*omega*x' + omega^2*x = 0; x(0)=1, v(0)=0.
 * Exact solutions avoid dependence on animation frame rate or an unstable integrator.
 */
export function springSample(time: number, dampingRatio: number, frequency: number): SpringSample {
  const t = nonnegative(time), zeta = nonnegative(dampingRatio);
  const omega = 2 * Math.PI * Math.max(0.001, nonnegative(frequency));
  if (t === 0) return { displacement: 1, velocity: 0 };
  if (zeta === 1) {
    const decay = Math.exp(-omega * t);
    return { displacement: (1 + omega * t) * decay, velocity: -omega * omega * t * decay };
  }
  if (zeta < 1) {
    const a = zeta * omega, wd = omega * Math.sqrt((1 - zeta) * (1 + zeta)), phase = wd * t;
    // sinc is well-conditioned as zeta approaches one.
    const sinc = Math.abs(phase) < 1e-5 ? 1 - phase * phase / 6 : Math.sin(phase) / phase;
    const decay = Math.exp(-a * t);
    return {
      displacement: decay * (Math.cos(phase) + a * t * sinc),
      velocity: -omega * omega * t * decay * sinc,
    };
  }
  const sum = zeta + Math.sqrt((zeta - 1) * (zeta + 1));
  const slow = -omega / sum, fast = -omega * sum, difference = fast - slow;
  const decay = Math.exp(slow * t), complement = -Math.expm1(difference * t);
  return {
    displacement: decay * (1 + slow * complement / difference),
    velocity: slow * fast * decay * complement / difference,
  };
}

export function frameBudget(cpuMilliseconds: number, gpuMilliseconds: number, targetFps: number) {
  const cpu = nonnegative(cpuMilliseconds), gpu = nonnegative(gpuMilliseconds);
  const target = Math.max(1, finite(targetFps, 60)), budget = 1000 / target;
  const work = Math.max(cpu, gpu), interval = Math.max(budget, work);
  return {
    cpu, gpu, budget, interval, fps: 1000 / interval, headroom: budget - work,
    limiting: Math.abs(cpu - gpu) < 0.001 ? "balanced" as const : cpu > gpu ? "cpu" as const : "gpu" as const,
    withinBudget: cpu <= budget && gpu <= budget,
  };
}
