import type { bindSwordRig } from "./sword-rig";
import type { JumpMotor } from "./jump";
import { terrainHeight } from "./landscape";
import * as T from "three";
import { createYaeMotion } from "./yae-motion";
import { motion } from "./quinn-motion";
import type { createMeadow } from "./meadow";
import { cloudRegalia, cloudSilk, type Eclipse } from "./cloud-regalia";

// Each pair is a measured grip/tip sample. Fill the gaps with a cubic
// curve at low frame rates, then taper by real age, not frame number.
function ribbon(color: T.IUniform, glow: T.IUniform, flame: T.IUniform) {
  const n = 96,
    pairs = n * 3;
  const samples = Array.from({ length: n }, () => ({
    a: new T.Vector3(),
    b: new T.Vector3(),
    time: -10,
    speed: 0,
    stroke: 0,
  }));
  const g = new T.BufferGeometry();
  const pos = new T.BufferAttribute(new Float32Array(pairs * 6), 3).setUsage(T.DynamicDrawUsage);
  const shape = new T.BufferAttribute(new Float32Array(pairs * 6), 3).setUsage(T.DynamicDrawUsage);
  const indices: number[] = [];
  for (let i = 0; i < 2 * pairs - 2; i += 2) indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  g.setIndex(indices);
  g.setAttribute("position", pos);
  g.setAttribute("ribbon", shape);
  const mat = new T.ShaderMaterial({
    uniforms: { color, glow, flame },
    side: T.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    depthWrite: false,
    vertexShader: `
      attribute vec3 ribbon;
      varying vec3 arc;
      void main(){arc=ribbon;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      varying vec3 arc;
      uniform vec3 color;
      uniform float glow,flame;
      // Use stroke coordinates rather than screen noise. Thin lines lose
      // coverage, not contrast stability, when viewed nearly edge-on.
      float line(float offset, float width, float aa){
        return (1.-smoothstep(max(0.,width-aa),width+aa,abs(offset)))*min(1.,width/aa);
      }
      void main(){
        float x=arc.x, t=arc.y, speed=arc.z;
        float age=t/(.64+.36*speed);
        float lift=smoothstep(.08,.89,age);
        float pressure=.42+.58*speed;
        float taper=(1.-lift*.9)*pressure;
        float a=.013*sin(8.*t+1.1);
        float d=x-(.927+a-.021*lift);
        float aa=max(.001,.6*fwidth(d));
        float ink=d/max(.19,taper);
        float grain=sin(ink*89.+6.*t+1.8*sin(ink*47.-3.*t));
        float brush=.5+.5*grain*(1.-smoothstep(.015,.066,fwidth(ink)));
        float core=line(d,.019*taper,aa);
        float hem=line(d-.046+.022*lift,.004*taper,aa);
        float thread=line(d+(.19+.075*sin(t*6.))*taper,.009*taper,aa);
        float curl=line(d+(.35-.19*sin(4.*t+.5))*taper,.004*taper,aa);
        float wash=smoothstep(-.49,-.015,ink)*(1.-smoothstep(-.04,.031,ink));
        float dry=wash*(.16+.84*smoothstep(.29,.88,brush+.19*(1.-lift)));
        float split=line(d+(.51-.31*lift)*taper,.015*taper,aa);
        float halo=exp2(-19.*abs(ink));
        float fade=(1.-smoothstep(.19,1.,age))*pressure*glow;
        float hot=clamp(flame,0.,1.);
        vec3 tint=mix(vec3(.12,.57,1.),color,hot);
        vec3 body=mix(tint,vec3(.98,.009,.016),hot*(.79+.2*lift));
        vec3 silk=mix(vec3(.64,.94,1.),vec3(1.,.63,.19),hot);
        vec3 radiance=body*(.77*dry+.39*halo+.72*curl+.85*split)+silk*(1.1*thread+.86*hem+.34*halo)
                      +vec3(1.,.96,.76)*core;
        float opacity=clamp(fade*(.74*dry+.72*core+.28*halo+.44*thread+.69*split),0.,1.);
        gl_FragColor=vec4(radiance,opacity);
        #include <colorspace_fragment>
        // Pre-multiply after the output transfer, preserving the transparent
        // gaps between hairs even against bright, sunlit grass.
        gl_FragColor.rgb*=fade*min(1.,max(max(radiance.r,radiance.g),radiance.b)*1.52);
      }
    `,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.name = "Sunshard arc";
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  let primed = false;
  mesh.onAfterRender = () => {
    primed = true;
  };
  g.setDrawRange(0, 3);
  let now = 0,
    head = 0,
    stroke = 0,
    active = false;
  const at = (k: number) => samples[(head - k + n) % n];
  const inner = new T.Vector3(),
    outer = new T.Vector3();
  function cubic(dst: T.Vector3, a: T.Vector3, b: T.Vector3, c: T.Vector3, d: T.Vector3, t: number) {
    const t2 = t * t,
      t3 = t * t2;
    return dst
      .copy(b)
      .multiplyScalar(1 - 2.5 * t2 + 1.5 * t3)
      .addScaledVector(a, t2 - 0.5 * t - 0.5 * t3)
      .addScaledVector(c, 0.5 * t + 2 * t2 - 1.5 * t3)
      .addScaledVector(d, 0.5 * (t3 - t2));
  }
  function update(dt: number, life: number, a: T.Vector3, b: T.Vector3, draw: boolean, present: boolean) {
    now += dt;
    if (life <= 0 || glow.value <= 0) {
      if (active || mesh.visible) stroke++;
      active = false;
      mesh.visible = false;
      return;
    }
    if (draw && dt > 0) {
      if (!active) stroke++;
      const prev = at(0);
      head = (head + 1) % n;
      const p = at(0);
      p.a.copy(a);
      p.b.copy(b);
      p.time = now;
      p.stroke = stroke;
      p.speed = active ? T.MathUtils.smoothstep(b.distanceTo(prev.b) / dt, 1, 15) : 0.32;
    }
    active = draw;
    if (!present) return;
    let count = 0;
    for (; count < n; count++) {
      const p = at(count);
      if (p.stroke !== stroke || now - p.time >= life * (0.64 + 0.36 * p.speed)) break;
    }
    mesh.visible = count > 1 || !primed;
    if (count < 2) return;
    let used = 0;
    for (let i = 0; i < count - 1; i++) {
      const p = at(Math.max(0, i - 1)),
        q = at(i),
        r = at(i + 1),
        s = at(Math.min(count - 1, i + 2));
      const steps = Math.min(3, 1 + Math.floor(q.b.distanceTo(r.b) / 0.12));
      for (let k = i ? 1 : 0; k <= steps; k++) {
        const t = k / steps;
        cubic(inner, p.a, q.a, r.a, s.a, t);
        cubic(outer, p.b, q.b, r.b, s.b, t);
        const speed = T.MathUtils.lerp(q.speed, r.speed, t);
        const f = (now - T.MathUtils.lerp(q.time, r.time, t)) / life;
        const z = used++ * 2;
        // Keep the luminous edge on the sampled tip, not an extrapolated path.
        inner.lerp(outer, 0.44 - 0.35 * speed + 0.24 * f);
        pos.setXYZ(z, inner.x, inner.y, inner.z);
        pos.setXYZ(z + 1, outer.x, outer.y, outer.z);
        shape.setXYZ(z, 0, f, speed);
        shape.setXYZ(z + 1, 1, f, speed);
      }
    }
    pos.needsUpdate = shape.needsUpdate = true;
    g.setDrawRange(0, (used - 1) * 6);
  }
  return {
    mesh,
    update,
    reset() {
      stroke++;
      active = false;
      mesh.visible = false;
    },
  };
}

const V = T.Vector3,
  Q = T.Quaternion;
const up = new V(0, 1, 0);
const smooth = T.MathUtils.smoothstep;
const mix = T.MathUtils.lerp;
function pulse(t: number, start: number, peak: number, end: number) {
  return smooth(t, start, peak) * (1 - smooth(t, peak, end));
}

export const swordTiming = [
  { duration: 1, chainAt: 0.565 },
  { duration: 0.94, chainAt: 0.565 },
  { duration: 1.21, chainAt: 0.72 },
] as const;

// Keep character-space motion and grip solving independent of the grass,
// trail renderer and fire system. The caller supplies the contact surface.
export function createSwordMotion(
  actor: T.Group,
  rig: ReturnType<typeof bindSwordRig>,
  jump: JumpMotor,
  blade: ReturnType<typeof cloudRegalia>,
  groundHeight: (x: number, z: number) => number,
) {
  const { lumbar, shoulder, spine, arm, elbow, hand, left, forearm, pelvis, neck, chest, leftHand, socket, fingers } = rig;
  const yae = rig.yaeGesture;
  const gestureMotion = yae && createYaeMotion();
  // Both poses use the same contact frames and grip solver. Tune the amount
  // of weight transfer and the resting arm directions independently.
  const style = yae
    ? {
        step: 0.065, kneeOut: 0.13, depth: 0.39, transfer: 0.61, twist: 1, pitch: 0.46,
        bow: [0.09, 0.09, 0.19], recover: [0.49, 0.905],
        upperX: -0.91, upperZ: -0.19, lowerY: -0.81, lowerZ: 0.63,
      }
    : {
        step: 0.14, kneeOut: 0.43, depth: 1, transfer: 1, twist: 1.32, pitch: 1,
        bow: [0.29, 0.17, 0.47], recover: [0.44, 0.77],
        upperX: -0.34, upperZ: -0.13, lowerY: -0.77, lowerZ: 0.62,
      };
  hand.add(socket);
  const inverseSocket = socket.quaternion.clone().invert();
  // Restore the animation layer before the next mixer evaluation. Tracks
  // that Three skips on an unchanged frame must never accumulate a rotation.
  const layer = [
    hand,
    ...fingers.map(({ b }) => b),
    pelvis,
    lumbar,
    shoulder,
    spine,
    chest,
    neck,
    arm,
    elbow,
    left,
    forearm,
    ...(yae ? [leftHand, ...yae.fingers] : []),
    ...rig.legs.flatMap(({ thigh, calf, foot }) => [thigh, calf, foot]),
  ].map((b) => ({ b, q: b.quaternion.clone() }));
  function restore() {
    pelvis.position.copy(restHip);
    for (const { b, q } of layer) b.quaternion.copy(q);
  }
  const from = new V(),
    to = new V(),
    axis = new V(),
    target = new V(),
    basis = new Q(),
    rotation = new Q();
  function turn(b: T.Object3D, q: T.Quaternion, weight: number) {
    b.parent!.getWorldQuaternion(basis);
    rotation.copy(basis).invert().multiply(q).multiply(basis).multiply(b.quaternion);
    b.quaternion.slerp(rotation, weight);
  }
  const delta = new Q();
  function aim(b: T.Object3D, end: T.Object3D, x: number, y: number, z: number, w: number) {
    b.getWorldPosition(from);
    end.getWorldPosition(to);
    target.set(x, y, z).normalize().applyQuaternion(actor.quaternion);
    turn(b, delta.setFromUnitVectors(to.sub(from).normalize(), target), w);
  }
  // Plant ankles in the locomotion pose while shifting the hips. Each leg
  // keeps its sampled lengths and foot rotation, including during a run.
  const legs = rig.legs.map((leg, i) => ({
    ...leg,
    ankle: new V(),
    orient: new Q(),
    sign: i ? -1 : 1,
    upper: 0,
    lower: 0,
  }));
  const hip = new V(),
    knee = new V(),
    axisLeg = new V(),
    pole = new V(),
    shift = new V(),
    endLeg = new V();
  const restHip = pelvis.position.clone();
  function stance(twist: number, depth: number, lateral: number, forward: number, stanceBlend: number, poise: number) {
    if (!depth && !twist && !stanceBlend && !poise) return;
    for (const leg of legs) {
      leg.thigh.getWorldPosition(hip);
      leg.calf.getWorldPosition(knee);
      leg.foot.getWorldPosition(leg.ankle);
      leg.foot.getWorldQuaternion(leg.orient);
      leg.upper = hip.distanceTo(knee);
      leg.lower = knee.distanceTo(leg.ankle);
    }
    shift.set(lateral - 0.065 * poise, -depth - 0.012 * poise, forward).applyQuaternion(actor.quaternion);
    pelvis.getWorldPosition(hip).add(shift);
    pelvis.position.copy(pelvis.parent!.worldToLocal(hip));
    turn(pelvis, delta.setFromAxisAngle(up, twist * 0.32 + 0.18 * poise), 1);
    let lowerBy = 0;
    for (const leg of legs) {
      leg.thigh.getWorldPosition(hip);
      // Keep the supporting foot on its locomotion key. Only the
      // free foot takes a short lifted step, never both feet sliding.
      if (leg.sign > 0) {
        shift
          .set(
            style.step * stanceBlend - 0.093 * poise,
            0.063 * Math.sin(Math.PI * stanceBlend),
            0.17 * stanceBlend + 0.105 * poise,
          )
          .applyQuaternion(actor.quaternion);
        leg.ankle.add(shift);
        if (stanceBlend > 0)
          leg.ankle.y += (groundHeight(leg.ankle.x, leg.ankle.z) - actor.position.y) * stanceBlend;
      }
      // Limit the high pose to the intersection of both legs' reachable
      // ranges. Otherwise a planted ankle floats during the wind-up.
      if (stanceBlend > 0) {
        const reach = leg.upper + leg.lower - 0.004;
        const dx = hip.x - leg.ankle.x,
          dz = hip.z - leg.ankle.z;
        lowerBy = Math.max(
          lowerBy,
          hip.y - leg.ankle.y - Math.sqrt(Math.max(0, reach * reach - dx * dx - dz * dz)),
        );
      }
    }
    if (lowerBy > 0) {
      pelvis.getWorldPosition(hip);
      hip.y -= lowerBy;
      pelvis.position.copy(pelvis.parent!.worldToLocal(hip));
    }
    for (const leg of legs) {
      leg.thigh.getWorldPosition(hip);
      axisLeg.subVectors(leg.ankle, hip);
      const len = Math.max(0.01, Math.min(axisLeg.length(), leg.upper + leg.lower - 0.0001));
      axisLeg.normalize();
      pole.set(leg.sign * style.kneeOut, 0, 1).applyQuaternion(actor.quaternion);
      pole.addScaledVector(axisLeg, -pole.dot(axisLeg)).normalize();
      const along = (len * len + leg.upper ** 2 - leg.lower ** 2) / (2 * len);
      knee
        .copy(hip)
        .addScaledVector(axisLeg, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, leg.upper ** 2 - along ** 2)));
      leg.calf.getWorldPosition(endLeg);
      turn(leg.thigh, delta.setFromUnitVectors(endLeg.sub(hip).normalize(), knee.sub(hip).normalize()), 1);
      leg.calf.getWorldPosition(knee);
      leg.foot.getWorldPosition(endLeg);
      turn(
        leg.calf,
        delta.setFromUnitVectors(endLeg.sub(knee).normalize(), leg.ankle.sub(knee).normalize()),
        1,
      );
      leg.foot.parent!.getWorldQuaternion(basis);
      leg.foot.quaternion.copy(basis.invert().multiply(leg.orient));
    }
  }
  const base = new V(),
    tip = new V(),
    previous = new V(),
    previousBase = new V(),
    contact = new V(),
    sample = new V();
  let elapsed = 1,
    combo = 0,
    queued = false,
    sweeping = false,
    idle = 0;
  let caught = false,
    hold = 0,
    travel = 0;
  // Authoring time differs between the three source clips. Align the
  // contact beats, playing the horizontal return in the other direction.
  const phases = [
    [0, 0.332, 0.477, 1],
    [0.62, 0.362, 0.183, 0],
    [0, 0.484, 0.606, 1],
  ];
  const frame = yae ? new Array<number>(15).fill(0) : motion[0][0].slice();
  const start = frame.slice();
  const slot = yae ? new Q() : new Q().fromArray(frame, 15);
  const previousSlot = slot.clone(),
    nextSlot = new Q();
  const armDirection = new V(),
    shoulderDirection = new V();
  const ready = new Q().setFromAxisAngle(up, -0.67).multiply(slot).normalize();
  gestureMotion?.idle(0, ready);
  gestureMotion?.settle();
  // Two cascaded exponential responses carry angular momentum through
  // sparse source keys and interrupted recoveries, in character space.
  const lead = ready.clone(),
    follow = ready.clone();
  // Let the free arm finish its gesture even if movement input stops abruptly.
  let restBlend = 1;
  const freeArm = yae ? [left, forearm, leftHand].map((b) => ({ b, rotation: new Q() })) : [];
  let armReady = false;
  let stepWeight = 0,
    startStep = 0;
  let weight = 0,
    startWeight = 0;
  function samplePose(t: number) {
    const fade = smooth(t, 0, 0.156);
    const release = smooth(t, style.recover[0], style.recover[1]);
    weight = mix(startWeight, 1, fade) * (1 - release);
    if (gestureMotion) {
      if (release >= 1) {
        gestureMotion.settle();
        frame.fill(0);
        slot.copy(ready);
        return;
      }
      gestureMotion.sample(combo, t, fade, release, frame, slot);
      for (let i = 0; i < 9; i++) frame[i] = mix(start[i], frame[i], fade);
      return;
    }
    const keys = phases[combo];
    // Preserve each clip's anticipation but distribute the sparse, fast
    // part over the actual contact window. Recover without replaying it.
    const phase =
      t < 0.18
        ? mix(keys[0], keys[1], smooth(t, 0, 0.18))
        : t < 0.4
          ? mix(keys[1], keys[2], smooth(t, 0.18, 0.4))
          : mix(keys[2], keys[3], smooth(t, 0.4, 0.8));
    const clip = motion[combo];
    const index = phase * (clip.length - 1);
    const lo = Math.floor(index),
      a = clip[lo],
      b = clip[Math.min(lo + 1, clip.length - 1)];
    const f = index - lo;
    for (let i = 0; i < 15; i++) frame[i] = mix(start[i], mix(a[i], b[i], f), fade);
    slot
      .fromArray(a, 15)
      .normalize()
      .slerp(nextSlot.fromArray(b, 15).normalize(), f)
      .slerp(previousSlot, 1 - fade)
      .slerp(ready, release);
  }
  function begin(index: number) {
    gestureMotion?.begin();
    for (let i = 0; i < 15; i++) start[i] = frame[i];
    previousSlot.copy(slot);
    startWeight = weight;
    startStep = stepWeight;
    combo = index;
    elapsed = 0;
    queued = false;
    caught = false;
  }
  const clipDuration = () => swordTiming[combo].duration;
  const beatDuration = () => swordTiming[combo].chainAt;
  function swing() {
    if (elapsed < beatDuration()) queued = true;
    else begin(elapsed < 0.9 ? (combo + 1) % 3 : 0);
  }
  function update(
    dt: number,
    held: boolean,
    reduced: boolean,
    clip: (x: number, z: number, dx: number, dz: number, first: boolean) => boolean,
    speed = 0,
  ) {
    restHip.copy(pelvis.position);
    for (const { b, q } of layer) q.copy(b.quaternion);
    idle += dt;
    const delay = Math.min(dt, hold);
    hold -= delay;
    elapsed += dt - delay * 0.82;
    const beat = beatDuration();
    if ((held || queued) && elapsed >= beat) {
      const residual = elapsed < 0.9 ? elapsed - beat : 0;
      begin(elapsed < 0.9 ? (combo + 1) % 3 : 0);
      elapsed = residual;
    }
    const finish = combo === 2,
      reverse = combo === 1,
      side = reverse ? -1 : 1;
    const t = elapsed / clipDuration();
    gestureMotion?.idle(reduced ? 0 : idle, ready);
    samplePose(t);
    const moving = smooth(speed, 0.1, 2.3);
    const twist = frame[0] * style.twist * weight;
    // The three support patterns are deliberately different: step and sink,
    // rebound across the stance, then a high anticipation and a late catch.
    // Their extra offsets vanish before the earliest chained transition.
    const brace = pulse(t, 0, 0.137, 0.27) * weight;
    const drive = pulse(t, 0.145, finish ? 0.353 : 0.296, 0.558) * weight;
    const settle = pulse(t, 0.28, 0.414, 0.558) * weight;
    const bow = pulse(t, 0.185, finish ? 0.375 : 0.33, 0.558) * weight;
    const dip = drive + 0.27 * settle;
    const air = jump.air,
      load = jump.compression,
      ground = 1 - air;
    const baseDepth = 0.068 * weight;
    const compression = finish
      ? -0.048 * brace + 0.215 * drive + 0.031 * settle
      : reverse
        ? 0.105 * brace + 0.035 * drive + 0.07 * settle
        : 0.046 * brace + 0.137 * drive + 0.034 * settle;
    // Landing and a simultaneous strike share the same available knee bend.
    const attackDepth = (baseDepth + compression) * style.depth * (1 - 0.26 * moving) * ground;
    const depth = attackDepth * (1 - 0.65 * load) + 0.215 * load;
    const lateral = side * ((finish ? 0.085 : 0.111) * drive - 0.078 * brace + 0.036 * settle);
    const forward = (finish ? 0.167 : 0.129) * drive - 0.073 * brace + 0.047 * settle;
    stepWeight = mix(startStep, 1, smooth(t, 0, 0.224)) * (1 - smooth(t, 0.6, 0.765));
    const transfer = (1 - 0.65 * moving) * ground * style.transfer;
    const standing = 1 - smooth(speed, 0.05, 1.45);
    const poise = yae ? standing * ground * (1 - load) * (1 - stepWeight) : 0;
    stance(
      twist * ground,
      depth,
      lateral * transfer,
      forward * transfer - 0.077 * load,
      stepWeight * (1 - moving) * ground,
      poise,
    );

    axis.set(1, 0, 0).applyQuaternion(actor.quaternion);
    const lean =
      style.bow[combo] * bow +
      (finish ? -0.135 : 0.103) * brace +
      0.08 * settle +
      (0.38 - 0.24 * bow) * load +
      0.14 * air;
    if (lean || weight) {
      turn(lumbar, delta.setFromAxisAngle(axis, 0.61 * lean), 1);
      turn(chest, delta.setFromAxisAngle(axis, frame[1] * weight * style.pitch + 0.39 * lean), 1);
      turn(neck, delta.setFromAxisAngle(axis, -0.52 * lean), 1);
    }
    if (air > 0) {
      // Retarget the directions from KayKit Jump_Idle, not its root motion.
      // Break symmetry at the apex, then open both knees for contact.
      const apex = 1 - Math.abs(jump.ascent);
      for (const leg of legs) {
        const l = leg.sign > 0;
        const thigh = T.MathUtils.degToRad(l ? 35 - 4 * apex : 51 - 9 * apex + 11 * moving);
        const shin = T.MathUtils.degToRad(l ? -39 + 26 * apex : -57 - 24 * apex);
        aim(leg.thigh, leg.calf, 0.115 * leg.sign, -Math.cos(thigh), Math.sin(thigh), air);
        aim(leg.calf, leg.foot, 0, -Math.cos(shin), Math.sin(shin), air);
      }
      aim(left, forearm, 0.65, -0.46, 0.46, air * (1 - weight));
      aim(forearm, leftHand, 0.22, 0.45, 0.74, air * (1 - weight));
    }
    if (weight > 0) {
      turn(lumbar, delta.setFromAxisAngle(up, 0.32 * twist), 1);
      turn(spine, delta.setFromAxisAngle(up, 0.48 * twist), 1);
      turn(shoulder, delta.setFromAxisAngle(up, 0.22 * dip - 0.14 * twist), 1);
      axis.set(0, 0, 1).applyQuaternion(actor.quaternion);
      turn(chest, delta.setFromAxisAngle(axis, -0.145 * twist + 0.105 * side * (brace - bow)), 1);
      turn(neck, delta.setFromAxisAngle(up, -0.72 * twist), 1);
      if (!yae) {
        aim(left, forearm, frame[9] + 0.28 * bow, frame[10], frame[11] - 0.28 * bow, weight * 0.9);
        aim(forearm, leftHand, frame[12] * 0.65, frame[13], frame[14] + 0.28, weight * 0.9);
      }
    }
    if (yae) {
      // Counterpose the shoulders against the supporting hip. Keep the gaze
      // level through the turn and let the free wrist describe a wider arc.
      const targetRest = jump.active ? 0 : standing;
      restBlend = armReady ? T.MathUtils.damp(restBlend, targetRest, 9, dt) : targetRest;
      const rest = restBlend * (1 - weight);
      const breath = reduced ? 0 : Math.sin(idle * 1.85);
      turn(lumbar, delta.setFromAxisAngle(up, -0.35 * rest), 1);
      turn(spine, delta.setFromAxisAngle(up, -0.38 * rest), 1);
      turn(neck, delta.setFromAxisAngle(up, 0.48 * rest), 1);
      axis.set(0, 0, 1).applyQuaternion(actor.quaternion);
      turn(lumbar, delta.setFromAxisAngle(axis, -0.15 * rest), 1);
      turn(chest, delta.setFromAxisAngle(axis, 0.24 * rest), 1);
      turn(neck, delta.setFromAxisAngle(axis, (0.14 + 0.017 * breath) * rest - 0.08 * twist), 1);
      const gesture = rest + weight;
      const lift = finish ? brace * 0.65 : reverse ? bow * 0.48 : -0.26 * bow;
      const open = 1.86 * weight + 0.22 * settle - lift;
      aim(left, forearm, 0.48 + 0.47 * weight, -0.81 + 0.33 * weight + lift,
        0.41 - 0.67 * weight - 0.28 * twist, gesture);
      aim(forearm, leftHand, Math.sin(open - 0.61), Math.cos(open - 0.61),
        0.19 + 0.025 * breath - 0.72 * weight, gesture);
      aim(leftHand, yae.knuckle, Math.sin(open - 0.44), Math.cos(open - 0.44) - 0.69 * weight,
        -0.44 + 0.27 * weight, gesture);
      for (let i = 0; i < yae.fingers.length; i++) {
        yae.fingers[i].rotateZ((-0.22 + i * 0.13 - 0.09 * bow) * gesture);
      }
    }

    // The chibi source has much shorter upper arms. Open the elbow
    // on extension, keeping the original wrist roll and each avatar's bone lengths.
    const extension = smooth(t, 0.14, 0.29) * (1 - smooth(t, 0.35, 0.54));
    const followThrough = pulse(t, finish ? 0.23 : 0.16, finish ? 0.376 : 0.32, 0.555);
    armDirection.fromArray(frame, 6);
    shoulderDirection.fromArray(frame, 3);
    if (!yae) {
      armDirection.y -= (finish ? 0.36 : 0.23) * followThrough;
      armDirection.z += 0.22 * extension;
      shoulderDirection.lerp(armDirection, 0.12 + 0.29 * extension);
      shoulderDirection.z += 0.17 * extension;
      if (finish) shoulderDirection.y += 0.6 * smooth(t, 0, 0.16) * (1 - smooth(t, 0.19, 0.31));
    }
    aim(
      arm,
      elbow,
      mix(style.upperX - 0.35 * air, shoulderDirection.x, weight),
      mix(-1, shoulderDirection.y, weight),
      mix(style.upperZ - 0.49 * air - 0.4 * load, shoulderDirection.z, weight),
      0.78 + 0.22 * weight,
    );
    aim(
      elbow,
      hand,
      mix(-0.36, armDirection.x, weight),
      mix(style.lowerY, armDirection.y, weight),
      mix(style.lowerZ, armDirection.z, weight),
      0.88 + 0.12 * weight,
    );
    for (const { b, q } of fingers) b.quaternion.copy(q);
    // Solve for the hand first. Limit radial deviation on the *actual*
    // retargeted forearm, not in the shorter source character's bind pose.
    elbow.getWorldPosition(from);
    hand.getWorldPosition(to);
    const fore = to.sub(from).normalize();
    if (t >= 0.92) {
      lead.copy(ready);
      follow.copy(ready);
    } else {
      const response = 1 - Math.exp(-dt * 49);
      lead.slerp(slot, response);
      follow.slerp(lead, response);
    }
    rotation.copy(actor.quaternion).multiply(follow);
    // Continue the hand's arc after the hips have arrested the descent.
    // Keep the socket rigid and apply the wrist limit after this correction.
    if (!yae && followThrough > 0) {
      target.copy(up).applyQuaternion(rotation);
      axis.crossVectors(up, target).normalize();
      const pitch = (finish ? 0.82 : reverse ? 0.29 : 0.19) * followThrough;
      rotation.premultiply(delta.setFromAxisAngle(axis, pitch));
    }
    rotation.multiply(inverseSocket);
    target.set(1, 0, 0).applyQuaternion(rotation);
    const deviation = target.angleTo(fore);
    if (deviation > 0.47) {
      const limit = 0.47 + 0.18 * (1 - Math.exp(-5.56 * (deviation - 0.47)));
      delta.identity().slerp(basis.setFromUnitVectors(target, fore), 1 - limit / deviation);
      rotation.premultiply(delta);
    }
    hand.parent!.getWorldQuaternion(basis);
    hand.quaternion.copy(basis.invert()).multiply(rotation).normalize();
    if (yae) {
      // Filter in parent space so the sleeve follows a turn immediately,
      // while the elbow and fingertips settle a fraction of a beat later.
      const response = armReady ? 1 - Math.exp(-dt * (10 + weight * 3)) : 1;
      for (const joint of freeArm) {
        joint.rotation.slerp(joint.b.quaternion, response);
        joint.b.quaternion.copy(joint.rotation);
      }
      armReady = true;
    }
    const grip = socket.getWorldPosition(blade.mesh.position);
    socket.getWorldQuaternion(blade.mesh.quaternion);
    axis.copy(up).applyQuaternion(blade.mesh.quaternion);
    blade.pulse.value += dt * (reduced ? 0.22 : 1);
    base.copy(grip).addScaledVector(axis, 0.19);
    tip.copy(grip).addScaledVector(axis, 1.16);
    const strike = t >= 0.216 && t < 0.438;
    travel = 0;
    if (strike && dt > 0 && (!sweeping || previous.distanceToSquared(tip) > 0.0016)) {
      if (!sweeping) {
        previous.copy(tip);
        previousBase.copy(base);
      }
      travel = previous.distanceTo(tip);
      const steps = 1 + Math.floor(travel / 0.125);
      const dx = tip.x - previous.x,
        dz = tip.z - previous.z;
      const dist = Math.hypot(dx, dz);
      for (let i = 1; i <= steps; i++) {
        sample.lerpVectors(previous, tip, i / steps);
        contact.lerpVectors(previousBase, base, i / steps);
        for (let k = 0.2; k <= 1; k += 0.2) {
          if (finish && mix(contact.y, sample.y, k) - actor.position.y > 0.76) continue;
          const hit = clip(
            mix(contact.x, sample.x, k),
            mix(contact.z, sample.z, k),
            dist > 0.001 ? dx / dist : -side * Math.cos(actor.rotation.y),
            dist > 0.001 ? dz / dist : side * Math.sin(actor.rotation.y),
            !caught,
          );
          if (hit && !caught) {
            caught = true;
            if (!reduced) hold = finish ? 0.035 : 0.021;
          }
        }
      }
      previous.copy(tip);
      previousBase.copy(base);
    }
    sweeping = strike;
    if (dt > 0) {
      const speed = strike ? smooth(travel / dt, 1, 15) : 0;
      blade.rush.value = mix(blade.rush.value, reduced ? 0 : speed, 1 - Math.exp(-dt * 28));
    }
    return t;
  }
  return {
    base,
    tip,
    begin,
    get idle() {
      return idle;
    },
    get active() {
      return elapsed < (yae ? clipDuration() * 0.92 : 1) || queued;
    },
    get travel() {
      return travel;
    },
    restore,
    swing,
    update,
    cancel() {
      queued = false;
    },
    reset() {
      hold = 0;
      elapsed = 1;
      restBlend = 1;
      armReady = false;
      combo = 0;
      weight = startWeight = stepWeight = startStep = 0;
      gestureMotion?.idle(0, ready);
      gestureMotion?.settle();
      slot.copy(ready);
      lead.copy(ready);
      follow.copy(ready);
      queued = sweeping = false;
      idle = blade.pulse.value = blade.rush.value = 0;
    },
    dispose() {
      restore();
      socket.removeFromParent();
    },
  };
}

