import { slider } from "./types";
import * as THREE from "three";
import { bindUnityBuffer } from "../shaders-buffer";
import { distanceToSite } from "./distance-field";
import { particleFlow } from "./particle-flow";
import { CameraPasses } from "./renderer";
import type { UnityBehavior, UnityBehaviorContext } from "./types";

type Mode =
  | "First"
  | "Particle"
  | "Bitwise"
  | "TextureToSDF"
  | "JFA"
  | "EditorSDF"
  | "OutlineTools";
const files: Record<string, Mode> = {
  "Assets/Scenes/ComputeShader/First/FirstComputeShader.compute": "First",
  "Assets/Scenes/ComputeShader/Particle/ParticleCS.compute": "Particle",
  "Assets/Scenes/ComputeShader/Particle.compute": "Bitwise",
  "Assets/Scenes/SDF/TextureToSDF/TextureToSDF.compute": "TextureToSDF",
  "Assets/Scenes/SDF/JFA/JFAComputeShader.compute": "JFA",
  "Assets/LcL-Tools-Unity/Editor/SDFTools/SDFComputeShader.compute":
    "EditorSDF",
  "Assets/LcL-Tools-Unity/Editor/OutlineTools/OutlineTools.compute":
    "OutlineTools",
};
const scenes: Record<string, string> = {
  "Assets/Scenes/ComputeShader/First/FirstComputeShader.unity":
    "Assets/Scenes/ComputeShader/First/FirstComputeShader.compute",
  "Assets/Scenes/ComputeShader/Particle/Particle.unity":
    "Assets/Scenes/ComputeShader/Particle/ParticleCS.compute",
};

function bitwise() {
  const side = 1024,
    bytes = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      bytes[i] = x & y ? 255 : 0;
      bytes[i + 3] = 255;
    }
  const texture = new THREE.DataTexture(bytes, side, side);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Editable test input for standalone editor kernels, which have no authored scene.
function exampleMask(side: number, alternate = false, lobes = 5, radius = .28) {
  const mask = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const u = (x + 0.5) / side - 0.5,
        v = (y + 0.5) / side - 0.5,
        a = Math.atan2(v, u);
      mask[y * side + x] = Number(
        Math.hypot(u, v) < (alternate ? 0.27 : radius + 0.08 * Math.cos(lobes * a)),
      );
    }
  return mask;
}

// This reproduces the seed initialization, decreasing 8-neighbor jumps and nearest opposite site of JFA.
function jumpSites(mask: Uint8Array, n: number, inside: number) {
  let previous = new Int32Array(n * n),
    next = new Int32Array(n * n);
  for (let i = 0; i < previous.length; i++)
    previous[i] = mask[i] === inside ? i : -1;
  for (let jump = 2 ** (Math.ceil(Math.log2(n)) - 1); jump >= 1; jump >>= 1) {
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let winner = -1,
          best = Infinity;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const yy = THREE.MathUtils.clamp(y + dy * jump, 0, n - 1),
              xx = THREE.MathUtils.clamp(x + dx * jump, 0, n - 1);
            const k = previous[yy * n + xx];
            if (k < 0) continue;
            const d = (x - (k % n)) ** 2 + (y - Math.floor(k / n)) ** 2;
            if (d < best) {
              best = d;
              winner = k;
            }
          }
        next[y * n + x] = winner;
      }
    [previous, next] = [next, previous];
  }
  return previous;
}

function distanceField(mask: Uint8Array, size: number) {
  const toInside = distanceToSite(mask, size, size, 1);
  const toOutside = distanceToSite(mask, size, size, 0);
  for (let i = 0; i < mask.length; i++)
    toOutside[i] = mask[i] ? toOutside[i] : -toInside[i];
  return toOutside;
}

