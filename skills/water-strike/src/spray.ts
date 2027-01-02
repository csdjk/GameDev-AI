import * as T from "three";
import { ease, random } from "../../tide-cut/src/motion";
import { paintFoam } from "../../tide-cut/src/brush";
import { section, sweeps, releaseFrame, V, type Blade } from "./currents";
import { run, shore } from "./impact";
import type { WaterSettings } from "./index";

const { sin, cos, PI } = Math;
const up = new V(0, 1, 0);
const axis = new V(),
  normal = new V(),
  flank = new V(),
  p = new V(),
  q = new V(),
  next = new V();
function frameAt(blade: Blade, i: number, u: number, f: number) {
  section(blade, i, u, f, p, normal);
  section(blade, i, u + 0.003, f, q, next);
  axis.subVectors(q, p).normalize();
  flank.crossVectors(axis, normal).normalize();
  normal.crossVectors(flank, axis);
}

// A rolling lip seen side-on. The hooked ends open in the downstream
// direction; a narrow blue underside separates the foam from the bright core.
export function rollBrush() {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 512;
  const g = canvas.getContext("2d")!;
  g.scale(2, 2);
  g.lineJoin = "round";
  g.lineCap = "round";
  const ink = "#03163b",
    blue = "#4ccaf5",
    pale = "#b4edff",
    white = "#f7feff";
  function path(d: string, fill: string, border = 1.7) {
    const stroke = new Path2D(d);
    if (border > 0) {
      g.lineWidth = border * 2;
      g.strokeStyle = ink;
      g.stroke(stroke);
    }
    g.fillStyle = fill;
    g.fill(stroke);
  }
  path(
    `M8 198 Q80 181 109 143 Q129 121 158 144 Q182 101 210 119
    Q219 81 251 90 Q270 56 305 77 C353 89 340 151 300 156
    Q293 180 263 169 Q252 190 211 172 Q173 202 141 181 Q96 202 8 198Z`,
    blue,
  );
  path(
    `M8 198 Q88 183 106 143 Q120 120 150 129 Q164 111 184 115
    Q195 79 226 86 C238 52 278 46 295 68 Q327 64 339 95
    C351 131 323 151 299 149 Q288 170 260 156 Q257 176 223 167
    Q204 184 184 171 Q169 187 146 180 Q127 196 103 190 Q64 202 8 198Z`,
    white,
  );
  path(
    `M49 192 Q113 175 125 149 Q134 133 161 137 Q170 119 194 126
    Q191 106 203 100 Q184 135 236 138 Q205 116 235 95
    Q253 82 280 102 C249 95 248 135 272 135 Q305 134 291 107
    Q314 122 295 147 Q271 168 248 142 Q247 170 218 160 Q185 168 168 145
    Q176 170 150 167 Q133 183 111 179 Q80 190 49 192Z`,
    pale,
    0,
  );
  path(
    `M70 187 Q132 163 136 147 Q155 142 171 153 Q153 154 124 172
    Q126 164 70 187 M188 136 Q203 147 224 146 Q207 159 188 136`,
    blue,
    0,
  );
  path(
    `M215 90 Q244 94 232 114 Q246 79 282 95
    C315 109 303 148 278 149 Q257 152 245 128
    C233 101 277 85 284 117 Q286 131 271 128 Q290 138 290 114
    C285 83 238 84 240 117 Q240 145 268 154 C305 163 326 114 292 91
    Q268 75 248 87 Q235 76 215 90Z`,
    ink,
    0,
  );
  path(
    `M12 170 Q54 169 73 147 Q68 161 59 167 Q94 153 106 127
    C113 116 93 103 90 118 Q74 120 86 101 C119 73 142 117 110 140
    Q93 156 64 165 Q39 174 12 170Z`,
    white,
    1.1,
  );
  path(
    `M239 185 Q269 211 297 179 Q317 167 319 178
    Q317 187 307 185 Q274 220 239 185 M329 152 Q372 127 350 96
    Q385 123 329 152 M174 99 Q171 66 147 69 Q165 55 174 99Z`,
    white,
    1.2,
  );
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Bent, cut-out brushes ride the crests. Width is along the flow; the curling
// lip is lifted out of the plane of the slash so the side view reads as well.
export function breakers(blade: Blade, settings: WaterSettings) {
  const root = new T.Group(),
    rand = random(93);
  const maps = [0, 1, 2, 3].map(paintFoam);
  maps.push(rollBrush());
  const mat = maps.map(
    (map) =>
      new T.MeshBasicMaterial({
        map,
        color: new T.Color(1.43, 1.61, 1.88),
        side: T.DoubleSide,
        alphaTest: 0.43,
        alphaToCoverage: true,
      }),
  );
  const geo = new T.PlaneGeometry(1, 1, 12, 6);
  const a = geo.getAttribute("position");
  for (let j = 0; j < a.count; j++) {
    const x = a.getX(j),
      h = a.getY(j) + 0.31;
    a.setXYZ(j, x, h - 0.43 * x * x, 0.16 * h * h);
  }
  const make = (style: number) => {
    const mesh = new T.Mesh(geo, mat[style]);
    root.add(mesh);
    return mesh;
  };
  const marks = sweeps.flatMap((s, i) =>
    Array.from({ length: 14 }, (_, k) => {
      const u = (k + 0.42 + 0.27 * rand()) / 14;
      const size = 0.78 + rand() * 0.63;
      const curl = k === (i === 0 ? 9 : 4) || (k === 11 && i === 1);
      const style = i === 2 && [3, 6, 9, 11].includes(k) ? 4 : curl ? 0 : k % 3 === 0 ? 2 : 1;
      const lift = 0.25 + rand() * 0.6;
      return {
        mesh: make(style),
        u,
        i,
        size: style === 4 ? 1.82 : curl ? 1.89 : size,
        lift,
        curl,
        inner: k % 4 === 0,
        s,
        style,
      };
    }),
  );
  const jets = Array.from({ length: 10 }, (_, k) => ({
    mesh: make([1, 3, 2, 1, 0, 3, 2, 3, 1, 2][k]),
    x: (k + 0.26 + rand() * 0.41) / 10,
    size: 0.95 + rand() * 1.14,
    spin: rand() - 0.5,
  }));
  const basis = new T.Matrix4();
  function draw(f: number) {
    for (const { s, mesh, i, u, size, lift, curl, inner, style } of marks) {
      const age = f - releaseFrame(i, u);
      const life = ease(0.04, 1.84, age) * (1 - ease(s.dissolve - 5 + u * 6, s.end - 5 + u * 3, f));
      mesh.visible = life > 0.005;
      if (!mesh.visible) continue;
      frameAt(blade, i, u + 0.041 * ease(0, 12, age), f);
      if (style === 4) {
        const roll = sin(13 * u - age * 0.26);
        mesh.position
          .copy(p)
          .addScaledVector(flank, -0.49 * settings.waveWidth)
          .addScaledVector(normal, settings.waveWidth * (0.14 + 0.5 * roll));
        mesh.quaternion.setFromRotationMatrix(basis.makeBasis(axis, normal, flank));
        mesh.rotateZ(0.21 * roll);
        const scale = life * size;
        mesh.scale.set(scale, settings.foamHeight * scale * (0.68 + 0.12 * roll), scale * 0.5);
        continue;
      }
      if (inner) normal.negate();
      mesh.position
        .copy(p)
        .addScaledVector(normal, settings.waveWidth * ((i === 2 ? 0.43 : 0.25) + 0.14 * sin(15 * u + 0.14 * f)));
      if (i !== 2) normal.addScaledVector(up, lift);
      flank.crossVectors(axis, normal).normalize();
      normal.crossVectors(flank, axis);
      mesh.quaternion.setFromRotationMatrix(basis.makeBasis(axis, normal, flank));
      const scale = life * size;
      mesh.scale.set(
        scale,
        settings.foamHeight * scale * (curl ? 0.75 : 0.48 + 0.25 * lift + 0.12 * sin(age * 0.43)),
        scale,
      );
    }
    for (const { mesh, x, size, spin } of jets) {
      const age = f - 79.2 - x * 3;
      const life = ease(0, 3 + spin, age) * (1 - ease(7 + spin * 4, 21, age));
      mesh.visible = life > 0;
      if (!mesh.visible) continue;
      mesh.position.copy(shore).addScaledVector(run, x);
      mesh.rotation.set(-0.28 + age * 0.027, 0.588 + spin * 0.83, spin * 0.37);
      mesh.scale.set(size * life, life * size * settings.foamHeight * (0.64 + x * 0.85 + spin * 0.4), size * life);
    }
  }
  return {
    root,
    draw,
    dispose() {
      geo.dispose();
      for (const m of mat) m.dispose();
      for (const m of maps) m.dispose();
    },
  };
}

// Ballistic droplets are emitted in tight families at the breaking points.
// Each instance has its own launch time, velocity and inked teardrop profile.
export function spray(blade: Blade, settings: WaterSettings) {
  const rand = random(341),
    speed = new V(),
    base = new V();
  const drops: number[][] = [];
  function emit(start: number, count: number, size: number) {
    for (let j = 0; j < count; j++) {
      const r = size * (0.22 + rand() ** 3);
      drops.push([
        base.x + (rand() - 0.5) * 0.19,
        base.y + (rand() - 0.5) * 0.27,
        base.z + (rand() - 0.5) * 0.19,
        speed.x + (rand() - 0.5) * 3.1,
        speed.y + (rand() - 0.4) * 4,
        speed.z + (rand() - 0.5) * 3.1,
        start + rand() * 2,
        r,
        0.23 + rand() * 0.44,
        rand(),
      ]);
    }
  }
  for (const i of sweeps.keys()) {
    for (let k = 0; k < 44; k++) {
      const u = (k + rand()) / 44;
      const f = releaseFrame(i, u) + 0.63 + rand() * 6.2;
      frameAt(blade, i, u, f);
      base
        .copy(p)
        .addScaledVector(normal, i === 2 ? 0.86 : 0.45)
        .addScaledVector(flank, i === 2 ? -0.38 : 0.1);
      speed
        .copy(axis)
        .multiplyScalar(1.9 + rand() * 3.5)
        .addScaledVector(normal, rand() * 1.7)
        .addScaledVector(up, 1.42);
      emit(f, k % 4 === 0 ? 23 : 7, i === 2 ? 0.052 : 0.044);
    }
  }
  for (let k = 0; k < 21; k++) {
    const t = k / 20;
    base.copy(shore).addScaledVector(run, t);
    speed.set(1, 3.3 + rand() * 3.5, -0.1);
    emit(79.5 + 2 * t, 13, 0.051);
  }
  // The dragon's snout sheds larger droplets on the descent.
  for (let k = 0; k < 18; k++) {
    const f = 86 + k * 0.56;
    frameAt(blade, 2, 1, f);
    base.copy(p).addScaledVector(axis, 1.66);
    speed
      .copy(axis)
      .multiplyScalar(1.23 + 2 * rand())
      .addScaledVector(normal, rand() * 4 - 2);
    emit(f, 9, 0.049);
  }
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * PI * 2;
    base.set(-0.6 + 0.55 * cos(a), 1.16 + 0.61 * sin(a), 0.33);
    speed.set(3.2 * cos(a), 2 + 3.7 * sin(a), rand() * 2 - 1);
    emit(29 + rand() * 1.7, 5, 0.03);
  }
  // Shuffle once so a lower particle budget thins every burst evenly.
  for (let i = drops.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [drops[i], drops[j]] = [drops[j], drops[i]];
  }
  const geom = new T.InstancedBufferGeometry();
  const plane = new T.PlaneGeometry(2, 2);
  geom.setIndex(plane.index);
  geom.setAttribute("position", plane.attributes.position);
  const buf = new T.InstancedInterleavedBuffer(new Float32Array(drops.flat()), 10);
  geom.setAttribute("origin", new T.InterleavedBufferAttribute(buf, 3, 0));
  geom.setAttribute("velocity", new T.InterleavedBufferAttribute(buf, 3, 3));
  geom.setAttribute("birth", new T.InterleavedBufferAttribute(buf, 4, 6));
  geom.instanceCount = drops.length;
  const frame = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { frame },
    vertexShader: `
    attribute vec3 origin, velocity;
    attribute vec4 birth;
    uniform float frame;
    varying vec2 st;
    varying float tone;
    void main(){
      float t=(frame-birth.x)/30.;
      vec3 p=origin+velocity*t-vec3(0.,7.3*t*t,0.);
      st=position.xy; tone=birth.w;
      if(t<=0. || t>birth.z || p.y<0.){
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
      vec4 v=modelViewMatrix*vec4(p,1.);
      vec2 a=(modelViewMatrix*vec4(velocity-vec3(0.,14.6*t,0.),0.)).xy;
      float r=birth.y*(1.-smoothstep(.57,1.,t/birth.z));
      vec2 d=normalize(a+vec2(.001));
      v.xy+=r*(vec2(d.y,-d.x)*st.x+d*st.y*(1.+.253*length(a)));
      gl_Position=projectionMatrix*v;
    }`,
    fragmentShader: `
      varying vec2 st;
      varying float tone;
      void main(){
        vec2 v=vec2(st.x*(1.35-.54*st.y)+.23*st.y*st.y,st.y);
        float d=dot(v,v);
        if(d>1.)discard;
        vec3 c=mix(vec3(.025,.5,1.3),vec3(1.75,2.1,2.42),step(-.43,v.x+tone*.6));
        gl_FragColor=vec4(mix(c,vec3(.002,.011,.036),smoothstep(.46,.87,d)),1.);
      }`,
  });
  const mesh = new T.Mesh(geom, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    draw(f: number) {
      mesh.visible = f >= 29 && f < 119;
      geom.instanceCount = Math.floor((drops.length * settings.spray) / 1.5);
      frame.value = f;
    },
  };
}

