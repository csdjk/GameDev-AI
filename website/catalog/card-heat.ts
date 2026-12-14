import { effectHeat, loadEffectHeat, onEffectHeatChange, type EffectHeat } from "./heat";
import { esc, lang, t, message } from "./data";

const compact = new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 });
const exact = new Intl.NumberFormat(lang);
const flame = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M13 2c1.2 5.2-2 6.6-2 9.2 2.3-.7 3.7-2.4 4-4.6 3.2 3.5 5 6.4 4.3 9.7a7.5 7.5 0 0 1-14.5-.2C4 12.4 6 9.2 8.6 6.8c-.1 2.1.2 3.5 1.1 4.3C9.5 7.6 12.5 5.7 13 2Z"/></svg>';

function heatLabel(heat?: EffectHeat) {
  if (!heat) return t("7-day copy count unavailable", "近 7 天复制次数暂无数据");
  const week = exact.format(heat.week), total = exact.format(heat.total);
  return message("{week} copies in the last 7 UTC days · {total} all time", { week, total },
    "近 7 天复制 {week} 次 · 累计 {total} 次（按 UTC 日期统计）", lang);
}

export function cardHeatBadge(key: string) {
  const heat = effectHeat(key), label = esc(heatLabel(heat));
  return `<span class="effect-heat" data-heat-key="${esc(key)}" data-quiet="${!heat?.week}" role="img" aria-label="${label}" title="${label}">${flame}<span>${heat ? compact.format(heat.week) : "—"}</span></span>`;
}

export function bindCardHeat(reorder?: () => void) {
  const stop = onEffectHeatChange(() => {
    reorder?.();
    for (const badge of document.querySelectorAll<HTMLElement>(".effect-heat[data-heat-key]")) {
      const heat = effectHeat(badge.dataset.heatKey!);
      const label = heatLabel(heat);
      if (badge.title === label) continue;
      badge.dataset.quiet = String(!heat?.week);
      badge.title = label;
      badge.setAttribute("aria-label", label);
      badge.querySelector("span")!.textContent = heat ? compact.format(heat.week) : "—";
    }
  });
  window.addEventListener("pagehide", event => { if (!event.persisted) stop(); });
  return loadEffectHeat().catch(() => { /* Cards keep the unavailable marker until a later refresh. */ });
}
