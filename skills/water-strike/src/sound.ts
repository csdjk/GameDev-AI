import url from "../assets/attack.wav?url";
import { createAttackSound as create, mountAttackSound as mount } from "../../../website/ui/attack-sound";
import type { WaterForm } from "./forms";

// Only this scene enumerates its audio URLs. The player fetches and decodes
// just the selected take after a deliberate play or sound action.
const tracks = import.meta.glob<string>("../assets/*.wav", { eager: true, query: "?url", import: "default" });
export function waterTrack(form: WaterForm) {
  if (form === "flux") return url;
  const track = tracks[`../assets/${form}.wav`];
  if (!track) throw Error("Missing water strike audio for " + form);
  return track;
}

export function createAttackSound() {
  return create(url);
}

export function mountAttackSound(canvas: HTMLCanvasElement, t: (en: string, zh: string) => string) {
  return mount(canvas, t, url);
}
