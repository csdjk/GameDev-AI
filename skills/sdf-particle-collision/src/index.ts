import type * as Three from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ParticleWorld, FLOOR_Y, type Settings } from "./physics";

type Host = { THREE: typeof Three; scene: Three.Scene; camera: Three.PerspectiveCamera; renderer?: Three.WebGLRenderer; lang?: "zh" | "en" };
type Values = Record<string, string | number | boolean>;
const finite = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

export function createDemo({ THREE: T, scene, lang = "zh" }: Host) {
  const root = new T.Group();
  scene.add(root);
  const settings: Settings = { shape: "torus", colliderX: 0, angle: Math.PI / 9, bounce: .65, gravity: 3.5, collision: true };
  const world = new ParticleWorld();
  const geometries = {
    sphere: new T.SphereGeometry(.85, 48, 32),
    box: new RoundedBoxGeometry(1.5, 1.3, 1.1, 4, .14),
    torus: new T.TorusGeometry(.72, .24, 20, 80),
  };
  const solid = new T.MeshStandardMaterial({ color: 0x23485e, metalness: .58, roughness: .33, emissive: 0x0c1c28, emissiveIntensity: .45 });
  const collider: Three.Mesh<Three.BufferGeometry, Three.MeshStandardMaterial> = new T.Mesh(geometries.torus, solid);
  collider.rotation.y = settings.angle;
  root.add(collider);
  const wireMaterial = new T.MeshBasicMaterial({ color: 0x6bb5ca, wireframe: true, transparent: true, opacity: .055, depthWrite: false });
  const wire: Three.Mesh<Three.BufferGeometry, Three.MeshBasicMaterial> = new T.Mesh(geometries.torus, wireMaterial);
  wire.scale.setScalar(1.001);
  collider.add(wire);
  const emitterGeo = new T.BoxGeometry(1.7, .05, .9);
  const emitterEdges = new T.EdgesGeometry(emitterGeo);
  const emitterMat = new T.LineBasicMaterial({ color: 0x43818f, transparent: true, opacity: .5 });
  const emitter = new T.LineSegments(emitterEdges, emitterMat);
  emitter.position.y = 1.8;
  root.add(emitter);
  const floorGeo = new T.CylinderGeometry(2, 2, .07, 80);
  const floorMat = new T.MeshStandardMaterial({ color: 0x17222a, roughness: .65, metalness: .25 });
  const floor = new T.Mesh(floorGeo, floorMat);
  floor.position.y = FLOOR_Y - .035;
  root.add(floor);
  const ringsGeo = new T.RingGeometry(1.91, 1.93, 96);
  const ringsMat = new T.MeshBasicMaterial({ color: 0x356b7f, side: T.DoubleSide });
  const rim = new T.Mesh(ringsGeo, ringsMat);
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = FLOOR_Y + .002;
  root.add(rim);
  const particleGeo = new T.BufferGeometry();
  const attribute = new T.BufferAttribute(world.positions, 3).setUsage(T.DynamicDrawUsage);
  particleGeo.setAttribute("position", attribute);
  const motion = new T.BufferAttribute(world.motion, 4).setUsage(T.DynamicDrawUsage);
  particleGeo.setAttribute("motion", motion);
  particleGeo.setDrawRange(0, world.count);
  const uniforms = { uColor: { value: new T.Color("#67e4ff") }, uHeight: { value: 360 } };
  const particleMat = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec4 motion;
      uniform float uHeight;
      varying vec2 axis;
      varying float stretch, hit;
      void main() {
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vec3 velocity=mat3(modelViewMatrix)*motion.xyz;
        vec2 flow=velocity.xy+mv.xy*velocity.z/max(.5,-mv.z);
        float speed=length(flow);
        axis=speed>.001 ? flow/speed : vec2(0.,1.);
        hit=motion.w;
        stretch=1.+min(3.,speed*.82);
        gl_Position=projectionMatrix*mv;
        #ifdef WIREFRAME_VIEW
          gl_PointSize=1.;
        #else
          gl_PointSize=clamp((.051+.038*hit)*stretch*.5*uHeight*projectionMatrix[1][1]/max(.5,-mv.z),2.,80.);
        #endif
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec2 axis;
      varying float stretch, hit;
      void main() {
        vec2 p=(gl_PointCoord-.5)*vec2(2.,-2.);
        vec2 q=vec2(dot(p,vec2(-axis.y,axis.x))*stretch,dot(p,axis));
        float r2=dot(q,q);
        if(r2>1.) discard;
        float a=exp2(-5.*r2)*(1.-r2);
        vec3 c=mix(uColor,vec3(1.6,.39,.055),hit);
        gl_FragColor=vec4(c*(.9+2.*a),a*(.8+.2*q.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  particleMat.userData.previewDeformation = true;
  const particles = new T.Points(particleGeo, particleMat);
  const viewport = new T.Vector4();
  particles.onBeforeRender = renderer => {
    uniforms.uHeight.value = renderer.getCurrentViewport(viewport).w;
  };
  particles.frustumCulled = false;
  root.add(particles);
  function warmup() { for (let i = 0; i < 180; i++) world.step(1 / 120, settings); world.copyPositions(); }
  warmup();
  let last = 0, accumulator = 0;
  return {
    homeOffset: new T.Vector3(3.51, 2.16, 5.97),
    groundY: FLOOR_Y - .07,
    set(values: Values) {
      if (values.shape === "sphere" || values.shape === "box" || values.shape === "torus") settings.shape = values.shape;
      collider.geometry = wire.geometry = geometries[settings.shape];
      if ("count" in values) world.count = Math.round(finite(values.count, world.count, 100, world.capacity));
      particleGeo.setDrawRange(0, world.count);
      if ("bounce" in values) settings.bounce = finite(values.bounce, settings.bounce, 0, 1);
      if ("gravity" in values) settings.gravity = finite(values.gravity, settings.gravity, .5, 8);
      if ("colliderX" in values) settings.colliderX = finite(values.colliderX, settings.colliderX, -.75, .75);
      if ("angle" in values) settings.angle = finite(values.angle, settings.angle * 180 / Math.PI, -90, 90) * Math.PI / 180;
      if (typeof values.collision === "boolean") settings.collision = values.collision;
      if (typeof values.showCollider === "boolean") collider.visible = values.showCollider;
      collider.position.x = settings.colliderX;
      collider.rotation.y = settings.angle;
      if (typeof values.color === "string" && /^#[\da-f]{6}$/i.test(values.color)) uniforms.uColor.value.set(values.color);
      world.project(settings);
      attribute.needsUpdate = motion.needsUpdate = true;
    },
    update(time: number, delta?: number) {
      if (time < last) { world.reset(); warmup(); accumulator = 0; }
      const dt = Number.isFinite(delta) ? Math.max(0, Math.min(.05, delta!)) : Math.max(0, Math.min(.05, time - last));
      accumulator += dt;
      while (accumulator >= 1 / 120) { world.step(1 / 120, settings); accumulator -= 1 / 120; }
      last = time;
      world.copyPositions();
      attribute.needsUpdate = motion.needsUpdate = true;
    },
    metrics() {
      return lang === "zh"
        ? world.count + " 粒子 · " + (settings.collision ? "距离场碰撞" : "自由穿透")
        : world.count + " particles · " + (settings.collision ? "distance-field collision" : "pass-through");
    },
    dispose() {
      scene.remove(root);
      for (const geometry of Object.values(geometries)) geometry.dispose();
      solid.dispose(); wireMaterial.dispose(); emitterGeo.dispose(); emitterEdges.dispose(); emitterMat.dispose();
      floorGeo.dispose(); floorMat.dispose(); ringsGeo.dispose(); ringsMat.dispose(); particleGeo.dispose(); particleMat.dispose();
    },
  };
}
