import { localLanguage, translate, htmlLanguage } from "../language";
import { siteHeader } from "../ui/navigation";
import type { Snapshot } from "./main";
import "./curation.css";
import "./stats.css";

const base = import.meta.env.BASE_URL;
const lang = localLanguage();
const t = (en: string, zh: string) => translate(en, zh, lang);
const local = import.meta.env.DEV && ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
const root = document.getElementById("admin-root")!;
document.documentElement.lang = htmlLanguage(lang);
document.title = (t("Manage effects", "效果馆管理")) + " · GameDev-AI";

function status(message: string, retry = false) {
  root.innerHTML = siteHeader("admin", lang) +
    `<main class="admin" id="main-content"><header class="admin-head"><h1>${t("Manage effects", "效果馆管理")}</h1>
    <p role="status">${message}</p></header><a class="release-link" href="${base}?lang=${lang}#catalog">${t("Back to effects", "返回效果馆")}</a>
    ${retry ? `<button type="button" id="retry-access">${t("Try again", "重试")}</button>` : ""}</main>`;
  document.getElementById("retry-access")?.addEventListener("click", () => void open());

}

async function open() {
  const unavailable = t("Management is available on the maintainer’s local development server.", "管理功能仅在维护者电脑的本地开发服务中开放。");
  const panel = new URL(location.href).searchParams.get("panel");
  if (!local && import.meta.env.VITE_SUPABASE_URL && panel === "manage") {
    status(t("Checking access…", "正在验证账号…"));
    try {
      const { openEditor } = await import("./online");
      await openEditor();
    } catch (error) {
      console.warn("Gallery editor unavailable", error);
      status(t("Could not load entries.", "无法加载条目。"), true);
    }
    return;
  }
  if (!local && import.meta.env.VITE_SUPABASE_URL && panel === "stats") {
    status(t("Checking access…", "正在验证账号…"));
    try {
      const { mountStats } = await import("./stats");
      root.innerHTML = siteHeader("admin", lang) +
        `<main class="admin online-stats" id="main-content" tabindex="-1">
          <header class="admin-head"><h1>${t("Analytics", "数据统计")}</h1>
            <nav class="admin-sections" id="stats-nav" hidden>
              <button type="button" id="stats-manage" hidden>${t("Manage entries", "条目管理")}</button>
              <button type="button" aria-pressed="true">${t("Analytics", "数据统计")}</button>
              <button type="button" id="stats-logout" hidden>${t("Sign out", "退出登录")}</button>
            </nav></header>
          <section id="stats"></section></main>`;
      document.title = t("Analytics", "数据统计") + " · GameDev-AI";
      mountStats();
    } catch (error) {
      console.warn("Analytics unavailable", error);
      status(t("Could not load analytics.", "读取统计失败。"), true);
    }
    return;
  }
  if (!local) { status(unavailable); return; }
  status(t("Connecting to the local editor…", "正在连接本机管理服务…"));
  try {
    const response = await fetch(base + "__admin/curation", { cache: "no-store" });
    if (response.status === 403 || response.status === 401) { status(unavailable); return; }
    if (!response.ok) throw Error();
    const snapshot: Snapshot = await response.json();
    if (typeof snapshot.revision !== "string" || !snapshot.revision || !Array.isArray(snapshot.hidden)) throw Error();
    const { loadAdmin } = await import("./main");
    await loadAdmin(snapshot);
  } catch {
    status(t("Could not connect to the local editor.", "无法连接本机管理服务。"), true);
  }
}
void open();
