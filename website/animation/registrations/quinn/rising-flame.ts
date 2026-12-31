import { title, aliases } from "../../../../skills/rising-flame/entry.json";
import type { MotionEntry } from "../../types";

export default {
  ...title,
  aliases,
  source: "rising-flame",
  async create() {
    const driver = await import("../../../../skills/rising-flame/src/performer");
    return driver.createRisingFlame();
  },
} satisfies MotionEntry;
