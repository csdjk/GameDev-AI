export const presets = [
  ["urp", "ad1a8d08174bcef4ebabbf60cfe8f8b3", "春野", "Spring"],
  ["unity", "98e86a5e8b2c4c54e85b1b38e49c1393", "金秋", "Autumn"],
  ["urp", "f6814e41738e8324fa69d4d07f79df95", "林间", "Grove"],
] as const;
export const springId = presets[0][1];
export const meadowKey = "urp:" + springId;
export const autumnId = presets[1][1];
export const autumnPreview = new URL("./assets/meadow-autumn.webp", import.meta.url).href;
export const grassTitle = {zh:"动态交互草海",en:"Interactive Grasslands"};