// Count the 255 accepted interpolation samples. The threshold changes sides at most once.
function thresholdCount(a: number, b: number) {
  const accepted = (j: number) => (a + ((b - a) * j) / 255) * 255 <= 127;
  const start = accepted(0);
  if (start === accepted(254)) return start ? 255 : 0;
  let lo = 1, hi = 254;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (accepted(mid) === start) lo = mid + 1;
    else hi = mid;
  }
  return start ? lo : 255 - lo;
}

type SampleMode = Exclude<Mode, "First" | "Bitwise" | "Particle">;
// The four fixed 128×128 examples can be revisited through related effects or browser history.
const samplePixels = new Map<SampleMode, Uint8Array<ArrayBuffer>>();

function generateSample(mode: SampleMode, n: number, lobes = 5, radius = .28) {
  const bytes = new Uint8Array(n * n * 4), mask = exampleMask(n, false, lobes, radius);
  const set = (i: number, r: number, g = r, b = r) => {
    bytes[i * 4] = Math.round(255 * THREE.MathUtils.clamp(r, 0, 1));
    bytes[i * 4 + 1] = Math.round(255 * THREE.MathUtils.clamp(g, 0, 1));
    bytes[i * 4 + 2] = Math.round(255 * THREE.MathUtils.clamp(b, 0, 1));
    bytes[i * 4 + 3] = 255;
  };
  if (mode === "OutlineTools") {
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        let gx = 0,
          gy = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx,
              yy = y + dy;
            const alpha =
              xx >= 0 && xx < n && yy >= 0 && yy < n ? mask[yy * n + xx] : 0;
            gx += (alpha * dx) / 2;
            gy += (alpha * dy) / 2;
          }
        const e = Math.min(1, Math.abs(gx) + Math.abs(gy)),
          t = THREE.MathUtils.smoothstep(y / n, 0, 1),
          a = mask[i] * (1 - e) + e;
        set(
          i,
          ((1 - e) * mask[i] + e * (1 - t)) * a,
          ((1 - e) * mask[i] + e * t) * a,
          (1 - e) * mask[i] * a,
        );
      }
  } else if (mode === "JFA") {
    const inside = jumpSites(mask, n, 1),
      outside = jumpSites(mask, n, 0);
    for (let i = 0; i < n * n; i++) {
      const k = mask[i] ? outside[i] : inside[i];
      set(i, ((k % n) + 0.5) / n, (Math.floor(k / n) + 0.5) / n, 0);
    }
  } else if (mode === "EditorSDF") {
    const shape = distanceField(mask, n),
      circle = distanceField(exampleMask(n, true), n);
    for (let i = 0; i < n * n; i++) {
      // Editor kernel classifies black as inside. Accumulate 255 thresholded interpolants between two SDFs.
      const a = 0.5 - 0.004 * shape[i],
        b = 0.5 - 0.004 * circle[i];
      set(i, thresholdCount(a, b) / 255);
    }
  } else {
    const halfRange = 16,
      // Any site beyond the original search square already saturates this 8-bit encoding.
      distance = distanceField(mask, n);
    for (let i = 0; i < n * n; i++)
      set(i, 0.5 + distance[i] / (halfRange * Math.SQRT2));
  }
  return bytes;
}

