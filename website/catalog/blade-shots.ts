// A shot can move the camera or add an impact pass, but the studio owns the scene.
export const bladeStudio = { environment: "rain-night", grid: 45 } as const;

type BladeShot = {
  peak: number;
  strike?: { toggle: string; sound: boolean };
};

export const bladeShots = new Map<string, BladeShot>([
  ["first-draw", {peak: 66/60}],
  ["break-draw", {peak: 34/60}],
  ["frost-draw", {peak: 42/60}],
  ["crimson-cross", { peak: 1.283 }],
  ["mountain-cleave", { peak: 167 / 60 }],
  ["tide-cut", { peak: 3, strike: { toggle: "water", sound: false } }],
  ["water-strike", { peak: 3, strike: { toggle: "water", sound: true } }],
  ["thunder-flash", { peak: 62 / 30, strike: { toggle: "lightning", sound: true } }],
  ["rising-flame", { peak: 2.1, strike: { toggle: "flames", sound: false } }],
]);
