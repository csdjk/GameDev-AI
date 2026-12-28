import * as T from "three";
import type { UrpEntry } from "./catalog";
import { shaderLibrary, type Controls } from "./surfaces";

/** Three intersecting sheets. The analytic depths make every layer available on WebGL2. */
export function transparency(item: UrpEntry, u: Controls) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    side: T.FrontSide,
    depthWrite: false,
    uniforms: u,
    defines: { VARIANT: item.variant },
    vertexShader:
      "varying vec3 world;void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform float amount,layerSpacing;varying vec3 world;
 void main(){vec3 o=cameraPosition,d=normalize(world-o);float dep[3];vec3 colors[3];colors[0]=vec3(.94,.09,.13);colors[1]=vec3(.05,.83,.34);colors[2]=vec3(.10,.42,1.2);float alpha=.2+.65*amount;
 for(int i=0;i<3;i++){float a=float(i)*1.05-.6;vec3 n=normalize(vec3(sin(a),.28*cos(a+1.),cos(a)));vec3 pivot=vec3((float(i)-1.)*.22*layerSpacing,.01,.0);float den=dot(n,d);float t=abs(den)<.00001?-1.:dot(pivot-o,n)/den;vec3 hit=o+d*t-pivot;vec3 tx=normalize(cross(vec3(0.,1.,0.),n)),ty=cross(n,tx);dep[i]=t>0.&&abs(dot(hit,tx))<.69&&abs(dot(hit,ty))<.67?t:1.e5;}
 vec3 sum=vec3(0.);float reveal=1.,weight=0.;
 if(VARIANT<2){for(int layer=0;layer<3;layer++){int best=-1;float z=1.e5;for(int j=0;j<3;j++){if(dep[j]<z){z=dep[j];best=j;}}if(best<0)break;sum+=reveal*alpha*colors[best];reveal*=1.-alpha;dep[best]=1.e5;if(VARIANT==1)break;}sum/=max(.00001,1.-reveal);}
 else{for(int j=0;j<3;j++){if(dep[j]>=1.e5)continue;float w=1./(1.+.06*dep[j]*dep[j]);sum+=colors[j]*alpha*w;weight+=alpha*w;reveal*=1.-alpha;}if(VARIANT==2)sum=vec3(sum);else if(VARIANT==3)sum=vec3(reveal);else sum/=max(.0001,weight);}
 if(reveal>.999)discard;gl_FragColor=vec4(sum,1.-reveal);}`,
  });
  return new T.Mesh(new T.BoxGeometry(2.4, 1.9, 2), mat);
}

function basis(d: T.Vector3) {
  const { x, y, z } = d;
  return [
    0.282095,
    0.488603 * y,
    0.488603 * z,
    0.488603 * x,
    1.092548 * x * y,
    1.092548 * y * z,
    0.315392 * (3 * z * z - 1),
    1.092548 * x * z,
    0.546274 * (x * x - y * y),
  ];
}
function coefficients(bias: number) {
  const values = Array.from({ length: 9 }, () => new T.Vector3());
  const count = 128;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count,
      r = Math.sqrt(1 - y * y),
      phi = i * 2.39996323;
    const d = new T.Vector3(r * Math.cos(phi), y, r * Math.sin(phi));
    const side = d.x + bias * 0.38;
    const rgb = new T.Vector3(
      0.08 + 0.62 * Math.max(0, -side),
      0.09 + 0.25 * Math.max(0, y),
      0.1 + 0.9 * Math.max(0, side),
    );
    const b = basis(d);
    b.forEach((v, k) =>
      values[k].addScaledVector(rgb, (v * 4 * Math.PI) / count),
    );
  }
  return values;
}
export function probes(item: UrpEntry, u: Controls) {
  const group = new T.Group(),
    g = new T.SphereGeometry(0.42, 40, 26);
  const mat = new T.ShaderMaterial({
    defines: { VARIANT: item.variant },
    uniforms: {
      ...u,
      redCoeffs: { value: coefficients(-1) },
      blueCoeffs: { value: coefficients(1) },
    },
    vertexShader: `varying vec3 norm,w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;norm=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float amount,probeOffset,probeSpan;uniform vec3 redCoeffs[9],blueCoeffs[9];varying vec3 norm,w;void main(){vec3 n=normalize(norm);float x=n.x,y=n.y,z=n.z;float basis[9];basis[0]=.282095;basis[1]=.488603*y;basis[2]=.488603*z;basis[3]=.488603*x;basis[4]=1.092548*x*y;basis[5]=1.092548*y*z;basis[6]=.315392*(3.*z*z-1.);basis[7]=1.092548*x*z;basis[8]=.546274*(x*x-y*y);vec3 irradiance=vec3(0.);
 for(int i=0;i<9;i++){float convolution=i==0?1.:i<4?.66667:.25;vec3 sh=mix(redCoeffs[i],blueCoeffs[i],VARIANT==4?.5:clamp((w.x-probeOffset)/probeSpan+.5,0.,1.));irradiance+=basis[i]*sh*convolution;}
 vec3 direct=vec3(.48)*max(dot(n,normalize(vec3(.45,.8,.3))),0.);vec3 c=VARIANT==3?direct*(.4+amount):VARIANT==0||VARIANT==1?irradiance*(.5+amount):direct+irradiance*amount*1.7;gl_FragColor=vec4(max(c,0.),1.);}`,
  });
  const count = item.variant === 1 ? 7 : 3;
  for (let i = 0; i < count; i++) {
    const o = new T.Mesh(g, mat);
    o.position.set(
      (i - (count - 1) / 2) * (count === 7 ? 0.33 : 0.71),
      count === 7 ? Math.sin(i * 1.1) * 0.16 : 0,
      0,
    );
    o.scale.setScalar(count === 7 ? 0.47 : 1);
    group.add(o);
  }
  return group;
}

export function calibration(u: Controls) {
  const colors = [
    0x735244, 0xc29682, 0x627a9d, 0x576c43, 0x8580b1, 0x67bdaa, 0xd67e2c,
    0x505ba6, 0xc15a63, 0x5e3c6c, 0x9dbc40, 0xe0a32e, 0x383d96, 0x469449,
    0xaf363c, 0xe7c71f, 0xbb5695, 0x0885a1, 0xf3f3f2, 0xc8c8c8, 0xa0a0a0,
    0x7a7a79, 0x555555, 0x343434,
  ];
  const group = new T.Group();
  const g = new T.BoxGeometry(0.32, 0.32, 0.08);
  const mats = colors.map(
    (c) => new T.MeshStandardMaterial({ color: c, roughness: 1 }),
  );
  mats.forEach((m, i) => {
    const o = new T.Mesh(g, m);
    o.position.set(((i % 6) - 2.5) * 0.35, (1.5 - Math.floor(i / 6)) * 0.35, 0);
    group.add(o);
  });
  return {
    object: group,
    tick: () =>
      mats.forEach((m, i) => {
        m.color.setHex(colors[i]).multiplyScalar(0.42 + u.amount.value * 0.9);
        m.roughness=u.patchRoughness!.value;
        group.children[i].scale.setScalar(u.patchSize!.value);
      }),
  };
}
export function outlined(item: UrpEntry, u: Controls) {
  const simple = item.variant === 0;
  const g = simple ? new T.BoxGeometry(1.18, 1.18, 1.18) : new T.SphereGeometry(.76, 52, 36);
  const group = new T.Group();
  // Keep the neutral, non-metallic Quinn surface under the studio lights.
  const base = new T.MeshStandardMaterial({ roughness: .7, metalness: 0 });
  base.onBeforeRender = () => { base.color.setRGB(.34, .39, .46).multiplyScalar(u.fillLight!.value); };
  group.add(new T.Mesh(g, base));

  // Extrude back faces in projection space. Dividing by viewport height keeps
  // the width independent of model depth and the shape of the preview pane.
  const size = new T.Vector2();
  const height = { value: 1 };
  for (const mask of simple ? [false] : [true, false]) {
    const material = new T.ShaderMaterial({
      uniforms: { amount: u.amount, strokeFade: u.strokeFade!, height },
      side: T.BackSide, colorWrite: !mask, depthWrite: false, depthTest: !mask,
      stencilWrite: !simple, stencilRef: 1,
      stencilFunc: mask ? T.AlwaysStencilFunc : T.NotEqualStencilFunc,
      stencilZPass: mask ? T.ReplaceStencilOp : T.KeepStencilOp,
      vertexShader: `uniform float amount, height, strokeFade;
        varying float edgeLight;
        void main() {
          vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
          vec2 dir=(normalMatrix*normal).xy;
          vec2 aspect=vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.);
          float width=${mask ? "3." : simple ? "6." : "10."} * sqrt(amount);
          edgeLight=smoothstep(-.7,.95,dot(dir,vec2(-.52,.85))+.42*clip.y/max(.001,clip.w));
          width*=1.-strokeFade*.23*edgeLight;
          clip.xy+=dir/max(.25,length(dir))*aspect*clip.w*(2.*width/height);
          // Bias the expanded shell behind neighbouring front-facing plates.
          clip.z += ${simple ? ".025" : ".008"} * sqrt(amount) * projectionMatrix[3][2] * -1.;
          gl_Position=clip;
        }`,
      fragmentShader: `uniform float strokeFade;
        varying float edgeLight;
        void main(){
          vec3 ink=${simple ? "vec3(1.,.055,.012)" : "vec3(.008,.012,.032)"};
          vec3 lit=${simple ? "vec3(1.7,.65,.12)" : "vec3(.027,.157,.29)"};
          gl_FragColor=vec4(mix(ink,lit,strokeFade*edgeLight),1.);
        }`,
    });
    material.onBeforeRender = renderer => { height.value = renderer.getSize(size).y; };
    const shell = new T.Mesh(g, material);
    shell.renderOrder = mask ? 9 : 10;
    group.add(shell);
  }
  return group;
}
export function heightfield(u: Controls) {
  const geo = new T.PlaneGeometry(2.4, 1.85);
  const m = new T.ShaderMaterial({
    uniforms: u,
    side: T.DoubleSide,
    vertexShader:
      "varying vec2 tc;void main(){tc=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform float amount;varying vec2 tc;void main(){vec2 a=tc*2.-1.;float roof=step(abs(a.x+.33),.4)*step(abs(a.y+.1),.34)*.53;float hill=sqrt(max(0.,.34*.34-dot(a-vec2(.45,.24),a-vec2(.45,.24))));float h=max(hill,roof)*(.35+amount);gl_FragColor=vec4(vec3(.045)+vec3(h),1.);}`,
  });
  const mesh = new T.Mesh(geo, m);
  mesh.rotation.x = -0.7;
  return mesh;
}

