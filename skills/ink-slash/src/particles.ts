import * as T from "three";
import {
  beats,
  ease,
  path,
  strokeProgress,
  travel,
  styles,
  type BrushSettings as Settings,
  type Contacts,
} from "./motion";
const vertexShader = `
attribute vec4 pigment;
varying vec4 tint;
varying vec2 p;
void main(){
 p=uv*2.-1.;tint=pigment;
 vec4 center=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
 vec2 dir=(modelViewMatrix*vec4(instanceMatrix[0].xyz,0.)).xy;
 dir=normalize(dir+vec2(.00001));
 center.xy+=dir*p.x*instanceMatrix[1].x+vec2(-dir.y,dir.x)*p.y*instanceMatrix[1].y;
 gl_Position=projectionMatrix*center;
}`;
const fragmentShader = `
varying vec4 tint;
varying vec2 p;
void main(){
 float noise=fract(sin(dot(floor(p*18.),vec2(41.3,71.5)))*43758.54);
 float r=length(vec2(p.x,p.y*(1.+.4*p.x)))+.24*noise;
 float mist=step(tint.a,0.);
 float a=mix(1.-smoothstep(.66,1.,r),pow(max(0.,1.-r*r),3.),mist);
 gl_FragColor=vec4(tint.rgb,abs(tint.a)*a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export function particles(limit: number) {
  const capacity = limit * 9 + 300;
  const geo = new T.PlaneGeometry(),
    pigment = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  geo.setAttribute("pigment", pigment);
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
  const mesh = new T.InstancedMesh(geo, mat, capacity);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  pigment.setUsage(T.DynamicDrawUsage);
  let seed = 481;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const seeds = Array.from({ length: capacity }, () => ({
    a: rand() * 6.283,
    b: rand(),
    c: rand(),
    d: rand(),
    e: rand(),
    f: rand(),
  }));
  const paper = document.createElement("canvas");
  paper.width = paper.height = 96;
  const g = paper.getContext("2d")!;
  g.fillStyle = "white";
  for (let i = 0; i < 340; i++) {
    const angle = rand() * Math.PI * 2,
      distance = rand() ** 2 * 43;
    const size = 0.5 + rand() ** 3 * 16 * (1 - distance / 44);
    g.beginPath();
    g.arc(
      48 + distance * Math.cos(angle),
      48 + distance * Math.sin(angle),
      size,
      0,
      Math.PI * 2,
    );
    g.fill();
  }
  const blot = new T.CanvasTexture(paper);
  const stains = new T.InstancedMesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      map: blot,
      transparent: true,
      depthWrite: false,
    }),
    limit * 3,
  );
  stains.frustumCulled = false;
  stains.renderOrder = -1;
  mesh.add(stains);
  const flat = new T.Matrix4().makeRotationX(-Math.PI / 2);
  const matrix = new T.Matrix4(),
    point = new T.Vector3(),
    edge = new T.Color(),
    accent = new T.Color(),
    ink = new T.Color();
  // Matrix columns pack velocity, billboard dimensions and center.
  function emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    w: number,
    h: number,
    color: T.Color,
    alpha: number,
  ) {
    const n = mesh.count++;
    matrix.set(vx, w, 0, x, vy, h, 0, y, vz, 0, 1, z, 0, 0, 0, 1);
    mesh.setMatrixAt(n, matrix);
    pigment.setXYZW(n, color.r, color.g, color.b, alpha);
  }
  function sample(
    time: number,
    s: Settings,
    hits: Contacts,
    only: number,
    impactAge: number,
  ) {
    mesh.count = 0;
    stains.count = 0;
    const style = styles[s.style],
      moon = s.style === "moon",
      magic = s.style === "astral";
    edge.set(style.edge).multiplyScalar(magic ? 5 : 2.2);
    accent.set(style.accent).multiplyScalar(magic ? 3 : moon ? 1.6 : 1.25);
    ink.set(s.color);
    for (let i = 0; i < 3; i++) {
      if (only >= 0 && i !== only) continue;
      const b = beats[i],
        age = time - b.at,
        hit = hits[i],
        final = i === 2;
      if (age < -(final ? 0.48 : 0.31) || age > 1.08) continue;
      const n = Math.min(limit, Math.round(s.count * (final ? 1 : 0.64)));
      const progress = strokeProgress(i, age);
      if (only < 0) travel(time, point, s.radius);
      else point.set(0, 0, 0);
      for (let j = 0; j < 72; j++) {
        const { a, c, d, e } = seeds[i * 72 + j];
        if (age < -b.lead) {
          const r =
            ((-age - b.lead) * (final ? 4 : 2) + 0.16) * (0.35 + d * 0.8);
          emit(
            point.x + .37 + r * Math.cos(a),
            point.y + (final ? 1.1 : 1.47) + (c - 0.36) * r,
            point.z + .24 + r * Math.sin(a),
            Math.cos(a),
            c,
            Math.sin(a),
            final ? 0.046 : 0.021,
            0.009,
            j % 3 ? edge : accent,
            final ? .72 : .27,
          );
          continue;
        }
        const u = (j + 0.5) / 72,
          life = (progress - u) * 0.28 + Math.max(0, age - b.tail);
        if (life < 0 || life > 0.46) continue;
        path(i, u, point);
        point.set(point.x*s.radius,point.y*2.5,point.z*s.radius);
        const mist = j % 4 === 0,
          drift = life * (0.35 + d);
        emit(
          point.x + drift * Math.cos(a),
          point.y + drift * c,
          point.z + drift * Math.sin(a),
          1,
          c - 0.5,
          e,
          0.017 + (mist ? 0.43 : e * 0.035),
          mist ? 0.22 : 0.007,
          mist ? ink : edge,
          (1 - life / 0.46) * (mist ? -0.13 : 0.81),
        );
      }
      if (!hit || age < 0) continue;
      for (let j = 0; j < n; j++) {
        const { a, b: power, c, d, e, f } = seeds[i * limit + j],
          mist = j % 9 === 0,
          streak = j % 17 === 1;
        const t = final
            ? impactAge + 0.018 - f * 0.064
            : age + 0.04 - f * 0.036,
          life = (final ? 0.67 : 0.4) + 0.38 * f;
        if (t < 0) continue;
        // A fast spray front breaks into slower suspended dust behind it.
        if (final) {
          const speed = 2 + power * 6,
            theta = a * 0.52 - 1.8;
          const travel = speed * (1 - Math.exp(-t * 3)) * 0.46;
          // Tall drops carry through the cut. Keep the lower, lateral
          // spray in front of the contact instead of coating the face.
          const x = hit.x + travel * Math.cos(theta),
            z = hit.z + travel * (Math.sin(theta) - .92 * d);
          const y = hit.y + travel * (d-.38) * .66 - 4 * t * t;
          const opacity = 1 - ease(0.19, 0.83, t);
          if (y > 0 && opacity > 0) {
            emit(
              x,
              y,
              z,
              Math.cos(theta),
              d - 2 * t,
              Math.sin(theta),
              0.011 + 0.038 * (1 - ease(0, 0.21, t)),
              0.006,
              c > 0.6 ? edge : accent,
              opacity,
            );
            emit(
              x + 0.18 * (c - 0.5),
              y + 0.13 * (e - 0.5),
              z,
              1,
              0,
              0,
              0.014,
              0.012,
              ink,
              opacity,
            );
            if (j % 3 === 0) {
              const drop = .017 + .041 * c * c;
              emit(
                x + 0.19 * Math.cos(a),
                y + 0.28 * d,
                z,
                Math.cos(theta),
                d - t,
                Math.sin(theta),
                drop * (1.8 - t),
                drop,
                e < 0.78 ? ink : accent,
                opacity,
              );
            }
            if (j % 5 === 0)
              emit(
                x,
                y * 0.7,
                z,
                1,
                0,
                0,
                0.2 + t * 0.53,
                0.17 + t * 0.38,
                ink,
                -0.22 * opacity,
              );
          }
        }
        if (t >= life + 0.27) continue;
        const speed =
          (final ? 1.65 : 1) * (0.6 + power * 5) * (mist ? 0.46 : 1);
        const vx = Math.cos(a) * speed + (final ? 3.2 : 1.25),
          vy = (i === 1 ? 2.5 : 1) + d * (final ? 3.45 : 4),
          vz = Math.sin(a) * speed - (final ? 4.8 * d : 0);
        const y = hit.y + vy * t - 9 * t * t;

        const size = 0.011 + 0.059 * c ** 4,
          alpha = 1 - ease(life * 0.32, life, t);
        const color =
          e < (final ? 0.54 : 0.14) ? accent : e < 0.71 ? edge : ink;
        if (y < 0 && !mist && !streak) {
          const land = (vy + Math.sqrt(vy * vy + 36 * hit.y)) / 18;
          const radius =
            size *
            (1.5 + 2 * ease(0, 0.19, t - land)) *
            (1 - ease(life * 0.8, life + 0.27, t));
          if (radius > 0) {
            matrix.makeRotationY(a);
            matrix.multiply(flat);
            matrix.scale(point.set(radius * 1.6, radius, 1));
            matrix.setPosition(hit.x + vx * land, 0.019, hit.z + vz * land);
            stains.setMatrixAt(stains.count, matrix);
            stains.setColorAt(stains.count++, e < 0.2 ? accent : ink);
          }
        }
        if (y < 0 || t >= life) continue;
        if (!mist)
          emit(
            hit.x + vx * t + 0.22 * Math.sin(a * 5),
            y + 0.27 * Math.cos(a * 3),
            hit.z + vz * t + 0.23 * f,
            vx,
            vy - 18 * t,
            vz,
            0.026,
            0.008,
            color,
            alpha,
          );
        emit(
          hit.x + vx * t,
          y,
          hit.z + vz * t,
          vx,
          vy - 18 * t,
          vz,
          mist ? 0.25 + t * 0.52 : streak ? 0.042 + power * 0.12 : size * 1.35,
          mist ? 0.18 + t * 0.32 : streak ? 0.009 + size * 0.15 : size,
          mist ? (moon ? edge : ink) : color,
          mist ? -0.11 * alpha : alpha,
        );
      }
    }
    if (stains.count) {
      stains.instanceMatrix.needsUpdate = true;
      stains.instanceColor!.needsUpdate = true;
    }
    for (const attr of [mesh.instanceMatrix, pigment]) {
      attr.clearUpdateRanges();
      if (mesh.count) attr.addUpdateRange(0, mesh.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
  return {
    mesh,
    sample,
    dispose() {
      stains.geometry.dispose();
      blot.dispose();
      stains.material.dispose();
      stains.dispose();
      mesh.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}
export function splash(i: number, brush: T.Texture) {
  const uniforms = {
    age: { value: 0 },
    ink: { value: new T.Color() },
    glow: { value: new T.Color() },
    brush: { value: brush },
    power: { value: i === 2 ? 1 : 0.32 },
    moon: { value: 0 },
  };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
 uniform sampler2D brush;
 uniform vec3 ink,glow;
 uniform float age,power,moon;
 varying vec2 p;
 float hash(vec2 v){return fract(sin(dot(v,vec2(39.7,81.3)))*43758.54);}
 void main(){
 vec2 q=p-vec2(.08,0.);
 q.x*=.85;float r=length(q);
 float noise=hash(floor(p*420.));
 vec3 paper=texture2D(brush,p*.46+.5).rgb;
 float rough=hash(floor(q*42.))+hash(floor(q*96.))*.5;
 float fleck=hash(floor(q*63.));
 float bleed=(paper.g-.5)*.65+(paper.b-.5)*.18;
 float bloom=.13+.26*smoothstep(0.,.45,age);
 float stain=1.-smoothstep(bloom*.48,bloom,r-bleed-.025*noise-.081*rough);

 stain=max(stain,step(.91,fleck)*step(length(fract(q*63.)-.5),.38*rough)*(1.-smoothstep(.2,.88,r)));
 float ring=.12+.66*(1.-exp(-age*6.));

 float halo=1.-smoothstep(.015,.12,abs(r-ring*.84-bleed*.5));
 float wave=halo*smoothstep(.51,.7,paper.g)*(.21+moon*.34)*(1.-smoothstep(.05,.52,age))*power;
 float opacity=max(wave,stain*.86)*(1.-smoothstep(.31,1.04,age))*(1.-smoothstep(.82,1.,length(p)));
 gl_FragColor=vec4(mix(ink,glow,wave),opacity);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const geo = new T.PlaneGeometry(),
    mesh = new T.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -2;
  function sample(
    age: number,
    point: T.Vector3 | null | undefined,
    s: Settings,
  ) {
    mesh.visible = !!point && age >= 0 && age < 1.04;
    if (!point || !mesh.visible) return;
    mesh.position.set(point.x, 0.012 + i * 0.001, point.z);
    mesh.scale.setScalar(
      (i === 2 ? 5.7 : 2.5) * (0.23 + 0.77 * ease(-0.05, 0.22, age)),
    );
    uniforms.age.value = age;
    uniforms.ink.value.set(s.color);
    uniforms.glow.value.set(styles[s.style].accent).multiplyScalar(3);
    uniforms.moon.value = Number(s.style === "moon");
  }
  return {
    mesh,
    sample,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
