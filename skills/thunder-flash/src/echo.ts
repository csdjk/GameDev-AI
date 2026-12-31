import * as T from "three";
import { brine } from "../../tide-cut/src/brine";
import { FPS } from "./pose";
import type { Performer } from "./index";

// Two discarded poses at the push and the cut. Sample the skinned surface,
// not a photograph: the motion echoes must survive an orbit or a reflection.
export function echoes(performer: Performer) {
  const root = new T.Group();
  const skin = performer.actor.getObjectByName("SKM_Quinn_Simple_LOD2") as T.SkinnedMesh;
  const p = new T.Vector3();
  const ghosts = [59.65, 61.58].map(birth => {
    performer.sample(birth / FPS);
    skin.skeleton.update();
    const n = skin.geometry.getAttribute("position").count;
    const pos = new T.BufferAttribute(new Float32Array(n * 3), 3);
    for (let i = 0; i < n; i++) {
      skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    const g = new T.BufferGeometry();
    g.setIndex(skin.geometry.getIndex()!.clone());
    g.setAttribute("position", pos);
    g.computeVertexNormals();
    const age = { value: 0 };
    const mat = new T.ShaderMaterial({
      uniforms: { age },
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      vertexShader: `
        uniform float age;
        varying vec3 coord;
        varying float edge;
        void main(){
          vec3 p=position;
          float ripple=.5+.5*sin(p.y*63.+1.7*sin(p.y*42.));
          p.x+=ripple*.24*age;
          coord=p;
          vec4 eye=modelViewMatrix*vec4(p,1.);
          edge=1.-abs(dot(normalize(normalMatrix*normal),normalize(-eye.xyz)));
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader: `
        varying vec3 coord;
        varying float edge;
        uniform float age;
        ${brine}
        void main(){
          float tear=noise(vec2(coord.x*2.-age*3.,coord.y*39.+coord.z*.34));
          float bands=1.-smoothstep(.0,.33,age+.17-.69*tear-.33*edge);
          float rim=smoothstep(.32,.87,edge);
          vec3 c=mix(vec3(1.49,.37,.002),vec3(2.26,1.09,.041),rim);
          float a=bands*.42*smoothstep(0.,.11,age)*(1.-smoothstep(.28,1.,age));
          gl_FragColor=vec4(c*a,a);
        }`,
    });
    const mesh = new T.Mesh(g, mat);
    mesh.renderOrder = 3;
    root.add(mesh);
    return { mesh, age, birth };
  });
  performer.sample(0);
  return {
    root,
    draw(f: number) {
      for (const e of ghosts) {
        const t = (e.age.value = (f - e.birth) / 6.6);
        e.mesh.visible = t > 0 && t < 1;
      }
    },
    dispose() {
      for (const e of ghosts) {
        e.mesh.geometry.dispose();
        e.mesh.material.dispose();
      }
    },
  };
}
