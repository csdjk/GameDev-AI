import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·叁之型·流流舞",
  en: "Water Breathing · Third Form: Flowing Dance",
  source: "water-strike",
  sourceForm: "dance",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createDance();
  },
} satisfies MotionEntry;
