import * as T from "three";
import {
  sequence,
  cells,
  type Host,
} from "../../../website/rendering/elemental";
export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: 4.5,
    frame: [5.6, 3.18, 2.2],
    extent: 4,
    view: [0.28, 0.38, 1],
    fields: ["spireHeight", "slant", "heat", "eject"],
  });
  const path = `
 float born(float x){return .27+.31*(x+2.25);}
 float growth(float age){return smoothstep(0.,.27,age)*(1.-smoothstep(1.53,2.65,age))+.12*bell(age-.27,.09);}
 `;
  const stone = new T.CylinderGeometry(
    0.085,
    0.48,
    1,
    6,
    3,
    false,
  ).toNonIndexed();
  fx.layer(
    stone,
    `
 float cluster=floor(id/5.),slot=mod(id,5.);
 float x=-2.16+cluster*.61;
 float age=p-born(x)-seed.y*.13;
 float h=growth(age);
 float size=slot<.5?1.:.23+.41*seed.x;
 float y=position.y+.5;
 vec2 base=polar(slot*2.37+cluster)*(.21+.38*seed.z)*step(.1,slot);
 pos.xz=spin(id*3.57)*position.xz*(.66+size*.47);
 pos.xz+=base+vec2(x,.16*sin(2.*cluster))+y*slant*(base*.86+vec2(.47,.04))*size;
 pos.y=(y*(1.41+1.19*seed.x)+.27*position.x-.16*position.z)*size*spireHeight*h-.04;
 pos.y-=1.-h;
 `,
    `
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 float shade=.13+.87*abs(dot(n,normalize(vec3(-.49,.83,.26))));
 vec2 v=vec2(point3.x+point3.z*.67,point3.y*.53);
 vec2 grain=v*5.3;
 float noise=fbm(grain*5.);
 float vein=cell(grain+.41*noise).x;
 float lava=(bell(vein,.033)+.39*bell(vein,.114))*smoothstep(.31,.7,noise);
 float ember=heat*(lava+.64*exp(-point3.y*3.2));
 col=vec3(.066,.104,.18)*sq(shade)*(.48+noise)+vec3(.009,.006,.015);
 col+=tint*ember*2.33+vec3(1.,.42,.05)*sq(ember);
 `,
    "solid",
    40,
    path + cells,
  );
  fx.disk(
    `pos*=vec3(3.13,1.,1.49);pos.y=.014;`,
    `
 float x=q.x*3.13,age=p-born(x);
 float z=q.y+.113*sin(x*6.)+.14*grain2(vec2(x*17.,2.));
 float crack=cell(vec2(x,z)*4.+.28*grain2(q*57.)).x;
 float m=bell(z,.57)*(1.-smoothstep(.77,1.,r))*smoothstep(-.23,.02,age)*(1.-smoothstep(1.5,2.5,age));
 col=tint*heat*1.9+vec3(.45,.124,.014);
 opacity=m*(.36+bell(crack,.051)*1.3+bell(z,.094));
 `,
    1,
    "glow",
    path + cells,
  );
  fx.layer(
    new T.DodecahedronGeometry(0.096),
    `
 float x=mix(-2.18,2.18,seed.x);
 float a=p-born(x)-seed.y*.2;
 float u=max(0.,a);
 float y=max(0.,u*(1.25-u)*3.5)+.35*max(0.,(u-1.25)*(1.87-u)*6.);
 pos.xz=spin(id+u*5.)*pos.xz;pos.xy=spin(u*7.)*pos.xy;
 pos*=step(0.,a)*(.3+seed.z)*(1.-smoothstep(1.56,2.26,u));
 pos+=vec3(x+u*(seed.z-.38),.046+y*eject*(.2+1.31*seed.y),sin(id)*(.39+u*.69));
 `,
    `col=vec3(.09,.13,.2)*sq(faceN.y)+tint*heat*max(0.,faceN.x)*.51;`,
    "solid",
    135,
    path,
  );
  fx.flare(
    `
 float x=mix(-2.24,2.24,seed.x),age=p-born(x)-seed.y*.59;
 pos=vec3(x+age*(seed.y-.32),.05+age*(seed.z*4.5-age*3.16)*eject,sin(id)*.78);
 radius=vec2(.022,.13)*step(.0,age)*seed.z;
 `,
    `col=tint*2.1+vec3(1.,.52,.08);opacity=bell(r,.58);`,
    430,
    path,
  );
  fx.flare(
    `
 float x=mix(-2.14,2.14,seed.x),a=p-born(x);
 pos=vec3(x,.17+.35*a,.27+seed.y*.46);
 radius=vec2(.77,.56)*growth(a);
 `,
    `col=tint*heat;opacity=.19*bell(r,.52)*fbm(q*4.-p);`,
    32,
    path,
  );
  return fx.finish();
}
