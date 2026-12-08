import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { normalizePath } from "vite";

// Import only the file named in each manifest. Other assets can accompany a
// plugin's source without being copied into the website's public build.
export function communityCovers(directory) {
  const name = "virtual:community-covers";
  const id = "\0" + name;
  const caseRoot = normalizePath(directory) + "/";
  let building = false;
  return {
    name: "community-case-covers",
    configResolved(config) { building = config.command === "build"; },
    resolveId(source) { if (source === name) return id; },
    load(source) {
      if (source !== id) return;
      const imports = [], entries = [];
      if (building) this.addWatchFile(directory);
      if (!existsSync(directory)) return "export default {};";
      for (const folder of readdirSync(directory, { withFileTypes: true })) {
        if (!folder.isDirectory()) continue;
        const manifest = join(directory, folder.name, "case.json");
        if (!existsSync(manifest)) continue;
        if (!lstatSync(manifest).isFile()) throw new Error("Expected a regular case manifest: " + folder.name);
        if (building) this.addWatchFile(manifest);
        const { cover } = JSON.parse(readFileSync(manifest, "utf8").replace(/^\uFEFF/, ""));
        if (cover === undefined) continue;
        if (typeof cover !== "string" || cover.length > 128 || !/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._-]*\.(?:png|jpe?g|webp)$/iu.test(cover))
          throw new Error("Invalid cover filename for " + folder.name);
        const file = join(directory, folder.name, cover);
        if (!lstatSync(file).isFile()) throw new Error("Expected a regular cover image: " + folder.name);
        const variable = "image" + imports.length;
        imports.push("import " + variable + " from " + JSON.stringify("/@fs/" + normalizePath(file) + "?url&no-inline"));
        entries.push(JSON.stringify(folder.name) + ": " + variable);
      }
      return imports.join(";\n") + ";\nexport default {" + entries.join(",") + "};";
    },
    configureServer(server) {
      // A new directory or a renamed/removed cover changes the module's imports.
      server.watcher.add(directory);
      const onChange = (event, path) => {
        const file = normalizePath(path);
        if (!["add", "change", "unlink"].includes(event) || basename(file) !== "case.json" ||
            !file.startsWith(caseRoot) || dirname(file).slice(caseRoot.length).includes("/")) return;
        const module = server.moduleGraph.getModuleById(id);
        if (module) {
          server.moduleGraph.invalidateModule(module);
          server.ws.send({ type: "full-reload" });
        }
      };
      server.watcher.on("all", onChange);
      server.httpServer?.once("close", () => server.watcher.off("all", onChange));
    },
  };
}
