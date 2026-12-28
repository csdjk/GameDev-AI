// This scene's web presentation is a camera aperture, while the archived
// OcclusionDissolve shader retains its separate object-occlusion explanation.
export const coverDissolveSceneKey = "scene/ScreenEffect/CoverDissolve";
export const coverDissolveControls = ["size", "edgeBlurLength"];

export const coverDissolveCopy = {
  what: {
    zh: "柔边圆窗在夜色荷塘上打开，露出另一幅画面。播放时，圆窗逐渐扩张，再收拢。",
    en: "A soft circular window opens over a moonlit pond to reveal a second image. During playback, the window expands and contracts.",
  },
  use: {
    zh: "适合关卡切换、镜头开合和局部揭示画面的圆形转场。",
    en: "Use it for circular scene transitions, iris openings and closings, or revealing a selected part of an image.",
  },
  tryIt: {
    zh: "先暂停播放，调大「尺寸」让更多图像显露，再调大「边缘模糊宽度」比较圆周的软硬。点按画面另一处，观察窗口中心跟随落点移动。",
    en: "Pause playback and increase size to reveal more of the image. Increase edge blur length to soften the rim. Tap another point and watch the window center move there.",
  },
  principle: {
    zh: "将屏幕 UV 到点击中心的水平距离乘以画面宽高比，再计算距离 d。用 1 - smoothstep(size, size + edgeBlurLength, d) 在夜色底图与窗内参考图之间插值。size 控制半径，edgeBlurLength 控制边缘过渡宽度。沿过渡带叠加一圈由冷到暖的反光，调低「圆窗边光」可淡化它。",
    en: "Scale the horizontal UV distance from the tapped center by the viewport aspect ratio, then calculate distance d. Blend the night background toward the reference image using 1 - smoothstep(size, size + edgeBlurLength, d). size controls the radius and edgeBlurLength controls feather width. Layer a cool-to-warm crescent on the feathered edge and use Iris rim light to fade it.",
  },
  stage: {
    zh: "用两张可合法使用的风景图等比铺满预览区。圆窗内放暖色帆船或用户选择的参考图，窗外放冷色荷塘，压低亮度形成夜景。支持点按移动圆心、播放、暂停和复位。",
    en: "Fill the viewport with two licensed landscape images, preserving their aspect ratios. Show a warm sailboat scene or the chosen reference inside the window and a dim, cool pond outside. Support tapping to move the center, playback, pause and reset.",
  },
  playback: {
    zh: "播放时平滑改变 size，使窗口从小范围打开至画面最远角，再收拢；点按画面设置新的中心并重新开始开合。手动调节参数时暂停，保留当前设定。",
    en: "During playback, smoothly vary size from a small aperture to the farthest image corner and back. A tap sets a new center and restarts the cycle. Pause for manual adjustments and preserve the chosen settings.",
  },
  checks: {
    zh: "暂停后增大 size 应扩大可见区域；固定 size 并增大 edgeBlurLength 应使边缘更柔和。点按应移动中心，改变画面宽高比后窗口仍为圆形。",
    en: "When paused, increasing size must reveal a larger area. With size fixed, increasing edgeBlurLength must soften the rim. Tapping moves the center, and the aperture stays circular at different viewport aspect ratios.",
  },
};
