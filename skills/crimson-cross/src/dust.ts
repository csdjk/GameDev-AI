import * as T from "three";
import { center, generator, noise, RANGE, rays } from "./art";
import { HIT } from "./score";

// Dust rolls away from each split, and a much smaller foot-sized puff
// follows the two support changes. Phase is absolute for reversible playback.
export function dust(root: T.Group, frame: { value: number }, span: { value: number }) {
  const rand = generator(123933);
  const geom = new T.InstancedBufferGeometry();
  geom.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  geom.setIndex([0, 1, 2, 1, 3, 2]);
  const seeds: number[] = [],
    motion: number[] = [],
    life: number[] = [];
  for (let i = 0; i < 235; i++) {
    const [x, z] = rays[i % 4],
      d = 1.45 + rand() * (RANGE - 1.6);
    const along = rand() * 0.35 + 0.56,
      side = (rand() - 0.5) * 1.51;
    const t = HIT - Math.log(1 - d / (RANGE + 0.17)) / 0.46 + rand() * 5.5;
    const size = 0.56 + rand() * 0.72;
    seeds.push(x * d, z * d, side, rand());
    motion.push(x * along - z * side * 1.86, z * along + x * side * 1.86, 0.22 + rand() * 0.89, 1);
    life.push(t, 14 + rand() * 17, size, 0.34 + rand() * 0.48);
  }
  for (const [x, z, t] of [
    [0.405, -0.17, 9.67],
    [-0.349, 0.451, 23.47],
    [-0.349, 0.451, 37.93],
    [-0.46, 0.76, 52.02],
    [0.56, -0.44, 52.22],
  ]) {
    for (let j = 0; j < 10; j++) {
      const a = rand() * Math.PI * 2;
      seeds.push(x, z, 0, rand());
      motion.push(Math.cos(a) * 1.93, Math.sin(a) * 1.93, rand() * 0.64, 0);
      life.push(t + rand() * 0.74, 6 + rand() * 6, 0.22 + rand() * 0.31, 0.241 + rand() * 0.27);
    }
  }
  geom.instanceCount = seeds.length / 4;
  for (const [name, data] of Object.entries({ seed: seeds, movement: motion, life }))
    geom.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(data), 4));
  const mat = new T.ShaderMaterial({
    uniforms: { frame, span, origin: { value: center } },
    transparent: true,
    depthWrite: false,
    side: T.FrontSide,
    vertexShader: /* glsl */ `
      attribute vec4 seed,movement,life;
      varying vec4 phase;
      varying vec2 st;
      uniform vec2 origin;
      uniform float frame,span;
      void main(){
        float age=frame-life.x;
        float k=age/life.y;
        if(k<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
        float drift=1.-exp(-age*.052);
        vec2 start=seed.xy;
        if(movement.w>.5)start=origin+span*seed.xy+normalize(vec2(-start.y,start.x))*seed.z*.73;
        vec2 xz=start+movement.xy*drift;
        vec4 c=modelViewMatrix*vec4(xz.x,.026+movement.z*drift,xz.y,1.);
        float size=life.z*(.21+drift);
        c.xy+=position.xy*size*vec2(1.,.51+.32*seed.w);
        st=position.xy;
        phase=vec4(k,life.w,seed.w,movement.w);
        gl_Position=projectionMatrix*c;
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 phase;
      varying vec2 st;
      ${noise}
      void main(){
        float k=phase.x;
        vec2 xy=st+vec2(.28*k,-k);
        float v=grain(xy*2.34+13.2*phase.z);
        float w=grain(xy*4.71+v*1.65+phase.z*9.23);
        float alpha=fade(.0,.94,dot(st,st))*smoothstep(.22,.74,v*.45+w*.55);
        alpha*=smoothstep(0.,.119,k)*fade(.27,1.,k)*phase.y;
        vec3 ash=mix(vec3(.24,.21,.21),vec3(.008,.004,.007),phase.w);
        vec3 red=vec3(.219,.003,.006)*fade(.0,.76,k)*fade(-.69,.7,st.y);
        gl_FragColor=vec4(ash+phase.w*red,alpha);
      }`,
  });
  const mesh = new T.Mesh(geom, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  root.add(mesh);
  return (f: number) => {
    mesh.visible = f > 9.66 && f < 94;
  };
}
