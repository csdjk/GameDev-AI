import * as T from "three";
import { aboveLake, slope } from "./surface";

// A broken ring grows at the *point of impact*, independently of the camera.
// Its birth time is analytic so a scrub back to the same instant is exact.
export function rain(capacity: number) {
  const plane = new T.PlaneGeometry(2, 2);
  const falls = new T.InstancedBufferAttribute(
    new Float32Array(capacity * 4),
    4,
  );
  falls.setUsage(T.DynamicDrawUsage);
  plane.setAttribute("splash", falls);
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    vertexShader: `
      attribute vec4 splash;
      varying vec2 p;
      varying float age, strength, salt;
      void main(){
        p=position.xy;
        vec3 anchor=instanceMatrix[3].xyz;
        age=splash.x;strength=splash.y;salt=splash.w;
        vec3 world=anchor+vec3(p.x, -p.y*${slope},p.y)*splash.z;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      varying float age,strength,salt;
      void main(){
        float phi=atan(p.y,p.x);
        float scallop=sin(3.*phi+salt)+.41*sin(8.*phi-salt+1.83*age);
        float r=length(p)+.029*scallop;
        float w=.063+.052*(1.-age);
        float a=max(.041,fwidth(r)*.61);
        float ring=1.-smoothstep(w*.17,w+a,abs(r-.744));
        float core=(1.-smoothstep(.13,.41+a,r))*(1.-smoothstep(.01,.54,age));
        float inner=(1.-smoothstep(.02,.066+a,abs(r-.407)))*smoothstep(.04,.46,age);
        float lip=.28+.72*smoothstep(-.53,.13,scallop-.23*p.y);
        float v=clamp(core+lip*(ring+.45*inner),0.,1.);
        float light=strength*(1.-smoothstep(.02,.91,age));
        if(v<.012)discard;
        gl_FragColor=vec4(mix(vec3(.008,.23,.56),vec3(.69,.962,1.),v*v),v*light);
      }`,
  });
  const mesh = new T.InstancedMesh(plane, material, capacity);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const matrix = new T.Matrix4();
  let count = 0;
  function add(x: number, z: number, dt: number, r: number) {
    if (r < 0.007) return;
    const age = dt / (0.127 + 3.28 * r);
    if (age >= 1 || age < 0) return;
    matrix.makeTranslation(x, -aboveLake(0, z) + 0.003, z);
    mesh.setMatrixAt(count, matrix);
    falls.setXYZW(
      count,
      age,
      Math.min(1, r * 33),
      (0.083 + 5.741 * r) * (0.34 + 1.19 * Math.sqrt(age)),
      x * 13.41 + z * 7.03,
    );
    count++;
  }
  function finish() {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count) {
      falls.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
    count = 0;
  }
  return { mesh, add, finish };
}
