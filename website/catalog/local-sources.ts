import index from "../sources/index.json";

type Collection = "unity" | "urp" | "skills";
const media: Record<string, string[]> = index.media;
export const sourcePath = (path: string) =>
  import.meta.env.BASE_URL + "effect-sources/" + path.split("/").map(encodeURIComponent).join("/");

/** Only return URLs for reading copies or runtime assets in this deployment.
 * Package-internal and withheld dependencies have no public download. */
export function localSource(collection: Collection, path: string): string {
  if (!path) return "";
  const key = collection + "/" + path;
  if (collection === "skills" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path))
    return sourcePath(key + "/src/index.ts.txt");
  if (collection === "urp" && index.bundled.includes(path))
    return sourcePath("urp/bundled.ts.txt");
  if (index.text.includes(key) || (collection === "unity" && Object.hasOwn(index.converted, path)))
    return sourcePath(key + ".txt");
  if (index.binary.includes(key)) return sourcePath(key);
  if (collection !== "unity" || !Object.hasOwn(media, path)) return "";
  const files = media[path];
  return files.length === 1 ? import.meta.env.BASE_URL + files[0] : sourcePath(key + ".json");
}
