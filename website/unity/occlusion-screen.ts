import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Keep the opaque depth and stencil writes on the actual barrier. The inset
// and the illuminated edge are part of that draw, never a transparent overlay.
export function screenFinish(transposed = false) {
  const material = new T.MeshStandardMaterial({ color: 0x253449, roughness: .39, metalness: .41 });
  material.customProgramCacheKey = () => "occlusion-screen-" + transposed;
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 panelUV;\n" + shader.vertexShader.replace(
      "#include <uv_vertex>", "#include <uv_vertex>\npanelUV = " + (transposed ? "uv.yx;" : "uv;"));
    shader.fragmentShader = "varying vec2 panelUV;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>", /* glsl */ `
      #include <emissivemap_fragment>
      vec2 inset = .5 - abs(panelUV - .5);
      float d = min(inset.x,inset.y);
      float aa = max(.0001,fwidth(d));
      float frame = 1. - smoothstep(.039-aa,.039+aa,d);
      float lip = 1. - smoothstep(.002,.002+aa,abs(d-.041));
      float trim = 1. - smoothstep(.003,.003+aa,abs(inset.y-.060));
      float tip = 1. - smoothstep(.095,.105,inset.x);
      float tick = 1. - smoothstep(.09,.19,abs(fract(panelUV.x*24.)-.5));
      float ticks = (1.-smoothstep(.003,.003+aa,abs(inset.y-.078)))*tick;
      float key = smoothstep(.12,.85,panelUV.y+.25*panelUV.x);
      diffuseColor.rgb *= .36+.47*key+1.2*frame;
      totalEmissiveRadiance += vec3(.08,.32,.53) * (.21*lip + (.28*ticks+trim*(.33+1.2*tip))
          * smoothstep(.045,.06,inset.x)) + vec3(.004,.013,.024)*key;
      `);
  };
  return material;
}

export function createCover(scene: T.Scene, moving: boolean) {
  const geometry = new RoundedBoxGeometry(1, 1, .105, 4, .036);
  const material = screenFinish();
  const wall = new T.Mesh(geometry, material);
  wall.name = "Occlusion reference";
  wall.userData.previewOccluder = true;
  wall.receiveShadow = true;
  scene.add(wall);
  let height = 1, offset = 0, scale = 1, time = 0;
  function position() {
    const swing = moving ? .29 * Math.sin(1.44*time + .37) : 0;
    wall.position.x = offset + height*(swing - .15);
    wall.scale.y = height * .54 * scale;
    wall.position.y = .50*wall.scale.y + .02*height;
  }
  return {
    moving,
    setHeight(value: number) { scale = value; position(); },
    setOffset(value: number) { offset = value; position(); },
    update(next: number) { if (moving) { time = next; position(); } },
    fit(bounds: T.Box3) {
      const size = bounds.getSize(new T.Vector3());
      height = Math.max(.1, size.y);
      wall.scale.set(Math.max(size.x*.74,height*.52),height,height*.65);
      wall.rotation.set(0,.22,-.052);
      wall.position.z = size.z*.5+.11*height;
      position();
    },
    dispose() { wall.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
