import * as T from "three";
import { emberPalette } from "./dissolve-surface";
import { styleSurfaceCloud } from "./surface-cloud";
import { slider } from "./behaviors/types";
import type { Edit } from "./material-inputs";

// UV seams and hard edges can split one vertex into several. Cache those
// groups per rig and average only the hull normals, after skinning.
function outlineNormals(geometry:T.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal") as T.BufferAttribute;
  const groups = new Map<string, number[]>();
  for (let i=0; i<position.count; i++) {
    const key = position.getX(i) + "," + position.getY(i) + "," + position.getZ(i);
    const group = groups.get(key);
    if (group) group.push(i);
    else groups.set(key, [i]);
  }
  const seams = [...groups.values()].filter(group => group.length > 1);
  const smooth = normal.clone().setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("outlineNormal", smooth);
  const sum = new T.Vector3(), n = new T.Vector3();
  let version = -1;
  return () => {
    if (version === normal.version) return;
    version = normal.version;
    smooth.array.set(normal.array);
    for (const seam of seams) {
      sum.set(0,0,0);
      for (const i of seam) sum.add(n.fromBufferAttribute(normal,i));
      if (sum.lengthSq() < 1e-8) continue;
      sum.normalize();
      for (const i of seam) smooth.setXYZ(i,sum.x,sum.y,sum.z);
    }
    smooth.needsUpdate = true;
  };
}

export function dissolveOutline(geometry:T.BufferGeometry, surface:T.ShaderMaterial) {
  const width = {value:1.6}, color = new T.Color(0x282832);
  const size = new T.Vector2();
  const material = new T.ShaderMaterial({
    side:T.BackSide, toneMapped:false,
    uniforms:{ ...surface.uniforms, outlineWidth:width, outlineColor:{value:color}, viewportSize:{value:size} },
    vertexShader: /* glsl */ `
      attribute vec3 outlineNormal;
      uniform vec2 viewportSize;
      uniform float outlineWidth;
      uniform vec4 _NoiseTex_ST;
      varying vec3 localPosition;
      varying vec2 noiseUV;
      void main() {
        // Evaluate the cut on the unexpanded surface, just like the Unity pass.
        localPosition = position * vec3(1.,1.,-1.);
        noiseUV = uv * _NoiseTex_ST.xy + _NoiseTex_ST.zw;
        vec4 view = modelViewMatrix * vec4(position,1.);
        vec3 n = normalize(normalMatrix * outlineNormal);
        // Convert pixels to view-space units at this depth. Keep the projected
        // normal short on face-on surfaces so fine creases don't turn inside out.
        float w = (projectionMatrix * view).w;
        float expansion = 2. * outlineWidth * w / (projectionMatrix[1][1] * viewportSize.y);
        // Push folded front-facing facets behind the base mesh.
        view.xyz += vec3(n.xy,-abs(n.z)) * expansion;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 outlineColor;
      uniform vec4 _StartPoint;
      uniform float _DistanceEffect, _MaxDistance, _Threshold;
      uniform sampler2D _NoiseTex;
      varying vec3 localPosition;
      varying vec2 noiseUV;
      void main() {
        float d = distance(localPosition, _StartPoint.xyz) / max(_MaxDistance,.0001);
        float noise = texture2D(_NoiseTex, noiseUV).r;
        if (mix(noise, min(d,1.), _DistanceEffect) < _Threshold) discard;
        gl_FragColor = vec4(outlineColor,1.);
        #include <colorspace_fragment>
      }`,
  });
  const hull = new T.Mesh(geometry, material);
  hull.name = "Quinn silhouette";
  hull.frustumCulled = false;
  hull.renderOrder = 2;
  material.onBeforeRender = renderer => { renderer.getSize(size); };
  let updateNormals: (()=>void) | undefined;
  const fields:Edit[] = [{
    label:"_OutlineWidth", value:width.value, min:0, max:6, step:.1,
    set(v) { this.value = width.value = v; hull.visible = v > 0 && !!updateNormals; },
  }, ...(["r","g","b"] as const).map((channel):Edit => ({
    label:"_OutlineColor."+channel, linearColor:true, value:color[channel], min:0, max:1, step:.001,
    set(v) { this.value = color[channel] = v; },
  }))];
  surface.userData.studyFields.push(...fields);
  return {
    hull,
    bind(quinn:boolean) {
      surface.uniforms.quinnCel.value = quinn;
      hull.visible = quinn && width.value > 0;
      updateNormals = quinn ? outlineNormals(geometry) : undefined;
    },
    update() { if (hull.visible) updateNormals?.(); },
    dispose() { material.dispose(); },
  };
}

