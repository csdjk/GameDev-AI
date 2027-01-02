import * as T from "three";
import { isQuinnTextured, observeQuinnStyle, plainOutline, quinnPreset, trackQuinnMaterial } from "./quinn-style.ts";

export type QuinnMaps = readonly { map: T.Texture; normalMap: T.Texture; roughnessMap: T.Texture }[];

// Each source material has its own vertices, even on the seams. Preserve
// the GLB's UVs and triangle order when using a single draw for both slots.
export function markQuinnSlots(geometry: T.BufferGeometry) {
  if (geometry.hasAttribute("quinnSlot")) return;
  const index = geometry.index;
  if (index?.count !== 38994) throw Error("Unexpected Quinn LOD");
  const slot = new Float32Array(geometry.getAttribute("position").count);
  for (let i = 15777; i < index.count; i++) slot[index.getX(i)] = 1;
  geometry.setAttribute("quinnSlot", new T.BufferAttribute(slot, 1));
}

export const quinnMapGLSL = /* glsl */ `
  uniform bool quinnTextured;
  uniform sampler2D quinnColor0, quinnColor1, quinnNormal0, quinnNormal1, quinnMSA0, quinnMSA1;
  void quinnInputs(vec2 coord, float slot, out vec3 albedo, out vec3 normalTS, out float gloss, out float ao) {
    vec2 smoothAO;
    if (slot < .5) {
      albedo = texture(quinnColor0, coord).rgb;
      normalTS = texture(quinnNormal0, coord).xyz * 2. - 1.;
      smoothAO = texture(quinnMSA0, coord).gb;
    } else {
      albedo = texture(quinnColor1, coord).rgb;
      normalTS = texture(quinnNormal1, coord).xyz * 2. - 1.;
      smoothAO = texture(quinnMSA1, coord).gb;
    }
    normalTS.xy *= .84;
    gloss = mix(36., 84., smoothAO.x);
    ao = .15 + .85 * smoothAO.y;
  }
`;

export function bindQuinnUniforms(uniforms: Record<string, T.IUniform>, maps?: QuinnMaps) {
  const set = (name: string, value: T.Texture | boolean | null) => {
    if (uniforms[name]) uniforms[name].value = value;
    else uniforms[name] = { value };
  };
  // The uniform object may already be shared by several material passes.
  uniforms.quinnTextured ??= {
    get value() { return !!uniforms.quinnColor0.value && isQuinnTextured(); },
  };
  for (const i of [0, 1]) {
    set("quinnColor" + i, maps ? maps[i].map : null);
    set("quinnNormal" + i, maps ? maps[i].normalMap : null);
    set("quinnMSA" + i, maps ? maps[i].roughnessMap : null);
  }
}

const surfaces = new WeakMap<T.MeshStandardMaterial, QuinnMaps>();
export function bindQuinnMaterial(material: T.MeshStandardMaterial, maps?: QuinnMaps) {
  trackQuinnMaterial(material, !!maps);
  if (surfaces.get(material) === maps) return;
  if (maps) surfaces.set(material, maps);
  else surfaces.delete(material);
  // Enable Three's skinned tangent frame and UV transforms for the NPR pass.
  material.map = maps?.[0].map ?? null;
  material.normalMap = maps?.[0].normalMap ?? null;
  if (maps) material.color.setScalar(1);
  else material.color.setRGB(.94, .83, .76);
  material.needsUpdate = true;
}

// The original point-origin study feeds its half-Lambert and Blinn terms
// directly into these functions. Keep the derivatives outside discard edges.
export const quinnSteps = /* glsl */ `
  float quinnDiffuse(float light) {
    float aa = max(.015, .5 * fwidth(light));
    return .38 + .28 * smoothstep(.54-aa, .54+aa, light)
               + .29 * smoothstep(.80-aa, .80+aa, light);
  }
  float quinnSpecular(float gloss) {
    return .64 * smoothstep(.42, .55, gloss);
  }
`;

export const quinnLighting = quinnSteps + /* glsl */ `
  vec3 quinnSurface(vec3 n, vec3 l, vec3 v, vec3 albedo, float gloss, float shadow) {
    float diffuse = quinnDiffuse(clamp(dot(n,l)*.5+.5,0.,1.));
    float spec = quinnSpecular(pow(max(0.,dot(n,normalize(l+v))),gloss));
    // Preserve separation between the three bands through the skill stage's
    // filmic shoulder, without remapping the independent emissive lights.
    float band = mix(.38,diffuse,shadow);
    return albedo * band * (.50+.53*band) + vec3(.14*spec*shadow);
  }
  vec3 quinnBase(vec3 n, vec3 v, vec3 albedo, float gloss) {
    return quinnSurface(n,normalize(vec3(-.54,.75,.45)),v,albedo,gloss,1.);
  }
  vec3 quinnBase(vec3 n, vec3 v) {
    return quinnBase(n,v,vec3(.94,.83,.76),56.);
  }
`;

