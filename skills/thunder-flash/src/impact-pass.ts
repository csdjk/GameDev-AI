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
    flash = { value: 0 },
    beam = { value: 0 },
    air = new T.Vector2();
  const pass: T.ShaderMaterialParameters = {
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
      beam,
      air: { value: air },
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
      #ifdef INK_STRIKE
      uniform vec2 air;
      uniform float beam;
      // The same depth test guards both sides of the refracted ray. This
      // prevents a second silhouette from bleeding out of the moving blade.
      float body(vec2 uv){
        float z=texture2D(depthMap,uv).x;
        vec4 p=fromClip*vec4(vec3(uv,z)*2.-1.,1.);
        vec3 world=p.xyz/max(p.w,.0001);
        return (1.-step(.99999,z))*smoothstep(.003,.025,world.y)*(1.-smoothstep(3.2,4.,abs(world.z)));
      }
      vec3 wake(vec2 d,vec2 scale,vec3 src){
        vec2 side=vec2(-flow.y,flow.x);
        // Work in projected stage units. The bow travels with the torso,
        // leaving two weaker shear layers on its trailing sides.
        vec2 p=vec2(dot(d,flow),dot(d,side))/air.x;
        float y=abs(p.y);
        float mask=(1.-smoothstep(1.05,1.54,y))*(1.-smoothstep(1.3,2.95,abs(p.x+.48)));
        if(mask<.001) return src;
        float cone=p.x-1.42+.91*p.y*p.y;
        float bow=1.-smoothstep(.02,.21,abs(cone));
        float trail=(1.-smoothstep(.02,1.1,p.x))*(1.-smoothstep(.03,.49,abs(y-.74+.12*p.x)));
        float phase=air.y+8.*p.x;
        float heat=sin(phase+13.*p.y)*sin(.6*phase-21.*p.y);
        vec2 bend=bow*(flow+1.6*p.y*side)+trail*(side*heat-.43*flow);
        vec2 uv=clamp(coord+bend*(.044*air.x*speed*mask)/scale,.0,1.);
        vec3 tap=texture2D(sceneColor,uv).rgb;
        // Keep a sharp pressure front. Stretch only the trailing shear.
        float crest=(1.-smoothstep(.0,.033,abs(cone)))*speed*mask;
        crest*=smoothstep(.09,.7,abs(p.y))*(.57+.43*sin(p.y*8.+air.y));
        vec3 refracted=mix(tap,src,body(uv));
        vec2 lead=clamp(coord+flow*(.086*air.x*speed*mask)/scale,.0,1.);
        vec3 streak=texture2D(sceneColor,lead).rgb;
        refracted=mix(refracted,streak,.34*trail*mask*speed*(1.-body(lead)));
        return mix(refracted,src,.21)+vec3(.044,.099,.16)*crest;
      }
      vec3 cutFrame(vec2 q,vec3 src,float solid){
        float x=dot(q,slash);
        float y=dot(q,vec2(-slash.y,slash.x));
        // A cool field behind solid ink, with the light falling off before
        // the frame edges. Bright particles print as blue ink on the field.
        float luma=dot(src,vec3(.213,.715,.072));
        float pool=exp(-9.*dot(q,q));
        vec3 paper=vec3(.008,.024,.076)+vec3(.49,.75,.92)*pool;
        vec3 ink=vec3(.001,.003,.012)+vec3(.006,.019,.047)*smoothstep(.22,.36,luma);
        ink+=vec3(.013,.046,.092)*smoothstep(.91,1.08,luma);
        vec3 field=mix(paper,vec3(.018,.106,.32),smoothstep(.31,.95,luma));
        vec3 frame=mix(field,ink,solid);
        if(beam>0.) {
          vec3 back=vec3(.88,.64,.32)+vec3(1.94,1.86,1.09)*pool;
          frame=mix(back,ink*.62,solid);
        }
        // A long, tapered incision and a pair of short, broken nib strokes.
        // Their directions all derive from the actual cutting plane.
        float reach=1.-smoothstep(.02,.73,abs(x+.095));
        float tip=1.-smoothstep(.0,.12,abs(x));
        float aa=.72/float(textureSize(sceneColor,0).y);
        float w=.0026*reach+.0013*tip;
        float line=(1.-smoothstep(w-aa,w+aa,abs(y)))*reach;
        float chip=1.-smoothstep(.009,.11,abs(y));
        float barb=(1.-smoothstep(-aa,aa+.004*chip,abs(x-.33*y)))*chip;
        float splinter=(1.-smoothstep(.0,.002+aa,abs(y+.19*x)))*(1.-smoothstep(.0,.152,abs(x)));
        float core=max(line,max(barb,.78*splinter))*length(slash);
        float halo=exp(-145.*abs(y)-5.7*abs(x))*length(slash);
        frame+=max(1.,flash)*(vec3(1.52,.36,.01)*halo+vec3(3.12,2.24,.76)*core);
        return frame;
      }
      #endif
      void main(){
        vec2 scale=vec2(aspect,1.);
        vec2 delta=(coord-focus)*scale;
        vec4 src=texture2D(sceneColor,coord);
        vec3 c=src.rgb;
        #ifdef INK_STRIKE
        float solid=body(coord);
        if(speed>.001 && solid<.99) c=mix(wake(delta,scale,c),c,solid);
        if(beam<0.) c*=1.+beam*vec3(.69,.66,.52);
        if(beam>0.) {
          float warm=min(1.,beam);
          c*=mix(vec3(1.),vec3(1.48,.96,.47),warm*(1.-solid));
          // Hold the fighter and target dark against the incandescent wake.
          c*=1.-.5*solid*warm*(1.-smoothstep(.85,1.7,dot(c,vec3(.21,.72,.07))));
        }
        if(flash>.001){
          vec3 accent=cutFrame((coord-impact)*scale,c,solid);
          c=mix(c,accent,min(1.,flash));
        }
        #else
        float edge=smoothstep(.13,.74,length(delta));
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
        #endif
        gl_FragColor=vec4(c,src.a);
      }
    `,
  };
  const material = new T.ShaderMaterial(pass);
  let ink: T.ShaderMaterial | undefined;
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
    if (!vp || (drive <= 0.001 && light <= 0.001 && Math.abs(beam.value) <= 0.001)) return color;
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
        if (quad.material === ink) air.x = Math.min(flow.length(), 0.5);
        flow.normalize();
        speed.value = drive;
      }
    }
    if (speed.value <= 0.001 && flash.value <= 0.001 && Math.abs(beam.value) <= 0.001) return color;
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
    update(frame: number, pivot: T.Vector3, strength: number, hasTarget: boolean, refined = false, focused = false) {
      beam.value = focused ? Math.min(1, strength) * (ease(56.75, 57.5, frame) * (1 - ease(64, 74, frame))
        - ease(47, 55.6, frame) * (1 - ease(56.2, 57.2, frame))) : 0;
      const approach = ease(LAUNCH, 59.1, frame) * (1 - ease(59.1, HIT, frame));
      const exit = ease(HIT + 0.75, 62.12, frame) * (1 - ease(62.12, BRAKE, frame));
      drive = strength * (0.73 * approach + exit);
      light = hasTarget ? strength * ease(HIT - 0.17, HIT, frame) * (1 - ease(HIT + 0.08, HIT + 1.24, frame)) : 0;
      if (refined && strength > 0) {
        // One quad and render target. Compile the second shader only on demand.
        ink ??= new T.ShaderMaterial({ ...pass, defines: { INK_STRIKE: 1 } });
        quad.material = ink;
        air.y = (frame - LAUNCH) * 1.27;
        drive += strength * 0.46 * ease(BRAKE - 3, BRAKE, frame) * (1 - ease(BRAKE, BRAKE + 5, frame));
      } else quad.material = material;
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
      ink?.dispose();
      output.dispose();
    },
  };
}
