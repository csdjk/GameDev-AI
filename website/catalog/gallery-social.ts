import type { Session } from "@supabase/supabase-js";
import { base, lang, t } from "./data";
import { siteAccount } from "../ui/account";
import type { createFavorites } from "./favorites";
import "./gallery-social.css";

const url = import.meta.env.VITE_SUPABASE_URL;
export const socialEnabled = !!url;
const changedKey = "gamedev.gallery.changed";
const cacheKey = "gamedev.gallery.ranking:" + url;
const cacheLifetime = 15 * 60_000;
type Counts = [number, number];
type Action = "like" | "favorite";
export const rankedByLikes = (sort: string) => sort === "weekly" || sort === "likes";

export const likeButton = socialEnabled ? `<button type="button" class="card-like" disabled>
  <span class="like-rank" hidden></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3.5 12.7C-2 7 5.8-1 12 5.5 18.2-1 26 7 20.5 12.7Z"/></svg><span class="like-count">—</span></button>` : "";
export const accountFeedback = socialEnabled ? `<div class="gallery-account">
  <button type="button" id="gallery-import" hidden></button>
  <button type="button" id="gallery-retry" hidden>${t("Retry", "重试")}</button>
  <span role="status" id="gallery-notice"></span>
</div>` : "";

function validCounts(pair: unknown): pair is Counts {
  return Array.isArray(pair) && pair.length === 2 && pair.every(Number.isSafeInteger)
    && pair[0] >= 0 && pair[1] >= pair[0];
}
function ranking(data: unknown) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw Error("Invalid gallery ranking");
  const result = new Map<string, Counts>();
  for (const [key, value] of Object.entries(data)) {
    if (!validCounts(value)) throw Error("Invalid like totals");
    result.set(key, value);
  }
  return result;
}
function keys(value: unknown) {
  if (!Array.isArray(value) || value.some(key => typeof key !== "string")) throw Error("Invalid gallery marks");
  return new Set<string>(value);
}

