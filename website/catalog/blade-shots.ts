// A shot can move the camera or add an impact pass, but the studio owns the scene.
export const bladeStudio = { environment: "rain-night", grid: 45 } as const;

type BladeShot = {
  peak: number;
  strike?: { toggle: string; sound: boolean };
};

export const bladeShots = new Map<string, BladeShot>([
  ["crimson-cross", { peak: 1.283 }],
  ["tide-cut", { peak: 1.53 }],
  ["water-strike", { peak: 3, strike: { toggle: "water", sound: true } }],
  ["thunder-flash", { peak: 62 / 30, strike: { toggle: "lightning", sound: true } }],
  ["rising-flame", { peak: 2.1, strike: { toggle: "flames", sound: false } }],
]);
