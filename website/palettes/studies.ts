import { interpolate } from "../locales/translation.ts";
import editions from "./editions.json" with { type: "json" };

export type Caption = [en: string, zh: string];
type Swatch = [hex: string, ...name: Caption];
interface Detail { box: [number, number, number, number]; label: Caption }

interface StudyFields {
  id: string;
  frame: string;
  game: string;
  chinese: string;
  studio: string;
  source: string;
  style: Caption;
  subject: Caption;
  colors: [Swatch, Swatch, Swatch, Swatch];
  note: Caption;
  prompt: Caption;
  edition?: { paper: string; ink: string; accent: string };
}

type Card = StudyFields & (
  | { details: [Detail, Detail]; genres: [Caption, Caption, Caption] }
  | { details?: never; genres?: never }
) & (
  | { reference: string; referenceKind?: "key_art" | "cover" | "gameplay"; heroFocus?: [number, number]; scenes?: never }
  | { reference?: never; scenes: [Caption, Caption, Caption] }
);
export type Study = Card & { tags: string };

// Keep the color names and values in the prompt in sync with the four copyable swatches.
export function stylePrompt(study: Study, language: "zh" | "en") {
  const index = language === "zh" ? 1 : 0;
  const colors = study.colors.map(([hex, en, zh]) => language === "zh"
    ? zh + "（" + hex + "）"
    : (study.edition ? en : en.toLowerCase()) + " (" + hex + ")");
  return interpolate(study.prompt[index], { a: colors[0], b: colors[1], c: colors[2], d: colors[3] });
}

// Include common alternate titles and the original hand-curated style searches.
const searchAliases = new Map([
  ["Hades", "哈迪斯 美漫 高对比 红黑 热血 greek comic red black"],
  ["GRIS", "晕染 粉色 清新 水彩画 soft pink watercolor"],
  ["Hyper Light Drifter", "像素风 科幻 废土 16-bit pixel art magenta sci-fi"],
  ["Firewatch", "剪影 暖色 黄昏 扁平 平面 海报 orange sunset silhouette"],
  ["Monument Valley", "等轴测 极简 马卡龙 视错觉 minimalist isometric pastel"],
  ["Hollow Knight", "横版 暗黑 冷色 蓝调 dark fantasy blue gothic"],
  ["Stray", "赛博朋克 科幻 青橙 电影感 cyberpunk cinematic neon"],
  ["Ōkami", "浮世绘 日式 东方 水墨画 sumi-e ukiyo-e red ink"],
  ["Cuphead", "怀旧 卡通 赛璐璐 复古美式 retro cartoon cel animation"],
  ["TUNIC", "小狐狸 低模 治愈 森系 低多边形 low poly lowpoly green cozy"],
  ["Cyberpunk 2077", "赛博朋克2077"],
  ["Ghost of Tsushima Director's Cut", "对马岛之鬼 對馬戰鬼"],
  ["Red Dead Redemption 2", "荒野大镖客2 荒野大镖客救赎2 碧血狂杀2 RDR2"],
  ["God of War Ragnarök", "战神5 战神诸神黄昏"],
  ["Assassin's Creed Origins", "刺客信条起源"],
  ["Horizon Forbidden West", "地平线西之绝境 地平线2"],
  ["Monster Hunter Wilds", "怪物猎人荒野 怪猎荒野"],
]);

type WorkbenchIssue = { number: number; topic: string; studies: Card[] };
export type PaletteIssue = { number: number; topic: string; studies: Study[] };

// Older workbench links and saved searches use the original issue names.
const earlierTitles = new Map<number, Caption>([
  [1, ["Guide the eye with color", "游戏配色 01｜用颜色指路"]],
  [2, ["A touch of warmth", "游戏配色 02｜留一点暖色"]],
  [3, ["How do you paint reflections in rippling water?", "游戏配色 03｜水面起风了，倒影怎么画"]],
  [4, ["What color are shadows on snow?", "游戏配色 04｜雪地里的影子该涂什么颜色"]],
  [5, ["Do backlit silhouettes have to be black?", "游戏配色 05｜逆光的剪影一定要涂黑吗"]],
]);

const englishTitles = new Map([
  ["一抹亮色，能把视线引到哪", "Where does a single bright accent lead the eye?"],
  ["只看配色，能认出主角吗", "Can you recognize a hero by color alone?"],
  ["暖色该铺满，还是只点一点", "A wash of warm color or just a touch?"],
  ["前景和背景，怎么拉开距离", "How do you separate foreground and background?"],
  ["剪影一定要画成黑色吗", "Do silhouettes have to be black?"],
  ["经典封面，第一眼看哪里", "What catches your eye on an iconic game cover?"],
  ["大场面里，怎么突出主角", "How do you make a hero stand out in a busy scene?"],
]);

export function issueTitle(topic: string): Caption {
  return [englishTitles.get(topic) ?? topic, topic];
}

export function collectIssues(feed: WorkbenchIssue[]): PaletteIssue[] {
  const result = feed.map(({ number, topic, studies }) => ({
    number, topic,
    studies: studies.map(study => ({
      ...study,
      tags: [topic, "游戏配色", String(number).padStart(2, "0"), earlierTitles.get(number)?.join(" "),
        searchAliases.get(study.game)].filter(Boolean).join(" "),
    })),
  }));
  result.sort((a, b) => b.number - a.number);
  for (const [i, issue] of result.entries()) {
    if (!Number.isInteger(issue.number) || issue.number < 1 || issue.number === result[i - 1]?.number ||
        !issue.topic.trim() || issue.studies.length !== 5) {
      throw new Error("Invalid palette issue " + issue.number);
    }
  }
  return result;
}

export const issues = collectIssues(editions as WorkbenchIssue[]);
export const studies = issues.flatMap(issue => issue.studies);
