export type Language = "en" | "zh";
export function localLanguage(): Language {
  const query = new URLSearchParams(location.search).get("lang");
  if (query === "zh" || query === "en") {
    try {
      localStorage.setItem("language", query);
    } catch {
      /* Storage can be disabled in private sessions. */
    }
    return query;
  }
  try {
    if (localStorage.getItem("language"))
      return localStorage.getItem("language")!.startsWith("zh") ? "zh" : "en";
  } catch {
    /* Private browsing. */
  }
  return navigator.language.startsWith("zh") ? "zh" : "en";
}