// A folded wall of water under the rising slash. The pressure starts at the
// near end, travels up the diagonal, then leaves individual thinning jets.
export function upwelling(settings: Pick<WaterSettings, "foamHeight">) {
  const geometry = new T.PlaneGeometry(1, 1, 144, 15);
  const frame = { value: 0 },
    height = { value: 1 };
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { frame, height, shore: { value: shore }, run: { value: run } },
    vertexShader: `
      uniform vec3 shore,run;
      uniform float frame,height;
      varying vec2 st;
      varying float breakUp;
      void main(){
        st=uv;
        float x=uv.x, y=uv.y;
        float age=frame-79.12-.93*(1.-x);
        float a=37.*x+sin(x*17.+age*.44);
        float b=sin(a+.21*age)*.5+.5;
        float lip=smoothstep(.0,1.46,age)*(1.-smoothstep(7.+x*2.,18.+3.*b,age));
        float limit=smoothstep(0.,.045,x)*(1.-smoothstep(.85,1.,x));
        float profile=.35+.34*b+.29*pow(.5+.5*cos(a*2.13),5.);
        float lift=height*limit*lip*(.92+2.36*x)*profile;
        vec3 p=shore+run*x;
        p.y+=y*lift;
        p.xz+=vec2(.56,.83)*(.25*sin(a*.53)*y+.12*y*y)*lip;
        p.xz+=vec2(.2,-.14)*y*lift;
        breakUp=smoothstep(5.,16.,age);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform float frame;
      varying vec2 st;
      varying float breakUp;
      void main(){
        float x=st.x, y=st.y;
        float s=x*91.+y*.8+sin(25.*x+frame*.29)*.75;
        float ripple=.56*sin(s)+.27*sin(s*1.33-.3*frame)+.17*cos(4.5*s-y*9.);
        float lip=.73+.21*ripple-.47*breakUp;
        float d=lip-y;
        if(d<0.)discard;
        float body=.1+.33*(1.-y)+.25*ripple;
        vec3 k=mix(vec3(.002,.028,.39),vec3(.002,.53,1.55),smoothstep(.19,.27,body));
        k=mix(k,vec3(.011,.033,.11),1.-smoothstep(.015,.035,d));
        float cap=smoothstep(.023,.039,d)*(1.-smoothstep(.09,.13,d));
        float jet=1.-smoothstep(.053,.105,abs(body-.49));
        float froth=max(cap,max(jet,1.-smoothstep(.0,.11,y)));
        gl_FragColor=vec4(mix(k,vec3(1.21,1.72,2.06),froth),1.);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    draw(f: number) {
      mesh.visible = f > 79.2 && f < 102;
      frame.value = f;
      height.value = settings.foamHeight;
    },
  };
}
