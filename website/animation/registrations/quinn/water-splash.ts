import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·玖之型·水流飞沫·乱",
  en: "Water Breathing · Ninth Form: Splashing Water Flow, Turbulent",
  source: "water-strike",
  sourceForm: "splash",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createSplash();
  },
} satisfies MotionEntry;
