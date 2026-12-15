import { bindCanvasTap } from "../ui/canvas-tap";

export type ScreenFocus = "wave" | "mask" | "zoom" | "blur";
const hints = {
  wave: { en: "Tap to start a ripple here", zh: "点按画面，从指尖位置激起水波" },
  mask: { en: "Tap to move the mask", zh: "点按画面移动遮罩" },
  zoom: { en: "Tap to move the magnifier", zh: "点按画面移动放大镜" },
  blur: { en: "Tap to move the blur center", zh: "点按画面改变径向模糊中心" },
};

export function bindScreenFocus(
  element: HTMLElement,
  kind: ScreenFocus,
  readTime: () => number,
  move: (x: number, y: number) => void,
) {
  // The shared ship plate places the sail above the hull. On a narrow crop,
  // the reference image is anchored to the ship, so keep the same relative X.
  let x = kind === "blur" || kind === "zoom" ? .68 : .5;
  let y = kind === "blur" ? .30 : kind === "zoom" ? .42 : .5;
  let start = 0, initialRadius = kind === "wave" ? .18 : 0;
  move(x,y);
  const dispose = bindCanvasTap(element, (point) => {
    x = point.x;
    y = point.y;
    start = readTime();
    initialRadius = 0;
    move(x, y);
  });
  return {
    interactionHint: hints[kind],
    waveDistance(aspect: number, speed: number, width: number) {
      // Let the complete band pass the farthest visible corner before repeating.
      const extent = Math.hypot(Math.max(x, 1 - x) * aspect, Math.max(y, 1 - y));
      const distance = initialRadius + Math.max(0, readTime() - start) * speed;
      return distance % (extent + width + .26 * speed);
    },
    dispose,
  };
}
