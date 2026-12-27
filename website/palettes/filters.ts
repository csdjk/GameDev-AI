import { issueTitle, type Caption, type PaletteIssue, type Study } from "./studies.ts";

export const styleGroups: { id: string; name: Caption; pattern: RegExp }[] = [
  { id: "pixel", name: ["Pixel art", "像素画"], pattern: /像素|pixel/i },
  { id: "painted", name: ["Hand-painted", "手绘与水墨"], pattern: /手绘|水彩|水粉|水墨|朱墨|油画|厚涂|gouache|watercolou?r|hand[- ](drawn|painted)|ink wash|oil paint/i },
  { id: "print", name: ["Prints & silhouettes", "版画与剪影"], pattern: /版画|剪影|木刻|印刷|硬边色块|print|woodcut|silhouette/i },
  { id: "cartoon", name: ["Comics & cartoons", "漫画与动画"], pattern: /漫画|卡通|动画|童话|赛璐璐|comic|cartoon|anime|cel[- ]shad/i },
  { id: "3d", name: ["3D & miniatures", "立体与微缩"], pattern: /微缩|体素|等距|低多边形|低模|玩具质感|3d|diorama|miniature|voxel|isometric|low[- ]?poly/i },
  { id: "realism", name: ["Realism & concept art", "写实与概念画"], pattern: /写实|概念|realism|realistic|concept art/i },
];

export const colorFamilies = {
  red:    { name: ["Red", "红色"],       sample: "#ef5953" },
  orange: { name: ["Orange", "橙色"],   sample: "#ff964c" },
  yellow: { name: ["Yellow", "黄色"],   sample: "#f6d362" },
  green:  { name: ["Green", "绿色"],    sample: "#68c887" },
  cyan:   { name: ["Cyan", "青色"],     sample: "#51cfcf" },
  blue:   { name: ["Blue", "蓝色"],     sample: "#639efd" },
  purple: { name: ["Purple", "紫色"],   sample: "#a88bee" },
  pink:   { name: ["Pink", "粉色"],     sample: "#f086b2" },
  black:  { name: ["Black", "黑色"],    sample: "#16171c" },
  gray:   { name: ["Gray", "灰色"],     sample: "#9199a5" },
  white:  { name: ["White", "白色"],    sample: "#f6f7fa" },
} satisfies Record<string, { name: Caption; sample: string }>;

// Classify the four actual swatches, independent of their poetic names or the poster paper.
export function colorFamily(hex: string): keyof typeof colorFamilies {
  const rgb = Number.parseInt(hex.slice(1), 16);
  const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 510;
  if (lightness >= 0.87) return "white";
  if (lightness <= 0.075 || (lightness < 0.16 && delta < 14)) return "black";
  const saturation = delta / (255 - Math.abs(max + min - 255));
  if (saturation < 0.17) return "gray";
  const sector = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  const hue = (sector * 60 + 360) % 360;
  if (hue < 14 || hue >= 345) return "red";
  if (hue < 36) return "orange";
  if (hue < 69) return "yellow";
  if (hue < 172) return "green";
  if (hue < 190) return "cyan";
  if (hue < 245) return "blue";
  if (hue < 315) return "purple";
  return "pink";
}

const normalize = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/([红橙黄绿青蓝紫粉黑白金灰])色/g, "$1");

export function searchWords(query: string) {
  return normalize(query.trim()).split(/\s+/).filter(Boolean);
}

export const styleKey = (study: Study) => "style:" + study.style[1];

export function indexStudy(issue: PaletteIssue, study: Study, localized = "") {
  const number = String(issue.number).padStart(2, "0");
  const styles = styleGroups.filter(group => group.pattern.test(study.style.join(" ")));
  const colors = study.colors.map(([hex]) => colorFamily(hex));
  const keywords = [
    "第" + number + "期", "第" + issue.number + "期", "Issue " + number, ...issueTitle(issue.topic),
    "游戏配色 " + number + "｜" + issue.topic,
    study.game, study.chinese, study.studio, study.tags, ...study.style, localized,
    ...styles.flatMap(group => group.name), ...colors.flatMap(id => colorFamilies[id].name),
    ...study.subject, ...study.colors.flat(), ...(study.reference === undefined ? study.scenes.flat() : []), ...study.note,
    ...(study.genres?.flat() ?? []), ...(study.details?.flatMap(detail => detail.label) ?? []),
  ].join(" ");
  return {
    issue: String(issue.number), colors, keywords: normalize(keywords),
    styles: [...styles.map(group => group.id), styleKey(study)],
  };
}

export type Filters = { issue: string; style: string; colors: string[]; words: string[] };

export function matchesStudy(entry: ReturnType<typeof indexStudy>, filters: Filters) {
  return (!filters.issue || entry.issue === filters.issue)
    && (!filters.style || entry.styles.includes(filters.style))
    && filters.colors.every(color => entry.colors.some(value => value === color))
    && filters.words.every(word => entry.keywords.includes(word));
}
