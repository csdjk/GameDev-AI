import * as T from "three";
import type { PreviewEffect, WebGLContext } from "../../../website/rendering/effect";
import { palmLight } from "../../instanced-grass/src/quinn-npr";
import { ease } from "../../tide-cut/src/motion";
import { createThunderFlash } from "./performer";
import { home, makeShot } from "./camera";
import { FPS, duration, HIT, LAUNCH } from "./pose";
import { createReceiver, impactLines } from "./receiver";
import { impactPass } from "./impact-pass";
import { electricInk } from "./strokes";
import { impulse } from "./pressure";
import { echoes } from "./echo";
import { clouds } from "./dust";
import { spray } from "./sparks";
import { storm } from "./arcs";
import { jet, linework, steelSweep } from "./flash";

export { count, FPS } from "./pose";
export type Performer = Awaited<ReturnType<typeof createThunderFlash>>;
export type FlashSettings = {
  lightning: boolean;
  target: boolean;
  impact: number;
  boltWidth: number;
  branches: number;
  sparks: number;
  dust: number;
};

export async function createDemo(ctx: Pick<WebGLContext, "scene" | "renderer" | "setPostEffect">) {
  const { scene } = ctx;
  const settings: FlashSettings = {
    lightning: true,
    target: true,
    impact: 1,
    boltWidth: 1,
    branches: 1,
    sparks: 1,
    dust: 1,
  };
  const power = { value: 0 },
    source = new T.Vector3();
  const cold = new T.Color(0x60dfff),
    gold = new T.Color(0xffb125),
    tint = cold.clone();
  const performer = await createThunderFlash(palmLight(source, tint, power));
  const hip = performer.actor.getObjectByName("pelvis")!;
  const pivot = new T.Vector3(),
    toe = new T.Vector3(3.86, 0.09, -0.13);
  const receiver = createReceiver(performer);
  const ink = electricInk(),
    arcs = storm(ink, settings, performer),
    line = linework(performer, ink, settings, receiver.trailAt);
  const contactLines = impactLines(ink, receiver);
  const wake = jet(settings),
    sweep = steelSweep(performer, settings);
  const shock = impulse(ink, settings);
  const echo = echoes(performer);
  const smoke = clouds(performer, settings),
    sparks = spray(performer, settings, receiver.trailAt);
  const burst = new T.PointLight(0xffbd57, 0, 6, 1.7);
  const charge = new T.PointLight(0x56caff, 0, 4.4, 1.6);
  const effects = new T.Group();
  effects.add(shock.mesh, echo.root, smoke.mesh, sparks.mesh, ink.mesh, sweep.mesh, wake.group, burst, charge);
  scene.add(performer.root, receiver.root, effects);
  const post = impactPass(ctx, receiver.contact, receiver.tangent);
  const shot = makeShot();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let rate = 1,
    frame = 0,
    follow = true;
  let missedContactAt: number | undefined;

  function update(time: number) {
    // Only the first draw after a dropped frame borrows the contact pose.
    // Scrubbing, exports and the sound clock keep their exact timestamps.
    const f = time === missedContactAt ? HIT + 0.25 : T.MathUtils.euclideanModulo(time, duration) * FPS;
    missedContactAt = undefined;
    frame = f;
    performer.sample(f / FPS);
    pivot.setFromMatrixPosition(hip.matrixWorld);
    receiver.sample(f, settings.target);
    post.update(f, pivot, settings.lightning && !reduced.matches ? settings.impact : 0, settings.target);
    effects.visible = settings.lightning;
    if (!effects.visible) {
      power.value = 0;
      return;
    }
    const guard = performer.sheath.position;
    const primed = ease(33, 36, f) * (1 - ease(36, 42, f)) + 0.86 * ease(43, 56.9, f) * (1 - ease(57, 61, f));
    const strike = ease(LAUNCH - 0.55, LAUNCH + 0.45, f) * (1 - ease(62.2, 69, f));
    const residual = ease(61, 64, f) * (1 - ease(67, 81, f));
    const latch = ease(110.5, 111.55, f) * (1 - ease(111.55, 116, f));
    source.copy(guard).lerp(performer.blade.position, strike);
    source.z += 0.21;
    tint.copy(cold).lerp(gold, Math.min(1, 0.92 * strike + latch + 0.55 * primed));
    power.value = primed * 1.5 + strike * 2.4 + residual * 0.68 + latch * 1.5;
    burst.position.copy(source);
    burst.intensity = primed * 1.75 + strike * 9 + residual * 2 + latch * 1.67;
    charge.position.set(3.55 - 8.25 * ease(58, 69, f), 0.55, 0.12);
    charge.intensity = primed * 2.8 + strike * 8.1 + residual * 4.2;
    echo.draw(f);
    smoke.draw(f);
    sparks.draw(f);
    ink.start();
    shock.draw(f, guard);
    arcs(f, guard);
    line(f, toe);
    if (settings.target) contactLines(f);
    ink.finish();
    sweep.draw(f);
    wake.draw(f, pivot);
  }
  update(0);
  return {
    layout: {
      kind: "grounded",
      supportY: 0,
      motion: new T.Box3(new T.Vector3(-9.28, -0.02, -4), new T.Vector3(7, 4.8, 4)),
      framing: new T.Box3(new T.Vector3(-7.48, -0.88, -0.58), new T.Vector3(5.2, 3.28, 0.58)),
    },
    studioBounds: new T.Box3(new T.Vector3(-6.13, 0, -2.35), new T.Vector3(3.85, 2.55, 2.35)),
    homeOffset: new T.Vector3(0.084, 0.16, 1),
    interactionView: home,
    renderShot(cam, target, show) {
      if (follow && !reduced.matches) shot(cam, target, show, frame, settings.target);
      else show();
    },
    timeline: {
      duration,
      advance(time: number, dt: number) {
        const next = (time + rate * dt) % duration;
        const before = time * FPS,
          after = next * FPS;
        // Don't replay a stale impact after tab suspension or on a loop.
        missedContactAt =
          settings.target && dt < 0.15 && before < HIT - 0.1 && after > HIT + 0.5 && after < HIT + 3
            ? next
            : undefined;
        return next;
      },
    },
    set(values) {
      function range(key: string, low: number, high: number, current: number) {
        const value = values[key];
        return typeof value === "number" && Number.isFinite(value)
          ? T.MathUtils.clamp(value, low, high)
          : current;
      }
      if (typeof values.lightning === "boolean") settings.lightning = values.lightning;
      if (typeof values.target === "boolean") settings.target = values.target;
      settings.impact = range("impact", 0, 1.5, settings.impact);
      if (typeof values.shot === "boolean") follow = values.shot;
      settings.boltWidth = range("boltWidth", 0.45, 1.5, settings.boltWidth);
      settings.branches = range("branches", 0, 1.6, settings.branches);
      settings.sparks = range("sparks", 0, 1.6, settings.sparks);
      settings.dust = range("dust", 0, 1.45, settings.dust);
      rate = range("playRate", 0.1, 2, rate);
    },
    update,
    dispose() {
      effects.removeFromParent();
      post.dispose();
      receiver.dispose();
      ink.dispose();
      sparks.dispose();
      shock.dispose();
      echo.dispose();
      smoke.dispose();
      wake.dispose();
      sweep.dispose();
      burst.dispose();
      charge.dispose();
      performer.dispose();
    },
  } satisfies PreviewEffect;
}
