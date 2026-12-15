import * as T from "three";
import type { Controls } from "./surfaces";
import { shaderLibrary } from "./surfaces";

function mesh(
  geometry: T.BufferGeometry,
  color: number,
  roughness: number,
  metalness = 0,
) {
  return new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ color, roughness, metalness }),
  );
}
function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: number,
  roughness = 0.68,
  metalness = 0,
) {
  const m = mesh(new T.BoxGeometry(w, h, d), color, roughness, metalness);
  m.position.set(x, y, z);
  return m;
}
export function paintCan(u: Controls) {
  const group = new T.Group();
  const side = new T.Mesh(
    new T.CylinderGeometry(0.55, 0.51, 0.9, 72, 1, true),
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader:
        "varying vec2 tc;varying vec3 n;void main(){tc=uv;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec2 tc;varying vec3 n;void main(){float band=step(.15,tc.y)*step(tc.y,.79);
 vec3 label=mix(vec3(.86,.69,.42),vec3(.08,.23,.27),step(.46,fract(tc.x*5.+tc.y*.6)));
 vec3 c=mix(vec3(.24,.30,.32),label,band);gl_FragColor=vec4(c*(.44+.65*max(dot(normalize(n),normalize(vec3(-.5,.7,.5))),0.)),1.);}`,
    }),
  );
  group.add(side);
  for (const y of [-0.45, 0.45]) {
    const rim = mesh(
      new T.TorusGeometry(y > 0 ? 0.553 : 0.51, 0.022, 10, 72),
      0xc2c3bd,
      0.21,
      0.87,
    );
    rim.position.y = y;
    rim.rotation.x = Math.PI / 2;
    group.add(rim);
  }
  const paint = new T.Mesh(
    new T.CircleGeometry(0.53, 72),
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader:
        "varying vec2 tc;void main(){tc=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `uniform float clock,amount,stripeDensity;varying vec2 tc;${shaderLibrary}
 void main(){vec2 q=tc-.5;float r=length(q),a=atan(q.y,q.x)+clock*.65+amount*6.*r;
 vec2 flow=r*vec2(cos(a),sin(a));float layers=.5+.5*cos(flow.y*36.*stripeDensity+8.*noise(flow*5.));
 vec3 color=mix(vec3(.016,.23,.25),vec3(1.,.68,.32),smoothstep(.32,.70,layers));
 gl_FragColor=vec4(color+.08*pow(max(0.,1.-length(q-vec2(-.22,.12))*4.),5.),1.);}`,
    }),
  );
  paint.rotation.x = -Math.PI / 2;
  paint.position.y = 0.42;
  group.add(paint);
  const handle = mesh(
    new T.TorusGeometry(0.54, 0.016, 8, 42, Math.PI),
    0xbbc6bf,
    0.22,
    0.8,
  );
  handle.position.y = 0.16;
  handle.rotation.x = 0.6;
  group.add(handle);
  return group;
}
export function workshop(u: Controls) {
  const group = new T.Group();
  for (let i = 0; i < 5; i++) {
    const board=box(1.95, 0.08, 0.16, 0, 0.1, i * 0.174 - 0.35, 0x885632);
    board.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
        #include <map_fragment>
        vec3 wood=(vec4(-vViewPosition,1.)*viewMatrix).xyz+cameraPosition;
        float grain=sin(wood.z*418.+4.*sin(wood.x*8.+wood.z*35.));
        diffuseColor.rgb*=.89+.18*grain+.08*cos(wood.z*72.+wood.x*3.);`);
    };
    group.add(board);
  }
  for (const x of [-0.82, 0.82])
    for (const z of [-0.34, 0.34])
      group.add(box(0.09, 0.78, 0.09, x, -0.31, z, 0x39474b, 0.49, 0.69));
  group.add(box(1.74, 0.07, 0.06, 0, -0.48, -0.34, 0x536062, 0.4, 0.69));
  const toolbox = box(
    0.55,
    0.29,
    0.34,
    -0.55,
    0.29,
    0.03,
    0xb53e28,
    0.43,
    0.36,
  );
  group.add(toolbox);
  group.add(box(0.4, 0.04, 0.045, -0.55, 0.47, 0.03, 0x344447, 0.37, 0.68));
  const head = box(0.23, 0.08, 0.1, 0.2, 0.21, 0.2, 0x8c9997, 0.23, 0.85);
  const shaft = box(0.053, 0.058, 0.43, 0.2, 0.19, -0.02, 0xa37e4e);
  group.add(head, shaft);
  for (const [x, z, r] of [
    [0.62, -0.06, 0.17],
    [0.48, 0.24, 0.105],
  ]) {
    const can = mesh(
      new T.CylinderGeometry(r, r, 0.29, 32),
      r>.12 ? 0x89a8b3 : 0x1c7783,
      r>.12 ? .32 : .18,
      r>.12 ? .88 : .07,
    );
    can.position.set(x, 0.29, z);
    if (r>.12) {
      can.material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
          #include <roughnessmap_fragment>
          float height=dot(-vViewPosition,viewMatrix[1].xyz)+cameraPosition.y;
          roughnessFactor+=.09*sin(height*688.)*(1.-smoothstep(.002,.007,fwidth(height)));`);
      };
    }
    const lip=new T.Mesh(new T.TorusGeometry(r,.009,8,48),can.material);
    lip.position.y=.145;
    lip.rotation.x=Math.PI/2;
    can.add(lip);
    group.add(can);
  }
  const post = box(
      0.044,
      0.81,
      0.044,
      -0.77,
      0.53,
      -0.34,
      0xe3bb4d,
      0.52,
      0.35,
    ),
    housing = box(0.3, 0.2, 0.14, -0.77, 0.96, -0.31, 0xe7a937, 0.42, 0.25);
  const panel = new T.Mesh(
    new T.PlaneGeometry(0.21, 0.13),
    new T.MeshBasicMaterial({ color: new T.Color(3, 2.4, 1.8) }),
  );
  panel.position.set(-0.77, 0.96, -0.235);
  group.add(post, housing, panel);
  const lamp = new T.PointLight(0xffc382, 1, 1.42, 2);
  lamp.position.set(-0.69, 0.84, -0.13);
  group.add(lamp);
  return {
    object: group,
    tick: () => {
      lamp.position.y = u.lampHeight.value;
      lamp.intensity = u.amount.value * 4.2;
      panel.position.y = housing.position.y = lamp.position.y + .12;
      post.scale.y=(housing.position.y-.13)/.81;
      post.position.y=(housing.position.y+.13)/2;
    },
  };
}
export function worleySlice(u: Controls) {
  const mat = new T.ShaderMaterial({
    uniforms: u,
    side: T.DoubleSide,
    vertexShader:
      "varying vec2 tc;void main(){tc=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec2 tc;uniform float amount,cellCount;
 vec3 seed(vec3 p){return fract(sin(vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,152.3))))*43758.5453);}
 void main(){vec3 p=vec3(tc*cellCount,amount*5.),base=floor(p);float f1=5.,f2=5.;
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){
  vec3 cell=base+vec3(x,y,z);float d=length(cell+seed(cell)-p);
  if(d<f1){f2=f1;f1=d;}else f2=min(f2,d);
 }
 vec3 color=mix(vec3(.025,.12,.18),vec3(.17,.63,.62),exp(-f1*f1*3.));
 color+=vec3(.61,.72,.68)*(1.-smoothstep(.013,.062,f2-f1));gl_FragColor=vec4(color,1.);}`,
  });
  return new T.Mesh(new T.PlaneGeometry(1.75, 1.75), mat);
}