function kernelTexture(mode: Exclude<Mode, "Particle">) {
  if (mode === "First" || mode === "Bitwise") return bitwise();
  const size = 128;
  let pixels = samplePixels.get(mode);
  if (!pixels) {
    pixels = generateSample(mode, size);
    samplePixels.set(mode, pixels);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function particle(ctx: UnityBehaviorContext, path: string): UnityBehavior {
  const shells = 10, perShell = 1000, count = shells * perShell;
  let expansion = .3, lastTime = 0;
  const scaleAt = (time: number, shell: number) => expansion * (ctx.galleryPreview
    ? THREE.MathUtils.euclideanModulo(time + 1.6 - shell, shells)
    : Math.max(0, time - shell));
  const scales = { value: new Float32Array(shells) };
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const valid: number[] = [];
  const shellEnds: number[] = [];
  const sourceMaterial = Array.from(ctx.materials?.values() || []).find(
    (m) => (m as THREE.ShaderMaterial).uniforms?.atlasData_particleDataBuffer,
  ) as THREE.ShaderMaterial | undefined;
  const records = sourceMaterial ? new Float32Array(count * 7) : undefined;
  const directions = sourceMaterial ? undefined : new Float32Array(count * 3);
  for (let shell = 0; shell < shells; shell++) {
    const initial = scaleAt(0, shell);
    scales.value[shell] = initial;
    for (let j = 0; j < perShell; j++) {
      const i = shell * perShell + j, o = i * 3;
      const x = Math.sin(j), y = Math.sin(j * 1.2), z2 = 1 - x * x - y * y;
      if (records) records[i * 7 + 6] = 1;
      if (z2 < 0) continue; // An invalid HLSL square root emits no visible point.
      valid.push(i);
      const dx = Math.fround(x), dy = Math.fround(y), dz = Math.fround(Math.sqrt(z2));
      positions.set([dx * initial, dy * initial, dz * initial], o);
      colors.set([Math.max(0, x), Math.max(0, y), Math.cos(j) * 0.5 + 0.5], o);
      if (ctx.galleryPreview) {
        const warm = .5 + .5 * Math.sin(2.4 * j + shell * .29);
        const intensity = .46 + .54 * dz;
        colors.set([(.05+.95*warm)*intensity, (.82-.33*warm)*intensity, (1-.89*warm)*intensity],o);
      }
      directions?.set([dx, dy, dz], o);
      records?.set([dx, dy, -dz, colors[o], colors[o + 1], colors[o + 2], 1], i * 7);
    }
    shellEnds.push(valid.length);
  }
  // Share one index range and one buffer between sparks, suspended dust and glow.
  const geometry = ctx.galleryPreview && records ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  if (geometry instanceof THREE.InstancedBufferGeometry) geometry.instanceCount = 4;
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(valid);
  const pointSize = ctx.galleryPreview ? 4 : 1;
  const originalVertex = sourceMaterial?.vertexShader;
  let fallback: THREE.PointsMaterial | undefined;
  if (sourceMaterial && records) {
    // The gallery reads the unscaled direction even on a shell's first
    // frame. Its staggered particles apply the travel distance individually.
    bindUnityBuffer(sourceMaterial, "_particleDataBuffer", records, 7);
    sourceMaterial.uniforms.particleShellScale = scales;
    sourceMaterial.vertexShader = sourceMaterial.vertexShader.replace(/void main\(\)\s*\{/, `
      uniform float particleShellScale[${shells}];
      uint movingParticleWord(int row, int field) {
        uint word = atlasRead_particleDataBuffer(row, field);
        if (field >= 3 || row >= ${count}) return word;
        return floatBitsToUint(uintBitsToFloat(word) * particleShellScale[row / ${perShell}]);
      }
      ${ctx.galleryPreview ? "" : "#define atlasRead_particleDataBuffer movingParticleWord"}
      void main() {
        ${sourceMaterial.vertexShader.includes("gl_PointSize") ? "" : "gl_PointSize = " + pointSize + ".0;"}
    `);
    sourceMaterial.needsUpdate = true;
  } else {
    geometry.setAttribute("particleDirection", new THREE.BufferAttribute(directions!, 3));
    fallback = new THREE.PointsMaterial({ size: pointSize, sizeAttenuation: false, vertexColors: true });
    fallback.onBeforeCompile = shader => {
      shader.uniforms.particleShellScale = scales;
      shader.vertexShader = `uniform float particleShellScale[${shells}];\nattribute vec3 particleDirection;\n` +
        shader.vertexShader.replace("#include <begin_vertex>",
          `vec3 transformed = particleDirection * particleShellScale[gl_VertexID / ${perShell}];`);
    };
  }
  const points = new THREE.Points(geometry, sourceMaterial ?? fallback!);
  points.frustumCulled = false;
  points.name = "Unity UpdateParticle";
  ctx.scene.add(points);
  const flow = ctx.galleryPreview && sourceMaterial ? particleFlow(ctx, points, sourceMaterial, perShell, shells) : undefined;
  function update(time: number) {
    lastTime=time;
    for (let shell = 0; shell < shells; shell++)
      scales.value[shell] = scaleAt(time, shell);
    flow?.update(time,expansion*shells);
  }
  return {
    implemented: [path],
    controls: [
      slider("Active shells","粒子层数",shells,1,shells,1,v=>geometry.setDrawRange(0,shellEnds[Math.round(v)-1])),
      slider("Expansion rate","粒子扩散速率",expansion,.05,.5,.01,v=>{
        expansion=v;
        update(lastTime);
      }),
    ],
    update,
    resize: flow?.resize,
    reset: flow?.reset,
    dispose() {
      flow?.dispose();
      points.removeFromParent();
      geometry.dispose();
      fallback?.dispose();
      if (sourceMaterial && originalVertex !== undefined) {
        sourceMaterial.vertexShader = originalVertex;
        delete sourceMaterial.uniforms.particleShellScale;
        sourceMaterial.needsUpdate = true;
      }
    },
  };
}

export function installCompute(
  ctx: UnityBehaviorContext,
  path: string,
): UnityBehavior | null {
  const source = scenes[path] || path,
    mode = files[source];
  if (!mode) return null;
  const implemented = scenes[path]
    ? [source.replace(/\.compute$/, ".cs"), source]
    : [source];
  if (mode === "Particle") return { ...particle(ctx, source), implemented };
  const texture = kernelTexture(mode);
  let restoreScene: (() => void) | undefined;
  if (path in scenes && mode === "First") {
    let target: THREE.Mesh | undefined;
    ctx.scene.traverse((n) => {
      if (!target && (n as THREE.Mesh).isMesh) target = n as THREE.Mesh;
    });
    if (target) {
      const mesh = target,
        old = mesh.material,
        replacement = new THREE.MeshBasicMaterial({
          map: texture,
          side: THREE.DoubleSide,
        });
      mesh.material = replacement;
      restoreScene = () => {
        mesh.material = old;
        replacement.dispose();
      };
    }
  }
  const program = new CameraPasses(ctx);
  const outline = mode === "OutlineTools";
  const shape = new THREE.Vector3(.28, 5, .017);
  const rawKernel = { value: 0 }, bevel = {value:.93};
  const pass = program.pass(
    `vec2 p=(uv-vec2(.5)-imageView.xy)/imageView.z*viewport/min(viewport.x,viewport.y);
    ${outline ? `if(rawKernel < .5) {
      // Evaluate the same polar input at display resolution. Derivatives
      // convert the radial distance to screen coverage even at steep sides.
      float d = length(p) - shape.x - .08*cos(shape.y*atan(p.y,p.x + 1e-7));
      float px = 1./(min(viewport.x,viewport.y)*imageView.z);
      float gradient = clamp(length(vec2(dFdx(d),dFdy(d)))/px,1.,8.);
      d /= mix(1.,gradient,smoothstep(.01,.14,length(p)));
      float rim = 1.-smoothstep(shape.z-px,shape.z+px,abs(d));
      vec3 ink=mix(vec3(1.,.32,.035),vec3(.12,.91,.77),smoothstep(-.29,.29,p.y));
      vec2 normal=vec2(dFdx(d),dFdy(d));
      float light=dot(normal,vec2(-.54,.84))/max(.000001,length(normal));
      float crest=exp(-6.*abs(abs(d)/shape.z-.64));
      float highlight=pow(max(0.,light),5.);
      vec3 metal=ink*(.65+.38*light)+vec3(.78,.71,.42)*(crest*.47+highlight*.84);
      vec3 face=mix(vec3(.032,.087,.21),vec3(.075,.46,.52),smoothstep(-.37,.28,p.y));
      float inner=-d-shape.z;
      float border=1.-smoothstep(px,px*2.8,abs(inner-.016));
      face+=vec3(.39,.91,.84)*(.42*border+.26*exp(-abs(inner)*23.));
      face+=.067*smoothstep(-px,px,p.y-.066+.27*p.x);
      vec3 backdrop=mix(vec3(.005,.008,.028),vec3(.056,.128,.21),exp(-dot(p,p)*6.));
      backdrop*=1.-.58*exp(-max(d,.0)*22.);
      vec3 paper=mix(vec3(.95,.98,1.),face,bevel);
      return mix(mix(paper,backdrop,step(0.,d)),mix(ink,metal,bevel),rim);
    }` : ""}
    p+=.5; return (any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.))))?vec3(.025):texture2D(resultTexture,p).rgb;`,
    { resultTexture: { value: texture }, imageView: { value: ctx.imageView }, ...(outline ? {shape:{value:shape},rawKernel,bevel} : {}) },
    true,
  );
  const outputs =
    mode === "First"
      ? ["Dispatch texture", "Thread group IDs", "Local thread IDs"]
      : [];
  const diagnostic = program.pass(
    "vec2 p=(uv-vec2(.5)-imageView.xy)/imageView.z*viewport/min(viewport.x,viewport.y)+.5; if(any(lessThan(p,vec2(0.)))||any(greaterThanEqual(p,vec2(1.))))return vec3(.025); ivec2 xy=ivec2(p*vec2(128.,8.));int group=xy.x/8,localIndex=xy.y*8+xy.x%8,index=group*64+localIndex;if(index>=1000)return vec3(0.);return viewMode<1.5?vec3(float(group)/15.,0.,float(localIndex)/63.):vec3(float(xy.x%8)/7.,float(xy.y)/7.,float(index)/999.);",
    { viewMode: { value: 1 }, imageView: { value: ctx.imageView } },
  );
  let selected = -1;
  let lobes = 5, radius = .28, dirty = false;
  const configurable = mode !== "First" && mode !== "Bitwise";
  return {
    implemented,
    controls: configurable ? [
      slider("Input radius","输入图形半径",radius,.15,.4,.01,v=>{shape.x=radius=v;dirty=true;}),
      slider("Lobes","花瓣数量",lobes,3,12,1,v=>{shape.y=lobes=Math.round(v);dirty=true;}),
      ...(outline ? [
        slider("Outline width","描边宽度",shape.z,.003,.035,.001,v=>{shape.z=v;}),
        slider("Enamel relief","珐琅浮雕",bevel.value,0,1,.01,v=>{bevel.value=v;}),
        slider("Original 128 px kernel","查看原始 128 像素采样",0,0,1,1,v=>{rawKernel.value=v;}),
      ] : []),
    ] : undefined,
    outputs,
    flatOutput: () => !restoreScene || selected >= 0,
    setOutput(name) {
      selected = outputs.indexOf(name || "");
    },
    render() {
      if (dirty && configurable) {
        // Do not mutate the shared default pixel cache. Coalesce drag events.
        texture.image.data = generateSample(mode, 128, lobes, radius);
        texture.needsUpdate = true;
        dirty = false;
      }
      if (restoreScene && selected < 0) {
        ctx.renderer.render(ctx.scene, ctx.camera);
        return;
      }
      diagnostic.uniforms.viewMode.value = selected;
      program.draw(
        selected > 0 ? diagnostic : pass,
        program.original,
        ctx.renderer.getRenderTarget(),
      );
    },
    resize() {
      program.resize();
    },
    dispose() {
      restoreScene?.();
      texture.dispose();
      program.dispose();
    },
  };
}
