// Installed by Playwright before Three.js creates its WebGL2 context.
(() => {
  const glAPI = WebGL2RenderingContext.prototype;
  const textures = new WeakMap();
  const attachments = new WeakMap();
  const bloomShaders = new WeakSet();
  const bloomPrograms = new WeakSet();
  const sources = new WeakMap();
  let activeContext, sceneColor;

  function observe(name, after) {
    const original = glAPI[name];
    glAPI[name] = function (...args) {
      const result = original.apply(this, args);
      after(this, ...args);
      return result;
    };
  }

  function recordSize(gl, target, width, height) {
    if (target === gl.TEXTURE_2D) {
      const texture = gl.getParameter(gl.TEXTURE_BINDING_2D);
      if (texture) textures.set(texture, { width, height });
    }
  }
  observe("texStorage2D", (gl, target, levels, format, width, height) =>
    recordSize(gl, target, width, height));
  observe("texImage2D", (gl, target, level, format, width, height, ...rest) => {
    if (level === 0 && rest.length >= 4) recordSize(gl, target, width, height);
  });
  observe("framebufferTexture2D", (gl, target, attachment, textureTarget, texture) => {
    if (attachment !== gl.COLOR_ATTACHMENT0 || !texture) return;
    const binding = target === gl.READ_FRAMEBUFFER ? gl.READ_FRAMEBUFFER_BINDING : gl.DRAW_FRAMEBUFFER_BINDING;
    const framebuffer = gl.getParameter(binding);
    if (framebuffer) attachments.set(texture, framebuffer);
  });
  observe("shaderSource", (gl, shader, text) => {
    if (text.includes("uniform bool extractBright, displayInput;")) bloomShaders.add(shader);
  });
  observe("attachShader", (gl, program, shader) => {
    if (bloomShaders.has(shader)) bloomPrograms.add(program);
  });
  function findColorAttachment(gl) {
    const program = gl.getParameter(gl.CURRENT_PROGRAM);
    if (!bloomPrograms.has(program)) return;
    if (!sources.has(program)) sources.set(program, {
      source: gl.getUniformLocation(program, "source"),
      extract: gl.getUniformLocation(program, "extractBright"),
    });
    const { source, extract } = sources.get(program);
    // The same shader downsamples every level. Capture only its full-resolution HDR input.
    if (!source || !extract || !gl.getUniform(program, extract)) return;
    const active = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0 + gl.getUniform(program, source));
    sceneColor = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.activeTexture(active);
    activeContext = gl;
  }
  observe("drawArrays", findColorAttachment);
  observe("drawElements", findColorAttachment);

  window.measureStudioHDR = () => {
    const gl = activeContext;
    const framebuffer = attachments.get(sceneColor);
    const dimensions = textures.get(sceneColor);
    if (!gl || !framebuffer || !dimensions) throw Error("Missing studio HDR color attachment");
    const { width, height } = dimensions;
    const samples = new Float32Array(width * height * 4);
    const previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    try {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, samples);
      if (gl.getError() !== gl.NO_ERROR) throw Error("Floating-point framebuffer read failed");
    } finally {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
    }
    let invalidPixels = 0;
    let peak = 0;
    let above100 = 0;
    for (let i = 0; i < samples.length; i += 4) {
      const r = samples[i], g = samples[i + 1], b = samples[i + 2];
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        const brightest = Math.max(r, g, b);
        if (brightest > 100) above100++;
        peak = Math.max(peak, brightest);
      } else invalidPixels++;
    }
    return { width, height, invalidPixels, peak, fractionAbove100: above100 / (width * height) };
  };
})();
