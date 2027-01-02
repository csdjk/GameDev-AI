import type { MotionEntry } from "../../types";

export default {
  zh: "折风四连",
  en: "Gale Rush",
  async create() {
    const driver = await import("../../gale-combo");
    return driver.createGaleCombo();
  },
} satisfies MotionEntry;
