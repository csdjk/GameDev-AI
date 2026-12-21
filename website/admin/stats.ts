import type { SupabaseClient } from "@supabase/supabase-js";
import { base, esc, lang, localized, t } from "../catalog/data";
import { cardThumbnailURL } from "../catalog/card-media";
import { collectionNames, type GalleryItem } from "../catalog/gallery-items";
import { returnKey } from "../catalog/oauth-return";
import { watchSearch } from "../search-input";
import { icon } from "../ui/action-icons";
import "./stats.css";

const metrics = ["views", "likes", "favorites", "copies"] as const;
type Metric = typeof metrics[number];
type Counts = Record<Metric, number> & { listed: boolean };
const labels = {
  views: t("Views", "浏览"), likes: t("Likes", "点赞"),
  favorites: t("Favorites", "收藏"), copies: t("Copies", "复制"),
};
const glyphs = {
  views: icon("eye").outerHTML, favorites: icon("star").outerHTML, copies: icon("copy").outerHTML,
  likes: '<svg class="u-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 21 3.5 12.7C-2 7 5.8-1 12 5.5 18.2-1 26 7 20.5 12.7Z"/></svg>',
};

function parseStats(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid gallery statistics");
  return Object.entries(value).map(([key, counts]: [string, Counts]) => {
    if (typeof counts?.listed !== "boolean" || metrics.some(k => !Number.isSafeInteger(counts[k]) || counts[k] < 0))
      throw Error("Invalid statistics for " + key);
    return { key, counts };
  });
}