// The indexed surface and the non-indexed sparks share the same skinned buffers.
// Distance behind the cut drives travel, so scrubbing and reversing retrace it.
export function dissolveSparks(geometry: T.BufferGeometry, surface: T.ShaderMaterial) {
  const viewport = new T.Vector4();
  const height = { value: 1 };
  const material = new T.ShaderMaterial({
    uniforms: { ...surface.uniforms, height },
    transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    vertexShader: /* glsl */ `
      ${emberPalette}
      uniform float emberTravel, emberAmount;
      uniform vec4 _StartPoint, _NoiseTex_ST;
      uniform sampler2D _NoiseTex, _RampTex;
      uniform float _DistanceEffect, _MaxDistance, _Threshold, _EdgeLength, height;
      varying float fade;
      varying vec3 ember;
      void main() {
        float d = length(position * vec3(1.,1.,-1.) - _StartPoint.xyz);
        float noise = texture2D(_NoiseTex, uv * _NoiseTex_ST.xy + _NoiseTex_ST.zw).r;
        float cut = mix(noise, min(d / max(_MaxDistance,.0001),1.), _DistanceEffect);
        vec3 seed = fract(float(gl_VertexID) * vec3(.618034,.754878,.56984));
        float age = (_Threshold - cut) / (.11 + .14 * seed.x);
        if (age <= 0. || age >= 1. || _Threshold >= 1. || seed.z >= emberAmount) {
          gl_Position = vec4(2.,2.,2.,1.);
          gl_PointSize = 1.;
          return;
        }
        float angle = 6.283185 * seed.y + age * 3.8;
        vec3 curl = vec3(cos(angle),.42*sin(angle+seed.x),sin(angle));
        vec3 wind = vec3(-.84 - .42*seed.y,.16 + .66*seed.x,.27*seed.z);
        vec3 p = position + emberTravel * age * (.21*normal + (.25+.26*age)*curl + age*wind);
        vec4 view = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * view;
        ember = burnColor(texture2D(_RampTex, vec2(.12 + .74 * age)).rgb);
        ember *= ember;
        fade = (1. - age) * smoothstep(0.,.09,age) * smoothstep(0.,.025,_EdgeLength)
          * (1. - smoothstep(.9,1.,_Threshold)) * smoothstep(0.,.08,p.y);
        #ifdef WIREFRAME_VIEW
          gl_PointSize = 1.;
        #else
          float size = .016 + .034 * seed.x * seed.x;
          gl_PointSize = clamp(size * .5 * height * projectionMatrix[1][1] / -view.z, 1., 24.);
        #endif
      }`,
    fragmentShader: /* glsl */ `
      varying float fade;
      varying vec3 ember;
      void main() {
        vec2 q = 2. * gl_PointCoord - 1.;
        float r = dot(q,q);
        float core = exp(-10. * r);
        vec3 fire = ember * (1.98 + 1.8*core);
        gl_FragColor = vec4(fire, fade * (core + .17 * max(0.,1.-r)));
      }`,
  });
  // Diagnostic views must use the same active vertices and trajectories.
  material.userData.previewDeformation = true;
  material.onBeforeRender = renderer => { height.value = renderer.getCurrentViewport(viewport).w; };
  const sparks = new T.Points(geometry, material);
  sparks.frustumCulled = false;
  sparks.renderOrder = 2;
  return sparks;
}

