import * as T from "three";
import type { Sunlight } from "./wardrobe";
import { quinnMaterial } from "./quinn-npr";
import { loadQuinnMaps } from "./quinn-maps";
import { trackQuinnMaterial } from "./quinn-style";

export async function quinnArmor(base: string | undefined, light: Sunlight,
  load: (url:string, color:boolean) => Promise<T.Texture>) {
  const textures = base ? await loadQuinnMaps(base, load) : undefined;
  const materials: T.MeshStandardMaterial[] = [];
  const dispose = () => {
    textures?.dispose();
    for (const material of materials) material.dispose();
  };
  try {
    // The second slot includes the torso plates, not just the undersuit.
    // Public builds and their loading posters have no local texture maps.
    for (let index = 0; index < 2; index++) {
      const mat = quinnMaterial({
        uniforms: {
          skyTint: light.solarTint, daylight: light.daylight, fireCenter: light.fireCenter,
          bladeLight: light.bladeLight, emberColor: light.emberColor, fireLight: light.fireLight,
        },
        declarations: `
          uniform vec3 skyTint, emberColor;
          uniform vec2 daylight;
          uniform vec4 fireCenter, bladeLight;
          uniform float fireLight;
        `,
        fragment: `
          outgoingLight *= mix(vec3(1.),skyTint,.28) * (.78 + .22*clamp(daylight.x+.5*daylight.y,0.,1.4));
          vec3 worldP = cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
          vec3 emberN = inverseTransformDirection(normal,viewMatrix);
          vec3 fireDelta = fireCenter.xyz-worldP;
          vec3 arcDelta = bladeLight.xzy-worldP;
          float bounce = fireCenter.w*fireLight*(.28+max(0.,dot(emberN,fireDelta)))/(.56+dot(fireDelta,fireDelta));
          bounce += bladeLight.w*(.08+.82*max(0.,dot(emberN,arcDelta)))/(.31+dot(arcDelta,arcDelta));
          // Keep the blade hue visible on white panels under filmic tonemapping.
          outgoingLight *= mix(vec3(1.),emberColor, .48 * clamp(bounce,0.,1.));
          outgoingLight += emberColor*bounce*(diffuseColor.rgb+.12);
          float peak = max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
          outgoingLight /= 1.+.17*max(0.,peak-1.6);
        `,
      });
      mat.name = "Quinn / " + (index+1);
      if (base) mat.color.setScalar(1);
      materials.push(mat);
      mat.normalScale.setScalar(.84);
      // Dielectric in both slots. Read only smoothness (G) and AO (B)
      // from LearnURP's MSA texture; never bind its metallic channel.
      if (textures) {
        Object.assign(mat, textures.maps[index]);
        trackQuinnMaterial(mat, true);
      }
    }
    return {materials, dispose};
  } catch (error) { dispose(); throw error; }
}
