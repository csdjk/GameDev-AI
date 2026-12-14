import * as T from "three";
import type { Edit } from "./material-inputs";
import { createUnityShaderMaterial } from "./shaders";
import type { Program } from "./index-types";
import type { UnityMaterial } from "../unity-assets/types";

export const isUvProgram = (name: string) =>
  ["MarkIlsands", "FixIlsandEdges", "FixIlsandEdges2", "PaintTest"].includes(
    name,
  );

function islands() {
  const size = 64,
    mask = new Uint8Array(size * size * 4),
    painted = new Uint8Array(mask.length);
  const uv: number[] = [],
    position: number[] = [],
    indices: number[] = [];
  const palette = [
    [38, 177, 191],
    [234, 149, 66],
    [181, 80, 91],
    [118, 160, 99],
    [86, 115, 183],
    [193, 115, 162],
  ];
  for (let i = 0; i < 6; i++) {
    const cx = 0.22 + (i % 2) * 0.51 + Math.sin(i * 5) * 0.027,
      cy = 0.18 + Math.floor(i / 2) * 0.32;
    const angle = ((i % 3) - 1) * 0.21,
      c = Math.cos(angle),
      s = Math.sin(angle);
    const halfW = 0.145 + (i % 3) * 0.015,
      halfH = 0.09;
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const u = cx + x * halfW * c - y * halfH * s,
        v = cy + x * halfW * s + y * halfH * c;
      uv.push(u, v);
      position.push(2 * u - 1, 2 * v - 1, 0);
    }
    const a = i * 4;
    indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5) / size - cx,
          dy = (y + 0.5) / size - cy;
        const sx = (c * dx + s * dy) / halfW,
          sy = (-s * dx + c * dy) / halfH;
        if (Math.abs(sx) > 1 || Math.abs(sy) > 1) continue;
        const offset = (y * size + x) * 4;
        mask.set([255, 0, 0, 255], offset);
        const stripe = Math.abs(Math.sin(6 * sx + 1.6 * sy)) < 0.38 ? 0.54 : 1;
        painted.set(
          [...palette[i].map((k) => Math.round(k * stripe)), 255],
          offset,
        );
      }
  }
  function data(bytes: Uint8Array) {
    const tex = new T.DataTexture(bytes, size, size);
    tex.minFilter = tex.magFilter = T.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  shape.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  return { shape, color: data(painted), mask: data(mask) };
}

// The two baker filters read neighbouring atlas texels. Run them in atlas UVs,
// then present the input beside the result using the same perspective transform.
function edgeFilter(
  color: T.DataTexture,
  mask: T.DataTexture,
  furthest: boolean,
) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      paddingScale: { value: 1 },
      paint: { value: color },
      islands: { value: mask },
      _BackgroundColor: { value: new T.Vector4(0, 0, 0, 0) },
    },
    vertexShader: `varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D paint,islands;uniform float paddingScale;uniform vec4 _BackgroundColor;varying vec2 vUv;
      void main(){
        vec3 result=texture2D(paint,vUv).rgb;
        ${
          furthest
            ? `if(distance(result,_BackgroundColor.rgb)<.001){
          float best=0.; result=_BackgroundColor.rgb;
          for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++){
            vec3 c=texture2D(paint,vUv+vec2(float(x),float(y))*paddingScale/64.).rgb;
            float distanceFromBackground=distance(c,_BackgroundColor.rgb);
            if(distanceFromBackground>best){result=c;best=distanceFromBackground;}
          }
        }`
            : `if(texture2D(islands,vUv).r<.2){
          vec3 sum=vec3(0.);float count=0.;
          for(int y=0;y<4;y++)for(int x=0;x<4;x++){
            vec2 q=vUv+(vec2(float(x),float(y))-1.5)*paddingScale/64.;
            if(texture2D(islands,q).r>=.1){sum+=texture2D(paint,q).rgb;count+=1.;}
          }
          if(count>0.)result=sum/count;
        }`
        }
        gl_FragColor=vec4(result,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export async function uvProgramSubject(
  renderer: T.WebGLRenderer,
  program: Program,
) {
  const atlas = islands();
  const maps = new Map<string, T.Texture>([
    ["uv-color", atlas.color],
    ["uv-mask", atlas.mask],
  ]);
  const names: [string, string][] = [
    ["_MainTex", "uv-color"],
    ["_IlsandMap", "uv-mask"],
  ];
  const source: Partial<UnityMaterial> = {
    shaderGuid: program.id,
    shaderPath: program.path,
    shader: program.shaderName,
    textures: names.map(([name, id]) => ({
      name,
      id,
      source: "",
      normal: false,
      sRGB: false,
      scale: [1, 1],
      offset: [0, 0],
    })),
  };
  const baked = program.name === "MarkIlsands" || program.name === "PaintTest";
  const material = baked
    ? await createUnityShaderMaterial(source, maps)
    : edgeFilter(atlas.color, atlas.mask, program.name === "FixIlsandEdges2");
  if (!material) throw new Error("Missing UV shader for " + program.name);
  material.side = T.DoubleSide;
  const plane = new T.PlaneGeometry(1.4, 1.4),
    displays: T.Material[] = [];
  const target = baked
    ? new T.WebGLRenderTarget(160, 160, { depthBuffer: false })
    : null;
  function panel(map: T.Texture) {
    const m = new T.MeshBasicMaterial({
      map,
      side: T.DoubleSide,
      toneMapped: false,
    });
    displays.push(m);
    return m;
  }
  const zh = document.documentElement.lang.startsWith("zh");
  const uvControls: Edit[] = [];
  let face: T.Material = material;
  if (target) {
    const scene = new T.Scene(),
      flat = new T.Mesh(atlas.shape, material);
    flat.frustumCulled = false;
    scene.add(flat);
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    const bake = (size: number) => {
      target.setSize(size, size);
      const old = renderer.getRenderTarget(),
        clear = renderer.getClearColor(new T.Color()),
        alpha = renderer.getClearAlpha();
      try {
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x0a0d12, 1);
        renderer.clear();
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(old);
        renderer.setClearColor(clear, alpha);
      }
    };
    bake(target.width);
    uvControls.push({
      label: zh ? "烘焙分辨率 (px)" : "Bake resolution (px)", value: target.width,
      min: 16, max: 512, step: 16, integer: true,
      set(next) { this.value = next; bake(next); },
    });
    face = panel(target.texture);
  } else {
    uvControls.push({
      label: zh ? "扩边采样间距" : "Padding spacing", value: 1,
      min: 0, max: 3, step: .05,
      set(next) { this.value = material.uniforms.paddingScale.value = next; },
    });
  }
  const subject = new T.Mesh(plane, face);
  subject.name = program.name;
  if (!baked) {
    const input = new T.Mesh(plane, panel(atlas.color));
    subject.position.x = 0.77;
    input.position.x = -1.54;
    subject.add(input);
  }
  return {
    subject,
    material,
    source: undefined,
    maps,
    image: false,
    generatedMaps: 2,
    uvControls,
    dispose() {
      plane.dispose();
      material.dispose();
      atlas.shape.dispose();
      atlas.color.dispose();
      atlas.mask.dispose();
      target?.dispose();
      displays.forEach((m) => m.dispose());
    },
  };
}
