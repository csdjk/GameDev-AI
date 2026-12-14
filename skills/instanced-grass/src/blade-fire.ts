import * as T from "three";
import type { createMeadow } from "./meadow";

// One small, continuous patch per lobe. Only the soft halo faces the camera;
// the fire deforms in world space, so orbiting never changes its phase.
export function bladeFire(meadow: ReturnType<typeof createMeadow>, compact: boolean) {
  const { uniforms: u } = meadow;
  const geometry = new T.BufferGeometry();
  const coords: number[] = [],
    indices: number[] = [];
  function patch(layer: number, columns: number, rows: number) {
    for (let y = 0; y <= rows; y++) {
      for (let x = 0; x <= columns; x++) {
        const i = coords.length / 3;
        coords.push(x / columns, y / rows, layer);
        if (x && y) indices.push(i - columns - 2, i - 1, i, i - columns - 2, i, i - columns - 1);
      }
    }
  }
  patch(-1, 1, 1);
  for (let i = 0; i < 3; i++) patch(i, compact ? 20 : 32, 6);
  geometry.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  geometry.setIndex(indices);
  const base = new T.Vector3(),
    tip = new T.Vector3();
  const baseV = new T.Vector3(),
    tipV = new T.Vector3(),
    delta = new T.Vector3();
  const clock = { value: 0 },
    gust = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: {
      root: { value: base },
      endPoint: { value: tip },
      baseV: { value: baseV },
      tipV: { value: tipV },
      clock,
      gust,
      flow: u.flow,
      weather: u.landscapeNoise,
      power: u.swordFlame,
      glow: u.swordGlow,
      ember: u.emberColor,
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      uniform vec3 root, endPoint, baseV, tipV;
      uniform float clock, gust, power;
      uniform vec2 flow;
      varying vec3 st;
      varying float motion;
      void main() {
        float x=position.x,h=position.y,id=position.z;
        vec3 axis=normalize(endPoint-root);
        vec3 p=mix(root,endPoint,x);
        st=position;
        motion=0.;
        if(id<0.) {
          // Extend past both ends, so the halo rolls off instead of clipping.
          vec3 n=cross(axis,cameraPosition-root);
          p+=n*inversesqrt(max(.000001,dot(n,n)))*(.39*h-.195)+axis*(.32*x-.16);
          st.xy=vec2(1.30*x-.16,.39*h-.195);
        } else {
          vec3 v=mix(baseV,tipV,x);
          motion=smoothstep(.5,10.,length(v));
          float side=id-1.;
          vec3 up=vec3(0.,1.,0.);
          // Retain a continuous spread when the prop points straight up.
          vec3 lateral=vec3(axis.z,0.,-axis.x)+axis.y*axis.y*vec3(.72,0.,.51);
          float wave=sin(11.*x-clock*2.7+id*1.7+h*4.)+.51*sin(19.*x-clock*3.1+id-h*7.);
          float spread=side*(.53+.16*wave)+.17*wave;
          vec3 drift=vec3(flow.x,0.,flow.y)*gust;
          float lengthScale=(.46-.14*abs(side))*(.73+.27*power);
          vec3 rise=up*(1.-.29*motion)+lateral*spread+drift*(.42+.47*h);
          rise-=v*(.32/(1.+.15*length(v)));
          p+=lengthScale*h*(rise+axis*(.17*wave*h+.13));
          p+=lateral*side*.017*(1.-h);
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D weather;
      uniform float clock,power,glow;
      uniform vec3 ember;
      varying vec3 st;
      varying float motion;
      void main() {
        float x=st.x,h=st.y,id=st.z;
        float energy=min(1.65,power*glow);
        vec3 rgb;
        float opacity,weight;
        if(id<0.) {
          float d=length(vec2(x-clamp(x,.14,.95),h));
          float rim=exp2(-23.*d)*(1.-smoothstep(.115,.19,d));
          rgb=ember*vec3(1.,.43,.45);
          weight=energy*rim*.62;
          opacity=.25;
        } else {
          // Domain-warp a continuous material coordinate. The two scroll
          // rates advect curls upwards while the root stays tightly pinned.
          float t=clock*(1.+.085*id);
          vec2 uv=vec2(x*1.19+id*.319,h*.59-.56*t);
          vec3 eddy=texture2D(weather,uv,1.8).rgb-.5;
          vec2 warp=vec2(eddy.g-eddy.b,eddy.r)*(.13+.56*h);
          vec2 q=vec2(2.72*x+.73*id,.76*h-.86*t)+warp;
          vec3 shape=texture2D(weather,q,.65).rgb-.5;
          vec2 fine=texture2D(weather,2.24*q+.22*shape.gb+vec2(.18*t,-.16*t)).rg-.5;
          float envelope=smoothstep(.055,.22,x)*(1.-smoothstep(.91,1.,x));
          float column=.34+.47*eddy.r+1.08*shape.r+.26*fine.g+.095*motion;
          float field=envelope*column-h+.11*eddy.b;
          // Break the upper edge into curling threads rather than holding
          // a broad sheet all the way to the end of the patch.
          field+=h*(fine.r-.1)*.43;
          float aa=max(.012,.67*fwidth(field));
          float density=smoothstep(-aa,.035+aa,field);
          float fire=smoothstep(.015,.405,field+.29*shape.g);
          float thread=1.-smoothstep(.012,.047+aa,abs(field-.115));
          rgb=mix(ember*vec3(.94,.045,.22),ember*1.4,fire);
          rgb+=vec3(.53,.51,.033)*fire*fire+ember*thread*.27;
          float edges=envelope*(1.-smoothstep(.62,1.,h))*smoothstep(.0,.085,h);
          weight=min(1.,energy*(.92-.39*abs(id-1.)))*edges*(density+.18*exp2(-14.*abs(field)));
          opacity=.72;
        }
        gl_FragColor=vec4(rgb,weight*opacity);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=weight;
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Cloud flame";
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  meadow.root.add(mesh);

  function update(dt: number, reduced: boolean, a: T.Vector3, b: T.Vector3, enabled: boolean) {
    const moving = enabled && mesh.visible && !reduced;
    mesh.visible = enabled;
    if (!enabled) return;
    if (moving && dt > 0) {
      const amount = 1 - Math.exp(-dt * 24);
      baseV.lerp(
        delta
          .subVectors(a, base)
          .multiplyScalar(1 / dt)
          .clampLength(0, 16),
        amount,
      );
      tipV.lerp(
        delta
          .subVectors(b, tip)
          .multiplyScalar(1 / dt)
          .clampLength(0, 25),
        amount,
      );
    } else if (!moving) {
      baseV.setScalar(0);
      tipV.setScalar(0);
    }
    base.copy(a);
    tip.copy(b);
    gust.value = Math.min(1.15, u.strength.value * u.fireWind.value) * (reduced ? 0.2 : 1);
    clock.value += dt * (reduced ? 0.22 : 1);
  }
  return {
    baseV,
    tipV,
    update,
    reset() {
      mesh.visible = false;
      clock.value = 0;
      baseV.setScalar(0);
      tipV.setScalar(0);
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
