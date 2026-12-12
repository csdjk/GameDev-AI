import * as T from "three";
import type { Values } from "../../../website/catalog/data";
import { disposeStudyGroup, mesh, surface } from "../../../website/catalog/post-study-subjects";

type Context = { scene: T.Scene; camera: T.PerspectiveCamera };

export function createDemo({ scene, camera }: Context) {
  const hall = new T.Group();
  hall.name = "Wide-angle concourse";
  scene.add(hall);
  const limestone = surface(0xe4d7b9, .04, .72);
  const terrazzo = surface(0xa1a99d, .09, .52);
  const darkTeal = surface(0x284f51, .13, .50);
  const enamel = surface(0x2f7b77, .26, .43);
  const bronze = surface(0xae8150, .5, .35);
  const lacquer = surface(0xcf502c, .28, .23);
  const opal = new T.MeshBasicMaterial({color: new T.Color(1.5,1.29,.94)});
  const glass = new T.MeshBasicMaterial({color: 0x91b8af});
  const cube = new T.BoxGeometry();
  const sphere = new T.SphereGeometry(1, 48, 32);
  const cylinder = new T.CylinderGeometry(1,1,1,48);
  const box = (mat: T.Material, x: number, y: number, z: number, w: number, h: number, l: number) => {
    const part = mesh(hall,cube,mat,x,y,z);
    part.scale.set(w,h,l);
    return part;
  };
  const post = (mat: T.Material, x: number, y: number, z: number, radius: number, h: number) => {
    const part = mesh(hall,cylinder,mat,x,y,z);
    part.scale.set(radius,h,radius);
    return part;
  };

  box(terrazzo,0,-1.59,-2,16,.18,17);
  box(limestone,0,2.42,-2,12,.18,17);
  box(enamel,0,.40,-9,13,4.0,.28);
  // Parallel floor joints and ceiling beams show how the horizontal image bounds bend.
  for (let n=-7;n<=7;n++) box(darkTeal,n,-1.495,-2,.018,.012,17);
  for (let z=-9;z<=6;z+=1.3) {
    box(darkTeal,0,-1.495,z,15,.012,.015);
    box(limestone,0,2.24,z,11,.21,.115);
  }
  for (const sign of [-1,1]) {
    box(darkTeal,sign*4.75,.41,-2,.16,3.85,16);
    box(glass,sign*4.64,.50,-2,.04,2.25,15.9);
    box(enamel,sign*4.53,-.95,-2,.18,1.08,16);
    for (let z=-8;z<=5;z+=1.45) box(bronze,sign*4.59,.51,z,.09,2.28,.047);
    for (const z of [2.5,.35,-1.8,-3.95,-6.1,-8.25]) {
      const x = sign*3.35;
      box(limestone,x,-.1,z,.37,2.8,.39);
      box(enamel,x,-1.18,z,.50,.62,.51);
      box(bronze,x,-.86,z,.49,.047,.50);
      box(limestone,x,1.80,z,.68,.28,.65);
      box(bronze,x,1.97,z,.71,.055,.67);
      post(bronze,x,.97,z+.29,.055,.31);
      mesh(hall,sphere,opal,x,1.20,z+.29).scale.setScalar(.16);
    }
    box(darkTeal,sign*3.35,2.12,-2.85,.60,.24,12.15);
  }

  // Identical round exhibits span equal angular increments in the home camera.
  const homeDistance = 4.4, radius = 4.0;
  for (const angle of [-53,-28,0,28,53]) {
    const phi = T.MathUtils.degToRad(angle);
    const x = radius*Math.sin(phi), z = homeDistance-radius*Math.cos(phi);
    post(darkTeal,x,-1.29,z,.30,.42);
    post(bronze,x,-1.05,z,.31,.055);
    post(limestone,x,-.84,z,.23,.39);
    mesh(hall,sphere,lacquer,x,-.32,z).scale.setScalar(.33);
  }
  // Back-wall medallion and bands anchor the center of projection.
  const ring = mesh(hall,new T.TorusGeometry(1.03,.07,16,96),bronze,0,.48,-8.72);
  ring.scale.z=.62;
  box(bronze,0,.48,-8.76,9,.03,.02);
  const trolley = new T.Group();
  hall.add(trolley);
  mesh(trolley,sphere,enamel,0,-1.04,0).scale.setScalar(.24);
  const carriage = mesh(trolley,cube,bronze,0,-1.34,0);
  carriage.scale.set(.64,.12,.44);

  let horizontalFov = 120, animated = true;
  function updateLens() {
    const vertical = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(horizontalFov) / 2) / camera.aspect));
    if (camera.fov !== vertical) { camera.fov = vertical; camera.updateProjectionMatrix(); }
  }
  return {
    homeOffset: new T.Vector3(0,0,homeDistance),
    set(values: Values) {
      horizontalFov = Number(values.fov);
      animated = values.motion !== false;
      const parameters: T.Vector2 = scene.userData.paniniParameters;
      parameters.set(values.enabled === false ? 0 : Number(values.distance), Number(values.crop));
      updateLens();
    },
    update(time: number) {
      updateLens();
      trolley.position.set(animated ? 3.7 * Math.sin(time*.72) : 0,0,.9);
    },
    dispose() { disposeStudyGroup(hall); },
  };
}
