import assert from "node:assert/strict";
import { defaults, variants, summarize, stripReason } from "../src/model.ts";
assert.equal(variants.length, 48);
assert.equal(new Set(variants.map(v => v.shader + "/" + v.pass + "/" + [...v.keywords].sort().join(","))).size, 48);
let checks = 0;
for (let mask = 0; mask < 32; mask++) for (const excludeShader of ["", "Demo/Lit", "Demo/Character"]) {
  const flags = ["active", "stripStereo", "stripEditor", "stripMeta", "reserveCharacter"];
  const p = { ...defaults, excludeShader, ...Object.fromEntries(flags.map((key, i) => [key, !!(mask & (1 << i))])) };
  const result = summarize(p);
  assert.equal(result.retained + result.removed, 48);
  for (const v of variants) {
    const shaderOrPass = v.shader === excludeShader || p.stripMeta && v.pass === "Meta";
    const keywordExcluded = (p.stripStereo && v.keywords.includes("STEREO_INSTANCING_ON")) ||
      (p.stripEditor && v.keywords.includes("EDITOR_VISUALIZATION"));
    const protectedKeyword = p.reserveCharacter && v.shader === "Demo/Character";
    const expected = p.active && (shaderOrPass || keywordExcluded && !protectedKeyword);
    assert.equal(!!stripReason(v, p), expected);
    checks++;
  }
}
assert.equal(summarize(defaults).retained, 20);
assert.equal(summarize({ ...defaults, active: false }).retained, 48);
assert.equal(stripReason({ id: 99, shader: "Demo/Lit", pass: "ForwardBase", keywords: ["STEREO_INSTANCING_ON_EXTRA"] }, defaults), "");
assert.equal(stripReason({ id: 99, shader: "Demo/Character", pass: "Meta", keywords: [] }, defaults), "pass");
console.log("Shader stripping: " + checks + " exhaustive decisions passed; partition, exact match and exception precedence verified.");
