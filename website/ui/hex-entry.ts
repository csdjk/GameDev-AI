/** Keep a CSS hex field in sync without interrupting an unfinished edit. */
export function bindHexEntry(hex: HTMLInputElement, current: () => string, apply: (value: string) => void) {
  hex.type = "text";
  hex.maxLength = 7;
  hex.spellcheck = false;
  hex.autocomplete = "off";
  let draft = false;
  function refresh() {
    if (!draft || document.activeElement !== hex) hex.value = current().toUpperCase();
  }
  function read(commit: boolean) {
    let value = hex.value.trim().replace(/^#/, "");
    if (commit && /^[a-f\d]{3}$/i.test(value)) value = [...value].map(c => c + c).join("");
    if (/^[a-f\d]{6}$/i.test(value) && "#" + value.toLowerCase() !== current().toLowerCase())
      apply("#" + value.toLowerCase());
  }
  hex.oninput = () => { draft = true; read(false); };
  hex.onblur = () => {
    if (draft) read(true);
    draft = false;
    refresh();
  };
  hex.onkeydown = event => {
    if (event.key === "Escape") {
      draft = false;
      refresh();
    }
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      hex.blur();
    }
  };
  refresh();
  return refresh;
}
