import * as T from "three";
import { createUnityShaderMaterial } from "../shaders";
import type { UnityMaterial } from "../../unity-assets/types";
import { CameraPasses } from "./renderer";
import {
  slider,
  numberValue,
  vectorValue,
  type UnityBehavior,
  type UnityBehaviorContext,
  type SerializedBehavior,
} from "./types";

export function installShadow(
  ctx: UnityBehaviorContext,
  entry: SerializedBehavior,
): UnityBehavior | null {
  const index = numberValue(entry, "shadowType", 0);
  const keyword = [
    "SHADOW_SIMPLE",
    "SHADOW_PCF",
    "SHADOW_PCF_POISSON_DISK",
    "SHADOW_PCSS",
    "SHADOW_ESM",
    "SHADOW_VSM",
  ][index];
  const source = "Assets/Scenes/Shadows/CustomShadowMap/ShadowReceiver.shader";
  const sourceMat = Array.from(ctx.materials?.values() || []).find(
    (m) => m.userData.unity?.shaderPath === source,
  );
  const owner = ctx.scene.getObjectByName(entry.node);
  if (!sourceMat || !owner) return null;
  const d = sourceMat.userData.unity as UnityMaterial,
    receivers: T.Mesh[] = [];
  ctx.scene.traverse((o) => {
    const m = o as T.Mesh;
    if (
      m.isMesh &&
      (Array.isArray(m.material) ? m.material : [m.material]).includes(
        sourceMat,
      )
    )
      receivers.push(m);
  });
  if (!receivers.length) return null;
  const exponential = ctx.galleryPreview && index === 4;
  const cam = exponential ? new T.OrthographicCamera(-5.5,5.5,5.5,-5.5,.45,13.5)
    : new T.OrthographicCamera(-10, 10, 10, -10, 0.3, 100),
    size = numberValue(entry, "resolution", 1024);
  cam.layers.mask = vectorValue(entry, "shadowLayers").m_Bits || 1;
  const rt = new T.WebGLRenderTarget(size, size),
    factor = 2 ** numberValue(entry, "downSample", 1);
  const a = new T.WebGLRenderTarget(size / factor, size / factor, {
      depthBuffer: false,
    }),
    b = a.clone();
  const map = index >= 4 ? a : rt,
    program = new CameraPasses(ctx, false, true);
  const copy = program.pass("return sampleInput(uv);");
  const gaussian = program.pass(
    "vec2 d=direction*texel;return .4026*sampleInput(uv)+.2442*(sampleInput(uv+d)+sampleInput(uv-d))+.0545*(sampleInput(uv+2.*d)+sampleInput(uv-2.*d));",
  );
  // Store exp(k*(z-1)) in RGBA8, and use the same shift at the receiver.
  // The source's zero exponent packs fract(1) for every single caster.
  // A bounded exponent keeps even the near plane above the last packed bit.
  const k = exponential ? 13.5 : numberValue(entry, "expConst", 0),
    creator = new T.ShaderMaterial({
      // ShadowMapCreator.shader uses Cull Front. A single-sided floor only receives the shadow.
      side: exponential ? T.DoubleSide : T.BackSide,
      uniforms: { coefficient: { value: k } },
      vertexShader:
        "void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        `uniform float coefficient;void main(){float z=gl_FragCoord.z;` +
        (index === 5
          ? "gl_FragColor=vec4(z,z*z,0.,1.);"
          : (exponential ? "z=min(exp((z-1.)*coefficient),.9999999);" : index === 4 ? "z=exp(z*coefficient);" : "") +
            "vec4 p=fract(z*vec4(1.,255.,65025.,16581375.));p-=p.yzww/255.;gl_FragColor=p;") +
        "}",
    });
  const originals = receivers.map((m) => m.material);
  let replacement: T.ShaderMaterial | undefined,
    disposed = false,
    debug = false;
  const vp = new T.Matrix4(),
    mirror = new T.Matrix4().makeScale(1, 1, -1);
  let azimuth = -23, softness = exponential ? 1.12 : numberValue(entry,"blurRadius",1);
  const center = new T.Vector3(2.81,0,-.21);
  const lamp = new T.Vector3();
  function positionLight() {
    const angle=T.MathUtils.degToRad(azimuth);
    return lamp.set(4.4*Math.cos(angle),4.15,4.4*Math.sin(angle));
  }
  const params: Record<string, number> = {
    _gShadowStrength: exponential ? .86 : numberValue(entry, "shadowStrength", 1),
    _gShadow_bias: numberValue(entry, "bias", 0.0001),
    _gFilterStride: numberValue(entry, "filterStride", 1),
    _gLightWidth: numberValue(entry, "lightWidth", 1),
    _gExpConst: k,
    _gLightLeakBias: numberValue(entry, "lightLeakBias", 0),
    _gVarianceBias: numberValue(entry, "varianceBias", 0),
  };
  void createUnityShaderMaterial(
    {
      ...d,
      keywords: [
        ...d.keywords.filter((v) => !v.startsWith("SHADOW_")),
        keyword,
      ],
    },
    ctx.textures,
  )
    .then((material) => {
      if (!material) return;
      if (disposed) {
        material.dispose();
        return;
      }
      if (exponential) {
        const compare = "u_xlat4 = u_xlat0.z * (-_gExpConst);";
        if (!material.fragmentShader.includes(compare)) {
          material.dispose();
          throw Error("Shadow receiver exponential pass changed");
        }
        material.vertexShader = material.vertexShader.replace(/void main\(\)\s*\{/, `
          out highp vec2 receiverPoint;
          void main() {
            receiverPoint=position.xz;`);
        material.fragmentShader = material.fragmentShader
          .replace("void main()", "in highp vec2 receiverPoint;\nvoid main()")
          .replace(compare, `
            vec3 uvz = u_xlat0.xyz;
            bool valid = all(greaterThan(uvz,vec3(.001))) && all(lessThan(uvz,vec3(.999)));
            u_xlat4 = (u_xlat0.z - 1.002) * (-_gExpConst);`)
          .replace("u_xlat0 = u_xlat0.xxxx * _Color;", `
            vec3 tileTint=mix(vec3(1.),_Color.rgb,_Color.a);
            u_xlat0 = u_xlat0.xxxx * vec4(tileTint,_Color.a);`)
          .replace("SV_Target0 = u_xlat0;", `
            vec2 cell=receiverPoint*1.2;
            vec2 edge=abs(fract(cell+.5)-.5)/max(fwidth(cell),vec2(.0001));
            float grout=1.-smoothstep(.0,1.3,min(edge.x,edge.y));
            vec2 p=receiverPoint-vec2(2.5,-.37);
            float pool=exp(-dot(p,p)*.14);
            float stone=.5+.5*sin(cell.x*14.+cell.y*7.+1.3*sin(cell.y*4.));
            vec3 slate=mix(vec3(.39,.48,.65),vec3(1.,.95,.88),pool);
            SV_Target0=vec4((valid ? u_xlat0.rgb : tileTint)*slate*(.94+.035*stone-.16*grout),u_xlat0.a);`);
      }
      replacement = material;
      material.userData.unity = d;
      // The inspector edits the archived material while the ESM variant renders it.
      if (sourceMat instanceof T.ShaderMaterial && sourceMat.uniforms._Color)
        material.uniforms._Color = sourceMat.uniforms._Color;
      for (const [name, value] of Object.entries(params))
        if (material.uniforms[name]) material.uniforms[name].value = value;
      if (material.uniforms._gShadowMapTexture)
        material.uniforms._gShadowMapTexture.value = map.texture;
      if (material.uniforms._gShadowMapTexture_TexelSize)
        material.uniforms._gShadowMapTexture_TexelSize.value = [
          1 / map.width,
          1 / map.height,
          map.width,
          map.height,
        ];
      if (material.uniforms.hlslcc_mtx4x4_gWorldToShadow)
        material.uniforms.hlslcc_mtx4x4_gWorldToShadow.value = vp.elements;
      receivers.forEach((mesh, i) => {
        const old = originals[i];
        mesh.material = Array.isArray(old)
          ? old.map((m) => (m === sourceMat ? material : m))
          : material;
      });
      ctx.requestDraw?.();
    })
    .catch((error) => console.warn("Unity shadow variant", error));
  const white = new T.Color(0xffffff);
  return {
    implemented: [entry.script, source],
    studioShadow: exponential ? {type:T.PCFShadowMap, position:positionLight()} : undefined,
    controlsLabel: { en:"Light and shadow", zh:"光源与投影" },
    controls: exponential ? [
      slider("Light direction","光源方向",azimuth,-180,180,1,v=>{azimuth=v;}),
      slider("Shadow softness","阴影柔和度",softness,0,8,.05,v=>{softness=v;}),
      slider("Shadow strength","阴影强度",params._gShadowStrength,0,1,.01,v=>{
        params._gShadowStrength=v;
        if (replacement) replacement.uniforms._gShadowStrength.value=v;
      }),
    ] : undefined,
    outputs: ["Light camera shadow map"],
    setOutput(name) {
      debug = !!name;
    },
    render() {
      const { scene, renderer } = ctx,
        dest = renderer.getRenderTarget(),
        over = scene.overrideMaterial,
        bg = scene.background;
      if (exponential) {
        const rig = scene.userData.galleryStudioLights as {edited:boolean;lights:T.Light[]} | undefined;
        const key = rig?.lights.find(light=>light instanceof T.DirectionalLight);
        positionLight();
        if (key instanceof T.DirectionalLight && !rig?.edited) {
          key.position.copy(lamp).add(key.target.position);
          key.updateMatrixWorld();
        }
        cam.position.copy(lamp).add(center);
        cam.lookAt(center);
      } else {
        owner.getWorldPosition(cam.position);
        owner.getWorldQuaternion(cam.quaternion);
      }
      cam.updateMatrixWorld();
      vp.multiplyMatrices(
        cam.projectionMatrix,
        cam.matrixWorldInverse,
      ).multiply(mirror);
      // Store the actual receiver depth in empty texels. Blurring against
      // far-plane white would erase the hands and feet at the silhouette.
      const backdrops: T.Object3D[] = scene.userData.studioBackdrop ?? [];
      const hidden = exponential ? backdrops.filter(mesh=>mesh.visible) : [];
      try {
        for (const mesh of hidden) mesh.visible=false;
        scene.overrideMaterial = creator;
        scene.background = white;
        renderer.setRenderTarget(rt);
        renderer.render(scene, cam);
      } finally {
        for (const mesh of hidden) mesh.visible=true;
        scene.overrideMaterial = over;
        scene.background = bg;
      }
      if (index >= 4) {
        program.draw(copy, rt, a);
        const step = softness;
        for (let i = 0; i < numberValue(entry, "iteration", 1); i++) {
          program.uniforms.direction.value.set(0, step);
          program.draw(gaussian, a, b);
          program.uniforms.direction.value.set(step, 0);
          program.draw(gaussian, b, a);
        }
      }
      if (debug) program.draw(copy, map, dest);
      else {
        renderer.setRenderTarget(dest);
        renderer.render(scene, ctx.camera);
      }
    },
    dispose() {
      disposed = true;
      receivers.forEach((m, i) => (m.material = originals[i]));
      replacement?.dispose();
      creator.dispose();
      rt.dispose();
      a.dispose();
      b.dispose();
      program.dispose();
    },
  };
}
