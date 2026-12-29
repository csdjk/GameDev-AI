import * as T from "three";

export function generator(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export const noise = /* glsl */ `
float hash(vec2 p) {
  vec3 p3 = fract(p.xyx*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float vn(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
float grain(vec2 p){
  return vn(p)*.57 + vn(p*2.13-5.1)*.28 + vn(p*4.73+16.)*.15;
}
float sq(float v){return v*v;}
float sat(float x){ return clamp(x,0.,1.); }
float fade(float a,float b,float x){return 1.-smoothstep(a,b,x);}
// Filter thin, tapered filaments by their pixel footprint.
float filament(float d,float radius){
  float px=max(.0001,.42*fwidth(d));
  float inv=inversesqrt(radius*radius+px*px);
  return radius*inv*exp(-sq(d*inv));
}
`;

export function disposeTree(root: T.Object3D) {
  const geometry = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>();
  root.traverse((n) => {
    if (n instanceof T.InstancedMesh) n.dispose();
    if (n instanceof T.Mesh || n instanceof T.Points) {
      geometry.add(n.geometry);
      for (const m of [n.material].flat()) materials.add(m);
    }
  });
  geometry.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  root.removeFromParent();
}

export const center = new T.Vector2(-0.16, 0.28);
export const dx = 0.754,
  dz = Math.sqrt(1 - dx * dx);
export const rays = [
  [-dx, dz],
  [dx, dz],
  [dx, -dz],
  [-dx, -dz],
] as const;
export const RANGE = 11.5;
export function rangeAt(age: number) {
  return RANGE * (1 - Math.exp(-Math.max(age, 0) * 0.46));
}
