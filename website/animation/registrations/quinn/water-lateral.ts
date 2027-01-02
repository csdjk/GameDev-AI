import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·贰之型·改·横水车",
  en: "Water Breathing · Second Form: Lateral Water Wheel",
  source: "water-strike",
  sourceForm: "lateral",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createLateral();
  },
} satisfies MotionEntry;
