import * as T from "three";
import type { Sunlight } from "./wardrobe";

// A small linear HDR panorama for the armor only. Three prefilters it for
// each roughness level. No scene capture, shared backdrop or per-frame bake.
function meadowProbe() {
  const width = 256, height = 128;
  const pixels = new Uint16Array(width * height * 4);
  const dir = new T.Vector3(), sun = new T.Vector3(.43,.195,-1).normalize();
  const horizon = new T.Color(.98,1.04,1.1), zenith = new T.Color(.16,.36,.66);
  const ground = new T.Color(.064,.092,.062), radiance = new T.Color();
  const half = T.DataUtils.toHalfFloat;
  for (let j=0; j<height; j++) {
    const lat = Math.PI * ((j+.5)/height-.5);
    for (let i=0; i<width; i++) {
      const lon = 2*Math.PI*((i+.5)/width-.5);
      dir.set(Math.cos(lon)*Math.cos(lat), Math.sin(lat), Math.sin(lon)*Math.cos(lat));
      radiance.copy(horizon).lerp(zenith, Math.max(0,dir.y))
        .lerp(ground, 1-T.MathUtils.smoothstep(dir.y,-.24,.035));
      const glow = 6*Math.pow(Math.max(0,dir.dot(sun)),54);
      const cloud = 2.9*Math.exp(-Math.pow((dir.y-.38-.14*Math.sin(3*lon))/.082,2));
      const k = (j*width+i)*4;
      pixels[k] = half(radiance.r+glow+cloud);
      pixels[k+1] = half(radiance.g+.82*glow+cloud);
      pixels[k+2] = half(radiance.b+.57*glow+cloud);
      pixels[k+3] = half(1);
    }
  }
  const probe = new T.DataTexture(pixels,width,height,T.RGBAFormat,T.HalfFloatType);
  probe.mapping = T.EquirectangularReflectionMapping;
  probe.colorSpace = T.LinearSRGBColorSpace;
  probe.magFilter = probe.minFilter = T.LinearFilter;
  probe.needsUpdate = true;
  return probe;
}

export async function quinnArmor(base: string | undefined, light: Sunlight,
  load: (url:string, color:boolean) => Promise<T.Texture>) {
  const env = meadowProbe();
  const textures: T.Texture[] = [env];
  const materials: T.MeshPhysicalMaterial[] = [];
  const dispose = () => {
    for (const map of textures) map.dispose();
    for (const material of materials) material.dispose();
  };
  async function input(url: string, color = false) {
    const texture = await load(url,color);
    textures.push(texture);
    return texture;
  }
  try {
    // The second slot includes the torso plates, not just the undersuit.
    // Public builds and their loading posters have no local texture maps.
    for (const [index, color] of [0xdbe4ed,0xd6d6d8].entries()) {
      const prefix = base + "T_Quinn_0" + (index+1) + "ID_";
      const mat = new T.MeshPhysicalMaterial({
        name: "Quinn / " + (index+1), color: base ? 0xffffff : color,
        metalness: 0, envMap: env, clearcoat: .25, clearcoatRoughness: .24,
      });
      materials.push(mat);
      mat.normalScale.setScalar(.84);
      // Dielectric in both slots. Read only smoothness (G) and AO (B)
      // from LearnURP's MSA texture; never bind its metallic channel.
      if (base) {
        mat.map = await input(prefix+"D.png",true);
        mat.normalMap = await input(prefix+"BN.png");
        mat.roughnessMap = await input(prefix+"MSA.png");
      }
      mat.onBeforeCompile = shader => {
        shader.uniforms.skyTint = light.solarTint;
        shader.uniforms.fireCenter = light.fireCenter;
        shader.uniforms.bladeLight = light.bladeLight;
        shader.uniforms.emberColor = light.emberColor;
        shader.uniforms.fireLight = light.fireLight;
        shader.fragmentShader = `
          uniform vec3 skyTint, emberColor;
          uniform vec4 fireCenter, bladeLight;
          uniform float fireLight;
        ` + shader.fragmentShader
          .replace("#include <roughnessmap_fragment>",`
            #ifdef USE_ROUGHNESSMAP
              vec2 smoothAO = texture2D(roughnessMap,vRoughnessMapUv).gb;
            #else
              vec2 smoothAO = vec2(${index===0 ? ".55" : ".36"},1.);
            #endif
            float roughnessFactor = clamp(1.-smoothAO.x*1.2,.18,.97);
            float panel = smoothstep(.26,.7,diffuseColor.r);
            float cavity = clamp(1.-.85*(1.-smoothAO.y),.05,1.);
          `)
          .replace("#include <lights_physical_fragment>", `
            #include <lights_physical_fragment>
            material.clearcoat *= panel;
          `)
          .replace("#include <aomap_fragment>",`
            reflectedLight.indirectDiffuse *= cavity;
            reflectedLight.indirectSpecular *= cavity * mix(vec3(1.),skyTint,.28);
            clearcoatSpecularIndirect *= cavity;
          `)
          .replace("#include <opaque_fragment>",`
            vec3 worldP = cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
            vec3 emberN = inverseTransformDirection(normal,viewMatrix);
            vec3 fireDelta = fireCenter.xyz-worldP;
            vec3 arcDelta = bladeLight.xzy-worldP;
            float bounce = fireCenter.w*fireLight*(.28+max(0.,dot(emberN,fireDelta)))/(.56+dot(fireDelta,fireDelta));
            bounce += bladeLight.w*(.08+.82*max(0.,dot(emberN,arcDelta)))/(.31+dot(arcDelta,arcDelta));
            outgoingLight += emberColor*bounce*(diffuseColor.rgb+.12);
            outgoingLight *= exp2(-.1);
            float peak = max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
            outgoingLight /= 1.+.17*max(0.,peak-1.6);
            #include <opaque_fragment>
          `);
      };
      mat.customProgramCacheKey = () => base ? "quinn-msa" : "quinn-slot-"+index;
      mat.onBeforeRender = () => {
        const {x,y} = light.daylight.value;
        mat.envMapIntensity = .68 * (.76*y+.24*x);
        mat.envMapRotation.y = Math.atan2(light.sun.value.x,-light.sun.value.z)-Math.atan(.43);
        mat.envMapRotation.x = Math.asin(light.sun.value.y)-.178;
      };
    }
    return {materials, dispose};
  } catch (error) { dispose(); throw error; }
}
