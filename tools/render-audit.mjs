import {
  readFileSync as read,
  writeFileSync,
  readdirSync,
  existsSync,
  mkdirSync,
} from "node:fs";
import { dirname, posix } from "node:path";
import { detailRoute } from "../website/rendering/detail-route.ts";
import { parsers } from "prettier/plugins/typescript";
const source = (path) => read(path, "utf8");
const json = (name) => JSON.parse(source("website/" + name + ".json"));
const files = {},
  imports = {},
  sites = {};
const constructors =
  /^(ShaderMaterial|RawShaderMaterial|WebGL\w*RenderTarget|DepthTexture|WebGLRenderer|WebGPURenderer|RenderPipeline|MeshStandardNodeMaterial|MeshBasicNodeMaterial|LineBasicNodeMaterial|Reflector|FullScreenQuad)$/;
for (const dir of ["website", "skills"])
  for (const relative of readdirSync(dir, { recursive: true })) {
    const file = dir + "/" + relative.replaceAll("\\", "/");
    if (
      !/\.(ts|m?js)$/.test(file) ||
      /node_modules|\/Temp\/|\/Verification\/|\/public\/|\/tests\/|\/dist\/|\.d\.ts$|^website\/render-lab\//.test(
        file,
      )
    )
      continue;
    const code = source(file),
      tree = parsers.typescript.parse(code, { filepath: file });
    const edges = (imports[file] = []),
      tags = (files[file] = []);
    function mark(tag, n) {
      if (!tags.includes(tag)) tags.push(tag);
      (sites[tag] ??= []).push(file + ":" + n.loc.start.line);
    }
    function visit(n) {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(visit);
      const name = n.callee?.property?.name ?? n.callee?.name;
      if (n.type === "ImportDeclaration" && n.source.value === "three/tsl") mark("TSL", n);
      if (n.type === "NewExpression" && constructors.test(name)) mark(name, n);
      if (
        n.type === "AssignmentExpression" &&
        n.left.property?.name === "onBeforeCompile"
      )
        mark("onBeforeCompile", n);
      if (n.type === "CallExpression" && name === "getContext") {
        const v = n.arguments[0]?.value;
        if (["webgl", "webgl2", "webgpu", "experimental-webgl"].includes(v))
          mark("canvasContext", n);
        if (
          v === "webgpu" ||
          v === "webgl" ||
          v === "webgl2" ||
          !n.arguments.length
        )
          mark(v === "webgpu" ? "WebGPU" : "GLContext", n);
      }
      if (n.type === "CallExpression" && name === "requestAdapter")
        mark("WebGPU", n);
      if (
        n.type === "CallExpression" &&
        ["setPostEffect", "installPost"].includes(name)
      )
        mark("post", n);
      if (
        n.type === "Identifier" &&
        /^(depthTexture|tDepth|sceneDepth|uDepth|depthMap)$/.test(n.name)
      )
        mark("depth", n);
      if (
        n.type === "Identifier" &&
        /^(reflector|reflectionMap|mirrorMap|reflectionTexture|reflectionPass)$/.test(
          n.name,
        )
      )
        mark("reflection", n);
      if (
        [
          "ImportDeclaration",
          "ExportNamedDeclaration",
          "ImportExpression",
        ].includes(n.type) &&
        n.importKind !== "type" &&
        n.source?.value.startsWith(".")
      ) {
        const base = posix.join(posix.dirname(file), n.source.value);
        edges.push(
          [base + ".ts", base + ".js", base + "/index.ts", base].find(
            existsSync,
          ),
        );
      }
      for (const [k, v] of Object.entries(n))
        if (!["tokens", "comments", "loc", "range", "parent"].includes(k))
          visit(v);
    }
    visit(tree);
  }
function closure(f, seen = new Set()) {
  if (!imports[f] || seen.has(f)) return seen;
  seen.add(f);
  for (const dep of imports[f]) closure(dep, seen);
  return seen;
}
const unity = json("public/unity-index"),
  shaders = json("unity/shaders/index"),
  urp = json("urp/source-index").items;
