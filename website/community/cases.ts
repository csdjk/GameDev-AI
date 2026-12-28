import { localLanguage, translate, translateDocument, type Locale } from "../language";
import covers from "virtual:community-covers";

type LocalText = string | Partial<Record<Locale, string>>;
const kinds = {
  shader: ["Shader / material", "着色器 / 材质"],
  vfx: ["Visual effect", "视觉特效"],
  tool: ["Tool", "开发工具"],
  plugin: ["Plugin", "插件"],
  workflow: ["Workflow", "工作流程"],
  other: ["Other", "其他"],
} as const;

interface Manifest {
  title: LocalText;
  summary: LocalText;
  usage?: LocalText;
  kind?: keyof typeof kinds;
  author?: { name: string; url?: string };
  license?: string;
  source: string;
  demo?: string;
  cover?: string;
  engines?: string[];
  tags?: string[];
}

const lang = localLanguage();
const t = (en: string, chinese: string) => translate(en, chinese, lang);
export const localized = (value: LocalText, locale: Locale = lang) => {
  if (typeof value === "string") return translateDocument(value, locale);
  const direct = value[locale];
  if (direct) return direct;
  return translateDocument(value.en || value.zh || Object.values(value).find(Boolean) || "", locale);
};
const textVariants = (value: LocalText) => typeof value === "string" ? [value] : Object.values(value);
export const kindName = (kind: keyof typeof kinds) => t(kinds[kind][0], kinds[kind][1]);
const byName = new Intl.Collator(lang, { sensitivity: "base", numeric: true }).compare;

const manifests = import.meta.glob<Manifest>("../../community/cases/*/case.json", {
  eager: true, import: "default",
});
export const cases = Object.entries(manifests).map(([path, data]) => {
  const dir = path.slice(0, path.lastIndexOf("/"));
  const slug = dir.slice(dir.lastIndexOf("/") + 1);
  const coverURL = data.cover && Object.hasOwn(covers, slug) ? covers[slug] : undefined;
  const { kind = "other", engines = [], tags = [] } = data;
  const licenseLabel = data.license ?? (data.source === "." ? t("Repository MIT (original code)", "本仓库 MIT（原创代码）") : undefined);
  const terms = [slug, ...textVariants(data.title), ...textVariants(data.summary), data.author?.name,
    kind, ...kinds[kind], kindName(kind), localized(data.title), localized(data.summary), licenseLabel, ...engines, ...tags].join(" ").normalize("NFKC").toLowerCase();
  return { ...data, kind, engines, tags, slug, coverURL, terms, licenseLabel };
}).sort((a, b) => byName(localized(a.title), localized(b.title)));
export type Entry = typeof cases[number];
