import * as THREE from "three";

export type DemoContext = {
  THREE?: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
};
export type Parameters = Record<string, string | number | boolean>;

/** Linear RG data: .5 is still water and the two axes encode signed UV velocity. */
function makeFlowField() {
  const size = 128,
    bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size,
        v = (y + 0.5) / size;
      let dx = 0.4,
        dy = 0.1 * Math.sin(u * 8);
      for (const [cx, cy, sign] of [
        [0.4, 0.55, 1],
        [0.75, 0.33, -0.7],
      ]) {
        const ox = u - cx,
          oy = v - cy;
        const w = sign * 2.5 * Math.exp(-(ox * ox + oy * oy) * 11);
        dx -= oy * w * 3;
        dy += ox * w * 3;
      }
      bytes.set(
        [dx, dy, 0, 1].map((n, i) =>
          Math.round(
            255 * (i < 2 ? THREE.MathUtils.clamp(0.5 + 0.5 * n, 0, 1) : n),
          ),
        ),
        4 * (y * size + x),
      );
    }
  const field = new THREE.DataTexture(bytes, size, size);
  field.magFilter = field.minFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  return field;
}

export function createFlowMaterial() {
  const field = makeFlowField();
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uField: { value: field },
      uTime: { value: 0 },
      uSpeed: { value: 0.55 },
      uStrength: { value: 0.48 },
      uTiling: { value: 2 },
      uVectors: { value: false },
    },
    vertexShader: `varying vec2 vUV; void main(){
      vUV=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
      uniform sampler2D uField;
      uniform float uTime, uSpeed, uStrength, uTiling;
      uniform bool uVectors;
      varying vec2 vUV;
      float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float fieldNoise(vec2 p){
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
                   mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);
      }
      vec3 surface(vec2 uv){
        vec2 p=uv*3.4;
        float warp=fieldNoise(p*1.13)+.48*fieldNoise(p*2.81);
        float vein=sin(17.*p.y+7.*p.x+12.*warp);
        float lace=pow(max(0.,.5+.5*vein),13.);
        float depth=fieldNoise(p+warp);
        return mix(vec3(.008,.062,.09),vec3(.026,.46,.46),depth)+vec3(.22,.69,.52)*lace;
      }
      float segment(vec2 p,vec2 a,vec2 b){
        vec2 ab=b-a; return length(p-a-ab*clamp(dot(p-a,ab)/dot(ab,ab),0.,1.));
      }
      void main(){
        vec2 velocity=texture2D(uField,vUV).rg*2.-1.;
        vec3 color;
        if(uVectors){
          vec2 at=(floor(vUV*12.)+.5)/12.;
          vec2 dir=texture2D(uField,at).rg*2.-1.; dir/=max(length(dir),.0001);
          vec2 local=fract(vUV*12.)-.5;
          vec2 q=vec2(dot(local,dir),dot(local,vec2(-dir.y,dir.x)));
          float d=min(segment(q,vec2(-.28,0),vec2(.24,0)),
                      min(segment(q,vec2(.24,0),vec2(.06,.14)),segment(q,vec2(.24,0),vec2(.06,-.14))));
          color=vec3(.04,.12,.17)+vec3(.15,.18,.09)*vec3(velocity*.5+.5,1.);
          color=mix(vec3(.82,.98,.68),color,smoothstep(.022,.055,d));
        } else {
          float phase=fract(uTime*uSpeed*.42);
          vec2 uv=vUV*uTiling;
          vec3 a=surface(uv-velocity*uStrength*phase);
          vec3 b=surface(uv-velocity*uStrength*fract(phase+.5));
          color=mix(a,b,abs(phase*2.-1.));
        }
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return {
    material,
    set(p: Parameters) {
      if (p.speed !== undefined)
        material.uniforms.uSpeed.value = Number(p.speed);
      if (p.strength !== undefined)
        material.uniforms.uStrength.value = Number(p.strength);
      if (p.tiling !== undefined)
        material.uniforms.uTiling.value = Number(p.tiling);
      if (p.view !== undefined)
        material.uniforms.uVectors.value = p.view === "vectors";
    },
    update(seconds: number) {
      material.uniforms.uTime.value = seconds;
    },
    dispose() {
      material.dispose();
      field.dispose();
    },
  };
}

export function createDemo({ scene }: DemoContext) {
  const effect = createFlowMaterial();
  const disc = new THREE.CircleGeometry(1.06, 96);
  const ring = new THREE.TorusGeometry(1.065, 0.025, 12, 96);
  const edge = new THREE.MeshStandardMaterial({
    color: 0x35787d,
    roughness: 0.38,
    metalness: 0.37,
  });
  const group = new THREE.Group();
  group.rotation.set(-0.22, 0.47, -0.09);
  group.add(new THREE.Mesh(disc, effect.material), new THREE.Mesh(ring, edge));
  scene.add(group);
  return {
    set: effect.set,
    update: effect.update,
    dispose() {
      scene.remove(group);
      disc.dispose();
      ring.dispose();
      edge.dispose();
      effect.dispose();
    },
  };
}
