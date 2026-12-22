import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

export type DebugMode = "normal" | "overdraw" | "wireframe" | "normals" | "depth" | "scene-color" | "bloom";
export type DiagnosticBuffers = { color?: T.Texture; displayEncoded?: boolean; depth?: T.Texture; bloom?: T.Texture };
type GeometryObject = T.Mesh | T.Points | T.Line;
type Entry = { object: GeometryObject; source: GeometryObject };
const surfaceModes = new Set<DebugMode>(["overdraw", "wireframe", "normals", "depth"]);
const step = 16 / 255;

// Rasterize visible subject geometry, not the studio backdrop or fullscreen passes.
// This is a coverage estimate, not a hardware fragment-invocation counter.
export function createPreviewDiagnostics(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera | T.OrthographicCamera, focus?: T.Vector3) {
  const proxyScene = new T.Scene(), proxies = new Map<GeometryObject, Entry>();
  const materials = new Map<string, T.Material>();
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.UnsignedByteType, minFilter: T.NearestFilter, magFilter: T.NearestFilter,
    depthBuffer: true, stencilBuffer: false,
  });
  target.texture.colorSpace = T.LinearSRGBColorSpace;
  target.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const output = new T.ShaderMaterial({
    uniforms: { source: { value: target.texture }, mode: { value: 0 }, near: { value: camera.near }, far: { value: camera.far }, displayFar: { value: camera.far } },
    vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D source; uniform int mode; uniform float near,far,displayFar;
      vec3 heat(float count){
        if(count<.5)return vec3(.035,.05,.075);
        if(count<=2.)return mix(vec3(.075,.24,.7),vec3(.06,.72,.92),clamp(count-1.,0.,1.));
        if(count<=4.)return mix(vec3(.06,.72,.92),vec3(.1,.83,.37),(count-2.)/2.);
        if(count<=8.)return mix(vec3(.1,.83,.37),vec3(1.,.8,.12),(count-4.)/4.);
        if(count<=12.)return mix(vec3(1.,.8,.12),vec3(1.,.13,.06),(count-8.)/4.);
        return mix(vec3(1.,.13,.06),vec3(1.),clamp((count-12.)/4.,0.,1.));
      }
      void main(){
        vec3 c=texture2D(source,vUv).rgb;
        if(mode==1)c=heat(floor(c.r*255./16.+.5));
        else if(mode==2){
          float d=near*far/(near+(1.-c.r)*(far-near));
          c=vec3(1.-clamp((d-near)/(displayFar-near),0.,1.));
        }
        else if(mode==3)c=pow(max(c,vec3(0.)),vec3(1./2.2));
        gl_FragColor=vec4(c,1.);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false, blending: T.NoBlending,
  });
  const quad = new FullScreenQuad(output);
  const size = new T.Vector2(), viewport = new T.Vector4(), scissor = new T.Vector4(), color = new T.Color();
  const excluded = new Set<T.Object3D>();
  function materialFor(mode: DebugMode, original: T.Material, object: GeometryObject) {
    const kind = object instanceof T.Points ? "point" : object instanceof T.Line ? "line" : "mesh";
    // Custom point shaders have no world-space size. A one-pixel marker
    // must not be multiplied by the perspective camera's scale / depth.
    const pointSize = original instanceof T.PointsMaterial ? original.size : 1;
    const attenuate = original instanceof T.PointsMaterial && original.sizeAttenuation;
    const wireframe = kind === "mesh" && (mode === "wireframe" || Boolean((original as T.MeshBasicMaterial).wireframe));
    // Animated point sizes use one material per source rather than allocating
    // a new shader/material for every size change.
    const deformed = original instanceof T.ShaderMaterial && original.userData.previewDeformation;
    const normal = object.geometry.hasAttribute("normal") ? "normal" : object.geometry.hasAttribute("atlasFace") ? "atlasFace" : "";
    const key = [mode, kind, original.side, original.visible, kind === "point" || deformed ? original.uuid : "", wireframe, attenuate, normal].join(":");
    let material = materials.get(key);
    if (material) {
      if (material instanceof T.PointsMaterial) material.size = pointSize;
      return material;
    }
    const common = { side: original.side, visible: original.visible, toneMapped: false };
    if (mode === "normals" && kind !== "mesh") {
      // Points and lines have no triangle derivatives. Use the surface
      // direction carried by the sampled vertices or generated primitives.
      material = new T.ShaderMaterial({
        ...common,
        vertexShader: `
          ${normal === "atlasFace" ? "attribute vec3 atlasFace;" : ""}
          varying vec3 direction;
          void main(){
            direction=normalMatrix*${normal};
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            gl_PointSize=1.;
          }`,
        fragmentShader: "varying vec3 direction; void main(){gl_FragColor=vec4(normalize(direction)*.5+.5,1.);}",
      });
    } else if (deformed && original instanceof T.ShaderMaterial) {
      // Reuse one program across views for each animated mesh. Compiling a
      // separate vertex program per layer on every mode switch stalls VFX.
      const defines = { ...original.defines, DEFORMED_VIEW: 1, WIREFRAME_VIEW: kind === "point" && mode === "wireframe" };
      material = new T.ShaderMaterial({
        ...common, wireframe, defines, vertexShader: original.vertexShader,
        uniforms: { ...original.uniforms, debugMode: { value: mode === "normals" ? 2 : mode === "overdraw" ? 1 : 0 } },
        fragmentShader: `
          uniform int debugMode;
          varying vec3 viewPoint;
          void main(){
            ${kind === "mesh" ? "if(debugMode==2){gl_FragColor=vec4(normalize(cross(dFdx(viewPoint),dFdy(viewPoint)))*.5+.5,1.);return;}" : ""}
            gl_FragColor=debugMode==1 ? vec4(${step},0.,0.,1.) : vec4(.53,.87,.98,1.);
          }`,
      });
    }
    else if (mode === "normals") material = new T.MeshNormalMaterial({ ...common, flatShading: normal !== "normal" });
    else if (mode === "depth" && kind === "mesh") material = new T.MeshDepthMaterial(common);
    else {
      const value = mode === "overdraw" ? new T.Color().setRGB(step, 0, 0) : new T.Color(0x87dffb);
      if (kind === "point") material = new T.PointsMaterial({ ...common, color: value, size: pointSize, sizeAttenuation: attenuate });
      else if (kind === "line") material = new T.LineBasicMaterial({ ...common, color: value });
      else material = new T.MeshBasicMaterial({ ...common, color: value, wireframe });
    }
    if (mode === "overdraw") {
      material.transparent = true;
      material.blending = T.CustomBlending;
      material.blendSrc = T.OneFactor;
      material.blendDst = T.OneFactor;
      material.blendEquation = T.AddEquation;
      material.depthTest = false;
      material.depthWrite = false;
      material.forceSinglePass = true;
    }
    materials.set(key, material);
    return material;
  }
  function createProxy(source: GeometryObject): GeometryObject {
    let object: GeometryObject;
    if (source instanceof T.InstancedMesh) {
      const mesh = new T.InstancedMesh(source.geometry, undefined, 0);
      mesh.instanceMatrix = source.instanceMatrix;
      mesh.count = source.count;
      mesh.morphTexture = source.morphTexture;
      object = mesh;
    } else if (source instanceof T.SkinnedMesh) {
      const mesh = new T.SkinnedMesh(source.geometry);
      mesh.skeleton = source.skeleton;
      mesh.bindMode = source.bindMode;
      mesh.bindMatrix.copy(source.bindMatrix);
      mesh.bindMatrixInverse.copy(source.bindMatrixInverse);
      object = mesh;
    } else if (source instanceof T.Points) object = new T.Points(source.geometry);
    else if (source instanceof T.LineSegments) object = new T.LineSegments(source.geometry);
    else if (source instanceof T.LineLoop) object = new T.LineLoop(source.geometry);
    else if (source instanceof T.Line) object = new T.Line(source.geometry);
    else object = new T.Mesh(source.geometry);
    object.matrixAutoUpdate = false;
    object.frustumCulled = false;
    object.castShadow = object.receiveShadow = false;
    return object;
  }
  function sync(mode: DebugMode) {
    excluded.clear();
    for (const object of scene.userData.studioBackdrop ?? []) excluded.add(object);
    scene.updateMatrixWorld(true);
    for (const { object } of proxies.values()) object.visible = false;
    scene.traverseVisible(node => {
      if (!(node instanceof T.Mesh || node instanceof T.Points || node instanceof T.Line) ||
          excluded.has(node) || node.userData.studioReferenceImage || node.userData.displayOnlySky || !node.layers.test(camera.layers) ||
          node instanceof T.BatchedMesh || !node.geometry?.attributes.position) return;
      if (mode === "normals" && !(node instanceof T.Mesh) &&
          !node.geometry.hasAttribute("normal") && !node.geometry.hasAttribute("atlasFace")) return;
      let entry = proxies.get(node);
      if (!entry) {
        entry = { source: node, object: createProxy(node) };
        proxies.set(node, entry);
        proxyScene.add(entry.object);
      }
      const proxy = entry.object;
      proxy.geometry = node.geometry;
      proxy.material = Array.isArray(node.material)
        ? node.material.map(m => materialFor(mode, m, node))
        : materialFor(mode, node.material, node);
      proxy.matrix.copy(node.matrixWorld);
      proxy.matrixWorldNeedsUpdate = true;
      proxy.layers.mask = node.layers.mask;
      proxy.visible = true;
      proxy.renderOrder = node.renderOrder;
      if (proxy instanceof T.InstancedMesh && node instanceof T.InstancedMesh) {
        proxy.count = node.count;
        proxy.instanceMatrix = node.instanceMatrix;
        proxy.morphTexture = node.morphTexture;
      }
      if (proxy instanceof T.SkinnedMesh && node instanceof T.SkinnedMesh) {
        proxy.bindMatrix.copy(node.bindMatrix);
        proxy.bindMatrixInverse.copy(node.bindMatrixInverse);
        proxy.skeleton = node.skeleton;
      }
      if (node.morphTargetInfluences) proxy.morphTargetInfluences = node.morphTargetInfluences;
    });
    // Animated/streamed subjects can be removed between frames.
    for (const [source, entry] of proxies) if (!entry.object.visible) {
      proxyScene.remove(entry.object); proxies.delete(source);
    }
  }
  return {
    draw(mode: DebugMode, buffers?: DiagnosticBuffers) {
      if (mode === "normal") return false;
      const texture = mode === "scene-color" ? buffers?.color : mode === "bloom" ? buffers?.bloom : mode === "depth" ? buffers?.depth : undefined;
      if (!texture && !surfaceModes.has(mode)) return false;
      const previousTarget = renderer.getRenderTarget();
      const previousFace = renderer.getActiveCubeFace(), previousMip = renderer.getActiveMipmapLevel();
      renderer.getViewport(viewport); renderer.getScissor(scissor); renderer.getClearColor(color);
      const scissorTest = renderer.getScissorTest(), clearAlpha = renderer.getClearAlpha();
      const autoClear = renderer.autoClear, shadow = renderer.shadowMap.enabled;
      try {
        renderer.getDrawingBufferSize(size);
        // Bound auxiliary fill cost on high-DPI devices; retain the viewport aspect.
        const scale = Math.min(1, 1280 / Math.max(size.x, size.y));
        const w = Math.max(1, Math.round(size.x * scale)), h = Math.max(1, Math.round(size.y * scale));
        renderer.shadowMap.enabled = false;
        renderer.setScissorTest(false);
        renderer.autoClear = true;
        if (texture) {
          output.uniforms.source.value = texture;
        } else {
          target.setSize(w, h);
          sync(mode);
          renderer.setRenderTarget(target);
          renderer.setClearColor(mode === "overdraw" || mode === "depth" ? 0x000000 : 0x101820, 1);
          renderer.clear(true, true, true);
          renderer.render(proxyScene, camera);
          output.uniforms.source.value = mode === "depth" ? target.depthTexture : target.texture;
        }
        const encode = mode === "bloom" || (mode === "scene-color" && !buffers?.displayEncoded);
        output.uniforms.mode.value = mode === "overdraw" ? 1 : mode === "depth" ? 2 : encode ? 3 : 0;
        output.uniforms.near.value = camera.near; output.uniforms.far.value = camera.far;
        // Decode with the real clipping planes. Map the orbit subject near
        // mid-gray even if the studio's far plane is hundreds of units away.
        if (mode === "depth") {
          const range = focus ? 2 * camera.position.distanceTo(focus) : camera.far;
          output.uniforms.displayFar.value = range > camera.near ? Math.min(range, camera.far) : camera.far;
        }
        renderer.setRenderTarget(null);
        renderer.setClearColor(0x000000, 1);
        quad.render(renderer);
        renderer.domElement.dataset.diagnosticResolution = texture ? "source" : w + "x" + h;
        return true;
      } finally {
        renderer.setRenderTarget(previousTarget, previousFace, previousMip);
        renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
        renderer.setClearColor(color, clearAlpha);
        renderer.autoClear = autoClear; renderer.shadowMap.enabled = shadow;
      }
    },
    dispose() {
      proxies.clear(); proxyScene.clear();
      for (const m of materials.values()) m.dispose();
      materials.clear(); quad.dispose(); output.dispose(); target.depthTexture?.dispose(); target.dispose();
      delete renderer.domElement.dataset.diagnosticResolution;
    },
  };
}
