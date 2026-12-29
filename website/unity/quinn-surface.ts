import type * as T from "three";
import { bindQuinnUniforms, quinnMapGLSL, type QuinnMaps } from "../../skills/instanced-grass/src/quinn-npr";
import { quinnPreset, trackQuinnMaterial } from "../../skills/instanced-grass/src/quinn-style";

// The translated Unity passes keep their own light ramps, masks, stencil
// operations and display-space output. Only the humanoid surface inputs change.
export function quinnStudySurface(materials: T.ShaderMaterial[], maps?: QuinnMaps) {
  const shared: Record<string, T.IUniform> = {};
  bindQuinnUniforms(shared, maps);
  // Track the lifetime of the base material even if only its companion
  // color pass samples the armor. Masks and outline-only passes opt out.
  let owner: T.ShaderMaterial | undefined;
  const main = /void main\(\)\s*\{/;
  function prepare(mat: T.ShaderMaterial) {
    const source = mat.fragmentShader;
    const mainTex = "texture(_MainTex, vs_TEXCOORD0.xy)";
    const sampled = source.includes(mainTex);
    const planar = source.includes("in mediump vec3 vs_TEXCOORD0;") && source.includes("glstate_lightmodel_ambient");
    const gradation = source.includes("in highp vec3 vs_NORMAL0;");
    const pencil = source.includes("sampler2D _Level1;");
    if (!sampled && !planar && !gradation && !pencil) return;
    if (!owner) {
      owner = materials[0];
      trackQuinnMaterial(owner, !!maps);
    }
    // Match the translated normal, never a position, emission or mask varying.
    const normal = source.includes("_DistanceEffect") ? "vs_TEXCOORD4"
      : planar ? "vs_TEXCOORD0" : gradation ? "vs_NORMAL0"
      : source.includes("in highp vec3 vs_COLOR0;") ? "vs_COLOR0"
      : source.includes("in highp vec3 vs_TEXCOORD1;") ? "vs_TEXCOORD1" : undefined;
    const vertex = mat.vertexShader;
    Object.assign(mat.uniforms, shared);
    Object.assign(mat.defaultAttributeValues, { quinnSlot: [0] });
    // A user-supplied texture overrides its own channel until the inspector
    // restores the original. Companion passes share the same input object.
    const base = mat.uniforms._MainTex?.value, bump = mat.uniforms._NormalMap?.value;
    mat.uniforms.useArmorColor = { get value() { return mat.uniforms._MainTex?.value === base; } };
    mat.uniforms.useArmorNormal = { get value() { return mat.uniforms._NormalMap?.value === bump; } };
    mat.vertexShader = vertex.replace(main, `
      ${vertex.includes("vec2 uv;") ? "" : "in highp vec2 uv;"}
      in highp float quinnSlot;
      out highp vec3 armorUV;
      ${normal ? `
        ${vertex.includes("vec4 tangent;") ? "" : "in highp vec4 tangent;"}
        uniform highp mat4 modelMatrix;
        out highp vec4 armorTangent;` : ""}
      void main() {
        armorUV = vec3(uv,quinnSlot);
        ${normal ? "armorTangent = vec4(mat3(modelMatrix)*tangent.xyz,tangent.w) * vec4(1.,1.,-1.,-1.);" : ""}`);
    // The GLB supplies a right-handed tangent frame. Mirror Z and its
    // handedness along with Unity's world normal. Keep raw UVs for the armor.
    let fragment = source;
    if (normal) fragment = fragment.replaceAll(normal + ".xyz", "armorN");
    if (sampled) fragment = fragment.replaceAll(mainTex,
      "(quinnTextured && useArmorColor ? vec4(armorAlbedo,1.) : " + mainTex + ")");
    else fragment = fragment.replace(/return;\s*\}\s*$/, "SV_Target0.rgb *= armorAlbedo; return; }");
    fragment = fragment
      .replace("texture(_NormalMap, vs_TEXCOORD0.xy).xyw",
        "(quinnTextured && useArmorNormal ? vec3(armorTS.xy*.5+.5,1.) : texture(_NormalMap, vs_TEXCOORD0.xy).xyw)")
      .replace("u_xlat8 = u_xlat8 * _Gloss;", "u_xlat8 *= _Gloss * (armorGloss / 56.);")
      .replaceAll("sqrt(surfaceTint", "sqrt((quinnTextured ? vec3(1.) : surfaceTint)");
    mat.fragmentShader = fragment.replace(main, `
      ${quinnMapGLSL}
      uniform bool useArmorColor, useArmorNormal;
      in highp vec3 armorUV;
      ${normal ? "in highp vec4 armorTangent;" : ""}
      void main() {
        vec3 armorAlbedo = vec3(1.), armorTS;
        float armorGloss = 56., armorAO;
        ${normal ? "vec3 armorN = " + normal + ".xyz;" : ""}
        if (quinnTextured) {
          quinnInputs(armorUV.xy,armorUV.z,armorAlbedo,armorTS,armorGloss,armorAO);
          armorAlbedo *= armorAO * ${quinnPreset.brightness.toFixed(1)};
          armorAlbedo = mix(armorAlbedo*12.92,1.055*pow(armorAlbedo,vec3(1./2.4))-.055,
                            greaterThan(armorAlbedo,vec3(.0031308)));
          ${normal ? `
          vec3 n = normalize(armorN);
          vec3 t = normalize(armorTangent.xyz-n*dot(n,armorTangent.xyz));
          armorN = normalize(mat3(t,cross(n,t)*armorTangent.w,n)*armorTS);` : ""}
        }`);
  }
  for (const material of materials) {
    prepare(material);
    const before = material.userData.preparePreviewPass;
    material.userData.preparePreviewPass = (extra:T.ShaderMaterial, index:number) => {
      before?.(extra, index);
      prepare(extra);
    };
  }
  return (next?: QuinnMaps) => {
    maps = next;
    bindQuinnUniforms(shared, maps);
    if (owner) trackQuinnMaterial(owner, !!maps);
  };
}
