import * as T from "three";
import { overfall } from "./overfall";
import { lace } from "./lace";
import { castOff } from "./cast-off";
import { landfall } from "./landfall";
import { surge } from "./surge";
import { backwash } from "./backwash";
import { breakers } from "./breaker";
import {
  linkedPose,
  arcs,
  emissionTime,
  intoArc,
  arcRotation,
} from "./continuous";
import { handover } from "./handover";
import { pose, loopTime, ease } from "./motion";
import { currents, droplets } from "./currents";
import { crests } from "./crests";
import { makeSword } from "./sword";
import { defaults, water, wake, setControls } from "./torrent";

export function createSequence(scene: T.Scene, timed = false, studio = false) {
  const props = { ...defaults };
  const time = { value: 0 };
  const root = new T.Group(),
    sword = makeSword(time, !timed, studio),
    trail = water(),
    counter = backwash();
  const bend = { value: 0 };
  const river = surge(bend),
    loose = timed ? castOff() : undefined;
  const froth = crests(),
    impact = timed ? breakers() : undefined;
  const slam = timed ? landfall(froth.maps) : undefined;
  const caps = lace();
  const foamLine = overfall();
  const crossing = timed ? undefined : handover();
  if (crossing) root.add(crossing.group);
  const threads = currents(sword),
    spray = timed
      ? droplets(threads.runoff)
      : droplets([], emissionTime, crossing?.drops);
  const guide = new T.Group(),
    drain = { ...props };
  const history = (lag: number, previous: T.Group) =>
    linkedPose(time.value - lag, previous);
  const plane = new T.Group();
  if (!timed) {
    intoArc(plane.position);
    plane.quaternion.copy(arcRotation);
  }
  if (slam && impact && loose) root.add(slam.group, impact.group, loose.group);
  root.add(plane, sword, spray.mesh, spray.rings);
  plane.add(
    river.group,
    counter.mesh,
    trail.mesh,
    froth.group,
    froth.sweep,
    caps.group,
    foamLine.group,
    threads.group,
  );
  scene.add(root);
  function update(t: number) {
    time.value = t = loopTime(t);
    const phases = timed ? undefined : arcs(t);
    const first = (bend.value = phases?.first ?? t),
      second = phases?.second ?? t;
    const { a, sweep, width: solo } = pose(second, timed ? sword : guide);
    const width = timed ? solo : linkedPose(t, sword);
    const frame = wake(a, sweep, second, props, !timed);
    trail.draw(frame);

    // The outer water keeps going down the old course as the hand rises.
    // It drains into the lake while the new upstroke is already forming.
    const release = timed ? 0 : ease(4.456, 4.771, first);
    Object.assign(drain, props);
    drain.linger *= 1 - release;
    const fall = timed ? 0 : Math.max(0, first - 4.474);
    counter.mesh.position.y = river.group.position.y = -8.1 * fall * fall;
    counter.mesh.position.x = river.group.position.x = 3.97 * fall * fall;
    river.draw(first, drain);
    counter.draw(first, drain);
    loose?.draw(t, props);
    froth.draw(frame, first);
    caps.draw(t, props, phases);
    foamLine.draw(first, props, second);
    const charge = timed ? t : t < 2.84 ? first : t < 4.508 ? second : 0;
    threads.draw(frame, charge, timed ? undefined : history);
    crossing?.draw(t, props);
    spray.draw(frame, t);
    impact?.draw(t, props);
    slam?.draw(t, props);
    return width;
  }
  function dispose() {
    root.removeFromParent();
    froth.dispose();
    impact?.dispose();
    counter.dispose();
    slam?.dispose();
    river.dispose();
    threads.dispose();
    spray.dispose();
    const resources = new Set<T.Material | T.BufferGeometry>();
    root.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return;
      resources.add(obj.geometry);
      const materials = Array.isArray(obj.material)
        ? obj.material
        : [obj.material];
      for (const mat of materials) resources.add(mat);
    });
    for (const resource of resources) resource.dispose();
  }
  return {
    root,
    sweeps: [counter.mesh, trail.mesh],
    update,
    dispose,
    initTextures(gl: T.WebGLRenderer) {
      for (const texture of froth.maps) gl.initTexture(texture);
    },
    set: (patch: Partial<typeof props>) => setControls(props, patch),
  };
}
