import * as T from "three";
import { ease } from "../../tide-cut/src/motion";
import { vertexShader } from "./currents";
import type { createFighter } from "./fighter";
import type { WaterSettings } from "./index";
import { waterForms, type WaterForm } from "./forms";
import { bladeTrack, paths, type Track } from "./wave-paths";
import { breakingWater } from "./wave-sheets";
import { specialWater } from "./wave-accents";

// A chronological strip, sampled from the hilt and point of the real blade.
// Hold a luminous edge through a reversal without carrying an old pose into a seek.
function edgeFilm(track: Track, form: WaterForm, settings: WaterSettings) {
  const steps = 36,
    geo = new T.PlaneGeometry(1, 1, steps, 2);
  const points = geo.getAttribute("position") as T.BufferAttribute;
  points.setUsage(T.DynamicDrawUsage);
  const amount = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { amount },
    vertexShader,
    fragmentShader: `
      varying vec2 st;
      uniform float amount;
      void main(){
        float fade=st.x*st.x*amount;
        float hot=smoothstep(.78,.998,st.y);
        float glint=.11*exp(-12.*abs(.76-st.y));
        vec3 c=mix(vec3(.012,.36,.95),vec3(1.26,2.17,3.6),hot);
        gl_FragColor=vec4(c,fade*(.46*st.y+.29*hot+glint));
      }`,
    side: T.DoubleSide,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    forceSinglePass: true,
  });
  const mesh = new T.Mesh(geo, material),
    a = new T.Vector3(),
    b = new T.Vector3(),
    p = new T.Vector3();
  mesh.frustumCulled = false;
  const span = form === "calm" ? 0.84 : form === "thrust" || form === "curve" ? 1.08 : 1.97;
  function draw(f: number, light: number) {
    amount.value = light;
    mesh.visible = light > 0.005;
    if (!mesh.visible) return;
    for (let i = 0; i <= steps; i++) {
      const t = f - span * (1 - i / steps);
      track.at(t, "heel", a);
      track.at(t, "tip", b);
      for (let j = 0; j < 3; j++) {
        p.lerpVectors(a, b, 1 - j * 0.49);
        p.y += (j === 1 ? 0.09 : 0.02) * Math.sin((Math.PI * i) / steps) * settings.waveWidth;
        points.setXYZ(i + j * (steps + 1), p.x, Math.max(0.018, p.y), p.z);
      }
    }
    points.needsUpdate = true;
  }
  return { mesh, draw };
}

export function createFormWater(
  fighter: ReturnType<typeof createFighter>,
  power: T.IUniform<number>,
  settings: WaterSettings,
  form: WaterForm,
) {
  const track = bladeTrack(fighter, form);
  const waves = paths(form, track);
  const water = breakingWater(waves, track, settings, form === "rain" || form === "calm" ? form : "spray");
  const accents = specialWater(form, track, settings);
  const strip = edgeFilm(track, form, settings);
  const root = new T.Group();
  root.name = "Water · " + form;
  root.add(water.root, strip.mesh);
  if (accents) root.add(accents.root);
  const hits = waterForms[form].hits;
  return {
    root,
    track,
    draw(frame: number) {
      root.visible = settings.water;
      if (!settings.water) {
        power.value = 0;
        return;
      }
      const flurry = form === "calm",
        gentle = form === "rain";
      let edge = 0;
      for (const hit of hits) {
        if (form === "splash" && hit !== hits[hits.length - 1]) continue;
        edge = Math.max(
          edge,
          ease(hit - (flurry ? 3 : gentle ? 15 : 10), hit - 1, frame) *
            (1 - ease(hit + 2, hit + (flurry ? 5 : 10), frame)),
        );
      }
      const ready =
        ease(hits[0] - 17, hits[0] - 7, frame) *
        (1 - ease(hits[hits.length - 1], hits[hits.length - 1] + 13, frame));
      power.value = (gentle ? 0.95 : flurry ? 1.2 : 2.3) * edge + (flurry ? 0.33 : 0.76) * ready;
      water.draw(frame);
      strip.draw(frame, edge);
      accents?.draw(frame);
    },
    dispose() {
      root.removeFromParent();
      const geometry = new Set<T.BufferGeometry>(),
        materials = new Set<T.Material>();
      root.traverse(node => {
        if (!(node instanceof T.Mesh)) return;
        if (node instanceof T.InstancedMesh) node.dispose();
        geometry.add(node.geometry);
        for (const material of [node.material].flat()) materials.add(material);
      });
      for (const geo of geometry) geo.dispose();
      for (const material of materials) {
        if (material instanceof T.MeshBasicMaterial) material.map?.dispose();
        material.dispose();
      }
    },
  };
}
