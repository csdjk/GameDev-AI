import { localLanguage, translate, htmlLanguage } from "../language";
import { siteHeader } from "../ui/navigation";
import type { Snapshot } from "./main";
import "./curation.css";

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
