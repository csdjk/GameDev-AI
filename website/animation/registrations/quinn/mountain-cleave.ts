import type { MotionEntry } from "../../types";

export default {
  zh: "断岳三式",
  en: "Mountain Cleave",
  async create() {
    const driver = await import("../../mountain-cleave");
    return driver.createMountainCleave();
  },
} satisfies MotionEntry;
