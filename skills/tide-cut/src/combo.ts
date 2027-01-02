import * as T from "three";
import { loadQuinn } from "../../../website/catalog/preview-model";
import type { PreviewEffect, WebGLContext } from "../../../website/rendering/effect";
import { palmLight } from "../../instanced-grass/src/quinn-npr";
import { createFighter, duration, strikeFrame } from "../../water-strike/src/fighter";
import { bladeSamples, energy, front, releaseFrame, section, sweeps, type Blade } from "../../water-strike/src/currents";
import { defaults, setControls, water, type Options } from "./torrent";
import { swell } from "./shoal";
import { beads } from "./breaker";
import { clamp, ease, random } from "./motion";
import { studioWater } from "./studio-water";
import { edgeFilm, edgeGlint, groundWake, sweepWake } from "./polish";
import { createImpact, run, shore } from "../../water-strike/src/impact";
import { upwelling } from "../../water-strike/src/spray";
import { contactFrame, finishingCrest, whitecaps } from "./whitecaps";

const V = T.Vector3;
const max = Math.max;
const clampFloor = (p: T.Vector3) => { p.y = max(.035, p.y); return p; };

// Retarget the original Tide surface and geometric curling crests onto the
// same three real cutting events used by Quinn's Water Dragon choreography.
// No pose, IK solve, weapon mesh or keyframe is duplicated.
export function tideFrame(blade: Blade, i: number, f: number, params: Options) {
  const s = sweeps[i], elapsed = f - s.launch;
  const end = s.launch + (s.end - s.launch) * params.linger;
  const drain = ease(s.dissolve, end, f);
  const vertical = i === 2;
  const rise = vertical ? ease(s.stop - 3, s.stop + .75, f) : 0;
  const plunge = vertical ? ease(s.stop, contactFrame, f) : 0;
  const scale = 2.2 * (.6 + .4 * params.width);
  const head = front(i, f);
  const tail = vertical ? .78 * ease(s.dissolve - 2, end, f) : .72 * ease(s.stop + 1.5, end, f);
  const extent = max(0, head - tail);
  const arc = vertical ? 4.7 : 5.65;
  const span = extent * arc;
  const power = ease(s.launch, s.launch + .65, f) * (1 - drain);
  const age = max(0, (f - s.stop) / 30);
  const settle = ease(s.stop + 2, end, f);
  const t = 1.48 + 1.2 * ease(s.launch, s.stop, f) + 2.1 * ease(s.stop, end, f);
  const forming = 1 - ease(s.launch, s.launch + 2.7, f);
  const flow = head * arc - elapsed * .095;
  const wave = swell(), p = new V(), radial = new V(), q = new V(), next = new V(), tangent = new V(), normal = new V(), tip = new V(), edge = new V();
  let previous = -1, width = 0, crest = 0, tether = 0;
  const detach = vertical ? ease(s.stop - 3.07, s.stop - 1.62, f) : ease(s.stop - 1.3, s.stop + .5, f);
  const feed = vertical ? 1 - ease(s.stop - 1, s.stop + .6, f) : 0;
  if (f >= s.start && (detach < 1 || feed > 0)) {
    const stamp = Math.min(s.stop + .6, f);
    blade(stamp, 1, tip);
    blade(stamp, .2, edge);
    edge.subVectors(tip, edge).normalize();
  }
  const sample = (along: number, v: number, out: T.Vector3) => {
    const u = head - along * extent; // Tide shader starts at the leading tip.
    if (along !== previous) {
      section(blade, i, u, f, p, radial);
      const a = clamp(u - .002), b = clamp(u + .002);
      section(blade, i, a, f, q, next);
      section(blade, i, b, f, tangent, next);
      tangent.sub(q).normalize();
      // The outer lip peels off before the inner filament leaves the steel.
      const attached = (1 - detach) * (1 - ease(0, vertical ? .16 : .22, along));
      if (attached > 0) {
        p.lerp(tip, attached);
        radial.lerp(edge, attached).normalize();
      }
      tether = feed * (1 - ease(.009, .09, Math.abs(along - .13)));
      // Keep the same face of the sheet through the overhand turn. A world-up
      // sign test flips the fold halfway around a nearly vertical sweep.
      normal.crossVectors(tangent, radial).normalize();
      if (vertical ? normal.z < 0 : normal.y < 0) normal.negate();
      const taper = (1 - ease(.72, 1, along)) * (1 - .66 * drain);
      // A narrow leading ligament grows into the heavy body only once it
      // has cleared the blade; the low reverse cut leaves room for the torso.
      const peel = ease(0, .22, along) * ease(s.launch + .25, s.stop + 1.3, f);
      const low = i === 1 ? .71 + .12 * ease(.1,.63,along) : 1;
      const neck = rise * (1 - ease(.03, .34, along));
      p.y -= vertical ? settle * (1.1 + .75 * ease(.38, .9, u)) : settle * .18;
      const breadth = .24 + .76 * peel;
      const turn = u * 17.2 - elapsed * .37;
      const body = params.width * (vertical ? 2.72 : i === 1 ? 1.72 : 2.22) * (.89 + .11 * Math.sin(turn)) * breadth * low;
      const weight = taper * Math.sqrt(power);
      width = T.MathUtils.lerp(body, .83 * scale, neck) * weight;
      crest = params.foam * (i===1 ? .78 : 1.08) * (.72 + .24 * Math.sin(turn + .5)) * weight * (.34 + .66*peel) * (1-.36*settle) * (1 - .87 * neck);
      if (vertical) {
        // Move the spine out as the jaw opens. Keep the leading section
        // centred inside the mane, including at the narrowest width setting.
        p.addScaledVector(radial, width * (.24 * detach + .26 * neck));
        const contact = ease(s.stop + 2, contactFrame, f);
        const jawHeight = 1.29 * scale - 4.35 * drain;
        p.y = T.MathUtils.lerp(p.y, jawHeight, neck * contact);
        p.addScaledVector(radial, .52 * neck * ease(.03, .42, drain));
      }
      wave.advance(u * arc, t, power);
      previous = along;
    }
    wave.section(v);
    const across = 1-v;
    const curl = Math.sin(Math.PI * v) * (.36 + .12 * Math.sin(11 * u - elapsed * .27));
    // The outer edge meets the steel first, then the lip overturns.
    out.copy(p)
      .addScaledVector(radial, -across * width + wave.along * crest)
      .addScaledVector(normal, (curl + wave.up * .65 + .12 * Math.sin(v * 9.1 + 14*u)) * crest);
    if (tether > 0 && v < .32) {
      const stretch = tether * (1 - ease(.045, .32, v));
      out.lerp(tip, stretch);
      out.x += 1.08 * stretch * (1 - stretch);
    }
    return clampFloor(out);
  };
  return { sample, power, span, travel: head * arc, flow, t, age, params, rise, plunge, scale, end,
    strain: drain * .37, release: drain * .88, forming };
}

