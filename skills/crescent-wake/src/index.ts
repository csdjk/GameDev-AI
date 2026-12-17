import { sequence, type Host } from "../../../website/rendering/elemental";
export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: 3.6,
    frame: [5.5, 2.95, 1.25],
    extent: 4,
    view: [0.24, 0.28, 1],
    fields: ["arcHeight", "curve", "trail", "edgeWidth"],
  });
  const path = `
 float front(){return mix(-1.93,2.28,smoothstep(.53,2.42,p));}
 float crest(float y){return front()+(.47-1.19*y*y)*curve;}
 vec3 wavePos(float y){return vec3(crest(y),1.415+1.37*arcHeight*y,.56*y);}
 `;
  fx.strip(
    1,
    128,
    `
 float a=mix(1.58,-1.65,uv.x*smoothstep(.04,.78,p));
 pos=vec3(-1.7,1.426,0.)+vec3(polar(a)*(.13+uv.y*1.28),uv.y*a*.35);
 `,
    `col=tint+vec3(1.,.46,.095)*st.y;opacity=(.22*st.y+bell(st.y-.94,.038))*sq(st.x)*pulse(.04,.37,.63,1.12);`,
    "glow",
    3,
  );
  fx.strip(
    1,
    140,
    `
 float y=uv.x*2.-1.;pos=wavePos(y);
 pos.x+=((uv.y-.81)*(.025+.97*(1.-y*y))*edgeWidth);
 `,
    `
 float w=st.y,mask=pow(max(.0,sin(st.x*3.14159)),.38);
 float lace=fbm(vec2(st.x*26.,w*3.-p*8.));
 col=mix(vec3(.24,.037,.85),tint*1.8,w)+vec3(2.5,1.94,1.3)*bell(w-.782,.077);
 opacity=mask*pulse(.31,.74,2.15,2.67)*(.45*sq(w)+bell(w-.75,.13)+.55*bell(w-.55,.32)*lace);
 `,
    "glow",
    1,
    path,
  );
  fx.strip(
    78,
    52,
    `
 float y=(seed.x*2.-1.)*.97;
 float u=uv.x;
 pos=wavePos(y);
 float d=(1.-u)*trail*(.34+2.29*seed.y);
 pos.x-=d;
 pos.y+=.08*sin(d*2.8+id)*d+.011*(uv.y-.5)*(1.+3.*seed.z);
 pos.z+=d*(seed.z-.5)*.29;
 `,
    `col=mix(tint*1.8,vec3(2.,.8,.2),step(.83,seed.z));opacity=st.x*st.x*bell(st.y-.5,.33)*pulse(.32,.81,2.06,2.54)*(.32+.68*seed.y);`,
    "glow",
    1,
    path,
  );
  fx.strip(
    9,
    116,
    `
 float y=uv.x*2.-1.;pos=wavePos(y);
 pos.x+=(uv.y-.5)*(id<.5?.068:.014)+step(.5,id)*(.32*seed.z-.36*seed.y)*(1.-y*y);
 pos.z+=.04;
 `,
    `col=tint*2.+vec3(1.74,1.21,.65);opacity=bell(st.y-.5,.26)*pulse(.3,.72,2.22,2.65)*sin(st.x*3.14159);`,
    "glow",
    1,
    path,
  );
  fx.disk(
    `pos*=vec3(3.,1.,1.12);pos.y=.018;`,
    `
 float x=q.x*3.,z=q.y+.28+.12*(grain2(vec2(14.*x,1.))-.5);
 float d=front()-x;
 col=mix(tint,vec3(1.85,.55,.13),bell(z,.15));
 opacity=(bell(z,.036)+.21*bell(z,.17)+.37*bell(d,.42)*bell(q.y,.64))*smoothstep(-.22,.16,d)*pulse(.4,.6,2.17,3.43);
 `,
    1,
    "glow",
    path,
  );
  fx.flare(
    `
 float age=mod(p+seed.z,.65);
 pos=vec3(front()-.41-age*(.33+seed.x*2.4),.06+age*(seed.y*3.3-3.7*age),-.44+seed.x*.63);
 radius=vec2(.067,.029)*(.32+seed.y);
 `,
    `col=vec3(2.,1.16,.36);opacity=glint(q)*pulse(.49,.65,2.21,2.75);`,
    175,
    path,
  );
  return fx.finish();
}
