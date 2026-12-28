import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { UnitySceneManifest } from "../unity-assets/types";

// This archive contains only a camera, a light and the sample props. Keep
// the camera scripts, without requesting the replaced meshes or their maps.
export function motionManifest(archive: UnitySceneManifest): UnitySceneManifest {
  return { ...archive, nodes: archive.nodes.filter(node => !node.mesh), materials: [], textures: [] };
}

export function mountDrone(scene: T.Scene) {
  const shell = new T.MeshStandardMaterial({color:0xd6e1eb, roughness:.29, metalness:.18});
  const enamel = new T.MeshStandardMaterial({color:0xff510d, roughness:.27, metalness:.22});
  const frame = new T.MeshStandardMaterial({color:0x17212d, roughness:.39, metalness:.62});
  const alloy = new T.MeshStandardMaterial({color:0x73889b, roughness:.28, metalness:.85});
  const glass = new T.MeshStandardMaterial({color:0x060e1b, roughness:.16, metalness:.48, envMapIntensity:.32});
  const cyan = new T.MeshBasicMaterial({color:0x13edff});
  const amber = new T.MeshBasicMaterial({color:0xffb62e});
  const body = new T.Group();
  body.name = "Ducted fan drone";
  const parts = new Map<T.Material,T.BufferGeometry[]>();
  function part(material: T.Material, geometry: T.BufferGeometry, x: number, y: number, z: number) {
    geometry.translate(x,y,z);
    const pieces = parts.get(material) ?? [];
    if (geometry.index) {
      pieces.push(geometry.toNonIndexed());
      geometry.dispose();
    } else pieces.push(geometry);
    parts.set(material,pieces);
  }
  function box(w: number,h: number,d: number,r: number,segments=2) {
    return new RoundedBoxGeometry(w,h,d,segments,r);
  }
  function cylinder(radius: number,height: number) {
    return new T.CylinderGeometry(radius,radius,height,32);
  }
  function ring(profile: number[][]) {
    return new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),48);
  }
  // Transform the smooth normals with the bend. Recomputing normals on
  // this unindexed mesh would break the visor highlights at every triangle.
  function visor(w: number,h: number,r: number) {
    const g = box(w,h,.39,r,7);
    const a = g.getAttribute("position");
    const normals = g.getAttribute("normal"), n = new T.Vector3();
    for(let i=0;i<a.count;i++) {
      const x=a.getX(i), y=a.getY(i);
      a.setZ(i,a.getZ(i)-.35*x*x-.26*y*y);
      n.fromBufferAttribute(normals,i);
      n.set(n.x+.7*x*n.z,n.y+.52*y*n.z,n.z).normalize();
      normals.setXYZ(i,n.x,n.y,n.z);
    }
    return g;
  }
  part(frame,box(.882,.732,.734,.28,6),0,0,-.032);
  part(enamel,box(.914,.772,.52,.25,6),0,0,-.135);
  part(shell,box(.94,.786,.556,.278,7),0,.003,.084);
  part(frame,visor(.874,.582,.19),0,.021,.243);
  part(alloy,visor(.838,.544,.188),0,.021,.252);
  part(glass,visor(.816,.521,.185),0,.021,.261);
  for (const sign of [-1,1]) {
    part(cyan,new T.CapsuleGeometry(.035,.103,6,16).scale(1,1,.52).rotateY(.105*sign),
      sign*.144,.026,.448);
    part(cyan,box(.061,.011,.013,.005),sign*.251,-.075,.432);
    part(frame,box(.108,.132,.15,.032),sign*.457,-.025,-.048);
    part(alloy,cylinder(.055,.067).rotateZ(Math.PI/2),sign*.492,-.027,-.05);
    part(frame,box(.226,.079,.098,.026).rotateZ(sign*.44),sign*.534,.024,-.052);
    for(let i=0;i<3;i++)
      part(frame,box(.018,.014,.093,.006,1),sign*(.078+.038*i),.396,.046);
  }
  // Underbody cooling grille, sensor and beacon.
  part(enamel,box(.385,.066,.083,.03),0,-.303,.3);
  for(let i=-3;i<=3;i++) part(frame,box(.018,.038,.018,.006,1),i*.038,-.303,.34);
  part(frame,cylinder(.197,.073),0,-.405,0);
  part(alloy,cylinder(.167,.032),0,-.454,0);
  part(cyan,cylinder(.144,.018),0,-.473,0);
  part(frame,cylinder(.109,.039),0,-.482,0);
  part(frame,cylinder(.043,.054),-.226,.371,-.121);
  part(alloy,cylinder(.012,.133).rotateZ(.23),-.239,.451,-.121);
  part(enamel,cylinder(.043,.025).rotateZ(.23),-.252,.506,-.121);
  part(amber,new T.SphereGeometry(.04,20,12),-.258,.534,-.121);

  // Only the two impellers have relative motion. Batch the rest by finish.
  const blades: T.BufferGeometry[] = [];
  for(let i=0;i<5;i++) blades.push(box(.159,.012,.051,.006,1)
    .rotateX(.27).translate(.127,0,0).rotateY(i*Math.PI*2/5));
  const rotorGeometry = mergeGeometries(blades);
  for (const blade of blades) blade.dispose();
  const rotors: T.Mesh[] = [];
  const pitch = .29;
  for (const sign of [-1,1]) {
    const x=sign*.778, y=.098, z=-.044;
    const duct = (material:T.Material, geometry:T.BufferGeometry) =>
      part(material,geometry.rotateX(pitch),x,y,z);
    duct(enamel,ring([[.215,-.063],[.232,-.078],[.259,-.078],[.274,-.057],[.28,.034],
      [.275,.054],[.264,.064],[.232,.064],[.216,.049],[.215,-.063]]));
    duct(frame,ring([[.213,.05],[.213,-.074],[.23,-.079],[.248,-.08],[.25,-.067],[.219,-.065],[.219,.05],[.213,.05]]));
    duct(shell,ring([[.217,.047],[.224,.063],[.233,.071],[.262,.071],[.272,.06],[.279,.044],[.278,.032],[.217,.047]]));
    duct(frame,ring([[.279,-.042],[.281,-.04],[.283,.018],[.28,.022],[.279,-.042]]));
    duct(cyan,new T.TorusGeometry(.282,.006,6,48).rotateX(Math.PI/2).translate(0,-.008,0));
    for (let i=0;i<3;i++) duct(frame,box(.192,.019,.021,.008,1)
      .translate(.132,-.036,0).rotateY(i*Math.PI*2/3));
    duct(frame,cylinder(.061,.1));
    duct(enamel,cylinder(.053,.018).translate(0,.056,0));
    duct(alloy,cylinder(.026,.012).translate(0,.071,0));
    const rotor = new T.Mesh(rotorGeometry,alloy);
    rotor.position.set(x,y,z);
    rotor.rotation.x = pitch;
    rotors.push(rotor);
    body.add(rotor);
  }
  for (const [material, pieces] of parts) {
    body.add(new T.Mesh(mergeGeometries(pieces),material));
    for (const piece of pieces) piece.dispose();
    pieces.length=0;
  }
  const data = scene.userData;
  body.position.y = 1.12;
  scene.add(body);
  data.motionDrone = {body,rotors};
  data.showcaseDirection = new T.Vector3(0,.19,1);
  data.showcaseBounds = new T.Box3(new T.Vector3(-2.36,-.19,-.88),new T.Vector3(2.36,2.43,.88));
  // The swept path is horizontal on desktop and turns diagonally on phones.
  // Fit the central volume here and use the available lateral space in flight.
  data.showcasePoints = [new T.Vector3(-1.26,.125,0),new T.Vector3(1.26,2.115,0)];
  return {
    dispose() {
      body.removeFromParent();
      for (const child of body.children) {
        if (child instanceof T.Mesh && child.geometry!==rotorGeometry) child.geometry.dispose();
      }
      rotorGeometry.dispose();
      for (const material of parts.keys()) material.dispose();
      delete data.motionDrone;
      delete data.showcaseDirection;
      delete data.showcaseBounds;
      delete data.showcasePoints;
    },
  };
}

export type Drone = { body:T.Group; rotors:T.Mesh[] };
