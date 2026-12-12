import methods from "../content/film-methods.json";
import { localized, translate, type Locale } from "../language";
import { effectURL, listed } from "./visibility";
import { savedCard } from "./card-overrides";
import "./film-navigation.css";

document.addEventListener("pointerdown", event => {
  const open = document.querySelector<HTMLDetailsElement>(".film-methods[open]");
  if (open && event.target instanceof Node && !open.contains(event.target)) open.open = false;
});

const entries = [
  ...methods.map(({ id, title }) => ({ id, title, collection: "unity" as const })),
];

export function showFilmNavigation(container: HTMLElement, collection: string, id: string, lang: Locale) {
  container.replaceChildren();
  const current = entries.find(entry => entry.collection === collection && entry.id === id);
  if (!current) return;
  const visible = entries.filter(entry => listed(entry.collection, entry.id));
  if (visible.length < 2) return;

  const details = document.createElement("details");
  details.className = "film-methods";
  const summary = document.createElement("summary");
  summary.textContent = translate("Switch method", "切换实现", lang);
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", translate("Iridescence methods", "虹彩实现", lang));
  for (const entry of visible) {
    const choice = document.createElement(entry === current ? "span" : "a");
    choice.textContent = localized(savedCard(entry.collection + ":" + entry.id)?.title ?? entry.title, lang);
    if (choice instanceof HTMLAnchorElement) choice.href = effectURL(entry.collection + ":" + entry.id, lang);
    else choice.setAttribute("aria-current", "page");
    nav.append(choice);
  }
  details.append(summary, nav);
  container.append(details);
  details.addEventListener("keydown", event => {
    if (event.key === "Escape" && details.open) {
      event.preventDefault();
      details.open = false;
      summary.focus();
    }
  });
  details.addEventListener("focusout", event => {
    if (event.relatedTarget instanceof Node && !details.contains(event.relatedTarget)) details.open = false;
  });
}
