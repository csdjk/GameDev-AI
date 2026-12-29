import dates from "../content/gallery-dates.json";
import { lang, t } from "./data";
import { effectKey } from "./card-quick-actions";
import type { GalleryItem } from "./gallery-items";

const storageKey = "gamedev.gallery.sort.v1";
const galleryDates: Record<string, { imported: number; updated: number }> = dates;
const dateFormat = new Intl.DateTimeFormat(lang, { year: "numeric", month: "short", day: "numeric" });
const timestampFormat = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "medium" });

export function sortByDate(items: GalleryItem[], field: "imported" | "updated", sign: number) {
  const dated = items.map(item => ({ item, date: galleryDates[effectKey(item)]?.[field] }));
  dated.sort((a, b) => {
    // Undated contributions stay last in either direction.
    if (a.date == null || b.date == null) return Number(a.date == null) - Number(b.date == null);
    return sign * (a.date - b.date);
  });
  return dated.map(entry => entry.item);
}

// The gallery reuses cards when the sort or filter changes.
export function showCardDate(card: Element, key: string, order: string) {
  const date = order === "imported" || order === "updated" ? galleryDates[key]?.[order] : undefined;
  const stamp = card.querySelector<HTMLTimeElement>("time.card-date");
  if (date == null) {
    stamp?.remove();
    return;
  }
  const instant = new Date(date * 1000);
  const iso = instant.toISOString();
  if (stamp?.dateTime === iso) return;
  const time = stamp ?? document.createElement("time");
  time.className = "card-date";
  time.dateTime = iso;
  time.textContent = dateFormat.format(instant);
  time.title = timestampFormat.format(instant);
  if (!stamp) card.querySelector(".card-copy")!.append(time);
}

export function gallerySort(select: HTMLSelectElement, button: HTMLButtonElement, change: (changedField: boolean) => void) {
  const initialDirection = () => select.value === "name" ? "asc" : "desc";
  let direction = initialDirection();
  function sync() {
    select.title = select.value === "heat"
      ? t("7-day popularity counts copies. All-time copies break ties.", "热度按近 7 天复制次数排序，同分时比较累计次数。")
      : select.selectedOptions[0].text;
    button.hidden = !select.value;
    button.dataset.direction = direction;
    const ascending = direction === "asc";
    const current = ascending ? t("Ascending", "升序") : t("Descending", "降序");
    const toggle = ascending ? t("Switch to descending order", "切换为降序") : t("Switch to ascending order", "切换为升序");
    button.title = current + " · " + toggle;
    button.setAttribute("aria-label", button.title);
  }
  function choose(changedField: boolean) {
    direction = changedField ? initialDirection() : direction === "asc" ? "desc" : "asc";
    sync();
    try {
      if (select.value) localStorage.setItem(storageKey, new URLSearchParams({ sort: select.value, dir: direction }).toString());
      else localStorage.removeItem(storageKey);
    } catch (error) { console.warn("Cannot save gallery order", error); }
    change(changedField);
  }
  select.onchange = () => choose(true);
  button.onclick = () => choose(false);
  return {
    get ascending() { return direction === "asc"; },
    get dir() { return select.value && direction !== initialDirection() ? direction : ""; },
    read(query: URLSearchParams, usePreference: boolean) {
      // Following a link or navigating history must not overwrite the saved choice.
      if (usePreference && !query.has("sort")) {
        try { query = new URLSearchParams(localStorage.getItem(storageKey) ?? ""); }
        catch (error) { console.warn("Cannot read gallery order", error); }
      }
      select.value = query.get("sort") ?? "";
      if (select.selectedIndex < 0) select.value = "";
      const dir = query.get("dir");
      direction = select.value && (dir === "asc" || dir === "desc") ? dir : initialDirection();
      sync();
    },
  };
}
