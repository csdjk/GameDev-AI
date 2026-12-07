export const presets = {
  ink: { radius: 2.55, speed: 1, color: "#151619", dry: 0.25, count: 86 },
  dry: { radius: 2.85, speed: 0.86, color: "#383733", dry: 0.91, count: 60 },
  red: { radius: 2.65, speed: 1.14, color: "#bd3020", dry: 0.45, count: 125 },
};
export type Settings = typeof presets.ink;
