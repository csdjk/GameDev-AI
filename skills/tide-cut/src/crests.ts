import * as T from "three";
import { aboveLake } from "./surface";
import { combers } from "./combers";
import { spindrift } from "./spindrift";
import { beads } from "./breaker";
import { paintFoam } from "./brush";
import { clamp, cos, sin, ease, random, plane } from "./motion";
import type { wake } from "./torrent";

type Frame = ReturnType<typeof wake>;
// position along arc, blade station, length, height, cant, brush, facing, outward speed
const marks = [
  [0.35, 0.68, 2.46, 1.01, -0.38, 1, 1, 0.51],
  [0.69, 0.67, 2.43, 1.48, -0.46, 1, 1, 0.82],
  [1.09, 0.53, 3.68, 2.83, 0.173, 0, 1, 0.84],
  [1.64, 0.72, 2.32, 1.84, 0.29, 2, -1, 0.72],
  [1.99, 0.11, 2.61, 1.74, 0.82, 1, 1, 0.73],
  [2.23, 0.78, 1.75, 1.15, 0.48, 1, 1, 0.76],
  [3.37, 0.54, 1.45, 1.02, -0.17, 1, -1, 0.91],
  [3.958, 0.596, 2.372, 2.289, -0.21, 4, -1, 0.785],
  [4.07, 0.567, 1.97, 1.43, -0.64, 2, 1, 0.81],
  [4.219, 0.448, 1.613, 1.732, -0.91, 4, 1, 0.62],
  [4.68, 0.51, 2.33, 1.52, -0.87, 2, 1, 0.76],
  [5.12, 0.63, 2.12, 1.44, -0.2, 1, -1, 1.12],
  [1.435, 0.394, 1.971, 1.913, 0.621, 4, 1, 0.766],
  [1.822, 0.48, 1.733, 1.143, 0.671, 4, -1, 0.88],
  [0.789, 0.743, 2.29, 0.779, -0.148, 4, -1, 0.482],
  [3.637, 0.686, 1.651, 1.254, 0.193, 4, 1, 0.792],
];
const normal = new T.Vector3(0, 0, 1).applyQuaternion(plane);
export function crests() {
  const group = new T.Group();
  const maps = [paintFoam(0), paintFoam(1), paintFoam(2), paintFoam(3)];
  const rand = random(37);
  function makeCrest(k: number, i: number) {
    const mat = new T.ShaderMaterial({
      uniforms: {
        art: { value: maps[k] ?? null },
        salt: { value: 1.914 + i * 2.51 },
        weather: { value: 0 },
        split: { value: 0 },
        curl: { value: k === 0 ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: `varying vec2 coord;
        void main(){
          coord=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:
        k === 4
          ? spindrift
          : `varying vec2 coord;
        uniform sampler2D art;
        uniform float weather,split,curl;
        float noise(vec2 v){
          vec3 p=fract(v.xyx*vec3(.0973,.1031,.103));
          p+=dot(p,p.yzx+33.3);
          return fract((p.x+p.y)*p.z);
        }
        float pool(vec2 p){
          vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(noise(i),noise(i+vec2(1.,0.)),f.x),
            mix(noise(i+vec2(0.,1.)),noise(i+1.),f.x),f.y);
        }
        void main(){
          vec2 p=coord;
          p.x+=.011*pow(p.y,2.)*sin(coord.y*45.+weather*1.6);
          vec2 whorl=p*vec2(10.,7.);
          vec2 r=vec2(pool(whorl+weather*.46),pool(whorl-weather*.71))-.5;
          p+=.055*r+.016*(vec2(pool(whorl*3.+weather),pool(whorl*3.-weather))-.5);
          p+=.006*(vec2(pool(whorl*9.+weather),pool(whorl*9.-weather))-.5);
          vec4 c=texture2D(art,p);
          float eddy=pool(p*vec2(12.,35.)+weather*vec2(-.67,.21)+r*1.49);
          float bury=curl*(1.-smoothstep(.153,.342,p.y+.153*(eddy-.48)));
          
          vec2 q=p*vec2(16.,9.)+weather*vec2(-.57,-.38);
          q+=vec2(pool(q+.4*weather),pool(q-weather))*.89;
          float bubbles=.6*pool(q)+.27*pool(q*2.5)+.13*pool(q*6.);
          float foam=bubbles+split*(.46+.44*p.y);
          float turbulence=.65*pool(q*1.66+weather*.36)+.35*pool(q*4.35);
          foam+=.09*(turbulence-.5)+.04*smoothstep(.39,.81,p.y);
          // The lower sheet breaks up into little islands where it folds
          // into the main current. Taper their ink into the blue at the foot.
          float wake=p.y-.164-.044*sin(p.x*14.+weather*1.22)-.041*r.x;
          float lobe=pool(p*vec2(17.,19.)+weather*vec2(-.83,.46)+1.22*r);
          float field=(.51*eddy+.49*lobe)-.573-abs(wake)*1.51;
          float fleck=smoothstep(-.13,.16,field+.15)*smoothstep(.074,.244,p.x)*(1.-smoothstep(.71,.982,p.x));
          if(c.a<.1 && (field<-.062||curl<.5||fleck<.34))discard;
          float wet=smoothstep(.21,.48,p.y);
          c.rgb*=vec3(.69,.89,.97)+vec3(.39,.13,.075)*wet;
          c.rgb+=vec3(.005,.064,.08)*smoothstep(.38,.63,turbulence)*wet;
          if(curl>.5){
            float chip=foam+.41*bury+.074*(lobe-.5);
            if(chip>.91 && field<.023)discard;
            float wash=smoothstep(.402,.697,eddy+.12*turbulence);
            c.rgb=mix(c.rgb,vec3(.009,.045,.17)+vec3(.014,.26,.4)*wash,bury*.46);
            if(field>-.065 && fleck>.34){
              vec3 crest=mix(vec3(.006,.023,.055),vec3(.174,.722,.933),smoothstep(-.062,-.038,field));
              crest=mix(crest,vec3(.94,1.,1.),smoothstep(-.027,.015,field));
              c.rgb=mix(c.rgb,crest,max(1.-c.a,fleck));
              c.a=1.;
            }
            c.a*=1.-.571*bury*(1.-wash);
          }
          if(c.a<.1 || foam>.844)discard;
          c.rgb=mix(c.rgb,vec3(.004,.041,.103),.92*smoothstep(.735,.835,foam));
          float shade=pow(clamp(.6+.21*sin(9.*p.x+1.5*weather+2.*p.y)+.24*(turbulence-.5),0.,1.),2.);
          c.rgb*=vec3(.76,.888,.946)+vec3(.29,.12,.05)*shade;
          gl_FragColor=c;
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, 24, 16), mat);
    mesh.renderOrder = i + 2;
    mesh.frustumCulled = false;
    return mesh;
  }
  const meshes = marks.map((mark, i) => makeCrest(mark[5], i));
  group.add(...meshes);
  const returnFoam = combers(makeCrest);
  const per = 87;
  const drops = Array.from({ length: per * marks.length }, () => ({
    dx: rand() - 0.5,
    dy: rand(),
    dz: rand() - 0.5,
    when: rand() * 0.32,
    run: rand(),
    r: 0.005 + rand() ** 3 * 0.036,
  }));
  const spray = beads(drops.length);
  group.add(spray);
  const anchor = new T.Vector3(),
    p = new T.Vector3(),
    pellet = new T.Object3D();
  const xAxis = new T.Vector3(),
    yAxis = new T.Vector3();
  function draw(frame: Frame, back = frame.t) {
    const { power, travel, span, t, params, age } = frame;
    returnFoam.draw(back, params, back === t ? 0 : ease(4.581, 4.765, back));
    group.visible = power > 0.001 && span > 0.0001;
    if (!group.visible) return;
    let current = 0;
    for (let k = 0; k < marks.length; k++) {
      const [birth, v, w, h, angle, kind, face, speed] = marks[k];
      const mesh = meshes[k];
      const loc = Math.max(0.055, birth + (t - 2.08) * speed);
      const behind = travel - loc;
      const life =
        ease(0.06, 0.78, behind) *
        (1 - ease(span - 0.54, span + 0.29, behind)) *
        (back === t
          ? ease(1.46, 1.8, t)
          : ease(1.679, 1.878, t) * (1 - ease(2.463, 2.724, t)));
      mesh.visible = life > 0.001;
      if (!mesh.visible) continue;
      const section = clamp(behind / span);
      frame.sample(section, v, anchor).addScaledVector(normal, 0.143);
      const cant = angle + 0.16 * sin(k + t * 4);
      xAxis
        .set(cos(cant), sin(cant), 0.23 * face + 0.31 * sin(k * 3))
        .normalize();
      yAxis.set(-sin(cant), cos(cant), 0.36).normalize();
      const height =
        h *
        params.foam *
        (0.89 + 0.12 * sin(k * 2 + t * 6)) *
        Math.sqrt(life) *
        Math.sqrt(power);
      const pos = mesh.geometry.attributes.position as T.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const u = (i % 25) / 24,
          b = 1 - Math.floor(i / 25) / 16;
        const x =
          u -
          0.5 +
          0.063 * b * sin(10 * b + t * 6 + k) +
          0.19 * b * b * (1 - life);
        const y =
          b -
          0.236 +
          0.042 * sin(8 * u + t * 5 + k) +
          0.023 * cos(16 * u + 7 * b - t * 7);
        p.copy(anchor)
          .addScaledVector(xAxis, x * w * face * (0.58 + 0.42 * life))
          .addScaledVector(yAxis, height * y)
          .addScaledVector(
            normal,
            (0.12 + 0.22 * b * b + 0.037 * cos(11 * u + t * 8)) * life,
          );
        // Fold the root underneath and forward so the oncoming face of the
        // wave carries the painted lip all the way to its trailing hairline.
        const root = (1 - ease(0.121, 0.596, b)) * life;
        p.z +=
          (0.53 + (kind === 0 ? 1.14 : 0.41) * Math.max(0, 0.56 - x * face)) *
          root;
        p.y += (kind === 0 ? 0.49 : 0.12) * root * Math.max(0, -x * face);
        if (kind === 0) p.y += 0.118 * root * sin(19 * x + t * 9.8);
        if (kind === 4) {
          const flip = b * b * height;
          if (birth > 3) {
            // Bend the base along the actual circumference of the cut.
            const turn = clamp(
              (behind - (u - 0.5) * w * face * 0.232 * life) / span,
            );
            frame.sample(turn, clamp(v - 0.213 + 0.46 * b), p);
            p.z +=
              0.41 + 0.26 * life + 0.23 * b * b + 0.057 * sin(u * 10 + t * 4.5);
            p.y +=
              height *
              (b - 0.263 - 0.191 * b * b + 0.058 * sin(11 * u + 3.6 * t + k));
            p.x -=
              flip * (0.144 + 0.119 * sin(u * 4 + t * 4)) + height * b * 0.116;
          } else {
            p.addScaledVector(xAxis, -face * flip * 0.121)
              .addScaledVector(
                normal,
                0.161 + flip * 0.372 + 0.102 * sin(u * 12 + t * 5),
              )
              .addScaledVector(
                yAxis,
                -flip * 0.312 + 0.13 * life * sin(u * 7 + 4 * t + k),
              );
          }
        }
        p.z += 0.2 * life + 0.16 * sin(x * 7 - t * 4 + k) * ease(0, 1, b);
        if (kind === 0) p.y += 0.171 * (1 - ease(0.052, 0.24, b)) * life;
        pos.setXYZ(i, p.x, p.y, p.z);
      }
      mesh.material.uniforms.weather.value = t * 3.9 + k;
      mesh.material.uniforms.split.value =
        0.039 +
        0.062 * sin(k + t * 7) +
        0.96 * (1 - life) +
        0.21 * ease(0.17, 0.75, age);
      pos.needsUpdate = true;
      for (let j = per * k; j < per * (k + 1); j++) {
        const drop = drops[j];
        const dt = (t + drop.when + 0.23 * k) % 0.69;
        const spread = dt * params.spray;
        const r = drop.r * life * sin((dt / 0.69) * Math.PI);
        pellet.position
          .copy(anchor)
          .addScaledVector(xAxis, w * drop.dx * (0.7 + 1.9 * spread))
          .addScaledVector(
            yAxis,
            drop.dy * (height * 0.39 + spread * 3.5) - dt * dt * 2.65,
          )
          .addScaledVector(normal, drop.dz * (0.7 + 2 * spread) + 0.32);
        if (aboveLake(pellet.position.y, pellet.position.z) < 0) continue;
        pellet.scale.set(r, r * (1.2 + drop.run * 1.84), r);
        pellet.rotation.z = -drop.dx * 2 + dt * 3 * face;
        pellet.updateMatrix();
        spray.setMatrixAt(current++, pellet.matrix);
      }
    }
    spray.count = current;
    spray.instanceMatrix.needsUpdate = true;
  }
  return {
    group,
    sweep: returnFoam.group,
    maps,
    draw,
    dispose() {
      maps.forEach((m) => m.dispose());
      spray.dispose();
    },
  };
}
