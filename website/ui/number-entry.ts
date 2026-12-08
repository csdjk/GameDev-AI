import "./number-entry.css";

type Limits = { min: number; max: number; step: number };

/** Pair a compact numeric entry with a slider without replacing partially typed text. */
export function bindNumberEntry(
  input: HTMLInputElement,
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
  let original = read();
  const display = () => { input.value = String(Number(read().toPrecision(8))); };
  const write = (next: number) => { if (next !== read()) apply(next); };
  const clamp = (value: number) => Math.min(max, Math.max(min, value));
  function commit() {
    if (editing) {
      const parsed = input.valueAsNumber;
      if (Number.isFinite(parsed)) {
        const value = snapToStep ? Number((min + Math.round((parsed - min) / step) * step).toPrecision(12)) : parsed;
        write(clamp(value));
      }
    }
    editing = false;
    display();
  }
  input.addEventListener("focus", () => {
    focused = true;
    original = read();
    input.select();
  });
  input.addEventListener("input", () => {
    editing = true;
    if (input.value && input.validity.valid) apply(input.valueAsNumber);
  });
  input.addEventListener("blur", () => {
    focused = false;
    commit();
  });
  input.addEventListener("keydown", event => {
    if (event.key === "Escape" && editing) {
      event.preventDefault();
      write(original);
      editing = false;
      display();
      input.select();
    } else if (event.key === "Enter") {
      event.preventDefault();
      commit();
      original = read();
      input.select();
    } else if (!snapToStep && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      write(clamp(Number((read() + (event.key === "ArrowUp" ? step : -step)).toPrecision(12))));
      editing = false;
      display();
    }
  });
  display();
  // Autoplay can tick between focus and the first keystroke. Preserve the
  // selection as well as partial input until focus leaves the numeric field.
  return () => { if (!focused) display(); };
}
