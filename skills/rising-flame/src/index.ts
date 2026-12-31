import * as T from "three";
import type {
  PreviewEffect,
  WebGLContext,
} from "../../../website/rendering/effect";
import { palmLight } from "../../instanced-grass/src/quinn-npr";
import { ease } from "../../tide-cut/src/motion";
import { createRisingFlame } from "./performer";
import { advance, duration, FPS } from "./pose";
import { centerY, makeFire, planeZ, radius, type FireSettings } from "./fire";
import { makeTrails } from "./trails";
import { makeShot } from "./camera";
import { makeGlint, makeSparks } from "./sparks";

export async function createDemo({
  scene,
  canvas,
}: Pick<WebGLContext, "scene"> & Partial<Pick<WebGLContext, "canvas">>) {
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
    vec2 radial = world.xy - vec2(0.,${centerY});
    vec3 localFire = vec3(radial*((${radius}+.13)/max(.01,length(radial))-1.),${planeZ}+.11-world.z);
    vec3 towards = mat3(viewMatrix)*localFire;
    float reflected = max(0.,dot(normal,normalize(towards)));
    float rim = pow(1.-clamp(dot(normal,eye),0.,1.),2.);
    outgoingLight += vec3(1.,.125,.009)*ringHeat*(.06+.65*reflected+.82*rim)/(1.+dot(towards,towards));
  `;
  const fighter = await createRisingFlame(light);
  const fire = makeFire(fighter);
  const glint = makeGlint();
  const trails = makeTrails();
  const embers = makeSparks(fighter, fire.path);
  const bladeLight = new T.PointLight(0xff6614, 0, 4.5, 1.6);
  const bounce = new T.PointLight(0xff4909, 0, 4.2, 1.8);
  const effects = new T.Group();
  const layers = [
    fire.main,
    fire.fold,
    fire.blade,
    fire.plume,
    fire.sweep,
    fire.flick,
    fire.fan,
    trails.mesh,
    embers.mesh,
    glint.mesh,
  ];
  effects.add(...layers, bladeLight, bounce);
  scene.add(fighter.root, effects);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const shot = makeShot(canvas);
  let rate = 1,
    frame = 0,
    follow = true,
    primed = false,
    firstTick = false;

  function update(seconds: number) {
    const f = T.MathUtils.euclideanModulo(seconds, duration) * FPS;
    frame = f;
    fighter.sample(f / FPS);
    effects.visible = settings.flames;
    if (!settings.flames) {
      power.value = radiance.value = 0;
      return;
    }
    const ignition = ease(22, 35, f) * (1 - ease(39, 44, f));
    const charge = ease(4, 20, f) * (1 - ease(20, 27, f));
    const sweep = ease(39, 42, f) * (1 - ease(43, 49, f));
    const flash = reduced.matches ? 0 : settings.flare;
    const flare = flash * ease(42.3, 44.1, f) * (1 - ease(45.5, 51, f));
    const glimmer = flash * ease(17.5, 19.6, f) * (1 - ease(19.6, 24, f));
    source.lerpVectors(fighter.guard, fighter.exposedTip, 0.48);
    const latch = flash * ease(128, 131, f) * (1 - ease(131, 135, f));
    const flick = flash * ease(90, 93, f) * (1 - ease(93, 96, f));
    const strike = f >= 30 && f < 98;
    glint.draw(
      strike ? fighter.tip : source,
      strike && f < 87 ? 1.32 : 0.67,
      glimmer + flare + 0.86 * latch + 0.49 * flick,
    );
    const ring = ease(44, 52, f) * (1 - ease(86, 108, f));
    const flux = 0.92 + 0.05 * Math.sin(f * 0.66) + 0.03 * Math.cos(f * 0.98);
    source.z += 0.16;
    power.value =
      (charge * 0.53 +
        latch * 1.22 +
        ignition * 1.8 +
        sweep * 2.8 +
        ring * 3.6 +
        flare * 5.8) *
      flux;
    radiance.value = (sweep * 0.54 + ring * 1.9 + flare * 5.2) * flux;
    bladeLight.position.copy(source);
    bladeLight.intensity =
      (charge * 0.28 +
        latch * 1.47 +
        ignition * 1.5 +
        sweep * 3.1 +
        flare * 12 +
        ring * 4.3) *
      flux;
    // The floor catches the travelling tip before it catches the ring.
    const sweepLight = ease(33, 37, f) * (1 - ease(41, 45, f));
    bounce.position
      .set(0.18 * Math.sin(0.18 * f), 0.38, 0.49)
      .lerp(fighter.tip, sweepLight);
    bounce.position.y = 0.31 + 0.07 * sweepLight;
    const launch = ease(26, 31, f) * (1 - ease(31, 35, f));
    const stamp = ease(34, 35, f) * (1 - ease(35, 40, f));
    bounce.position.x = T.MathUtils.lerp(
      bounce.position.x,
      1.31 + advance,
      launch,
    );
    bounce.position.x = T.MathUtils.lerp(bounce.position.x, -0.67, stamp);
    bounce.intensity =
      (launch * 4.7 + stamp * 6 + sweepLight * 7 + ring * 13.5 + flare * 16) *
      flux;
    fire.draw(f, settings, flare);
    trails.draw(f, settings);
    embers.draw(f, settings.embers);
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
      framing: new T.Box3(
        new T.Vector3(-2.62, -0.25, -0.5),
        new T.Vector3(2.62, 3.68, 0.9),
      ),
    },
    studioBounds: new T.Box3(
      new T.Vector3(-1.86, 0, -0.85),
      new T.Vector3(2.52 + advance, 3.36, 0.86),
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
        if (follow && !reduced.matches) shot.draw(camera, target, show, frame);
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
        return stale ? time : (time + rate * dt) % duration;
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
