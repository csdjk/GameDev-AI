import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·柒之型·雫波纹击刺",
  en: "Water Breathing · Seventh Form: Drop Ripple Thrust",
  source: "water-strike",
  sourceForm: "thrust",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createThrust();
  },
} satisfies MotionEntry;
