import * as THREE from "three";
import type { UnityBehaviorContext } from "./types";
import { renderUnityDepth } from "../shaders-camera";

export type PassUniforms = Record<string, THREE.IUniform>;
export const sharedFragment = `
uniform sampler2D tInput;
uniform sampler2D tOriginal;
uniform sampler2D tDepth;
uniform vec2 texel;
uniform vec2 pointer;
uniform vec2 direction;
uniform vec2 viewport;
uniform mat4 inverseProjection;
uniform mat4 cameraWorld;
uniform float time;
uniform float cameraFar;
varying vec2 uvScreen;
float sourceLuma(vec3 rgb) { return dot(rgb, vec3(.2125,.7154,.0721)); }
vec3 sampleInput(vec2 uv) { return texture2D(tInput, uv).rgb; }
vec3 viewPosition(vec2 uv) {
  vec4 view = inverseProjection * vec4(uv * 2. - 1., texture2D(tDepth,uv).r * 2. - 1., 1.);
  return view.xyz / view.w;
}`;

// Original Gamma camera effects consume already-presented RGB. Use the renderer's
// display-target convention with RGBA8 storage so material tone mapping and
// encoded shader output match a direct draw to the canvas.
export function createUnityDisplayTarget(renderer: THREE.WebGLRenderer) {
  return Object.assign(new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.UnsignedByteType, internalFormat: "RGBA8", colorSpace: THREE.SRGBColorSpace,
    depthBuffer: true, stencilBuffer: !!renderer.getContext().getContextAttributes()?.stencil,
  }), { isXRRenderTarget: true });
}

export class CameraPasses {
  readonly original: THREE.WebGLRenderTarget;
  readonly uniforms: PassUniforms;
  readonly dimensions = new THREE.Vector2();
  private readonly targets: Array<{
    buffer: THREE.WebGLRenderTarget;
    ratio: number;
  }> = [];
  private readonly materials = new Set<THREE.ShaderMaterial>();
  private readonly stage = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly quad: THREE.Mesh;
  private displayCopy?: THREE.FramebufferTexture;
  private displayGeometry?: THREE.WebGLRenderTarget;

  constructor(
    readonly context: UnityBehaviorContext,
    depth = false,
    readonly gammaCapture = false,
  ) {
    this.original = this.buffer(1, true);
    if (depth)
      this.original.depthTexture = new THREE.DepthTexture(
        1,
        1,
        THREE.UnsignedIntType,
      );
    if (gammaCapture) {
      this.displayCopy = new THREE.FramebufferTexture(1, 1);
      this.displayCopy.minFilter = this.displayCopy.magFilter =
        THREE.LinearFilter;
    }
    this.uniforms = {
      tInput: { value: null },
      tOriginal: { value: this.displayCopy ?? this.original.texture },
      tDepth: { value: this.original.depthTexture || null },
      texel: { value: new THREE.Vector2(1, 1) },
      pointer: { value: new THREE.Vector2(0.5, 0.5) },
      direction: { value: new THREE.Vector2() },
      viewport: { value: this.dimensions },
      time: { value: 0 },
      cameraFar: { value: 1000 },
      inverseProjection: { value: context.camera.projectionMatrixInverse },
      cameraWorld: { value: context.camera.matrixWorld },
    };
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    this.quad = new THREE.Mesh(geometry, this.pass("return sampleInput(uv);"));
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    this.resize();
  }

  private originalCopy?: THREE.ShaderMaterial;
  drawOriginal = () => {
    this.originalCopy ??= this.pass("return sampleInput(uv);");
    this.draw(this.originalCopy, this.original, this.context.renderer.getRenderTarget());
  };

  enableStudioMSAA() {
    if (!this.context.galleryPreview || !this.gammaCapture) return;
    const display = createUnityDisplayTarget(this.context.renderer);
    display.texture.name = "Unity camera color before image effects";
    this.displayGeometry = display;
    this.targets.push({ buffer: display, ratio: 1 });
    display.setSize(this.dimensions.x, this.dimensions.y);
    this.context.scene.userData.studioGeometryTarget = display;
  }

