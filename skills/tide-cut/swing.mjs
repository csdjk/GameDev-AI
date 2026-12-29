import * as T from "three";
import { runnerImport } from "vite";
import { fileURLToPath } from "node:url";

// Sample the same guard pivot as the live shot. Keep the default bind
// transform neutral so the sword can also be inspected at rest.
export async function swing(name, metres) {
  const {
    module: { linkedPose, takeTime, fullPeriod },
  } = await runnerImport(
    fileURLToPath(new URL("./src/continuous.ts", import.meta.url)),
    { configFile: false },
  );
  const times = [],
    points = [],
    rotations = [],
    temp = new T.Group(),
    previous = new T.Quaternion();
  for (let i = 0; i <= Math.round(fullPeriod * 60); i++) {
    const t = i / 60;
    linkedPose(takeTime(t), temp);
    times.push(t);
    points.push(...temp.position.multiplyScalar(metres).toArray());
    const q = temp.quaternion;
    // Keep adjacent samples on one hemisphere for importers that
    // interpolate the quaternion components directly.
    if (i && q.dot(previous) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    previous.copy(q);
    rotations.push(...q.toArray());
  }
  return new T.AnimationClip("Tide_Cut", fullPeriod, [
    new T.VectorKeyframeTrack(name + ".position", times, points),
    new T.QuaternionKeyframeTrack(name + ".quaternion", times, rotations),
  ]);
}

export function checkSwing(gltf, object, source) {
  const clip = gltf.animations[0];
  if (
    !clip.validate() ||
    clip.tracks.length !== 2 ||
    Math.abs(clip.duration - source.duration) > 1e-5
  )
    throw Error("Invalid glTF clip");
  const mixer = new T.AnimationMixer(gltf.scene);
  mixer.clipAction(clip).play();
  const position = new T.Vector3(),
    rotation = new T.Quaternion();
  for (let i = 0; i < source.tracks[0].times.length; i++) {
    mixer.setTime(source.tracks[0].times[i]);
    position.fromArray(source.tracks[0].values, i * 3);
    rotation.fromArray(source.tracks[1].values, i * 4).normalize();
    if (
      position.distanceTo(object.position) > 1e-5 ||
      rotation.angleTo(object.quaternion.clone().normalize()) > 1e-4
    )
      throw Error("Reimport drift at frame " + i);
  }
  console.log(
    clip.name,
    clip.duration.toFixed(2),
    "seconds",
    clip.tracks[0].times.length,
    "checked keys",
  );
  mixer.stopAllAction();
  mixer.uncacheRoot(gltf.scene);
}
