import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "three/addons/libs/fflate.module.js";
import { createServer } from "vite";

const json = (file) =>
  JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const src = "website/public/";
const archive = json(src + "unity-index.json");
const programs = new Map(archive.programs.map((item) => [item.id, item]));
const studies = new Map(archive.scenes.map((study) => [study.id, study]));
const assets = src + "unity-assets/scenes/";
const manifests = new Map();
for (const study of archive.scenes) {
  const file = assets + study.id + ".json";
  if (existsSync(file)) manifests.set(study.id, json(file));
}
const server = await createServer({
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
});
let prompts = 0,
  packages = 0;
try {
  const { makeStudyPrompt } = await server.ssrLoadModule(
    "/website/unity/effect-brief.ts",
  );
  const { briefHeadings, makeRecipePrompt, renderPromptTemplate } =
    await server.ssrLoadModule("/website/catalog/effect-brief.ts");
  const { makeInkPrompt } = await server.ssrLoadModule(
    "/website/ink-prompt.ts",
  );
  const { preset: inkPreset } = await server.ssrLoadModule(
    "/skills/ink-slash/src/presets.ts",
  );
  const { urpEntries } = await server.ssrLoadModule("/website/urp/catalog.ts");

  const { parameterLabel } = await server.ssrLoadModule("/website/unity/inspector-labels.ts");
  for (const program of archive.programs) {
    for (const { key, label } of program.properties) {
      assert.match(parameterLabel(key, label, "zh"), /[\u3400-\u9fff]/u, program.name + " / " + key);
    }
  }

  function check(prompt, lang, id) {
    const sections = [
      ...prompt
        .replace(/\r/g, "")
        .matchAll(/^## ([^\n]+)\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm),
    ];
    assert.deepEqual(
      sections.map((m) => m[1]),
      briefHeadings[lang],
      id,
    );
    for (const [, heading, body] of sections)
      assert(body.trim().length >= 8, id + " / " + heading);
    assert.doesNotMatch(
      prompt,
      /https?:\/\/|LearnUnityShader|LearnURP|(?:Assets|Packages)[\\/]|[A-Z]:[\\/]|\b[a-f0-9]{32}\b|\{\{[\w -]+\}\}/i,
      id + " leaked an external dependency or unresolved setting",
    );
    assert.doesNotMatch(
      prompt,
      /\b(?:undefined|null|NaN)\b/,
      id + " has a missing value",
    );
    prompts++;
  }
  for (const lang of ["zh", "en"]) {
    for (const item of [...archive.scenes, ...archive.programs]) {
      const study =
        item.kind === "scene"
          ? item
          : item.kind === "shader"
            ? studies.get(item.scenes[0])
            : undefined;
      const view = {
        manifest: manifests.get(study?.id),
        parameters: new Map(),
      };
      const prompt = makeStudyPrompt(item, study, programs, lang, view);
      check(prompt, lang, item.path);
      if (item.kind !== "scene")
        check(
          makeStudyPrompt(item, undefined, programs, lang),
          lang,
          item.name + " (standalone)",
        );
    }
    for (const entry of urpEntries) {
      const prompt = makeRecipePrompt(entry, { strength: 0.37 }, lang);
      check(prompt, lang, entry.sourcePath);
      assert(
        prompt.includes("(strength) = 0.37"),
        entry.slug + " lost a live setting",
      );
    }
    for (const id of readdirSync("skills")) {
      const pkg = "skills/" + id;
      const template = pkg + "/prompts/" + lang + ".md";
      if (!existsSync(template)) continue;
      const values =
        id === "ink-slash"
          ? inkPreset("ink")
          : Object.fromEntries(
              json(pkg + "/entry.json").controls.map((c) => [c.key, c.default]),
            );
      const prompt = renderPromptTemplate(
        readFileSync(template, "utf8").replace(/\r/g, ""),
        values,
      );
      check(prompt, lang, id);
      if (id === "ink-slash") {
        const localized = readFileSync(template, "utf8").replace(/\r/g, "");
        const settings = { ...values, count: 0, color: "#ae2719" };
        const combo = makeInkPrompt(localized, lang, settings, true, [
          "Bloom 0.63",
        ]);
        check(combo, lang, "ink three-hit combo");
        assert.equal(
          makeInkPrompt(
            localized.replaceAll("\n", "\r\n"),
            lang,
            settings,
            true,
            ["Bloom 0.63"],
          ),
          combo,
          "Windows checkout must retain all combo sections",
        );
        assert.match(combo, /5\.2/);
        assert.match(combo, /3\.36/);
        assert.match(combo, /Bloom 0\.63/);
        const single = makeInkPrompt(localized, lang, settings, false, []);
        assert.doesNotMatch(single, /5\.2/);
        assert.match(single, /0 droplets|0 个墨滴/);
      }
      if (process.argv.includes("--archives") && existsSync(pkg + "/SKILL.md")) {
        const zip = unzipSync(
          new Uint8Array(readFileSync("dist/" + id + ".zip")),
          { filter: (f) => f.name === id + "/prompts/" + lang + ".md" },
        );
        const stored = strFromU8(zip[id + "/prompts/" + lang + ".md"]).trim();
        assert.equal(
          stored,
          prompt,
          id + " ZIP diverges from the default browser prompt",
        );
        packages++;
      }
    }
  }
  const cloth = archive.scenes.find((item) => item.name === "Cloth");
  const material = manifests
    .get(cloth.id)
    .materials.find((m) => m.name.toLowerCase() === "cloth");
  const parameters = new Map([
    [
      material.name + " · " + material.id.slice(0, 6),
      [{ label: "_Diffuse.r", value: 0.27 }],
    ],
  ]);
  const customized = makeStudyPrompt(cloth, cloth, programs, "zh", {
    manifest: manifests.get(cloth.id),
    parameters,
  });
  assert.match(customized, /_Diffuse\.r=0\.27/);
  assert.match(customized, /massCount=20/);
  console.log(
    "Validated " +
      prompts +
      " bilingual effect briefs (" +
      archive.scenes.length +
      " scenes, " +
      archive.programs.length +
      " programs, " +
      urpEntries.length +
      " URP entries, curated skills and standalone modes)" +
      (packages
        ? ", including " + packages + " ready-to-copy ZIP prompts"
        : "") +
      ".",
  );
} finally {
  await server.close();
}
