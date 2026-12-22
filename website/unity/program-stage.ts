import * as T from "three";
import { textileGLSL } from "../catalog/textile";
import { drawingSurface } from "./draw-texture";
import { bindUnityBuffer, createUnityShaderMaterial } from "./shaders";
import { isUvProgram } from "./uv-program";
import { sampleGeometry } from "./study-stage";
import { sampleTexture } from "./sample-texture";
import type { UnityMaterial, UnitySceneManifest } from "../unity-assets/types";
import { finishFilmPreview, tuneFilmPreview } from "./thin-film-preview";
import type { SceneResources } from "./viewer";
import type { Program } from "./index-types";
import { imageDefaults } from "./program-image-sequence";
import { prepareFlame, prepareOrb } from "./program-vfx";

// The six film methods were authored on the same jacket. Keep the scene's material and
// UVs without downloading the other five methods, the extra models, or the full skybox.
export function filmSampleManifest(archive: UnitySceneManifest, program: Program): UnitySceneManifest {
  const materials = archive.materials.filter(m => m.shaderGuid === program.id);
  const ids = new Set(materials.map(m => m.id));
  const renderers = archive.nodes.filter(n => n.active && n.enabled && n.mesh && n.materials.some(id => ids.has(id)));
  const jacket = renderers.find(n => n.meshSource.endsWith("/jacket.fbx")) ?? renderers[0];
  const textures = new Set(materials.flatMap(m => m.textures.map(t => t.id).filter(Boolean)));
  return {
    ...archive,
    nodes: jacket ? [{ ...jacket, parent: -1 }] : [],
    camera: -1,
    materials,
    textures: archive.textures.filter(t => textures.has(t.id)),
    meshAssets: [], lighting: undefined,
    dependencies: [archive.source, jacket?.meshSource, ...materials.flatMap(m => [m.source, m.shaderPath, ...m.textures.map(t => t.source)])]
      .filter((path): path is string => !!path),
    withheld: archive.withheld?.filter(asset => textures.has(asset.id)),
  };
}

// Geometry writers, stencil readers, and accumulated simulation passes need their companion draws.
export function needsScene(program: Program, resources: SceneResources) {
  // These demonstrations depend on their source behaviours and coordinated passes.
  if (/^(flipBook|Ghost|WaterBottle|energyColumnBlack|energyColumnCenter|energyColumnWhite)$/.test(program.name)) return true;
  if (isUvProgram(program.name) || program.name === "cloth") return false;
  // Shore depth and intersecting props drive the foam and transparency in this shader.
  if (program.name === "CartoonWater" || program.name === "PerlinNoiseMirror") return true;
  if (program.name === "PointLight" && resources.manifest.nodes.some(node => node.active && node.light?.type === "Point")) return true;
  if (/^(SeparableBlur|GlassWithoutGrab)$/.test(program.name)) return false;
  // A skinned/multi-material renderer or a set of comparison presets cannot be
  // reproduced by centering and scaling the first mesh with a single material.
  if (!isImagePass(program)) {
    const matching = new Set(resources.manifest.materials
      .filter(material => material.shaderGuid === program.id || material.shaderPath === program.path)
      .map(material => material.id));
    const visiblePresets = new Set<string>();
    for (const node of resources.manifest.nodes) {
      const posedGeometry = program.group === "GeometryShader" && node.skeleton != null;
      if (!node.enabled || (!node.mesh && !posedGeometry)) continue;
      const slots = node.materials.filter(id => matching.has(id));
      if (!slots.length) continue;
      if (node.skin || node.skeleton != null || node.materials.length > 1) return true;
      if (node.active) for (const slot of slots) visiblePresets.add(slot);
    }
    if (visiblePresets.size > 1) return true;
  }
  return (
    /^(CommandBuffer|RayTracing|Stencil|TexturePainter|ComputeShader|AnimationSimulation|Shadows)$/.test(
      program.group,
    ) ||
    /SnowGround|SnowFall|GPUInstanceExample|ParticleShader|Water_Interaction|ScreenSpaceSSS|SphereMask|Stencil|ShadowMap/i.test(
      program.name,
    )
  );
}

export function isImagePass(program: Program) {
  return (
    /^(SeparableBlur|GlassWithoutGrab)$/.test(program.name) ||
    (program.group === "ScreenEffect" &&
      !/OcclusionDissolve/.test(program.name)) ||
    /^(ACES|MobileACES|DepthTexture|DepthScan|ReconstructPosition\w*|DepthReconstructWorldCoordinates|(?:\d+_)?(?:BrightnessSaturationAndContrast|EdgeDetection|MotionBlur|GaussBlur|GaussianBlur)\w*)$/i.test(
      program.name,
    )
  );
}

