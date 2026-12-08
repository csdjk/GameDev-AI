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
  let x = .5, y = .5, start = 0;
  const dispose = bindCanvasTap(element, (point) => {
    x = point.x;
    y = point.y;
    start = readTime();
    move(x, y);
  });
  return {
    interactionHint: hints[kind],
    waveDistance(aspect: number, speed: number, width: number) {
      // Let the complete band pass the farthest visible corner before repeating.
      const extent = Math.hypot(Math.max(x, 1 - x) * aspect, Math.max(y, 1 - y));
      const distance = Math.max(0, readTime() - start) * speed;
      return distance % (extent + width + .26 * speed);
    },
    dispose,
  };
}
