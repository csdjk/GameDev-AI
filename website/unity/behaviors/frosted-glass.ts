import * as T from "three";
import { bindSubjectDrag } from "../../rendering/subject-drag";
import type { UnityBehaviorContext } from "./types";

// Keep the exported bump, projection and tint code. The clear sample comes
// from the same capture as the separable blur, before the pane is drawn.
const transmission = /* glsl */ `
    vec2 uv = vs_TEXCOORD0.xy / vs_TEXCOORD0.w;
    vec2 bend = u_xlat0.xy - uv;
    vec2 delta = (glassPoint.zy - contact.xy) * vec2(2.,1.);
    float radius = length(delta);
    float pulse = sin(46.*radius - glassTime*8.)*exp(-3.*radius)*contact.z;
    float clear = (1.-smoothstep(.128,.31,radius))*contact.z;
    vec2 normal = u_xlat16_1.xy;
    vec2 wave = delta/max(radius,.01) * pulse;
    vec2 offset = bend*(1.-.825*clear) + wave*vec2(.016,.027);
    vec2 spread = .095*offset;
    vec2 sampleUV = uv+offset;
    vec3 glass = texture(_GrabBlurTexture,sampleUV).rgb;
    glass.r = texture(_GrabBlurTexture,sampleUV+spread).r;
    glass.b = texture(_GrabBlurTexture,sampleUV-spread).b;
    if (clear > 0.) {
      vec2 sharpUV = uv - delta*vec2(.038,.068) + offset;
      glass = mix(glass,texture(glassSharp,sharpUV).rgb,clear);
    }
    // The command buffer stores linear radiance. The archived material
    // expects display RGB before its final tint operation.
    glass = max(vec3(0.),glass);
    glass = mix(glass*12.92,1.055*pow(glass,vec3(1./2.4))-.055,greaterThan(glass,vec3(.0031308)));
    vec3 margin = (.5-abs(glassPoint))*vec3(.10,1.,2.);
    float edge = max(0.,margin.x+margin.y+margin.z-max(margin.x,max(margin.y,margin.z)));
    float bevel = exp(-edge*113.);
    float stripe = glassPoint.z-.36*glassPoint.y+.5*sin(glassTime*1.88+.3);
    float glint = exp(-42.*abs(stripe))+.32*exp(-24.*abs(stripe+.058));
    float facet = pow(max(0.,dot(normal,vec2(.8,.6))),2.);
    vec3 reflection = vec3(.46,.79,1.)*(.15*bevel+.35*exp(-edge*570.)+.18*facet);
    reflection += vec3(.88,.92,1.)*((.19+.14*facet)*glint+.14*abs(pulse));
    reflection += vec3(.08,.12,.18)*(.57+.35*glassPoint.y);
    u_xlat0 = vec4(glass+reflection,1.);
`;

export function frostedGlass(ctx: UnityBehaviorContext, panes: T.Mesh[], materials: T.ShaderMaterial[], sharp: T.Texture) {
  const glassTime = { value: 0 };
  const contact = { value: new T.Vector3(0,0,0) };
  const originals = materials.map(material => {
    const { vertexShader, fragmentShader } = material;
    material.vertexShader = vertexShader.replace("void main()\n{", "out highp vec3 glassPoint;\nvoid main()\n{\n    glassPoint=position;");
    material.fragmentShader = fragmentShader
      .replace("void main()", `in highp vec3 glassPoint;
        uniform highp sampler2D glassSharp;
        uniform float glassTime;
        uniform vec3 contact;
        void main()`)
      .replace("u_xlat0 = texture(_GrabBlurTexture, u_xlat0.xy);", transmission);
    Object.assign(material.uniforms, { glassTime, contact, glassSharp: { value: sharp } });
    material.needsUpdate = true;
    return { material, vertexShader, fragmentShader };
  });
  const ray = new T.Raycaster();
  ray.layers.enableAll();
  function pick(p: T.Vector2) {
    ray.setFromCamera(p,ctx.camera);
    return ray.intersectObjects(panes,false)[0];
  }
  // Drag in the original tangent plane. Picking the displaced pane again
  // each frame would feed its own motion back into the pointer coordinates.
  const mounts = panes.map(mesh => ({mesh, rest:mesh.position.clone()}));
  const local = new T.Matrix4(), plane = new T.Plane(new T.Vector3(1,0,0));
  const start = new T.Vector3(), point = new T.Vector3(), base = new T.Vector3();
  const offset = new T.Vector3(), displacement = new T.Vector3();
  function slide() {
    for (const {mesh,rest} of mounts) {
      displacement.copy(offset).multiply(mesh.scale).applyQuaternion(mesh.quaternion);
      mesh.position.copy(rest).add(displacement);
      mesh.updateMatrixWorld();
    }
  }
  let held = false, releaseTime = -1;
  const scan = (time: number) => .214*Math.sin(time*1.88);
  function reset() {
    held = false;
    releaseTime = -1;
    contact.value.z = 0;
    offset.set(0,scan(glassTime.value),0);
    slide();
  }
  const unbind = bindSubjectDrag(ctx.element, {
    hit: p => !!pick(p),
    begin(p) {
      const hit = pick(p);
      if (!hit) return;
      local.copy(hit.object.matrixWorld).invert();
      start.copy(hit.point).applyMatrix4(local);
      plane.constant = -start.x;
      base.copy(offset);
      held = true;
    },
    move(p) {
      if (!held) return;
      ray.setFromCamera(p,ctx.camera);
      ray.ray.applyMatrix4(local);
      if (!ray.ray.intersectPlane(plane,point)) return;
      offset.y = T.MathUtils.clamp(base.y+point.y-start.y,-.31,.31);
      offset.z = T.MathUtils.clamp(base.z+point.z-start.z,-.20,.20);
      slide();
      contact.value.set(
        T.MathUtils.clamp(point.z+base.z-offset.z,-.5,.5),
        T.MathUtils.clamp(point.y+base.y-offset.y,-.5,.5),
        1,
      );
      ctx.requestDraw?.();
    },
    end(cancelled) {
      held = false;
      if (cancelled || ctx.scene.userData.studioPaused) reset();
      else {
        // Decay only the manual displacement as the demonstration continues.
        base.copy(offset);
        base.y -= scan(glassTime.value);
        releaseTime = glassTime.value;
      }
      ctx.requestDraw?.();
    },
  },ctx.orbit);
  return {
    reset,
    update(time: number) {
      glassTime.value = time;
      if (held) return;
      const age = time-releaseTime;
      if (releaseTime>=0 && age>=0 && age<.74) {
        contact.value.z = 1-T.MathUtils.smoothstep(age,0,.74);
        offset.copy(base).multiplyScalar(Math.exp(-8*age)*Math.cos(13*age)*contact.value.z);
        offset.y += scan(time);
        slide();
      } else reset();
    },
    dispose() {
      unbind();
      glassTime.value = 0;
      reset();
      for (const {material,vertexShader,fragmentShader} of originals) {
        material.vertexShader = vertexShader;
        material.fragmentShader = fragmentShader;
        delete material.uniforms.glassSharp;
        delete material.uniforms.glassTime;
        delete material.uniforms.contact;
        material.needsUpdate = true;
      }
    },
  };
}
