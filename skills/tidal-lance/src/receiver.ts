import * as T from "three";
import { previewCapsule, targetMarkings } from "../../../website/catalog/preview-capsule";

export const hitTime = 0.8;
export const contactHz = 30;
export const sprayDuration = 1.46;
export const radius = 0.345;
const length = 1.13;
const ease = T.MathUtils.smoothstep;
function pulse(t: number, a: number, b: number, c: number, d: number) {
  return ease(t, a, b) * (1 - ease(t, c, d));
}

// Rotate around the centre of the lower hemisphere: the round base stays
// tangent to the floor through the whole rocking motion.
function pose(t: number, base: T.Vector3, contact: T.Vector3) {
  const drive = pulse(t, 0.864, 1.22, 2.5, 3.17);
  const load = pulse(t, hitTime, 0.911, 2.35, 2.66);
  const snap = pulse(t, hitTime, 0.936, 0.965, 1.285);
  const echo = pulse(t, 1.565, 1.693, 1.71, 2.035);
  const spring = pulse(t, 2.37, 2.636, 2.64, 2.94);
  const angle =
    0.185 * load +
    0.399 * snap -
    0.092 * pulse(t, 1.13, 1.29, 1.3, 1.52) +
    0.249 * echo -
    0.172 * spring +
    0.047 * pulse(t, 2.78, 2.94, 2.96, 3.18);
  base.set(
    1.845 + 0.361 * drive + 0.107 * pulse(t, 1.62, 1.92, 2.52, 3.12),
    radius - 1,
    0,
  );
  // Transform a point on the cylindrical wall with the same rotation.
  // A small overlap keeps the surface sealed at grazing views.
  const s = Math.sin(angle),
    c = Math.cos(angle),
    h = 0.786,
    r = radius - 0.003;
  contact.set(base.x + h * s - r * c, base.y + h * c + r * s, 0);
  return angle;
}

export function createReceiver() {
  const geometry = previewCapsule(radius,length);
  geometry.translate(0, length / 2, 0);
  const tint = new T.Color();
  const wet = { value: 0 },
    flash = { value: 0 };
  const surface = new T.MeshStandardMaterial({
    color: 0xb33328,
    metalness: 0,
    roughness: 0.46,
  });
  const target = new T.Mesh(geometry, surface);
  const contact = new T.Vector3();
  // Shade the curved contact patch in the same space as the light. Keep a
  // soft key and rim for the standalone viewer which has no studio lights.
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.hitPoint = { value: contact };
    shader.uniforms.waterTint = { value: tint };
    shader.uniforms.wet = wet;
    shader.uniforms.flash = flash;
    shader.vertexShader="varying float targetY;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>",`#include <begin_vertex>
        targetY=position.y/${length};`);
    shader.fragmentShader =
      "varying float targetY; uniform vec3 hitPoint,waterTint; uniform float wet,flash;\n" +
      targetMarkings +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
        vec3 delta=(viewMatrix*vec4(hitPoint,1.)).xyz+vViewPosition;
        float dist=length(delta);
        float patchWet=wet*(1.-smoothstep(.12,.89,dist));
        float key=max(0.,dot(normal,normalize(vec3(-.6,.67,.4))));
        float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        float shine=max(0.,dot(reflect(-normalize(vViewPosition),normal),normalize(vec3(-.62,.61,.49))));
        roughnessFactor=mix(roughnessFactor,.12,patchWet);
        diffuseColor.rgb=markTarget(diffuseColor.rgb,targetY)*(1.-.25*patchWet);
        float wetRim=1.-smoothstep(.0,.036,abs(dist-.43*wet));
        totalEmissiveRadiance+=.38*waterTint*wetRim*patchWet;
        totalEmissiveRadiance+=diffuseColor.rgb*(.075+.39*key)
          +vec3(.25,.15,.11)*rim+vec3(.42)*pow(shine,78.)
          +waterTint*(flash*exp(-9.*dist*dist)+patchWet*(.08+.93*rim));
      `,
      );
  };
  // Freeze the emission point for each ballistic drop and its ripple.
  // Samples depend only on clip time, including after seeking backwards.
  const origins = Array.from(
    { length: Math.ceil(sprayDuration * contactHz) + 1 },
    (_, i) => {
      const start = new T.Vector3();
      pose(hitTime + i / contactHz, target.position, start);
      return start;
    },
  );
  return {
    target,
    contact,
    tint,
    origins,
    update(t: number) {
      target.rotation.z = -pose(t, target.position, contact);
      wet.value = pulse(t, hitTime, 0.959, 2.48, 3.18);
      flash.value =
        1.9 * pulse(t, hitTime, 0.832, 0.85, 1.01) +
        0.97 * pulse(t, 1.57, 1.63, 1.66, 1.83);
    },
    dispose() {
      target.removeFromParent();
      geometry.dispose();
      surface.dispose();
    },
  };
}
