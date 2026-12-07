import state from "../content/gallery-curation.json";
import { localLanguage } from "../language";
import type { Collection } from "./gallery-items";

const hidden = new Set<string>(state.hidden);
export function listed(collection: Collection, id: string) {
  return !hidden.has(collection + ":" + id);
}
export function redirectUnlisted(collection: Collection, id: string | null) {
  if (!id || listed(collection, id)) return false;
  const target = new URL(import.meta.env.BASE_URL, location.origin);
  target.searchParams.set("lang", localLanguage());
  target.searchParams.set("unlisted", "1");
  target.hash = "catalog";
  location.replace(target.href);
  return true;
}
