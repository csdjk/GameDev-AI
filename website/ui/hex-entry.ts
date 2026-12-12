/** Preview complete colors live and retain a reversible edit until Enter or blur. */
export function bindHexEntry(
  hex: HTMLInputElement, current: () => string, apply: (value: string) => void, captureUndo?: () => () => void,
) {
  hex.type = "text";
  hex.maxLength = 7;
  hex.spellcheck = false;
  hex.autocomplete = "off";
  let draft = false;
  let undo: (() => void) | undefined;
  function refresh() {
    if (!draft || document.activeElement !== hex) hex.value = current().toUpperCase();
  }
  function parsed(allowShort: boolean) {
    let digits = hex.value.trim().replace(/^#/, "");
    if (allowShort && /^[a-f\d]{3}$/i.test(digits)) digits = [...digits].map(c => c + c).join("");
    return /^[a-f\d]{6}$/i.test(digits) ? "#" + digits.toLowerCase() : null;
  }
  function preview(value: string) {
    const before = current();
    if (value === before.toLowerCase()) return;
    undo ??= captureUndo?.() ?? (() => apply(before));
    apply(value);
  }
  function finish(cancel = false) {
    if (!draft) return;
    const value = cancel ? null : parsed(true);
    if (value) preview(value);
    else undo?.();
    undo = undefined;
    draft = false;
    refresh();
  }
  hex.onfocus = () => hex.select();
  hex.oninput = () => {
    draft = true;
    const value = parsed(false);
    if (value) preview(value);
  };
  hex.onblur = () => finish();
  hex.onkeydown = event => {
    if (event.key !== "Enter" && !(event.key === "Escape" && draft)) return;
    event.preventDefault();
    if (event.key === "Escape") event.stopPropagation();
    finish(event.key === "Escape");
    hex.select();
  };
  refresh();
  return refresh;
}
