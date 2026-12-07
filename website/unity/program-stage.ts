import * as T from "three";
import { drawingSurface } from "./draw-texture";
import { bindUnityBuffer, createUnityShaderMaterial } from "./shaders";
import { isUvProgram } from "./uv-program";
import { sampleGeometry } from "./study-stage";
import type { UnityMaterial } from "../unity-assets/types";
import type { SceneResources } from "./viewer";
import type { Program } from "./index-types";
import { imageDefaults } from "./program-image-sequence";

// Geometry writers, stencil readers, and accumulated simulation passes need their companion draws.
export function needsScene(program: Program) {
  if (isUvProgram(program.name)) return false;
  if (/^(SeparableBlur|GlassWithoutGrab)$/.test(program.name)) return false;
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

export function sampleTexture(slot: string, source: string) {
  const w = 128,
    pixels = new Uint8Array(w * w * 4);
  const calibration = /ConvertColorSpace/i.test(source);
  const grass = /Grass/i.test(source) && /MainTex/i.test(slot);
  const ramp = /ramp|gradient|lookup/i.test(slot);
  const normal = /norm|bump/i.test(slot);
  const metallic =
    /metal|spec|smooth|gloss|rough|occ|height|thickness|warp|disp|sdf|noise|mask/i.test(
      slot,
    );
  const matcap = /matcap|capture/i.test(slot);
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w,
        v = (y + 0.5) / w,
        a = u * Math.PI * 2,
        b = v * Math.PI * 2;
      const field =
        0.5 +
        0.24 * Math.sin(a * 2 + Math.sin(b * 3)) +
        0.16 * Math.cos(b * 3 - a) +
        0.09 * Math.sin(a * 6 + b * 4) +
        0.04 * Math.cos(a * 12 - b * 15);
      const cell = (Math.floor(u * 8) + Math.floor(v * 8)) % 2;
      const at = (y * w + x) * 4;
      let c: number[];
      if (/MaskEffect3/i.test(source) && slot === "_MaskTex") {
      const x=(u-.5)*1.67,y=(v-.5)*2.08;
      const edge=Math.hypot(x,y)-(.67+.095*Math.cos(Math.atan2(y,x)*5));
      c=[1,1,1,1-T.MathUtils.smoothstep(edge,-.035,.035)];
    } else if (calibration) {
        const ramp = 0.018 + 0.91 * (Math.floor(u * 12) / 11);
        c =
          v < 0.4
            ? [ramp, ramp, ramp, 1]
            : v < 0.6
              ? [ramp, 0.11, 0.07, 1]
              : v < 0.8
                ? [0.06, ramp, 0.15, 1]
                : [0.09, 0.18, ramp, 1];
      } else if (grass) {
        const bladeX = Math.abs(u - (0.5 + 0.21 * v * v));
        c = [
          0.1 + 0.3 * v,
          0.27 + 0.49 * v,
          0.085 + 0.13 * v,
          bladeX < 0.15 * (1 - v) + 0.008 ? 1 : 0,
        ];
      } else if (normal)
        c = [
          0.5 + 0.26 * Math.cos(a * 3 + b),
          0.5 + 0.25 * Math.sin(b * 2 - a),
          0.92,
          1,
        ];
      else if (ramp) c = [0.14 + 0.85 * u, 0.19 + 0.63 * u, 0.25 + 0.38 * u, 1];
      else if (matcap) {
        const spec = Math.exp(-32 * ((u - 0.34) ** 2 + (v - 0.7) ** 2)),
          edge = Math.max(0, 1 - 1.8 * Math.hypot(u - 0.5, v - 0.5));
        c = [
          0.12 + 0.45 * edge + spec,
          0.18 + 0.48 * edge + spec,
          0.3 + 0.47 * edge + spec,
          1,
        ];
      } else if (metallic) c = [field, field, field, 1];
      else
        c = cell
          ? [0.57 + 0.21 * field, 0.32 + 0.2 * field, 0.18 + 0.16 * v, 1]
          : [0.12 + 0.15 * u, 0.28 + 0.2 * field, 0.37 + 0.19 * field, 1];
      for (let i = 0; i < 4; i++)
        pixels[at + i] = Math.round(T.MathUtils.clamp(c[i], 0, 1) * 255);
    }
  const t = new T.DataTexture(pixels, w, w);
  t.name = "Studio sample " + slot;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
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
  imageDefaults(program.name, mat);
  const image = isImagePass(program);
  let geometry: T.BufferGeometry | undefined;
  if (!image && resources && program.name !== "DrawTexture") {
    resources.scene.traverse((obj) => {
      if (
        geometry ||
        !(obj instanceof T.Mesh) ||
        Array.isArray(obj.material) ||
        obj.material.userData.unity?.id !== source?.id
      )
        return;
      const g = obj.geometry;
      if (g.getAttribute("position")?.count >= 3) geometry = g.clone();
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
  if (program.name === "MaskCard") geometry = new T.CircleGeometry(0.72, 6);
  geometry ??=
    program.name === "DrawTexture"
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
  if (program.name === "energyBallBack") {
    // _Area=1 is the intentional fully transparent end of this simplex-noise mask.
    mat.uniforms._Area.value = 0.27;
    mat.uniforms._Color.value = new Float32Array([0.14, 0.62, 1, 1]);
  }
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
  subject.name = program.name;
  const mountBrush =
    program.name === "DrawTexture" ? drawingSurface(mat, subject) : undefined;
  return {
    subject,
    material: mat,
    source,
    image,
    maps,
    generatedMaps: owned.length,
    mountBrush,
    dispose() {
      subject.geometry.dispose();
      comparison?.dispose();
      passMaterial?.dispose();
      reader?.material.dispose();
      reader?.geometry.dispose();
      obstacle?.geometry.dispose();
      obstacle?.material.dispose();
      mat.dispose();
      owned.forEach((t) => t.dispose());
      if (subject instanceof T.InstancedMesh) subject.dispose();
    },
  };
}
