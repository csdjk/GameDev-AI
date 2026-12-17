import * as T from "three";
import { retainRendererResource } from "./resources";

// A renderer owns at most one idle capture. History, comparison and authored
// output are never shared. setSize invalidates incompatible GPU attachments.
function captureSlot() {
  let idle: T.WebGLRenderTarget | undefined;
  let retired = false;
  return {
    take() {
      const target = idle;
      idle = undefined;
      return target;
    },
    put(target: T.WebGLRenderTarget) {
      const bytes = target.texture.type === T.HalfFloatType ? 12 : 8;
      const cost = target.width * target.height * bytes * (1 + target.samples);
      if (retired || idle || cost > 64 * 1024 * 1024) target.dispose();
      else idle = target;
    },
    dispose() {
      retired = true;
      idle?.dispose();
      idle = undefined;
    },
  };
}

export function acquireCapture(
  renderer: T.WebGLRenderer,
  type: T.TextureDataType,
  reusable: boolean,
) {
  const stencil = !!renderer.getContext().getContextAttributes()?.stencil;
  const slot = reusable
    ? retainRendererResource(renderer, "studio-capture", captureSlot)
    : undefined;
  let target = slot?.resource.take();
  if (
    target &&
    (target.texture.type !== type || target.stencilBuffer !== stencil)
  ) {
    target.dispose();
    target = undefined;
  }
  if (!target) {
    const depthTexture = stencil
      ? new T.DepthTexture(
          1,
          1,
          T.UnsignedInt248Type,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          T.DepthStencilFormat,
        )
      : new T.DepthTexture(1, 1, T.UnsignedIntType);
    target = new T.WebGLRenderTarget(1, 1, {
      type,
      depthTexture,
      depthBuffer: true,
      stencilBuffer: stencil,
      colorSpace: T.LinearSRGBColorSpace,
    });
    target.texture.name = "Studio scene color";
    depthTexture.name = "Studio scene depth";
  }
  const beauty = target;
  let released = false;
  return {
    beauty,
    depthTexture: beauty.depthTexture!,
    release() {
      if (released) return;
      released = true;
      if (!slot) beauty.dispose();
      else {
        slot.resource.put(beauty);
        slot.release();
      }
    },
  };
}
