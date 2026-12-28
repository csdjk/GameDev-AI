import { motionEnabled, motionTiming } from "../ui/motion";
import { translate, localLanguage } from "../language";
import "./preview-dialogs.css";
import type { PreviewAdapter } from "../ui/preview-adapter";

const base = import.meta.env.BASE_URL;
const frameName = "gamedev-detail-preview";
const embedded = window.parent !== window && window.name === frameName;
const skillRoutes = new Set(Object.keys(import.meta.glob("../../skills/*/entry.json"))
  .map(path => path.split("/").at(-2)!));
skillRoutes.add("ink-slash");
type PreviewKind = "effect" | "term";
function previewKind(url: URL): PreviewKind | undefined {
  if (url.origin !== location.origin || !url.pathname.startsWith(base)) return;
  const route = url.pathname.slice(base.length).replace(/(?:^|\/)index\.html$/, "").replace(/\/+$/, "");
  if (route === "effects" || route === "unity") return url.searchParams.has("case") ? "effect" : undefined;
  if (/^terms\/[a-z0-9-]+$/.test(route)) return "term";
  if (skillRoutes.has(route)) return "effect";
}

if (embedded) {
  document.documentElement.dataset.previewEmbedded = previewKind(new URL(location.href)) ?? "term";
} else {
  type Visual = { title: string; image?: string };
  type Entry = { visual: Visual; url: string; frame: HTMLIFrameElement; opener?: HTMLElement; ready: boolean; bound?: Document; loadTimer?: number; slow?: boolean };
  let entries: Entry[] = [], dialog: HTMLDialogElement | undefined, stack: HTMLElement | undefined;
  let loading: HTMLElement | undefined, loadingText: Text | undefined, retry: HTMLButtonElement | undefined;
  let loadingCover: HTMLImageElement | undefined, loadingTitle: HTMLElement | undefined;
  let shownEntry: Entry | undefined, pendingVisual: { url: string; visual: Visual } | undefined;
  let fadeTimer: number | undefined;
  let resident: { entry: Entry; timer: number } | undefined;
  function adapterFor(entry: Entry) {
    try {
      return entry.frame.contentWindow?.__gamedevPreviewAdapter;
    } catch { return undefined; }
  }
  function releaseResident() {
    if (!resident) return;
    const old = resident;
    resident = undefined;
    clearTimeout(old.timer);
    try { adapterFor(old.entry)?.release(); } catch (error) { console.error(error); } finally { old.entry.frame.remove(); }
  }
  function park(entry: Entry) {
    if (!entry.ready) return false;
    try { if (!adapterFor(entry)?.park()) return false; } catch (error) { console.error(error); return false; }
    releaseResident();
    entry.ready = false;
    entry.frame.hidden = true;
    entry.frame.inert = true;
    entry.frame.className = "gallery-preview-resident";
    entry.frame.dataset.previewReady = "false";
    const slot = { entry, timer: 0 };
    slot.timer = window.setTimeout(() => { if (resident === slot) releaseResident(); }, 12000);
    resident = slot;
    return true;
  }
  window.addEventListener("pagehide", event => { if (!event.persisted) releaseResident(); });
  function visualFor(url: string, opener?: HTMLElement): Visual {
    const link = opener ?? [...document.querySelectorAll<HTMLAnchorElement>("a.effect-open, a.term-card")].find(a => a.href === url);
    const image = link?.querySelector<HTMLImageElement>(".thumb img, .term-sample, img");
    const title = link?.closest("[data-preview-methods]")
      ? link.textContent?.trim()
      : link?.querySelector("h3, h2, .card-copy, .feature-label")?.textContent?.trim();
    return { title: title || translate("Interactive preview", "交互预览", localLanguage()),
      image: image?.complete && image.naturalWidth ? image.currentSrc || image.src : undefined };
  }
  let closingTimer: number | undefined, closeRequested = false;
  const motion = motionEnabled;
  let initialFocus: HTMLElement | undefined, listY = 0, originHref = "";
  const read = (): string[] => Array.isArray(history.state?.galleryPreviewStack)
    ? history.state.galleryPreviewStack.filter((href: unknown): href is string => {
      if (typeof href !== "string") return false;
      try { return !!previewKind(new URL(href, location.href)); } catch { return false; }
    }).slice(0, 8) : [];
  function ensureDialog() {
    if (dialog) return;
    dialog = document.createElement("dialog");
    dialog.className = "gallery-preview-dialog";
    dialog.setAttribute("aria-label", translate("Preview details", "详情预览", localLanguage()));
    const close = document.createElement("button");
    close.type = "button";
    close.className = "gallery-preview-close";
    close.title = translate("Close preview", "关闭预览", localLanguage());
    close.setAttribute("aria-label", close.title);
    close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    close.onclick = () => requestClose();
    stack = document.createElement("div");
    stack.className = "gallery-preview-stack";
    loading = document.createElement("div");
    loading.className = "gallery-preview-loading";
    loading.setAttribute("role", "status");
    loading.innerHTML = `<div class="preview-load-cover" aria-hidden="true"><img alt="" decoding="async"></div>
      <div class="preview-load-grid" aria-hidden="true"></div>
      <div class="preview-load-scan" aria-hidden="true"></div>
      <div class="preview-load-reticle" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div class="preview-load-brand" aria-hidden="true">GAMEDEV<span>–</span>AI <small> / REALTIME LAB</small></div>
      <div class="preview-load-center">
        <div class="preview-load-symbol" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none"><g class="preview-load-orbits" stroke="#8edced" stroke-width="1"><circle cx="70" cy="70" r="61" stroke-dasharray="48 9 3 8 14 12"/><circle cx="70" cy="70" r="53" stroke-dasharray="2 7" opacity=".45"/></g>
          <g class="preview-load-cube" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M70 15 116 42 116 97 70 124 24 97 24 42ZM24 42 70 69 116 42M70 69V124M70 15V69M24 97 70 69 116 97" opacity=".7"/><path d="m70 42 25 14v28L70 98 45 84V56Zm-25 14 25 14 25-14M70 70v28M24 42l21 14M116 42 95 56M24 97l21-13M116 97 95 84M70 15v27M70 98v26" stroke="#bbf1ff"/><circle cx="70" cy="15" r="2.5" fill="#bbf1ff"/><circle cx="116" cy="97" r="2" fill="#bbf1ff"/><circle cx="24" cy="97" r="2" fill="#bbf1ff"/></g></svg>
        </div>
        <strong class="preview-load-title"></strong>
        <div class="preview-load-message"><span class="gallery-preview-spinner" aria-hidden="true"></span><span class="preview-load-text"></span></div>
        <div class="preview-load-track" aria-hidden="true"><i></i></div>
      </div>
      <div class="preview-load-footer" aria-hidden="true"><span>01 / SCENE</span><span>02 / SHADER</span><span>03 / FRAME</span></div>`;
    loadingCover = loading.querySelector<HTMLImageElement>(".preview-load-cover img")!;
    loadingTitle = loading.querySelector<HTMLElement>(".preview-load-title")!;
    loadingText = document.createTextNode("");
    retry = document.createElement("button");
    retry.type = "button";
    retry.className = "gallery-preview-retry";
    retry.textContent = translate("Retry", "重试", localLanguage());
    retry.hidden = true;
    retry.onclick = () => {
      const entry = entries.at(-1);
      if (!entry || entry.ready) return;
      startLoading(entry);
      entry.frame.src = entry.url;
    };
    loading.querySelector(".preview-load-text")!.append(loadingText);
    loading.querySelector(".preview-load-center")!.append(retry);
    loading.hidden = true;
    dialog.append(stack, loading, close);
    dialog.addEventListener("cancel", event => { event.preventDefault(); requestClose(); });
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const rect = dialog!.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
        requestClose();
    });
    document.body.append(dialog);
  }
  function persistStack(){
    if(!entries.length)return;
    for(const entry of entries){
      try{const url=new URL(entry.frame.contentWindow!.location.href);if(previewKind(url))entry.url=url.href;}catch{}
    }
    history.replaceState({...history.state,galleryPreviewStack:entries.map(e=>e.url)},"");
  }
  function visibility(entry:Entry,visible:boolean){
    try{const child=entry.frame.contentDocument;if(!child)return;
      child.documentElement.dataset.previewSuspended=String(!visible);
      child.dispatchEvent(new Event("gallerypreviewvisibility"));
    }catch{}
  }
  function requestClose() {
    if (!entries.length || closeRequested || closingTimer !== undefined) return;
    if (read().length) { closeRequested = true; persistStack();history.back(); }
    else reconcile([]);
  }
  function open(url: URL, opener?: HTMLElement) {
    persistStack();
    const urls = entries.map(e=>e.url);
    if (urls.at(-1) === url.href || urls.length >= 8) return;
    if (opener && entries.length) entries[entries.length-1].opener = opener;
    if (!entries.length) {
      initialFocus = opener;
      originHref = opener instanceof HTMLAnchorElement ? opener.href : "";
      listY = window.scrollY;
      history.replaceState({...history.state, galleryPreviewOrigin:{href:originHref,y:listY}},"");
    }
    pendingVisual = { url: url.href, visual: visualFor(url.href, opener) };
    const next = [...urls, url.href];
    history.pushState({...history.state, galleryPreviewStack:next}, "");
    reconcile(next);
  }
  function navigate(event: MouseEvent, source: Document) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
    if (!link || link.hasAttribute("download") || link.closest("[data-preview-presets]") || link.target && link.target !== "_self") return;
    if (source !== document && link.matches(".back,.effect-back,#back,#ink-back")) {
      event.preventDefault();event.stopImmediatePropagation();requestClose();return;
    }
    const url = new URL(link.href);
    if (!previewKind(url)) return;
    if (url.pathname === source.location?.pathname && url.search === source.location?.search) return;
    // Sibling implementations occupy the same viewer. Standalone pages use
    // their own router. In a gallery dialog, replace just the visible frame.
    const switchMethod = link.closest("[data-preview-methods]");
    if (switchMethod && source === document) return;
    event.preventDefault();event.stopImmediatePropagation();
    if (switchMethod) {
      if (source !== entries.at(-1)?.frame.contentDocument) return;
      const urls = entries.map(entry => entry.url);
      urls[urls.length - 1] = url.href;
      pendingVisual = { url: url.href, visual: visualFor(url.href, link) };
      history.replaceState({ ...history.state, galleryPreviewStack: urls }, "");
      reconcile(urls);
      return;
    }
    open(url, link);
  }
  function refreshLoading() {
    const current = entries.at(-1);
    const pending = !!current && !current.ready;
    if (loading) {
      if (pending) {
        clearTimeout(fadeTimer);
        if (shownEntry !== current) {
          shownEntry = current;
          if (loadingTitle) loadingTitle.textContent = current!.visual.title;
          if (loadingCover) {
            if (current!.visual.image) loadingCover.src = current!.visual.image;
            else loadingCover.removeAttribute("src");
          }
          loading.dataset.cover = String(!!current!.visual.image);
        }
        loading.hidden = false;
      } else if (!current || !motion()) {
        clearTimeout(fadeTimer);
        loading.hidden = true;
      } else if (!loading.hidden) {
        // Frame fades in over the cached cover. The cover never blocks interaction.
        clearTimeout(fadeTimer);
        fadeTimer = window.setTimeout(() => { if (loading && entries.at(-1)?.ready) loading.hidden = true; }, 170);
      }
    }
    if (loadingText) loadingText.data = current?.slow
      ? translate("Preview is taking longer to load", "预览加载较慢", localLanguage())
      : translate("Loading preview…", "正在加载预览…", localLanguage());
    if (retry) retry.hidden = !pending || !current?.slow;
    stack?.setAttribute("aria-busy", String(pending));
  }
  function startLoading(entry: Entry) {
    clearTimeout(entry.loadTimer);
    entry.ready = false;
    entry.slow = false;
    entry.frame.dataset.previewReady = "false";
    entry.frame.inert = true;
    // A failed resource or script must not strand the user behind a spinner.
    // Slow loads may still complete normally; this only offers a retry.
    entry.loadTimer = window.setTimeout(() => {
      entry.slow = true;
      refreshLoading();
    }, 30000);
    refreshLoading();
  }
  function reveal(entry: Entry) {
    if (!entries.includes(entry) || entry.ready) return;
    clearTimeout(entry.loadTimer);
    entry.ready = true;
    entry.slow = false;
    entry.frame.dataset.previewReady = "true";
    const title = entry.frame.contentDocument?.title;
    if (title) entry.frame.title = title;
    entry.frame.inert = entry !== entries.at(-1);
    refreshLoading();
  }
  function bindChild(entry: Entry) {
      const child = entry.frame.contentDocument;
      if (!child || child.location?.href === "about:blank" || entry.bound === child) return;
      entry.bound = child;
      child.defaultView?.addEventListener("pagehide", () => {
        if (entries.includes(entry) && entry.ready && closingTimer === undefined) startLoading(entry);
      }, { once: true });
      child.addEventListener("click", event => navigate(event,child), true);
      // Listen after the page's own inspector and guide handlers. Escape closes
      // the innermost tool first and the outer modal only when nothing owns it.
      child.defaultView?.addEventListener("keydown", event => {
        if (event.key !== "Escape" || event.defaultPrevented || child.fullscreenElement ||
            child.querySelector(".learning-reader[open],#expanded-preview[open]")) return;
        event.preventDefault();requestClose();
      });
      visibility(entry,entries.at(-1)===entry);
      entry.frame.title = child.title || translate("Interactive preview","交互预览",localLanguage());
      const redirect = child.location && new URL(child.location.href);
      if (redirect && !previewKind(redirect)) {
        // An archived/removed link may redirect to the gallery; do not nest a list.
        if (redirect.origin === location.origin && redirect.pathname.startsWith(base)) requestClose();
      }
  }
  function bindFrame(entry: Entry) {
    entry.frame.addEventListener("load", () => {
      bindChild(entry);
      const child = entry.frame.contentDocument;
      if (!child || !child.location || !previewKind(new URL(child.location.href))) return;
      if (previewKind(new URL(child.location.href)) === "term" ||
          child.documentElement.dataset.previewReady === "true") reveal(entry);
    });
  }
  window.addEventListener("message", event => {
    if (event.origin !== location.origin || event.data?.type !== "gamedev-preview-ready") return;
    const entry = entries.find(e => e.frame.contentWindow === event.source);
    if (!entry || entry.frame.contentDocument?.documentElement.dataset.previewReady !== "true") return;
    bindChild(entry);
    reveal(entry);
  });
  // Derive a uniform scale and crop from the actual source. The iframe keeps
  // its final size throughout the journey, so the renderer never resizes.
  function mapOrigin(target: HTMLDialogElement) {
    const card = initialFocus?.closest(".effect-card,.term-card,.feature");
    // On history restoration the focused element can be the entire page.
    const source = card?.querySelector(".thumb") ?? card ?? (initialFocus === document.body ? undefined : initialFocus);
    const rect = source?.getBoundingClientRect();
    const style = target.style;
    const width = target.offsetWidth, height = target.offsetHeight;
    if (!rect || !width || !height || rect.bottom <= 0 || rect.top >= innerHeight ||
      rect.right <= 0 || rect.left >= innerWidth || rect.width < 90 || rect.height < 55) {
      style.setProperty("--origin-transform", "scale(.94)");
      style.setProperty("--origin-clip", "inset(0px round 18px)");
      delete target.dataset.fromCard;
      return;
    }
    target.dataset.fromCard = "";
    const scale = Math.min(1, Math.max(rect.width / width, rect.height / height));
    const dx = rect.left + rect.width / 2 - innerWidth / 2;
    const dy = rect.top + rect.height / 2 - innerHeight / 2;
    const cropX = Math.max(0,(width - rect.width / scale) / 2);
    const cropY = Math.max(0,(height - rect.height / scale) / 2);
    style.setProperty("--origin-transform", `translate3d(${dx}px,${dy}px,0) scale(${scale})`);
    style.setProperty("--origin-clip", `inset(${cropY}px ${cropX}px round ${16 / scale}px)`);
  }
  function sampleTransition(target: HTMLDialogElement, phase: "enter" | "exit") {
    const computed = getComputedStyle(target);
    // Retarget a close during entrance (or a history reversal) without a jump.
    const snapshot = [computed.transform, computed.clipPath, computed.opacity];
    for (const [index, prop] of ["transform", "clip", "opacity"].entries()) {
      target.style.setProperty("--" + phase + "-" + prop, snapshot[index]);
    }
  }
  function reconcile(urls:string[], finishClose = false) {
    closeRequested = false;
    if (closingTimer !== undefined) {
      if (!urls.length && !finishClose) return;
      clearTimeout(closingTimer);
      closingTimer = undefined;
      if (urls.length && motion()) sampleTransition(dialog!, "enter");
      delete dialog!.dataset.closing;
    }
    if (!urls.length && !entries.length) return;
    if (!urls.length && !finishClose && motion()) {
      sampleTransition(dialog!, "exit");
      mapOrigin(dialog!);
      const duration = dialog!.hasAttribute("data-from-card") ? 280 : motionTiming.exit;
      dialog!.style.setProperty("--return-time", duration + "ms");
      dialog!.dataset.closing = "true";
      // Keep the last complete frame mounted throughout the exit.
      closingTimer = window.setTimeout(() => reconcile([], true), duration + 16);
      return;
    }
    ensureDialog();
    if (!entries.length && urls.length) {
      initialFocus ??= document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      const origin = history.state?.galleryPreviewOrigin;
      listY = Number.isFinite(origin?.y) ? origin.y : window.scrollY;
      originHref = typeof origin?.href === "string" ? origin.href : originHref;
      for (const prop of ["transform","clip","opacity"]) dialog!.style.removeProperty("--enter-" + prop);
      document.documentElement.classList.add("gallery-preview-open");
      document.dispatchEvent(new Event("gallerypreviewvisibility"));
      dialog!.showModal();
      if (motion()) mapOrigin(dialog!);
    }
    let same = 0;
    while (same < entries.length && same < urls.length && entries[same].url === urls[same]) same++;
    const removed = entries.splice(same);
    for (const [index, entry] of removed.entries()) {
      clearTimeout(entry.loadTimer);
      visibility(entry, false);
      // Only the root viewer is eligible; nested glossary/preview navigation
      // keeps its existing history semantics and releases popped entries.
      if (!(same === 0 && index === 0 && park(entry))) entry.frame.remove();
    }
    for (const url of urls.slice(same)) {
      if (resident && entries.length === 0) {
        const old = resident;
        const entry = old.entry;
        const adapter = adapterFor(entry);
        const visual = pendingVisual?.url === url ? pendingVisual.visual : visualFor(url);
        if (adapter?.canOpen(url)) {
          resident = undefined;
          clearTimeout(old.timer);
          entry.url = url;
          entry.visual = visual;
          entry.opener = undefined;
          entry.frame.className = "gallery-preview-frame";
          entry.frame.hidden = false;
          entries.push(entry);
          pendingVisual = undefined;
          startLoading(entry);
          visibility(entry, true);
          try { if (adapter.open(url)) continue; } catch (error) { console.error(error); }
          clearTimeout(entry.loadTimer);
          entries.pop();
          entry.frame.remove();
        } else releaseResident();
      }
      const frame = document.createElement("iframe");
      frame.className = "gallery-preview-frame";
      frame.name = frameName;
      frame.dataset.previewReady = "false";
      frame.inert = true;
      frame.title = translate("Interactive preview","交互预览",localLanguage());
      frame.allow = "fullscreen; clipboard-write";
      frame.allowFullscreen = true;
      const visual = pendingVisual?.url === url ? pendingVisual.visual : visualFor(url);
      pendingVisual = undefined;
      const entry: Entry = { visual, url, frame, ready: false };
      bindFrame(entry);
      frame.src = url;
      entries.push(entry);startLoading(entry);stack!.append(frame);
    }
    if (entries.length) {
      const current = entries.at(-1)!;
      dialog!.dataset.previewKind = previewKind(new URL(current.url));
      for (const entry of entries) {
        entry.frame.hidden = entry !== current;
        entry.frame.inert = entry !== current || !entry.ready;
        visibility(entry,entry===current);
      }
      refreshLoading();
      current.opener?.focus({preventScroll:true});
    } else {
      refreshLoading();
      shownEntry = undefined;
      loadingCover?.removeAttribute("src");
      dialog!.close();
      document.documentElement.classList.remove("gallery-preview-open");
      document.dispatchEvent(new Event("gallerypreviewvisibility"));
      const y = listY, href = originHref, initial = initialFocus;
      // History traversal and list hydration can restore focus after popstate.
      // Restore the originating card after the dialog's own focus handling.
      const restoreFocus = () => {
        if (entries.length) return;
        const focus = initial?.isConnected && initial !== document.body ? initial :
          [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].find(link => link.href === href);
        window.scrollTo(0,y);
        focus?.focus({preventScroll:true});
      };
      restoreFocus();
      requestAnimationFrame(() => restoreFocus());
      initialFocus = undefined;
      originHref = "";
      history.replaceState({...history.state,galleryPreviewOrigin:undefined},"");
    }
  }
  document.addEventListener("click", event => navigate(event, document), true);
  window.addEventListener("popstate", () => reconcile(read()));
  document.addEventListener("ui-motion-change", () => { if (!motion() && closingTimer !== undefined) reconcile(read(), true); });
  // A reload of a list that had a modal open can restore the stack.
  if (read().length) {
    const restore = () => reconcile(read());
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",restore,{once:true});
    else restore();
  }
}
