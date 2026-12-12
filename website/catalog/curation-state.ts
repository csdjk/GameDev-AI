import state from "../content/gallery-curation.json";

export default state;
type PublicCurationState = { hidden: string[]; cards?: Record<string, unknown> };
export type CurationUpdate = { previous: PublicCurationState; next: PublicCurationState };
export const curationUpdateEvent = "gallery-curation-update";

if (import.meta.hot) {
  let current = state;
  import.meta.hot.accept("../content/gallery-curation.json", updated => {
    // The editor uses a revisioned snapshot and may have a dialog or staged changes open.
    if (document.getElementById("admin-root")) return;
    if (!updated) { location.reload(); return; }
    const event = new CustomEvent<CurationUpdate>(curationUpdateEvent, {
      cancelable: true,
      detail: { previous: current, next: updated.default },
    });
    current = updated.default;
    // Quick card controls keep a visibility review in place; other pages reload.
    if (window.dispatchEvent(event)) location.reload();
  });
}
