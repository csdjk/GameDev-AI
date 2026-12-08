/** Restore the list or glossary term that led to this preview, including its search. */
export function bindBrowseBack(
  link: HTMLAnchorElement,
  base: string,
  lang: "en" | "zh",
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
  for (const key of ["lang", "category", "q", "collection", "kind", "group", "shown", "topic"]) {
    const value = source.searchParams.get(key);
    if (value) target.searchParams.set(key, value);
  }
  for (const tag of source.searchParams.getAll("tag")) target.searchParams.append("tag", tag);
  const changedLanguage =
    source.searchParams.has("lang") && source.searchParams.get("lang") !== lang;
  if (changedLanguage) target.searchParams.set("lang", lang);
  if (home) target.hash = "catalog";
  link.href = target.href;
  const labels = fromTerm
    ? ["Back to term", "返回词条"]
    : glossary && target.searchParams.has("topic")
      ? ["Filtered glossary", "返回筛选结果"]
    : target.searchParams.has("q")
      ? ["Search results", "返回搜索结果"]
      : ["tag", "category", "collection", "kind", "group"].some(key => target.searchParams.has(key))
        ? ["Filtered effects", "返回筛选结果"]
        : glossary
          ? ["Glossary", "术语图鉴"]
          : ["Effect library", "效果馆"];
  link.textContent = "← " + labels[lang === "zh" ? 1 : 0];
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
