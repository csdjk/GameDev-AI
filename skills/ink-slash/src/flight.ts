import * as T from "three";
import { cloudStart, cloudEnd, cloudProgress, ease, styles, type BrushSettings } from "./motion";

// A thin wash overhead follows the flat circle of the blade. The next
// stroke is lower and darker, so the two can overlap without merging.
export function cloudTrace(stamp: T.Texture) {
  const geo = new T.PlaneGeometry(1, 1, 156, 4);
  const pos = geo.attributes.position,
    uv = geo.attributes.uv;
  for (let j = 0; j < pos.count; j++) {
    const u = uv.getX(j),
      v = uv.getY(j) - 0.5;
    const a = T.MathUtils.degToRad(82 - 512 * u);
    const r = 1.48 + v * (0.52 + 0.19 * Math.sin(4 * a));
    pos.setXYZ(
      j,
      -0.477 + Math.cos(a) * r,
      1.91 + 0.09 * Math.sin(2 * a) + 0.14 * v - 0.43 * ease(0.8, 1, u),
      r * Math.sin(a),
    );
  }
  const uniforms = {
    stamp: { value: stamp },
    front: { value: 0 },
    fade: { value: 0 },
    body: { value: new T.Color() },
    edge: { value: new T.Color() },
  };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms,
    vertexShader: `varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
    uniform sampler2D stamp;
    uniform float front,fade;
    uniform vec3 body,edge;
    varying vec2 p;
    void main(){
      float t=front-p.x;
      float wash=1.-texture2D(stamp,p).r;
      float v=p.y-.52-.067*sin(p.x*17.);
      float hair=1.-smoothstep(.0,.027,abs(v-.16));
      float spine=1.-smoothstep(.012,.12,abs(v));
      float alpha=max(wash*1.63,max(hair,spine*.8));
      alpha*=smoothstep(0.,.057,t)*(1.-smoothstep(.28,.82,t))*fade;
      vec3 pigment=mix(body,edge,.67*hair+.24*(1.-smoothstep(.03,.19,t)));
      gl_FragColor=vec4(pigment,min(alpha,.92));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    sample(t: number, s: BrushSettings) {
      mesh.visible = t > cloudStart && t < cloudEnd + 0.55;
      if (!mesh.visible) return;
      uniforms.front.value = cloudProgress(t);
      uniforms.fade.value = (1 - ease(cloudEnd, cloudEnd + 0.55, t)) * 0.84;
      uniforms.body.value.set(s.color);
      uniforms.edge.value.set(styles[s.style].accent);
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