export function mountStats(items: () => Map<string, GalleryItem>, names: Map<string, string>) {
  const panel = document.getElementById("stats")!;
  const edit = document.getElementById("edit-section")!;
  const stats = document.getElementById("stats-section")!;
  const editor = document.getElementById("editor")!;
  const format = new Intl.NumberFormat(lang);
  const size = 15;
  let page = 0, version = 0;
  let sort: Metric = "views";
  let descending = true;
  let rows: ReturnType<typeof parseStats> = [];
  let client: SupabaseClient | undefined;
  panel.innerHTML = `<div class="stats-head"><h2>${t("All effects", "全馆概览")}</h2>
    <span id="stats-status" role="status"></span><button id="stats-refresh">${t("Refresh","刷新")}</button></div>
    <div id="stats-data" hidden>
      <div class="stats-summary">${metrics.map(k => `<div class="stat-${k}"><span>${glyphs[k]}${labels[k]}</span><strong id="total-${k}"></strong></div>`).join("")}</div>
      <p class="stats-note">${t("Views and copies are cumulative. Likes and favorites reflect current account activity.", "浏览、复制为累计次数，点赞、收藏为当前有效的账号记录。")}</p>
      <div class="stats-tools"><h2>${t("By effect","效果明细")}</h2>
      <input type="search" id="stats-search" aria-label="${t("Search effects","搜索效果")}" placeholder="${t("Search effects or IDs","搜索效果名称或 ID")}"></div>
      <div class="admin-panel"><table><thead><tr><th>${t("Effect","效果")}</th>
      ${metrics.map(k => `<th><button data-sort="${k}" aria-label="${labels[k]}" title="${labels[k]}">${glyphs[k]}<span>${labels[k]}</span><span class="direction" aria-hidden="true"></span></button></th>`).join("")}
      </tr></thead><tbody></tbody></table>
      <nav class="admin-pager" aria-label="${t("Analytics pages","统计翻页")}"><button id="stats-prev">${t("Previous","上一页")}</button>
      <span id="stats-range" role="status"></span><button id="stats-next">${t("Next","下一页")}</button></nav></div>
    </div>`;
  const data = panel.querySelector<HTMLElement>("#stats-data")!;
  const status = panel.querySelector<HTMLElement>("#stats-status")!;
  const action = panel.querySelector<HTMLButtonElement>("#stats-refresh")!;
  const search = panel.querySelector<HTMLInputElement>("#stats-search")!;
  const prev = panel.querySelector<HTMLButtonElement>("#stats-prev")!;
  const next = panel.querySelector<HTMLButtonElement>("#stats-next")!;
  const controls = panel.querySelectorAll<HTMLButtonElement>("[data-sort]");

  function render() {
    const q = search.value.trim().normalize("NFKC").toLowerCase();
    const matches = rows.filter(r => (names.get(r.key) ?? r.key).includes(q));
    matches.sort((a, b) => (a.counts[sort] - b.counts[sort]) * (descending ? -1 : 1) || a.key.localeCompare(b.key));
    for (const button of controls) {
      const active = button.dataset.sort === sort;
      button.parentElement!.setAttribute("aria-sort", active ? descending ? "descending" : "ascending" : "none");
      button.querySelector(".direction")!.textContent = active ? (descending ? "↓" : "↑") : "";
    }
    const start = page * size;
    panel.querySelector("tbody")!.innerHTML = matches.slice(start, start + size).map(({key, counts}) => {
      const item = items().get(key);
      const title = item ? localized(item.title, lang) : key;
      const meta = item ? localized(collectionNames[item.collection], lang) : "";
      return `<tr data-effect="${esc(key)}"><th scope="row"><div>
        ${item ? `<img src="${esc(cardThumbnailURL(key, item.image))}" alt="" loading="lazy">` : ""}
        <span title="${esc(key)}">${esc(title)}<small>${esc(meta)} ${counts.listed ? "" : t("Unlisted", "已下架")}</small></span></div></th>
        ${metrics.map(k => `<td>${format.format(counts[k])}</td>`).join("")}</tr>`;
    }).join("") || `<tr><td colspan="5">${t("No matching effects","没有符合条件的效果")}</td></tr>`;
    panel.querySelector("#stats-range")!.textContent = matches.length
      ? `${start + 1}–${Math.min(start + size, matches.length)} / ${matches.length}` : "0";
    prev.disabled = page === 0;
    next.disabled = start + size >= matches.length;
  }
  watchSearch(search, () => { page = 0; render(); });
  for (const button of controls) button.onclick = () => {
    const field = button.dataset.sort as Metric;
    descending = field !== sort || !descending;
    sort = field;
    page = 0;
    render();
  };
  function turn(delta: number) {
    page += delta;
    render();
    search.scrollIntoView({ block: "center", behavior: "instant" });
  }
  prev.onclick = () => turn(-1);
  next.onclick = () => turn(1);

  function clear() {
    version++;
    data.hidden = true;
    rows = [];
    panel.querySelector("tbody")!.replaceChildren();
    for (const k of metrics) panel.querySelector("#total-" + k)!.textContent = "";
  }
  function prompt(message: string, login = false) {
    status.textContent = message;
    action.disabled = false;
    action.textContent = login ? t("Sign in with GitHub", "GitHub 登录") : t("Retry", "重试");
    action.onclick = login ? authenticate : refresh;
  }
  async function authenticate() {
    action.disabled = true;
    try {
      sessionStorage.setItem(returnKey, location.href);
      const { error } = await client!.auth.signInWithOAuth({ provider: "github",
        options: { redirectTo: new URL(base, location.origin).href } });
      if (error) throw error;
    } catch (error) {
      console.warn("Admin sign-in failed", error);
      prompt(t("Sign-in failed.", "登录失败。"), true);
    }
  }
  async function refresh() {
    clear();
    const request = version;
    action.disabled = true;
    status.textContent = t("Loading…", "正在读取统计…");
    const url = import.meta.env.VITE_SUPABASE_URL;
    if (!url) {
      action.hidden = true;
      status.textContent = t("Connect Supabase to view analytics.", "接入 Supabase 后即可查看统计。");
      return;
    }
    try {
      if (!client) {
        const { createClient } = await import("@supabase/supabase-js");
        if (version !== request) return;
        client = createClient(url, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          { auth: { flowType: "pkce", detectSessionInUrl: false } });
        client.auth.onAuthStateChange((event) => {
          if (event === "SIGNED_OUT" || event === "SIGNED_IN") {
            clear();
            if (!panel.hidden) setTimeout(() => void refresh(), 0);
          }
        });
      }
      const { data: { session }, error: authError } = await client.auth.getSession();
      if (version !== request) return;
      if (authError) throw authError;
      if (!session) return prompt(t("Sign in as a maintainer.", "请使用管理员账号登录。"), true);
      const result = await client.rpc("gallery_stats").abortSignal(AbortSignal.timeout(12000));
      if (version !== request) return;
      if (result.error?.code === "42501")
        return prompt(t("This account cannot view analytics.", "当前账号没有查看统计的权限。"), true);
      if (result.error) throw result.error;
      rows = parseStats(result.data);
      for (const k of metrics) {
        const total = rows.reduce((sum, r) => sum + r.counts[k], 0);
        panel.querySelector("#total-" + k)!.textContent = format.format(total);
      }
      page = 0;
      render();
      status.textContent = t("Updated ", "更新于 ") + new Date().toLocaleTimeString(lang);
      action.disabled = data.hidden = false;
      action.textContent = t("Refresh", "刷新");
      action.onclick = refresh;
    } catch (error) {
      if (version !== request) return;
      console.warn("Gallery statistics unavailable", error);
      prompt(t("Could not load analytics.", "读取统计失败。"));
    }
  }
  function select(show: boolean) {
    editor.hidden = show;
    panel.hidden = !show;
    stats.setAttribute("aria-pressed", String(show));
    edit.setAttribute("aria-pressed", String(!show));
    const url = new URL(location.href);
    if (show) url.searchParams.set("panel", "stats");
    else url.searchParams.delete("panel");
    history.replaceState(history.state, "", url);
    if (show) void refresh();
    else clear();
  }
  edit.onclick = () => select(false);
  stats.onclick = () => select(true);
  if (new URL(location.href).searchParams.get("panel") === "stats") select(true);
}
