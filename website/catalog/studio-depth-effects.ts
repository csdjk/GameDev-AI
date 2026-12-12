import * as T from "three";

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D colorMap, depthMap;
  uniform vec2 resolution, clipPlanes;
  uniform mat4 previousFromCurrent;
  uniform float aperture, focusDistance, shutter;

  float eyeDepth(float z) {
    float n = clipPlanes.x, f = clipPlanes.y;
    return n * f / max(f - z * (f - n), n);
  }

  void main() {
    float depth = texture2D(depthMap, vUv).r;
    float z = eyeDepth(depth);
    vec2 velocity = vec2(0.);
    if (shutter > 0.) {
      vec4 last = previousFromCurrent * vec4(vUv * 2. - 1., depth * 2. - 1., 1.);
      if (last.w > .0001) {
        velocity = (last.xy / last.w * .5 + .5 - vUv) * shutter;
        velocity *= min(1., .06 / max(length(velocity), .00001));
      }
    }
    float radius = 0.;
    if (aperture > 0.) {
      float focus = focusDistance;
      if (focus <= 0.) {
        float center = texture2D(depthMap, vec2(.5)).r;
        focus = center < .99999 ? eyeDepth(center) : min(clipPlanes.y, 8.);
      }
      radius = clamp(abs(z - focus) / max(z, .001), 0., 1.) * aperture * resolution.y * .027;
    }
    vec3 sum = texture2D(colorMap, vUv).rgb;
    float total = 1.;
    if (radius > .35 || length(velocity * resolution) > .35) {
      const int taps = 16;
      for (int i = 0; i < taps; i++) {
        float t = (float(i) + .5) / float(taps);
        float angle = float(i) * 2.3999632;
        vec2 disk = vec2(cos(angle), sin(angle)) * sqrt(t);
        vec2 uv = clamp(vUv + disk * radius / resolution + t * velocity, 0., 1.);
        float sampleZ = eyeDepth(texture2D(depthMap, uv).r);
        // Limit background leakage across a nearer silhouette.
        float weight = 1. - smoothstep(.025, .22, (sampleZ - z) / max(.01, z));
        sum += texture2D(colorMap, uv).rgb * weight;
        total += weight;
      }
    }
    gl_FragColor = vec4(sum / total, 1.);
  }
`;

export function createDepthEffects(type: T.TextureDataType) {
  const uniforms = {
    colorMap: { value: null as T.Texture | null },
    depthMap: { value: null as T.DepthTexture | null },
    resolution: { value: new T.Vector2() },
    clipPlanes: { value: new T.Vector2() },
    previousFromCurrent: { value: new T.Matrix4() },
    aperture: { value: 0 },
    focusDistance: { value: 0 },
    shutter: { value: 0 },
  };
  const shader = new T.ShaderMaterial({
    uniforms,
    vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  let target: T.WebGLRenderTarget | undefined;
  const previousVP = new T.Matrix4(), currentVP = new T.Matrix4(), inverseVP = new T.Matrix4();
  let historyValid = false;
  return {
    controls: {
      dof: { initial: 0, apply(v: number) { uniforms.aperture.value = v; } },
      focusDistance: { initial: 0, apply(v: number) { uniforms.focusDistance.value = v; } },
      motionBlur: { initial: 0, apply(v: number) { uniforms.shutter.value = v; historyValid = false; } },
    },
    apply(color: T.Texture, depth: T.DepthTexture, camera: T.PerspectiveCamera, width: number, height: number,
        pass: (material: T.ShaderMaterial, output: T.WebGLRenderTarget) => void): T.Texture {
      if (!uniforms.aperture.value && !uniforms.shutter.value) return color;
      if (!target) {
        target = new T.WebGLRenderTarget(width, height, { type, depthBuffer: false });
        target.texture.colorSpace = T.LinearSRGBColorSpace;
        target.texture.name = "Studio depth of field and camera motion blur";
      } else if (target.width !== width || target.height !== height) {
        target.setSize(width, height);
        historyValid = false;
      }
      currentVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (historyValid) uniforms.previousFromCurrent.value.multiplyMatrices(previousVP, inverseVP.copy(currentVP).invert());
      else uniforms.previousFromCurrent.value.identity();
      uniforms.clipPlanes.value.set(camera.near, camera.far);
      uniforms.resolution.value.set(width, height);
      uniforms.colorMap.value = color;
      uniforms.depthMap.value = depth;
      pass(shader, target);
      previousVP.copy(currentVP);
      historyValid = true;
      return target.texture;
    },
    resetHistory() { historyValid = false; },
    dispose() { target?.dispose(); shader.dispose(); },
  };
}
