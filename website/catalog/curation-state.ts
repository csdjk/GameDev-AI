import state from "../content/gallery-curation.json";

export default state;

if (import.meta.hot) {
  import.meta.hot.accept("../content/gallery-curation.json", () => {
    // The editor uses a revisioned snapshot and may have a dialog or staged changes open.
    if (!document.getElementById("admin-root")) location.reload();
  });
}
