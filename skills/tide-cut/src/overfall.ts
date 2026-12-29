import * as T from "three";
import { brine } from "./brine";
import { ease, sin, cos, PI, pose, random } from "./motion";
import { edgeAt } from "./river-path";
import { splashPatch } from "./lace";
import { lakePlane } from "./surface";
import type { Options } from "./torrent";

// A packet of water breaking away from the inside of a turn. Its foot
// runs along the previous edge positions. The leading water can overshoot
// the slowing blade, pitch forward, and fold underneath the trailing jet.
// On, crest, fall, release station, rate, run, edge, tangent, bank,
// turning radius, thickness, free travel, and depth of overturn.
const curls = [
  [
    1.835, 2.104, 2.438, 1.858, 0.179, 0.082, 0.953, 0.107, -1, 0.419, 0.193,
    0.992, 0.83,
  ],
  [
    3.389, 3.749, 4.212, 3.319, 0.271, 0.16, 0.85, -1.662, -1, 0.876, 0.304,
    0.324, 2.814,
  ],
  [
    4.309, 4.541, 4.921, 4.29, 0.491, 0.154, 0.883, -1.22, 1, 0.582, 0.247,
    0.317, 1.966,
  ],
];
const n = 80,
  m = 24;
function roller(seed: number) {
  const mat = new T.ShaderMaterial({
    userData: { tideSurface: true },
    uniforms: {
      phase: { value: 0 },
      drain: { value: 0 },
      seed: { value: seed },
      apex: { value: new T.Vector3() },
    },
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 st;
      varying vec3 local;
      varying vec3 N;
      varying float level;
      void main(){
        vec3 world=(modelMatrix*vec4(position,1.)).xyz;
        level=${lakePlane};
        local=position;
        st=uv;
        N=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float phase,drain,seed;
      uniform vec3 apex;
      varying vec2 st;
      varying vec3 local;
      varying float level;
      varying vec3 N;
      ${brine}
      void main(){
        float h=st.x;
        float a=6.2831853*st.y;
        float face=abs(N.z)*inversesqrt(max(.000001,dot(N,N)));
        vec2 ring=vec2(cos(a),sin(a));
        float x=h-.576*phase;
        vec2 q=vec2(9.2*x+seed,2.76*phase)+ring*3.11;
        float f=ridge(q,phase*2.35);
        float scum=noise(q*2.39+1.167*f);
        float grain=noise(q*7.1+scum*2.);
        float v=.5+.5*cos(a+.57*sin(7.57*x+seed+1.26*h)+.321*phase);
        float lip=h+.189*sin(a+seed+7.13*x)+.25*(f-.53);
        float body=v+.111*sin(11.7*x+ring.y)-.204*(scum-.517);
        float split=.56*f+.29*scum+.15*grain;
        vec3 c=mix(navy,blue,cut(body,.21));
        c=mix(c,lake,cut(body,.441));
        c=mix(c,glass,cut(body,.728));
        c=mix(c,navy,line(body-.413,.021));
        c=mix(c,rim,line(body-.482,.022));
        c=mix(c,ink,line(body-.681,.014));
        c=mix(c,pearl,line(body-.936,.028));
        float foam=.274*h+.144*lip+.513*split+.119*v+.109*drain+.068*scum;
        c=mix(c,ink,cut(foam,.682));
        c=mix(c,vec3(.158,.48,.71),cut(foam,.713));
        c=mix(c,vec3(.61,.856,.97),cut(foam,.738));
        c=mix(c,pearl,cut(foam,.791));
        c=mix(c,pearl,cut(split+.11*body,.817));
        c=mix(c,ink,1.-smoothstep(.118,.197,face));
        c+=vec3(.023,.118,.203)*smoothstep(.16,.45,h)*(1.-smoothstep(.47,.71,h))*(1.-v);
        // Near the roll-over the parametric rings are almost end-on.
        // Advect the aerated skin in the local volume to avoid a comb
        // of compressed longitudinal stripes at the breaking point.
        vec3 dp=local-apex;
        vec2 bank=dp.xy+vec2(.182,-.157)*dp.z;
        vec2 cell=bank*5.71+vec2(seed+.481*phase,-1.73*phase);
        float eddy=ridge(cell,1.91*phase);
        float flake=noise(cell*3.61+eddy*1.43);
        float salt=noise(cell*9.07+.781*flake);
        float water=.645*eddy+.236*flake+.119*salt;
        float cover=smoothstep(.443,.714,h+.094*(water-.5));
        float wet=water+.41*h+.166*drain;
        vec3 slab=mix(vec3(.032,.136,.347),lake,cut(wet,.532));
        slab=mix(slab,glass,cut(wet,.619));
        slab=mix(slab,ink,cut(wet,.67));
        slab=mix(slab,vec3(.279,.618,.861),cut(wet,.699));
        slab=mix(slab,vec3(.726,.923,1.),cut(wet,.741));
        slab=mix(slab,pearl,cut(wet,.765));
        slab=mix(slab,rim,line(wet-.606,.009));
        slab=mix(slab,navy,(1.-smoothstep(.067,.204,face))*.691);
        c=mix(c,slab,cover);
        float gap=mix(split+.173*lip+.191*h+.093*grain-.022*v,water+.331*h+.093*salt,cover)+1.243*drain;
        c=mix(c,ink,cut(gap,.937));
        c=mix(c,pearl,line(gap-.906,.024));
        if(gap>.964||level<0.||h>.98+.048*(scum-.5))discard;
        gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
      }`,
  });
  const geometry = new T.PlaneGeometry(1, 1, n, m);
  (geometry.attributes.position as T.BufferAttribute).setUsage(
    T.DynamicDrawUsage,
  );
  const mesh = new T.Mesh(geometry, mat);
  mesh.frustumCulled = false;
  return mesh;
}
function packet() {
  const sword = new T.Group();
  const spine = Array.from({ length: n + 1 }, () => new T.Vector3());
  const scratch = new T.Vector3();
  function guide(index: number, t: number, params: Options) {
    const [
      born,
      peak,
      fall,
      from,
      rate,
      run,
      station,
      bearing,
      side,
      radius,
      w,
      impulse,
      depth,
    ] = curls[index];
    const lift = ease(born, peak, t);
    const drain = ease(
      peak,
      peak + (fall - peak) * (0.59 + 0.41 * params.linger),
      t,
    );
    const life = ease(0, 0.496, lift) * (1 - drain);
    if (life <= 0.001) return;

    const age = (t - born) / (fall - born);
    const phase = 4.36 * age + index * 2.81;
    const push = lift * (1 - 0.38 * drain);
    const head = Math.min(t - 0.011, from + rate * (t - born));
    const join = 33;
    const target = bearing + side * (0.17 * lift + 0.53 * drain);
    const swing = side * (1.03 + 1.384 * lift + 1.221 * drain);
    const scale = radius * (0.447 + 0.59 * push) * (0.76 + 0.24 * params.width);
    const extension = impulse * (0.12 + 0.806 * lift + 0.256 * drain);
    for (let i = 0; i <= n; i++) {
      const x = i / n,
        h = i / join,
        q = Math.max(0, (i - join) / (n - join));
      const lead = ease(0, 1, h);
      const start = head - run * (1 - Math.min(h, 1));
      const v = spine[i];
      if (i <= join) {
        pose(start, sword);
        edgeAt(
          sword,
          station -
            0.181 * (1 - lead) +
            0.026 * cos(phase + 5.71 * x) * (1 - lead),
          v,
        );
      } else {
        v.copy(spine[join]);
        const a = target + swing * q;
        v.x += side * scale * (sin(a) - sin(target));
        v.y += side * scale * (cos(target) - cos(a));
      }
      // Carry through the original tangent, then turn the faster
      // outer water back inwards across the slower foot.
      const runout = i <= join ? extension * lead : 0.242 * extension * q;
      v.x += cos(target) * runout;
      v.y += sin(target) * runout;
      v.z += depth * life * (i <= join ? lead : q * 0.907);
      if (i <= join) v.y -= 0.844 * drain * lead;
      v.y -= q * q * (0.137 + 0.96 * drain);
      v.x += q * (0.104 * sin(phase + 5 * q) + 0.039 * cos(phase * 2 + 13 * q));
      v.z += 0.137 * sin(3.26 * x - 0.71 * phase) * sin(PI * x);
    }
    // Ease into the turn without a kink between the captured path and
    // the free crest. Keep both ends untouched and round only the elbow.
    const lower = join - 12,
      upper = join + 15;
    for (let pass = 0; pass < 4; pass++) {
      for (let i = lower; i <= upper; i++) {
        scratch.copy(spine[i - 4]).lerp(spine[i + 4], 0.5);
        spine[i].lerp(
          scratch,
          0.443 * sin((PI * (i - lower)) / (upper - lower)),
        );
      }
    }
    return { w, side, age, phase, life, lift, drain };
  }
  return { spine, guide };
}
export function overfall() {
  const group = new T.Group();
  const paths = curls.map((_, i) => roller(1.34 + i * 2.91));
  group.add(...paths);
  const fringes = paths.map((_, i) => [
    splashPatch(46 + i * 5),
    splashPatch(61 + i * 7),
  ]);
  for (const pair of fringes) group.add(...pair);
  const axis = new T.Vector3(),
    normal = new T.Vector3(),
    scale = new T.Vector3();
  const { spine, guide } = packet();
  const tangent = new T.Vector3(),
    lateral = new T.Vector3(),
    up = new T.Vector3(),
    p = new T.Vector3();
  function draw(back: number, params: Options, fore = back) {
    group.visible = false;
    for (const [index, mesh] of paths.entries()) {
      const t = index === 0 ? fore : back;
      const state = guide(index, t, params);
      mesh.visible = !!state;
      const pair = fringes[index];
      for (const patch of pair) patch.visible = mesh.visible;
      if (!state) continue;
      group.visible = true;
      const { w, side, age, phase, life, lift, drain } = state;
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i <= n; i++) {
        tangent
          .subVectors(spine[Math.min(i + 1, n)], spine[Math.max(0, i - 1)])
          .normalize();
        lateral.set(-tangent.y, tangent.x, 0).normalize().multiplyScalar(-side);
        up.crossVectors(tangent, lateral).normalize();
        const x = i / n;
        const width =
          w * life * (0.53 + 0.47 * params.foam) * Math.pow(sin(PI * x), 0.584);
        const lip = ease(0.394, 0.881, x);
        for (let j = 0; j <= m; j++) {
          const a = (2 * PI * j) / m;
          const high =
            sin(3 * a + 7.343 * x - phase) +
            0.528 * cos(5 * a - 22.63 * x + phase);
          const spike =
            sin(6 * a + 28 * x - 1.81 * phase) + 0.561 * cos(9 * a + 43 * x);
          const r =
            width *
            (1 +
              0.186 * high +
              0.087 * spike +
              0.209 * lip +
              0.157 * sin(x * 26 - 2.16 * phase));
          p.copy(spine[i])
            .addScaledVector(lateral, cos(a) * r)
            .addScaledVector(up, sin(a) * r * 0.91)
            .addScaledVector(tangent, lip * r * (0.218 * spike + 0.179 * high));
          pos.setXYZ(i + (n + 1) * j, p.x, p.y, p.z);
        }
      }
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.material.uniforms.apex.value.copy(spine[61]);
      mesh.material.uniforms.phase.value = age;
      mesh.material.uniforms.drain.value = drain + 0.448 * (1 - lift);
      for (const [j, patch] of pair.entries()) {
        const i = j === 0 ? 63 : 50;
        tangent.subVectors(spine[i + 4], spine[i - 4]);
        tangent.z *= 0.152;
        tangent.normalize();
        lateral
          .set(-tangent.y, tangent.x, 0)
          .normalize()
          .multiplyScalar(j === 0 ? side : -side);
        normal.crossVectors(lateral, tangent).normalize();
        p.copy(spine[i]).addScaledVector(
          lateral,
          w * (j ? 0.51 : -0.172) * life,
        );
        p.z += life * w * 1.36;
        axis
          .copy(tangent)
          .addScaledVector(lateral, 0.343 * sin(phase + j * 4.27))
          .normalize();
        lateral.crossVectors(axis, normal).normalize();
        const r = w * (j === 0 ? 5.66 : 4.71) * life * params.foam;
        patch.matrix
          .makeBasis(lateral, axis, normal)
          .scale(scale.set(r, 0.83 * r, 0.468 * r))
          .setPosition(p);
        patch.matrixWorldNeedsUpdate = true;
        patch.material.uniforms.age.value = age;
        patch.material.uniforms.decay.value =
          0.124 + 0.817 * drain + 0.649 * (1 - lift) + j * 0.126;
      }
    }
  }
  return { group, draw };
}

// Water separates from the moving overturn itself, so the line becomes
// airborne foam wherever the lip actually breaks, even on a backwards seek.
export function overfallSpray(params: Options) {
  const { guide, spine } = packet();
  const rand = random(16323);
  const births = [];
  const vector = new T.Vector3();
  for (const [index, [start, peak, end]] of curls.entries()) {
    for (let i = 0; i < 116; i++) {
      const a = 0.487 + 0.44 * rand();
      const t = start + (peak - start) * a + (end - peak) * 0.565 * rand();
      const k = Math.floor(n * (0.377 + 0.589 * rand() ** 0.671));
      if (!guide(index, t - 0.009, params)) continue;
      const before = spine[k].clone();
      if (!guide(index, t, params)) continue;
      const p = spine[k].clone();
      const v = p
        .clone()
        .sub(before)
        .multiplyScalar(0.387 / 0.009)
        .clampLength(0, 4.65);
      vector.subVectors(spine[k + 1], spine[k - 1]).normalize();
      const phi = rand() * 2 * PI;
      v.addScaledVector(vector, 0.51 + 2.67 * rand());
      v.x += (index === 0 ? 2.62 : 1.953) * cos(phi);
      v.y += (index === 0 ? 2.73 : 2.17) * sin(phi) + 0.81;
      v.z += 0.74 + 2.25 * rand();
      const width =
        index === 0
          ? 0.007 + 0.04 * rand() ** 2.438
          : 0.013 + 0.039 * rand() ** 2;
      const life = 0.18 + 0.328 * rand();
      for (let j = 0; j < 3; j++) {
        births.push({
          t: t + 0.008 * j,
          p: p.clone(),
          v: v
            .clone()
            .multiplyScalar(1 - 0.143 * j)
            .addScaledVector(vector, (rand() - 0.5) * 0.629 * j),
          life: life - 0.021 * j,
          width: width / (1 + 1.17 * j),
        });
      }
    }
  }
  return births;
}
