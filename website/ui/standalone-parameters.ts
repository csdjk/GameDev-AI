import { setIconAction } from "./action-icons";
import { createParameterHistory } from "./parameter-history-core";

type Field = HTMLInputElement | HTMLSelectElement;

/** The same example runs inside the checkout and in a downloaded Skill ZIP. */
export function mountExampleHistory(resetCamera?: () => void) {
  const root = document.querySelector<HTMLElement>("#controls, #settings, #presets");
  const focus = document.querySelector<HTMLElement>("#focus-subject");
  if (!root || !focus) return;
  const history = createParameterHistory(root);
  const isPreset = root.id === "presets";
  const fields = () => [...root.querySelectorAll<Field>("input,select")];
  const presets = () => [...root.querySelectorAll<HTMLButtonElement>("button")];
  const valueOf = (field: Field) => field instanceof HTMLInputElement && field.type === "checkbox"
    ? String(field.checked) : field.value;
  const read = () => isPreset
    ? [presets().find(button => button.getAttribute("aria-pressed") === "true")?.textContent ?? ""]
    : fields().map(valueOf);
  const defaults = read();
  let values = defaults.slice();
  function apply(index: number, value: string) {
    if (isPreset) {
      presets().find(button => button.textContent === value)?.click();
    } else {
      const field = fields()[index];
      if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = value === "true";
      else field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
  root.addEventListener(isPreset ? "click" : "input", () => {
    const previous = values;
    values = read();
    values.forEach((value, index) => {
      if (previous[index] !== value) history.record(index, previous[index], value, next => apply(index, next));
    });
  });
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "preview-icon example-reset";
  reset.dataset.historyAction = "reset";
  reset.onclick = () => history.batch(() => {
    defaults.forEach((value, i) => { if (value !== values[i]) apply(i, value); });
  });
  const camera = resetCamera ? document.querySelector<HTMLButtonElement>("#reset") : null;
  if (camera && resetCamera) camera.onclick = resetCamera;
  (camera ?? focus).after(reset);
  function translate() {
    const zh = document.documentElement.lang.startsWith("zh");
    setIconAction(reset, "reset", zh ? "重置参数" : "Reset parameters");
    if (camera) setIconAction(camera, "reset", zh ? "复位镜头" : "Reset camera");
  }
  function update() {
    reset.disabled = values.every((value, i) => value === defaults[i]);
  }
  history.subscribe(update);
  translate();
  update();
  const locale = new MutationObserver(translate);
  locale.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  window.addEventListener("pagehide", event => {
    if (!event.persisted) { locale.disconnect(); history.dispose(); }
  });
}
