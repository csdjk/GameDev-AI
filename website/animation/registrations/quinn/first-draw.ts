import type { MotionEntry } from "../../types";

export default {
  zh: "一线拔刀",
  en: "Single Draw",
  async create() {
    return (await import("../../first-draw/performer")).createFirstDraw();
  },
} satisfies MotionEntry;
