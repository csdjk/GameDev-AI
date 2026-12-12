/** Look up the actual editor. Different materials can legitimately expose the same property name. */
export interface ReadingControl { key: string; label: string }
type Field = HTMLInputElement | HTMLSelectElement;
const primaryFields = 'input[type=range],input[type=color],input[type=checkbox],input.number-entry[data-parameter],select';

function canReveal(field: Field, inspector: HTMLElement) {
  if (field.disabled) return false;
  for (let node: HTMLElement | null = field; node && node !== inspector; node = node.parentElement) {
    if (!node.hidden && getComputedStyle(node).display !== "none") continue;
    if (!node.matches('[role=tabpanel], [role=region][aria-labelledby]')) return false;
    const tab = document.getElementById(node.getAttribute("aria-labelledby") ?? "");
    if (tab instanceof HTMLButtonElement && tab.disabled) return false;
  }
  return true;
}

function normalize(name: string) {
  return name.trim().replace(/\s*[（(][^()（）]*[）)]\s*$/, "").trim().toLowerCase();
}

export function readingControls(inspector: HTMLElement, declared: ReadingControl[] | undefined, text: string) {
  const fields = [...inspector.querySelectorAll<Field>(primaryFields)];
  const available = fields.filter(field => canReveal(field, inspector));
  const controls = new Map<string, Field>();
  for (const { key, label } of declared ?? []) {
    const matches = available.filter(field => field.id === key || field.dataset.key === key || field.dataset.parameter === key);
    if (matches.length === 1) controls.set(label, matches[0]);
  }
  // Quoted labels can also refer to an existing editor without a catalog key.
  for (const match of text.matchAll(/[「“"]([^」”"\n]{1,60})[」”"]/g)) {
    const label = match[1];
    if (controls.has(label)) continue;
    const wanted = normalize(label);
    const matches = available.filter(field => [...(field.labels ?? [])].some(node => {
      const names = [node.textContent, node.dataset.parameterZh, node.dataset.parameterEn,
        ...(node.querySelector<HTMLElement>("[data-t]")?.dataset.t?.split("|") ?? [])];
      return names.some(name => name && normalize(name) === wanted);
    }));
    if (matches.length === 1) controls.set(label, matches[0]);
  }
  return controls;
}

export function focusReadingControl(field: Field, inspector: HTMLElement) {
  if (!field.isConnected || !canReveal(field, inspector)) return;
  inspector.dispatchEvent(new CustomEvent("previewinspectoropen", {detail:{scope: field.closest<HTMLElement>("[data-parameter-scope]")?.dataset.parameterScope ?? "effect"}}));
  const panels: HTMLElement[] = [];
  for (let parent = field.parentElement; parent && parent !== inspector; parent = parent.parentElement)
    if (parent.hasAttribute("aria-labelledby") && parent.matches('[role=region],[role=tabpanel]')) panels.unshift(parent);

  for (const panel of panels) {
    const tab = document.getElementById(panel.getAttribute("aria-labelledby") ?? "");
    if (tab instanceof HTMLButtonElement && tab.getAttribute("role") === "tab" && tab.getAttribute("aria-selected") !== "true")
      tab.click();
  }
  // Open at the final height so the reading jump measures the actual target row.
  field.classList.add("learning-target");
  for (let parent = field.parentElement; parent && parent !== inspector; parent = parent.parentElement)
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  const scroller = field.closest<HTMLElement>(".inspector-scroll");
  if (scroller) {
    const row = field.getBoundingClientRect();
    const frame = scroller.getBoundingClientRect();
    scroller.scrollTop += row.top + row.height / 2 - frame.top - frame.height / 2;
  }
  const visible = field.getBoundingClientRect();
  const navBottom = document.querySelector(".gd-header")?.getBoundingClientRect().bottom ?? 0;
  if (visible.top < Math.max(0, navBottom) || visible.bottom > innerHeight)
    field.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  field.focus({ preventScroll: true });
  field.addEventListener("blur", () => field.classList.remove("learning-target"), { once: true });
}
