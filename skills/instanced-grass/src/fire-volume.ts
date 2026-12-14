import * as T from "three";
import type { createMeadow } from "./meadow";
import { randomStream } from "./landscape";
import { terrainGLSL } from "./wind";

// Three fixed families of planes cross-fade by projected area. Turning or
// zooming the camera changes neither the noise domain nor sample positions.
const vertex = /* glsl */ `
uniform float spacing;
attribute vec4 bounds;
attribute vec2 plane;
varying vec3 world;
varying float stepSize;
void main(){
  vec2 p=mix(bounds.xy,bounds.zw,uv);
  float z=plane.x;
  world=plane.y<.5 ? vec3(z,p.y,p.x) : plane.y<1.5 ? vec3(p.x,z,p.y) : vec3(p,z);
  vec3 d=abs(vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z));
  vec3 w=d*d; w*=w*smoothstep(vec3(.15),vec3(.28),d);
  // Each stack represents a different path length per sample.
  stepSize=dot(w,vec3(1.));
  float facing=plane.y<.5?d.x:plane.y<1.5?d.y:d.z;
  stepSize=spacing*facing*facing*facing*smoothstep(.15,.28,facing)/stepSize;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const fragment = /* glsl */ `
uniform highp sampler3D eddies;
uniform sampler2D scarMap;
uniform vec4 scarWindow;
uniform vec3 emberColor;
uniform vec2 flow;
uniform float pulse, fireHeight, fireLight, gust;
varying float stepSize;
varying vec3 world;
${terrainGLSL}
void main(){
  float floorY=dot(world.xz,world.xz)<16.?0.:terrain(world.xz);
  float h=(world.y-floorY)/fireHeight;
  if(h<0. || h>1.75) discard;
  vec2 wind=flow*gust;
  vec2 source=world.xz-wind*h*(.46+.43*h);
  vec2 uv0=(source-scarWindow.xy)*scarWindow.z;
  vec4 field=texture2D(scarMap,uv0);
  if(field.a<.01) discard;

  // Advect coarse rolls, then curl the smaller scales through that flow.
  // Noise is locked to the landscape, not to the slices or the camera.
  vec3 q=vec3(source.x,h*.57,source.y);
  vec3 velocity=vec3(wind.x*.31,.92,wind.y*.31);
  vec3 roll=texture(eddies,(q*1.93-velocity*pulse*.94)/32.).rgb-.5;
  vec3 p=q+roll*(.15+.41*h);
  vec3 tongues=texture(eddies,(p*5.7-velocity*pulse*4.2)/32.).rgb-.5;
  float fine=texture(eddies,((p+tongues*.12)*13.7-velocity*pulse*11.4)/32.).r-.5;
  vec2 warp=(roll.xz*.29+tongues.xz*.165)*(.23+h);
  vec4 f=texture2D(scarMap,uv0+warp*scarWindow.z);
  float fuel=mix(f.b,field.b,.29);
  float filament=abs(tongues.x+.49*roll.x+.21*fine);
  float plume=fuel*(.64+1.36*roll.y+.63*tongues.y)-h;
  float temp=plume*.59+.12-1.9*filament+fine*.19;
  float density=smoothstep(.12,.31,temp)*smoothstep(.14,.56,fuel);
  float glow=f.a*exp2(-5.7*h)*.09;
  float weight=stepSize*(density*4.25+glow);
  if(weight<.001) discard;
  float heat=clamp((temp-.15)*2.+.22*tongues.z,0.,1.);
  vec3 outer=emberColor*vec3(.86,.19,.14);
  vec3 mid=emberColor*vec3(1.6,1.54,.75);
  vec3 rgb=mix(outer,mid,smoothstep(.0,.38,heat));
  rgb+=vec3(.9,.94,.18)*smoothstep(.19,.65,heat);
  rgb+=vec3(.42,.46,.79)*smoothstep(.63,.96,heat);
  rgb*=fireLight*(.82+.4*fuel);
  float alpha=(1.-exp(-weight))*smoothstep(0.,.09,h);
  gl_FragColor=vec4(rgb,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function fireVolume(
  meadow: ReturnType<typeof createMeadow>,
  compact: boolean,
  pulse: T.IUniform<number>,
  gust: T.IUniform<number>,
) {
  const { uniforms: u, scars } = meadow;
  const rng = randomStream(30653);
  const bytes = new Uint8Array(32 ** 3 * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = rng() * 256;
  const noise = new T.Data3DTexture(bytes, 32, 32, 32);
  noise.wrapS = noise.wrapT = noise.wrapR = T.RepeatWrapping;
  noise.minFilter = noise.magFilter = T.LinearFilter;
  noise.needsUpdate = true;
  // Two samples per former desktop interval. The optical depth still
  // integrates over the same length; do not compensate with exposure.
  const spacing = compact ? 0.155 : 0.0775;
  // Scars cover a bounded window in world units. Reserve enough planes
  // for either horizontal axis, including wind displacement on both sides.
  const limit = Math.ceil((1 / scars.window.z + 6) / spacing);
  const geo = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry();
  geo.setIndex(quad.index);
  geo.setAttribute("position", quad.attributes.position);
  geo.setAttribute("uv", quad.attributes.uv);
  const bounds = new T.InstancedBufferAttribute(new Float32Array(limit * 12), 4);
  const plane = new T.InstancedBufferAttribute(new Float32Array(limit * 6), 2);
  geo.setAttribute("bounds", bounds);
  geo.setAttribute("plane", plane);

  const mat = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    uniforms: {
      eddies: { value: noise },
      pulse,
      gust,
      spacing: { value: spacing },
      scarMap: u.scarMap,
      scarWindow: u.scarWindow,
      emberColor: u.emberColor,
      flow: u.flow,
      fireHeight: u.fireHeight,
      fireLight: u.fireLight,
    },
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.renderOrder = 4;
  mesh.name = "Meadow fire volume";
  mesh.frustumCulled = false;
  meadow.root.add(mesh);
  let ready = false;
  mesh.onAfterRender = () => {
    ready = true;
  };
  geo.instanceCount = 0;
  const lowA = new Float32Array(limit),
    highA = new Float32Array(limit);
  const lowB = new Float32Array(limit),
    highB = new Float32Array(limit);
  const direction = new T.Vector3();
  let version = -1,
    lastHeight = 0,
    lastGust = 0,
    lastMask = 0;
  function update(camera: T.Camera) {
    if (!scars.lit.length) {
      mesh.visible = !ready;
      geo.instanceCount = 0;
      version = -1;
      return;
    }
    direction.set(0, 0, 1).applyQuaternion(camera.quaternion);
    const height = u.fireHeight.value * 1.78;
    const pad = 0.49 + gust.value * 2.1;
    let mask = 0;
    for (let axis = 0; axis < 3; axis++) {
      const d = direction.getComponent(axis);
      if (Math.abs(d) > 0.15) mask |= (d > 0 ? 1 : 2) << (axis * 2);
    }
    if (version === scars.map.version && lastMask === mask && lastHeight === height && lastGust === pad)
      return;
    version = scars.map.version;
    lastMask = mask;
    lastHeight = height;
    lastGust = pad;
    let count = 0;
    for (let axis = 0; axis < 3; axis++) {
      const facing = direction.getComponent(axis);
      if (Math.abs(facing) <= 0.15) continue;
      lowA.fill(Infinity);
      lowB.fill(Infinity);
      highA.fill(-Infinity);
      highB.fill(-Infinity);
      const origin = Math.floor(
        (axis === 1 ? -7 : axis === 0 ? scars.window.x - 3 : scars.window.y - 3) / spacing,
      );
      for (const c of scars.lit) {
        const x = c.x / scars.scale,
          z = c.z / scars.scale;
        const y0 = c.y - 0.23,
          y1 = c.y + height + 0.23;
        const a = axis === 0 ? z : x;
        const center = axis === 0 ? x : z;
        const start = Math.max(0, Math.floor((axis === 1 ? y0 : center - pad) / spacing) - origin);
        const end = Math.min(limit - 1, Math.ceil((axis === 1 ? y1 : center + pad) / spacing) - origin);
        for (let j = start; j <= end; j++) {
          lowA[j] = Math.min(lowA[j], a - pad);
          highA[j] = Math.max(highA[j], a + pad);
          lowB[j] = Math.min(lowB[j], axis === 1 ? z - pad : y0);
          highB[j] = Math.max(highB[j], axis === 1 ? z + pad : y1);
        }
      }
      for (let k = 0; k < limit; k++) {
        const j = facing > 0 ? k : limit - 1 - k;
        if (lowA[j] >= highA[j]) continue;
        bounds.setXYZW(count, lowA[j], lowB[j], highA[j], highB[j]);
        plane.setXY(count++, (origin + j + 0.5) * spacing, axis);
      }
    }
    geo.instanceCount = count;
    mesh.visible = count > 0;
    plane.needsUpdate = bounds.needsUpdate = true;
  }
  return {
    update,
    noise,
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
      noise.dispose();
    },
  };
}
