import * as T from "three";
import { mountPostImagePicker } from "../ui/post-image-picker";
import { postImages, selectedPostImage } from "./post-inputs";

export { usesNativePostReferenceImage } from "./preview-inputs";

/** Call before createStudio so the supplied image is not given a second photographic look. */
export function preparePostReferenceImage(scene: T.Scene) {
  scene.userData.studioReferenceImage = true;
}

/** A screen-fixed, aspect-preserving input shared by native, URP and authored Unity passes. */
export async function createPostReferenceImage(renderer: T.WebGLRenderer, scene: T.Scene) {
  preparePostReferenceImage(scene);
  async function load(source: string | File): Promise<T.Texture> {
    const local = typeof source !== "string";
    const url = local ? URL.createObjectURL(source) : source;
    let next: T.Texture | undefined;
    try {
      next = await new T.TextureLoader().loadAsync(url);
      const input = next.image as HTMLImageElement;
      const limit = Math.min(4096, renderer.capabilities.maxTextureSize);
      if (Math.max(input.width, input.height) > limit) {
        const scale = limit / Math.max(input.width, input.height);
        const bitmap = document.createElement("canvas");
        bitmap.width = Math.max(1, Math.round(input.width * scale));
        bitmap.height = Math.max(1, Math.round(input.height * scale));
        const ctx = bitmap.getContext("2d");
        if (!ctx) throw Error("Image resize unavailable");
        ctx.drawImage(input, 0, 0, bitmap.width, bitmap.height);
        next.dispose();
        next = new T.CanvasTexture(bitmap);
      }
      next.name = "Post-processing reference";
      next.colorSpace = T.SRGBColorSpace;
      next.minFilter = T.LinearFilter;
      next.magFilter = T.LinearFilter;
      next.generateMipmaps = false;
      return next;
    } catch (error) {
      next?.dispose();
      throw error;
    } finally { if (local) URL.revokeObjectURL(url); }
  }
  function aspectOf(texture: T.Texture) {
    const image = texture.image as { width: number; height: number };
    return image.width / image.height;
  }
  const requested = selectedPostImage();
  let initialId = requested.id;
  let texture: T.Texture;
  try { texture = await load(requested.url); }
  catch (error) {
    if (requested === postImages[0]) throw error;
    console.warn("Could not load reference image", requested.id, error);
    initialId = postImages[0].id;
    texture = await load(postImages[0].url);
    const url = new URL(location.href);
    url.searchParams.set("studio.referenceImage", initialId);
    history.replaceState(history.state, "", url);
  }
  let aspect = aspectOf(texture);
  const uvScale = new T.Vector2(1, 1);
  const focus = new T.Vector2(imageFocus(initialId), .5);
  function imageFocus(id: string) {
    return postImages.find(entry => entry.id === id)?.focusX ?? .5;
  }
  const material = new T.ShaderMaterial({
    uniforms: { source: { value: texture }, uvScale: { value: uvScale }, focus: { value: focus } },
    vertexShader: `
      varying vec2 imageUV;
      uniform vec2 uvScale, focus;
      void main() {
        imageUV = (uv - focus) * uvScale + focus;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform sampler2D source;
      varying vec2 imageUV;
      void main() {
        gl_FragColor = texture2D(source, imageUV);
        #include <colorspace_fragment>
      }`,
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending,
    toneMapped: false,
  });
  const geometry = new T.PlaneGeometry(2, 2);
  const image = new T.Mesh(geometry, material);
  image.name = "Post-processing reference image";
  image.frustumCulled = false;
  image.renderOrder = 10000;
  // The image is an input, never a selectable material/3D subject.
  image.userData.studioReferenceImage = true;
  image.raycast = () => {};
  const viewport = new T.Vector4();
  image.onBeforeRender = () => {
    renderer.getCurrentViewport(viewport);
    const viewAspect = viewport.z / Math.max(1, viewport.w);
    uvScale.set(Math.min(1, viewAspect / aspect), Math.min(1, aspect / viewAspect));
  };
  const visibility = scene.children.map(object => [object, object.visible] as const);
  for (const [object] of visibility) object.visible = false;
  const background = scene.background;
  scene.background = null;
  scene.add(image);
  const canvas = renderer.domElement;
  canvas.dataset.previewInput = "image";
  canvas.dataset.previewImageFit = "cover";
  canvas.dataset.previewImageAspect = String(aspect);
  canvas.dataset.previewImageId = initialId;
  let disposed = false, revision = 0;
  const removePicker = mountPostImagePicker(canvas, async (source, id) => {
    const ticket = ++revision;
    const next = await load(source);
    if (disposed || ticket !== revision) { next.dispose(); return false; }
    const previous = texture;
    texture = next;
    aspect = aspectOf(next);
    focus.x = imageFocus(id);
    material.uniforms.source.value = next;
    canvas.dataset.previewImageAspect = String(aspect);
    canvas.dataset.previewImageId = id;
    previous.dispose();
    return true;
  }, initialId, initialId !== requested.id);
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      ++revision;
      removePicker();
      image.removeFromParent();
      material.dispose();
      geometry.dispose();
      texture.dispose();
      for (const [object, visible] of visibility) object.visible = visible;
      scene.background = background;
      delete scene.userData.studioReferenceImage;
      delete canvas.dataset.previewInput;
      delete canvas.dataset.previewImageFit;
      delete canvas.dataset.previewImageAspect;
      delete canvas.dataset.previewImageId;
    },
  };
}
