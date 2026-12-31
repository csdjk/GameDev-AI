import url from "../assets/attack.wav?url";
import { createAttackSound as create, mountAttackSound as mount } from "../../../website/ui/attack-sound";

export function createAttackSound() {
  return create(url);
}

export function mountAttackSound(canvas: HTMLCanvasElement, t: (en: string, zh: string) => string) {
  return mount(canvas, t, url);
}
