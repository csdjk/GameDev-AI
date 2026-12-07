import * as THREE from "three";

export type DemoContext = {
  THREE?: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
};
export type Parameters = Record<string, string | number | boolean>;

function bandedStoneTexture() {
  const size = 256,
    bytes = new Uint8Array(size * size * 4);
  const dark = new THREE.Color("#174856"),
    light = new THREE.Color("#71aca1");
  const vein = new THREE.Color("#ede0ae"),
    mix = new THREE.Color();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (2 * Math.PI * x) / size,
        v = (2 * Math.PI * y) / size;
      const warp =
        0.83 * Math.sin(2 * u + v) +
        0.41 * Math.cos(3 * v - u) +
        0.15 * Math.sin(5 * u + 3 * v);
      const phase = 3 * u + 2 * v + warp * 3.3;
      const layers = 0.5 + 0.5 * Math.sin(phase + 1.25 * Math.sin(2 * u - v));
      const ribbon = Math.pow(0.5 + 0.5 * Math.cos(phase * 2 + warp), 13);
      mix
        .copy(dark)
        .lerp(light, 0.21 + 0.73 * layers)
        .lerp(vein, 0.8 * ribbon);
      bytes.set(
        [mix.r * 255, mix.g * 255, mix.b * 255, 255],
        4 * (y * size + x),
      );
    }
  const tex = new THREE.DataTexture(bytes, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = tex.needsUpdate = true;
  return tex;
}

export function createTriplanarMaterial() {
  const map = bandedStoneTexture();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uMode: { value: 0 },
      uSharp: { value: 8 },
      uScale: { value: 1.4 },
    },
    vertexShader: `varying vec3 vWorld, vWN; varying vec2 vUV;
      void main() {
        vWorld=(modelMatrix*vec4(position,1.)).xyz;
        vWN=(vec4(normalMatrix*normal,0.)*viewMatrix).xyz;
        vUV=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform int uMode;
      uniform float uSharp,uScale;
      varying vec3 vWorld,vWN; varying vec2 vUV;
      void main(){
        vec3 n=normalize(vWN), p=vWorld*uScale;
        vec3 w=pow(abs(n),vec3(uSharp)); w/=max(dot(w,vec3(1.)),1.e-8);
        vec3 surface;
        if(uMode==2) {
          surface=w;
        } else {
          if(uMode==1) {surface=texture2D(uMap,vUV*uScale*2.).rgb;}
          else {
            vec3 x=texture2D(uMap,p.zy*vec2(sign(n.x),1.)).rgb;
            vec3 y=texture2D(uMap,p.xz*vec2(sign(n.y),1.)).rgb;
            vec3 z=texture2D(uMap,p.xy*vec2(-sign(n.z),1.)).rgb;
            surface=x*w.x+y*w.y+z*w.z;
          }
          surface*=.35+.70*max(0.,dot(n,normalize(vec3(.2,.9,.62))));
          float coat=.05*pow(max(0.,dot(reflect(-normalize(cameraPosition-vWorld),n),
                         normalize(vec3(-.45,.8,.42)))),15.);
          surface+=vec3(coat);
        }
        gl_FragColor=vec4(surface,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return {
    material,
    set(p: Parameters) {
      if (p.mode !== undefined)
        material.uniforms.uMode.value =
          p.mode === "weights" ? 2 : p.mode === "uv" ? 1 : 0;
      if (p.sharpness !== undefined)
        material.uniforms.uSharp.value = Number(p.sharpness);
      if (p.scale !== undefined)
        material.uniforms.uScale.value = Number(p.scale);
    },
    dispose() {
      map.dispose();
      material.dispose();
    },
  };
}

export function createDemo({ scene }: DemoContext) {
  const effect = createTriplanarMaterial();
  const rock = new THREE.IcosahedronGeometry(0.94, 2);
  const positions = rock.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      y = positions.getY(i),
      z = positions.getZ(i);
    const bump = 1 + 0.075 * Math.sin(x * 4 + y * 3) * Math.cos(z * 4 - x);
    positions.setXYZ(
      i,
      (x * bump + 0.15 * y) * 1.02,
      Math.max(-0.74, y * bump) * 1.04,
      z * bump * 0.88,
    );
  }
  rock.computeVertexNormals();
  rock.computeBoundingSphere();
  const mesh = new THREE.Mesh(rock, effect.material);
  mesh.rotation.z = -0.14;
  scene.add(mesh);
  return {
    set: effect.set,
    update(_seconds: number) {},
    dispose() {
      scene.remove(mesh);
      rock.dispose();
      effect.dispose();
    },
  };
}