// Extra radiance is added after banding, in linear light. A moving blade
// must be able to illuminate both the lit and the shadowed side of the body.
export type QuinnLight = {
  uniforms: Record<string, T.IUniform>;
  declarations: string;
  fragment: string;
  // Optional vertex hook, run right after begin_vertex so it sees the mesh pose.
  vertexDeclarations?: string;
  vertex?: string;
};

export function quinnMaterial(skill?: QuinnLight) {
  const material = new T.MeshStandardMaterial({
    name: "Quinn", metalness: 0, roughness: .72, color: new T.Color(.94,.83,.76),
  });
  material.customProgramCacheKey = () => "quinn-npr:" + surfaces.has(material) + (skill?.declarations ?? "") +
    (skill?.fragment ?? "") + (skill?.vertexDeclarations ?? "") + (skill?.vertex ?? "");
  material.onBeforeCompile = shader => {
    if (skill) Object.assign(shader.uniforms, skill.uniforms);
    if (skill?.vertex) {
      shader.vertexShader = (skill.vertexDeclarations ?? "") + shader.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + skill.vertex);
    }
    const maps = surfaces.get(material);
    const split = !maps && !!material.map?.userData.quinnMap;
    if (maps || split) {
      shader.uniforms.quinnExposure = {
        get value() { return isQuinnTextured() ? quinnPreset.brightness : 1; },
      };
      shader.fragmentShader = "uniform float quinnExposure;\n" + shader.fragmentShader;
    }
    if (split) {
      // The roaming rig retains two native material groups, each with its
      // own texture bindings. Do not recompile or re-fetch when toggling.
      shader.uniforms.quinnTextured = { get value() { return isQuinnTextured(); } };
      shader.fragmentShader = "uniform bool quinnTextured;\n" + shader.fragmentShader
        .replace("#include <map_fragment>", `
          if (quinnTextured) {
            #include <map_fragment>
          } else diffuseColor.rgb *= vec3(.94,.83,.76);`)
        .replace("#include <normal_fragment_maps>", `
          if (quinnTextured) {
            #include <normal_fragment_maps>
          }`);
    }
    if (maps) {
      bindQuinnUniforms(shader.uniforms, maps);
      shader.vertexShader = "attribute float quinnSlot; varying float vQuinnSlot;\n" +
        shader.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\nvQuinnSlot = quinnSlot;");
      shader.fragmentShader = "varying float vQuinnSlot;\n" + quinnMapGLSL + shader.fragmentShader
        .replace("#include <map_fragment>", `
          vec3 armorColor, armorNormal = vec3(0.,0.,1.);
          float armorGloss, armorAO;
          if (quinnTextured) {
            quinnInputs(vMapUv, vQuinnSlot, armorColor, armorNormal, armorGloss, armorAO);
          } else {
            armorColor = vec3(.94,.83,.76);
            armorGloss = 56.;
            armorAO = 1.;
          }
          diffuseColor.rgb *= armorColor;`)
        .replace("#include <normal_fragment_maps>", "if (quinnTextured) { normal = normalize(tbn * armorNormal); }");
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `
        #include <shadowmask_pars_fragment>
        ${quinnLighting}
        ${skill?.declarations ?? ""}
        void main() {`)
      .replace(/#include <lights_physical_fragment>[\s\S]*?#include <opaque_fragment>/, `
        vec3 key = normalize(vec3(-.54,.75,.45));
        vec3 tint = vec3(1.);
        #if NUM_DIR_LIGHTS > 0
          key = directionalLights[0].direction;
          tint = mix(vec3(.90),min(vec3(1.4),directionalLights[0].color),.28);
        #endif
        float gloss = ${maps ? "armorGloss" : "56."}, cavity = ${maps ? "armorAO" : "1."};
        #ifdef USE_ROUGHNESSMAP
          if (quinnTextured) {
            vec2 smoothAO = texture2D(roughnessMap,vRoughnessMapUv).gb;
            gloss = mix(36.,84.,smoothAO.x);
            cavity = .15 + .85*smoothAO.y;
          }
        #endif
        vec3 eye = normalize(vViewPosition);
        vec3 outgoingLight = quinnSurface(normal, key, eye, diffuseColor.rgb, gloss, getShadowMask()) * tint * cavity;
        ${maps || split ? "outgoingLight *= quinnExposure;" : ""}
        outgoingLight += totalEmissiveRadiance;
        ${skill?.fragment ?? ""}
        #include <opaque_fragment>`);
  };
  return material;
}

export type QuinnCast = {
  animations: T.AnimationClip[];
  instantiate(light?: QuinnLight): { actor: T.Object3D; dispose(): void };
};

export function palmLight(palm: T.Vector3, tint: T.Color, power: T.IUniform<number>): QuinnLight {
  return {
    uniforms: { palm: { value: palm }, pulseTint: { value: tint }, flash: power },
    declarations: "uniform vec3 palm, pulseTint; uniform float flash;",
    fragment: `
      vec3 delta = (viewMatrix*vec4(palm,1.)).xyz+vViewPosition;
      float lit = max(0.,dot(normal,normalize(delta)));
      outgoingLight += pulseTint*(lit+.08)*flash/(1.+6.*dot(delta,delta));
    `,
  };
}

