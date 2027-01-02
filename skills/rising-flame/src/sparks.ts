import * as T from "three";
import { random } from "../../tide-cut/src/motion";
import { launch, type Fighter, type Section } from "./path";
import { FPS, latchFrame } from "./pose";
import type { Contact } from "./impact";

// A single glint catches the guard on the draw and the tip at the reversal.
// It lives in the scene so the sword, body and mirrored camera can occlude it.
export function makeGlint() {
  const gain = { value: 0 };
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: { gain },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: /* glsl */ `
      varying vec2 xy;
      void main() {
        vec4 p = modelViewMatrix[3];
        xy = position.xy*2.;
        p.xy += xy*length(modelViewMatrix[0].xyz);
        gl_Position = projectionMatrix*p;
      }
    `,
      fragmentShader: /* glsl */ `
      varying vec2 xy;
      uniform float gain;
      void main() {
        vec2 p = mat2(.979,.204,-.204,.979)*xy;
        float r = length(p);
        float ray = exp2(-235.*abs(p.y)) + .73*exp2(-270.*abs(p.x));
        float core = exp2(-52.*r) + .44*ray*pow(max(0.,1.-r),4.);
        vec3 c = vec3(8.,5.,2.5)*core + vec3(1.12,.108,.001)*exp2(-10.*r);
        gl_FragColor=vec4(c*gain,1.-smoothstep(.75,1.,r));
        #include <colorspace_fragment>
      }
    `,
    }),
  );
  mesh.name = "Blade glint";
  mesh.renderOrder = 10;
  return {
    mesh,
    draw(origin: T.Vector3, size: number, intensity: number) {
      mesh.visible = intensity > 0.001;
      mesh.position.copy(origin);
      mesh.position.z += 0.055;
      mesh.scale.setScalar(size);
      gain.value = intensity;
    },
    dispose() {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}

// The same instanced quad carries hot steel sparks, peeling tongues,
// foot skids and the small cinders pulled towards the guard.
const spark = 0,
  flake = 1,
  skid = 2,
  thread = 3,
  gather = 4,
  ash = 5,
  skim = 6,
  shear = 7;

export function makeSparks(fighter: Fighter, path: readonly Section[], contact?: Contact) {
  const rand = random(2407);
  const spawn: number[] = [],
    velocity: number[] = [],
    shape: number[] = [];
  const origin = new T.Vector3(),
    impulse = new T.Vector3();
  let first = Infinity,
    last = 0;
  function emit(kind: number, birth: number, life: number, size: number) {
    spawn.push(origin.x, origin.y, origin.z, birth);
    velocity.push(impulse.x, impulse.y, impulse.z, life);
    shape.push(size, rand() * Math.PI * 2, rand() * 1.6, kind);
    first = Math.min(birth, first);
    last = Math.max(birth + life, last);
  }

  fighter.sample(19.6 / FPS);
  origin.copy(fighter.guard);
  for (let i = 0; i < 46; i++) {
    const f = 7 + rand() * 10;
    impulse.set((rand() - 0.5) * 1.48, (rand() - 0.42) * 1.1, (rand() - 0.5) * 0.88);
    emit(gather, f, 19.6 - f, 0.005 + 0.007 * rand());
  }

  // A backward kick off the rear toe and a short forward skid at the plant.
  for (const [f, joint, direction] of [
    [31, "ball_l", 1],
    [35, "ball_r", -1],
  ] as const) {
    fighter.sample(f / FPS);
    fighter.actor.getObjectByName(joint)!.getWorldPosition(origin);
    origin.y += 0.016;
    for (let i = 0; i < 63; i++) {
      const speed = 1.35 + rand() * 6.1;
      const lift = rand() ** 2;
      impulse.set(direction * speed, 0.15 + lift * 2.35, (rand() - 0.5) * speed * 0.84);
      emit(skid, f + 0.85 * rand(), 5 + rand() * 7, 0.006 + 0.012 * lift);
    }
  }
  // Draw the first hot threads from the exposed part of the steel.
  // Their launch points stay where the blade was after the body brakes.
  for (let i = 0; i < 29; i++) {
    const f = 22 + i * 0.55;
    fighter.sample(f / FPS);
    const fast = f >= 31 && f < 35;
    for (let n = 0; n < (fast ? 5 : 2); n++) {
      origin.lerpVectors(fighter.guard, fighter.exposedTip, 0.24 + 0.74 * rand());
      if (fast) {
        impulse.set(4 + rand() * 6, (rand() - 0.56) * 1.05, (rand() - 0.5) * 1.64);
        emit(thread, f, 4 + rand() * 4, 0.006 + rand() * 0.009);
      } else {
        impulse.set(0.45 + rand() * 1.2, 0.4 + rand() * 1.34, rand() - 0.5);
        emit(spark, f, 5 + rand() * 7, 0.005 + rand() * 0.007);
      }
    }
  }

  // Advance by arc length rather than by sample number. A denser portion
  // of the hand path does not suddenly throw more sparks. Each clump
  // inherits its own tangent, speed and arrival time from the moving edge.
  const tangent = new T.Vector3(),
    outward = new T.Vector3();
  let along = 0.06;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    tangent.subVectors(b.tip, a.tip);
    const length = tangent.length();
    if (length < 1e-6) continue;
    tangent.divideScalar(length);
    const speed = (length * FPS) / (b.f - a.f);
    const force = T.MathUtils.smoothstep(speed, 3, 24);
    while (along < length) {
      const t = along / length;
      const f = T.MathUtils.lerp(a.f, b.f, t);
      origin.lerpVectors(a.tip, b.tip, t);
      outward.lerpVectors(a.dir, b.dir, t).normalize();
      const expires = T.MathUtils.lerp(a.expires, b.expires, t);
      const heat = (0.28 + 0.72 * force) * (f < launch ? 1 : 0.67);
      const burst = rand() < 0.2 + 0.43 * heat;
      const count = burst ? 4 + Math.floor(8 * heat) : 2;
      for (let k = 0; k < count; k++) {
        const chip = burst && k === 0;
        const speedAlong = (0.45 + 3.5 * heat) * (0.62 + rand());
        const speedOut = (0.34 + 2.15 * heat) * (0.2 + rand());
        impulse.copy(tangent).multiplyScalar(speedAlong).addScaledVector(outward, speedOut);
        impulse.z += (rand() - 0.5) * (0.72 + 2.44 * heat);
        impulse.y += 0.22;
        if (origin.y < 0.28) impulse.y = Math.abs(impulse.y) * 0.52 + 0.46;
        if (chip) {
          impulse.multiplyScalar(0.55);
          emit(flake, f + 0.4 * rand(), 10 + rand() * 10, 0.045 + rand() * 0.052);
        } else {
          emit(spark, f + rand() * 1.25, 6 + rand() * 11, 0.006 + rand() ** 2 * 0.014);
        }
      }

      // A tongue tears off only after its parent section has formed.
      // The falling rim on the far side cools into a slower upward drift.
      if (rand() < 0.63) {
        const birth = f + 4 + rand() * Math.min(16, expires - f - 6);
        origin.addScaledVector(outward, 0.045 + 0.075 * rand());
        origin.y = Math.max(0.024, origin.y);
        for (let k = 0; k < 3; ++k) {
          impulse
            .copy(tangent)
            .multiplyScalar(0.4 + rand() * 0.86)
            .addScaledVector(outward, 0.35 + rand() * 1.35);
          impulse.y = 0.12 + 0.53 * impulse.y + rand() * 0.8;
          impulse.z += (rand() - 0.5) * 1.84;
          emit(
            k ? ash : flake,
            birth + rand() * 2,
            11 + rand() * 19,
            k ? 0.007 + rand() * 0.01 : 0.052 + rand() * 0.065,
          );
        }
      }
      // Several staggered groups peel off as the stroke breaks apart.
      if (rand() < 0.42) {
        const birth = expires + rand() * 3;
        for (let k = 0; k < 5; k++) {
          impulse
            .copy(tangent)
            .multiplyScalar(0.18 + rand() * 0.93)
            .addScaledVector(outward, 0.18 + rand() * 0.93);
          impulse.y = 0.38 + 0.29 * impulse.y + rand() * 0.96;
          impulse.z += (rand() - 0.5) * 1.53;
          emit(
            k ? ash : flake,
            birth + rand() * 3,
            13 + rand() * 19,
            k ? 0.007 + rand() * 0.012 : 0.05 + rand() * 0.076,
          );
        }
      }
      along += 0.064 + rand() * 0.137;
    }
    along -= length;
  }

  // During the fast part of the cut, the ordinary sparks are still inside
  // the hot band. Cast a few longer strokes along the measured velocity,
  // letting successive groups fan out during the impact itself.
  for (let i = 2; i < path.length && path[i].f < launch; i += 6) {
    const sample = path[i];
    tangent.subVectors(sample.tip, path[i - 2].tip);
    const speed = (tangent.length() * FPS) / (sample.f - path[i - 2].f);
    if (speed < 16) continue;
    origin.copy(sample.tip);
    tangent.normalize();
    const count = Math.floor(speed * 0.21);
    for (let j = 0; j < count; ++j) {
      const arc = rand();
      impulse.copy(tangent).multiplyScalar(speed * (0.21 + 0.27 * rand()));
      impulse.addScaledVector(sample.dir, speed * (0.074 + 0.22 * arc * arc));
      impulse.z += (rand() - 0.5) * 4.8;
      if (origin.y < 0.32) impulse.y = Math.abs(impulse.y) * 0.6;
      emit(shear, sample.f + 0.21 * rand(), 5.1 + rand() * 4, 0.007 + 0.013 * rand());
    }
  }

  // The low pass sweeps hot grit along the floor. All the marks originate
  // under the moving edge, without a radial burst at the character's feet.
  const low = path[0];
  tangent.subVectors(path[1].tip, low.tip).setY(0).normalize();
  outward.set(-tangent.z, 0, tangent.x);
  for (let i = 0; i < 32; ++i) {
    origin.copy(low.tip).setY(0.019 + rand() * 0.02);
    origin.addScaledVector(outward, (rand() - 0.5) * 0.16);
    impulse.copy(tangent).multiplyScalar(4.8 + rand() * 6.6);
    impulse.addScaledVector(outward, (rand() - 0.5) * 5.1);
    emit(skim, low.f + rand() * 1.1, 5 + rand() * 6, 0.006 + rand() * 0.013);
  }

  // The returning tip brushes the ground in the same direction as the
  // low cut. Lift some of the chips above the tail so the join reads.
  const seam = path.at(-1)!;
  for (let i = 0; i < 41; ++i) {
    origin.copy(seam.tip);
    impulse.copy(tangent).multiplyScalar(1.7 + rand() * 6.6);
    impulse.addScaledVector(outward, (rand() - 0.5) * 4.7);
    impulse.y = 0.32 + rand() ** 2 * 3.6;
    if (i % 8 === 0) {
      impulse.multiplyScalar(0.54);
      emit(flake, seam.f + rand() * 1.6, 10 + rand() * 7, 0.046 + rand() * 0.04);
    } else {
      emit(skid, seam.f + rand() * 1.6, 7 + rand() * 8, 0.009 + rand() * 0.012);
    }
  }

  // Wrist recovery and sheath click use independent sources on the rig.
  const previous = new T.Vector3();
  for (let f = 81; f <= 87; f += 0.5) {
    fighter.sample(f / FPS);
    origin.copy(fighter.exposedTip);
    if (f > 81) {
      impulse
        .subVectors(origin, previous)
        .multiplyScalar(2 * FPS)
        .clampLength(0, 3.4);
      impulse.y += 0.9 * rand();
      impulse.z += (rand() - 0.5) * 1.4;
      emit(spark, f, 6 + rand() * 8, 0.009 + rand() * 0.007);
    }
    previous.copy(origin);
  }
  fighter.sample(latchFrame / FPS);
  origin.copy(fighter.guard);
  for (let i = 0; i < 28; i++) {
    const side = rand() < 0.69 ? 1 : -1;
    impulse.set(side * (0.66 + 2.8 * rand()), (rand() - 0.25) * 1.79 - side * 0.4, 0.2 + 1.07 * rand());
    emit(spark, latchFrame + rand() * 0.45, 3.5 + rand() * 5, 0.007 + rand() * 0.011);
  }
  // The blade has already left. Keep the second spray at the recorded cut,
  // independent of the hand moving all the way back to the scabbard.
  const bladeCount = spawn.length / 4;
  if (contact) {
    origin.copy(contact.point);
    for (let i = 0; i < 86; i++) {
      const a = rand() * Math.PI * 2,
        speed = 1.8 + rand() * 4.6;
      impulse.set(Math.cos(a) * speed, 2.35 + Math.sin(a) * speed, (rand() - 0.4) * 6.4);
      impulse.addScaledVector(contact.direction, 1.15 * rand());
      const chip = i % 7 === 0;
      emit(
        chip ? flake : shear,
        latchFrame + rand() * 2.35,
        chip ? 13 + rand() * 9 : 6 + rand() * 10,
        chip ? 0.035 + 0.035 * rand() : 0.007 + 0.012 * rand(),
      );
    }
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  for (const [id, data] of Object.entries({ spawn, velocity, shape }))
    geometry.setAttribute(id, new T.InstancedBufferAttribute(new Float32Array(data), 4));
  geometry.instanceCount = spawn.length / 4;
  const frame = { value: 0 },
    amount = { value: 1 };
  const material = new T.ShaderMaterial({
    uniforms: { frame, amount },
    transparent: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 spawn, velocity, shape;
      uniform float frame, amount;
      varying vec2 p;
      varying vec4 heat;
      void main() {
        float elapsed = frame-spawn.w;
        float age = elapsed/velocity.w;
        if (age<=0. || age>=1. || shape.z>amount) { gl_Position=vec4(2.,2.,2.,1.); return; }
        float kind = shape.w;
        bool leaf = kind==${flake}.;
        bool groundLine = kind==${skim}.;
        bool floorSpark = kind==${skid}. || groundLine;
        bool line = kind==${thread}. || groundLine;
        bool pull = kind==${gather}.;
        bool floatUp = kind==${ash}.;
        float t = elapsed/${FPS}.;
        float turn = shape.y + t*8.3;
        float envelope = smoothstep(0.,.085,age)*(1.-smoothstep(.36,1.,age));
        if (spawn.w < ${latchFrame}.) envelope *= 1.-smoothstep(98.,107.,frame);
        float drag = floorSpark ? 3.1 : (floatUp ? 1.8 : 2.55);
        float retain = 1./(1.+drag*t);
        float acceleration = floorSpark ? -14. : (leaf||floatUp ? 1.52 : -3.6);
        vec3 at = spawn.xyz + velocity.xyz*t*retain;
        vec3 v = velocity.xyz*retain*retain;
        at.y += .5*acceleration*t*t;
        v.y += acceleration*t;
        if (pull) {
          at = spawn.xyz + velocity.xyz*(1.-age)*(1.-age);
          v = -velocity.xyz*(2.*(1.-age)*${FPS}./velocity.w);
        }
        // Only the light flakes roll into the updraft. Heavier sparks
        // lose vertical speed against the floor and skate along it.
        if (floatUp || leaf) {
          vec2 drift = vec2(sin(turn),cos(turn));
          at.xz += .16*t*drift;
          v.xz += .16*(drift+t*8.3*vec2(drift.y,-drift.x));
        }
        if (at.y < .014) {
          at.y = .014;
          v.y = 0.;
        }
        vec4 eye = modelViewMatrix*vec4(at,1.);
        vec2 projected = (mat3(modelViewMatrix)*v).xy;
        vec2 axis = normalize(projected + vec2(.0001,.0002));
        vec2 across = vec2(-axis.y,axis.x);
        float radius = shape.x * (.5+.5*envelope);
        // Stretch towards the launch point. A young spark cannot draw
        // past the future tip or flicker on in front of the flaming edge.
        float exposure = min(t,kind==${shear}. ? .025+.032*abs(sin(shape.y)) : line ? .077 : floorSpark ? .032 : .024);
        float trail = length(projected)*exposure;
        float halfWidth = radius;
        if (leaf) {
          trail = radius*(.89+.5*sin(turn));
          halfWidth *= .52+.23*cos(turn);
        }
        eye.xy += axis*(radius*position.x + .5*(position.x-1.)*trail)
                + across * position.y * halfWidth;
        gl_Position = projectionMatrix*eye;
        p = position.xy;
        heat = vec4(envelope,turn,age,kind);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 p;
      varying vec4 heat;
      void main() {
        float x=p.x;
        float bend=sin(heat.y+3.84*x);
        float leaf = 1.-step(.5,abs(heat.w-${flake}.));
        float y=p.y + leaf*(.32*bend + .13*x*x);
        float d=(1.-x*x)*(.51+.23*x+.09*leaf*sin(8.*x+heat.y))-abs(y);
        float aa=clamp(.56*fwidth(d),.018,.42);
        float mask=smoothstep(-.13-aa,-.13+aa,d);
        float rim=smoothstep(-aa,aa,d);
        float hot = .52+.33*sin(heat.y)+.15*x;
        vec3 gold = mix(vec3(1.5,.067,.001),vec3(3.8,1.63,.28),hot);
        vec3 color = mix(vec3(1.3,.041,.001),gold,.4+.6*rim);
        if (leaf>.5) {
          float core=smoothstep(.18-aa,.18+aa,d);
          color=mix(vec3(.12,.005,.001),vec3(1.67,.09,.002),rim);
          color=mix(color,vec3(2.3,1.04,.025),core);
          color+=vec3(2.,1.8,1.45)*rim*(1.-core)*smoothstep(.03,.32,y);
        } else {
          mask=max(mask,.26*exp2(-5.*dot(p,p)));
        }
        color *= mix(vec3(1.),vec3(.78,.22,.045),smoothstep(.28,.94,heat.z));
        gl_FragColor=vec4(color,mask*heat.x);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=gl_FragColor.a;
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Flying embers";
  mesh.renderOrder = 9;
  mesh.frustumCulled = false;
  return {
    mesh,
    draw(f: number, count: number, hit: boolean) {
      frame.value = f;
      amount.value = count;
      geometry.instanceCount = hit ? spawn.length / 4 : bladeCount;
      mesh.visible = count > 0 && f > first && f < last;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
