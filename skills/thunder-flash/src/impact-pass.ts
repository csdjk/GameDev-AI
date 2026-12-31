import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { WebGLContext } from "../../../website/rendering/effect";
import { ease } from "../../tide-cut/src/motion";
import { HIT, LAUNCH, BRAKE } from "./pose";

// Sample the studio's linear scene before its AA, bloom and display transform.
// Project with the same view as the captured pose, including the temporary shot.
export function impactPass(
  { renderer, setPostEffect }: Pick<WebGLContext, "renderer" | "setPostEffect">,
  contact: T.Vector3,
  tangent: T.Vector3,
) {
  const sceneColor = { value: null as T.Texture | null };
  const depthMap = { value: null as T.DepthTexture | null },
    fromClip = new T.Matrix4();
  const focus = new T.Vector2(),
    impact = new T.Vector2(),
    slash = new T.Vector2(),
    flow = new T.Vector2();
  const aspect = { value: 1 },
    speed = { value: 0 },
    flash = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: {
      sceneColor,
      depthMap,
      fromClip: { value: fromClip },
      focus: { value: focus },
      impact: { value: impact },
      slash: { value: slash },
      flow: { value: flow },
      aspect,
      speed,
      flash,
    },
    depthWrite: false,
    depthTest: false,
    blending: T.NoBlending,
    toneMapped: false,
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D sceneColor,depthMap;
      uniform mat4 fromClip;
      uniform vec2 focus,impact,slash,flow;
      uniform float aspect,speed,flash;
      varying vec2 coord;
      void main(){
        vec2 scale=vec2(aspect,1.);
        vec2 delta=(coord-focus)*scale;
        float edge=smoothstep(.13,.74,length(delta));
        vec4 src=texture2D(sceneColor,coord);
        vec3 c=src.rgb;
        float depth=texture2D(depthMap,coord).x;
        vec4 wp=fromClip*vec4(vec3(coord,depth)*2.-1.,1.);
        vec3 world=wp.xyz/max(wp.w,.0001);
        float solid=(1.-step(.99999,depth))*smoothstep(.004,.043,world.y)*(1.-smoothstep(3.2,4.,abs(world.z)));
        // Keep the fighter's silhouette sharp and pull bright edges back.
        if(speed>.001){
          float pull = speed*(1.-.96*solid);
          vec2 stepUV=(flow*.038+delta*.013)*pull*(.16+.84*edge)/scale;
          // Offset the integration points per pixel to avoid parallel ghost
          // copies of the fine lightning against an otherwise dark floor.
          float shift=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
          vec3 smear=vec3(0.);
          for(int i=0;i<12;i++){
            float t=(float(i)+shift)/12.;
            vec3 tap=texture2D(sceneColor,clamp(coord+stepUV*t,.0,1.)).rgb;
            smear+=tap*(12.-float(i));
          }
          smear*=1./78.;
          c=mix(c,smear,clamp(pull*(.15+.46*edge),.0,.77));
          c+=max(vec3(0.),smear-src.rgb)*pull*.21;
          c*=1.-.29*edge*pull;
        }
        if(flash>.001){
          vec2 q=(coord-impact)*scale;
          float flare=exp(-6.6*dot(q,q));
          float slit=exp(-abs(dot(q,vec2(-slash.y,slash.x)))*124.-2.4*abs(dot(q,slash)))*length(slash);
          float luma=dot(c,vec3(.213,.715,.072));
          // A single ink-and-light accent. Keep the blade, target and
          // fighter legible instead of bleaching the whole frame uniformly.
          vec3 paper=vec3(.20,.33,.48)+vec3(1.8,2.14,2.34)*flare;
          vec3 brush=vec3(.003,.006,.018)+vec3(.007,.019,.044)*smoothstep(.16,.27,luma);
          brush+=vec3(.035,.13,.27)*smoothstep(.89,1.02,luma);
          vec3 frame=mix(paper,brush,solid);
          frame=mix(frame,vec3(.028,.13,.42),smoothstep(.88,1.02,luma)*(1.-solid));
          c=mix(c,frame,min(1.,flash));
          c+=flash*vec3(3.05,2.06,.81)*slit;
        }
        gl_FragColor=vec4(c,src.a);
      }
    `,
  });
  const quad = new FullScreenQuad(material);
  const output = new T.WebGLRenderTarget(1, 1, { colorSpace: T.LinearSRGBColorSpace, depthBuffer: false });
  const clip = new T.Vector4();
  function project(point: T.Vector3, vp: T.Matrix4, uv: T.Vector2) {
    clip.set(point.x, point.y, point.z, 1).applyMatrix4(vp);
    if (clip.w <= 0.0001) return false;
    uv.set(0.5 + (0.5 * clip.x) / clip.w, 0.5 + (0.5 * clip.y) / clip.w);
    return true;
  }
  const actor = new T.Vector3(),
    ahead = new T.Vector3(),
    edge = contact.clone().add(tangent);
  let drive = 0,
    light = 0;
  setPostEffect((color, depth, w, h, vp) => {
    if (!vp || (drive <= 0.001 && light <= 0.001)) return color;
    aspect.value = w / h;
    speed.value = 0;
    flash.value =
      project(contact, vp, impact) && impact.x > 0 && impact.x < 1 && impact.y > 0 && impact.y < 1 ? light : 0;
    if (flash.value > 0) {
      slash.set(0, 0);
      if (project(edge, vp, slash)) {
        slash.sub(impact);
        slash.x *= aspect.value;
        slash.normalize();
      }
    }
    if (drive > 0 && project(actor, vp, focus) && project(ahead, vp, flow)) {
      flow.sub(focus);
      flow.x *= aspect.value;
      if (flow.lengthSq() > 0.0001) {
        flow.normalize();
        speed.value = drive;
      }
    }
    if (speed.value <= 0.001 && flash.value <= 0.001) return color;
    if (output.texture.type !== color.type) {
      output.dispose();
      output.texture.type = color.type;
    }
    output.setSize(w, h);
    sceneColor.value = color;
    depthMap.value = depth;
    fromClip.copy(vp).invert();
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(output);
      quad.render(renderer);
      return output.texture;
    } finally {
      renderer.setRenderTarget(previous);
    }
  });
  return {
    update(frame: number, pivot: T.Vector3, strength: number, hasTarget: boolean) {
      const approach = ease(LAUNCH, 59.1, frame) * (1 - ease(59.1, HIT, frame));
      const exit = ease(HIT + 0.75, 62.12, frame) * (1 - ease(62.12, BRAKE, frame));
      drive = strength * (0.73 * approach + exit);
      light = hasTarget ? strength * ease(HIT - 0.17, HIT, frame) * (1 - ease(HIT + 0.08, HIT + 1.24, frame)) : 0;
      actor.copy(pivot);
      actor.y += 0.21;
      ahead.copy(actor);
      ahead.x -= 1;
      ahead.z += 0.12;
    },
    dispose() {
      setPostEffect();
      sceneColor.value = null;
      depthMap.value = null;
      quad.dispose();
      material.dispose();
      output.dispose();
    },
  };
}
