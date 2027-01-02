import * as T from "three";
import { previewCapsule } from "../../../website/catalog/preview-capsule";
import { attachQuinnOutline, quinnMaterial } from "../../instanced-grass/src/quinn-npr";
import { ease } from "../../tide-cut/src/motion";
import { barrel, radius, targetCenter, type Contact } from "./impact";
import { fracture } from "./fracture";
import { bakeFlight, release } from "./flight";
import { fissures, makeSeamFire } from "./combustion";
import { count, latchFrame } from "./pose";

// A single shallow line records the first cut. The shell is still one
// opaque mesh; no fracture surfaces, embers or pieces are visible yet.
function scoredShell(contact: Contact) {
  const age = { value: -1 };
  const material = quinnMaterial({
    uniforms: {
      incisionAge: age,
      entryPoint: { value: contact.point.clone().sub(targetCenter) },
      slashNormal: {
        value: new T.Vector3(0.56 * contact.direction.y, -2.5 * contact.direction.x, -0.32).normalize(),
      },
    },
    vertexDeclarations: "varying vec3 localPoint;\n",
    vertex: "localPoint = position;",
    declarations: "uniform float incisionAge; uniform vec3 entryPoint, slashNormal; varying vec3 localPoint;",
    fragment: /* glsl */ `
      vec3 rel=localPoint-entryPoint;
      float d=dot(rel,slashNormal);
      float aa=max(.0003,fwidth(d)*.55);
      float reveal=smoothstep(0.,.7,incisionAge-length(rel)*1.6);
      float narrow=1.-smoothstep(.20,.34,abs(rel.y-.166));
      float seam=1.-smoothstep(.0045-aa,.0045+aa,abs(d));
      outgoingLight*=1.-.79*seam*narrow*reveal;
    `,
  });
  return { age, material };
}

function fragments(source: T.BufferGeometry, contact: Contact, contours: T.Texture) {
  const local = contact.point.clone().sub(targetCenter);
  const shards = fracture(source, local);
  const skin = fissures(local, Math.max(...shards.map((s) => s.planes.length)));
  const edges = makeSeamFire(shards, local, contours);
  const flight = bakeFlight(shards, targetCenter, contact.direction);
  const parts = shards.map((piece, i) => {
    const mesh = new T.Mesh(piece.geometry, skin.surface(piece));
    mesh.name = "Capsule fragment " + (i + 1);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
  const outlines = parts.map((mesh) => attachQuinnOutline(mesh));
  const group = new T.Group();
  group.name = "Shattered target";
  group.add(...parts, edges.mesh);
  return {
    group,
    draw(age: number, flames: boolean, curl: number) {
      // Start the ignition right at the latch. Motion, burn and cleanup
      // all use absolute offsets from this same pose, including on seeks.
      const burn = age * 1.48 + 1.8;
      const flightAge = age * 1.34;
      const heat = flames ? 1 - ease(18, 38, age) : 0;
      skin.draw(burn, heat);
      for (let i = 0; i < parts.length; i++) {
        const mesh = parts[i];
        const start = 30 + ((i * 7) % 6);
        const scale = 1 - ease(start, start + 7, age);
        mesh.visible = scale > 0.001;
        flight(i, flightAge, mesh, scale, edges.velocities[i]);
        mesh.updateMatrix();
        outlines[i].visible = flightAge > release;
      }
      edges.draw(burn, heat, curl, parts);
    },
    dispose() {
      for (const part of parts) {
        part.geometry.dispose();
        part.material.dispose();
      }
      for (const ink of outlines) ink.material.dispose();
      edges.dispose();
    },
  };
}

export function makeTarget(contact: Contact | undefined, contours: T.Texture) {
  const root = new T.Group();
  root.name = "Rising cut target";
  const score = contact && scoredShell(contact);
  const shell = new T.Mesh(previewCapsule(radius, barrel), score?.material ?? quinnMaterial());
  shell.name = "White practice target";
  shell.castShadow = shell.receiveShadow = true;
  shell.position.copy(targetCenter);
  shell.material.color.setHex(0xffffff);
  const outline = attachQuinnOutline(shell);
  root.add(shell);
  const broken = contact && fragments(shell.geometry, contact, contours);
  if (broken) root.add(broken.group);
  return {
    root,
    draw(pose: number, shown: boolean, flames: boolean, curl: number) {
      root.visible = shown;
      if (!shown || !contact || !broken || !score) return;
      const cut = pose - contact.frame;
      const age = pose - latchFrame;
      const intact = age < 0 ? 1 : ease(count - 10, count - 1, pose);
      score.age.value = age < 0 ? cut : -1;
      shell.visible = intact > 0.001;
      shell.scale.setScalar(intact);
      const lean = 0.079 * ease(0, 2.3, cut) * (1 - ease(2.3, 11, cut));
      shell.rotation.z = lean;
      shell.position.x = targetCenter.x - Math.sin(lean) * barrel * 0.5;
      shell.position.y = (radius + Math.cos(lean) * barrel * 0.5) * intact;
      broken.group.visible = age >= 0 && age < 42;
      if (broken.group.visible) broken.draw(age, flames, curl);
    },
    dispose() {
      root.removeFromParent();
      shell.geometry.dispose();
      shell.material.dispose();
      outline.material.dispose();
      broken?.dispose();
    },
  };
}
