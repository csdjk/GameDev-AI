import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·陆之型与叁之型·扭转漩涡流流",
  en: "Water Breathing · Whirlpool, Flowing Dance",
  source: "water-strike",
  sourceForm: "combine",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createCombine();
  },
} satisfies MotionEntry;
