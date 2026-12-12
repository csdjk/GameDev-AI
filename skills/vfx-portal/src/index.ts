import type * as Three from "three";

type Host = {
  THREE: typeof Three;
  scene: Three.Scene;
  camera: Three.PerspectiveCamera;
  renderer?: Three.WebGLRenderer;
  lang?: "zh" | "en";
};
type Values = Record<string, string | number | boolean>;
const clamp = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const noise = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p) {
  vec2 a=floor(p), b=fract(p); b=b*b*(3.-2.*b);
  return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),
    mix(hash(a+vec2(0,1)),hash(a+vec2(1,1)),b.x),b.y);
}
float fbm(vec2 p) { return .57*noise(p)+.28*noise(p*2.03)+.15*noise(p*4.11); }
`;

export function createDemo({ THREE: T, scene, lang = "zh" }: Host) {
  const root = new T.Group();
  root.position.y = .05;
  scene.add(root);
  const uniforms = {
    uTime: { value: 0 }, uRadius: { value: 1.15 }, uTwirl: { value: 4 },
    uDissolve: { value: 0 }, uRing: { value: new T.Color("#61e8ff") },
    uPortal: { value: new T.Color("#8264ff") },
  };
  const plane = new T.PlaneGeometry(4.7, 4.7);
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 vPoint;
      void main() {
        vPoint=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: noise + `
      uniform float uTime,uRadius,uTwirl,uDissolve;
      uniform vec3 uRing,uPortal;
      varying vec2 vPoint;
      void main() {
        vec2 p=vPoint/uRadius;
        float r=length(p), a=atan(p.y,p.x);
        if(r>1.55 || uDissolve>.999) discard;
        float n=fbm(p*4.+vec2(uTime*.17,-uTime*.21));
        float alive=1.-smoothstep(n*.35+.05,n*.35+.35,uDissolve);
        float seam=abs(r-1.);
        float ring=exp(-seam*seam*1700.)*3.3+exp(-seam*seam*125.)*.48;
        float bands=pow(.5+.5*sin(a*19.+uTime*4.+n*9.),3.);
        ring*=.65+.8*bands;
        float twist=a+uTwirl*(1.-r)-uTime*.9;
        vec2 flow=vec2(cos(twist),sin(twist))*(r*3.8+.4);
        float cloud=fbm(flow+vec2(uTime*.12,-uTime*.19));
        float veins=pow(.5+.5*sin(cloud*14.+r*19.-uTime*1.7),5.);
        float aperture=(1.-smoothstep(.92,1.01,r))*smoothstep(.05,.85,r);
        float depth=.035+.38*cloud*cloud+.32*veins;
        float spiral=pow(.5+.5*sin(a*4.+r*(7.+uTwirl)-uTime*1.4),12.);
        vec3 col=uRing*ring+uPortal*(depth+.3*spiral)*aperture;
        float glints=pow(.5+.5*sin(a*57.+uTime*5.),16.)*exp(-seam*seam*320.)*.8;
        col+=uRing*glints;
        float cut=smoothstep(uDissolve-.035,uDissolve+.035,n*.6+(1.-r)*.45+.1);
        float edge=(1.-smoothstep(.01,.07,abs(n*.6+(1.-r)*.45+.1-uDissolve)))*step(.01,uDissolve);
        col=(col*cut+uRing*edge*aperture*.75)*alive;
        gl_FragColor=vec4(col,alive);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const portal = new T.Mesh(plane, material);
  root.add(portal);
  const maxCount = 1800;
  const particles = new T.BufferGeometry();
  const seed = new Float32Array(maxCount * 4);
  let random = 48271;
  const rnd = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random / 4294967296; };
  for (let i = 0; i < seed.length; i++) seed[i] = rnd();
  particles.setAttribute("position", new T.BufferAttribute(new Float32Array(maxCount * 3), 3));
  particles.setAttribute("aSeed", new T.BufferAttribute(seed, 4));
  particles.setDrawRange(0, 900);
  const sparkMat = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      uniform float uTime,uRadius,uDissolve;
      attribute vec4 aSeed;
      varying float vFade;
      void main(){
        float age=fract(aSeed.x+uTime*(.22+aSeed.z*.2));
        float angle=aSeed.y*6.283185+uTime*.4-age*.9;
        float radius=uRadius*(1.+age*age*(.13+aSeed.w*.38));
        vec3 p=vec3(cos(angle)*radius,sin(angle)*radius, .04+sin(angle*3.+aSeed.x*7.)*.1*age);
        p.y-=age*age*.35;
        vFade=sin(age*3.141593)*(1.-smoothstep(.02,.92,uDissolve));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((2.+aSeed.z*2.2)*4./max(.5,-mv.z),1.,8.);
      }
    `,
    fragmentShader: `
      uniform vec3 uRing;
      varying float vFade;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        float glow=exp(-d*d*4.)*(1.-smoothstep(.7,1.,d))*vFade;
        if(glow<.003) discard;
        gl_FragColor=vec4(uRing*1.8,glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sparks = new T.Points(particles, sparkMat);
  sparks.frustumCulled = false;
  root.add(sparks);
  // Physical base anchors the luminous aperture without competing with its silhouette.
  const baseGeo = new T.CylinderGeometry(.48, .62, .09, 64);
  const baseMat = new T.MeshStandardMaterial({ color: 0x18222e, metalness: .7, roughness: .32 });
  const base = new T.Mesh(baseGeo, baseMat);
  base.position.y = -1.62;
  root.add(base);
  let speed = .8, last = 0, count = 900;
  return {
    homeOffset: new T.Vector3(.25, .55, 5.05),
    groundY: -1.615,
    set(values: Values) {
      if ("radius" in values) uniforms.uRadius.value = clamp(values.radius, uniforms.uRadius.value, .65, 1.55);
      if ("twirl" in values) uniforms.uTwirl.value = clamp(values.twirl, uniforms.uTwirl.value, 0, 10);
      if ("speed" in values) speed = clamp(values.speed, speed, 0, 2);
      if ("dissolve" in values) uniforms.uDissolve.value = clamp(values.dissolve, uniforms.uDissolve.value, 0, 1);
      if ("sparks" in values) {
        count = Math.round(clamp(values.sparks, count, 0, maxCount));
        particles.setDrawRange(0, count);
      }
      for (const [key, uniform] of [["ringColor", uniforms.uRing], ["portalColor", uniforms.uPortal]] as const)
        if (typeof values[key] === "string" && /^#[\da-f]{6}$/i.test(values[key] as string)) uniform.value.set(values[key] as string);
    },
    update(time: number, delta?: number) {
      const dt = Number.isFinite(delta) ? Math.max(0, Math.min(.1, delta!)) : Math.max(0, Math.min(.1, time - last));
      if (time < last) uniforms.uTime.value = 0;
      uniforms.uTime.value += dt * speed;
      last = time;
    },
    metrics() {
      return lang === "zh" ? "环缘粒子 " + count + " · 极坐标扭曲" : count + " rim sparks · polar distortion";
    },
    dispose() {
      scene.remove(root);
      plane.dispose(); material.dispose(); particles.dispose(); sparkMat.dispose();
      baseGeo.dispose(); baseMat.dispose();
    },
  };
}