const hidden = json("content/gallery-curation").hidden;
const merged = json("content/gallery-compositions");
const excluded = new Set([...hidden, ...Object.keys(merged)]);
// Reading a renderer's context is allowed. Creating another canvas context in
// an ordinary effect is not. Keep the explicit legacy bridge isolated.
for (const tag of ["WebGLRenderer", "WebGPURenderer", "canvasContext"]) {
  for (const site of sites[tag] ?? []) {
    if (/^skills\/[^/]+\/examples?\/|^website\/rendering\/backend\.ts:/.test(site)) continue;
    if (tag === "canvasContext" && /^(skills\/rainbow-black-hole\/src\/gpu|website\/catalog\/hero-portal)\.ts:/.test(site)) continue;
    throw Error("Unowned graphics context: " + site);
  }
}
const postKeys = Object.keys(
  parsers.typescript
    .parse(source("website/urp/post.ts"), { filepath: "post.ts" })
    .body.find((n) => n.declarations?.[0]?.id.name === "bodies")
    .declarations[0].init.properties.reduce(
      (o, p) => ({ ...o, [p.key.name]: 1 }),
      {},
    ),
);
const byKernel = {
  grass: "../../skills/instanced-grass/src/meadow",
  tree: "../../skills/instanced-grass/src/meadow",
  sspr: "sspr sspr-courtyard",
  ssr: "ssr sspr-courtyard",
  hbao: "hbao",
  wet: "wet-floor rain-street",
  cloudshell: "cloud-shells",
  fire: "trails",
  crack: "trails",
  fur: "geometry",
  volume: "geometry",
  lightning: "geometry",
  rain: "geometry",
  planar: "geometry",
  outline: "special",
  paintcan: "bundled",
  workshop: "bundled",
  pbr: "pbr-preview sample-finish",
  cubeblur: "effects sample-finish",
  diamond: "diamond",
};
function row(key) {
  const [family, id] = key.split(":");
  let owner,
    refs = [],
    features = [],
    programs = [],
    needs = [];
  if (family === "skills") {
    owner = id;
    refs = [...closure("skills/" + id + "/src/index.ts")];
    if (id === "ink-slash") {
      refs.push(
        "website/scene.ts",
        ...closure("skills/ink-slash/src/render.ts"),
      );
      features.push("post");
    }
    if (
      id === "panini-projection" ||
      refs.some((f) => /\/(post|photography)-studies\.ts$/.test(f))
    )
      features.push("post");
    if (id === "rainbow-black-hole") features.push("depth");
  } else if (family === "urp") {
    const item = urp.find((r) => r.id === id),
      k = (owner = item.kernel);
    const post = postKeys.includes(k) || ["sspr", "ssr", "hbao"].includes(k);
    const modules =
      k === "ssr" && item.variant === 1
        ? "post"
        : (byKernel[k] ?? (post ? "post" : "surfaces"));
    refs = modules
      .split(" ")
      .map((name) => posix.normalize("website/urp/" + name + ".ts"));
    if (post) features.push("post");
    if (k === "diamond") refs.push("website/urp/surfaces.ts");
    if (k === "sspr" || (k === "ssr" && item.variant !== 1))
      refs.push("website/urp/reflection-filter.ts");
    if (
      [
        "ssr",
        "sspr",
        "planar",
        "wet",
        "cubeblur",
        "ice",
        "glint",
        "ripple",
        "graph",
        "diamond",
      ].includes(k)
    )
      features.push("reflection");
    if (["ssr", "sspr", "hbao", "rim", "decal", "shafts", "taa"].includes(k))
      features.push("depth");
    if (["grass", "tree"].includes(k)) refs = [...closure(refs[0])];
    if (k === "cloudshell" && item.variant >= 2)
      refs = ["website/urp/geometry.ts"];
  } else {
    const item = [...unity.scenes, ...unity.programs].find((r) => r.id === id);
    owner = item.kind + "/" + item.name;
    programs = item.programs ?? [id];
    const records = programs.map((id) => shaders[id]).filter(Boolean);
    needs = [...new Set(records.flatMap((r) => r.needs))];
    if (
      records.some((r) =>
        r.passes.some(
          (p) => !p.reason && !p.action && p.adapter !== "shadow-receiver",
        ),
      )
    )
      features.push("RawShaderMaterial");
    if (
      records.some((r) => r.passes.some((p) => p.adapter === "shadow-receiver"))
    )
      features.push("ShaderMaterial");
    if (needs.includes("grab-pass")) refs.push("website/unity/shaders-grab.ts");
    if (needs.includes("camera-texture")) features.push("depth");
    if (
      /reflection|mirror|cubemap|reflect/i.test(
        [item.path, ...records.map((r) => r.source)].join(" "),
      )
    )
      features.push("reflection");
    if (/PostEffect|PostProcess|ImageEffect/i.test(item.path))
      features.push("post");
  }
  if ((!refs.length && family !== "unity") || refs.some((f) => !files[f]))
    throw Error(key + " " + refs);
  const deps = [
    ...new Set([
      ...features,
      ...refs.flatMap((f) => {
        if (f === "website/urp/geometry.ts")
          return owner === "planar" ? ["Reflector"] : ["ShaderMaterial"];
        if (f === "website/urp/effects.ts") return []; // PBR swatches use MeshStandardMaterial
        if (f === "website/urp/special.ts" && owner === "outline")
          return ["ShaderMaterial"]; // textureBake owns the offscreen target
        return files[f];
      }),
    ]),
  ].sort();
  const any = (re) => deps.some((d) => re.test(d));
  const level =
    family === "unity" || any(/GLContext|WebGPU|RawShaderMaterial/)
      ? 4
      : any(/RenderTarget|post|depth|Depth|reflection|Reflector|FullScreenQuad/)
        ? 3
        : any(/ShaderMaterial|onBeforeCompile/)
          ? 2
          : 1;
  return {
    key,
    hidden: hidden.includes(key),
    listing: merged[key] ? "preset" : !excluded.has(key) ? "public" : family === "skills" ? "redirect" : "legacy",
    ...(merged[key] ? { targets: merged[key] } : {}),
    desktopOptIn: ["B","C"].filter(route =>
      detailRoute(key, new URLSearchParams({pipeline:route}), false, true) === route),
    owner,
    level,
    deps,
    needs,
    programs,
    refs: [
      ...new Set(
        refs.filter(
          (f) =>
            files[f].length ||
            f.endsWith("/index.ts") || f.endsWith("/pbr-preview.ts") ||
            /studies\.ts$/.test(f),
        ),
      ),
    ],
    ...(family === "unity"
      ? { missingShaderRecords: programs.filter((id) => !shaders[id]) }
      : {}),
  };
}
const rows = Object.keys(json("content/preview-media")).sort().map(row);
const count = (fn) =>
  Object.fromEntries(
    [...new Set(rows.flatMap(fn))]
      .sort()
      .map((tag) => [tag, rows.filter((r) => fn(r).includes(tag)).length]),
  );
