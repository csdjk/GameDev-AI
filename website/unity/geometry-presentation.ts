import * as T from "three";
import { styleSurfaceCloud } from "./surface-cloud";

/** Presentation for the three animated primitive studies; uniforms remain editable. */
export function styleGeometryPrimitive(material: T.ShaderMaterial, kind: string, standaloneCloud = false) {
  const points = kind === "GeometryShader1";
  const edges = kind === "GeometryShader2";
  const faces = kind === "GeometryShader3";
  const tint = points ? [.30, .88, .96, 1] : edges ? [.67, .58, 1, 1] : [1, .68, .34, 1];
  const color = material.uniforms._Color;
  if (color) {
    if (color.value?.fromArray) color.value.fromArray(tint);
    else if (color.value?.set) color.value.set(tint);
    else color.value = tint;
  }
  if (faces && material.uniforms._Power) material.uniforms._Power.value = .084;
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
  // Keep SV_Target0 so the existing Unity Gamma-to-linear output wrapper remains active.
  material.vertexShader = /* glsl */ `
    precision highp float;
    precision highp int;
    uniform mat4 modelViewMatrix, projectionMatrix;
    uniform mat3 normalMatrix;
    uniform vec2 geometryViewport;
    in vec3 position;
    ${faces ? "in vec3 atlasFace; in float atlasRandom; uniform float _Power;" : "in vec3 normal;"}
    out vec3 geometryNormal;
    out vec3 geometryView;
    ${faces ? "out vec3 geometryBarycentric; out float geometryFaceVariation;" : ""}
    void main() {
      vec3 p = position;
      ${faces ? "p += atlasFace * _Power * atlasRandom * (.12 + 1.4 * smoothstep(.65, 1.55, p.y));" : ""}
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
        alpha *= .035 + .52 * pow(facing, .65);
        float rim = pow(1. - facing, 2.);
        color = _Color.rgb * (.66 + .24 * facing) + vec3(.12, .14, .20) * rim;
      ` : `
        vec3 key = normalize(vec3(-.55, .8, .9));
        vec3 fill = normalize(vec3(.8, .25, -.45));
        float diffuse = .24 + .60 * max(dot(n, key), 0.) + .12 * max(dot(n, fill), 0.);
        float specular = pow(max(dot(n, normalize(key + v)), 0.), 38.);
        float rim = pow(1. - facing, 3.);
        color = _Color.rgb * diffuse * (.94 + .12 * geometryFaceVariation);
        color += vec3(.34, .35, .38) * specular + _Color.rgb * rim * .12;
        vec3 width = max(fwidth(geometryBarycentric), vec3(.0001));
        vec3 smoothEdge = smoothstep(vec3(0.), width * .95, geometryBarycentric);
        float edge = 1. - min(smoothEdge.x, min(smoothEdge.y, smoothEdge.z));
        color *= 1. - edge * .32;
      `}
      SV_Target0 = vec4(color, alpha);
    }
  `;
}