export function createSocial(local: ReturnType<typeof createFavorites>, redraw: () => void,
  available: () => string[], showFavorites: () => void) {
  const account = siteAccount(lang);
  const merge = document.querySelector<HTMLButtonElement>("#gallery-import")!;
  const retry = document.querySelector<HTMLButtonElement>("#gallery-retry")!;
  const notice = document.getElementById("gallery-notice")!;
  let session: Session | null = null;
  let totals: Map<string, Counts> | undefined;
  let mine: { likes: Set<string>; favorites: Set<string> } | undefined;
  let loading = false, generation = 0;
  // Submitted resources are not registered in the cloud effects table.
  const cloud = (key: string) => !!session && !key.startsWith("community:");
  const imports = () => available().filter(key => cloud(key) && local.has(key) && !mine?.favorites.has(key));
  function controls() {
    const count = mine ? imports().length : 0;
    merge.hidden = !count;
    merge.disabled = account.identifying || account.writing || loading;
    merge.textContent = t("Import local favorites", "合并本机收藏") + " · " + count;
    retry.disabled = account.identifying || account.writing || loading;
  }
  function failure(message: string, error: unknown) {
    console.warn("Gallery social", message, error instanceof Error ? error.name :
      (error as { code?: string })?.code ?? "request failed");
    notice.textContent = message;
    retry.hidden = false;
  }
  async function readRanking(useCache: boolean) {
    if (useCache) {
      try {
        const saved = sessionStorage.getItem(cacheKey);
        const cached = saved ? JSON.parse(saved) : import.meta.env.VITE_GALLERY_SNAPSHOT
          ? await fetch(base + "gallery-ranking.json", { signal: AbortSignal.timeout(5000) }).then(r => r.json()) : null;
        if (cached && Date.now() - cached.at < cacheLifetime) return ranking(cached.ranking);
      } catch (error) { console.warn("Gallery snapshot unavailable", error); }
    }
    const data = await account.rpc("gallery_ranking");
    const result = ranking(data);
    try { sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), ranking: data })); }
    catch (error) { console.warn("Gallery cache unavailable", error); }
    return result;
  }
  async function refresh(next: Session | null, personalData: Promise<{ favorites: unknown; likes: unknown }> | undefined, initial: boolean) {
    const version = ++generation;
    loading = true;
    if (next?.user.id !== session?.user.id) mine = undefined;
    session = next;
    retry.hidden = true;
    notice.textContent = "";
    redraw();
    const [board, personal] = await Promise.allSettled([
      readRanking(initial && !next && !rankedByLikes(new URL(location.href).searchParams.get("sort") ?? "")),
      personalData?.then(data => ({ favorites: keys(data.favorites), likes: keys(data.likes) })),
    ]);
    if (generation !== version) return;
    if (board.status === "fulfilled") totals = board.value;
    else failure(t("Could not refresh rankings.", "榜单刷新失败。"), board.reason);
    if (personal.status === "fulfilled") mine = personal.value;
    else {
      failure(t("Could not sync your account.", "账号同步失败。"), personal.reason);
    }
    loading = false;
    redraw();
  }
  async function set(action: Action, items: string[], selected: boolean) {
    if (account.identifying || loading || account.writing || !items.length) return;
    if (!session) return account.authenticate();
    if (!mine) return;
    const version = generation;
    const target = action === "like" ? mine.likes : mine.favorites;
    notice.textContent = "";
    account.writing = true;
    try {
      const data = await account.rpc("gallery_set_mark", { account: session.user.id, action, items, selected });
      if (version !== generation) return;
      if (action === "like") {
        if (!validCounts(data)) throw Error("Invalid like count");
        totals?.set(items[0], data);
      } else if (data !== true) throw Error("Favorite not saved");
      for (const item of items) selected ? target.add(item) : target.delete(item);
      if (items.length > 1) notice.textContent = t("Favorites merged.", "收藏已合并。");
      try {
        sessionStorage.removeItem(cacheKey);
        localStorage.setItem(changedKey, crypto.randomUUID());
      } catch (error) { console.warn("Gallery tab sync unavailable", error); }
    } catch (error) {
      if (version === generation) failure(t("Could not confirm save. Refresh to check.", "保存未确认，请刷新查看。"), error);
    } finally {
      if (version === generation) account.writing = false;
    }
  }
  account.connect({ refresh, redraw, showFavorites, failure });
  merge.onclick = () => set("favorite", imports(), true);
  retry.onclick = () => account.start();
  window.addEventListener("storage", e => {
    if (e.key === changedKey && !account.writing) void account.start();
  });
  return {
    start: () => account.ready,
    controls,
    has: (key: string) => cloud(key) ? !!mine?.favorites.has(key) : local.has(key),
    cloud,
    busy: () => account.identifying || account.writing || (!!session && (loading || !mine)),
    favorite: (key: string) => set("favorite", [key], !mine?.favorites.has(key)),
    like: (key: string) => set("like", [key], !mine?.likes.has(key)),
    count: (key: string, sort: string) => totals?.get(key)?.[sort === "weekly" ? 0 : 1] ?? 0,
    ready: () => !!totals && !loading && retry.hidden,
    refresh: () => { if (account.available && !account.identifying && !loading && !account.writing) void account.refresh(); },
    paint(button: HTMLButtonElement, key: string, sort: string, index: number) {
      const selected = !!mine?.likes.has(key);
      const label = !session ? t("Sign in with GitHub to like", "登录 GitHub 后点赞")
        : selected ? t("Unlike", "取消点赞") : t("Like", "点赞");
      const count = this.count(key, sort);
      button.disabled = this.busy() || loading || !account.available || !totals;
      button.setAttribute("aria-pressed", String(selected));
      button.title = label;
      button.setAttribute("aria-label", totals ? label + " · " + count : label);
      button.querySelector(".like-count")!.textContent = totals ? String(count) : "—";
      const rank = button.querySelector<HTMLElement>(".like-rank")!;
      rank.hidden = !rankedByLikes(sort) || !count;
      rank.textContent = "#" + (index + 1);
    },
  };
}
