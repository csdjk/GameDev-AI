import { translate, normalizeLocale, localLanguage } from "../language";
/** A plain image link stays usable before hydration and with modified clicks. */
document.addEventListener("click", event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const trigger = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a.gd-sponsor") : null;
  if (!trigger || typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) return;
  event.preventDefault();
  if (document.querySelector(".gd-sponsor-dialog[open]")) return;

  const locale = normalizeLocale(trigger.dataset.lang) ?? localLanguage();
  const t = (en: string, zh: string) => translate(en, zh, locale);
  const title = t("Support via WeChat Pay", "微信赞助");
  const close = t("Close", "关闭");
  const original = t("Open full-size payment QR code", "打开收款码原图");
  const dialog = document.createElement("dialog");
  dialog.className = "gd-sponsor-dialog";
  dialog.setAttribute("aria-labelledby", "gd-sponsor-title");
  dialog.innerHTML = `<div class="gd-sponsor-card">
    <div class="gd-sponsor-heading">
      <h2 id="gd-sponsor-title">${title}</h2>
      <form method="dialog"><button class="gd-sponsor-close" type="submit" aria-label="${close}" title="${close}" autofocus>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button></form>
    </div>
    <a class="gd-sponsor-code" target="_blank" rel="noopener" title="${original}" aria-label="${original}">
      <img width="1242" height="1692" alt="${t("WeChat Pay sponsorship QR code", "微信赞助收款码")}">
    </a>
  </div>`;
  const code = dialog.querySelector<HTMLAnchorElement>(".gd-sponsor-code")!;
  code.href = trigger.href;
  code.querySelector("img")!.src = trigger.href;

  let pressedBackdrop = false;
  dialog.addEventListener("pointerdown", e => { pressedBackdrop = e.target === dialog; });
  dialog.addEventListener("click", e => {
    if (pressedBackdrop && e.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    const opener = trigger.isConnected ? trigger : document.querySelector<HTMLAnchorElement>(".gd-header .gd-sponsor");
    opener?.focus({ preventScroll: true });
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
});
