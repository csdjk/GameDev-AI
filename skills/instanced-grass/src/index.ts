import type * as Three from "three";

type Host = {
  THREE: typeof Three;
  scene: Three.Scene;
  renderer: Three.WebGLRenderer;
  camera: Three.PerspectiveCamera;
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  requestDraw?: () => void;
};

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function grassClump(T: typeof Three) {
  const positions: number[] = [],
    heights: number[] = [];
  const random = seeded(34591);
  for (let blade = 0; blade < 6; blade++) {
    const a = blade * 2.4,
      x = Math.cos(a),
      z = Math.sin(a);
    const center = 0.025 + 0.017 * random(),
      width = 0.009 + 0.009 * random();
    const h = 0.16 + 0.15 * random();
    const point = (side: number, level: number) => {
      const span = width * side * (1 - level);
      const bend = center + 0.079 * level * level;
      positions.push(x * bend - z * span, h * level, z * bend + x * span);
      heights.push(level);
    };
    for (const [side, level] of [
      [-1, 0],
      [1, 0],
      [-1, 0.55],
      [1, 0],
      [1, 0.55],
      [-1, 0.55],
      [-1, 0.55],
      [1, 0.55],
      [0, 1],
    ])
      point(side, level);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("heightWeight", new T.Float32BufferAttribute(heights, 1));
  return g;
}

export function createDemo({ THREE: T, scene, renderer, canvas, camera, requestDraw }: Host) {
  const root = new T.Group();
  scene.add(root);
  const baseGeometry = new T.CylinderGeometry(1.57, 1.36, 0.24, 80, 1);
  const groundGeometry = new T.CylinderGeometry(1.55, 1.57, 0.075, 80, 1);
  const soil = new T.MeshStandardMaterial({ color: 0x73563d, roughness: 1 });
  const moss = new T.MeshStandardMaterial({ color: 0x496c35, roughness: 1 });
  const base = new T.Mesh(baseGeometry, soil),
    surface = new T.Mesh(groundGeometry, moss);
  base.position.y = -0.265;
  surface.position.y = -0.108;
  root.add(base, surface);
  const grass = grassClump(T);
  // Keep a short brush trail on the shared material, never per blade or per instance.
  const contacts = Array.from({ length: 4 }, () => new T.Vector4(0, 0, -1000, 0));
  const shader = new T.ShaderMaterial({
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: { uTime: { value: 0 }, uWind: { value: 0.65 }, uContacts: { value: contacts } },
    vertexShader: `
      attribute float heightWeight;
      uniform float uTime;
      uniform float uWind;
      uniform vec4 uContacts[4];
      varying float vHeight;
      varying float vMeadow;
      void main(){
        mat4 transform=modelMatrix;
        #ifdef USE_INSTANCING
          transform=modelMatrix*instanceMatrix;
        #endif
        vec4 pos=transform*vec4(position,1.0);
        vec3 anchor=transform[3].xyz;
        float gust=sin(anchor.x*3.7+anchor.z*2.8-uTime*2.3)
          +0.34*sin(anchor.z*7.0+uTime*3.2);
        pos.x+=gust*uWind*heightWeight*heightWeight*.09;
        pos.z+=gust*uWind*heightWeight*heightWeight*.029;
        vec2 bend=vec2(0.);
        float pressure=0.;
        for(int i=0;i<4;i++){
          vec4 contact=uContacts[i];
          vec2 away=pos.xz-contact.xy;
          float d=length(away);
          float falloff=1.-smoothstep(.04,.52,d);
          float age=uTime-contact.z;
          float force=contact.w*falloff*(1.-smoothstep(0.,.85,age))*step(0.,age);
          // Nearby samples overlap along a brush stroke; use the strongest bend.
          if(force>pressure){pressure=force; bend=away/max(.035,d)*force;}
        }
        pos.xz+=bend*.29*heightWeight*heightWeight;
        pos.y-=pressure*.115*heightWeight*heightWeight;
        vHeight=heightWeight;
        vMeadow=clamp(.5+.28*sin(anchor.x*4.0+anchor.z*2.2)+.18*sin(anchor.z*8.2),0.,1.);
        gl_Position=projectionMatrix*viewMatrix*pos;
      }`,
    fragmentShader: `
      varying float vHeight;
      varying float vMeadow;
      void main(){
        vec3 dark=mix(vec3(.025,.087,.038),vec3(.07,.18,.038),vMeadow);
        vec3 tip=mix(vec3(.17,.45,.18),vec3(.72,.70,.20),vMeadow);
        gl_FragColor=vec4(mix(dark,tip,smoothstep(0.,1.,vHeight)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  let head = -1;
  const picker = new T.Raycaster(), pointer = new T.Vector2();
  function brush(event: PointerEvent, strength: number) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.set((event.clientX - rect.left) * 2 / rect.width - 1, 1 - (event.clientY - rect.top) * 2 / rect.height);
    if (Math.abs(pointer.x) > 1 || Math.abs(pointer.y) > 1) return;
    camera.updateWorldMatrix(true, false);
    surface.updateWorldMatrix(true, false);
    picker.setFromCamera(pointer, camera);
    const hit = picker.intersectObject(surface, false)[0];
    if (!hit?.face || hit.face.normal.y < .5) return;
    const { x, z } = hit.point, t = shader.uniforms.uTime.value;
    const last = contacts[head];
    if (!last || Math.hypot(x-last.x, z-last.y) > .12) head = (head+1) % contacts.length;
    contacts[head].set(x, z, t, strength);
    requestDraw?.();
  }
  const listeners = new AbortController();
  const options = { capture: true, passive: true, signal: listeners.signal };
  let start: { id: number; x: number; y: number } | undefined;
  canvas.addEventListener("pointerdown", event => {
    start = event.isPrimary && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined;
  }, options);
  const traveled = (event: PointerEvent) => start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6;
  canvas.addEventListener("pointermove", event => {
    if (traveled(event)) start = undefined;
    if (event.isPrimary && event.pointerType === "mouse" && event.buttons === 0) brush(event, .8);
  }, options);
  window.addEventListener("pointerup", event => {
    if (start?.id === event.pointerId && !traveled(event)) brush(event, 1);
    start = undefined;
  }, options);
  const cancel = () => { start = undefined; };
  canvas.addEventListener("lostpointercapture", cancel, options);
  window.addEventListener("pointercancel", cancel, options);
  window.addEventListener("blur", cancel, options);
  const poses: Three.Matrix4[] = [];
  const random = seeded(97831),
    dummy = new T.Object3D();
  for (let i = 0; i < 2400; i++) {
    const angle = random() * Math.PI * 2,
      r = 1.52 * Math.sqrt(random());
    dummy.position.set(r * Math.cos(angle), -0.071, r * Math.sin(angle));
    dummy.rotation.y = random() * Math.PI * 2;
    const scale = 0.68 + random() * 0.59;
    dummy.scale.set(scale, 0.74 + random() * 0.68, scale);
    dummy.updateMatrix();
    poses.push(dummy.matrix.clone());
  }
  const blades = new T.Group();
  root.add(blades);
  let batch: Three.InstancedMesh | undefined;
  let activeMode = "",
    activeCount = 0;
  function configure(mode: string, count: number) {
    if (mode === activeMode && count === activeCount) return;
    blades.clear();
    batch?.dispose();
    batch = undefined;
    if (mode === "separate") {
      for (let i = 0; i < count; i++) {
        const mesh = new T.Mesh(grass, shader);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(poses[i]);
        mesh.frustumCulled = false;
        blades.add(mesh);
      }
    } else {
      batch = new T.InstancedMesh(grass, shader, count);
      batch.frustumCulled = false;
      for (let i = 0; i < count; i++) batch.setMatrixAt(i, poses[i]);
      batch.instanceMatrix.needsUpdate = true;
      blades.add(batch);
    }
    activeMode = mode;
    activeCount = count;
    samples.fill(0);
    sampleCount = 0;
    cursor = 0;
    previous = 0;
  }
  const samples = new Float64Array(60);
  let sampleCount = 0,
    cursor = 0,
    previous = 0;
  configure("instanced", 1200);
  return {
    set(params: Record<string, unknown>) {
      const count = Math.max(
        100,
        Math.min(2400, Math.round(Number(params.count ?? activeCount))),
      );
      configure(
        params.mode === "separate" ? "separate" : "instanced",
        Number.isFinite(count) ? count : 1200,
      );
      const wind = Number(params.wind ?? 0.65);
      shader.uniforms.uWind.value = Number.isFinite(wind) ? wind : 0.65;
    },
    update(t: number) {
      if (t < shader.uniforms.uTime.value) contacts.forEach(contact => { contact.w = 0; });
      shader.uniforms.uTime.value = t;
      const now = performance.now();
      if (previous && now - previous < 250) {
        samples[cursor] = now - previous;
        cursor = (cursor + 1) % samples.length;
        sampleCount = Math.min(samples.length, sampleCount + 1);
      }
      previous = now;
    },
    metrics() {
      let total = 0;
      for (let i = 0; i < sampleCount; i++) total += samples[i];
      const interval = sampleCount ? (total / sampleCount).toFixed(1) : "—";
      const calls = renderer.info.render.calls;
      return document.documentElement.lang.startsWith("zh")
        ? "全场绘制调用 " + calls + "  ·  帧间隔 " + interval + " ms"
        : calls + " scene draw calls  ·  " + interval + " ms frame interval";
    },
    dispose() {
      listeners.abort();
      scene.remove(root);
      blades.clear();
      batch?.dispose();
      grass.dispose();
      baseGeometry.dispose();
      groundGeometry.dispose();
      soil.dispose();
      moss.dispose();
      shader.dispose();
    },
  };
}