// Average only coincident vertices. The surface keeps its sharp panel normals.
// A CPU-sampled subject refreshes these groups after each pose. A GPU-skinned
// subject only needs one pass in bind space, before the vertex shader skins it.
export function outlineNormals(geometry: T.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal") as T.BufferAttribute;
  const groups = new Map<string, number[]>();
  for (let i=0; i<position.count; i++) {
    const key = position.getX(i) + "," + position.getY(i) + "," + position.getZ(i);
    const group = groups.get(key);
    if (group) group.push(i);
    else groups.set(key, [i]);
  }
  const seams = [...groups.values()].filter(group => group.length > 1);
  const smooth = new T.BufferAttribute(new Float32Array(normal.count * 3), 3);
  if (normal.usage === T.DynamicDrawUsage) smooth.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("outlineNormal", smooth);
  const sum = new T.Vector3(), n = new T.Vector3();
  let version = -1;
  return () => {
    if (version === normal.version) return;
    version = normal.version;
    if (normal.array instanceof Float32Array && !("isInterleavedBufferAttribute" in normal))
      smooth.array.set(normal.array);
    else for (let i=0; i<normal.count; ++i) smooth.setXYZ(i,normal.getX(i),normal.getY(i),normal.getZ(i));
    for (const seam of seams) {
      sum.set(0,0,0);
      for (const i of seam) sum.add(n.fromBufferAttribute(normal,i));
      if (sum.lengthSq() < 1e-8) continue;
      sum.normalize();
      for (const i of seam) smooth.setXYZ(i,sum.x,sum.y,sum.z);
    }
    smooth.needsUpdate = true;
  };
}

export const outlineProjection = /* glsl */ `
  vec4 quinnOutline(vec3 pos, vec3 axis, float width, float height) {
    vec4 view = modelViewMatrix * vec4(pos,1.);
    vec3 n = normalize(normalMatrix * axis);
    float w = (projectionMatrix * view).w;
    float expansion = 2. * width * w / (projectionMatrix[1][1] * height);
    view.xyz += vec3(n.xy,-abs(n.z)) * expansion;
    return projectionMatrix * view;
  }
`;

export function quinnOutlineMaterial(mask?: {
  uniforms?: Record<string,T.IUniform>;
  vertex?: string;
  fragment: string;
}) {
  const material = new T.ShaderMaterial({
    name: "Quinn silhouette", side: T.BackSide, toneMapped: false,
    uniforms: {
      ...mask?.uniforms, outlineWidth: { value: plainOutline.outlineWidth },
      outlineColor: { value: new T.Color(plainOutline.outlineColor) }, viewportSize: { value: new T.Vector2() },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 outlineNormal;
      uniform vec2 viewportSize;
      uniform float outlineWidth;
      ${outlineProjection}
      ${mask?.vertex ?? ""}
      void main() {
        ${mask?.vertex ? "maskVertex();" : ""}
        vec3 objectNormal = outlineNormal;
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        gl_Position = quinnOutline(transformed,objectNormal,outlineWidth,viewportSize.y);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 outlineColor;
      ${mask?.fragment ?? ""}
      void main() {
        ${mask ? "maskFragment();" : ""}
        gl_FragColor = vec4(outlineColor,1.);
        #include <colorspace_fragment>
      }`,
  });
  material.onBeforeRender = renderer => { renderer.getSize(material.uniforms.viewportSize.value); };
  return material;
}

export function followQuinnOutline(ink: T.ShaderMaterial, hasMaps: () => boolean) {
  const sync = () => {
    const style = hasMaps() && isQuinnTextured() ? quinnPreset : plainOutline;
    ink.uniforms.outlineWidth.value = style.outlineWidth;
    ink.uniforms.outlineColor.value.set(style.outlineColor);
  };
  const stop = observeQuinnStyle(sync);
  ink.addEventListener("dispose", stop);
  return sync;
}

export function attachQuinnOutline(mesh: T.Mesh, mask?: Parameters<typeof quinnOutlineMaterial>[0]) {
  if (!mesh.geometry.hasAttribute("outlineNormal")) outlineNormals(mesh.geometry)();
  const ink = quinnOutlineMaterial(mask);
  followQuinnOutline(ink, () => [mesh.material].flat().some(m => (m as T.MeshStandardMaterial).map?.userData.quinnMap));
  const hull = mesh instanceof T.SkinnedMesh
    ? new T.SkinnedMesh(mesh.geometry,ink) : new T.Mesh(mesh.geometry,ink);
  if (hull instanceof T.SkinnedMesh && mesh instanceof T.SkinnedMesh) {
    hull.bindMode = mesh.bindMode;
    hull.bind(mesh.skeleton, mesh.bindMatrix);
  }
  hull.name = ink.name;
  hull.layers.mask = mesh.layers.mask;
  hull.userData.quinnOutline = true;
  hull.frustumCulled = false;
  hull.renderOrder = mesh.renderOrder + 1;
  mesh.add(hull);
  return hull;
}
