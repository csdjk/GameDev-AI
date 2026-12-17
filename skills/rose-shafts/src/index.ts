import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";
import { rose } from "../../rose-aegis/src/index";

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: 8,
    frame: [4.88, 4.54, 4.1],
    extent: 3,
    view: [-0.58, 0.36, 1],
    fields: ["slope", "density", "dust", "projection"],
  });
  const light = `
 const vec3 center=vec3(-.61,2.43,-1.27);
 vec3 beam(){return vec3(.48*slope,-1.,1.25*slope);}
 vec2 pane(vec3 pt){
 vec3 d=pt-center;
 return (d-beam()*d.z/beam().z).xy/1.29;
 }
 `;
  // Carved archivolts and paired fluted columns behind the source plane.
  fx.strip(
    1,
    1,
    `
 pos=vec3((uv.x-.5)*3.84,uv.y*4.56,-1.32);
 pos.x+=center.x;
 `,
    `
 vec2 v=point3.xy-center.xy;
 float x=abs(v.x),y=v.y;
 float arch=length(vec2(x+.36,max(0.,y)))-1.94;
 float trim=abs(arch);
 
 float stepY=max(0.,.31-point3.y);
 float outer=.15+stepY*.48+.083*bell(y,.093);
 if(trim>outer|| (y<0.&&x<1.41))discard;
 float side=sin((x-1.45)*76.);
 float stone=.085+.11*grain2(point3.xy*18.)+.33*sq(1.-trim/.24);
 if(y<0.)stone*=.54+.46*side;
 col=vec3(.28,.35,.57)*stone;
 float gild=bell(trim-.125,.009)+.64*bell(trim-.076,.004);
 gild+=bell(y,.022)+bell(y+.082,.01)+bell(point3.y-.21,.016);
 col+=vec3(.97,.49,.122)*gild*.85;
 `,
    "solid",
    1,
    light,
  );
  fx.strip(
    1,
    1,
    `pos=vec3((uv*2.-1.)*1.43,0.)+center;`,
    `
 vec2 v=(st*2.-1.)*1.43/1.29;
 float r=length(v);if(r>1.09)discard;
 col=r<1.?rosette(v)*.91:vec3(.064,.028,.012)+tint*(bell(r-1.012,.009)+bell(r-1.072,.007));
 `,
    "solid",
    1,
    light + rose,
  );
  fx.strip(
    1,
    1,
    `
 pos=center+vec3((uv*2.-1.)*1.31,0.);
 pos+=beam()*(pos.y-.026);
 `,
    `
 vec2 v=st*2.-1.;
 float r=length(v);
 col=rosette(v)*projection*.83;
 opacity=(1.-smoothstep(.87,1.,r))*(.48+.29*grain2(v*103.));
 `,
    "glow",
    1,
    rose + light,
  );
  // Intersect the view ray with a sheared cylinder. Integrating only its
  // visible interval keeps the transmittance stable when orbiting.
  const volume = fx.layer(
    new T.BoxGeometry(2, 2, 2),
    `
 eye=inverse(modelViewMatrix)[3].xyz;
 pos=center+vec3(position.xy*1.31,0.);
 pos+=beam()*pos.y*(.5+.5*position.z);
 `,
    `

 vec3 dir=normalize(eye-point3);
 vec2 u=pane(point3),v=pane(point3+dir)-u;
 float a=max(dot(v,v),.000001),b=dot(u,v),c=dot(u,u)-1.;
 float h=b*b-a*c;
 if(h<=0.)discard;
 float lo=max(0.,(-b-sqrt(h))/a),hi=min(length(eye-point3),(-b+sqrt(h))/a);
 if(dir.y<0.)hi=min(hi,-point3.y/dir.y);
 if(dir.z<0.)hi=min(hi,(center.z-point3.z)/dir.z);
 if(hi<=lo)discard;
 vec3 sum=vec3(0.);
 float stepSize=(hi-lo)/20.;
 float offset=lo+stepSize*hash(gl_FragCoord.xy);
 #pragma unroll_loop_start
 for(int i=0;i<20;i++){
 {
 float d=offset+float(UNROLLED_LOOP_INDEX)*stepSize;
 vec2 xy=u+v*d;
 float r=length(xy);
 float k=atan(xy.y,xy.x);
 float rays=cos(k*12.+r*2.);
 vec3 hue=jewel(floor(k*1.909859+.5)*2.094+step(.76,r)*1.6);
 float band=.105+.9*sq(rays)*sq(sin(r*9.3+.33*cos(k*6.)));
 sum+=mix(hue,tint,.12)*band*(1.-smoothstep(.86,1.,r));
 }
 }
 #pragma unroll_loop_end
 col=sum*stepSize*density*(.74+.068*sin(t*1.570796));
 opacity=.81;
 `,
    "glow",
    1,
    light + rose + "varying vec3 eye;",
  );
  volume.material.side = T.BackSide;
  fx.flare(
    `
 float a=seed.x*tau+.24*sin(t*.785398+id);
 pos=center+vec3(polar(a)*sqrt(seed.y)*1.28,0.);
 pos+=beam()*(pos.y-.06)*seed.z;
 radius=vec2(.012+.036*seed.z)*step(hash(vec2(id,36.)),dust);
 `,
    `col=mix(tint,vec3(.35,.64,1.),seed.y)*2.4;opacity=glint(q)*(.43+.57*sq(sin(t*1.570796+id)));`,
    580,
    light,
  );
  return fx.finish();
}
