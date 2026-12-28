import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function surface(color: number, metalness = 0, roughness = .42) {
  return new T.MeshStandardMaterial({ color, metalness, roughness });
}

export function mesh(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) {
  const object = new T.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

export function block(parent: T.Object3D, size: [number, number, number], material: T.Material, x: number, y: number, z: number, radius = .04) {
  return mesh(parent, new RoundedBoxGeometry(...size, 3, radius), material, x, y, z);
}

export function bezel(parent: T.Object3D, radius: number, tube: number, material: T.Material, x: number, y: number, z: number) {
  return mesh(parent, new T.TorusGeometry(radius, tube, 10, 96), material, x, y, z);
}

export function faceDisc(parent: T.Object3D, radius: number, depth: number, material: T.Material, x: number, y: number, z: number) {
  const part = mesh(parent, new T.CylinderGeometry(radius, radius, depth, 72), material, x, y, z);
  part.rotation.x = Math.PI / 2;
  return part;
}

export function disposeStudyGroup(root: T.Group) {
  root.removeFromParent();
  const geometries = new Set<T.BufferGeometry>();
  const materials = new Set<T.Material>();
  const textures = new Set<T.Texture>();
  root.traverse(object => {
    if (object instanceof T.Mesh) {
      if (object instanceof T.InstancedMesh) object.dispose();
      geometries.add(object.geometry);
      for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(mat);
        if (mat.map) textures.add(mat.map);
      }
    }
  });
  for (const texture of textures) texture.dispose();
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

function drawing(width: number, height: number, paint: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function impeller(root: T.Group) {
  const enamel = surface(0xa45427, .62, .235);
  const brass = surface(0xe6ac5f,.74,.25);
  const signal = new T.MeshBasicMaterial({color:0x92e2ea});
  const steel = surface(0xcdc9bc, .79, .31);
  const black = surface(0x172633, .46,.28);
  const motor = new T.Group();
  motor.position.y = .1;
  root.add(motor);
  block(root, [1.63, .18, .86], black, 0, -1.01, -.08);
  block(root, [1.53, .018, .816], brass, 0, -.911, -.08);
  block(root, [1.46, .066, .776], black, 0, -.872, -.08);
  block(root, [.24, .95, .27], steel, 0, -.53, -.20);
  block(root, [.102, .79, .046], black, 0, -.528, -.052);
  faceDisc(motor, .30, .48, black, 0, 0, -.13);
  bezel(motor, .99, .035, steel, 0, 0, -.015);
  bezel(motor, .93, .008, black, 0, 0, .06);
  bezel(motor, .964, .012, brass, 0, 0, .034);
  bezel(motor, 1.017, .009, black, 0, 0, .014);
  const rotor = new T.Group();
  motor.add(rotor);
  const bladeShape = new T.Shape();
  bladeShape.moveTo(.13, -.025);
  bladeShape.quadraticCurveTo(.48, -.042, .85, .015);
  bladeShape.quadraticCurveTo(.93, .09, .87, .19);
  bladeShape.lineTo(.51, .13);
  bladeShape.quadraticCurveTo(.31, .074, .13, .08);
  bladeShape.closePath();
  const blade = new T.ExtrudeGeometry(bladeShape, { depth: .042, bevelEnabled: true, bevelSegments: 2, bevelThickness: .011, bevelSize: .009, steps: 1 });
  const wire = new T.BoxGeometry(.73, .008, .008);
  const blades = 9;
  const stripe = new T.BoxGeometry(.012,.105,.004);
  const vanes=new T.InstancedMesh(blade,enamel,blades);
  const spokes=new T.InstancedMesh(wire,steel,blades);
  const stripes=new T.InstancedMesh(stripe,black,3*blades);
  const gauge=new T.InstancedMesh(new T.BoxGeometry(.009,.033,.013),signal,72);
  const matrix=new T.Matrix4();
  rotor.add(vanes,spokes,stripes);
  motor.add(gauge);
  for(let i=0;i<gauge.count;i++){
    const angle=i*Math.PI*2/gauge.count;
    matrix.makeRotationZ(angle).setPosition(-.91*Math.sin(angle),.91*Math.cos(angle),.045);
    matrix.scale(new T.Vector3(1,i%6?.48:1,1));
    gauge.setMatrixAt(i,matrix);
  }
  for (let i = 0; i < blades; i++) {
    const angle = 2 * Math.PI * i / blades;
    const c=Math.cos(angle),s=Math.sin(angle);
    vanes.setMatrixAt(i,matrix.makeRotationZ(angle));
    // Painted stripes reveal texture loss while spokes show geometric aliasing.
    for (let j=0;j<3;j++) {
      const x=.705+j*.037;
      stripes.setMatrixAt(3*i+j,matrix.setPosition(x*c-.087*s,x*s+.087*c,.055));
    }
    const spokeAngle = angle + .37;
    spokes.setMatrixAt(i,matrix.makeRotationZ(spokeAngle).setPosition(.55*Math.cos(spokeAngle),.55*Math.sin(spokeAngle),.085));
  }
  faceDisc(rotor, .215, .13, steel, 0, 0, .085);
  bezel(rotor,.198,.013,brass,0,0,.154);
  faceDisc(rotor,.139,.03,black,0,0,.165);
  bezel(rotor,.112,.007,signal,0,0,.185);
  faceDisc(rotor,.081,.039,brass,0,0,.185);
  faceDisc(rotor,.042,.013,black,0,0,.208);
  rotor.rotation.z = .16;
  return rotor;
}

export function cameraBody(root: T.Group, grain: boolean) {
  const charcoal = surface(grain ? 0x505860 : 0x293c40, .20, .57);
  const brass = surface(grain ? 0xb9b7a9 : 0xd9ae6b, .70, .26);
  const dark = surface(0x192229, .46, .34);
  block(root, [2.13, 1.18, .68], charcoal, 0, -.07, 0, .095);
  block(root, [2.16, .21, .69], brass, 0, .49, 0);
  block(root, [2.12, .095, .67], dark, 0, -.64, 0);
  block(root, [.53, .37, .51], dark, -.16, .66, -.07, .045);
  const grip = block(root, [.36, .97, .78], dark, .89, -.09, .04, .11);
  grip.rotation.z = -.035;
  const centerX = -.15, centerY = -.055;
  faceDisc(root, .53, .21, dark, centerX, centerY, .40);
  faceDisc(root, .485, .32, brass, centerX, centerY, .56);
  faceDisc(root, .46, .24, dark, centerX, centerY, .73);
  bezel(root, .43, .029, brass, centerX, centerY, .85);
  bezel(root, .359, .024, charcoal, centerX, centerY, .846);
  const glass = new T.MeshPhysicalMaterial({ color: 0x144450, metalness: .48, roughness: .13, clearcoat: 1 });
  const lens = mesh(root, new T.SphereGeometry(.347, 58, 32), glass, centerX, centerY, .819);
  lens.scale.z = .19;
  const rib = new T.BoxGeometry(.018, .032, .15);
  for (let i = 0; i < 56; i++) {
    const angle = Math.PI * 2 * i / 56;
    mesh(root, rib, charcoal, centerX + .461*Math.cos(angle), centerY + .461*Math.sin(angle), .735).rotation.z = angle;
  }
  mesh(root, new T.CylinderGeometry(.17, .17, .12, 36), charcoal, -.81, .65, 0);
  mesh(root, new T.CylinderGeometry(.095, .105, .07, 32), surface(0xb44938, .4), .77, .63, .09);
  block(root, [.34, .16, .03], dark, -.77, .30, .351, .02);
  block(root, [.27, .09, .008], surface(0xc6d9d4,.25,.23), -.77, .30, .370, .012);
  bezel(root,.25,.008,dark,centerX,centerY,.868);
  bezel(root,.16,.006,charcoal,centerX,centerY,.880);
  const iris = mesh(root,new T.CircleGeometry(.12,7),surface(0x0b1c28,.15,.3),centerX,centerY,.889);
  iris.rotation.z = .14;
  const glint = mesh(root,new T.CircleGeometry(.057,32),new T.MeshBasicMaterial({color:0x8cbbcd}),centerX-.115,centerY+.112,.882);
  glint.scale.y = .27;
  glint.rotation.z = -.46;
  // A swept photographic backdrop covers the complete image and bends smoothly from floor to wall.
  const profile: [number, number][] = [[-.695,6],[-.695,-1.6]];
  for (let i=1;i<=20;i++) {
    const theta = Math.PI*.5*i/20;
    profile.push([-.695+1.35*(1-Math.cos(theta)), -1.6-1.35*Math.sin(theta)]);
  }
  profile.push([6,-2.95]);
  const points: number[] = [], indices: number[] = [];
  for (const [i,[y,z]] of profile.entries()) {
    points.push(-20,y,z,20,y,z);
    if (!i) continue;
    const n = 2*i;
    indices.push(n-2,n-1,n, n,n-1,n+1);
  }
  const sweep = new T.BufferGeometry();
  sweep.setAttribute("position",new T.Float32BufferAttribute(points,3));
  sweep.setIndex(indices);
  sweep.computeVertexNormals();
  mesh(root,sweep,surface(grain ? 0x758d86 : 0x899da7, 0, .92));
}

function targetTexture(detail: boolean) {
  return drawing(1024, 512, g => {
    g.fillStyle = detail ? "#d4cdb8" : "#dadfd9";
    g.fillRect(0,0,1024,512);
    g.strokeStyle = detail ? "#9f9784" : "#35494e";
    g.lineWidth = detail ? 1 : 3;
    for (let x = 0; x <= 1024; x += 32) {
      g.beginPath(); g.moveTo(x,0); g.lineTo(x,512); g.stroke();
    }
    for (let y = 0; y <= 512; y += 32) {
      g.beginPath(); g.moveTo(0,y); g.lineTo(1024,y); g.stroke();
    }
    const centers = detail ? [320, 704] : [512];
    for (const x of centers) {
      const y = 225, r = detail ? 147 : 105;
      g.fillStyle = "#e4e4df";
      g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
      const sectors = detail ? 54 : 16;
      for(let i=0; i<sectors; i++){
        const a = Math.PI*2*i/sectors;
        g.beginPath(); g.moveTo(x,y); g.arc(x,y,r,a,a+Math.PI/sectors); g.closePath();
        g.fillStyle = "#23343a"; g.fill();
      }
      g.fillStyle = "#cc6b3e";
      g.beginPath(); g.arc(x,y,10,0,Math.PI*2); g.fill();
    }
    const swatches = ["#28333a","#586466","#84908a","#c2cbc2","#eef1e8","#a95440","#d69a54","#668981"];
    swatches.forEach((color,i) => {
      g.fillStyle = color;
      g.fillRect(64+i*112,423,112,41);
    });
  });
}

export function chart(root: T.Group, sharpen: boolean) {
  const metal = surface(0x3a4749,.48);
  block(root,[3.94,1.99,.085],metal,0,.05,0);
  const material = new T.MeshStandardMaterial({ map: targetTexture(sharpen), roughness: .83, metalness: 0 });
  mesh(root,new T.PlaneGeometry(3.80,1.87),material,0,.05,.047);
  for (const x of [-1.32,1.32]) {
    block(root,[.10,.32,.12],metal,x,-1.03,-.02);
    block(root,[.5,.065,.54],metal,x,-1.19,0);
  }
}
