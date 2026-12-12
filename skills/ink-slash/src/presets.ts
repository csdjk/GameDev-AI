export const styles = {
  ink: {
    color: "#090a0d",
    edge: 0xffeee1,
    accent: 0xff2914,
    dry: 0.29,
    width: 1,
    bloom: 0.46,
    exposure: 1.07,
    saturation: 1.06,
    temperature: 0.04,
    light: 0xff5a33,
  },
  moon: {
    color: "#9ba9c0",
    edge: 0xffffff,
    accent: 0xbad4ff,
    dry: 0.49,
    width: 1.19,
    bloom: 0.29,
    exposure: 0.94,
    saturation: 0.36,
    temperature: -0.05,
    light: 0xc3dbff,
  },
  astral: {
    color: "#4632ad",
    edge: 0x72faff,
    accent: 0xc155ff,
    dry: 0.24,
    width: 0.93,
    bloom: 0.65,
    exposure: 0.98,
    saturation: 1.16,
    temperature: -0.04,
    light: 0x609cff,
  },
};
export type Style = keyof typeof styles;
export function preset(style: Style) {
  const s = styles[style];
  return {
    style,
    color: s.color,
    dry: s.dry,
    width: s.width,
    count: 145,
    radius: 2.5,
    speed: 1,
  };
}

// Defaults for the original single-stroke Skill and its exported prompt templates.
export const presets = {
  ink: { radius: 2.55, speed: 1, color: "#151619", dry: 0.25, count: 86 },
  dry: { radius: 2.85, speed: 0.86, color: "#383733", dry: 0.91, count: 60 },
  red: { radius: 2.65, speed: 1.14, color: "#bd3020", dry: 0.45, count: 125 },
};
export type Settings = typeof presets.ink;
