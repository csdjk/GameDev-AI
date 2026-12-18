import type { Sources } from "../../skills/instanced-grass/src/companions";

export async function meadowModelSources() {
  const base = import.meta.env.BASE_URL;
  const sources: Sources & { quinnModel: string } = { quinnModel: base + "models/Quinn.glb" };
  if (import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    const local = base + "local-meadow/";
    const response = await fetch(local + "models.json");
    if (!response.ok) throw Error("Local model inventory: " + response.status);
    const models = await response.json();
    if (models.quinn) sources.quinn = local;
    if (models.yae) sources.yae = local;
  }
  return sources;
}
