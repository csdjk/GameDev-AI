import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

async function bytes(url: URL) {
  const response = await fetch(url, { redirect: "error" });
  if (!response.ok) throw Error(url.pathname + " (" + response.status + ")");
  return new Uint8Array(await response.arrayBuffer());
}

self.onmessage = async ({ data: { recipe, prompt, files, modelFile } }) => {
  try {
    const base = new URL(import.meta.env.BASE_URL, location.origin);
    if (base.origin !== location.origin) throw Error("Invalid asset origin");
    const content = unzipSync(await bytes(new URL("reproduce/source.zip", base)));
    const { scenes, digests } = JSON.parse(strFromU8(content["replay-assets.json"]));
    if (recipe.scene && !scenes[recipe.scene]) throw Error("Unknown scene: " + recipe.scene);
    const paths: string[] = [...(scenes[recipe.scene] ?? [])];
    async function collect() {
      while (paths.length) {
        const path = paths.pop()!;
        const name = "website/public/" + path;
        const image = content[name] ?? await bytes(new URL(path, base));
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", image.slice().buffer));
        const hex = Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
        if (hex !== digests[path]) throw Error("Version mismatch: " + path);
        content[name] = image;
      }
    }
    await Promise.all(Array.from({ length: 4 }, collect));
    for (let i = 0; i < files.length; i++) {
      content["website/public/" + recipe.textures[i].path] = new Uint8Array(await files[i].arrayBuffer());
    }
    if (recipe.model && modelFile) content["website/public/replacements/model.bin"] = new Uint8Array(await modelFile.arrayBuffer());
    content["recipe.json"] = strToU8(JSON.stringify(recipe, null, 2));
    content["prompt.md"] = strToU8(prompt);
    const zip = zipSync(content, { level: 1 });
    postMessage({ zip }, { transfer: [zip.buffer] });
  } catch (error) {
    postMessage({ error: String(error) });
  }
};
