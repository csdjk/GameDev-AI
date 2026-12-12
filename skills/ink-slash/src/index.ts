import * as T from "three";
import { brush, loadInk } from "./brush";
import { impactFan } from "./burst";
import { flightTrail } from "./flight";
import { ribbon } from "./ribbons";
import { particles, splash } from "./particles";
import {
  beats,
  contact,
  duration,
  eventTime,
  motionTime,
  preset,
  type Strike,
  type Contacts,
} from "./motion";
export * from "./motion";
export function createInkSlash(parent: T.Object3D, particleLimit = 240) {
  const settings = preset("ink"),
    root = new T.Group(),
    texture = brush();
  const stroke = loadInk(new URL("../assets/wash-brush.webp", import.meta.url));
  const strokes = beats.map((_, i) => ribbon(i, texture, stroke.texture));
  const marks = beats.map((_, i) => splash(i, texture)),
    dust = particles(particleLimit);
  const spray = loadInk(new URL("../assets/wash-splash.webp", import.meta.url));
  const fan = impactFan(spray.texture);
  const trail = flightTrail(stroke.texture);
  const parts = [...strokes, ...marks, fan, dust, trail];
  parent.add(root);
  root.add(...parts.map((p) => p.mesh));
  root.visible = false;
  let time = duration,
    only = -1;
  const hits: (T.Vector3 | null)[] = [null, null, null];
  function seek(seconds: number) {
    time = Math.max(0, seconds);
    const t =
      only < 0 ? motionTime(time, hits) : time + beats[only].at - contact;
    root.visible = only < 0 ? time < duration : time < 1.5;
    if (!root.visible) return;
    for (let i = 0; i < 3; i++) {
      if (only < 0 || only === i) strokes[i].sample(t, settings);
      else strokes[i].mesh.visible = false;
      marks[i].sample(t - beats[i].at, hits[i], settings);
    }
    const impactAge = only < 0 ? time - eventTime(2, hits) : time - contact;
    fan.sample(impactAge, hits[2], settings);
    if (only < 0) trail.sample(t, settings);
    else trail.mesh.visible = false;
    dust.sample(t, settings, hits, only, impactAge);
  }
  function setContacts(points: Contacts) {
    for (let i = 0; i < 3; i++) hits[i] = points[i] ?? null;
  }
  function begin(origin: T.Vector3, direction: T.Vector3) {
    root.position.copy(origin);
    root.rotation.y = -Math.atan2(direction.z, direction.x);
    seek(0);
  }
  function trigger(
    origin: T.Vector3,
    direction: T.Vector3,
    strike: Strike = 0,
  ) {
    only = strike;
    hits.fill(null);
    begin(origin, direction);
  }
  function combo(
    origin: T.Vector3,
    direction: T.Vector3,
    points: Contacts = [],
  ) {
    only = -1;
    setContacts(points);
    begin(origin, direction);
  }
  function impact(point: T.Vector3, strike: Strike = 0) {
    hits[only < 0 ? strike : only] = point.clone();
  }
  function update(dt: number) {
    seek(time + dt * settings.speed);
  }
  function dispose() {
    parent.remove(root);
    parts.forEach((p) => p.dispose());
    texture.dispose();
    stroke.texture.dispose();
  }
  return {
    root,
    settings,
    ready: Promise.all([stroke.ready, spray.ready]),
    trigger,
    combo,
    impact,
    setContacts,
    seek,
    update,
    dispose,
    get time() {
      return time;
    },
    get particleCount() {
      return dust.mesh.count;
    },
  };
}
