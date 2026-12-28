import { animateArrival } from "./motion.ts";

export function showInspectorTab(tabs: readonly HTMLButtonElement[], active: HTMLButtonElement | undefined, focus = false) {
  const previous = tabs.find(tab => tab.getAttribute("aria-selected") === "true");
  for (const tab of tabs) {
    const selected = tab === active;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")!)!.hidden = !selected;
  }
  if (focus) active?.focus();
  if (active && previous && previous !== active) animateArrival(document.getElementById(active.getAttribute("aria-controls")!));
}

export function bindInspectorTabs(tabs: readonly HTMLButtonElement[], select: (tab: HTMLButtonElement, focus: boolean) => void) {
  for (const tab of tabs) {
    tab.onclick = () => select(tab, false);
    tab.onkeydown = event => {
      const visible = tabs.filter(button => !button.hidden);
      const index = visible.indexOf(tab);
      let target: HTMLButtonElement;
      switch (event.key) {
        case "ArrowLeft": target = visible[(index - 1 + visible.length) % visible.length]; break;
        case "ArrowRight": target = visible[(index + 1) % visible.length]; break;
        case "Home": target = visible[0]; break;
        case "End": target = visible[visible.length - 1]; break;
        default: return;
      }
      if (!target || target.disabled) return;
      event.preventDefault();
      select(target, true);
    };
  }
}

/** Move the actions in reading order and retain focus when the inspector stacks. */
export function placeInspectorActions(actions: HTMLElement, firstPanel: HTMLElement, lastPanel: HTMLElement, maxWidth: number) {
  const compact = matchMedia(`(max-width: ${maxWidth}px)`);
  function position() {
    const focus = document.activeElement;
    if (compact.matches) firstPanel.before(actions);
    else lastPanel.after(actions);
    if (focus instanceof HTMLElement && actions.contains(focus)) focus.focus({ preventScroll: true });
  }
  position();
  compact.addEventListener("change", position);
}
