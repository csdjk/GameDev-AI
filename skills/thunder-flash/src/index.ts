import * as T from "three";
import type { PreviewEffect, WebGLContext } from "../../../website/rendering/effect";
import { palmLight } from "../../instanced-grass/src/quinn-npr";
import { ease } from "../../tide-cut/src/motion";
import { createThunderFlash } from "./performer";
import { home, makeShot, shots, type Technique } from "./camera";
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
import { goldStroke } from "./gold-stroke";
import { rushForms } from "./rush-forms";
import { stormForms } from "./storm-forms";
import { fireGod } from "./fire-god";
import { lightningBeam } from "./beam";

export { count, FPS } from "./pose";
export type Performer = Awaited<ReturnType<typeof createThunderFlash>>;
export type FlashSettings = {
  style: "original" | "refined" | "beam";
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
    style: "original",
    lightning: true,
    target: true,
    impact: 1,
    boltWidth: 1,
    branches: 1,
    sparks: 1,
    dust: 1,
  };
  let form: Technique = "first", firstStyle: FlashSettings["style"] = "original";
  let loaded = false;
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
    beam = lightningBeam(ink, settings, receiver),
    goldCut = goldStroke(ink, settings, receiver),
    sweep = steelSweep(performer, settings);
  const shock = impulse(ink, settings);
  const echo = echoes(performer);
  const smoke = clouds(performer, settings),
    sparks = spray(performer, settings, receiver.trailAt);
  const burst = new T.PointLight(0xffbd57, 0, 6, 1.7);
  const charge = new T.PointLight(0x56caff, 0, 4.4, 1.6);
  const effects = new T.Group();
  effects.add(shock.mesh, echo.root, smoke.mesh, sparks.mesh, ink.mesh, sweep.mesh, wake.group, goldCut.mesh, beam.mesh, burst, charge);
  // All variants share Quinn, the sampled contact plane, the stroke buffer
  // and the studio. Heavy geometry is allocated on first use only.
  type Driver = ReturnType<typeof rushForms>;
  const drivers = new Map<"rush" | "storm" | "dragon", Driver>();
  let active: Driver | undefined;
  const guard = new T.Vector3(), blade = new T.Vector3();
  function changeForm(next: Technique) {
    if (form === next) return;
    if (active) active.root.visible = false;
    form = next;
    if (next === "first") {
      active = undefined;
      return;
    }
    const family = next === "six" || next === "eight" || next === "godspeed" ? "rush" :
      next === "dragon" ? "dragon" : "storm";
    active = drivers.get(family);
    if (!active) {
      active = family === "rush" ? rushForms(performer, ink, settings) :
        family === "dragon" ? fireGod(performer, ink, settings, receiver.contact) :
        stormForms(performer, ink, settings, receiver.contact);
      drivers.set(family, active);
      effects.add(active.root);
    }
    active.root.visible = true;
  }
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
    performer.root.position.setScalar(0);
    performer.root.quaternion.identity();
    if (active) {
      active.sample(form, f, loaded);
      performer.root.updateMatrixWorld(true);
    } else if (loaded) performer.sampleDraw(f / FPS);
    else performer.sample(f / FPS);
    pivot.setFromMatrixPosition(hip.matrixWorld);
    receiver.sample(f, settings.target);
    const refined = settings.style !== "original";
    const focused = settings.style === "beam";
    post.update(f, pivot, settings.lightning && !reduced.matches ? settings.impact : 0, settings.target, refined, focused);
    effects.visible = settings.lightning;
    if (!effects.visible) {
      power.value = 0;
      return;
    }
    const stormCut = active !== undefined && active === drivers.get("storm");
    const rush = active !== undefined && active === drivers.get("rush");
    const single = form === "first";
    performer.sheath.getWorldPosition(guard);
    performer.blade.getWorldPosition(blade);
    const primed = ease(33, 36, f) * (1 - ease(36, 42, f)) + (refined
      ? 1.28 * ease(41, 53, f) * (1 - ease(53.8, 55.8, f))
      : 0.86 * ease(43, 56.9, f) * (1 - ease(57, 61, f)));
    const strike = ease(LAUNCH - 0.55, LAUNCH + 0.45, f) * (1 - ease(62.2, 69, f));
    const residual = ease(61, 64, f) * (1 - ease(67, 81, f));
    const latch = ease(110.5, 111.55, f) * (1 - ease(111.55, 116, f));
    source.copy(guard).lerp(blade, stormCut && f >= 31 && f < HIT ? 1 : strike);
    source.z += 0.21;
    tint.copy(cold).lerp(gold, Math.min(1, 0.92 * strike + latch + 0.55 * primed));
    power.value = primed * 1.5 + strike * 2.4 + residual * 0.68 + latch * 1.5;
    burst.position.copy(source);
    burst.intensity = primed * 1.75 + strike * 9 + residual * 2 + latch * 1.67;
    burst.color.setHex(form === "heat" ? 0xff3723 : form === "burst" ? 0x935aff : stormCut ? 0x5baeff : 0xffbd57);
    if (refined) {
      // The blade crosses first. The second, lower pool of blue light travels with the ground current.
      charge.position.set(3.65 - 9.35 * ease(61, 70, f), 0.29, 0.07);
      charge.intensity = primed * 2.2 + strike * 3.4 + residual * 7.5;
    } else {
      charge.position.set(3.55 - 8.25 * ease(58, 69, f), 0.55, 0.12);
      charge.intensity = primed * 2.8 + strike * 8.1 + residual * 4.2;
    }
    if (!single && f < HIT) {
      charge.position.copy(pivot);
      charge.position.y = Math.max(0.23, pivot.y - 0.47);
      charge.intensity = 3.6 * ease(14, 38, f) + strike * 3;
    }
    charge.color.setHex(form === "heat" ? 0xff3723 : form === "burst" ? 0x7947ff : 0x56caff);
    if (focused) {
      const surge = ease(57, 58.3, f) * (1 - ease(63, 66, f));
      burst.position.lerp(toe, 0.28 * surge);
      burst.intensity += 19 * surge;
      charge.intensity *= 1 - 0.91 * surge;
    }
    echo.root.visible = !focused && (single || rush);
    if (echo.root.visible) echo.draw(f, refined);
    // Precomputed push-off particles belong to the original lane only.
    if (single || f >= 65) {
      smoke.draw(f, !single, single && loaded);
      sparks.draw(f, !single, single && loaded);
    } else smoke.mesh.visible = sparks.mesh.visible = false;
    ink.start(focused ? 0.18 : 1);
    if (single || f >= 64) shock.draw(f, guard);
    else shock.mesh.visible = false;
    if ((single && (!focused || f < 56)) || (rush && f >= HIT) || f >= 89) arcs(f, guard);
    if (!stormCut || f >= 77) line(f, toe, !single);
    active?.draw(form, f);
    if (settings.target) contactLines(f, refined);
    if (focused) beam.draw(f, pivot);
    else beam.mesh.visible = false;
    if (!stormCut && (single || f >= HIT)) goldCut.draw(f, pivot, form !== "godspeed");
    else goldCut.mesh.visible = false;
    ink.finish();
    if (single || (rush && f >= HIT)) sweep.draw(f);
    else sweep.mesh.visible = false;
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
      if (follow && !reduced.matches) shot(cam, target, show, frame, settings.target, form);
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
      if (values.stance === "classic" || values.stance === "loaded") loaded = values.stance === "loaded";
      if (typeof values.form === "string" && Object.hasOwn(shots, values.form)) changeForm(values.form as Technique);
      if (values.style === "original" || values.style === "refined" || values.style === "beam") firstStyle = values.style;
      settings.style = form === "first" ? firstStyle : "refined";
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
      for (const driver of drivers.values()) driver.dispose();
      drivers.clear();
      post.dispose();
      receiver.dispose();
      ink.dispose();
      sparks.dispose();
      shock.dispose();
      echo.dispose();
      smoke.dispose();
      wake.dispose();
      goldCut.dispose();
      beam.dispose();
      sweep.dispose();
      burst.dispose();
      charge.dispose();
      performer.dispose();
    },
  } satisfies PreviewEffect;
}
