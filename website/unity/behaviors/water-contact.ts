import * as T from "three";
import { bindCanvasTap } from "../../ui/canvas-tap";
import { waterContactField, waterImpulses } from "../../water-impulses";
import { meshFor } from "./source-runtime";
import type { UnityBehavior, UnityBehaviorContext } from "./types";

// These two particle shaders receive a varying lifetime from Unity's emitter.
// Standalone material inspectors have one fixed mesh, so supply that phase here.
function standaloneRing(ctx: UnityBehaviorContext, surface: T.Mesh, material: T.RawShaderMaterial): UnityBehavior {
  // With no companion .mat selected, ShaderLab defaults all three to zero.
  // Supply a visible stroke; the inspector can still edit every native property.
  const { _RingRange, _RingWidth, _RingSmoothness } = material.uniforms;
  if (_RingRange.value === 0 && _RingWidth.value === 0 && _RingSmoothness.value === 0) {
    _RingRange.value = .7;
    _RingWidth.value = .025;
    _RingSmoothness.value = .025;
  }
  const center = { value: new T.Vector2(.5, .5) };
  const phase = { value: .32 };
  material.uniforms.contactCenter = center;
  material.uniforms.contactPhase = phase;
  const original = material.fragmentShader;
  const start = original.indexOf("void main()");
  const uvName = surface.name === "WaterRing" ? "vs_TEXCOORD0" : "vs_TEXCOORD1";
  const coordinates = new RegExp("\\b" + uvName + "\\b(?!\\.)", "g");
  const body = original.slice(start)
    // Unity subtracts 0.5 from all four UV components before taking a length.
    // The standalone sample has only XY, so provide neutral ZW at the center.
    .replace(coordinates, "vec4(" + uvName + ".xy - contactCenter + .5, .5, .5)")
    .replace(/\b_RingRange\b/g, "(_RingRange * contactPhase)");
  material.fragmentShader = original.slice(0, start)
    + "uniform vec2 contactCenter;\nuniform float contactPhase;\n" + body;
  material.needsUpdate = true;
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  let time = 0, lastHit = -.6;
  const release = bindCanvasTap(ctx.element, point => {
    ray.setFromCamera(ndc.set(point.x * 2 - 1, point.y * 2 - 1), ctx.camera);
    const uv = ray.intersectObject(surface, false)[0]?.uv;
    if (!uv) return;
    center.value.copy(uv);
    lastHit = time;
    phase.value = .055;
  });
  return {
    implemented: ["Water ring emitter"],
    interactionHint: { zh: "点按表面，从此处重新扩散波环", en: "Tap the surface to restart the ring here" },
    update(t) {
      time = t;
      phase.value = .055 + .94 * (((t - lastHit) % 2.2) / 2.2);
    },
    dispose() {
      release();
      material.fragmentShader = original;
      delete material.uniforms.contactCenter;
      delete material.uniforms.contactPhase;
      material.needsUpdate = true;
    },
  };
}

