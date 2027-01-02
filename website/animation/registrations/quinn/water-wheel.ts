import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·贰之型·水车",
  en: "Water Breathing · Second Form: Water Wheel",
  source: "water-strike",
  sourceForm: "wheel",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createWheel();
  },
} satisfies MotionEntry;
