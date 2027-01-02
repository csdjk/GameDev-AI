import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·伍之型·干天的慈雨",
  en: "Water Breathing · Fifth Form: Blessed Rain After the Drought",
  source: "water-strike",
  sourceForm: "rain",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createRain();
  },
} satisfies MotionEntry;
