import * as T from "three";
import { brine } from "../../tide-cut/src/brine";
import { FPS } from "./pose";
import type { Performer } from "./index";

// Two discarded poses at the push and the cut. Sample the skinned surface,
// not a photograph: the motion echoes must survive an orbit or a reflection.
export function echoes(performer: Performer) {
  const root = new T.Group();
  const opacity = { value: 1 };
  const skin = performer.actor.getObjectByName("SKM_Quinn_Simple_LOD2") as T.SkinnedMesh;
  const p = new T.Vector3();
  // The refined echo is sampled just past the target, leaving the actual
  // cut clear instead of drawing a partial second body over the shell.
  const ghosts = [59.65, 61.58, 62.18].map((birth, index) => {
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
      uniforms: { age, opacity },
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
        uniform float age, opacity;
        ${brine}
        void main(){
          float tear=noise(vec2(coord.x*2.-age*3.,coord.y*39.+coord.z*.34));
          float bands=1.-smoothstep(.0,.33,age+.17-.69*tear-.33*edge);
          float rim=smoothstep(.32,.87,edge);
          vec3 c=mix(vec3(1.49,.37,.002),vec3(2.26,1.09,.041),rim);
          float a=bands*.42*smoothstep(0.,.11,age)*(1.-smoothstep(.28,1.,age));
          a*=opacity;
          gl_FragColor=vec4(c*a,a);
        }`,
    });
    const mesh = new T.Mesh(g, mat);
    mesh.renderOrder = 3;
    root.add(mesh);
    return { mesh, age, birth, shared: index === 0, refined: index === 2 };
  });
  performer.sample(0);
  return {
    root,
    draw(f: number, refined: boolean) {
      opacity.value = refined ? 0.38 : 1;
      for (const e of ghosts) {
        const t = (e.age.value = (f - e.birth) / (refined ? 4.4 : 6.6));
        e.mesh.visible = (e.shared || e.refined === refined) && t > 0 && t < 1;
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
