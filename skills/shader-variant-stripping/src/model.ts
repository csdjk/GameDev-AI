export type Variant = { id: number; shader: "Demo/Lit" | "Demo/Character"; pass: "ForwardBase" | "ShadowCaster" | "Meta"; keywords: string[] };
export type Policy = { active: boolean; stripStereo: boolean; stripEditor: boolean; stripMeta: boolean; reserveCharacter: boolean; excludeShader: string };
export const defaults: Policy = { active: true, stripStereo: true, stripEditor: true, stripMeta: true, reserveCharacter: true, excludeShader: "" };
export const variants: Variant[] = (["Demo/Lit", "Demo/Character"] as const).flatMap(shader =>
  (["ForwardBase", "ShadowCaster", "Meta"] as const).flatMap(pass =>
    Array.from({ length: 8 }, (_, mask) => ({
      id: 0, shader, pass,
      keywords: ["STEREO_INSTANCING_ON", "EDITOR_VISUALIZATION", "LIGHTMAP_ON"].filter((_, bit) => mask & (1 << bit)),
    }))
  )
).map((variant, id) => ({ ...variant, id }));
export function stripReason(variant: Variant, policy: Policy): string {
  if (!policy.active) return "";
  if (policy.excludeShader === variant.shader) return "shader";
  if (policy.stripMeta && variant.pass === "Meta") return "pass";
  // The source's reservedShaderList only exempts a keyword rule, not shader/pass exclusions.
  if (policy.reserveCharacter && variant.shader === "Demo/Character") return "";
  if (policy.stripStereo && variant.keywords.includes("STEREO_INSTANCING_ON")) return "STEREO_INSTANCING_ON";
  if (policy.stripEditor && variant.keywords.includes("EDITOR_VISUALIZATION")) return "EDITOR_VISUALIZATION";
  return "";
}
export function summarize(policy: Policy) {
  const rows = variants.map(variant => ({ ...variant, reason: stripReason(variant, policy) }));
  const removed = rows.filter(row => row.reason).length;
  return { total: rows.length, retained: rows.length - removed, removed, rows };
}
