/** A short moving wave source. Times use the renderer clock, stamps use pointer time. */
export type WaterStrokePoint = { x: number; y: number };
export type WaterStrokeSample = WaterStrokePoint & { time: number };
export type WaterStrokeSegment = { start: WaterStrokeSample; bend?: WaterStrokeSample; end: WaterStrokeSample; amplitude: number };

// At normal 1× playback, at most 21 drag segments share the two-second lifetime.
// Three spare slots accommodate a fresh click/re-entry. Paused or slowed playback
// still uses the fixed 24-slot history rather than growing with pointer events.
export const waterStrokeCapacity = 24;
export const waterStrokeIntervalMs = 125;
export const waterStrokeMinimumIntervalMs = 100;

export function createWaterStroke(write: (segment: WaterStrokeSegment, replace: boolean) => void) {
  let start: WaterStrokeSample | undefined;
  let previous: WaterStrokeSample | undefined;
  let bend: WaterStrokeSample | undefined;
  let openedAt = 0, previousStamp = 0;

  function clear() { start = previous = bend = undefined; }
  function valid(point: WaterStrokePoint, time: number, stamp: number) {
    return Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(time) && Number.isFinite(stamp);
  }
  function begin(point: WaterStrokePoint, time: number, stamp: number, amplitude = 1) {
    clear();
    if (!valid(point, time, stamp)) return false;
    start = previous = { x: point.x, y: point.y, time };
    openedAt = previousStamp = stamp;
    write({ start: { ...start }, end: { ...start }, amplitude }, false);
    return true;
  }
  function move(point: WaterStrokePoint, time: number, stamp: number) {
    if (!valid(point, time, stamp)) { clear(); return false; }
    if (!start || !previous) return begin(point, time, stamp, .7);
    // Resets and out-of-order events begin a fresh contact instead of bridging time.
    if (time < previous.time || stamp < previousStamp) return begin(point, time, stamp, .7);
    const dx = point.x - previous.x, dy = point.y - previous.y;
    const distance = Math.hypot(dx, dy);
    if (distance < .00015) return false;
    const elapsed = stamp - openedAt;
    const direction = bend ?? start;
    const sx = previous.x - direction.x, sy = previous.y - direction.y;
    const length = Math.hypot(sx, sy);
    const turns = length > .003 && (dx * sx + dy * sy) < .65 * distance * length;
    const newSegment = elapsed >= waterStrokeIntervalMs ||
      (turns && elapsed >= waterStrokeMinimumIntervalMs);
    if (newSegment) {
      start = { x: previous.x, y: previous.y, time: Math.max(previous.time, time - .125) };
      openedAt = stamp;
      bend = undefined;
    } else if (turns && !bend) {
      // Freeze a fast corner rather than repeatedly straightening the traversed path.
      bend = { ...previous };
    }
    const speed = distance / Math.max((stamp - previousStamp) / 1000, 1 / 240);
    const amplitude = .48 + Math.min(.34, speed * .12);
    const end = { x: point.x, y: point.y, time };
    write({ start: { ...start }, bend: bend ? { ...bend } : undefined, end, amplitude }, !newSegment);
    previous = end;
    previousStamp = stamp;
    return true;
  }
  return { begin, move, break: clear };
}
