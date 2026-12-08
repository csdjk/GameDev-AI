/** Keep native typing and IME candidate selection intact. Escape clears only the search. */
export function watchSearch(input: HTMLInputElement, update: () => void) {
  input.addEventListener("input", event => {
    if (!(event as InputEvent).isComposing) update();
  });
  input.addEventListener("compositionend", update);
  input.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || !input.value) return;
    event.preventDefault();
    input.value = "";
    update();
  });
}
