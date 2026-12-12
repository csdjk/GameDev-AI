import * as T from "three";

/** Unity's screen-coordinate sky shaders execute once per rendered sky. Their output
 * is independent of camera orientation. Reuse a frozen frame and cap ray-march cost. */
export function screenSky(scene: T.Scene, material: T.ShaderMaterial, aspect?: number) {
  const stage = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 5);
  cam.position.z = 1;
  cam.updateMatrixWorld();
  const plane = new T.PlaneGeometry(2, 2),
    quad = new T.Mesh(plane, material);
  quad.frustumCulled = false;
  stage.add(quad);
  material.depthWrite = false;
  material.depthTest = false;
  material.side = T.DoubleSide;
  const output = material.fragmentShader.match(
    /(?:layout\([^)]*\)\s*)?out\s+(?:\w+p\s+)?vec4\s+(\w+)\s*;/,
  )?.[1];
  if (output) {
    // Unity's Gamma program already returns display values. Store linear radiance for
    // Three's background shader, which applies the display transfer on the final pass.
    material.fragmentShader =
      material.fragmentShader.replace("void main()", "void unitySky()") +
      "\nvoid main(){unitySky(); vec3 c=max(" +
      output +
      ".rgb,vec3(0.)); " +
      output +
      ".rgb=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),greaterThan(c,vec3(.04045)));}";
    material.needsUpdate = true;
  }
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  });
  const previous = scene.background,
    size = new T.Vector2();
  let last = -1;
  return {
    texture: target.texture,
    update(_camera: T.Camera, renderer?: T.WebGLRenderer) {
      if (!renderer) return;
      renderer.getDrawingBufferSize(size);
      if (aspect) {
        size.x = Math.min(size.x, size.y * aspect);
        size.y = size.x / aspect;
      }
      const scale = Math.min(
        1,
        640 / Math.max(1, size.x),
        360 / Math.max(1, size.y),
      );
      const w = Math.max(1, Math.round(size.x * scale)),
        h = Math.max(1, Math.round(size.y * scale));
      const t = scene.userData.unityTime ?? performance.now() / 1000;
      if (
        w === target.width &&
        h === target.height &&
        last >= 0 &&
        t > last &&
        t - last < 1 / 30
      )
        return;
      target.setSize(w, h);
      last = t;
      stage.userData.unityTime = t;
      stage.userData.unity = scene.userData.unity;
      const rt = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(stage, cam);
      } finally {
        renderer.setRenderTarget(rt);
      }
      scene.background = target.texture;
      scene.backgroundIntensity = 1;
    },
    dispose() {
      scene.background = previous;
      target.dispose();
      plane.dispose();
      material.dispose();
    },
  };
}

/** Render the source camera's depth geometry. The display floor and sky are presentation-only. */
export function renderUnityDepth(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera) {
  const added = (scene.userData.studioBackdrop as T.Object3D[] | undefined)?.filter(o => o.visible) ?? [];
  const replaced = (scene.userData.unityReplacedFloors as T.Object3D[] | undefined)?.filter(o => !o.visible) ?? [];
  for (const object of added) object.visible = false;
  for (const object of replaced) object.visible = true;
  try {
    renderer.render(scene, camera);
  } finally {
    for (const object of replaced) object.visible = false;
    for (const object of added) object.visible = true;
  }
}

/** Bind the source cameras' requested depth textures; cameras with mode None keep
 * their Unity default. Color capture, compute and other scene behavior run independently. */
export function depthCapture(scene: T.Scene, materials: T.ShaderMaterial[]) {
  const receivers = materials.filter(
    (m) =>
      m.uniforms._CameraDepthTexture || m.uniforms._CameraDepthNormalsTexture,
  );
  if (!receivers.length) return null;
  const depth = new T.MeshDepthMaterial();
  const normals = new T.ShaderMaterial({
    uniforms: { farClip: { value: 1000 } },
    vertexShader:
      "varying vec3 n; varying float d; void main(){vec4 v=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; d=-v.z; gl_Position=projectionMatrix*v;}",
    fragmentShader: `varying vec3 n; varying float d; uniform float farClip;
    void main(){ vec3 normal=normalize(n);vec2 packed=normal.xy/(normal.z+1.)/1.7777*.5+.5;
      vec2 z=fract(vec2(1.,255.)*clamp(d/farClip,0.,.999999));z.x-=z.y/255.;
      gl_FragColor=vec4(packed,z); }`,
  });
  const target = new T.WebGLRenderTarget(1, 1);
  target.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const size = new T.Vector2();
  return {
    update(camera: T.Camera, renderer?: T.WebGLRenderer) {
      const mode = camera.userData.unity?.camera?.depthTextureMode ?? "None";
      if (!renderer || mode === "None" || !mode.includes("Depth")) return;
      // Refractive gallery pools receive depth from the opaque GrabPass at the
      // actual beauty target's resolution. Other Unity studies still need this.
      const activeReceivers = receivers.filter(m => !m.userData.poolRefractionComposite);
      if (!activeReceivers.length) return;
      renderer.getDrawingBufferSize(size);
      const rt = renderer.getRenderTarget();
      target.setSize(rt?.width ?? size.x, rt?.height ?? size.y);
      const drawNormals = mode.includes("DepthNormals");
      const old = scene.overrideMaterial,
        bg = scene.background;
      normals.uniforms.farClip.value = (camera as T.PerspectiveCamera).far;
      const skipped: T.Object3D[] = [];
      scene.traverseVisible((n) => {
        if (
          n instanceof T.Mesh &&
          (Array.isArray(n.material) ? n.material : [n.material]).every(
            (m: T.Material) =>
              m.transparent || (m.userData.unity?.queue ?? 2000) > 2500,
          )
        ) {
          n.visible = false;
          skipped.push(n);
        }
      });
      try {
        scene.background = null;
        scene.overrideMaterial = drawNormals ? normals : depth;
        renderer.setRenderTarget(target);
        renderer.clear();
        renderUnityDepth(renderer, scene, camera);
      } finally {
        scene.background = bg;
        scene.overrideMaterial = old;
        skipped.forEach((n) => (n.visible = true));
        renderer.setRenderTarget(rt);
      }
      for (const m of activeReceivers) {
        if (m.uniforms._CameraDepthTexture)
          m.uniforms._CameraDepthTexture.value = target.depthTexture;
        if (drawNormals && m.uniforms._CameraDepthNormalsTexture)
          m.uniforms._CameraDepthNormalsTexture.value = target.texture;
      }
    },
    dispose() {
      target.dispose();
      depth.dispose();
      normals.dispose();
    },
  };
}
