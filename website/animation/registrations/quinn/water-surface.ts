import type { MotionEntry } from "../../types";

export default {
  zh: "水之呼吸·壹之型·水面斩",
  en: "Water Breathing · First Form: Water Surface Slash",
  source: "water-strike",
  sourceForm: "surface",
  async create() {
    const driver = await import("../../../../skills/water-strike/src/performer");
    return driver.createSurface();
  },
} satisfies MotionEntry;
