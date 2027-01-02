import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·陆之型·扭转漩涡",
  en: "Water Breathing · Sixth Form: Whirlpool",
  source: "water-strike",
  sourceForm: "whirlpool",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createWhirlpool();
  },
} satisfies MotionEntry;
