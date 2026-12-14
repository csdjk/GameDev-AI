import * as T from "three";

// Three's PMREMGenerator always renders into half-float intermediate targets.
// On devices that can only sample the panorama, prefilter into linear RGBA8
// instead. The sharp level and all roughness levels are baked once per source.
function filterPanorama(renderer: T.WebGLRenderer, source: T.Texture) {
  const size = 128, maxLod = 5;
  const target = new T.WebGLCubeRenderTarget(size, {
    type: T.UnsignedByteType, colorSpace: T.LinearSRGBColorSpace,
    minFilter: T.LinearMipmapLinearFilter, generateMipmaps: false, depthBuffer: false,
  });
  target.texture.name = "RGBA8 environment: " + source.name;
  // Three reads the dimensions of GPU-only PMREM levels from these descriptors.
  const levels = Array.from({ length: maxLod + 1 }, (_, i) => ({ width: size >> i, height: size >> i }));
  Object.assign(target.texture, { isPMREMTexture: true, mipmaps: levels });
  const camera = new T.CubeCamera(1, 10, target);
  const geometry = new T.BoxGeometry(5, 5, 5);
  // A cosine-weighted disk broadens to a hemisphere at the diffuse level.
  const taps = Array.from({ length: 16 }, (_, i) => {
    const angle = i * 2.39996323;
    return new T.Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(Math.sqrt((i + .5) / 16));
  });
  const radius = { value: 0 };
  const material = new T.ShaderMaterial({
    name: "RGBA8 panorama filter", side: T.BackSide, depthTest: false, depthWrite: false,
    blending: T.NoBlending, toneMapped: false,
    uniforms: { panorama: { value: source }, taps: { value: taps }, radius },
    vertexShader: T.ShaderChunk.cube_vert,
    fragmentShader: /* glsl */ `
      #include <common>
      varying vec3 vWorldDirection;
      uniform sampler2D panorama;
      uniform vec2 taps[16];
      uniform float radius;
      void main() {
        vec3 n = normalize(vWorldDirection);
        if (radius == 0.) {
          gl_FragColor = textureLod(panorama, equirectUv(n), 0.);
          return;
        }
        vec3 axis = abs(n.y) < .99 ? vec3(0., 1., 0.) : vec3(1., 0., 0.);
        vec3 u = normalize(cross(axis, n)), v = cross(n, u);
        vec3 sum = vec3(0.);
        #pragma unroll_loop_start
        for (int i = 0; i < 16; i++) {
          {
            vec2 offset = taps[i] * radius;
            vec3 ray = n * sqrt(1. - dot(offset, offset)) + u * offset.x + v * offset.y;
            sum += textureLod(panorama, equirectUv(ray), 0.).rgb;
          }
        }
        #pragma unroll_loop_end
        gl_FragColor = vec4(sum / 16., 1.);
      }`,
  });
  const box = new T.Mesh(geometry, material);
  const oldTarget = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
  const xr = renderer.xr.enabled;
  try {
    for (const [lod, { width }] of levels.entries()) {
      // Inverse of Three's roughnessToMip mapping.
      const roughness = 1 - Math.sqrt(1 - lod / maxLod);
      radius.value = roughness * roughness;
      camera.activeMipmapLevel = lod;
      target.viewport.set(0, 0, width, width);
      camera.update(renderer, box);
    }
    return target;
  } catch (error) {
    target.dispose();
    throw error;
  } finally {
    renderer.xr.enabled = xr;
    renderer.setRenderTarget(oldTarget, face, level);
    geometry.dispose();
    material.dispose();
  }
}

export function prepareByteEnvironments(renderer: T.WebGLRenderer, scene: T.Scene) {
  const targets = new Map<T.Texture, T.WebGLCubeRenderTarget>();
  const originals = new Map<T.MeshStandardMaterial, T.Texture>();
  const { environment, background } = scene;
  function convert(source: T.Texture) {
    if (source.mapping !== T.EquirectangularReflectionMapping) return source;
    let target = targets.get(source);
    if (!target) {
      target = filterPanorama(renderer, source);
      targets.set(source, target);
    }
    return target.texture;
  }
  function dispose() {
    if (environment && scene.environment === targets.get(environment)?.texture) scene.environment = environment;
    if (background instanceof T.Texture && scene.background === targets.get(background)?.texture)
      scene.background = background;
    for (const [material, source] of originals)
      if (material.envMap === targets.get(source)?.texture) material.envMap = source;
    originals.clear();
    delete scene.userData.unityPanorama;
    for (const target of targets.values()) target.dispose();
    targets.clear();
  }
  try {
    if (environment?.mapping === T.EquirectangularReflectionMapping) {
      // Unity's translated shaders sample the original 2D map directly.
      scene.userData.unityPanorama = environment;
      scene.environment = convert(environment);
    }
    if (scene.background instanceof T.Texture) scene.background = convert(scene.background);
    scene.traverse(object => {
      if (!(object instanceof T.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material instanceof T.MeshStandardMaterial && material.envMap?.mapping === T.EquirectangularReflectionMapping) {
          originals.set(material, material.envMap);
          material.envMap = convert(material.envMap);
        }
      }
    });
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
