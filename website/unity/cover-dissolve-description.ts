// This scene's web presentation is a camera aperture, while the archived
// OcclusionDissolve shader retains its separate object-occlusion explanation.
export const coverDissolveSceneKey = "scene/ScreenEffect/CoverDissolve";
export const coverDissolveControls = ["size", "edgeBlurLength"];

export const coverDissolveCopy = {
  what: {
    zh: "柔边圆形窗口显出参考图，窗口外保持黑色。播放时，窗口逐渐扩张，再收拢。",
    en: "A soft circular window reveals the reference image while the area outside stays black. During playback, the window expands and contracts.",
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
    zh: "将屏幕 UV 到点击中心的水平距离乘以画面宽高比，再计算距离 d。以 1 - smoothstep(size, size + edgeBlurLength, d) 得到遮罩并乘到原图颜色；size 控制窗口半径，edgeBlurLength 控制边缘过渡宽度。",
    en: "Scale the horizontal UV distance from the tapped center by the viewport aspect ratio, then calculate distance d. Multiply the source color by 1 - smoothstep(size, size + edgeBlurLength, d). size sets the window radius, and edgeBlurLength sets the feather width.",
  },
  stage: {
    zh: "用全屏参考图作为输入，保持原图比例并覆盖预览区域。圆形窗口内显示图像，外侧为黑色；支持点按改变窗口中心、播放、暂停和复位。",
    en: "Use a full-screen reference image, preserving its aspect ratio while covering the preview area. Show the image inside the circular window and black outside. Support tapping to move the center, playback, pause and reset.",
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
