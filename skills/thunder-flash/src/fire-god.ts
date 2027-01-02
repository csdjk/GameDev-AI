import * as T from "three";
import { curve } from "../../perfect-parry/src/striker";
import { ease, random } from "../../tide-cut/src/motion";
import { fireHead } from "./fire-head";
import { FPS, HIT } from "./pose";
import { wakeGold, type Ink } from "./strokes";
import type { FlashSettings, Performer } from "./index";

const { sin, cos, PI, max, min } = Math;
const V = T.Vector3, tau = 2 * PI;
const lerp = T.MathUtils.lerp;

// Dive with the scabbard still in hand. Hanging the draw off the last
// fraction of the jump keeps the lunge distinct from a second charge.
const clock = curve([[0, 0], [10, 6], [19, 16], [31, 29], [35, 35], [40, 48],
  [46, 55], [48, 57.5], [50, 58.1], [54, 58.42], [57, 58.84], [59, 59.28], [60, 60]]);
const coil = curve([[0, 0], [17, 0], [35, .42], [41, 1], [47, -.07], [54, .69], [59.9, 0]]);
const rise = curve([[38, 1.4], [46, 2.43], [53, 2.91], [57, 2.77], [60, 2.15],
  [61, 2.26], [62.8, 2.82], [67, 2.55], [72, 2.97], [79, 3.48]]);

function launch(performer: Performer) {
  const spine = performer.actor.getObjectByName("spine_02")!;
  const pelvis = performer.actor.getObjectByName("pelvis")!;
  const pivot = new V(), position = new V();
  const twist = new T.Quaternion(), parent = new T.Quaternion(), t = new T.Quaternion();
  const angles = new T.Euler();
  const held = [performer.sheath, performer.blade];
  return (f: number, loaded: boolean) => {
    const root = performer.root;
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    const time = (f >= HIT ? f : clock(f)) / FPS;
    if (loaded) performer.sampleDraw(time, ease(49, 53, f) * (1 - ease(55, 59.8, f)));
    else performer.sample(time);
    if (f <= 17 || f >= HIT) return;
    // Keep the forward sightline as the hips load. The airborne bank
    // takes over once the feet have left the ground.
    const tension = coil(f) * (loaded ? 0.35 + 0.65 * ease(47, 52, f) : 1);
    // A single rigid turn from the lumbar joint carries shoulders, both
    // wrists and both grips. The foot solve remains in the support plane.
    spine.getWorldPosition(pivot);
    twist.setFromEuler(angles.set(-.08 * tension, -.44 * tension, -.36 * tension, "YZX"));
    spine.parent!.getWorldQuaternion(parent);
    t.copy(parent).invert().multiply(twist).multiply(parent);
    spine.quaternion.premultiply(t);
    for (const prop of held) {
      prop.position.sub(pivot).applyQuaternion(twist).add(pivot);
      prop.quaternion.premultiply(twist);
    }
    const takeoff = loaded ? 49 : 48;
    if (f > takeoff) {
      pelvis.getWorldPosition(position);
      const phase = (f - takeoff) / (HIT - takeoff);
      const arc = sin(PI * phase) ** 2;
      // Bank around the moving pelvis, never around a fixed stage origin.
      root.rotation.set(-.17 * arc, -.47 * arc, arc * (.14 - .45 * phase), "YZX");
      root.position.copy(position).applyQuaternion(root.quaternion).negate().add(position);
      root.position.x += arc * (.48 - .76 * phase);
      root.position.y += .79 * arc;
      root.position.z -= .65 * arc;
    }
    root.updateMatrixWorld(true);
  };
}