export async function programSubject(
  program: Program,
  resources?: SceneResources,
) {
  const descriptors =
    resources?.manifest.materials.filter(
      (d) => d.shaderGuid === program.id || d.shaderPath === program.path,
    ) ?? [];
  // Prefer a preset with authored texture inputs. This preserves the original look when its assets are distributable.
  const score = (d: UnityMaterial) =>
    d.textures.filter((s) => resources?.textures.has(s.id)).length;
  const source = descriptors.sort((a, b) => score(b) - score(a))[0];
  const descriptor: Partial<UnityMaterial> = {
    ...source,
    shaderGuid: program.id,
    shaderPath: program.path,
    shader: program.shaderName,
    textures: [...(source?.textures ?? [])],
  };
  const maps = new Map(resources?.textures);
  const owned: T.Texture[] = [];
  for (const property of program.properties) {
    if (property.type !== "2D" || /Camera|GrabTexture/.test(property.key))
      continue;
    const slot = descriptor.textures!.find((s) => s.name === property.key);
    if (slot && maps.has(slot.id)) continue;
    // These material presets deliberately leave maps at their ShaderLab defaults.
    // A synthetic normal or roughness mask changes the authored specular lobe.
    if (source && !slot?.source && (program.name === "LcLStandardPBR" || program.name === "PBR_Custom")) continue;
    // A declared empty (white) map is sometimes an intentional constant, e.g. untextured diffuse.
    if (
      !slot?.source &&
      source &&
      !/noise|height|mask|thickness|matcap|ramp|normal|bump/i.test(
        property.key,
      ) &&
      !/TextureSampler|Shader2D|UV|SDF|Paint|Parallax|Grass|Flow|Distort|Billboard|NormalMap/i.test(
        program.path,
      )
    )
      continue;
    const texture = sampleTexture(property.key, program.path);
    const id = "gallery:" + property.key;
    owned.push(texture);
    maps.set(id, texture);
    descriptor.textures = descriptor.textures!.filter(
      (s) => s.name !== property.key,
    );
    descriptor.textures.push({
      name: property.key,
      id,
      source: "",
      normal: false,
      sRGB: false,
      scale: slot?.scale ?? [1, 1],
      offset: slot?.offset ?? [0, 0],
    });
  }
  const generatedMaps = owned.length;
  tuneFilmPreview(program, descriptor, maps, owned);
  const inspectorPasses = program.name === "LcLShaderGUI2";
  if (inspectorPasses) {
    const sample = descriptor.textures?.find(
      (slot) => slot.name === "_MainTex",
    );
    if (sample) descriptor.textures!.push({ ...sample, name: "_BaseMap" });
  }
  const mat = await createUnityShaderMaterial(descriptor, maps);
  if (!mat) {
    owned.forEach((t) => t.dispose());
    return null;
  }
  mat.userData.unity = descriptor;
  finishFilmPreview(program, mat, owned);
  // Only the standalone material uses the studio swatch. The collision scene
  // keeps its original Unity program and dynamically recomputed normals.
  if (program.name === "cloth") {
    mat.side = T.DoubleSide;
    Object.assign(mat.defaultAttributeValues, { foldOcclusion: [0] });
    Object.assign(mat.uniforms, {
      weaveScale: { value: 1 }, fiberRoughness: { value: .63 }, clothSheen: { value: 1 },
    });
    mat.vertexShader = /* glsl */ `
      precision highp float;
      uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
      in vec3 position, normal;
      in vec4 tangent;
      in float foldOcclusion;
      out float folds;
      in vec2 uv;
      out vec2 tc;
      out vec3 world, N, T;
      void main() {
        tc = uv;
        folds = foldOcclusion;
        world = (modelMatrix * vec4(position,1.)).xyz;
        N = transpose(inverse(mat3(modelMatrix))) * normal;
        T = mat3(modelMatrix) * tangent.xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
      }`;
    mat.fragmentShader = /* glsl */ `
      precision highp float;
      uniform vec3 cameraPosition;
      uniform vec4 _Diffuse, _MainTex_ST;
      uniform sampler2D _MainTex;
      in vec2 tc;
      in float folds;
      in vec3 world, N, T;
      out vec4 SV_TARGET0;
      ${textileGLSL}
      void main() {
        vec3 normal = normalize(gl_FrontFacing ? N : -N);
        vec3 yarn = normalize(T-normal*dot(normal,T));
        vec3 dye = texture(_MainTex,tc*_MainTex_ST.xy+_MainTex_ST.zw).rgb * _Diffuse.rgb;
        vec3 light = fabricLight(dye*dye,tc,normal,yarn,normalize(cameraPosition-world),
          normalize(vec3(-.58,.78,.5)),0.,.23,folds);
        SV_TARGET0 = vec4(sqrt(max(light,0.)),1.);
      }`;
  }
  // The isolated sample is 1.7 units across. Let the probe cover most of
  // its surface and leave a narrow border for the mask falloff control.
  if (program.name === "ReflectionLocalCubemap" || program.name === "ReflectionUnity") {
    const bounds = mat.uniforms._BBoxSize ?? mat.uniforms._MaskSize;
    bounds.value.fill(1.5, 0, 3);
    mat.uniforms._MaskSmoothness.value = .3;
  }
  imageDefaults(program.name, mat);
  const image = isImagePass(program);
  const brushProgram = program.name === "DrawTexture" || program.name === "PaintShader";
  let geometry: T.BufferGeometry | undefined;
  if (!image && resources && source && !brushProgram) {
    resources.scene.traverse((obj) => {
      if (
        geometry ||
        !(obj instanceof T.Mesh) ||
        Array.isArray(obj.material) ||
        obj.material.userData.unity?.id !== source?.id
      )
        return;
      const g: T.BufferGeometry = obj.geometry;
      if (g.getAttribute("position")?.count >= 3) {
        geometry = g.clone();
        if (program.group === "FilmInterference") {
          // The FBX faces sideways in local space. Preserve the authored front before centering.
          geometry.applyQuaternion(obj.getWorldQuaternion(new T.Quaternion()));
        }
      }
    });
  }
  const conversion = program.name === "ConvertColorSpace";
  if (program.name === "VertexColor" && !source) {
    geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        [-0.88, -0.62, 0, 0.88, -0.62, 0, 0, 0.88, 0],
        3,
      ),
    );
    geometry.setAttribute(
      "uv",
      new T.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2),
    );
    geometry.setIndex([0, 1, 2]);
    geometry.computeVertexNormals();
  }
  if (program.group === "Shader2D" && program.name === "fire") {
    // The source Plane lies in XZ. Its upright rotation belonged to the scene node.
    geometry?.dispose();
    geometry = new T.PlaneGeometry(1.55, 1.7);
    prepareFlame(mat);
  }
  if (program.name === "wave") {
    geometry?.dispose();
    geometry = new T.PlaneGeometry(1.9, 1.45);
  }
  if (program.name === "vertexAnim") {
    geometry?.dispose();
    // This vertex shader replaces Y with sin(length(position) * 2 + time);
    // its input has to span XZ for the deformed sheet to have visible area.
    geometry = new T.PlaneGeometry(1.9, 1.45, 72, 54).rotateX(-Math.PI / 2);
  }
  if (program.name === "MaskCard") geometry = new T.CircleGeometry(0.72, 6);
  geometry ??=
    brushProgram
      ? new T.PlaneGeometry(1.9, 1.4)
      : conversion
        ? new T.PlaneGeometry(1.35, 1.45)
        : sampleGeometry(program.path);
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new T.Vector3()),
    extent = Math.max(size.x, size.y, size.z);
  if (extent > 0.0001) {
    geometry.center();
    geometry.scale(1.7 / extent, 1.7 / extent, 1.7 / extent);
  }
  // Three's position, normal and UV layout also supplies Unity's tangent-space lessons.
  if (
    geometry.index &&
    geometry.attributes.normal &&
    geometry.attributes.uv &&
    !geometry.attributes.tangent
  )
    geometry.computeTangents();
  if (!geometry.attributes.color || program.name === "VertexColor") {
    const uv = geometry.attributes.uv,
      position = geometry.attributes.position;
    const color = new Float32Array(position.count * 4).fill(1);
    if (program.name === "VertexColor") {
      for (let i = 0; i < position.count; i++) {
        const u = uv?.getX(i) ?? 0.5,
          v = uv?.getY(i) ?? 0.5;
        color[i * 4] = 0.045 + 0.9 * v;
        color[i * 4 + 1] = 0.045 + 0.9 * (1 - v) * u;
        color[i * 4 + 2] = 0.045 + 0.9 * (1 - v) * (1 - u);
      }
    } else if (/geometry_|grass/i.test(program.path))
      for (let i = 0; i < position.count; i++)
        color[i * 4 + 3] = uv?.getY(i) ?? 1;
    geometry.setAttribute("color", new T.BufferAttribute(color, 4));
  }
  let subject: T.Mesh = new T.Mesh(geometry, mat);
  if (program.name === "SkyCubemapBlur") {
    // The exported EXR is already linear. Unity's HDR decoding multiplier is
    // one and its mip selector needs a complete chain for textureLod.
    mat.uniforms._Tex_HDR.value = new Float32Array([1, 1, 0, 0]);
    const environment = mat.uniforms._Tex.value as T.Texture;
    const panorama = environment.clone();
    panorama.generateMipmaps = true;
    panorama.minFilter = T.LinearMipmapLinearFilter;
    panorama.needsUpdate = true;
    mat.uniforms._Tex.value = panorama;
    owned.push(panorama);
  }
  if (program.name === "SkyCubemapBlur" || program.name === "wave")
    subject.renderOrder = 1; // These opaque preview passes deliberately disable depth writes.
  if (program.name === "GpuInstanceExample3") {
    // The exported non-instanced variant returns _Color. Supply the transforms and per-instance
    // color attributes read by UNITY_ACCESS_INSTANCED_PROP in its instancing variant.
    mat.vertexShader = `uniform mat4 modelViewMatrix,projectionMatrix;
      in vec3 position,instanceColor; in mat4 instanceMatrix; out vec3 paint;
      void main(){paint=instanceColor;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`;
    mat.fragmentShader = mat.fragmentShader
      .replace("void main()", "in mediump vec3 paint;\nvoid main()")
      .replace("SV_Target0 = _Color;", "SV_Target0 = _Color * vec4(paint,1.);");
    const group = new T.InstancedMesh(geometry, mat, 35);
    const transform = new T.Matrix4(),
      tint = new T.Color();
    for (let i = 0; i < 35; i++) {
      transform
        .makeScale(0.17, 0.17, 0.17)
        .setPosition(
          ((i % 7) - 3) * 0.34,
          0.16,
          (Math.floor(i / 7) - 2) * 0.34,
        );
      group.setMatrixAt(i, transform);
      group.setColorAt(i, tint.setHSL((i * 0.125 + 0.04) % 1, 0.53, 0.48));
    }
    subject = group;
  }
  if (program.name === "energyBallBack" || program.name === "energyBallCenter")
    prepareOrb(mat, program.name);
  let passMaterial: T.ShaderMaterial | null = null;
  if (inspectorPasses) {
    passMaterial = await createUnityShaderMaterial(descriptor, maps, 1);
    if (passMaterial) {
      const normalShader = mat.fragmentShader,
        testShader = passMaterial.fragmentShader;
      Object.assign(mat.uniforms, passMaterial.uniforms);
      mat.userData.previewPass = (value: number) => {
        mat.fragmentShader = value ? testShader : normalShader;
        mat.needsUpdate = true;
      };
      // The custom LightMode is an explicit red-channel draw, next to the standard forward material.
      const test = new T.Mesh(geometry, passMaterial);
      test.position.x = 1.8;
      subject.position.x = -0.9;
      subject.add(test);
    }
  }
  if (mat.uniforms.atlasData_GrassInfoBuffer) {
    const blades = 168,
      records = new Float32Array(blades * 20);
    const inst = new T.InstancedMesh(geometry, mat, blades);
    inst.frustumCulled = false;
    const transform = new T.Matrix4();
    for (let i = 0; i < blades; i++) {
      const theta = i * 2.39996,
        r = Math.sqrt((i + 0.5) / blades) * 0.92;
      transform
        .makeRotationY(theta)
        .setPosition(r * Math.cos(theta), 0.32, -r * Math.sin(theta));
      inst.setMatrixAt(i, transform);
      records.set(transform.elements, i * 20);
      records[i * 20 + 16] = records[i * 20 + 17] = 1;
    }
    if (mat.uniforms._GrassQuadSize)
      mat.uniforms._GrassQuadSize.value = new Float32Array([0.38, 0.52]);
    bindUnityBuffer(mat, "_GrassInfoBuffer", records, 20);
    subject = inst;
  }
  let comparison: T.ShaderMaterial | null = null;
  if (conversion) {
    comparison = await createUnityShaderMaterial(descriptor, maps);
    if (comparison) {
      const sourcePanel = new T.Mesh(geometry, comparison);
      sourcePanel.position.x = -1.72;
      subject.position.x = 0.86;
      subject.add(sourcePanel);
    }
    if (mat.uniforms._ColorSpace) {
      mat.uniforms._ColorSpace.value = 1;
      mat.userData.studioProperty("_ColorSpace", 1);
    }
  }
  let reader: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial> | undefined;
  if (program.name === "MaskCard") {
    // MaskCard writes no colors by design. A subsequent equal-test draw reveals its stencil footprint.
    const slot = descriptor.textures?.find((s) => s.name === "_MainTex");
    const face = new T.MeshBasicMaterial({
      map: slot ? maps.get(slot.id) : null,
      color: 0xffdda5,
      stencilWrite: true,
      stencilWriteMask: 0,
      stencilRef: 1,
      stencilFunc: T.EqualStencilFunc,
      depthTest: false,
      depthWrite: false,
      side: T.DoubleSide,
    });
    reader = new T.Mesh(new T.PlaneGeometry(1.86, 1.86), face);
    reader.renderOrder = 102;
    subject.renderOrder = 101;
    subject.add(reader);
    mat.userData.stencilLesson = true;
  }
  let writer: T.Mesh<T.CircleGeometry, T.MeshBasicMaterial> | undefined;
  if (program.name === "MaskObject") {
    // Its authored Equal test needs a preceding writer. Leave part of the
    // sphere outside the card so its stencil boundary is visible on entry.
    const face = new T.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, depthTest: false, side: T.DoubleSide,
      stencilWrite: true, stencilRef: 1, stencilFunc: T.AlwaysStencilFunc, stencilZPass: T.ReplaceStencilOp,
    });
    writer = new T.Mesh(new T.CircleGeometry(.78, 6), face);
    writer.position.x = -.2;
    writer.renderOrder = -1;
    subject.add(writer);
    mat.userData.stencilLesson = true;
  }
  let obstacle: T.Mesh<T.BoxGeometry, T.MeshStandardMaterial> | undefined;
  if (/^FastVolumeLight(?:-(ObjectSpace|WorldSpace))?$/.test(program.name)) {
    if (program.name === "FastVolumeLight" && mat.uniforms._TYPE) {
      mat.uniforms._TYPE.value = 1;
      mat.userData.studioProperty("_TYPE", 1);
    }
    obstacle = new T.Mesh(
      new T.BoxGeometry(0.34, 1.05, 0.44),
      new T.MeshStandardMaterial({ color: 0x798891, roughness: 0.61 }),
    );
    obstacle.position.set(0.42, -0.08, 0.35);
    subject.add(obstacle);
  }
  // The Greater depth pass only becomes visible behind an opaque prop.
  // Keep the ordinary base pass for the uncovered part of the sample.
  let occlusion: T.Mesh | undefined;
  if (program.name === "XRay") {
    passMaterial = await createUnityShaderMaterial(descriptor, maps, 1);
    if (!passMaterial) throw Error("XRay needs a textured surface pass");
    const opaque = new T.Mesh(geometry,passMaterial);
    subject.add(opaque);
    obstacle = new T.Mesh(new T.BoxGeometry(1.52,.84,.12),
      new T.MeshStandardMaterial({color:0x233248,roughness:.5}));
    obstacle.position.set(-.38,-.12,1.04);
    obstacle.rotation.set(0,.19,-.11);
    subject.add(obstacle);
    occlusion=obstacle;
    subject.renderOrder=2;
  }
  subject.name = program.name;
  const mountBrush =
    brushProgram ? drawingSurface(mat, subject) : undefined;
  return {
    subject,
    material: mat,
    source,
    image,
    maps,
    generatedMaps,
    mountBrush,
    occlusion,
    dispose() {
      subject.geometry.dispose();
      comparison?.dispose();
      passMaterial?.dispose();
      reader?.material.dispose();
      reader?.geometry.dispose();
      writer?.material.dispose();
      writer?.geometry.dispose();
      obstacle?.geometry.dispose();
      obstacle?.material.dispose();
      mat.dispose();
      owned.forEach((t) => t.dispose());
      if (subject instanceof T.InstancedMesh) subject.dispose();
    },
  };
}