const report = {
  sourceFiles: Object.keys(files).length,
  summary: {
    routes: rows.length,
    listings: count(r => [r.listing]),
    publicLevels: count(r => r.listing === "public" ? [r.level] : []),
    publicFamilies: count(r => r.listing === "public" ? [r.key.split(":")[0]] : []),
    levels: count((r) => [r.level]),
    possible: count((r) => r.deps),
    desktopOptIn: count((r) => r.desktopOptIn),
  },
  rows,
  shared: Object.fromEntries(
    [
      "website/rendering/backend.ts",
      "website/rendering/node-stage.ts",
      "website/rendering/node-particles.ts",
      "website/rendering/node-pattern.ts",
      "website/urp/pattern-preview.ts",
      "website/ui/preview-runtime.ts",
      "website/catalog/detail.ts",
      "website/catalog/studio.ts",
      "website/catalog/studio-post.ts",
      "website/unity/viewer.ts",
      "website/unity/shaders.ts",
      "website/urp/effects.ts",
    ].map((key) => [key, files[key]]),
  ),
  standalone: Object.fromEntries(
    Object.keys(files)
      .filter((f) => /^skills\/[^/]+\/(examples?\/|src\/index\.ts)/.test(f))
      .map((f) => [f, files[f]]),
  ),
  sites,
};
const dest = "docs/rendering/dependencies.json";
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(report, null, 2) + "\n");
console.log(
  report.sourceFiles,
  report.summary,
  Object.fromEntries(Object.entries(sites).map(([k, v]) => [k, v.length])),
);
