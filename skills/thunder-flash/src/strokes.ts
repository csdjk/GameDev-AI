import * as T from "three";

// Expand each tapered segment in the active camera (including the floor
// mirror). Rounded endpoints keep sharp corners and foreshortened branches
// continuous without the long spikes of a mitred ribbon at a hairpin.
export function electricInk() {
  const geometry = new T.InstancedBufferGeometry();
  const plane = new T.PlaneGeometry(2, 2);
  geometry.setIndex(plane.index);
  geometry.setAttribute("position", plane.getAttribute("position"));
  const segments = new T.InstancedInterleavedBuffer(new Float32Array(4096 * 11), 11);
  segments.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("a", new T.InterleavedBufferAttribute(segments, 4, 0));
  geometry.setAttribute("b", new T.InterleavedBufferAttribute(segments, 4, 4));
  geometry.setAttribute("paint", new T.InterleavedBufferAttribute(segments, 3, 8));
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendEquation: T.MaxEquation,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    vertexShader: `
      attribute vec4 a,b;
      attribute vec3 paint;
      varying vec2 coord;
      varying vec3 pigment;
      varying vec3 span;
      void main(){
        vec4 p=modelViewMatrix*vec4(a.xyz,1.);
        vec4 q=modelViewMatrix*vec4(b.xyz,1.);
        vec2 delta=q.xy-p.xy;
        float lengthXY=max(.00001,length(delta));
        vec2 dir=delta/lengthXY;
        float margin=3.2*max(a.w,b.w);
        float u=position.x*.5+.5;
        vec4 eye=mix(p,q,u);
        vec2 extra=position.xy*margin;
        eye.xy+=dir*extra.x+vec2(-dir.y,dir.x)*extra.y;
        coord=vec2(u*lengthXY+extra.x,extra.y);
        span=vec3(lengthXY,a.w,b.w);
        pigment=paint;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying vec3 pigment;
      varying vec3 span;
      void main(){
        float s=clamp(coord.x/span.x,0.,1.);
        float w=max(.0001,mix(span.y,span.z,s));
        float power=mix(pigment.x,pigment.y,s);
        vec2 q=coord-vec2(s*span.x,0.);
        float d=length(q)/w;
        float aa=clamp(fwidth(d)*.55,.014,.83);
        float core=1.-smoothstep(.39-aa,.39+aa,d);
        float hot=1.-smoothstep(.77-aa,.77+aa,d);
        float border=1.-smoothstep(.98-aa,.98+aa,d);
        float haze=exp(-1.15*d)*(1.-smoothstep(1.18,3.1,d));
        vec3 halo=mix(vec3(.001,.176,2.25),vec3(1.07,.24,.0),pigment.z);
        vec3 edge=mix(vec3(.003,1.52,2.85),vec3(1.76,.75,.002),pigment.z);
        vec3 centre=mix(vec3(1.98,3.96,4.45),vec3(3.61,2.97,.68),pigment.z);
        vec3 light=halo*.93*haze+edge*.81*hot+centre*core;
        float alpha=min(1.,power*(border+.25*core));
        gl_FragColor=vec4(light*power,alpha);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Discharge";
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  let n = 0,
    radius = 0,
    strength = 0;
  const previous = new T.Vector3();
  function point(p: T.Vector3, size: number, intensity: number, gold: number, first: boolean) {
    if (!first && (strength > 0.002 || intensity > 0.002)) {
      if (n >= segments.count) throw Error("Thunder stroke capacity exceeded");
      const data = segments.array,
        i = n++ * 11;
      previous.toArray(data, i);
      data[i + 3] = radius;
      p.toArray(data, i + 4);
      data[i + 7] = size;
      data[i + 8] = strength;
      data[i + 9] = intensity;
      data[i + 10] = gold;
    }
    previous.copy(p);
    radius = size;
    strength = intensity;
  }
  return {
    mesh,
    point,
    start() {
      n = 0;
    },
    finish() {
      mesh.visible = n > 0;
      geometry.instanceCount = n;
      if (!n) return;
      segments.clearUpdateRanges();
      segments.addUpdateRange(0, n * 11);
      segments.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      plane.dispose();
      material.dispose();
    },
  };
}
export type Ink = ReturnType<typeof electricInk>;
