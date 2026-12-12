import { setIconAction } from "./action-icons";
import { parameterLanguage } from "./parameter-language";
import "./parameter-history.css";

import type { ParameterHistory } from "./parameter-history-core";
export { createParameterHistory, type ParameterHistory } from "./parameter-history-core";

export function mountParameterActions(anchor: HTMLElement, edits: ParameterHistory,
    options: { reset(): void; canReset(): boolean; showReset?(): boolean;
      scene?: { reset(): void; canReset(): boolean } }) {
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "parameter-reset";
  reset.dataset.historyAction = "reset";
  anchor.querySelector(".parameter-scope-tools")!.append(reset);

  let sceneReset: HTMLButtonElement | null = null;
  let sceneSelected = false;
  reset.onclick = () => {
    if (sceneReset) sceneReset.click();
    else if (sceneSelected && options.scene) edits.batch(options.scene.reset);
    else if (!sceneSelected) edits.batch(options.reset);
  };

  function update() {
    const scope = anchor.querySelector('[role=tab][aria-selected=true]')?.getAttribute("aria-controls") ?? "";
    const panel = document.getElementById(scope);
    sceneReset = panel?.querySelector<HTMLButtonElement>(".studio-reset") ?? null;
    sceneSelected = Boolean(sceneReset) || /scene|preview/i.test(scope);
    sceneReset?.classList.add("studio-reset-proxied");

    const zh = parameterLanguage() === "zh";
    const label = sceneSelected
      ? (zh ? "重置场景设置" : "Reset scene settings")
      : (zh ? "重置效果参数" : "Reset effect parameters");
    if (reset.title !== label) setIconAction(reset, "reset", label);
    reset.hidden = sceneSelected ? !sceneReset && !options.scene : options.showReset?.() === false;
    reset.disabled = sceneReset?.disabled ?? !(sceneSelected ? options.scene?.canReset() : options.canReset());
  }
  const scopeObserver = new MutationObserver(update);
  scopeObserver.observe(anchor, { subtree: true, attributes: true, attributeFilter: ["aria-selected", "data-current", "lang"] });
  const sceneObserver = new MutationObserver(records => {
    if (records.some(record => record.target instanceof Element && record.target.matches(".studio-reset")
      || [...record.addedNodes].some(node => node instanceof Element &&
        (node.matches(".studio-reset") || node.querySelector(".studio-reset"))))) update();
  });
  if (anchor.parentElement) sceneObserver.observe(anchor.parentElement, {
    childList: true, attributes: true, subtree: true, attributeFilter: ["disabled"],
  });
  const unsubscribe = edits.subscribe(update);
  update();
  return () => {
    scopeObserver.disconnect(); sceneObserver.disconnect(); unsubscribe(); reset.remove();
    anchor.parentElement?.querySelector(".studio-reset-proxied")?.classList.remove("studio-reset-proxied");
  };
}
