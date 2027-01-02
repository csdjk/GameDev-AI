import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·肆之型·打潮",
  en: "Water Breathing · Fourth Form: Striking Tide",
  source: "water-strike",
  sourceForm: "tide",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createTide();
  },
} satisfies MotionEntry;