export function flameArc(
  meadow: ReturnType<typeof createMeadow>,
  actor: T.Group,
  rig: ReturnType<typeof bindSwordRig>,
  jump: JumpMotor,
  model: Eclipse,
) {
  const { uniforms: u, values: v } = meadow;
  const blade = cloudRegalia(meadow, model), silk = cloudSilk(meadow);
  const trail = ribbon(u.emberColor, u.swordGlow, u.swordFlame);
  meadow.root.add(blade.mesh, silk.mesh, trail.mesh);
  const motion = createSwordMotion(actor, rig, jump, blade, terrainHeight);
  const { base, tip } = motion;
  const center = new V();
  // Let paused edits change the bounce without resampling the pose.
  function syncLight() {
    center.lerpVectors(base, tip, 0.56);
    const radiance = u.swordFlame.value * u.swordGlow.value;
    const power = Math.min(1.35, radiance * (0.69 + 0.24 * blade.rush.value));
    u.bladeLight.value.set(center.x, center.z, center.y, power);
  }
  return {
    base,
    tip,
    syncLight,
    get active() { return motion.active; },
    get travel() { return motion.travel; },
    restore: motion.restore,
    swing: motion.swing,
    cancel: motion.cancel,
    update(dt: number, held: boolean, reduced: boolean, clip: Parameters<typeof motion.update>[3], speed = 0, present = true) {
      const t = motion.update(dt, held, reduced, clip, speed);
      if (present) syncLight();
      silk.update(blade.mesh, dt, motion.idle, reduced, present);
      trail.update(dt, v.swordTrail * (reduced ? 0.45 : 1), base, tip, t >= 0.168 && t < 0.47, present);
    },
    reset() {
      motion.reset();
      silk.reset();
      trail.reset();
    },
    show(value: boolean) {
      blade.mesh.visible = silk.mesh.visible = value;
      if (!value) {
        silk.reset();
        trail.reset();
      }
    },
    dispose() {
      motion.dispose();
      blade.mesh.removeFromParent();
      blade.mesh.material.dispose();
      for (const mesh of [silk.mesh, trail.mesh]) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      u.bladeLight.value.w = 0;
    },
  };
}
