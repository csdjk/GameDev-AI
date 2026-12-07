import * as T from "three";
import type { UnityNode, UnitySceneManifest } from "./types";
export interface UnityBaked {
  lightmap: number;
  scaleOffset: number[];
  probe: number[] | null;
  probeUsage: string;
  reflections: { node: number; weight: number }[];
}
export interface UnityReflection {
  center: number[];
  size: number[];
  mode: string;
  boxProjection: boolean;
  importance: number;
  texture: string;
  intensity: number;
  blend: number;
  enabled: boolean;
}
export interface UnityLighting {
  mode: string;
  lightmaps: { color: string; direction: string; shadow: string }[];
  probePositions: number[][] | null;
  probeCoefficients: number[][] | null;
}

export function bakedMaterials(
  n: UnityNode,
  source: T.Material[],
  manifest: UnitySceneManifest,
  textures: Map<string, T.Texture>,
  ownedM: Set<T.Material>,
  ownedT: Set<T.Texture>,
) {
  const bake = n.baked;
  if (!bake) return source;
  const lightmap = manifest.lighting?.lightmaps[bake.lightmap],
    radiance = lightmap && textures.get(lightmap.color);
  const probe = bake.reflections
    .map((p) => manifest.nodes[p.node]?.reflectionProbe)
    .find((p) => p?.enabled && textures.has(p.texture));
  const coefficients = bake.probe?.some((v) => Math.abs(v) > 1e-6)
    ? bake.probe
    : null;
  if (!radiance && !probe && !coefficients) return source;
  return source.map((original) => {
    if (!(original instanceof T.MeshStandardMaterial)) return original;
    const mat = original.clone();
    mat.onBeforeCompile = original.onBeforeCompile;
    ownedM.add(mat);
    if (radiance) {
      const tex = radiance.clone();
      tex.channel = 1;
      tex.repeat.set(bake.scaleOffset[0], bake.scaleOffset[1]);
      tex.offset.set(bake.scaleOffset[2], bake.scaleOffset[3]);
      tex.needsUpdate = true;
      ownedT.add(tex);
      mat.lightMap = tex;
      mat.lightMapIntensity = 1;
    }
    if (probe) {
      mat.envMap = textures.get(probe.texture)!;
      mat.envMapIntensity = probe.intensity;
    }
    if (coefficients && !radiance) {
      const values = Array.from({ length: 9 }, (_, j) =>
        new T.Vector3()
          .fromArray(coefficients, j * 3)
          .multiplyScalar([2, 5, 7].includes(j) ? -1 : 1),
      );
      const base = mat.onBeforeCompile;
      mat.onBeforeCompile = (shader, r) => {
        base.call(mat, shader, r);
        shader.uniforms.unityBakedProbe = { value: values };
        shader.fragmentShader =
          "uniform vec3 unityBakedProbe[9];\n" +
          shader.fragmentShader.replace(
            "#include <lights_fragment_maps>",
            "#include <lights_fragment_maps>\nvec3 probeNormal = inverseTransformDirection(geometryNormal,viewMatrix);\nirradiance += max(vec3(0.0),shGetIrradianceAt(probeNormal,unityBakedProbe));",
          );
        // Three only declares this helper when a scene-level LightProbe is present.
        if (!shader.fragmentShader.includes("vec3 shGetIrradianceAt("))
          shader.fragmentShader = shader.fragmentShader
            .replace(
              "uniform vec3 unityBakedProbe[9];",
              `uniform vec3 unityBakedProbe[9]; vec3 unityArchiveProbe(vec3 n, vec3 sh[9]){return .886227*sh[0]+1.023328*(n.y*sh[1]+n.z*sh[2]+n.x*sh[3])+.858086*(n.x*n.y*sh[4]+n.y*n.z*sh[5]+n.x*n.z*sh[7])+(.743125*n.z*n.z-.247708)*sh[6]+.429043*(n.x*n.x-n.y*n.y)*sh[8];}`,
            )
            .replace(
              "shGetIrradianceAt(probeNormal,unityBakedProbe)",
              "unityArchiveProbe(probeNormal,unityBakedProbe)",
            );
      };
    }
    return mat;
  });
}