function sprayFrom(blade: Blade, params: Options, impact: T.Vector3) {
  const rng = random(45261), origin = new V(), direction = new V(), other = new V(), radial = new V(), up = new V(0, 1, 0);
  const drop = sweeps.flatMap((s, i) => Array.from({ length: i === 2 ? 228 : 152 }, (_, k) => {
    const u = (k + .3 * rng()) / (i === 2 ? 228 : 152), birth = releaseFrame(i, u) + .3 + rng() * 4.2;
    section(blade, i, u, birth, origin, radial);
    section(blade, i, clamp(u + .003), birth, other, direction);
    const tangent = other.clone().sub(origin).normalize();
    const p = origin.clone().addScaledVector(radial, -.06 + .22 * rng());
    const speed = tangent.multiplyScalar(1.8 + rng() * 4.7).addScaledVector(radial, (rng() - .45) * 3).addScaledVector(up, (i===2 ? .8 : 1.15) + 3.3 * rng());
    return { p, speed, birth, life: .30 + .42 * rng(), size: .017 + .065 * rng() ** 3.1 };
  }));
  // The overhead finishing crest drains under gravity, rather than
  // disappearing into a static arc. Use its actual sampled top section.
  for(let k=0;k<136;k++){
    const u=.28+.65*rng(), birth=87+11*rng();
    section(blade,2,u,birth,origin,radial);
    const p=origin.clone().addScaledVector(radial,-.25-1.8*rng());
    const speed=new V(-.3-2.4*rng(),-.65-1.9*rng(),(rng()-.5)*1.8);
    drop.push({p,speed,birth,life:.57+.34*rng(),size:.018+.042*rng()**2.1});
  }
  // The ground burst shares the same emitter as the returning whitewater.
  // Keep the anchor live so changing the wave width also moves the burst.
  for (let k = 0; k < 84; k++) {
    const a = k * 2.4, r = 1.3 + rng() * 3.4;
    const speed = new V(Math.cos(a) * r, 1.4 + rng() * 5, Math.sin(a) * r * .74);
    drop.push({ p: impact, speed, birth: contactFrame + rng() * 5.2,
      life: .31 + rng() * .43, size: .012 + .046 * rng() ** 2 });
  }
  // Shed droplets from the same diagonal that lifts the finishing wave.
  for (let k = 0; k < 90; k++) {
    const x = .08 + .86 * rng();
    const p = shore.clone().addScaledVector(run, x);
    p.y += .07 + .4 * x * rng();
    const speed = new V(.5 + 1.8 * rng(), 1.3 + (2.6 + x * 2) * rng(), -1.8 + 3 * rng());
    drop.push({ p, speed, birth: sweeps[2].launch + x * 3 + rng() * 6,
      life: .23 + rng() * .32, size: .011 + .035 * rng() ** 2 });
  }
  const mesh = beads(drop.length), dummy = new T.Object3D(), velocity = new V();
  mesh.name = "Tide cut droplets";
  mesh.castShadow = false;
  function draw(frame: number) {
    let count = 0;
    for (const d of drop) {
      const time = (frame - d.birth) / 30;
      if (time < 0 || time >= d.life) continue;
      dummy.position.copy(d.p).addScaledVector(d.speed, time * params.spray);
      dummy.position.y -= 6.4 * time * time;
      if (dummy.position.y < .035) continue;
      velocity.copy(d.speed).multiplyScalar(params.spray); velocity.y -= 12.8*time;
      dummy.quaternion.setFromUnitVectors(up, velocity.normalize());
      const scale = d.size * Math.sqrt(1 - time / d.life) * (1-ease(116,124,frame));
      dummy.scale.set(scale, scale * (1.5 + .9 * params.spray), scale);
      dummy.updateMatrix(); mesh.setMatrixAt(count++, dummy.matrix);
    }
    mesh.count = count; mesh.instanceMatrix.needsUpdate = true; mesh.visible = count !== 0;
  }
  return { mesh, draw };
}

