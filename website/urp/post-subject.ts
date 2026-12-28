import * as T from "three";
import type { UrpKernel } from "./catalog";
import { createPreviewPrimitive, previewKnot } from "../catalog/preview-model";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function postSubject(host: T.Group, kernel: UrpKernel, tickers: Array<() => void>, clock: {value: number}) {
  if (kernel === "decal") {
    // The stamp should straddle a convex wall, a bevel and the studio floor.
    const rounded = new T.Mesh(createPreviewPrimitive("cylinder"),
      new T.MeshStandardMaterial({color:0x154e71,roughness:.38,metalness:.32}));
    rounded.scale.set(.49,.45,.49);
    rounded.position.set(-.433,-.61,-.053);
    const tile = new T.Mesh(new RoundedBoxGeometry(.86,.76,.79,5,.11),
      new T.MeshStandardMaterial({color:0x984725,roughness:.38,metalness:.14}));
    tile.position.set(.395,-.23,.088);
    tile.rotation.y=.36;
    const cut = new T.Mesh(createPreviewPrimitive("gem").center(),
      new T.MeshStandardMaterial({color:0xf8c877,metalness:.75,roughness:.22}));
    cut.scale.setScalar(.186);
    cut.geometry.computeBoundingBox();
    cut.position.set(.36,.15-.186*cut.geometry.boundingBox!.min.y,.054);
    host.add(rounded,tile,cut);
    return tile;
  }
  if (kernel === "rim") {
    const knot = new T.Mesh(previewKnot(240,36).center().scale(.61,.61,.61),
      new T.MeshStandardMaterial({ color: 0x305798, roughness: .44 }));
    knot.rotation.z = -.34;
    host.add(knot);
    return knot;
  }
  if (kernel !== "taa" && kernel !== "shafts") return;
  const frame = new T.MeshStandardMaterial({color:0x243547, roughness:.54});
  const trim = new T.MeshStandardMaterial({color:0xb47b46, metalness:.72, roughness:.29});
  const light = new T.MeshBasicMaterial({color:new T.Color(3,1.72,.59)});
  function bar(w: number,h: number,x: number,y: number,z: number, material: T.Material = frame) {
    const part = new T.Mesh(new T.BoxGeometry(w,h,.045), material);
    part.position.set(x,y,z);
    host.add(part);
    return part;
  }
  if (kernel === "shafts") {
    const sun = new T.Mesh(new T.SphereGeometry(.24,48,28),
      new T.MeshBasicMaterial({ color: new T.Color(9, 6.8, 3.5) }));
    sun.name = "Shaft light source";
    sun.position.set(-.43,.31,-.61);
    host.add(sun);
    const sill = bar(2.28,.095,0,-.81,0);
    bar(2.28,.075,0,.81,0);
    for (const x of [-1.1,1.1]) bar(.08,1.55,x,0,0);
    const wood = new T.MeshStandardMaterial({color:0x56322c,roughness:.42,metalness:.1});
    const slats = Array.from({length:13}, (_,i) => bar(2.13,.073,0,(i-6)*.12,0,wood));
    for (const x of [-.92,.92]) {
      bar(.017,1.55,x,0,.046,trim);
      bar(.022,1.55,x,0,-.046,trim);
    }
    for (const y of [-.786,.786]) bar(2.19,.016,0,y,.031,trim);
    // A cool view through the open slats gives the warm disc a visible edge.
    const sky = new T.MeshBasicMaterial({color:0x32567c});
    bar(2.28,1.64,0,0,-.92,sky);
    tickers.push(() => {
      for (const slat of slats) slat.rotation.x=.61+.56*Math.sin(clock.value*.8);
    });
    return sill;
  }

  // Subpixel cables and diagonal cross braces expose jitter. A moving carriage
  // in front of the static railing also exposes history left after disocclusion.
  const deck = bar(3,.095,0,-.55,0);
  for (const x of [-1.17,1.17]) {
    bar(.055,1.35,x,.12,0);
    bar(.24,.045,x,.8,0);
    bar(.19,.04,x,.75,0,light);
  }
  const uprights=new T.InstancedMesh(new T.BoxGeometry(.011,.41,.045), frame,31);
  const matrix=new T.Matrix4();
  for (let i=-15;i<=15;i++) uprights.setMatrixAt(i+15,matrix.makeTranslation(i*.094,-.31,.03));
  host.add(uprights);
  bar(2.92,.021,0,-.51,.057,trim);
  bar(2.92,.012,0,-.575,.044,light);
  bar(2.94,.027,0,-.1,.03);
  for (let i=0;i<3;i++) bar(2.46,.0045,0,.43-i*.075,.025).rotation.z=.206;
  for (const x of [-.89,-.295,.295,.89]) bar(.72,.009,x,-.31,.056).rotation.z=x<0?-.59:.59;
  const car = new T.Mesh(new RoundedBoxGeometry(.5,.205,.158,3,.036),
    new T.MeshStandardMaterial({color:0xbf3016,roughness:.32,metalness:.32}));
  car.position.set(0,-.344,.22);
  car.scale.setScalar(1.19);
  host.add(car);
  function attach(width:number,height:number,x:number,y:number,z:number,mat:T.Material,angle=0) {
    const piece=bar(width,height,0,0,0,mat);
    car.add(piece);
    piece.position.set(x,y,z);
    piece.rotation.z=angle;
  }
  attach(.446,.024,0,.103,0,frame);
  attach(.442,.013,0,-.04,.059,trim);
  for (const sign of [-1,1]) {
    attach(.119,.009,sign*.052,.142,0,frame,-sign*.53);
    const wheel=new T.Mesh(new T.CylinderGeometry(.036,.036,.13,24),frame);
    wheel.rotation.x=Math.PI/2;
    wheel.position.set(sign*.16,-.108,0);
    car.add(wheel);
  }
  attach(.081,.012,0,.175,0,trim);
  const headlight = new T.MeshBasicMaterial({color:new T.Color(3.5,2.4,1.38)});
  for(const sign of [-1,1]) {
    attach(.033,.021,sign*.217,-.053,.064,headlight);
    attach(.012,.153,sign*.193,.006,.065,trim);
  }
  for (let i=-1;i<=1;i++) {
    const window = bar(.11,.066,0,0,0,light);
    car.add(window);
    window.position.set(i*.144,.026,.059);
  }
  tickers.push(() => {
    car.position.x=1.10*Math.sin(clock.value*1.13);
    host.position.x=.12*Math.sin(clock.value*.64);
  });
  return deck;
}
