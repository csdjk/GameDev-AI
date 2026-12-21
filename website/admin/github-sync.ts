import type { SupabaseClient } from "@supabase/supabase-js";
import { lang, t } from "../catalog/data";

const workflow = "https://github.com/csdjk/GameDev-AI/actions/workflows/sync-gallery.yml";

export function mountGitHubSync(panel: HTMLElement, client: SupabaseClient, leave: () => void) {
  panel.innerHTML = `<div class="sync-info">
    <h2>${t("GitHub sync", "GitHub 同步")}</h2>
    <span role="status">${t("Checking…", "正在检查…")}</span>
    <small></small>
  </div>
  <a href="${workflow}" target="_blank" rel="noopener">${t("Run history ↗", "同步记录 ↗")}</a>
  <button type="button" id="sync-now" disabled>${t("Sync now", "立即同步")}</button>`;
  const action = panel.querySelector("button")!;
  const status = panel.querySelector("span")!;
  const last = panel.querySelector("small")!;
  const time = new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en", {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  let timer: number | undefined;
  let busy = false, again = false, retry = false;

  async function update(dispatch = false) {
    if (!panel.isConnected) return;
    if (busy) { again = true; return; }
    busy = true;
    action.disabled = true;
    window.clearTimeout(timer);
    if (dispatch) {
      action.textContent = t("Starting…", "正在提交…");
    }
    let delay = 60000;
    try {
      const { data, error } = await client.rpc(dispatch ? "gallery_sync_now" : "gallery_sync_status")
        .abortSignal(AbortSignal.timeout(15000));
      if (error?.code === "42501") { leave(); return; }
      if (error) throw error;
      const { syncedAt, pending, state } = data;
      if (!["idle", "running", "failed", "unknown"].includes(state) ||
          (pending !== null && (!Number.isSafeInteger(pending) || pending < 0)) ||
          (syncedAt !== null && !Number.isFinite(Date.parse(syncedAt)))) throw Error("Invalid sync status");
      retry = false;
      const running = state === "running";
      const summary = pending === null ? t("Awaiting first check", "等待首次核对")
        : pending === 0 ? t("Up to date", "已同步")
        : t(`${pending} ${pending === 1 ? "entry" : "entries"} pending`, `${pending} 项待同步`);
      const issue = state === "failed" ? t("Last run failed", "上次同步失败")
        : state === "unknown" ? t("Run unconfirmed", "尚未确认同步结果") : "";
      status.textContent = issue ? (pending ? issue + " · " + summary : issue) : summary;
      panel.dataset.state = issue ? "error" : pending === 0 ? "ok" : "pending";
      last.textContent = syncedAt ? t("Last synced ", "上次同步 ") + time.format(new Date(syncedAt))
        : t("No successful sync yet", "暂无成功同步记录");
      action.disabled = running;
      action.classList.toggle("primary", !!pending && !running);
      action.textContent = running ? t("Syncing…", "同步中…") : t("Sync now", "立即同步");
      if (running) delay = 4000;
    } catch (error) {
      console.warn("GitHub sync unavailable", error);
      retry = true;
      panel.dataset.state = "error";
      status.textContent = dispatch ? t("Request unconfirmed. Check run history.", "未确认是否启动，请查看同步记录。")
        : t("Could not check status", "暂时无法读取同步状态");
      action.disabled = false;
      action.textContent = t("Check status", "重新检查");
    } finally {
      busy = false;
      if (panel.isConnected && !document.hidden) {
        timer = window.setTimeout(refresh, again ? 0 : delay);
      }
      again = false;
    }
  }
  function refresh() { void update(); }
  action.onclick = () => void update(!retry);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) window.clearTimeout(timer);
    else refresh();
  });
  refresh();
  return refresh;
}
