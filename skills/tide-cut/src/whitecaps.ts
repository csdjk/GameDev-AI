import * as T from "three";
import { createCrest } from "../../water-strike/src/crest";
import { run, shore } from "../../water-strike/src/impact";
import { front, section, sweeps, type Blade } from "../../water-strike/src/currents";
import { paintFoam } from "./brush";
import type { tideFrame } from "./combo";
import { ease } from "./motion";
import type { Options } from "./torrent";

type Tide = ReturnType<typeof tideFrame>;
const V = T.Vector3;
export const contactFrame = sweeps[2].dissolve;

// The centre of the last cross section is the joint. Take its heading from
// the undisturbed arc so that individual ripples don't shake the face.
export function finishingCrest(blade: Blade) {
  const crest = createCrest(), head = crest.root, s = sweeps[2];
  const forward = new V(), up = new V(), side = new V(), behind = new V();
  const dive = new V(-.045, -.99, .135).normalize(), basis = new T.Matrix4();
  head.name = "Tide dragon";
  function aim(f: number, plunge: number, centre: T.Vector3) {
    const u = front(2, f);
    section(blade, 2, u, f, centre, up);
    section(blade, 2, u - .012, f, behind, side);
    forward.subVectors(centre, behind).normalize().lerp(dive, .68 * plunge).normalize();
    side.crossVectors(forward, up).normalize();
    up.crossVectors(side, forward);
    return basis.makeBasis(forward, up, side);
  }
  // Solve the point of contact once in the plane of the stroke. Seeking
  // directly into the spray must give the same result as a full run-up.
  const anchor = new V(), impact = new V();
  const muzzle = new V(1.19, .12, 0).applyMatrix4(aim(contactFrame, 1, anchor));
  function draw(f: number, tide: Tide) {
    impact.copy(anchor).addScaledVector(muzzle, tide.scale).setY(.052);
    const age = f <= s.dissolve
      ? .445 + (f - s.dissolve) * .036
      : .445 + .55 * (f - s.dissolve) / (tide.end - s.dissolve);
    head.visible = tide.rise > .001 && age < .79;
    if (!head.visible) return;
    head.quaternion.setFromRotationMatrix(aim(f, tide.plunge, head.position));
    tide.sample(0, .5, head.position);
    head.scale.setScalar(tide.rise * tide.scale);
    crest.update(age);
  }
  return { root: head, impact, draw, dispose: crest.dispose };
}

// Short runs of breaking foam ride the rolling surface. Their coordinates
// are measured back from its leading edge, independent of playback history.
export function whitecaps(impact: T.Vector3) {
  const root = new T.Group();
  const geometry = new T.PlaneGeometry(1, 1, 12, 6);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i) + .31;
    position.setXYZ(i, x, y - .42 * x * x, .23 * y * y);
  }
  const brushes = [0, 2].map(kind => {
    const material = new T.MeshBasicMaterial({
      map: paintFoam(kind), side: T.DoubleSide, alphaTest: .44,
      color: new T.Color(1.16, 1.34, 1.49),
    });
    const mesh = new T.InstancedMesh(geometry, material, 24);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    return mesh;
  });
  const dummy = new T.Object3D(), basis = new T.Matrix4();
  const along = new V(), high = new V(), side = new V(), q = new V();
  function begin() {
    for (const mesh of brushes) mesh.count = 0;
  }
  function draw(i: number, f: number, tide: Tide) {
    const { span, params, sample } = tide;
    const vertical = i === 2, age = f - sweeps[i].launch;
    const count = vertical ? 7 : 9;
    for (let j = 0; j < count; j++) {
      const phase = j * 4.73 + i * 2.1;
      const distance = (j + .62) * .57 + .09 * Math.sin(phase) - .014 * age;
      const k = distance / span;
      const weight = ease(vertical ? .48 : .12, vertical ? 1.05 : .54, distance)
        * (1 - ease(.69, .91, k)) * tide.power * (1 - ease(.21, .56, tide.release));
      if (weight < .01) continue;
      const roll = Math.sin(phase + age * .41);
      const curled = j % 3 === 2;
      const level = .92 + .052 * roll;
      sample(k, level, dummy.position);
      sample(k - .02, level, along).sub(sample(k + .02, level, q)).normalize();
      sample(k, 1, high).sub(sample(k, .45, q));
      if (!vertical) high.y += .72;
      side.crossVectors(along, high).normalize();
      high.crossVectors(side, along);
      dummy.quaternion.setFromRotationMatrix(basis.makeBasis(along, high, side));
      dummy.rotateZ(.12 * roll);
      const size = weight * (curled ? 1.6 : 1.15) * (.92 + .17 * Math.cos(phase));
      dummy.scale.set(size, size * params.foam * (.63 + .11 * roll), size);
      dummy.updateMatrix();
      const mesh = brushes[curled ? 0 : 1];
      mesh.setMatrixAt(mesh.count++, dummy.matrix);
    }
  }
  function end(f: number, params: Options) {
    // Comb the diagonal lift with a staggered line of hooked white crests.
    const lift = f - sweeps[2].launch;
    if (lift > 0 && lift < 24) {
      for (let j = 0; j < 10; j++) {
        const x = (j + .53) / 10, dt = lift - 3.2 * x;
        const amount = ease(0, 2.6, dt) * (1 - ease(7 + 3*x, 18 + 2*x, dt));
        if (amount < .005) continue;
        const size = (.94 + .78*x + .18*Math.sin(4.2*j)) * amount;
        dummy.position.copy(shore).addScaledVector(run, x);
        dummy.position.y += .08 * amount;
        dummy.rotation.set(-.18, .59 + .22*Math.sin(j*3.7), .14*Math.sin(j*3 + dt*.37), "YXZ");
        dummy.scale.set(size, size * params.foam * (.58 + .73*x), size);
        dummy.updateMatrix();
        const mesh = brushes[j % 4 === 2 ? 0 : 1];
        mesh.setMatrixAt(mesh.count++, dummy.matrix);
      }
    }
    // The lower jaw pushes a low fan out across the ground. Its roots stay
    // by the snout while the tall outer fingers peel off first.
    const age = f - contactFrame;
    if (age > 0 && age < 18) {
      for (let j = 0; j < 9; j++) {
        const a = j * 2.4, dt = age - j * .19;
        const hit = ease(0, 2 + j * .24, dt) * (1 - ease(4, 12 + j * .36, dt));
        if (hit < .001) continue;
        const reach = (1 - Math.exp(-dt * .21)) * (.74 + .1 * j) * Math.sqrt(params.spray);
        dummy.position.copy(impact);
        dummy.position.x += reach * Math.cos(a);
        dummy.position.z -= reach * Math.sin(a);
        dummy.position.y += .11 * hit;
        dummy.rotation.set(-.13, a, .05 + .17 * Math.sin(j * 4), "YXZ");
        dummy.scale.set((1.67 + reach) * hit, (2.05 - .14 * j) * params.foam * hit, hit);
        dummy.updateMatrix();
        const mesh = brushes[j % 4 ? 1 : 0];
        mesh.setMatrixAt(mesh.count++, dummy.matrix);
      }
    }
    for (const mesh of brushes) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
  }
  function dispose() {
    root.removeFromParent();
    geometry.dispose();
    for (const mesh of brushes) {
      mesh.material.map!.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
  }
  return { root, begin, draw, end, dispose };
}
