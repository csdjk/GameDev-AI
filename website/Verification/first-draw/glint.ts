import * as T from "three";
import type { Performance } from "../../animation/types";
import { arcAt, length } from "../../animation/first-draw/arc";
import { fps } from "../../animation/first-draw/poses";

// The blade's actual motion in stage space, sampled only over the cutting pass.
// The stored time per row lets arbitrary seeks reproduce the same short-lived wake.
export function createGlint(take: Performance) {
  const root = new T.Group(),
    blade = take.root.getObjectByName("blade-guard")!;
  const throat = take.root.getObjectByName("scabbard-mouth")!;
  const dense = 8,
    start = 58,
    end = 77,
    rows = (end - start) * dense,
    cols = 29;
  const path: T.Vector3[] = [],
    positions: number[] = [],
    coords: number[] = [],
    faces: number[] = [];
  const p = new T.Vector3(),
    mouth = new T.Vector3();
  for (let i = 0; i <= rows; i++) {
    const frame = start + i / dense;
    take.sample(frame / fps);
    if (!i) throat.getWorldPosition(mouth);
    path.push(arcAt(length, new T.Vector3()).applyMatrix4(blade.matrixWorld));
    for (let j = 0; j <= cols; j++) {
      const s = 0.04 + (j / cols) * 1.07;
      arcAt(length * s, p).applyMatrix4(blade.matrixWorld);
      positions.push(p.x, p.y, p.z);
      coords.push(frame, s);
      const a = i * (cols + 1) + j,
        b = a + cols + 1;
      if (j < cols && i < rows) faces.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(faces);
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(coords, 2));
  const clock = { value: 0 };
  const shader = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { frame: clock },
    vertexShader: `
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 st; uniform float frame;
      float bell(float x){return exp(-x*x);}
      void main(){
        float age=frame-st.x;
        if(age<0. || age>10.)discard;
        float power=smoothstep(58.1,64.3,st.x)*(1.-smoothstep(68.,76.8,st.x));
        float t=age/10.;
        float width=clamp(1.-t*.91,.09,1.);
        float y=(1.-st.y)/width;
        float fade=(1.-smoothstep(0.,1.,t))*power;
        float rim=bell(y*67.)+.3*bell(y*16.);
        float silk=smoothstep(.73,.99,st.y)*(1.-smoothstep(1.,1.1,st.y));
        float wave=.019*sin(st.x*1.63)+.011*sin(st.x*3.7);
        float echo=bell((y-.125-wave)*111.)*.37+bell((y-.28-wave)*79.)*.22;
        float edge=bell(y*6.)*smoothstep(-.11,.01,y);
        float body=smoothstep(-.02,.065,y)*(1.-smoothstep(.1,.93,y));
        float comb=.5+.5*sin(y*53.+wave*6.+st.x*1.2);
        float hot=bell(age*2.7)*smoothstep(.09,.82,st.y)*(1.-smoothstep(.96,1.06,st.y));
        vec3 color=vec3(.59,.94,1.)*(1.9*rim+.44*edge+.12*silk)+
          vec3(.13,.42,.86)*(body*(.18+.19*comb)+.25*silk)+
          vec3(.65,.96,1.)*echo+vec3(.76,.96,1.)*hot;
        gl_FragColor=vec4(color*fade,1.);
      }`,
  });
  const veil = new T.Mesh(geometry, shader);
  veil.renderOrder = 4;
  root.add(veil);

  // Short slivers emerging from the rim, with a separate origin at the mouth.
  const bits = 82;
  let seed = 37;
  const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  const pieces = Array.from({ length: bits }, (_, i) => {
    const draw = i < 14,
      birth = draw ? 58 + random() * 0.95 : 62.8 + random() * 7.9;
    const k = Math.round((birth - start) * dense);
    const origin = draw ? mouth.clone() : path[k].clone();
    const speed = draw
      ? new T.Vector3(-0.016, 0.004, 0.036)
      : path[k + 1]
          .clone()
          .sub(path[k - 1])
          .normalize()
          .multiplyScalar(0.049 + random() * 0.043);
    speed.add(new T.Vector3(random() - 0.5, random() - 0.39, random() - 0.5).multiplyScalar(draw ? 0.044 : 0.09));
    return {
      origin,
      speed,
      birth,
      life: 4 + random() * (draw ? 6 : 14),
      size: 0.0015 + random() * 0.0038,
      gold: draw || i % 4 === 0,
    };
  });
  const spark = new T.InstancedMesh(
    new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({
      color: 0xffffff,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
    bits,
  );
  spark.frustumCulled = false;
  spark.renderOrder = 5;
  root.add(spark);
  const bead = new T.Object3D(),
    tangent = new T.Vector3(),
    along = new T.Vector3(1, 0, 0);
  for (let i = 0; i < bits; i++)
    spark.setColorAt(i, new T.Color(pieces[i].gold ? 0xffbd6b : 0xb8eaff).multiplyScalar(2.4));
  return {
    root,
    sample(f: number, enabled: boolean) {
      root.visible = enabled && f >= start && f <= 89;
      if (!root.visible) return;
      clock.value = f;
      for (let i = 0; i < bits; i++) {
        const { birth, life, origin, speed, size } = pieces[i];
        const t = Math.max(f - birth, 0),
          w = t / life;
        const r = size * Math.max(0, 1 - w) * Math.min(1, t * 5);
        bead.position.copy(origin).addScaledVector(speed, t / (1 + t * 0.065));
        bead.position.y -= 0.0011 * t * t;
        tangent.copy(speed);
        tangent.y -= 0.0022 * t;
        bead.quaternion.setFromUnitVectors(along, tangent.normalize());
        bead.scale.set(r * (10 - 7 * w), r, r);
        bead.updateMatrix();
        spark.setMatrixAt(i, bead.matrix);
      }
      spark.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      root.removeFromParent();
      geometry.dispose();
      shader.dispose();
      spark.dispose();
      spark.geometry.dispose();
      spark.material.dispose();
    },
  };
}
