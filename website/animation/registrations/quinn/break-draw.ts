import type { MotionEntry } from "../../types";

export default {
  zh: "掠影拔刀",
  en: "Flash Draw",
  async create() {
    return (await import("../../break-draw/performer")).createBreakDraw();
  },
} satisfies MotionEntry;
