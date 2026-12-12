export async function copyText(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      /* Try selection fallback. */
    }
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.style.cssText = "position:fixed;left:-10000px;top:0";
  document.body.append(field);
  field.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    /* Display manual fallback at caller. */
  }
  field.remove();
  return ok;
}

export function offerManualCopy(field: HTMLInputElement | HTMLTextAreaElement, value: string, copied: boolean) {
  field.hidden = copied;
  if (copied) return;
  field.value = value;
  field.focus();
  field.select();
}

export function selectForCopy(node: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
