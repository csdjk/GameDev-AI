import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·捌之型·泷壶",
  en: "Water Breathing · Eighth Form: Waterfall Basin",
  source: "water-strike",
  sourceForm: "basin",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createBasin();
  },
} satisfies MotionEntry;
