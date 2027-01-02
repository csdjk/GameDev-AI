import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·拾壹之型·凪",
  en: "Water Breathing · Eleventh Form: Dead Calm",
  source: "water-strike",
  sourceForm: "calm",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createCalm();
  },
} satisfies MotionEntry;
