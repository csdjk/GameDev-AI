import * as T from "three";
import type { UrpKernel } from "./catalog";

export function postSubject(host: T.Group, kernel: UrpKernel, tickers: Array<() => void>, clock: {value: number}) {
  if (kernel === "rim") {
    const knot = new T.Mesh(new T.TorusKnotGeometry(.54,.205,240,36),
      new T.MeshStandardMaterial({ color: 0x305798, roughness: .44 }));
    knot.rotation.z = -.34;
    host.add(knot);
    return knot;
  }
  if (kernel !== "taa" && kernel !== "shafts") return;
  const frame = new T.MeshStandardMaterial({color:0x243547, roughness:.54});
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
    const slats = Array.from({length:13}, (_,i) => bar(2.13,.073,0,(i-6)*.12,0));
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
  for (let i=-15;i<=15;i++) bar(.011,.41,i*.094,-.31,.03);
  bar(2.94,.027,0,-.1,.03);
  for (let i=0;i<3;i++) bar(2.46,.0045,0,.43-i*.075,.025).rotation.z=.206;
  for (const x of [-.89,-.295,.295,.89]) bar(.72,.009,x,-.31,.056).rotation.z=x<0?-.59:.59;
  const car = bar(.49,.21,0,-.38,.22,new T.MeshStandardMaterial({color:0xe65524}));
  for (let i=-1;i<=1;i++) {
    const window = bar(.11,.066,0,0,0,light);
    car.add(window);
    window.position.set(i*.145,.031,.008);
  }
  tickers.push(() => {
    car.position.x=1.14*Math.sin(clock.value*1.13);
    host.position.x=.12*Math.sin(clock.value*.64);
  });
  return deck;
}
