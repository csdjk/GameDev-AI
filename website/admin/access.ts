import { localLanguage } from "../language";
import { siteHeader } from "../ui/navigation";
import type { Snapshot } from "./main";
import "./curation.css";

const base = import.meta.env.BASE_URL;
const lang = localLanguage();
const zh = lang === "zh";
const local = import.meta.env.DEV && ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
const root = document.getElementById("admin-root")!;
document.documentElement.lang = zh ? "zh-CN" : "en";
document.title = (zh ? "效果馆管理" : "Manage effects") + " · GameDev-AI";

function status(message: string, retry = false) {
  root.innerHTML = siteHeader("admin", lang) +
    `<main class="admin" id="main-content"><header class="admin-head"><h1>${zh ? "效果馆管理" : "Manage effects"}</h1>
    <p role="status">${message}</p></header><a class="release-link" href="${base}?lang=${lang}#catalog">${zh ? "返回效果馆" : "Back to effects"}</a>
    ${retry ? `<button type="button" id="retry-access">${zh ? "重试" : "Try again"}</button>` : ""}</main>`;
  document.getElementById("retry-access")?.addEventListener("click", () => void open());
  document.getElementById("language")?.addEventListener("click", () => {
    const url = new URL(location.href);
    url.searchParams.set("lang", zh ? "en" : "zh");
    location.href = url.href;
  });
}

async function open() {
  const unavailable = zh ? "管理功能仅在维护者电脑的本地开发服务中开放。" : "Management is available on the maintainer’s local development server.";
  if (!local) { status(unavailable); return; }
  status(zh ? "正在连接本机管理服务…" : "Connecting to the local editor…");
  try {
    const response = await fetch(base + "__admin/curation", { cache: "no-store" });
    if (response.status === 403 || response.status === 401) { status(unavailable); return; }
    if (!response.ok) throw Error();
    const snapshot: Snapshot = await response.json();
    if (typeof snapshot.revision !== "string" || !snapshot.revision || !Array.isArray(snapshot.hidden)) throw Error();
    const { loadAdmin } = await import("./main");
    await loadAdmin(snapshot);
  } catch {
    status(zh ? "无法连接本机管理服务。" : "Could not connect to the local editor.", true);
  }
}
void open();