  buffer(ratio = 1, depth = false) {
    const buffer = new THREE.WebGLRenderTarget(1, 1, {
      depthBuffer: depth,
      stencilBuffer: false,
      type: this.context.renderer.extensions.has("EXT_color_buffer_float")
        ? THREE.HalfFloatType
        : THREE.UnsignedByteType,
    });
    this.targets.push({ buffer, ratio });
    if (this.dimensions.x > 0)
      buffer.setSize(
        Math.max(1, Math.floor(this.dimensions.x / ratio)),
        Math.max(1, Math.floor(this.dimensions.y / ratio)),
      );
    return buffer;
  }

  pass(body: string, extra: PassUniforms = {}, final = false, helpers = "") {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, ...extra },
      vertexShader:
        "varying vec2 uvScreen; void main(){ uvScreen = position.xy * .5 + .5; gl_Position=vec4(position,1.); }",
      fragmentShader:
        sharedFragment +
        "\n" +
        Object.keys(extra)
          .map((name) => {
            const v = extra[name].value;
            const type = v?.isVector3
              ? "vec3"
              : v?.isVector2
                ? "vec2"
                : v?.isTexture
                  ? "sampler2D"
                  : "float";
            return "uniform " + type + " " + name + ";";
          })
          .join("\n") +
        "\n" +
        helpers +
        "\nvec3 process(vec2 uv){\n" +
        body +
        "\n}\nvoid main(){gl_FragColor=vec4(process(uvScreen),1.);\n" +
        (final && !this.gammaCapture
          ? "#include <tonemapping_fragment>\n#include <colorspace_fragment>\n"
          : "") +
        "}",
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: final,
    });
    this.materials.add(material);
    return material;
  }

  resize() {
    this.context.renderer.getDrawingBufferSize(this.dimensions);
    if (
      this.displayCopy &&
      (this.displayCopy.image.width !== this.dimensions.x ||
        this.displayCopy.image.height !== this.dimensions.y)
    ) {
      this.displayCopy.dispose();
      this.displayCopy.image.width = this.dimensions.x;
      this.displayCopy.image.height = this.dimensions.y;
      this.displayCopy.needsUpdate = true;
    }
    for (const { buffer, ratio } of this.targets) {
      buffer.setSize(
        Math.max(1, Math.floor(this.dimensions.x / ratio)),
        Math.max(1, Math.floor(this.dimensions.y / ratio)),
      );
    }
  }

  update(time: number) {
    this.uniforms.time.value = time;
    this.uniforms.cameraFar.value = (
      this.context.camera as THREE.PerspectiveCamera
    ).far;
  }

  capture() {
    const { renderer, scene, camera } = this.context;
    const previous = renderer.getRenderTarget();
    if (!this.displayCopy || this.original.depthTexture) {
      renderer.setRenderTarget(this.original);
      renderer.clear();
      if (this.original.depthTexture) renderUnityDepth(renderer, scene, camera);
      else renderer.render(scene, camera);
    }
    if (this.displayCopy) {
      // The source project runs its image effects on gamma-encoded camera pixels.
      // Capture the normal output so native Gamma shaders and conventional Three materials agree.
      const geometry = this.displayGeometry;
      if (geometry && geometry.samples > 0) {
        renderer.setRenderTarget(geometry);
        renderer.clear();
        renderer.render(scene, camera);
        this.uniforms.tOriginal.value = geometry.texture;
        renderer.setRenderTarget(previous);
      } else {
        renderer.setRenderTarget(previous);
        renderer.clear();
        renderer.render(scene, camera);
        renderer.copyFramebufferToTexture(this.displayCopy);
        this.uniforms.tOriginal.value = this.displayCopy;
      }
    }
    this.context.onCameraCapture?.(this.uniforms.tOriginal.value, this.original.depthTexture, this.gammaCapture);
    return previous;
  }

  draw(
    material: THREE.ShaderMaterial,
    input: THREE.WebGLRenderTarget,
    output: THREE.WebGLRenderTarget | null,
  ) {
    this.uniforms.tInput.value =
      input === this.original && this.displayCopy
        ? this.uniforms.tOriginal.value
        : input.texture;
    this.uniforms.texel.value.set(1 / input.width, 1 / input.height);
    this.quad.material = material;
    this.context.renderer.setRenderTarget(output);
    this.context.renderer.render(this.stage, this.camera);
  }

  dispose() {
    if (this.displayGeometry && this.context.scene.userData.studioGeometryTarget === this.displayGeometry)
      delete this.context.scene.userData.studioGeometryTarget;
    this.displayCopy?.dispose();
    this.quad.geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const { buffer } of this.targets) buffer.dispose();
  }
}
