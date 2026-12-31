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
        ? "用两名角色演示中国剑术三连击。选用获授权的 Quinn 或比例相近、带手指骨骼的人形模型，独立驱动两套骨骼，配描边和分档光照。右手握剑，虚步亮剑指，左手食指和中指并拢伸直。云剑在头顶平绕一圈，接进步横抹、低起上撩，再提膝收锋、弓步直刺，最后回身收势。直刺时前膝屈、后腿直，臂剑成一直线。逐击判定命中，对手中招时后撤，挥空时保持防御。"
        : "Stage a three-hit Chinese straight-sword duel. Use two independent Quinn rigs if licensed, or similar humanoid rigs with articulated fingers. Add outlines and stepped lighting. Hold the sword in the right hand. Start with weight on the rear leg and extend the left index and middle fingers together. Circle the blade horizontally overhead, step into a horizontal sweep and cut upward from low beside the body. Raise one knee and draw the blade back. Lunge with the front knee bent, rear leg straight and sword in line with the arm. Turn and recover. The defender recoils on each confirmed hit and holds guard on a miss.",
    );
    appendBefore(
      zh ? "当前参数" : "Current settings",
      zh
        ? "时间轴长 5.2 秒。横抹、上撩、直刺的动作时间分别为 1.22、1.88、3.36 秒，命中时分别顿帧 0.055、0.075、0.17 秒。三击全中时，对应的播放时间为 1.22、1.935、3.49 秒。按绝对时间计算姿态和拖尾，支持反向拖动。仅在最后一刺命中时，让宣纸背景短暂闪白一次，保留双方剪影。开启「减少动态效果」时关闭闪白。"
        : "Use a 5.2-second timeline. Stage the sweep, rising cut and thrust at motion times 1.22, 1.88 and 3.36 s, with hit stops of 0.055, 0.075 and 0.17 s. If all three connect, the playback times are 1.22, 1.935 and 3.49 s. Evaluate pose and trail from absolute time so the timeline can scrub backwards. Flash the paper background white once only if the final thrust lands. Keep both silhouettes visible and skip the flash for reduced motion.",
    );
    appendBefore(
      zh ? "交付内容" : "Deliverables",
      zh
        ? "逐击测试命中与挥空。反向拖动再回到同一帧，剑锋与拖尾应回到原位。切换玄墨、月白、幻彩三种配色，检查暂停、静音、循环、重播和慢动作。"
        : "Test a hit and a miss for each strike. Scrub backwards and return to the same frame to check that the blade and trail return to their original positions. Switch between Ink & Vermilion, Moonlit Ink and Astral Ink. Check pause, mute, looping, replay and slow motion.",
    );
  }
  if (extra.length)
    appendBefore(
      zh ? "验收标准" : "Acceptance checks",
      extra.join(zh ? "，" : ", "),
    );
  return renderPromptTemplate(translateDocument(prompt, lang), settings);
}