/** Rasterize mesh UVs into an ordinary texture; the specimen samples that texture again. */
export function textureBake(renderer: T.WebGLRenderer, u: Controls) {
  const target = new T.WebGLRenderTarget(192, 192, {
    depthBuffer: false,
    generateMipmaps: false,
  });
  const geometry = new T.SphereGeometry(0.62, 48, 28);
  const material = new T.ShaderMaterial({
    uniforms: u,
    depthTest: false,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader:
      "varying vec2 tc;void main(){tc=uv;gl_Position=vec4(uv*2.-1.,0.,1.);}",
    fragmentShader: `uniform float amount,patternScale;varying vec2 tc;void main(){
   float plate=mod(floor(tc.x*10./patternScale)+floor(tc.y*8./patternScale),2.);
   vec3 source=mix(vec3(.09,.18,.25),vec3(.87,.63,.31),plate)*(.78+.20*cos(tc.x*14.)*sin(tc.y*13.));
   gl_FragColor=vec4(mix(vec3(tc,.38),source,amount),1.);
 }`,
  });
  const capture = new T.Scene(),
    camera = new T.Camera(),
    mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  capture.add(mesh);
  const mapped = new T.MeshStandardMaterial({
    map: target.texture,
    roughness: 0.7,
  });
  const group = new T.Group();
  const specimen = new T.Mesh(geometry, mapped);
  specimen.position.x = -0.39;
  group.add(specimen);
  const chart = new T.Mesh(
    new T.PlaneGeometry(0.64, 0.9),
    new T.MeshBasicMaterial({ map: target.texture, side: T.DoubleSide }),
  );
  chart.position.x = 0.68;
  group.add(chart);
  let lastScale = -1;
  let previous = -1;
  function refresh() {
    if (previous === u.amount.value && lastScale === u.patternScale.value) return;
    lastScale = u.patternScale.value;
    previous = u.amount.value;
    const old = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(capture, camera);
    } finally {
      renderer.setRenderTarget(old);
    }
  }
  refresh();
  return {
    object: group,
    tick: refresh,
    dispose: () => {
      material.dispose();
      target.dispose();
    },
  };
}
