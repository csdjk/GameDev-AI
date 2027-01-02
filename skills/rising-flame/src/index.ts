import * as T from "three";
import type {
  PreviewEffect,
  WebGLContext,
} from "../../../website/rendering/effect";
import { palmLight } from "../../instanced-grass/src/quinn-npr";
import { ease } from "../../tide-cut/src/motion";
import { createRisingFlame } from "./performer";
import { advance, duration, FPS, latchFrame } from "./pose";
import { makeFire, type FireSettings } from "./fire";
import { close, launch } from "./path";
import { makeTrails } from "./trails";
import { makeShot } from "./camera";
import { makeGlint, makeSparks } from "./sparks";
import { firstContact, makeImpact, strikeFrame, targetCenter } from "./impact";
import { makeTarget } from "./target";

export async function createDemo(
  ctx: Pick<WebGLContext, "scene"> &
    Partial<Pick<WebGLContext, "canvas" | "renderer" | "setPostEffect">>,
) {
  const { scene, canvas } = ctx;
  const settings: FireSettings = {
    flames: true,
    flameWidth: 1,
    curl: 1,
    trails: 1,
    embers: 1,
    flare: 1,
  };
  const source = new T.Vector3(),
    gold = new T.Color(0xff7320),
    power = { value: 0 };
  const radiance = { value: 0 };
  const light = palmLight(source, gold, power);
  // For the sustained ring, illuminate each part of the body from the
  // nearest section of the arc. The sword light alone only reaches the hand.
  light.uniforms.ringHeat = radiance;
  light.declarations += "uniform float ringHeat;";
  light.fragment += `
    vec3 world = cameraPosition - vViewPosition * mat3(viewMatrix);
    vec2 radial = world.xy - vec2(-.2,1.54);
    vec3 localFire = vec3(radial*(1.50/max(.01,length(radial))-1.),.26-world.z);
    vec3 towards = mat3(viewMatrix)*localFire;
    float reflected = max(0.,dot(normal,normalize(towards)));
    float rim = pow(1.-clamp(dot(normal,eye),0.,1.),2.);
    outgoingLight += vec3(1.,.125,.009)*ringHeat*(.06+.65*reflected+.82*rim)/(1.+dot(towards,towards));
  `;
  const fighter = await createRisingFlame(light);
  const fire = makeFire(fighter);
  const contact = firstContact(fighter);
  const receiver = makeTarget(contact, fire.contours);
  const punch = contact && makeImpact(ctx, contact);
  const glint = makeGlint();
  const trails = makeTrails(fire.path);
  const embers = makeSparks(fighter, fire.path, contact);
  const bladeLight = new T.PointLight(0xff6614, 0, 4.5, 1.6);
  const bounce = new T.PointLight(0xff4909, 0, 4.2, 1.8);
  const effects = new T.Group();
  const layers = [...fire.layers, trails.mesh, embers.mesh, glint.mesh];
  effects.add(...layers, bladeLight, bounce);
  scene.add(fighter.root, effects, receiver.root);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const shot = makeShot(canvas);
  let rate = 1,
    frame = 0,
    showTarget = true,
    hitstop = true,
    impactFrame = true,
    follow = false,
    primed = false,
    targetReady = false,
    firstTick = false;
  let skipped: { time: number; frame: number } | undefined;

  function update(seconds: number) {
    // Preserve each accent for one display frame after a short hitch.
    // Round the modulo noise so 113/30 lands on the latch, not just before it.
    const raw =
      seconds === skipped?.time
        ? skipped.frame
        : Math.round(
            T.MathUtils.euclideanModulo(seconds, duration) * FPS * 1e5,
          ) / 1e5;
    skipped = undefined;
    const hit = showTarget ? contact : undefined;
    const f = hit ? strikeFrame(raw, hit.frame, hitstop) : raw;
    frame = f;
    fighter.sample(f / FPS);
    receiver.draw(f, showTarget, settings.flames, settings.curl);
    const accent = hit && impactFrame && settings.flames && !reduced.matches;
    punch?.draw(hit ? raw - hit.frame : 0, accent ? settings.flare : 0);
    effects.visible = settings.flames;
    if (!settings.flames) {
      power.value = radiance.value = 0;
      return;
    }
    const flash = reduced.matches ? 0 : settings.flare;
    const glimmer = flash * ease(17.8, 19.8, f) * (1 - ease(19.8, 24, f));
    const ignition = ease(21, 35, f) * (1 - ease(40, 48, f));
    const sprint = ease(29, 33, f) * (1 - ease(34, 40, f));
    const strike = ease(39.4, 42.8, f) * (1 - ease(44.5, 49, f));
    const impact = flash * ease(42.45, 43.55, f) * (1 - ease(43.55, 46.3, f));
    const join =
      flash *
      ease(close - 1, close + 0.5, f) *
      (1 - ease(close + 0.5, close + 5, f));
    const rebound = ease(80, 84, f) * (1 - ease(85, 90, f));
    const snap = f - latchFrame;
    const latch = flash * ease(-0.35, 0, snap) * (1 - ease(0.15, 2.25, snap));
    const split = hit && snap >= 0 ? 1 - ease(1, 13, snap) : 0;
    const progress = fire.draw(f, settings, impact);
    const live =
      ease(launch - 1, launch + 1, f) * (1 - ease(close + 1, close + 5, f));
    const ring = progress * (1 - ease(81, 100, f));
    const curlLight =
      0.92 + 0.05 * Math.sin(f * 0.66) + 0.03 * Math.cos(f * 0.98);
    source.lerpVectors(fighter.guard, fighter.exposedTip, 0.55);
    glint.draw(
      f < 30 || f > 104 ? source : fighter.exposedTip,
      f > 104 ? 0.87 : f < 30 || f > 79 ? 0.54 : 1.14,
      glimmer + (accent ? 0 : impact) + 1.28 * latch + 0.28 * rebound * flash,
    );
    source.lerp(fighter.tip, strike).lerp(fire.head, live);
    source.z += 0.15;
    power.value =
      (glimmer * 0.86 +
        ignition * 2.1 +
        strike * 4.3 +
        impact * 4 +
        live * 4.7 +
        ring * 1.25 +
        2.7 * latch +
        rebound) *
      curlLight;
    radiance.value =
      (strike * 0.47 + ring * 1.59 + impact * 3 + join * 1.17) * curlLight;
    bladeLight.position.copy(source);
    bladeLight.intensity =
      (ignition * 2.3 +
        sprint * 3.6 +
        strike * 7 +
        live * 8 +
        ring * 2.8 +
        impact * 12 +
        latch * 4.8 +
        rebound) *
      curlLight;
    // Track the steel and then the free end. Only the passing hot front
    // and the actual footfall light the floor, with a second pulse at closure.
    const stamp = ease(33, 35, f) * (1 - ease(35, 40, f));
    const nearGround = 1 - ease(0.28, 1.35, fire.head.y);
    bounce.position.copy(fighter.exposedTip);
    if (progress > 0)
      bounce.position.lerpVectors(fire.path[0].tip, fire.head, nearGround);
    bounce.position.x = T.MathUtils.lerp(bounce.position.x, -0.67, stamp);
    if (snap >= 0) bounce.position.copy(targetCenter);
    bounce.position.y = 0.32;
    bounce.intensity =
      (sprint * 4 +
        stamp * 9 +
        ease(38, 41, f) * (1 - ease(41, 45, f)) * 12 +
        ring * (2 + 6 * nearGround) +
        join * 15 +
        split * (4 + 4 * flash)) *
      curlLight;
    trails.draw(f, settings);
    embers.draw(f, settings.embers, !!hit);
  }
  update(0);

  return {
    layout: {
      kind: "grounded",
      supportY: 0,
      motion: new T.Box3(
        new T.Vector3(-6.2, 0, -3.6),
        new T.Vector3(6.2, 7.6, 4),
      ),
      framing: shot.framing,
    },
    studioBounds: new T.Box3(
      new T.Vector3(-3.9, 0, -2.1),
      new T.Vector3(2.52 + advance, 3.62, 2.3),
    ),
    interactionView: shot.home,
    renderShot(camera, target, show) {
      // Submit every transparent layer while the loading poster covers the
      // first draw. Dormant layers write neither color nor depth. Restore
      // them even if the studio aborts the render during context recovery.
      const hidden =
        !primed && effects.visible
          ? layers.filter((mesh) => !mesh.visible)
          : undefined;
      if (hidden) {
        for (const mesh of hidden) {
          mesh.visible = true;
          mesh.material.colorWrite = false;
        }
      }
      try {
        if (!targetReady && showTarget) {
          ctx.renderer?.compile(receiver.root, camera, scene);
          if (impactFrame && settings.flames && !reduced.matches)
            punch?.prime();
          targetReady = true;
        }
        if (follow && !reduced.matches)
          shot.draw(camera, target, show, frame, showTarget);
        else show();
        if (hidden) primed = true;
      } finally {
        if (hidden) {
          for (const mesh of hidden) {
            mesh.visible = false;
            mesh.material.colorWrite = true;
          }
        }
      }
    },
    timeline: {
      duration,
      advance(time, dt) {
        // The host starts with dt=0. Its first RAF timestamp can predate
        // setup by a second. Ignore only that stale gap, never a seek,
        // playback rate change or ordinary loop crossing.
        const stale = firstTick && dt > 0.1;
        firstTick = dt === 0;
        const next = stale ? time : (time + rate * dt) % duration;
        skipped = undefined;
        if (
          dt < 0.15 &&
          showTarget &&
          contact &&
          settings.flames &&
          !reduced.matches
        ) {
          const from = time * FPS,
            to = next * FPS;
          if (
            impactFrame &&
            settings.flare > 0 &&
            from <= contact.frame + 0.1 &&
            to > contact.frame + 0.95 &&
            to < contact.frame + 4
          ) {
            skipped = { time: next, frame: contact.frame + 0.54 };
          } else if (
            from < latchFrame &&
            to > latchFrame + 1 &&
            to < latchFrame + 4
          ) {
            skipped = { time: next, frame: latchFrame + 0.25 };
          }
        }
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
      if (typeof values.flames === "boolean") settings.flames = values.flames;
      if (typeof values.target === "boolean") showTarget = values.target;
      if (typeof values.hitstop === "boolean") hitstop = values.hitstop;
      if (typeof values.impact === "boolean") impactFrame = values.impact;
      settings.flameWidth = range("flameWidth", 0.5, 1.5, settings.flameWidth);
      if (typeof values.shot === "boolean") follow = values.shot;
      settings.trails = range("trails", 0, 1.5, settings.trails);
      settings.curl = range("curl", 0, 1.6, settings.curl);
      settings.embers = range("embers", 0, 1.6, settings.embers);
      settings.flare = range("flare", 0, 1.5, settings.flare);
      rate = range("playRate", 0.1, 2, rate);
    },
    update,
    dispose() {
      effects.removeFromParent();
      punch?.dispose();
      receiver.dispose();
      fire.dispose();
      glint.dispose();
      trails.dispose();
      embers.dispose();
      bladeLight.dispose();
      bounce.dispose();
      fighter.dispose();
    },
  } satisfies PreviewEffect;
}
