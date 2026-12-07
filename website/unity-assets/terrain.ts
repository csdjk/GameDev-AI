import * as T from "three";
import type { UnityTerrain } from "./types";

/** Use the source TerrainData control map and per-layer world-space tiling. */
export function terrainMaterial(
  d: UnityTerrain,
  textures: Map<string, T.Texture>,
  owned: Set<T.Texture>,
) {
  const control = textures.get(d.control[0]);
  if (!control) return null;
  const layers = d.layers.slice(0, 4).map((l) => {
    if (!l) return null;
    const original = textures.get(l.diffuse);
    if (!original) return null;
    const t = original.clone();
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.needsUpdate = true;
    owned.add(t);
    return {
      map: t,
      st: new T.Vector4(
        d.size[0] / l.size[0],
        d.size[2] / l.size[1],
        l.offset[0] / l.size[0],
        l.offset[1] / l.size[1],
      ),
    };
  });
  if (!layers.some(Boolean)) return null;
  const mat = new T.MeshStandardMaterial({ roughness: 0.96 });
  mat.defines = { ...mat.defines, USE_UV: "" };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.unityControl = { value: control };
    let declarations =
        "uniform sampler2D unityControl; varying vec2 terrainUv;\n",
      mix =
        "vec4 terrainWeights = texture2D(unityControl,terrainUv); vec3 groundColor=vec3(0.0); float used=0.0;\n";
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer) continue;
      const map = "terrainMap" + i,
        st = "terrainST" + i,
        weight = "terrainWeights." + "rgba"[i];
      shader.uniforms[map] = { value: layer.map };
      shader.uniforms[st] = { value: layer.st };
      declarations +=
        "uniform sampler2D " + map + "; uniform vec4 " + st + ";\n";
      mix +=
        "groundColor += texture2D(" +
        map +
        ",terrainUv*" +
        st +
        ".xy+" +
        st +
        ".zw).rgb * " +
        weight +
        "; used+=" +
        weight +
        ";\n";
    }
    shader.vertexShader =
      "varying vec2 terrainUv;\n" +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\nterrainUv=uv;",
      );
    shader.fragmentShader =
      declarations +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        mix + "diffuseColor.rgb *= groundColor / max(used, 0.001);",
      );
  };
  return mat;
}
