import type { MotionEntry } from "../../types";

export default {
  zh: "飞霜拔刀",
  en: "Frost Draw",
  async create() {
    return (await import("../../frost-draw/performer")).createFrostDraw();
  },
} satisfies MotionEntry;