/** Presentation for the three animated primitive studies; uniforms remain editable. */
export function styleGeometryPrimitive(material: T.ShaderMaterial, kind: string, standaloneCloud = false) {
  const points = kind === "GeometryShader1";
  const edges = kind === "GeometryShader2";
  const faces = kind === "GeometryShader3";
  const tint = points ? [.30, .88, .96, 1] : edges ? [.41, .8, 1, 1] : [1, .69, .32, 1];
  const color = material.uniforms._Color;
  if (color) {
    if (color.value?.fromArray) color.value.fromArray(tint);
    else if (color.value?.set) color.value.set(tint);
    else color.value = tint;
  }
  if (faces && material.uniforms._Power) material.uniforms._Power.value = .135;
  const viewport = { value: new T.Vector2(1, 1) };
  material.uniforms.geometryViewport = viewport;
  const beforeRender = material.onBeforeRender;
  material.onBeforeRender = function (renderer, scene, camera, geometry, object, group) {
    beforeRender.call(this, renderer, scene, camera, geometry, object, group);
    renderer.getDrawingBufferSize(viewport.value);
  };
  material.side = T.FrontSide;
  material.transparent = points || edges;
  material.depthWrite = faces;
  material.depthTest = true;
  material.blending = T.NormalBlending;
  material.needsUpdate = true;
  if (points && standaloneCloud) return styleSurfaceCloud(material);
  const accent = material.uniforms.geometryAccent = {value: edges ? .46 : .49};
  material.uniforms._Time = {value:new Float32Array(4)};
  material.userData.studyFields = [edges
    ? slider("Scan intensity","扫描亮度",accent.value,0,1.5,.01,v=>accent.value=v)
    : slider("Fragment pulse","碎片起伏",accent.value,0,1,.01,v=>accent.value=v)];
  // Keep SV_Target0 so the existing Unity Gamma-to-linear output wrapper remains active.
  material.vertexShader = /* glsl */ `
    precision highp float;
    precision highp int;
    uniform mat4 modelViewMatrix, projectionMatrix;
    uniform mat3 normalMatrix;
    uniform vec2 geometryViewport;
    uniform float geometryAccent;
    uniform vec4 _Time;
    out float geometrySweep;
    in vec3 position;
    ${faces ? "in vec3 atlasFace; in float atlasRandom; uniform float _Power;" : "in vec3 normal;"}
    out vec3 geometryNormal;
    out vec3 geometryView;
    ${faces ? "out vec3 geometryBarycentric; out float geometryFaceVariation;" : ""}
    void main() {
      vec3 p = position;
      float h = p.y + p.x*.16;
      geometrySweep = .5+.5*cos(3.9*h - _Time.y*2.8 + 1.12);
      ${faces ? `
        float spread = 1. - geometryAccent*(.5+.5*cos(2.7*h - _Time.y*1.84 + atlasRandom));
        p += atlasFace * _Power * atlasRandom * spread * (.17 + 1.15 * smoothstep(.64, 1.55, h));` : ""}
      vec4 viewPosition = modelViewMatrix * vec4(p, 1.);
      geometryNormal = normalize(normalMatrix * ${faces ? "atlasFace" : "normal"});
      geometryView = -viewPosition.xyz;
      gl_Position = projectionMatrix * viewPosition;
      ${points ? `
        float diameter = .019 * .5 * projectionMatrix[1][1] * geometryViewport.y / max(.1, -viewPosition.z);
        gl_PointSize = clamp(diameter, 1.25, 5.);
      ` : ""}
      ${faces ? `
        int corner = gl_VertexID % 3;
        geometryBarycentric = corner == 0 ? vec3(1,0,0) : corner == 1 ? vec3(0,1,0) : vec3(0,0,1);
        geometryFaceVariation = atlasRandom;
      ` : ""}
    }
  `;
  material.fragmentShader = /* glsl */ `
    precision highp float;
    precision highp int;
    uniform vec4 _Color;
    uniform float geometryAccent;
    in float geometrySweep;
    in vec3 geometryNormal;
    in vec3 geometryView;
    ${faces ? "in vec3 geometryBarycentric; in float geometryFaceVariation;" : ""}
    out vec4 SV_Target0;
    void main() {
      vec3 n = normalize(geometryNormal);
      vec3 v = normalize(geometryView);
      float facing = max(dot(n, v), 0.);
      float alpha = _Color.a;
      vec3 color;
      ${points ? `
        float radius = length(gl_PointCoord - .5);
        if (radius > .5) discard;
        alpha *= 1. - smoothstep(.24, .50, radius);
        color = _Color.rgb * (.56 + .44 * pow(facing, .45));
      ` : edges ? `
        // Keep dense front and rear triangle edges legible without an opaque silhouette.
        float beam = geometryAccent*pow(geometrySweep, 24.);
        float rim = pow(1. - facing, 2.);
        alpha *= .07 + .48 * pow(facing, .65) + .18*beam;
        vec3 edge = mix(vec3(.84,.38,.88), vec3(.48,1.,1.), .5+.5*n.y);
        color = _Color.rgb * (edge + .66*rim + 1.75*beam);
      ` : `
        vec3 key = normalize(vec3(-.55, .8, .9));
        vec3 fill = normalize(vec3(.8, .25, -.45));
        float diffuse = .24 + .60 * max(dot(n, key), 0.) + .12 * max(dot(n, fill), 0.);
        float specular = pow(max(dot(n, normalize(key + v)), 0.), 38.);
        float rim = pow(1. - facing, 3.);
        vec3 alloy = mix(vec3(.59,.86,1.15), vec3(1.32,.94,.52), geometryFaceVariation);
        color = _Color.rgb * alloy * (diffuse + .11*geometrySweep);
        color += vec3(.66, .72, .81) * specular + vec3(.33,.55,.76)*rim;
        color += _Color.rgb * smoothstep(.83,.99,geometryFaceVariation)*.62;
        vec3 width = max(fwidth(geometryBarycentric), vec3(.0001));
        vec3 smoothEdge = smoothstep(vec3(0.), width * .95, geometryBarycentric);
        float edge = 1. - min(smoothEdge.x, min(smoothEdge.y, smoothEdge.z));
        color *= 1. - edge * .155;
      `}
      SV_Target0 = vec4(color, alpha);
    }
  `;
}
