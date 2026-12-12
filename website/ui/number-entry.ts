import "./number-entry.css";

type Limits = { min: number; max: number; step: number };

/** Pair a compact numeric entry with a slider without replacing partially typed text. */
export function bindNumberEntry(
  input: HTMLInputElement,
  slider: HTMLInputElement,
  limits: Limits,
  read: () => number,
  apply: (value: number) => void,
  snapToStep: boolean,
) {
  const { min, max, step } = limits;
  input.type = "number";
  input.min = String(min);
  input.max = String(max);
  input.step = snapToStep ? String(step) : "any";
  input.inputMode = snapToStep && Number.isInteger(step) && min >= 0 ? "numeric" : "decimal";
  input.classList.add("number-entry");
  let focused = false;
  let editing = false;
  let stepping = false, stepDraft = false;
  let original = read();
  const display = () => {
    const text = String(Number(read().toPrecision(8)));
    if (input.value !== text) input.value = text;
  };
  const write = (next: number) => { if (next !== read()) apply(next); };
  const clamp = (value: number) => Math.min(max, Math.max(min, value));
  function commit() {
    if (editing) {
      const parsed = input.valueAsNumber;
      if (Number.isFinite(parsed)) {
        const value = snapToStep ? Number((min + Math.round((parsed - min) / step) * step).toPrecision(12)) : parsed;
        write(clamp(value));
      } else write(original);
    }
    editing = false;
    stepDraft = false;
    display();
  }
  input.addEventListener("focus", () => {
    focused = true;
    original = read();
    input.select();
  });
  input.addEventListener("parameterrestore", () => {
    if (!editing) { original = read(); display(); }
  });
  input.addEventListener("input", () => {
    if (!stepping) stepDraft = false;
    editing = true;
    if (input.value && input.validity.valid) write(input.valueAsNumber);
  });
  input.addEventListener("blur", () => {
    focused = false;
    commit();
  });
  input.addEventListener("keyup", () => { stepping = false; });
  input.addEventListener("keydown", event => {
    stepping = event.key === "ArrowUp" || event.key === "ArrowDown";
    if (stepping && !editing) stepDraft = true;
    if (stepDraft && (event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key)) {
      // Programmatic arrow steps have no native text-undo entry.
      commit();
      input.dispatchEvent(new Event("parametercommit", { bubbles: true }));
    }
    if (event.key === "Escape" && editing) {
      event.preventDefault();
      event.stopPropagation();
      write(original);
      editing = stepDraft = false;
      display();
      input.select();
    } else if (event.key === "Enter") {
      event.preventDefault();
      commit();
      original = read();
      input.select();
    } else if (!snapToStep && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      editing = true;
      write(clamp(Number((read() + (event.key === "ArrowUp" ? step : -step)).toPrecision(12))));
      display();
    }
  });
  let lastValue: number | undefined;
  function refresh() {
    const value = read();
    if (value !== lastValue) {
      const progress = max > min ? (clamp(value) - min) / (max - min) : 0;
      slider.style.setProperty("--range-fill", (100 * progress).toFixed(3) + "%");
      lastValue = value;
    }
    // Keep partial input and focus selection intact while a live preview updates.
    if (!focused) {
      original = value;
      display();
    }
  }
  refresh();
  return refresh;
}
