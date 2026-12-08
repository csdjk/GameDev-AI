import methods from "../content/film-methods.json";
import opticalFilm from "../../skills/thin-film/entry.json";
import type { Language } from "../language";
import { effectURL, listed } from "./visibility";
import "./film-navigation.css";

const entries = [
  ...methods.map(({ id, title }) => ({ id, title, collection: "unity" as const })),
  { id: opticalFilm.slug, title: opticalFilm.title, collection: "skills" as const },
];

export function showFilmNavigation(after: HTMLElement, collection: string, id: string, lang: Language) {
  if (after.nextElementSibling?.classList.contains("film-methods")) after.nextElementSibling.remove();
  const current = entries.find(entry => entry.collection === collection && entry.id === id);
  if (!current) return;
  const visible = entries.filter(entry => listed(entry.collection, entry.id));
  if (visible.length < 2) return;

  const details = document.createElement("details");
  details.className = "film-methods";
  const summary = document.createElement("summary");
  summary.textContent = lang === "zh" ? `切换虹彩实现（${visible.length}）` : `Iridescence methods (${visible.length})`;
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", lang === "zh" ? "虹彩实现" : "Iridescence methods");
  for (const entry of visible) {
    const choice = document.createElement(entry === current ? "span" : "a");
    choice.textContent = entry.title[lang];
    if (choice instanceof HTMLAnchorElement) choice.href = effectURL(entry.collection + ":" + entry.id, lang);
    else choice.setAttribute("aria-current", "page");
    nav.append(choice);
  }
  details.append(summary, nav);
  after.after(details);
}
