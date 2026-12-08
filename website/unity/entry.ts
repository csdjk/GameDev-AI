import { redirectUnlisted } from "../catalog/visibility";
import { redirectStudyIndex } from "../catalog/study-route";
const query = new URLSearchParams(location.search);
if (redirectUnlisted(query.get("collection")==="urp" ? "urp" : "unity", query.get("case")) || redirectStudyIndex()) {
  // The gallery owns browsing and filters.
} else if (query.get("collection") === "urp" && query.has("case")) {
  document.body.className = "";
  const app = document.createElement("div");
  app.id = "app";
  const shell = document.querySelector("[data-site-start]");
  if (shell) app.append(shell);
  document.body.replaceChildren(app);
  await import("../catalog/catalog.css");
  await import("../catalog/app");
} else {
  await import("./main");
}

export {};
