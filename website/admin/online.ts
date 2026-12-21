import { createClient } from "@supabase/supabase-js";
import { base, lang, t } from "../catalog/data";
import { returnKey } from "../catalog/oauth-return";
import { siteHeader } from "../ui/navigation";
import type { Change, Snapshot } from "./main";
import { mountGitHubSync } from "./github-sync";

const client = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { flowType: "pkce", detectSessionInUrl: false } });
const root = document.getElementById("admin-root")!;
let user: string | undefined;
let refreshSync: (() => void) | undefined;

function leaveEditor() {
  root.replaceChildren();
  location.replace(base + "admin/?panel=manage&lang=" + lang);
}

async function request(expected?: string, changes?: Change[]) {
  const result = await (changes
    ? client.rpc("gallery_publish", { expected, edits: changes })
    : client.rpc("gallery_editor")).abortSignal(AbortSignal.timeout(15000));
  if (result.error) {
    if (result.error.code === "42501" && user) leaveEditor();
    throw result.error;
  }
  const { revision, entries, conflict } = result.data;
  if (typeof revision !== "string" || !entries || typeof entries !== "object" || Array.isArray(entries))
    throw Error("Invalid gallery snapshot");
  const snapshot: Snapshot = { revision, hidden: [], cards: {}, keys: new Set(Object.keys(entries)) };
  for (const key of Object.keys(entries)) {
    const entry = entries[key];
    if (typeof entry.hidden !== "boolean") throw Error("Invalid entry");
    if (entry.hidden) snapshot.hidden.push(key);
    if (entry.card) snapshot.cards![key] = entry.card;
  }
  if (changes) refreshSync?.();
  return { snapshot, saved: !conflict };
}

async function signOut() {
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw error;
}

export async function openEditor() {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (data.session) {
    try {
      const { snapshot } = await request();
      user = data.session.user.id;
      client.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_OUT" || session?.user.id !== user) leaveEditor();
      });
      // Do not restore private rows or an open editing dialog from the back/forward cache.
      window.addEventListener("pagehide", () => root.replaceChildren());
      window.addEventListener("pageshow", e => { if (e.persisted) leaveEditor(); });
      const { loadAdmin } = await import("./main");
      await loadAdmin(snapshot, { request, signOut });
      refreshSync = mountGitHubSync(document.getElementById("github-sync")!, client, leaveEditor);
      return;
    } catch (cause) {
      if ((cause as {code?: string}).code !== "42501") throw cause;
    }
  }
  const denied = Boolean(data.session);
  root.innerHTML = siteHeader("admin", lang) +
    `<main class="admin online-stats" id="main-content">
      <header class="admin-head"><h1>${t("Manage entries", "条目管理")}</h1></header>
      <section class="stats-signin"><div class="stats-head">
        <p role="status">${denied ? t("This account cannot edit entries.", "当前账号没有编辑权限。")
          : t("Sign in as the gallery owner.", "请使用效果馆所有者账号登录。")}</p>
        <button class="primary" id="editor-login">${denied ? t("Sign out", "退出登录") : t("Sign in with GitHub", "GitHub 登录")}</button>
      </div></section></main>`;
  const login = document.getElementById("editor-login") as HTMLButtonElement;
  login.onclick = async () => {
    login.disabled = true;
    try {
      if (denied) {
        await signOut();
        leaveEditor();
        return;
      }
      sessionStorage.setItem(returnKey, location.href);
      const { error } = await client.auth.signInWithOAuth({ provider: "github",
        options: { redirectTo: new URL(base, location.origin).href } });
      if (error) throw error;
    } catch (cause) {
      console.warn("Gallery account action failed", cause);
      root.querySelector('[role="status"]')!.textContent = t("Please try again.", "操作失败，请重试。");
      login.disabled = false;
    }
  };
}