export function installWaterContact(ctx: UnityBehaviorContext): UnityBehavior | null {
  const subjectName = ctx.sourcePath.split("/").pop()?.replace(/\.shader$/, "") ?? "";
  const surface = meshFor(ctx, "water") ?? meshFor(ctx, subjectName);
  const material = surface && (Array.isArray(surface.material) ? surface.material[0] : surface.material);
  if (!surface || !(material instanceof T.RawShaderMaterial)) return null;
  if (/^WaterRing2?$/.test(surface.name)) return standaloneRing(ctx, surface, material);
  if (!material.uniforms._NormalTex) return null;
  // The bare shader's default ring strength is zero; give a standalone study
  // a working initial value, as the authored pool .mat does.
  if (!ctx.manifest && material.uniforms._RingPower?.value === 0) material.uniforms._RingPower.value = 1.5;

  // The original water samples two scrolling normals before its GrabPass refraction
  // and reflection calculations. Apply the contact gradient at the unscrolled UV so
  // the waves stay attached to the surface as the user orbits.
  const impulses = waterImpulses();
  const clock = { value: 0 };
  const originalVertex = material.vertexShader;
  const originalFragment = material.fragmentShader;
  material.uniforms.contactPoints = impulses.uniform;
  material.uniforms.contactTime = clock;
  material.vertexShader = originalVertex.replace(/void main\(\)\s*\{/, `out highp vec2 contactUV;
    void main() { contactUV = uv;`);
  material.fragmentShader = originalFragment
    .replaceAll("texture(_NormalTex,", "sampleContactNormal(_NormalTex,")
    .replace(/void main\(\)\s*\{/, `
in highp vec2 contactUV;
uniform highp float contactTime;
${waterContactField}
vec3 contact;
vec4 sampleContactNormal(sampler2D normalMap, vec2 uv) {
  vec4 base = texture(normalMap, uv);
  if (dot(contact.xy, contact.xy) < 1.e-8) return base;
  vec2 xy = vec2(base.r * base.a, base.g);
  return vec4(clamp(xy + .48 * contact.xy, .005, .995), base.b, 1.);
}
void main() { contact = contactField(contactUV, contactTime) * ${material.uniforms._RingPower ? "clamp(_RingPower, 0., 2.)" : "1."};`)
    .replace(/return;\s*}\s*$/, `
  SV_Target0.rgb = SV_Target0.rgb * (1. + .18 * contact.z)
    + vec3(.08, .13, .14) * max(0., contact.z);
  return;
}`);
  material.userData.waterContacts = true;
  material.needsUpdate = true;

  const props = new Map<T.Object3D, { rest: number; radius: number; hit: number }>();
  const targets: T.Mesh[] = [];
  ctx.scene.traverseVisible(object => {
    if (!(object instanceof T.Mesh) || (object !== surface && !object.userData.unity?.mesh)) return;
    targets.push(object);
    if (object.name !== "Sphere" && object.name !== "Cube") return;
    const height = new T.Box3().setFromObject(object).getSize(new T.Vector3()).y;
    props.set(object, { rest: object.position.y, radius: height / 2, hit: -10 });
  });
  const ray = new T.Raycaster(), pointer = new T.Vector2(), center = new T.Vector3();
  const down = new T.Vector3(0, -1, 0);
  const release = bindCanvasTap(ctx.element, point => {
    ctx.scene.updateMatrixWorld();
    ctx.camera.updateMatrixWorld();
    ray.layers.mask = ctx.camera.layers.mask;
    ray.setFromCamera(pointer.set(point.x * 2 - 1, point.y * 2 - 1), ctx.camera);
    const closest = ray.intersectObjects(targets, false)[0];
    if (!closest) return;
    const prop = props.get(closest.object);
    let uv = closest.uv;
    if (prop) {
      closest.object.getWorldPosition(center);
      center.y = surface.getWorldPosition(new T.Vector3()).y + 2 * prop.radius + 1;
      ray.set(center, down);
      uv = ray.intersectObject(surface, false)[0]?.uv;
      prop.hit = clock.value;
    } else if (closest.object !== surface) return;
    if (uv) impulses.add(uv.x, uv.y, clock.value, prop ? 1.2 : 1);
  });
  return {
    implemented: ["Water contact ripples"],
    interactionHint: props.size ? {
      zh: "点按水面激起涟漪，点按球体或方块让它上下浮动",
      en: "Tap the water to make ripples, or tap a ball or block to make it bob",
    } : { zh: "点按水面激起涟漪", en: "Tap the water to make ripples" },
    update(time) {
      clock.value = time;
      for (const [object, prop] of props) {
        const age = time - prop.hit;
        const bob = age >= 0 && age < 1.3 ? -Math.sin(12 * age) * Math.exp(-3.6 * age) : 0;
        const parentScale = object.parent?.scale.y ?? 1;
        object.position.y = prop.rest + prop.radius * .75 * bob / (Math.abs(parentScale) || 1);
      }
    },
    dispose() {
      release();
      for (const [object, prop] of props) object.position.y = prop.rest;
      material.vertexShader = originalVertex;
      material.fragmentShader = originalFragment;
      delete material.uniforms.contactTime;
      delete material.uniforms.contactPoints;
      delete material.userData.waterContacts;
      material.needsUpdate = true;
    },
  };
}
