import * as T from "three";
import { arcs, linkedPose, intoArc } from "./continuous";
import { sin, cos, PI, ease, random, pose } from "./motion";
import { edgeAt } from "./river-path";
import { lakePlane } from "./surface";
import { brine } from "./brine";
import { defaults, wake, type Options } from "./torrent";
import { splashPatch } from "./lace";

// Capture the steel in world space. An ejected filament keeps some of its
// launch velocity, then rolls around the slower, denser water on its inside.
const runs = [
  // birth, end of feed, residence, girth, tip fraction, phase, direction
  [2.593, 3.437, 0.396, 0.337, 0.964, 0.02, 1],
  [2.674, 3.102, 0.31, 0.127, 0.737, 2.1, -1],
  [2.611, 2.968, 0.29, 0.079, 0.491, 4.03, 1],
  [4.292, 4.783, 0.489, 0.322, 0.974, 1.74, -1],
  [4.455, 4.736, 0.327, 0.142, 0.819, 3.45, 1],
  [4.476, 4.684, 0.272, 0.078, 0.528, 0.23, -1],
];
const cols = 92,
  sides = 20;
function stream() {
  const geo = new T.PlaneGeometry(1, 1, cols, sides);
  (geo.attributes.position as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
  const material = new T.ShaderMaterial({
    userData: { tideSurface: true },
    side: T.DoubleSide,
    uniforms: {
      interval: { value: new T.Vector2() },
      time: { value: 0 },
      weather: { value: 0 },
      decay: { value: 0 },
    },
    vertexShader: `
    varying vec2 v;
    varying vec3 N;
    varying float level;
    void main(){
      vec3 world=(modelMatrix*vec4(position,1.)).xyz;
      v=uv; N=normalMatrix*normal; level=${lakePlane};
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    varying vec2 v;
    varying vec3 N;
    varying float level;
    uniform vec2 interval;
    uniform float time,weather,decay;
    ${brine}
    void main(){
      float born=mix(interval.x,interval.y,v.x);
      float angle=v.y*6.2831853;
      float x=7.73*born-3.841*time;
      float advect=x+weather+.082*sin(2.461*x-4.71*time);
      float twist=angle+.66*sin(5.7*advect+angle)+.34*cos(9.6*advect-2.*angle);
      float crest=.5+.5*cos(twist);
      float facing=abs(N.z)*inversesqrt(max(.00001,dot(N,N)));
      float cell=ridge(vec2(7.49*advect+crest*.7,crest*6.48+.57*sin(angle)),time*2.);
      float chip=noise(vec2(29.*advect+3.69*sin(angle),16.51*crest+cell));
      float web=.69*cell+.31*chip;
      float shred=smoothstep(.073,.278,time-born);
      float cresting=.149*shred+.094*pow(max(0.,sin(5.71*x+2.*angle)),5.);
      float micro=noise(vec2(46.1*advect,37.*crest+1.76*chip));
      float spume=.231*pow(crest,3.)+.126*(1.-facing)+.116*decay;
      float salt=web+.162*micro+spume+.53*cresting+.051*sin(27.*advect-4.*twist);
      // As the grip slows, holes start in the thinnest stretched sections.
      float tearing=smoothstep(4.571,4.976,time)*smoothstep(.025,.256,time-born);
      float recoil=smoothstep(3.005,3.298,time)*(1.-smoothstep(3.55,3.63,time));
      float stretch=smoothstep(3.155,3.288,born)*(1.-smoothstep(3.415,3.58,born));
      float shear=recoil*smoothstep(.017,.154-.097*stretch,time-born)*(.318+.166*sin(born*67.+weather)+.248*chip+.077*stretch+.21*sin(204.*born+cell*2.));
      float fold=smoothstep(2.829,3.029,time)*(1.-smoothstep(3.237,3.37,time));
      float split=fold*smoothstep(.04,.208,time-born)*(.27+.196*chip+.169*sin(127.*born+twist));
      float skin=split+shear+tearing*(.191+.127*sin(41.*born+weather)+.119*chip)+.892*web+.119*micro+.366*cresting-.051*(1.-crest)+.651*decay+.494*(1.-smoothstep(.0,.497,v.x));
      vec3 c=waterColour(advect,crest,time,facing,.46);
      c=mix(c,navy,.61*(1.-cut(facing,.42)));
      c=mix(c,glass,line(crest-.681+.184*(cell-.5),.034));
      c=mix(c,rim,line(crest-.287+.216*(cell-.5),.019));
      c=mix(c,ink,1.-cut(facing,.172));
      float streak=abs(sin(3.*twist+4.21*advect+cell)-.19);
      c=mix(c,rim,line(streak,.114)*cut(micro+.31*cell,.53));
      c=mix(c,ink,cut(salt,.807));
      c=mix(c,glass,cut(salt,.831));
      c=mix(c,pearl,cut(salt,.873));
      c=mix(c,pearl,cut(skin,.796));
      c=mix(c,ink,cut(skin,.841));
      if(skin>.853||level<-.016-.084*cell)discard;
      gl_FragColor=vec4(pow(c,vec3(2.2)),1.);
    }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

function sampler() {
  const weapon = new T.Group(),
    prior = new T.Group();
  const p = new T.Vector3(),
    velocity = new T.Vector3(),
    width = new T.Vector3(),
    normal = new T.Vector3();
  function evaluate(k: number, s: number, t: number, options: Options) {
    const [start, end, residence, girth, at, phi, sign] = runs[k];
    const life = residence * options.linger;
    const age = Math.max(0, t - s);
    const u = age / life;
    const free = ease(0, 0.194, u);
    const a = (s - start) / (end - start);
    const station = at + 0.019 * sin(phi + 21 * s);
    linkedPose(s, weapon);
    linkedPose(s - 0.004, prior);
    edgeAt(weapon, station, p);
    edgeAt(prior, station, velocity);
    velocity.subVectors(p, velocity).multiplyScalar(250);
    width.set(1, 0, 0).applyQuaternion(weapon.quaternion);
    normal.set(0, 0, 1).applyQuaternion(weapon.quaternion);
    const phase = phi + 16.1 * (s - start) - 6.387 * t;
    const roll =
      sign * (u * 5.73 + 0.49 * sin(phase)) + 0.21 * sin(phi + 3.2 * s);
    const head = ease(0, 0.13, a) * (1 - ease(0.827, 1, a));
    const pass = k < 3;
    const check = pass ? ease(2.916, 3.097, s) : ease(4.786, 5.055, s);
    const radius =
      girth *
      head *
      (1 - ease(0.263, 1, u)) *
      options.width *
      (1 - (pass ? 0.447 : 0.546) * check);
    const weight = 0.36 + 0.64 * ease(0.0, 0.24, u);
    const drag = age / (1 + age * 5.62);
    // When the steel turns, the moving crown travels past it. Keep the
    // tip tangential, hold the falling heel back and let the two shear.
    const ejected = pass ? ease(2.846, 2.99, s) : ease(4.392, 4.599, s);
    const carry = drag * (0.177 + 0.049 * cos(phase) + 0.079 * at);
    p.addScaledVector(velocity, carry * (1 - 0.49 * check));
    if (pass) {
      p.x += ejected * drag * (3.016 - 1.227 * check);
      p.y -= ejected * drag * (0.94 + 1.17 * check);
      // Uncurl the leading lip past the pivot before the inner stream reverses.
      const rolling = ease(2.817, 2.988, s) * (1 - ease(3.09, 3.246, s)) * free;
      p.x += rolling * 0.556 * sin(2.91 * u);
      p.y += rolling * 0.384 * sin(5.14 * u - 1.06);
      const whip = ease(3.127, 3.331, s) * Math.min(0.136, age);
      p.y -= free * check * age * (0.56 + 0.437 * cos(78.7 * s));
      p.y += whip * (1.46 * sin(184 * s - 12 * t) + 0.947 * cos(288 * s));
      p.x += whip * (1.777 * cos(142 * s - 11 * t) + 0.869 * sin(233 * s));
    } else {
      p.x += ejected * drag * (3.31 + 1.15 * cos(phi) + 0.43 * sin(phase));
      p.y -=
        ease(4.469, 4.713, s) *
        drag *
        (0.66 - 1.91 * sin(phase) + 0.8 * cos(phi));
    }
    const crest = options.foam * radius * free;
    p.y +=
      crest * (0.46 + 0.746 * sin(roll) + 0.31 * cos(3 * phase)) -
      (9.75 + 1.16 * cos(phase)) * age * age;
    p.addScaledVector(width, crest * (0.28 + 0.71 * cos(roll)));
    p.addScaledVector(normal, crest * (0.41 + 0.89 * sin(roll)));
    p.y +=
      free *
      radius *
      (0.191 * sin(59 * s - t * 12.1) + 0.123 * cos(78 * s - t * 21));
    velocity.normalize();
    width.applyAxisAngle(velocity, roll * 0.49);
    normal.crossVectors(width, velocity);
    if (normal.lengthSq() < 0.006)
      normal.set(0, 0, 1).applyQuaternion(weapon.quaternion);
    normal.normalize();
    width.crossVectors(velocity, normal).normalize();
    return (
      radius * weight * (0.898 + 0.213 * cos(phase) + 0.073 * sin(phase * 2.93))
    );
  }
  return { p, width, normal, velocity, evaluate };
}

// Sample the receding turbulent edge, where the weight of the water is
// starting to pull it apart. The separated beads stay in world space.
function splitLip() {
  const rand = random(19471),
    sword = new T.Group();
  return Array.from({ length: 22 }, (_, i) => {
    const t = 4.233 + 0.018 * i + 0.013 * rand();
    const station = arcs(t).second;
    const { a, sweep } = pose(station, sword);
    const frame = wake(a, sweep, station, defaults, true);
    const s = 0.417 + 0.44 * rand(),
      v = rand() > 0.5 ? 0.867 : 0.127;
    const p = intoArc(frame.sample(s, v, new T.Vector3()));
    const lateral = rand() * 2.74 - 0.54;
    const vertical = 0.91 - 4.14 * rand();
    return Array.from({ length: 11 }, (_, j) => ({
      p: p.clone().addScalar(0.027 * rand()),
      t: t + rand() * 0.038,
      v: new T.Vector3(
        lateral + 2 * (rand() - 0.5),
        vertical + 2.27 * (rand() - 0.5),
        1.7 * (rand() - 0.5),
      ),
      life: 0.482 + 0.312 * rand(),
      width: (0.006 + 0.025 * rand() ** 2) * (j === 0 ? 1.62 : 1),
    }));
  }).flat();
}
export function handover() {
  const group = new T.Group(),
    rand = random(37291);
  const streams = runs.map(stream);
  group.add(...streams);
  const { p, width, normal, velocity, evaluate } = sampler();
  const unit = { foam: 1, width: 1, linger: 1, spray: 1 };
  const fans = runs.flatMap(([start, end, life, r], k) =>
    Array.from({ length: k % 3 === 0 ? 6 : 2 }, (_, j) => {
      const mesh = splashPatch(94 + k * 17 + j);
      group.add(mesh);
      return {
        mesh,
        k,
        at: start + (end - start) * (0.093 + (k % 3 === 0 ? 0.137 : 0.376) * j),
        span: life * (0.51 + 0.34 * rand()),
        seed: rand() * 2 * PI,
        size: r * (2.365 + rand() * 1.267),
      };
    }),
  );
  // Emit each cluster at a different station of the rolling shoulder.
  const drops = fans.flatMap(({ k, at, span, seed, size }) =>
    Array.from({ length: Math.ceil(size * 24) }, () => {
      const t = at + span * (0.163 + 0.526 * rand());
      const s = at + 0.27 * (t - at);
      const r = evaluate(k, s, t, unit);
      const theta = seed + 2.81 * rand();
      const dir = width
        .clone()
        .multiplyScalar(sin(theta))
        .addScaledVector(normal, cos(theta));
      const origin = p.clone().addScaledVector(dir, r);
      const v = velocity
        .clone()
        .multiplyScalar(1.286 + 3.75 * rand())
        .addScaledVector(dir, 0.38 + 1.488 * rand());
      v.y += 0.417 + 2.341 * rand();
      if (k < 3) v.x += 1.831 * ease(2.869, 3.112, s);
      else v.x += 2.74 * ease(4.463, 4.692, s);
      const radius = 0.008 + 0.035 * rand() ** 2.62;
      return [0, 1].map((i) => ({
        p: origin,
        v: v.clone().multiplyScalar(1 - i * 0.194),
        t: t + i * 0.007,
        width: radius / (1 + 1.19 * i),
        life: 0.364 + rand() * 0.397,
      }));
    }).flat(),
  );
  // The last thread snaps where the wrist accelerates down. Preserve its
  // trajectory as separated pairs of drops during the first few frames.
  for (let i = 0; i < 70; i++) {
    const s = 3.132 + 0.231 * rand(),
      t = s + 0.012 + 0.061 * rand();
    evaluate(0, s, t, unit);
    const v = velocity.clone().multiplyScalar(2.506 + rand() * 3.247);
    v.x += 2.33 * (rand() - 0.5);
    v.y += 0.39 + rand() * 2.123;
    drops.push({
      p: p.clone(),
      t,
      v,
      life: 0.373 + 0.117 * rand(),
      width: 0.008 + 0.028 * rand() ** 2,
    });
  }
  // The fast side of the wrist roll sheds a breaking crest, well before
  // the reversal. Carry that crest forward as separate arcs of foam.
  for (let i = 0; i < 27; i++) {
    const s = 2.874 + 0.0085 * i;
    const t = s + 0.022 + 0.073 * rand();
    const r = evaluate(0, s, t, unit);
    const angle = rand() * PI * 2;
    const start = p
      .clone()
      .addScaledVector(normal, r * sin(angle))
      .addScaledVector(width, r * cos(angle));
    const dir = velocity.clone().multiplyScalar(1.5 + rand() * 2.45);
    dir.x += 1.08 + rand() * 2.97;
    dir.y += 0.85 + rand() * 3.67;
    for (let j = 0; j < 4; j++) {
      const v = dir.clone().multiplyScalar(1 - 0.134 * j);
      v.y += (rand() - 0.5) * 1.26;
      v.z += 1.46 * (rand() - 0.5);
      drops.push({
        p: start.clone(),
        t: t + 0.003 * j,
        v,
        width: (0.016 + 0.023 * rand()) / (1 + 0.67 * j),
        life: 0.305 + rand() * 0.271,
      });
    }
  }
  drops.push(...splitLip());

  // As the hand brakes, small parcels continue along the previous edge
  // tangent. Each head breaks into much finer satellites behind it.
  const now = new T.Group(),
    before = new T.Group();
  for (let i = 0; i < 38; i++) {
    const t = 4.463 + i * 0.0139 + 0.018 * rand();
    const station = 0.29 + 0.695 * Math.sqrt(rand());
    linkedPose(t, now);
    linkedPose(t - 0.072, before);
    const start = edgeAt(now, station, new T.Vector3());
    const dir = start
      .clone()
      .sub(edgeAt(before, station, new T.Vector3()))
      .multiplyScalar(0.26 / 0.072);
    dir.x += 1.08 + 2.38 * rand();
    dir.y += 0.47 + 2.76 * rand();
    dir.z += (rand() - 0.5) * 3.22;
    const size = 0.014 + 0.026 * rand();
    for (let j = 0; j < 5; j++) {
      const v = dir.clone().multiplyScalar(1 - 0.109 * j);
      v.y += (rand() - 0.5) * 0.51;
      v.x += (rand() - 0.5) * 0.453;
      drops.push({
        p: start.clone(),
        t: t + 0.0027 * j,
        v,
        life: 0.514 + 0.467 * rand(),
        width: size / (1 + 0.82 * j),
      });
    }
  }
  const point = new T.Vector3(),
    scale = new T.Vector3(),
    rotation = new T.Matrix4();
  function draw(t: number, params: Options) {
    group.visible = false;
    for (const [k, mesh] of streams.entries()) {
      const [start, end, life, , , phi, sign] = runs[k];
      const left = Math.max(start, t - params.linger * life),
        right = Math.min(t, end);
      mesh.visible = right - left > 0.0005;
      if (!mesh.visible) continue;
      group.visible = true;
      const { uniforms } = mesh.material;
      uniforms.interval.value.set(left, right);
      uniforms.time.value = t;
      uniforms.weather.value = phi;
      uniforms.decay.value = ease(
        end - 0.025,
        end + 0.86 * life * params.linger,
        t,
      );
      const attr = mesh.geometry.attributes.position;
      for (let i = 0; i <= cols; i++) {
        const s = left + ((right - left) * i) / cols;
        const r = evaluate(k, s, t, params);
        const phase = 19.7 * s - 8.43 * t + phi;
        for (let j = 0; j <= sides; j++) {
          const theta = 2 * PI * (1 - j / sides);
          const crest =
            sin(4.1 * phase + 3 * theta) + 0.418 * sin(8.1 * phase - 7 * theta);
          const f =
            1 +
            0.176 * cos(phase + 2 * theta) +
            0.073 * sin(3 * phase - 5 * theta) +
            0.11 * crest;
          const curl =
            theta + sign * (0.512 * sin(phase) + 0.435 * sin(theta + phase));
          const pinch = cos(curl);
          point
            .copy(p)
            .addScaledVector(width, r * f * (pinch + 0.17 * sin(2 * curl)))
            .addScaledVector(
              normal,
              r * f * (0.708 * sin(curl) + 0.37 * pinch * pinch),
            );
          attr.setXYZ(i + (cols + 1) * j, point.x, point.y, point.z);
        }
      }
      attr.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
    for (const { mesh, k, at, span, seed, size } of fans) {
      const u = (t - at) / (span * params.linger);
      mesh.visible = u > 0 && u < 1;
      if (!mesh.visible) continue;
      group.visible = true;
      const r = evaluate(k, at + 0.27 * (t - at), t, params);
      const strength = ease(0, 0.317, u) * (1 - ease(0.563, 1, u));
      const radius =
        size *
        (k < 3
          ? 1.37 - 0.962 * ease(2.987, 3.179, at)
          : 1.46 - 0.43 * ease(4.823, 5.113, at)) *
        strength *
        (0.27 + 0.73 * params.foam);
      const a = seed + 3.793 * u;
      p.addScaledVector(width, r * cos(a)).addScaledVector(normal, r * sin(a));
      p.y += 0.187 * radius;
      p.z += r + 0.17 * radius;
      velocity.z *= 0.291;
      velocity.normalize();
      width.set(-velocity.y, velocity.x, 0.21 * cos(a)).normalize();
      normal.crossVectors(velocity, width).normalize();
      // Rotate the fringe out of the water, then curl over its own base.
      rotation.makeRotationX(0.649 * sin(a));
      mesh.matrix
        .makeBasis(velocity, width, normal)
        .multiply(rotation)
        .scale(scale.set(radius, 0.788 * radius, 0.512 * radius))
        .setPosition(p);
      mesh.matrixWorldNeedsUpdate = true;
      mesh.material.uniforms.age.value = u;
      mesh.material.uniforms.decay.value = 0.826 * (1 - strength) + 0.15 * u;
    }
  }
  return { group, drops, draw };
}
