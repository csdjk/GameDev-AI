import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { base, lang, t } from "./data";
import { galleryCallback, returnKey } from "./oauth-return";
import { galleryReturnURL } from "./study-route";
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

function mountAccount() {
  const account = document.createElement("div");
  account.className = "gallery-profile";
  account.innerHTML = `<button type="button" id="gallery-login" disabled>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
      <circle cx="12" cy="8" r="3.65"/><path d="M4.8 20c.45-4.1 3.1-6.1 7.2-6.1s6.75 2 7.2 6.1"/>
    </svg>
    <span aria-hidden="true" hidden></span>
    <img alt="" width="36" height="36" referrerpolicy="no-referrer" hidden>
  </button>
  <div id="gallery-profile-menu" hidden>
    <strong></strong>
    <button type="button" id="gallery-favorites">${t("My favorites", "我的收藏")}</button>
    <a id="gallery-manage" href="${base}admin/?panel=manage&lang=${lang}" hidden>${t("Manage entries", "条目管理")}</a>
    <a id="gallery-stats" href="${base}admin/?panel=stats&lang=${lang}" hidden>${t("Analytics", "数据统计")}</a>
    <button type="button" id="gallery-logout">${t("Sign out", "退出登录")}</button>
  </div>`;
  document.querySelector(".gd-header .gd-actions")!.append(account);
  const login = account.querySelector<HTMLButtonElement>("#gallery-login")!;
  const avatar = account.querySelector("img")!;
  const initial = login.querySelector("span")!;
  const menu = account.querySelector<HTMLElement>("#gallery-profile-menu")!;
  const name = menu.querySelector("strong")!;
  const logout = menu.querySelector<HTMLButtonElement>("#gallery-logout")!;
  const favorites = menu.querySelector<HTMLButtonElement>("#gallery-favorites")!;
  function close() {
    menu.hidden = true;
    if (login.hasAttribute("aria-expanded")) login.setAttribute("aria-expanded", "false");
  }
  function dismiss(event: Event) {
    if (!menu.hidden && !account.contains(event.target as Node)) close();
  }
  document.addEventListener("click", dismiss);
  document.addEventListener("focusin", dismiss);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      close();
      login.focus();
    }
  });
  avatar.onload = () => { avatar.hidden = false; initial.hidden = true; };
  avatar.onerror = () => { console.warn("GitHub avatar unavailable"); };
  function identify(session: Session | null) {
    close();
    const metadata = session?.user.user_metadata;
    name.textContent = session ? String(metadata?.user_name || metadata?.preferred_username || "GitHub") : "";
    login.title = session ? t("Account", "我的账号") + " · " + name.textContent : t("Sign in with GitHub", "GitHub 登录");
    login.setAttribute("aria-label", login.title);
    if (session) {
      login.setAttribute("aria-controls", menu.id);
      login.setAttribute("aria-expanded", "false");
    } else {
      login.removeAttribute("aria-controls");
      login.removeAttribute("aria-expanded");
    }
    const src = metadata?.avatar_url;
    initial.textContent = Array.from(name.textContent)[0]?.toUpperCase() ?? "";
    initial.hidden = !session;
    avatar.hidden = true;
    if (typeof src === "string" && src.startsWith("https://avatars.githubusercontent.com/")) avatar.src = src;
    else avatar.removeAttribute("src");
  }
  identify(null);
  return { login, logout, favorites, identify, close, toggle() {
    menu.hidden = !menu.hidden;
    login.setAttribute("aria-expanded", String(!menu.hidden));
  } };
}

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
  let callback = galleryCallback;
  const profile = mountAccount();
  const { login, logout } = profile;
  const analytics = document.getElementById("gallery-stats")!;
  const manage = document.getElementById("gallery-manage")!;
  const merge = document.querySelector<HTMLButtonElement>("#gallery-import")!;
  const retry = document.querySelector<HTMLButtonElement>("#gallery-retry")!;
  const notice = document.getElementById("gallery-notice")!;
  let client: SupabaseClient;
  let session: Session | null = null;
  let totals: Map<string, Counts> | undefined;
  let mine: { likes: Set<string>; favorites: Set<string>; stats: boolean; manage: boolean } | undefined;
  let loading = true, writing = false, generation = 0;
  let identifying = true;
  let listening = false;
  const imports = () => available().filter(key => local.has(key) && !mine?.favorites.has(key));
  function controls() {
    analytics.hidden = identifying || loading || !session || !mine?.stats;
    manage.hidden = identifying || loading || !session || !mine?.manage;
    login.disabled = identifying || writing || !client;
    logout.disabled = login.disabled;
    const count = mine ? imports().length : 0;
    merge.hidden = !count;
    merge.disabled = identifying || writing || loading;
    merge.textContent = t("Import local favorites", "合并本机收藏") + " · " + count;
    retry.disabled = identifying || writing || loading;
  }
  function failure(message: string, error: unknown) {
    console.warn("Gallery social", message, error instanceof Error ? error.name :
      (error as { code?: string })?.code ?? "request failed");
    notice.textContent = message;
    retry.hidden = false;
  }
  async function rpc(name: string, args = {}) {
    const { data, error } = await client.rpc(name, args).abortSignal(AbortSignal.timeout(12000));
    if (error) throw error;
    return data;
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
    const data = await rpc("gallery_ranking");
    const result = ranking(data);
    try { sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), ranking: data })); }
    catch (error) { console.warn("Gallery cache unavailable", error); }
    return result;
  }
  async function refresh(next: Session | null, useCache = false) {
    const version = ++generation;
    loading = true;
    writing = false;
    if (next?.user.id !== session?.user.id) {
      mine = undefined;
      profile.identify(next);
    }
    session = next;
    identifying = false;
    retry.hidden = true;
    notice.textContent = "";
    redraw();
    const [board, personal] = await Promise.allSettled([
      readRanking(useCache && !next),
      next ? rpc("gallery_mine", { account: next.user.id }).then(data =>
        ({ favorites: keys(data.favorites), likes: keys(data.likes), stats: data.stats === true, manage: data.manage === true })) : undefined,
    ]);
    if (generation !== version) return;
    if (board.status === "fulfilled") totals = board.value;
    else failure(t("Could not refresh rankings.", "榜单刷新失败。"), board.reason);
    if (personal.status === "fulfilled") mine = personal.value;
    else {
      if (mine) mine.stats = mine.manage = false;
      failure(t("Could not sync your account.", "账号同步失败。"), personal.reason);
    }
    loading = false;
    redraw();
  }
  async function start() {
    identifying = loading = true;
    controls();
    try {
      if (!client) {
        const { createClient } = await import("@supabase/supabase-js");
        client = createClient(url, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          { auth: { flowType: "pkce", detectSessionInUrl: false } });
      }
      const pending = callback;
      callback = undefined;
      const { data, error } = pending?.code && !pending.error
        ? await client.auth.exchangeCodeForSession(pending.code, { flowId: pending.flowId })
        : await client.auth.getSession();
      if (error) throw error;
      if (pending?.panel && !pending.error && data.session) {
        location.replace(base + "admin/?panel=" + pending.panel + "&lang=" + lang);
        return;
      }
      await refresh(data.session, !rankedByLikes(new URL(location.href).searchParams.get("sort") ?? ""));
      if (pending?.error) notice.textContent = pending.error === "access_denied"
        ? t("GitHub sign-in cancelled.", "已取消 GitHub 登录。")
        : t("Sign-in failed. Sign in again.", "登录失败，请重新登录。");
    } catch (error) {
      identifying = loading = false;
      failure(t("Sign-in unavailable. Try again.", "暂时无法登录，请重试。"), error);
      redraw();
    }
    if (client && !listening) {
      listening = true;
      client.auth.onAuthStateChange((event, next) => {
        if (event === "SIGNED_OUT" || next?.user.id !== session?.user.id) {
          analytics.hidden = manage.hidden = true;
          setTimeout(() => void refresh(next), 0);
        }
      });
    }
  }
  async function authenticate(fromHeader = false) {
    if (identifying || writing) return;
    identifying = true;
    redraw();
    try {
      if (session) {
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error) throw error;
      } else {
        const back = new URL(galleryReturnURL());
        if (fromHeader) back.hash = "";
        back.searchParams.set("lang", lang);
        sessionStorage.setItem(returnKey, back.href);
        const { error } = await client.auth.signInWithOAuth({ provider: "github",
          options: { redirectTo: new URL(base, location.origin).href } });
        if (error) throw error;
      }
    } catch (error) {
      identifying = false;
      failure(t("Account action failed. Try again.", "账号操作失败，请重试。"), error);
      redraw();
    }
  }
  async function set(action: Action, items: string[], selected: boolean) {
    if (identifying || loading || writing || !items.length) return;
    if (!session) return authenticate();
    if (!mine) return;
    const version = generation;
    const target = action === "like" ? mine.likes : mine.favorites;
    writing = true;
    notice.textContent = "";
    redraw();
    try {
      const data = await rpc("gallery_set_mark", { account: session.user.id, action, items, selected });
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
      if (version === generation) { writing = false; redraw(); }
    }
  }
  login.onclick = () => session ? profile.toggle() : authenticate(true);
  logout.onclick = () => { profile.close(); void authenticate(); };
  profile.favorites.onclick = () => { profile.close(); showFavorites(); };
  merge.onclick = () => set("favorite", imports(), true);
  retry.onclick = () => client && totals ? refresh(session) : start();
  function restore() {
    if (!client || writing) return;
    void client.auth.getSession().then(({data}) => refresh(data.session));
  }
  window.addEventListener("storage", e => { if (e.key === changedKey) restore(); });
  window.addEventListener("pagehide", () => { profile.close(); analytics.hidden = manage.hidden = true; });
  window.addEventListener("pageshow", e => { if (e.persisted) restore(); });
  return {
    start,
    controls,
    has: (key: string) => session ? !!mine?.favorites.has(key) : local.has(key),
    cloud: () => !!session,
    busy: () => identifying || writing || (!!session && (loading || !mine)),
    favorite: (key: string) => set("favorite", [key], !mine?.favorites.has(key)),
    like: (key: string) => set("like", [key], !mine?.likes.has(key)),
    count: (key: string, sort: string) => totals?.get(key)?.[sort === "weekly" ? 0 : 1] ?? 0,
    ready: () => !!totals && !loading && retry.hidden,
    refresh: () => { if (client && !identifying && !loading && !writing) void refresh(session); },
    paint(button: HTMLButtonElement, key: string, sort: string, index: number) {
      const selected = !!mine?.likes.has(key);
      const label = !session ? t("Sign in with GitHub to like", "登录 GitHub 后点赞")
        : selected ? t("Unlike", "取消点赞") : t("Like", "点赞");
      const count = this.count(key, sort);
      button.disabled = this.busy() || loading || !client || !totals;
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
