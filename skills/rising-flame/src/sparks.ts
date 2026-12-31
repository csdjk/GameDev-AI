import * as T from "three";
import { random } from "../../tide-cut/src/motion";
import { centerY, planeZ, radius, type makeFire } from "./fire";
import { FPS } from "./pose";
import type { createRisingFlame } from "./performer";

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
        float ray = exp2(-190.*abs(p.y)) + exp2(-230.*abs(p.x));
        float core = exp2(-44.*r) + .52*ray*pow(max(0.,1.-r),3.);
        vec3 c = vec3(8.,5.,2.5)*core + vec3(1.22,.14,.002)*exp2(-8.*r);
        gl_FragColor=vec4(c*gain,1.-smoothstep(.75,1.,r));
        #include <colorspace_fragment>
      }
    `,
    }),
  );
  mesh.name = "Blade glint";
  mesh.renderOrder = 6;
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

// A shard keeps its launch point when the sword moves on. Use absolute
// launch times and ballistic paths so seeking never needs a warm-up.
export function makeSparks(
  fighter: Awaited<ReturnType<typeof createRisingFlame>>,
  path: ReturnType<typeof makeFire>["path"],
) {
  const rand = random(2407);
  const spawn: number[] = [],
    velocity: number[] = [],
    shape: number[] = [];
  function emit(
    origin: T.Vector3,
    angle: number,
    f: number,
    speed: number,
    flake: boolean,
  ) {
    const speedAlong = (0.28 + rand() * 1.4) * speed;
    const speedOut = (rand() - 0.21) * 1.85 * speed;
    const x = -Math.sin(angle),
      y = -Math.cos(angle);
    const size = flake ? 0.056 + 0.086 * rand() : 0.007 + 0.026 * rand() ** 2;
    spawn.push(origin.x, origin.y, origin.z, f);
    velocity.push(
      speedOut * x + speedAlong * y,
      speedOut * y - speedAlong * x + 0.42,
      (rand() - 0.5) * 2.1 * speed,
      10 + rand() * 18,
    );
    shape.push(size, rand() * 6.28, rand() * 1.6, flake ? 1 : 0);
  }

  const origin = new T.Vector3();
  for (let f = 23; f < 37; f++) {
    fighter.sample(f / FPS);
    for (let n = 0; n < 2; n++) {
      origin.lerpVectors(
        fighter.guard,
        fighter.exposedTip,
        0.23 + rand() * 0.74,
      );
      emit(origin, -2.24, f, 0.52, n === 0 && f >= 30 && f % 3 === 0);
    }
  }
  for (const p of path) {
    if (p.f < 37) continue;
    emit(p.tip, p.angle, p.f, 1.43, rand() < 0.17);
  }
  for (let n = 0; n < 410; n++) {
    const a = rand() * Math.PI * 2;
    const burst = n < 132;
    const f = burst ? 43.4 + a * 1.26 + rand() * 2.5 : 50 + rand() * 48;
    const r = radius + 0.06 + 0.26 * rand();
    const start = burst ? r * (0.69 + 0.31 * rand()) : r;
    origin.set(
      -Math.sin(a) * start,
      Math.max(0.055, centerY - Math.cos(a) * start),
      planeZ + (rand() - 0.5) * 0.26,
    );
    emit(origin, a, f, burst ? 1.96 : 0.86, rand() < (burst ? 0.28 : 0.2));
  }
  // Fine sparks share the flake draw. The initial motes converge on
  // the guard. Later sparks streak away from the sweep, then hang in the
  // updraft during recovery. All origins are sampled in world space.
  function mote(f: number, life: number, delta: T.Vector3, kind: number) {
    spawn.push(origin.x, origin.y, origin.z, f);
    velocity.push(delta.x, delta.y, delta.z, life);
    shape.push(
      0.0045 + 0.0095 * rand() ** 2,
      rand() * Math.PI * 2,
      rand() * 1.6,
      kind,
    );
  }
  const delta = new T.Vector3();
  fighter.sample(19.6 / FPS);
  origin.copy(fighter.guard);
  for (let i = 0; i < 74; i++) {
    const t = 3 + rand() * 16;
    delta.set(
      (rand() - 0.5) * 2.24,
      (rand() - 0.45) * 1.52,
      (rand() - 0.32) * 1.15,
    );
    mote(t, 19.25 + rand() * 2.1 - t, delta, 3);
  }
  // Two distinct contacts: push dirt back from the supporting toe, then
  // spray embers low across the floor when the front foot takes the weight.
  for (const [time, foot] of [
    [31, "ball_l"],
    [35, "ball_r"],
  ] as const) {
    fighter.sample(time / FPS);
    const toe = fighter.actor
      .getObjectByName(foot)!
      .getWorldPosition(new T.Vector3());
    for (let i = 0; i < 74; i++) {
      const heading =
        foot === "ball_l" ? (rand() - 0.5) * 1.5 : rand() * 2 * Math.PI;
      origin.copy(toe);
      origin.y += 0.018;
      const speed = 1.25 + 5.2 * rand();
      delta.set(
        speed * Math.cos(heading),
        rand() ** 2 * 1.9,
        speed * Math.sin(heading) * 0.74,
      );
      mote(time + rand() * 1.3, 5 + rand() * 10, delta, 4);
    }
  }
  for (let i = 0; i < 225; i++) {
    const p = path[Math.floor(rand() * path.length)];
    const speed = 1.4 + 4.5 * rand();
    const a = p.angle + (rand() - 0.54) * 1.66;
    origin.copy(p.tip);
    delta.set(
      -Math.cos(a) * speed,
      Math.sin(a) * speed + 0.28,
      (rand() - 0.5) * 3,
    );
    mote(p.f, 6 + rand() * 15, delta, 2);
  }
  for (let i = 0; i < 690; i++) {
    const a = rand() * Math.PI * 2;
    const r = radius + rand() * 0.33;
    const x = -Math.sin(a),
      y = -Math.cos(a);
    const hot = i < 310;
    const speed = hot ? 1.9 + rand() * 4.6 : 0.3 + rand() * 1.55;
    const torque = (rand() - 0.16) * speed;
    origin.set(
      x * r,
      Math.max(0.045, centerY + y * r),
      planeZ + rand() * 0.48 - 0.24,
    );
    delta.set(
      speed * x + torque * y,
      Math.max(-1.34, speed * y - torque * x) + 0.4,
      (rand() - 0.5) * speed * 1.4,
    );
    if (!hot) delta.y = 0.13 + rand() * 1.64;
    mote(
      45 + a * 1.3 + rand() * (hot ? 4 : 50),
      hot ? 10 + rand() * 21 : 22 + rand() * 34,
      delta,
      2,
    );
  }
  // Leave hot filaments at the places the torso and the guard passed.
  // They shear away in world space for only a few frames after the plant.
  const hip = fighter.actor.getObjectByName("pelvis")!;
  for (let i = 0; i < 12; ++i) {
    const f = 32 + i / 4;
    fighter.sample(f / FPS);
    for (let k = 0; k < 4; ++k) {
      hip.getWorldPosition(origin);
      if (k === 0) origin.copy(fighter.guard);
      else {
        origin.y += (rand() - 0.65) * 0.95;
        origin.z += (rand() - 0.5) * 0.63;
      }
      delta.set(
        4.2 + rand() * 8,
        (rand() - 0.57) * 0.77,
        (rand() - 0.5) * 0.92,
      );
      mote(f, 4 + rand() * 4, delta, 5);
    }
  }
  // The last flecks follow the wrist on the way down. A tight spray
  // from the mouth marks the click without replaying the opening burst.
  for (let i = 0; i < 14; ++i) {
    const f = 91 + i / 3;
    fighter.sample(f / FPS);
    origin.copy(fighter.tip);
    delta.set(-1.1 - rand() * 2, 0.25 + rand() * 2.3, rand() - 0.5);
    mote(f, 6 + rand() * 9, delta, 2);
  }
  fighter.sample(131 / FPS);
  origin.copy(fighter.guard);
  for (let i = 0; i < 36; ++i) {
    const side = rand() < 0.69 ? 1 : -1;
    const speed = 0.66 + 3.2 * rand();
    delta.set(
      side * speed,
      (rand() - 0.21) * 1.25 - side * 0.39,
      0.41 + rand(),
    );
    mote(130.4 + rand(), 4.5 + 11 * rand(), delta, 2);
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  for (const [id, data] of Object.entries({ spawn, velocity, shape }))
    geometry.setAttribute(
      id,
      new T.InstancedBufferAttribute(new Float32Array(data), 4),
    );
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
      varying vec3 life;
      void main() {
        float age = (frame - spawn.w) / velocity.w;
        if (age<=0. || age>=1. || shape.z>amount) { gl_Position=vec4(2.,2.,2.,1.); return; }
        float t = age*velocity.w/30.;
        float leaf = shape.w;
        float roll = shape.y+7.*t;
        float envelope = smoothstep(0.,.14,age)*(1.-smoothstep(.4,1.,age));
        if (leaf>1.5) {
          bool draw = leaf>2.5 && leaf<3.5;
          vec3 dir = velocity.xyz;
          float fly = (1.-exp(-2.25*t))*.44444;
          vec3 at = spawn.xyz + dir*(draw ? pow(1.-age,1.5) : fly);
          at.xz += vec2(sin(roll),cos(roll)) * (draw ? .07*(1.-age) : .082*t);
          if(!draw) at.y += (leaf>3.5 ? -2.4 : .52)*t*t;
          at.y = max(.018,at.y);
          vec2 projected = (mat3(modelViewMatrix)*dir).xy;
          float streak = length(projected)*(draw ? 1.35*age : 1.16*exp(-3.9*t));
          vec2 axis = normalize(projected+vec2(.001,.011));
          vec4 pos = modelViewMatrix*vec4(at,1.);
          float size = max(.008,shape.x)*envelope;
          float span = leaf>4.5 ? 5.+streak*6.8 : 2.+streak*2.6;
          pos.xy += size * (axis*position.x*span+vec2(-axis.y,axis.x)*position.y*1.82);
          p = position.xy;
          life = vec3(roll,leaf,envelope*min(1.,shape.x/.008));
          gl_Position = projectionMatrix*pos;
          return;
        }
        vec3 at = spawn.xyz + velocity.xyz * (t*(1.-.43*t));
        at.xz += vec2(sin(roll),cos(roll))*t*.21;
        at.y += mix(-.78,.56,leaf)*t*t;
        at.y = max(.016,at.y);
        vec2 heading = (mat3(modelViewMatrix)*velocity.xyz).xy;
        heading.y += .12+mix(-1.56,1.12,leaf)*t;
        vec2 axis = normalize(heading+.24*vec2(sin(roll),cos(roll)));
        float size = shape.x * envelope;
        vec4 pos = modelViewMatrix * vec4(at,1.);
        pos.xy += (axis*position.x*(1.12+.24*length(heading))+vec2(-axis.y,axis.x)*position.y*mix(.73,.48,leaf))*size;
        gl_Position = projectionMatrix*pos;
        p = position.xy;
        life = vec3(roll,leaf,envelope);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 p;
      varying vec3 life;
      void main(){
        if(life.y>1.5){
          float d = dot(p,p);
          float point = exp2(-9.*d);
          float hot = .53+.44*sin(life.x*1.6);
          vec3 spark = mix(vec3(1.56,.048,.003),vec3(4.5,1.68,.19),hot);
          float opacity = life.z*(1.-smoothstep(.0,1.,d));
          if(life.y>4.5){
            float thread = (1.-smoothstep(.05,.58,abs(p.y)))*(1.-abs(p.x));
            opacity = life.z * (.27*opacity + .93*thread);
            spark = mix(vec3(1.3,.048,.002),vec3(3.1,1.5,.44),thread);
            point = .52+.48*thread;
          }
          gl_FragColor = vec4(spark*(.16+.84*point),opacity);
          #include <colorspace_fragment>
          gl_FragColor.rgb*=opacity;
          return;
        }
        float x=p.x, y=p.y+life.y*(.32*sin(x*3.7+life.x)+.22*x*x);
        float d=(1.-x*x)*(.49+.22*x+.13*sin(8.*x+life.x))-abs(y);
        float aa=min(.27,.59*fwidth(d));
        float mask=smoothstep(-.14-aa,-.14+aa,d);
        float rim=smoothstep(-aa,aa,d);
        float core=smoothstep(.18-aa,.18+aa,d);
        vec3 color=mix(vec3(.18,.009,.001),vec3(2.3,.094,.002),rim);
        color=mix(color,vec3(3.,1.23,.025),core);
        color+=vec3(2.,1.8,1.64)*rim*(1.-core)*smoothstep(.03,.32,y);
        color=mix(vec3(3.1,.61,.025),color,life.y);
        gl_FragColor=vec4(color,mask*life.z);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=gl_FragColor.a;
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Flying embers";
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  return {
    mesh,
    draw(f: number, count: number) {
      frame.value = f;
      amount.value = count;
      mesh.visible = count > 0 && f > 3 && f < 160;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
