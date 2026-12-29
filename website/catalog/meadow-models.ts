import type { Sources } from "../../skills/instanced-grass/src/companions";

export async function meadowModelSources() {
  const base = import.meta.env.BASE_URL;
  const sources: Sources & { quinnModel: string } = { quinnModel: base + "models/Quinn.glb" };
  if (typeof location !== "undefined" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    const local = base + "local-meadow/";
    const response = await fetch(local + "models.json");
    // Static copies have no Vite middleware. Some static hosts return index.html.
    if (!import.meta.env.DEV && (response.status === 404 || response.headers.get("content-type")?.startsWith("text/html"))) {
      console.info("No local character assets on this static host. Using the packaged model.");
      return sources;
    }
    if (!response.ok) throw Error("Local model inventory: " + response.status);
    const models = await response.json();
    if (models.quinn) sources.quinn = local;
    if (models.yae) sources.yae = local;
  }
  return sources;
}
