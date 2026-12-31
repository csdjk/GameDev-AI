import { title, aliases } from "../../../../skills/thunder-flash/entry.json";
import type { MotionEntry } from "../../types";

export default {
  ...title,
  aliases,
  source: "thunder-flash",
  async create() {
    const driver = await import("../../../../skills/thunder-flash/src/performer");
    return driver.createThunderFlash();
  },
} satisfies MotionEntry;
