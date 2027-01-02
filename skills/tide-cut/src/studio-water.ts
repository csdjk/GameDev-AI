import * as T from "three";
import { lakePlane } from "./surface";

// The five folded surfaces share a view-space normal. Preserve their painted
// bands, then light the moving facets in the same space as the host's lights.
function studioLighting(material: T.ShaderMaterial) {
  material.lights = true;
  Object.assign(material.uniforms, T.UniformsUtils.clone(T.UniformsLib.lights));
  return `
    #include <common>
    #include <lights_pars_begin>
    void lightWave(vec3 normalVS) {
      vec3 n = normalVS * inversesqrt(max(dot(normalVS,normalVS), 1.e-7));
      if (n.z < 0.) n = -n;
      vec3 wash = vec3(.59);
      vec3 sparkle = vec3(0.);
      #if NUM_HEMI_LIGHTS > 0
        for(int i=0; i<NUM_HEMI_LIGHTS; i++)
          wash += .23 * getHemisphereLightIrradiance(hemisphereLights[i], n);
      #endif
      #if NUM_DIR_LIGHTS > 0
        for(int i=0; i<NUM_DIR_LIGHTS; i++) {
          vec3 l = directionalLights[i].direction;
          vec3 light = directionalLights[i].color;
          wash += light * (.045 + .21 * max(0., dot(n,l)));
          float glint = max(0., reflect(-l,n).z);
          sparkle += light * (.26 * pow(glint, 64.) + .038 * pow(glint, 12.));
        }
      #endif
      gl_FragColor.rgb = gl_FragColor.rgb * wash + sparkle * gl_FragColor.a;
    }`;
}

// Bring the painted values into the studio's linear HDR range. The blue
// glints feed the host bloom, including in the reflected view.
export function studioWater(mesh: T.Mesh, mat: T.ShaderMaterial, vertical: number, shadows = true, clarity?: number) {
  mat.vertexShader = mat.vertexShader.replace(lakePlane, `(world.y / ${Number.isInteger(vertical) ? vertical.toFixed(1) : vertical})`);
  if (shadows && !mat.transparent && mat.fragmentShader.includes("discard")) {
    // VSM and PCF sample the depth attachment. Reuse the live cutouts from
    // the unlit wave so missing slivers and drained sheets let light through.
    mesh.customDepthMaterial = new T.ShaderMaterial({
      uniforms: { ...mat.uniforms },
      vertexShader: mat.vertexShader,
      fragmentShader: mat.fragmentShader,
      side: mat.side,
      colorWrite: false,
    });
  }
  const lighting = mat.userData.tideSurface ? studioLighting(mat) : "";
  if (mat.blending === T.CustomBlending) return;
  // A folded sheet is premultiplied. Transmit the studio through its thin
  // blue planes and keep the whitewater dense, even on the reverse cut.
  if (clarity !== undefined) {
    mat.transparent = mat.premultipliedAlpha = mat.forceSinglePass = true;
    mat.depthWrite = false;
    mat.defines.INK_WAVE = 1;
    mat.uniforms.clarity = { value: clarity };
  }
  mat.fragmentShader = `
    ${lighting}
    #ifdef INK_WAVE
      uniform float clarity;
    #endif
    #define main waterPass
    ${mat.fragmentShader}
    #undef main
    void main(){
      waterPass();
      ${lighting ? "lightWave(N);" : ""}
      vec3 c = max(gl_FragColor.rgb, vec3(0.));
      float glint = smoothstep(.64,.98,min(c.g,c.b));
      float white = smoothstep(.47,.95,c.r);
      vec3 ink = vec3(.005,.024,.056) * gl_FragColor.a;
      vec3 body = c * vec3(.52,.61,1.04) + ink;
      vec3 crest = c * glint * mix(vec3(.04,.28,.16), vec3(.61,1.02,.76),white);
      #ifdef INK_WAVE
        // Give the blue folds a little more optical depth. Compress their
        // peaks before the studio tone map so bright cyan stays chromatic.
        float dye = smoothstep(.035, .22, c.b - c.r) * (1. - white);
        float dense = smoothstep(.12, .58, max(body.r, min(body.g, body.b)));
        float transmission = mix(clarity, .99, max(dense, dye));
        vec3 blue = vec3(.045 * c.r, c.g * .49, c.b * 1.35);
        blue.b /= 1. + .58 * c.b;
        blue.g = min(blue.g, blue.b * .54);
        gl_FragColor = vec4(mix(body + crest, blue, dye), gl_FragColor.a) * transmission;
      #else
        gl_FragColor.rgb = body + crest;
      #endif
    }`;
}
