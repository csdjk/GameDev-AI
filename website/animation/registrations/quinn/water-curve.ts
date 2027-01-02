import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·柒之型·雫波纹击刺·曲",
  en: "Water Breathing · Seventh Form: Drop Ripple Thrust, Curve",
  source: "water-strike",
  sourceForm: "curve",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createCurve();
  },
} satisfies MotionEntry;
