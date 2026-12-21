import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { translate, type Locale } from "../language";
import { galleryCallback, returnKey } from "../catalog/oauth-return";
import { galleryReturnURL } from "../catalog/study-route";
import "./account.css";

const base = import.meta.env.BASE_URL;
const url = import.meta.env.VITE_SUPABASE_URL;
type Permissions = { stats: boolean; manage: boolean };
type Personal = Permissions & { favorites: unknown; likes: unknown };
type Gallery = {
  refresh(session: Session | null, personal: Promise<Personal> | undefined, initial: boolean): Promise<void>;
  redraw(): void;
  showFavorites(): void;
  failure(message: string, error: unknown): void;
};

function createProfile(lang: Locale) {
  const t = (en: string, zh: string) => translate(en, zh, lang);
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
    <a id="gallery-favorites" href="${base}?lang=${lang}&favorites=1#catalog">${t("My favorites", "我的收藏")}</a>
    <a id="gallery-manage" href="${base}admin/?panel=manage&lang=${lang}" hidden>${t("Manage entries", "条目管理")}</a>
    <a id="gallery-stats" href="${base}admin/?panel=stats&lang=${lang}" hidden>${t("Analytics", "数据统计")}</a>
    <button type="button" id="gallery-logout">${t("Sign out", "退出登录")}</button>
  </div>
  <div class="profile-error" hidden>
    <span role="status"></span>
    <button type="button">${t("Retry", "重试")}</button>
    <button type="button">${t("Close", "关闭")}</button>
  </div>`;
  const errorBox = account.querySelector<HTMLElement>(".profile-error")!;
  const [retry, dismissError] = errorBox.querySelectorAll("button");
  dismissError.onclick = () => { errorBox.hidden = true; };
  const login = account.querySelector<HTMLButtonElement>("#gallery-login")!;
  const avatar = account.querySelector("img")!;
  const initial = login.querySelector("span")!;
  const menu = account.querySelector<HTMLElement>("#gallery-profile-menu")!;
  const name = menu.querySelector("strong")!;
  const logout = menu.querySelector<HTMLButtonElement>("#gallery-logout")!;
  const favorites = menu.querySelector<HTMLAnchorElement>("#gallery-favorites")!;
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
  const stats = menu.querySelector<HTMLElement>("#gallery-stats")!;
  const manage = menu.querySelector<HTMLElement>("#gallery-manage")!;
  return { element: account, login, logout, favorites, identify, close, retry,
    report(message: string) {
      errorBox.querySelector("span")!.textContent = message;
      errorBox.hidden = !message;
    },
    permissions(data?: Permissions) {
      stats.hidden = data?.stats !== true;
      manage.hidden = data?.manage !== true;
    },
    toggle() {
      menu.hidden = !menu.hidden;
      login.setAttribute("aria-expanded", String(!menu.hidden));
    },
  };
}

function createAccount(lang: Locale) {
  const t = (en: string, zh: string) => translate(en, zh, lang);
  const profile = createProfile(lang);
  const { login, logout } = profile;
  let callback = galleryCallback;
  let gallery: Gallery | undefined;
  let client: SupabaseClient;
  let session: Session | null = null;
  let identifying = true, writing = false, listening = false, generation = 0;

  function controls() {
    login.disabled = logout.disabled = identifying || writing || !client;
    gallery?.redraw();
  }
  function failure(message: string, error: unknown) {
    if (gallery) return gallery.failure(message, error);
    console.warn("Site account", message, error instanceof Error ? error.name : "request failed");
    profile.report(message);
  }
  async function rpc(name: string, args = {}) {
    const { data, error } = await client.rpc(name, args).abortSignal(AbortSignal.timeout(12000));
    if (error) throw error;
    return data;
  }
  async function refresh(next: Session | null, initial = false) {
    const version = ++generation;
    profile.report("");
    profile.permissions();
    if (next?.user.id !== session?.user.id) profile.identify(next);
    session = next;
    identifying = writing = false;
    login.disabled = logout.disabled = false;
    // The gallery uses the same request for marks and menu permissions.
    const personal = next ? rpc("gallery_mine", { account: next.user.id }).then((data: Personal) => {
      if (version === generation) profile.permissions(data);
      return data;
    }) : undefined;
    if (gallery) return gallery.refresh(next, personal, initial);
    try { await personal; }
    catch (error) {
      if (version === generation) failure(t("Could not sync your account.", "账号同步失败。"), error);
    }
  }
  async function start(useCache = false) {
    identifying = true;
    profile.report("");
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
      if (pending?.page && data.session) {
        location.replace(pending.page);
        return;
      }
      await refresh(data.session, useCache);
      if (pending?.error) document.getElementById("gallery-notice")!.textContent = pending.error === "access_denied"
        ? t("GitHub sign-in cancelled.", "已取消 GitHub 登录。")
        : t("Sign-in failed. Sign in again.", "登录失败，请重新登录。");
    } catch (error) {
      identifying = false;
      failure(t("Sign-in unavailable. Try again.", "暂时无法登录，请重试。"), error);
      controls();
    }
    if (client && !listening) {
      listening = true;
      client.auth.onAuthStateChange((event, next) => {
        if (event === "SIGNED_OUT" || next?.user.id !== session?.user.id) {
          profile.permissions();
          setTimeout(() => void refresh(next), 0);
        }
      });
    }
  }
  async function authenticate(fromHeader = false) {
    if (identifying || writing || !client) return;
    identifying = true;
    controls();
    try {
      if (session) {
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error) throw error;
      } else {
        const back = new URL(gallery ? galleryReturnURL() : location.href);
        if (gallery && fromHeader) back.hash = "";
        back.searchParams.set("lang", lang);
        sessionStorage.setItem(returnKey, back.href);
        const { error } = await client.auth.signInWithOAuth({ provider: "github",
          options: { redirectTo: new URL(base, location.origin).href } });
        if (error) throw error;
      }
    } catch (error) {
      identifying = false;
      failure(t("Account action failed. Try again.", "账号操作失败，请重试。"), error);
      controls();
    }
  }
  profile.retry.onclick = () => start();
  login.onclick = () => {
    profile.report("");
    return session ? profile.toggle() : authenticate(true);
  };
  logout.onclick = () => { profile.close(); void authenticate(); };
  profile.favorites.onclick = event => {
    profile.close();
    if (!gallery || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    gallery.showFavorites();
  };
  window.addEventListener("pagehide", () => { profile.close(); profile.permissions(); });
  window.addEventListener("pageshow", e => { if (e.persisted) void start(); });
  return {
    element: profile.element,
    ready: Promise.resolve().then(() => start(true)),
    connect(handlers: Gallery) { gallery = handlers; },
    get identifying() { return identifying; },
    get available() { return !!client; },
    get writing() { return writing; },
    set writing(value: boolean) { writing = value; controls(); },
    authenticate, rpc, start,
    refresh: () => refresh(session),
  };
}

let account: ReturnType<typeof createAccount> | undefined;
export function siteAccount(lang: Locale) {
  return account ??= createAccount(lang);
}
