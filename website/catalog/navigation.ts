import "./preview-dialogs";
import { translate, type Locale } from "../language";

/** Keep the originating card focused when the browser rebuilds a list on Back. */
export function rememberListPosition(host: HTMLElement, selector: string) {
  let clicked: string | undefined;
  host.addEventListener("click", event => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(selector) : null;
    if (link && !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
      clicked = link.href;
  });
  window.addEventListener("pagehide", () => {
    const focus = document.activeElement;
    const href = focus instanceof HTMLAnchorElement && host.contains(focus) && focus.matches(selector) ? focus.href : clicked;
    history.replaceState({ ...history.state, listReturn: href ? { href, y: window.scrollY } : undefined }, "");
  });
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const saved = history.state?.listReturn;
  if ((navigation?.type === "back_forward" || navigation?.type === "reload") && saved && document.activeElement === document.body) {
    const card = [...host.querySelectorAll<HTMLAnchorElement>(selector)].find(link => link.href === saved.href);
    if (card) {
      card.focus({ preventScroll: true });
      if (Number.isFinite(saved.y)) window.scrollTo(0, saved.y);
    }
  }
}

/** Restore the list or glossary term that led to this preview, including its search. */
export function bindBrowseBack(
  link: HTMLAnchorElement,
  base: string,
  lang: Locale,
  termPage = false,
) {
  const sourceHref = history.state?.browseSource || document.referrer;
  if (!sourceHref) return;
  const source = new URL(sourceHref, location.origin);
  if (source.origin !== location.origin) return;
  const path = source.pathname.replace(/index\.html$/, "").replace(/\/?$/, "/");
  const home = path === base;
  const glossary = path === base + "terms/";
  const fromTerm =
    !termPage &&
    path.startsWith(base + "terms/") &&
    /^[a-z0-9-]+\/$/.test(path.slice((base + "terms/").length));
  if (!home && !glossary && !fromTerm) return;

  // Reloads (including language changes) use the current document as referrer.
  // Remember the browse parent on this history entry, independent of other tabs.
  if (history.state?.browseSource !== source.href)
    history.replaceState({ ...history.state, browseSource: source.href }, "");
  const target = new URL(path, location.origin);
  for (const key of ["lang", "category", "q", "skill", "favorites", "collection", "kind", "group", "shown", "topic", "lab", "sort", "dir", "level", "path"]) {
    const value = source.searchParams.get(key);
    if (value) target.searchParams.set(key, value);
  }
  for (const tag of source.searchParams.getAll("tag")) target.searchParams.append("tag", tag);
  const changedLanguage =
    source.searchParams.has("lang") && source.searchParams.get("lang") !== lang;
  target.searchParams.set("lang", lang);
  if (home) target.hash = "catalog";
  link.href = target.href;
  const labels = fromTerm
    ? ["Back to term", "返回词条"]
    : glossary && ["topic", "lab", "category", "level", "path"].some(key => target.searchParams.has(key))
      ? ["Filtered glossary", "返回筛选结果"]
    : target.searchParams.has("q")
      ? ["Search results", "返回搜索结果"]
      : ["tag", "category", "skill", "collection", "kind", "group"].some(key => target.searchParams.has(key))
        ? ["Filtered effects", "返回筛选结果"]
        : glossary
          ? ["Glossary", "术语图鉴"]
          : ["Effect library", "效果馆"];
  link.textContent = "← " + translate(labels[0], labels[1], lang);
  // Native Back also recovers the original scroll position across a glossary → demo trip.
  link.onclick = (event) => {
    if (
      changedLanguage ||
      history.state?.nestedCase ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      window.history.length < 2
    )
      return;
    event.preventDefault();
    window.history.back();
  };
}
