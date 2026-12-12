import { renderPromptTemplate } from "./catalog/effect-brief";
import type { Values } from "./catalog/data";
import { translateDocument, type Locale } from "./language";

export function makeInkPrompt(
  template: string,
  lang: Locale,
  settings: Values,
  combo: boolean,
  extra: string[],
) {
  const zh = lang === "zh";
  let prompt = template.replace(/\r\n?/g, "\n");
  function appendBefore(heading: string, text: string) {
    const boundary = "\n\n## " + heading;
    prompt = prompt.replace(boundary, "\n" + text + boundary);
  }
  if (combo) {
    appendBefore(
      zh ? "预览场景" : "Preview setup",
      zh
        ? "做成三连击：两道连斩后腾空回旋，再下劈收尾。三段攻击各自记录方向与命中点。"
        : "Build a three-hit combo. Follow two quick strokes with an airborne turn and a descending finisher. Track direction and contact separately for each strike.",
    );
    appendBefore(
      zh ? "当前参数" : "Current settings",
      zh
        ? "用 3.75 秒时间轴驱动动作。以 0.25、0.56、2.04 秒为三次接触节拍，命中时分别顿帧 0.035、0.055、0.12 秒。根据绝对时间求姿态和拖尾，支持反向拖动。"
        : "Drive the motion with a 3.75-second timeline. Stage the three contacts at motion times 0.25, 0.56 and 2.04 s, with hit stops of 0.035, 0.055 and 0.12 s. Evaluate pose and trail from absolute time so the timeline can scrub backwards.",
    );
    appendBefore(
      zh ? "交付内容" : "Deliverables",
      zh
        ? "逐段测试命中与挥空。反向拖动再回到同一帧，刀锋与拖尾应重合。验证暂停、静音、重播和慢放。"
        : "Test contact and miss on each strike. Scrub backwards then return to a frame and verify identical blade and trail positions. Check pause, mute, replay and slow motion.",
    );
  }
  if (extra.length)
    appendBefore(
      zh ? "验收标准" : "Acceptance checks",
      extra.join(zh ? "，" : ", "),
    );
  return renderPromptTemplate(translateDocument(prompt, lang), settings);
}
