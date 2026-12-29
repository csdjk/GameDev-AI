import * as T from "three";
import { fullPeriod, takeTime } from "./continuous";
import { createSequence } from "./sequence";
import { ease } from "./motion";
import { aboveLake, slope, lakePlane } from "./surface";
import type { Options } from "./torrent";

type Host = { renderer: T.WebGLRenderer; scene: T.Scene };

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
function studioWater(mesh: T.Mesh, mat: T.ShaderMaterial, vertical: number) {
  mat.vertexShader = mat.vertexShader.replace(lakePlane, `(world.y / ${vertical})`);
  if (!mat.transparent && mat.fragmentShader.includes("discard")) {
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
  mat.fragmentShader = `
    ${lighting}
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
      gl_FragColor.rgb = body + crest;
    }`;
}

// Bounce from the moving crests. Sample the actual surface instead of
// predicting it from the sword, which has already turned when the water lands.
function reflectedLight(mesh: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>) {
  const { widthSegments: across, heightSegments: rows } = mesh.geometry.parameters;
  const positions = mesh.geometry.attributes.position;
  const light = new T.PointLight(0x119aff, 0, 6.5, 2);
  const a = new T.Vector3(), b = new T.Vector3();
  mesh.parent!.add(light);
  return () => {
    light.intensity = 0;
    if (!mesh.visible) return;
    const i = Math.round(across * .34);
    a.fromBufferAttribute(positions, i);
    b.fromBufferAttribute(positions, i + rows * (across + 1));
    light.position.lerpVectors(a, b, .37).add(mesh.position);
    light.position.y += .52;
    const span = mesh.material.uniforms.span.value;
    light.intensity = 12.6 * ease(.07, 1.62, a.distanceTo(b)) * ease(.04, 1.23, span);
  };
}

export function createDemo({ renderer, scene }: Host) {
  const cut = createSequence(scene, false, true);
  // The first frame shows only the blade. Submit the hidden curls and their
  // cutout shadows with the final light rig and HDR target already bound.
  const before = scene.onBeforeRender;
  function prepare(...args: Parameters<T.Scene["onBeforeRender"]>) {
    scene.onBeforeRender = before;
    before.apply(scene, args);
    const [gl, , camera] = args;
    const shadows = new T.Group();
    cut.root.traverse((node) => {
      if (node instanceof T.Mesh && node.customDepthMaterial)
        shadows.add(new T.Mesh(node.geometry, node.customDepthMaterial));
    });
    gl.compile(scene, camera);
    gl.compile(shadows, camera, scene);
  }
  function dispose() {
    if (scene.onBeforeRender === prepare) scene.onBeforeRender = before;
    cut.root.traverse((node) => {
      if (node instanceof T.Mesh) node.customDepthMaterial?.dispose();
      if (node instanceof T.PointLight) node.dispose();
    });
    cut.dispose();
  }
  try {
    // Level the entire simulation in one rigid transform. Its signed distance
    // to the original raked plane is now world height, including landing rings.
    cut.root.rotation.x = -Math.atan(slope);
    const vertical = Math.cos(cut.root.rotation.x);
    cut.root.position.y = aboveLake(0, 0) * vertical;
    cut.root.traverse((object) => {
      if (!(object instanceof T.Mesh)) return;
      const mat = object.material;
      if (!(mat instanceof T.ShaderMaterial)) return;
      studioWater(object, mat, vertical);
    });
    cut.initTextures(renderer);
    scene.onBeforeRender = prepare;
  } catch (error) {
    dispose();
    throw error;
  }
  // Include the longest-lived spray at maximum speed in the clip volume.
  // Frame the two sweeps rather than pulling back to fit every stray drop.
  const motion = new T.Box3(new T.Vector3(-10, 0, -11), new T.Vector3(11.5, 9, 10));
  const framing = new T.Box3(new T.Vector3(-6.09, 0, -3.47), new T.Vector3(6.29, 4.46, 3.47));
  const bounce = cut.sweeps.map(reflectedLight);
  let rate = 1;
  return {
    layout: { kind: "floating" as const, motion, framing, supportY: 0 },
    studioBounds: new T.Box3(new T.Vector3(-7, 0, -6.5), new T.Vector3(7, 5, 6.5)),
    homeOffset: new T.Vector3(.056, .137, 1),
    timeline: {
      duration: fullPeriod,
      advance: (t: number, dt: number) => (t + dt * rate) % fullPeriod,
    },
    set(values: Partial<Options & { playRate: number }>) {
      cut.set(values);
      if (typeof values.playRate === "number" && Number.isFinite(values.playRate))
        rate = T.MathUtils.clamp(values.playRate, .1, 2);
    },
    update(t: number) {
      cut.update(takeTime(t));
      for (const sample of bounce) sample();
    },
    dispose,
  };
}