export async function createDemo({ scene }: Pick<WebGLContext, "scene">) {
  const asset = await loadQuinn();
  const power = { value: 0 }, origin = new V();
  const quinn = asset.instantiate(palmLight(origin, new T.Color(0x229dff), power));
  const fighter = createFighter(quinn.actor), blade = bladeSamples(fighter);
  const params = { ...defaults };
  let rate = 1, visible = true;
  const root = new T.Group(), fx = new T.Group(), trails = sweeps.map(() => water());
  root.name = "Tide cut / Quinn"; fx.name = "Tide cut surfaces";
  trails.forEach(({ mesh }, i) => { mesh.name = `Tide sweep ${i+1}`; fx.add(mesh); });
  const dragon = finishingCrest(blade), caps = whitecaps(dragon.impact);
  const drops = sprayFrom(blade, params, dragon.impact);
  const film = edgeFilm(blade, params), wake = groundWake(blade, params, dragon.impact);
  const glint = edgeGlint(fighter.sword);
  const cuts = [0, 1].map(i => sweepWake(blade, i, params));
  const settings = {
    get water() { return visible; },
    get waveWidth() { return params.width; },
    get foamHeight() { return .8 * params.foam; },
  };
  const track = createImpact(settings), surge = upwelling(settings);
  fx.add(track.mesh, surge.mesh, ...cuts.map(c => c.mesh));
  fx.add(drops.mesh, film.mesh, wake.mesh, glint.mesh, dragon.root, caps.root);
  const optical: T.Mesh[] = [];
  fx.traverse(node => {
    if (!(node instanceof T.Mesh)) return;
    if (node.material instanceof T.ShaderMaterial && node.material.userData.tideSurface) {
      const reverse = node === trails[1].mesh || node.parent === trails[1].mesh;
      studioWater(node, node.material, 1, false, reverse ? .64 : .9);
    }
    node.castShadow = false; optical.push(node);
  });
  const light = new T.PointLight(0x2c9bff, 0, 5, 1.65);
  root.add(quinn.actor, fx, light); scene.add(root);
  function update(t: number) {
    const frame = strikeFrame(t);
    fighter.pose(frame);
    origin.set(1.1,0,0).applyMatrix4(fighter.sword.matrixWorld);
    light.position.set(2.75,.14,0).applyMatrix4(fighter.sword.matrixWorld);
    fx.visible = visible;
    if (visible) {
      caps.begin();
      trails.forEach((wave, i) => {
        const tide = tideFrame(blade, i, frame, params);
        wave.draw(tide);
        if (i === 2) dragon.draw(frame, tide);
        if (wave.mesh.visible) caps.draw(i, frame, tide);
      });
      caps.end(frame, params);
      for (const cut of cuts) cut.draw(frame);
      track.update(frame);
      surge.draw(frame);
      drops.draw(frame); film.draw(frame); wake.draw(frame); glint.draw(frame);
      power.value = sweeps.reduce((sum, _, i) => sum+energy(frame,i),0) * .9;
    } else power.value = 0;
    light.intensity = power.value * 2.8;
    for (const node of optical) node.castShadow = false;
  }
  update(0);
  return {
    layout: {
      kind: "grounded", supportY: 0,
      motion: new T.Box3(new V(-13,0,-11),new V(13,11,11)),
      framing: new T.Box3(new V(-6.65,0,-3.28),new V(7.05,6.1,3.28)),
    },
    studioBounds: new T.Box3(new V(-2.75,0,-2.65),new V(2.75,3.8,2.65)),
    homeOffset: new V(0,.46631,1),
    timeline: { duration, advance(time: number, delta: number) { return (time + delta * rate) % duration; } },
    set(values) {
      setControls(params,values);
      if (typeof values.water === "boolean") visible = values.water;
      if (typeof values.playRate === "number" && Number.isFinite(values.playRate)) rate = T.MathUtils.clamp(values.playRate,.1,2);
    },
    update,
    dispose() {
      root.removeFromParent(); light.dispose();
      dragon.dispose(); caps.dispose();
      track.mesh.removeFromParent();
      track.dispose();
      fx.traverse(node => {
        if (node instanceof T.Mesh) { node.geometry.dispose(); node.material.dispose(); }
        if (node instanceof T.InstancedMesh) node.dispose();
      });
      fighter.dispose(); quinn.dispose();
    },
  } satisfies PreviewEffect;
}
