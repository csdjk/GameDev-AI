import * as T from "three";
import type { sequence } from "../../../website/rendering/elemental";

// A single local clock drives the strike and all emission. During hit
// stop every layer samples the same pose, including the trailing edge.
export const combat = /* glsl */ `
 uniform float elapsed;
 uniform vec3 impact, grip, axis, bevel;
 const float floorY=-1.08;
 const vec3 ice=vec3(.006,.51,2.24);
 const vec3 white=vec3(1.75,1.82,2.);
 float age(){return elapsed;}
 float power(float a){return step(0.,a)*exp(-max(0.,a)*8.)*(1.-smoothstep(.32,.56,a));}
 vec3 colorFor(float side){return mix(ice,tint*vec3(1.94,1.13,.57),side);}
`;
export const duration = 1.95;
const hit = 0.42;
const scale = 0.65;
export const tipLength = (2.19 + 0.24) * scale;

export function strikeAge(seconds: number, hitStop: number) {
  const t = (seconds % duration) - hit;
  return Math.min(0, t) + Math.max(0, t - hitStop);
}

// Loft the blade, guard, grip and pommel into a single indexed mesh.
// Along the blade, UV.y runs from the ridge to the cutting edge.
// Hardware uses disjoint UV bands to share one draw.
function swordGeometry() {
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  type Section = [x: number, halfWidth: number, depth: number, offset?: number];
  const ridge = [0, 0.8, 1, 0.8, 0, -0.8, -1, -0.8, 0];
  const bevel = [1, 0.41, 0, -0.41, -1, -0.41, 0, 0.41, 1];
  const loft = (sections: Section[], band: number, across = 0) => {
    const start = xyz.length / 3;
    const sides = band === 0 ? 8 : 12;
    sections.forEach(([x, w, h, offset = 0], row) => {
      for (let i = 0; i <= sides; i++) {
        const a = (2 * Math.PI * i) / sides;
        const y = band === 0 ? ridge[i] : Math.sin(a);
        const z = band === 0 ? bevel[i] : Math.cos(a);
        const lateral = y * w + offset;
        xyz.push(across ? lateral : x, across ? across * x : lateral, z * h);
        uv.push(x, band + (band === 0 ? Math.abs(y) : 0.49 + 0.46 * y));
        if (i && row) {
          const v = start + row * (sides + 1) + i;
          indices.push(
            v - sides - 2,
            v - 1,
            v,
            v - sides - 2,
            v,
            v - sides - 1,
          );
        }
      }
    });
  };
  loft(
    [
      [0, 0.099, 0.038],
      [0.18, 0.109, 0.046],
      [0.31, 0.083, 0.038],
      [1.22, 0.074, 0.031],
      [1.88, 0.055, 0.024],
      [2.19, 0, 0],
    ],
    0,
  );
  loft(
    [
      [-0.535, 0, 0],
      [-0.479, 0.044, 0.042],
      [-0.427, 0.023, 0.023],
      [-0.398, 0.019, 0.019],
      [-0.31, 0.017, 0.017],
      [-0.245, 0.02, 0.02],
      [-0.15, 0.02, 0.02],
      [-0.106, 0.042, 0.042],
      [0.008, 0.05, 0.05],
    ],
    2,
  );
  for (const side of [-1, 1]) {
    loft(
      [
        [0, 0.081, 0.072],
        [0.12, 0.064, 0.052, -0.01],
        [0.197, 0.039, 0.04, 0.026],
        [0.3, 0.02, 0.018, 0.12],
        [0.335, 0, 0, 0.192],
      ],
      4,
      side,
    );
    loft(
      [
        [0.07, 0.06, 0.058],
        [0.15, 0.038, 0.042, 0.109],
        [0.21, 0, 0, 0.268],
      ],
      4,
      side,
    );
  }
  loft(
    [
      [-0.119, 0, 0],
      [-0.077, 0.105, 0.078],
      [0.042, 0.147, 0.088],
      [0.147, 0.082, 0.064],
      [0.295, 0, 0],
    ],
    4,
  );
  loft(
    [
      [-0.08, 0, 0.084],
      [0.038, 0.076, 0.119],
      [0.185, 0, 0.07],
    ],
    6,
  );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

const swordSurface = /* glsl */ `
   float a=age();
   float x=st.x,y=st.y;
   vec3 glow=colorFor(1.);
   vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
   vec3 eye=normalize(cameraPosition-point3);
   vec3 env=reflect(-eye,n);
   float sky=smoothstep(-.67,.86,env.y);
   float stripLight=bell(env.x+.48*env.y-.15,.18)+.54*bell(env.x-.55*env.z+.28,.071);
   float light=.059+sky*.38+stripLight*.72;

   float shine=bell(x-2.12,.19+.7*max(0.,a))*power(a);
   float progress=smoothstep(-.235,.008,a);
   float sweep=bell(x-(-.18+2.44*progress),.158)*bell(a+.106,.129);
   float shock=bell(x-2.17+16.*a,.256)*power(a);
   float charge=bell(a+.116,.086);
   vec3 steel=vec3(.89,.77,.58);
   vec3 trim=vec3(1.,.55,.138);
   if(y<1.1){
     float ridge=bell(y,.082);
     float edge=smoothstep(.77,.84,y);
     float groove=smoothstep(.095,.17,y)*(1.-smoothstep(.44,.55,y));
     float inlay=bell(y-.35,.054)*smoothstep(.15,.4,x)*(1.-smoothstep(1.81,1.97,x));
     float mark=bell(abs(fract((x-.06)*6.)-.5)+.46*abs(y-.35)-.19,.037);
     vec3 polished=steel*light*(.32+.67*y);
     col=mix(polished,vec3(.01,.016,.034),.87*groove);
     col+=glow*(.47*inlay+.31*mark*groove+.15*ridge);
     col+=edge*(steel*.39+glow*(.34+.21*light))+.35*ridge*steel;
     col+=glow*(.07+.55*edge)*bell(a,.157)+white*(shine+.41*shock+1.15*sweep);
     col+=glow*charge*(.62*ridge+.78*inlay+.34*edge);
   }else if(y<3.1){
     float band=fract(24.*x+.36*y);
     float wire=bell(band-.54,.085);
     float cap=step(x,-.417)+step(-.145,x);
     col=mix(vec3(.032,.029,.055)*(.44+light)+trim*.31*wire,trim*light,cap);
     col+=glow*(bell(x+.474,.012)+bell(x+.412,.007)+bell(x+.166,.007));
   }else if(y<5.1){
     col=trim*(.038+.62*light*light)+glow*.041;
     col+=glow*(bell(x-.139,.009)+.34*bell(x-.078,.008));
   }else{
     col=glow*(.12+light*light*1.56+charge+shock)+white*bell(y-6.48,.076);
   }
   col+=glow*(.081+.16*power(a))*pow(1.-sat(dot(n,eye)),2.);
 `;

export function mountSword(fx: ReturnType<typeof sequence>) {
  return fx.layer(
    swordGeometry(),
    `
   vec3 side=bevel;
   pos=grip+axis*((pos.x+.24)*${scale})+.81*(side*pos.y+cross(axis,side)*pos.z);
 `,
    swordSurface,
    "solid",
    1,
    combat,
  );
}

// Standalone actors carry the same sword with an ordinary object transform.
// This also gives bounds, picking and the shadow pass the actual blade pose.
export function createCleaveSword() {
  const geometry = swordGeometry().translate(.24, 0, 0).scale(scale, .81, .81);
  const material = new T.ShaderMaterial({
    uniforms: {
      elapsed: { value: -hit },
      tint: { value: new T.Color(0xffab32) },
    },
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 st;
      varying vec3 point3;
      void main() {
        st=uv;
        point3=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(point3,1.);
      }
    `,
    fragmentShader: `
      varying vec2 st;
      varying vec3 point3;
      uniform vec3 tint;
      float sat(float x){return clamp(x,0.,1.);}
      float bell(float x,float w){return exp(-(x/w)*(x/w));}
      ${combat}
      void main() {
        vec3 col=vec3(1.);
        ${swordSurface}
        gl_FragColor=vec4(max(col,vec3(0.)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Flash Cleave Sword";
  mesh.castShadow = true;
  return mesh;
}