// A chain of moving cross sections. The last section is a point and the
// first one is buried in the throat. No history is read on re-entry.
const count = 64, sides = 14;
function spineTube() {
  const geometry = new T.PlaneGeometry(1, 1, sides, count);
  const pos = geometry.getAttribute("position") as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  const frame = { value: 0 }, fade = { value: 1 };
  const material = new T.ShaderMaterial({
    uniforms: { frame, fade },
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 strip;
      void main(){
        strip=vec2(1.-uv.y,uv.x);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 strip;
      uniform float frame,fade;
      void main(){
        float u=strip.x, y=strip.y*6.2831853;
        float row=u*19.-frame*.095;
        float lane=strip.y*12.;
        float ripple=sin(43.*u+frame*.15+y)+.47*cos(82.*u-2.*y);
        float alive=1.-smoothstep(.7,1.16,u)+ripple*.073;
        if(alive<fade) discard;
        // Serrated scale rims straddle opposite sides of the same surface.
        float shell=fract(row+.43*abs(fract(lane)-.5)+.5*floor(lane));
        float light=.52+.45*cos(y-.39)+.08*ripple;
        float cool=smoothstep(.226,.337,u+.064*ripple);
        vec3 shadow=mix(vec3(.13,.008,.002),vec3(.003,.008,.11),cool);
        vec3 middle=mix(vec3(.98,.195,.001),vec3(.004,.124,.94),cool);
        vec3 ridge=mix(vec3(2.54,1.36,.102),vec3(.038,1.04,2.84),cool);
        vec3 c=mix(shadow,middle,smoothstep(.54,.61,light+.14*shell));
        c=mix(c,ridge,.42*smoothstep(.81,.89,light+.09*shell));
        float aa=clamp(fwidth(row)*.48,.01,.16);
        c=mix(c,shadow,.87*(1.-smoothstep(.03,.14+aa,shell)));
        c=mix(c,ridge,smoothstep(.77-aa,.8+aa,shell)*.87);
        c=mix(c,vec3(2.31,2.36,1.69),smoothstep(.92,.99,light)*.64);
        c+=ridge*(1.-smoothstep(.0,.085,alive-fade));
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Lightning scales";
  mesh.frustumCulled = false;
  const sections = Array.from({ length: count + 1 }, (_, i) => ({
    p: new V(), up: new V(), side: new V(), r: 0, u: i / count,
  }));
  const along = new V(), v = new V(), vertical = new V(0, 1, 0);
  const ring = Array.from({ length: sides + 1 }, (_, i) => [cos(tau * i / sides), sin(tau * i / sides)]);
  function pose(f: number, head: T.Vector3, scale: number, erosion: number, width: number) {
    frame.value = f;
    fade.value = erosion;
    const flight = ease(53, 62.6, f);
    const wave = f * .23, curl = 1.17 * scale;
    for (const s of sections) {
      const { u, p } = s;
      const a = u * 5.84;
      const phase = 9.7 * u - wave;
      const free = ease(.0, .25, u);
      const sweep = 1 - .59 * ease(69, 79, f);
      p.x = head.x + lerp(curl * sin(a), (4.58 - head.x) * u * sweep, flight);
      const orbit = head.y - (1 - cos(a)) * (head.y - .38) * .48;
      const forward = head.y + free * (.39 * sin(phase) - .78 * u * u);
      p.y = lerp(orbit, forward, flight);
      p.z = head.z + lerp(-.34 * sin(2 * a) - .69 * u, free * (.8 * cos(phase) - .81 * u), flight);
      s.r = scale * (.357 + .04 * cos(u * 16.6 - wave)) * (1 - Math.pow(u, 1.45)) * (.88 + .12 * width);
    }
    for (let i = 0; i <= count; i++) {
      const { p, r, side, up } = sections[i];
      // The coil can stand nearly vertical. Parallel-transport the side
      // vector through that turn instead of flipping the belly at its tip.
      along.subVectors(sections[min(count, i + 1)].p, sections[max(0, i - 1)].p).normalize();
      if (i === 0) side.crossVectors(along, vertical).normalize();
      else side.copy(sections[i - 1].side);
      up.crossVectors(side, along).normalize();
      side.crossVectors(along, up);
      for (let j = 0; j <= sides; j++) {
        const [x, y] = ring[j];
        v.copy(p).addScaledVector(up, r * x).addScaledVector(side, r * y);
        pos.setXYZ(i * (sides + 1) + j, v.x, v.y, v.z);
      }
    }
    pos.needsUpdate = true;
  }
  return { mesh, sections, pose, dispose() { material.dispose(); geometry.dispose(); } };
}

// Wind the charged channels onto the guard. After launch the same motion
// travels down the spine as a blue return stroke, opposite the sword.
function channels(ink: Ink, settings: FlashSettings, tube: ReturnType<typeof spineTube>) {
  const p = new V(), tip = new V();
  const randomValue = random(1741);
  const paths = Array.from({ length: 6 }, (_, i) => ({
    phase: i * 2.34,
    rough: Array.from({ length: 97 }, () => randomValue() - .5),
  }));
  function charge(f: number, guard: T.Vector3) {
    const field = ease(17, 32, f) * (1 - ease(39, 51, f));
    if (!field) return;
    for (let i = 0; i < paths.length; i++) {
      const { phase, rough } = paths[i];
      const spark = i < 2 ? 1 : min(1, max(0, settings.branches * 4 - i + 2));
      const lift = .5 + .5 * cos(phase + f * .39);
      const glow = spark * field * (.12 + .95 * lift);
      if (glow < .04) continue;
      const radius = (.84 + .74 * field) * (1 - .47 * ease(44, 48, f));
      for (let j = 0; j <= 36; j++) {
        const u = j / 36, a = phase + u * 2.45 - f * .118;
        const w = sin(u * PI);
        const edge = u * radius * (1 + .13 * sin(16 * u + phase) + .025 * rough[j]);
        const jag = w * (.13 * sin(21 * u + phase) + rough[j] * .16);
        p.set(guard.x + cos(a) * edge + jag, max(.025, guard.y + sin(a) * edge + .15 * u + jag),
          guard.z + sin(5 * u + phase) * .52 * u + .08);
        ink.point(p, settings.boltWidth * (.013 + .032 * w) * (.74 + .52 * rough[j]),
          glow * (1 - ease(.71, 1, u)), i === 4 && f > 37 ? wakeGold : 0, j === 0);
      }
    }
  }
  function trail(f: number, power: number) {
    const { sections } = tube;
    const w = settings.boltWidth;
    for (let j = 0; j < paths.length; j++) {
      const { phase, rough } = paths[j];
      const strength = power * (j < 3 ? 1 : min(1, max(0, settings.branches * 3 - j + 3)));
      if (strength < .005) continue;
      for (let k = 0; k <= count; k++) {
        const { u, p: center, r, up, side } = sections[k];
        const twist = u * (j % 2 ? -6 : 7.9) + phase + f * .13;
        const kick = sin(k * .91 + phase - .31 * f);
        const branch = j >= 3 ? 1 : .43;
        const space = r * 1.05 + (.21 + .31 * kick + .36 * rough[k]) * branch * ease(.0, .23, u);
        p.copy(center).addScaledVector(up, cos(twist) * space).addScaledVector(side, sin(twist) * space);
        p.x += .43 * branch * rough[k] * ease(.0, .21, u);
        const life = strength * (1 - ease(.72, 1, u)) * (.63 + .17 * kick);
        ink.point(p, w * (j < 3 ? .052 : .026) * (1 + .7 * rough[k]) * (1 - .67 * u), life,
          j === 0 || (u < .29 && j !== 1) ? wakeGold : 0, k === 0);
      }
    }
    // Pairs of crests open away from the neck and fall into fine branches.
    for (let k = 4; k < count - 1; k += 3) {
      const { p: center, u, r, up, side } = sections[k];
      const lift = .39 + .21 * sin(k * 8.3 - f * .32);
      for (const sign of [-1, 1]) {
        const ray = sign === 1 ? 1 : min(1, settings.branches);
        if (!ray) continue;
        tip.subVectors(sections[k + 1].p, center).normalize();
        for (let i = 0; i < 6; ++i) {
          const a = i / 5;
          const h = a + (i === 2 ? .22 : i === 3 ? -.18 : 0);
          p.copy(center).addScaledVector(up, r * (.52 + sign * .32) + lift * h)
            .addScaledVector(side, sign * (r * .53 + .17 * a)).addScaledVector(tip, (.77 + lift * .5) * a);
          ink.point(p, w * (.019 + r * .21) * (1 - .89 * a), power * ray * (1 - u) * (1 - .52 * a),
            u < .37 ? wakeGold : 0, i === 0);
        }
      }
    }
  }
  return { charge, trail };
}

export function fireGod(performer: Performer, ink: Ink, settings: FlashSettings, contact: T.Vector3) {
  const motion = launch(performer);
  const skull = fireHead(), body = spineTube(), energy = channels(ink, settings, body);
  const root = new T.Group(), head = skull.root;
  root.add(head, body.mesh);
  const guard = new V(), hip = performer.actor.getObjectByName("pelvis")!, anchor = new V();
  function sample(_id: string, f: number, loaded: boolean) {
    motion(f, loaded);
    root.visible = settings.lightning && f > 38 && f < 79;
  }
  function draw(_id: string, f: number) {
    if (!settings.lightning) return;
    if (f < HIT) energy.charge(f, performer.sheath.getWorldPosition(guard));
    if (f <= 38 || f >= 79) return;
    hip.getWorldPosition(anchor);
    const born = ease(38, 47, f), fade = ease(68.5, 79, f);
    const dive = ease(55, 60, f) * (1 - ease(60.7, 64, f));
    const cast = ease(46, 54, f), strike = ease(59.4, 60, f) * (1 - ease(61, 62, f));
    const x = anchor.x + .34 - cast * 1.23 + .82 * ease(61.3, 65, f) - fade * .15;
    // Roll upstage while the fighter is airborne. Its back and elbows
    // must remain in front of both the scales and their lightning sheaths.
    const upstage = ease(39, 49, f) * (1 - ease(55, 60, f));
    head.position.set(lerp(x, contact.x + 1.11, strike), rise(f),
      -.84 + .19 * sin(.21 * f) - .58 * dive + .34 * ease(61, 67, f) - 1.11 * upstage);
    head.rotation.set(.08 * sin(.31 * f), .16 + .22 * sin(f * .17), .26 * dive - .26 * fade - .08 * cos(f * .26), "YZX");
    const scale = (.47 + .64 * born) * (1 - .16 * fade);
    head.scale.setScalar(scale);
    const erosion = 1 - born + fade;
    skull.pose(f, ease(43, 55, f) * (1 - ease(63, 72, f)), erosion);
    body.pose(f, head.position, scale, erosion, settings.boltWidth);
    energy.trail(f, born * (1 - fade) * (.48 + .52 * ease(55, 62, f)));
  }
  return {
    root, sample, draw,
    dispose() {
      root.removeFromParent();
      skull.dispose();
      body.dispose();
    },
  };
}
