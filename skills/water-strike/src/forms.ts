// The gallery, ground effects and sound use the same 30 fps action clock.
export const waterForms = {
  surface: { peak: 54, hits: [54] },
  wheel: { peak: 54, hits: [54] },
  lateral: { peak: 55, hits: [55] },
  dance: { peak: 80, hits: [39, 60, 80] },
  tide: { peak: 86, hits: [44, 63, 86] },
  rain: { peak: 66, hits: [66] },
  whirlpool: { peak: 67, hits: [48, 67] },
  combine: { peak: 84, hits: [43, 54, 72, 84] },
  thrust: { peak: 56, hits: [56] },
  curve: { peak: 64, hits: [57, 64] },
  basin: { peak: 61, hits: [61] },
  splash: { peak: 87, hits: [29, 42, 55, 68, 81, 87] },
  flux: { peak: 90, hits: [37, 60, 90] },
  calm: { peak: 65, hits: [54, 65, 75] },
} as const;
export type WaterForm = keyof typeof waterForms;

export function isWaterForm(value: unknown): value is WaterForm {
  return typeof value === "string" && Object.hasOwn(waterForms, value);
}
