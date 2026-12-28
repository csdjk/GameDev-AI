import * as T from "three";
import { layerGLSL, poolLayers, type LayerValues } from "./pool-layers";
import { poolSun, waveGLSL } from "./pool-sun";
import { poolBed } from "./pool-bed";

type Burst = { x: number; z: number; time: number; force: number; radius: number };

// One bounded, deterministic pool of droplets. Bubbles render before transmission
// so the camera sees them through the same water as the tiles.
function droplets(scene: T.Scene, surface: T.Mesh, layers: LayerValues, span: T.Vector3, y: number) {
  const geometry = new T.SphereGeometry(1, 12, 8);
  function bead(submerged: boolean) {
    // Custom alpha blending keeps the bubbles in the opaque capture queue,
    // while spray belongs in the later transparent pass above the water.
    const material = new T.ShaderMaterial({
      transparent: !submerged, depthWrite: false, blending: T.CustomBlending,
      blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: `
        varying vec3 n, eye;
        void main(){
          mat4 mv = modelViewMatrix * instanceMatrix;
          vec4 pos = mv * vec4(position,1.);
          eye = -pos.xyz;
          n = transpose(inverse(mat3(mv))) * normal;
          gl_Position = projectionMatrix * pos;
        }`,
      fragmentShader: `
        varying vec3 n, eye;
        void main(){
          vec3 N = normalize(n), V = normalize(eye);
          float edge = pow(1.-max(dot(N,V),0.),1.7);
          float shine = pow(max(dot(reflect(-V,N),normalize(vec3(-.6,.8,.45))),0.),18.);
          float glint = smoothstep(.3,.95,-N.y);
          float alpha = min(1.,.085+.94*edge+glint*.42+shine*1.5);
          gl_FragColor = vec4(mix(vec3(.12,.52,.62),vec3(.86,1.,1.),edge+glint*.52)+shine*2.,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    return new T.InstancedMesh(geometry, material, 192);
  }
  const drops = bead(false), air = bead(true);
  for (const mesh of [drops, air]) {
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.layers.mask = surface.layers.mask;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
  }
  drops.name = "Pool splash";
  air.name = "Pool bubbles";
  const bursts: Burst[] = [];
  const transform = new T.Object3D();
  return {
    hit(u: number,v: number,time: number,force: number,radius = 0) {
      const prior = bursts.at(-1);
      if (!radius && prior && time-prior.time < .036 &&
          Math.hypot((.5-u)*span.x-prior.x,(v-.5)*span.z-prior.z)<.135) return;
      if (bursts.length === 12) bursts.shift();
      bursts.push({x:(.5-u)*span.x,z:(v-.5)*span.z,time,force:Math.min(1.35,force),radius});
    },
    reset() { bursts.length = 0; drops.visible = air.visible = false; },
    update(time: number) {
      while (bursts.length && time-bursts[0].time > 1.45) bursts.shift();
      air.count = drops.count = 0;
      for (const b of bursts) {
        const t = time-b.time;
        if (t<0) continue;
        for (let i=0;i<Math.min(16,Math.ceil(14*b.force));i++) {
          const angle = i*2.39996+b.time*3;
          const speed = .62+.38*Math.sin(i*15.2+1.8);
          const seed = .5+.5*Math.cos(i*43.82+b.x*13+b.z*7);
          const reach = b.radius+(.04+.93*t)*speed*b.force;
          const dx = Math.cos(angle), dz = Math.sin(angle);
          const x = b.x+dx*reach, z = b.z+dz*reach;
          if (Math.abs(x)>span.x*.5-.02 || Math.abs(z)>span.z*.5-.02) continue;
          const vy = (1.18+seed*1.95)*b.force*layers.pSplash.value;
          const lift = (.063+vy*t)-4.905*t*t;
          if (layers.pSpray.value && lift>.01) {
            const r = (.006+.012*speed)*b.force;
            transform.rotation.set(.28*dz,0,-.28*dx);
            transform.position.set(x,y+lift,z);
            transform.scale.set(r,r*(1+Math.min(1.4,Math.abs(vy-9.81*t)*.4)),r);
            transform.updateMatrix();
            drops.setMatrixAt(drops.count++,transform.matrix);
          }
          const age = t/(.7+.7*speed);
          if (layers.pAir.value && age<1) {
            const r = (.008+.016*seed)*layers.pBubble.value*(1-age*age);
            transform.rotation.set(0,0,0);
            transform.position.set(b.x+dx*(b.radius+(reach-b.radius)*.55)+.028*Math.sin(angle+9*t),
              y-.04-(1-age)*(.2+.38*speed)*b.force,b.z+dz*(b.radius+(reach-b.radius)*.55));
            transform.scale.set(r,1.09*r,r);
            transform.updateMatrix();
            air.setMatrixAt(air.count++,transform.matrix);
          }
        }
      }
      for (const mesh of [drops,air]) {
        mesh.visible = mesh.count>0 && layers.pView.value === 0;
        if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const mesh of [drops, air]) {
        mesh.removeFromParent(); mesh.dispose(); mesh.material.dispose();
      }
      geometry.dispose();
    },
  };
}

export function installPoolStudy(scene: T.Scene, surface: T.Mesh, material: T.RawShaderMaterial, field: string) {
  const { controls, uniforms } = poolLayers();
  const { waterY, depth } = scene.userData.waterShowcase;
  const original = surface.geometry;
  const span = new T.Box3().setFromObject(surface).getSize(new T.Vector3());
  const scale = surface.getWorldScale(new T.Vector3());
  // Match the imported Unity plane exactly: u increases towards -X, v towards +Z.
  const count = matchMedia("(pointer:coarse)").matches ? 128 : 224;
  const grid = new T.PlaneGeometry(span.x/scale.x,span.z/scale.z,count,count);
  grid.rotateX(-Math.PI/2).rotateY(Math.PI);
  grid.computeTangents();
  const basin = new T.Vector4(span.x,span.z,waterY,depth);
  Object.assign(material.uniforms,uniforms,{pBasin:{value:basin}});
  surface.geometry = grid;
  const bed = poolBed(scene,basin,uniforms);
  const sun = poolSun(scene,material,uniforms,field,bed.root);
  const particles = droplets(scene,surface,uniforms,span,waterY);
  const vertex = material.vertexShader;
  material.vertexShader = vertex.replace("void main()",layerGLSL+waveGLSL+`
    uniform highp float contactTime, _RingPower;
    `+field+`
    void main()`).replace("u_xlat0.xyz = in_POSITION0.xyz;",`
      u_xlat0.xyz = in_POSITION0.xyz;
      vec3 wave = poolWind((vec2(.5)-uv)*pBasin.xy,contactTime);
      float impulse = contactField(uv,contactTime).z*pTouch*clamp(_RingPower,0.,2.);
      float height = wave.z+.024*clamp(impulse,-1.5,1.5);
      u_xlat0.y += clamp(height*pLift*pMesh,-.095,.095)/length(hlslcc_mtx4x4unity_ObjectToWorld[1].xyz);`);
  return {
    controls, hit: particles.hit, reset: particles.reset,
    prepare(renderer: T.WebGLRenderer,time: number) {
      particles.update(time);
      sun.render(renderer,bed.update(time));
    },
    dispose() {
      sun.dispose(); particles.dispose(); bed.dispose();
      surface.geometry = original;
      grid.dispose();
      for (const key of [...Object.keys(uniforms),"pBasin"]) delete material.uniforms[key];
    },
  };
}
