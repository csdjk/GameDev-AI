import * as T from "three";
import { lakePlane } from "./surface";
import { PI, sin, cos, ease } from "./motion";
import { section, flowFrame, current, type Plane } from "./river-path";
import { whitewater } from "./whitewater";
import { brine } from "./brine";
import { riptide } from "./riptide";
import type { Options } from "./torrent";

const length = 192,
  rings = 32;

function waterSpine(time: T.IUniform<number>) {
  const geometry = new T.PlaneGeometry(1, 1, length, rings);
  const pos = geometry.attributes.position;
  (pos as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
  const uniforms = {
    time,
    actual: { value: new T.Vector2() },
    aeration: { value: 1 },
  };
  const material = new T.ShaderMaterial({
    userData: { tideSurface: true },
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 st;
      varying vec3 N;
      varying float waterline;
      void main(){
        st=uv;N=normalMatrix*normal;
        vec3 world=(modelMatrix*vec4(position,1.)).xyz;
        waterline=${lakePlane};
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      varying vec3 N;
      varying float waterline;
      uniform float time,aeration;
      uniform vec2 actual;
      ${brine}
      void main(){
        float s=mix(actual.x,actual.y,st.x);
        float u=s*4.16-time*2.179;
        float a=st.y*6.2831853;
        float b=cos(a);
        float crest=.5+.5*b;
        float side=sin(a);
        float advect=sin(6.*u+2.*a-1.2*time)+.42*sin(u*12.6-a*4.);
        float v=crest+.062*side*advect;
        float froth=ridge(vec2(11.62*u,6.5*crest+advect*.21),time*1.36);
        float vein=noise(vec2(3.98*u,24.*v+1.3*froth));
        float incidence=clamp(abs(N.z)*inversesqrt(max(.000001,dot(N,N))),0.,1.);
        vec3 c=waterColour(u,v,time,incidence,.45);
        float lip=1.-smoothstep(.014,.145,actual.y-s);
        c=mix(c,glass,line(v-.214-.033*advect,.025));
        c=mix(c,ink,line(v-.184-.033*advect,.01));
        c=mix(c,navy,.45*(1.-smoothstep(.038,.154,v)));
        c+=vec3(.03,.11,.19)*smoothstep(.41,.91,incidence);
        c=mix(c,ink,1.-smoothstep(.155,.264,incidence));
        float tail=1.-smoothstep(.0,.19,st.x);
        float retreat=(1.-smoothstep(3.276,3.592,s))*smoothstep(3.61,3.92,time);
        float tear=smoothstep(5.036,5.386,time);
        float white=.361*tear+froth+.24*pow(crest,3.)+.123*vein+.096*(aeration-1.)+.32*tail-.187*retreat+lip*(.146+.18*vein);
        if(white>.817)c=ink;
        if(white>.854)c=glass;
        if(white>.896)c=pearl;
        float film=waterline+.22*(froth-.5)+.234*(1.-smoothstep(4.29,4.56,time));
        if(froth+.26*vein+(.51+.218*retreat)*tail+.264*lip+.797*tear+.14*tail>1.101|| film<-.017)discard;
        c=mix(c,c*vec3(.47,.658,.75)+vec3(.026,.036,.083),retreat);
        c=mix(c,pearl,1.-smoothstep(.013,.16,film-.051*vein));
        gl_FragColor=vec4(pow(max(vec3(0.),c),vec3(2.2)),1.);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const p = new T.Vector3();
  function draw(t: number, planes: Plane[], params: Options) {
    uniforms.actual.value.set(planes[0].s, planes[length].s);
    uniforms.aeration.value = params.foam;
    for (let i = 0; i <= length; i++) {
      const { s, r, up, across, p: center } = planes[i];
      for (let j = 0; j <= rings; j++) {
        const a = 2 * PI * (1 - j / rings),
          b = cos(a),
          z = sin(a);
        const k = 22 * s - 7 * t;
        const fold =
          1 +
          0.157 * sin(3 * a + k) +
          0.064 * cos(6 * a - k * 1.6) +
          0.025 * sin(k * 2.1 + a);
        p.copy(center)
          .addScaledVector(up, r * fold * b)
          .addScaledVector(across, r * 0.607 * fold * z);
        pos.setXYZ(i + j * (length + 1), p.x, p.y, p.z);
      }
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  return { mesh, draw };
}

export function surge(time: T.IUniform<number>) {
  const group = new T.Group();
  const body = waterSpine(time);
  const ridge = riptide(time);
  const foam = whitewater();
  group.add(body.mesh, ridge.group, foam.group);
  const planes = Array.from({ length: length + 1 }, section);
  function draw(t: number, params: Options) {
    const { lead, tail } = current(t, params.linger);
    group.visible = t > 3.201 && tail < lead - 0.007;
    if (!group.visible) return;
    for (let i = 0; i <= length; i++) {
      const u = i / length;
      const s = tail + (lead - tail) * u;
      const frame = flowFrame(s, t, planes[i]);
      const exposed = ease(0, 0.36, u);
      const distance = lead - s;
      const shoulder = 1 - ease(0.04, 0.37, distance);
      const height =
        0.329 + 0.067 * sin(12.1 * s - 4.8 * t) + 0.042 * cos(21 * s + t);
      const swell =
        height + shoulder * (0.052 * frame.r + 0.086 * sin(16 * s - 7 * t));
      const envelope =
        Math.pow(ease(0, 0.38, u), 0.43) *
        Math.pow(ease(0, 0.292, distance), 0.54);
      frame.r =
        (0.88 +
          0.224 * cos(15.6 * s - 8.77 * t) +
          0.12 * sin(29.71 * s - 14.44 * t)) *
        (1 + (params.width - 1) * exposed) *
        envelope *
        swell *
        ease(3.211, 3.518, t) *
        (1 - ease(5.088, 5.453, t));
    }
    body.draw(t, planes, params);
    ridge.draw(t, planes, params);
    foam.draw(t, params);
  }
  return {
    group,
    draw,
    dispose() {
      ridge.dispose();
      foam.dispose();
    },
  };
}
