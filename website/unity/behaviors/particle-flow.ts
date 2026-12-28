import * as T from "three";
import { bindSubjectDrag } from "../../rendering/subject-drag";
import type { UnityBehaviorContext } from "./types";

// The indexed point draw keeps the source direction and color in the same
// immutable Unity buffer. Only the shell distances and the field change.
const flow = /* glsl */ `
  uniform highp float flowTime;
  uniform highp float flowRadius;
  uniform highp vec2 flowViewport;
  uniform highp float flowPortrait;
  uniform highp vec4 flowPointer;
  uniform highp vec3 flowAxis;
  uniform highp float flowRelease;
  out highp vec2 strand;
  out highp vec2 stroke;

  mat2 spin(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c,s,-s,c);
  }

  vec3 drift(vec3 source, float age, float arm, float lane, float scatter, float t, out float energy) {
    // Separate the slowest shells from the photosphere. Fast shells ease
    // toward the outer orbit instead of piling up against a hard radius.
    float launch = .55*(1.-smoothstep(.5,2.9,flowRadius))*smoothstep(0.,.42,age);
    float travel = flowRadius * age + launch;
    float excess = max(0., travel-2.28);
    float r = min(travel,2.28) + excess/(1.+1.04*excess);
    float braid = 11.*age - 1.42*t + arm*2.4;
    float angle = arm*1.571 + 5.96*age + .34*t + .32*sin(4.8*age + arm*1.7 - .54*t);
    angle += lane * (.18 + .18*sin(braid)) + scatter*source.x;
    float lift = .12*sin(braid*.64 + lane) + .13*lane*cos(braid) + scatter*source.y*.32;
    vec3 q = vec3(vec2(cos(angle),sin(angle))*(1.+.065*source.z + .06*lane), lift);
    q.yz = spin(1.01 + .068*sin(.55*t))*q.yz;
    // Roll the orbits into the long dimension of a portrait canvas.
    q.xy *= 1.+.32*flowPortrait;
    q.xy = spin(.29+.89*flowPortrait)*q.xy;
    q *= vec3(1.86,1.72,.96)*r;
    energy = 0.;
    if (flowPointer.w>0.) {
      vec3 d = q-flowPointer.xyz;
      d -= dot(d,flowAxis)*flowAxis;
      float dist = length(d);
      float pull = exp(-.26*dist*dist)*(1.-smoothstep(0.,.64,flowRelease));
      float front = dist - 5.4*flowRelease;
      float wave = exp(-3.8*front*front)*smoothstep(0.,.17,flowRelease);
      vec3 tangent = cross(flowAxis,d);
      float curl = flowPointer.w*pull*(2.25 + .23*sin(2.8*t-3.*dist));
      vec3 vortex = (cos(curl)*d + sin(curl)*tangent)*(1.-.57*pull);
      q += flowPointer.w*(vortex - d + .46*wave*d/max(.3,dist));
      energy = (pull + wave)*flowPointer.w;
    }
    // Ease the extremes into the framing envelope, including drag impulses.
    vec2 excessXY = max(abs(q.xy)-vec2(3.96,2.43+3.18*flowPortrait),vec2(0.));
    q.xy -= sign(q.xy)*excessXY*excessXY/(vec2(2.65,1.35)+excessXY);
    return q;
  }
`;

const advect = (perShell: number, shells: number) => /* glsl */ `
    // Instance zero carries the luminous tips. Two finer dust populations
    // use independent phases. Broad glow footprints overlap, so splat
    // them only on a fixed subset of tips to bound high-DPI overdraw.
    bool streak = gl_InstanceID == 0;
    bool cloud = gl_InstanceID == 3;
    if (cloud && gl_VertexID%4 != 0) {
      gl_Position = vec4(2.,2.,2.,1.);
      gl_PointSize = 1.;
      return;
    }
    float id = float(gl_VertexID) + (cloud ? 0. : float(gl_InstanceID)*2659.);
    float seed = fract(id*.618034);
    float mote = fract(id*.37137);
    float birth = fract(id*.75487767);
    float lifetime = ${shells}.;
    float age = fract(particleShellScale[gl_VertexID / ${perShell}]/flowRadius + birth/lifetime);
    float arm = floor(4.*seed);
    float lane = floor(5.*mote)*.5-1.;
    float dust = fract(id*.5698403);
    float scatter = streak || cloud ? .032+.86*pow(dust,4.) : .11+1.64*dust*dust;
    float spark = pow(fract(id*.13765),5.);
    float shutter = .014 + .145*pow(fract(id*.27183),2.) + .038*spark;
    float energy, previousEnergy;
    vec3 source = u_xlat1.xyz;
    vec3 p = drift(source,age,arm,lane,scatter,flowTime,energy);
    vec3 past = streak ? drift(source,max(0.,age-shutter/lifetime),arm,lane,scatter,flowTime-shutter,previousEnergy) : p;
    mat4 model = mat4(hlslcc_mtx4x4unity_ObjectToWorld[0],hlslcc_mtx4x4unity_ObjectToWorld[1],
                      hlslcc_mtx4x4unity_ObjectToWorld[2],hlslcc_mtx4x4unity_ObjectToWorld[3]);
    mat4 vp = mat4(hlslcc_mtx4x4unity_MatrixVP[0],hlslcc_mtx4x4unity_MatrixVP[1],
                   hlslcc_mtx4x4unity_MatrixVP[2],hlslcc_mtx4x4unity_MatrixVP[3]);
    vec4 tail = vp*model*vec4(past,1.);
    u_xlat1.xyz = p;
    float heat = mod(arm,2.);
    float tone = clamp(.44 + .42*lane + vs_COLOR0.r*.31 + .17*sin(age*9.-flowTime),0.,1.);
    vec3 icy = mix(vec3(.19,.35,1.),vec3(.31,1.07,.96),tone);
    vec3 fire = mix(vec3(1.,.29,.065),vec3(1.,.79,.33),tone);
    vec3 hue = mix(icy,fire,heat);
    float fade = smoothstep(.035,.23,age)*(1.-smoothstep(.76,1.,age));
    fade *= mix(.36,1.,smoothstep(.45,2.78,flowRadius));
    float shimmer = .78 + .22*sin(31.*birth+2.7*flowTime+8.*age);
    float light = (.59 + .68*spark + .31*energy)*shimmer;
    if (!streak) light = cloud ? .9 : .68 + .48*shimmer;
    vs_COLOR0 = vec4(hue*light,fade*(.96-.5*dust));
`;

// Center the sprite on the projected segment, so the bright tip stays
// exactly on the current trajectory even if the trail has to be shortened.
const streak = /* glsl */ `
    vec2 v = (gl_Position.xy/max(.001,gl_Position.w)-tail.xy/max(.001,tail.w))*flowViewport*.5;
    float pixels = min(flowViewport.x*.76,flowViewport.y);
    float size = clamp(pixels/740.,.52,2.1);
    vs_COLOR0.a *= mix(.58,1.,smoothstep(215.,505.,pixels));
    if (!streak) {
      float span = cloud ? size*(42.+53.*mote) : (3.6+4.5*spark)*size;
      gl_PointSize = max(3.,span);
      float opacity = cloud ? .042 : .09+.56*spark;
      vs_COLOR0.a *= opacity*smoothstep(.025,.41,age);
      strand = vec2(0.);
      stroke = vec2(cloud ? -1. : -2.,spark);
      return;
    }
    float width = max(.85,size*(1.03+.95*spark-.29*dust));
    float reach = length(v);
    gl_PointSize = clamp(reach+8.*width,5.,64.);
    strand = v * min(1.,(gl_PointSize-5.*width)/max(.001,reach));
    gl_Position.xy -= strand/flowViewport*gl_Position.w;
    strand /= width;
    stroke = vec2(gl_PointSize/width,spark);
`;
const radiance = /* glsl */ `
    vec2 q = vec2(gl_PointCoord.x,1.-gl_PointCoord.y)-.5;
    if (stroke.x<0.) {
      float opacity = exp(dot(q,q)*(stroke.x == -1. ? -24. : -31.));
      SV_Target0 = vec4(vs_COLOR0.rgb,vs_COLOR0.a*opacity);
      return;
    }
    q *= stroke.x;
    vec2 h = q-.5*strand;
    float u = clamp(-dot(h,strand)/max(.00001,dot(strand,strand)),0.,1.);
    vec2 d = h+u*strand;
    float d2 = dot(d,d);
    float line = exp(-d2*(1.35+1.45*u))*(1.-u*u);
    float halo = exp(-d2*.19)*(1.-u);
    float head = exp(-dot(h,h)*.92);
    // Coverage in alpha keeps a subpixel stroke continuous through the
    // studio's display-to-linear conversion and additive blending.
    vec3 light = vs_COLOR0.rgb*(1.08 + .89*head) + (.14+.66*stroke.y)*head;
    SV_Target0 = vec4(light,vs_COLOR0.a*(.82*line + .075*halo + .45*head));
`;

// Convection follows the sphere in object space. Grazing light outlines
// the source while the cooler bands remain visible at the center.
const photosphere = /* glsl */ `
    vec3 s = normalize(surfacePoint);
    float limb = 1.-max(0.,dot(normal,normalize(vViewPosition)));
    float phase = 3.*s.x+4.*s.z-flowTime*.9;
    float bands = s.y*13. + 2.1*sin(phase+4.*s.y) + sin(2.1*phase-3.*s.y);
    vec3 flow = s*8. + vec3(phase*.4,flowTime*.6,0.);
    vec3 eddies = cos(flow.yzx + 1.4*sin(flow.zxy+cos(flow)));
    float plasma = .5+.5*sin(bands+dot(eddies,vec3(1.4,1.6,1.9)));
    float heat = .28+.36*plasma + .17*eddies.y + 1.8*limb*limb;
    outgoingLight = outgoingLight*.025 + vec3(1.55,.36,.037)*heat
                  + vec3(2.3,1.15,.44)*smoothstep(.62,1.27,heat);
`;

export function particleFlow(ctx: UnityBehaviorContext, points: T.Points, material: T.ShaderMaterial,
  perShell: number, shells: number) {
  const { fragmentShader, transparent, blending, depthWrite } = material;
  const flowTime = { value: 0 }, flowRadius = { value: 3 };
  const flowPointer = { value: new T.Vector4(0,0,0,0) };
  const flowAxis = { value: new T.Vector3() };
  const flowViewport = { value: new T.Vector2() };
  const flowRelease = { value: 0 };
  const flowPortrait = { value: 0 };
  Object.assign(material.uniforms,{ flowTime, flowRadius, flowViewport, flowPointer, flowAxis, flowRelease, flowPortrait });
  material.vertexShader = material.vertexShader
    .replace("void main() {", flow+"\nvoid main() {")
    .replace("return;", streak+"\n    return;")
    .replace("vs_COLOR0 = u_xlat0.wxyz;", "$&"+advect(perShell,shells));
  material.fragmentShader = fragmentShader
    .replace("void main()", "in highp vec2 strand;\nin highp vec2 stroke;\nvoid main()")
    .replace("SV_Target0 = vs_COLOR0;", radiance);
  material.transparent = true;
  material.blending = T.AdditiveBlending;
  material.depthWrite = false;
  material.needsUpdate = true;

  // Separate the moving disc's envelope from the foreground framing so
  // projection fits the bright arms, leaving room for the outer embers.
  const stage = ctx.scene.userData;
  stage.showcaseBounds = new T.Box3(new T.Vector3(-7.7,-7.1,-4.7), new T.Vector3(7.7,7.1,4.7));
  stage.showcaseDirection = new T.Vector3(0,.062,1);
  const rollAxis = new T.Vector3(0,0,1);
  stage.showcasePoints = Array.from({length:32}, (_,i) => {
    const angle = i*Math.PI/16;
    return new T.Vector3(5.88*Math.cos(angle),3.21*Math.sin(angle),-1.14*Math.sin(angle))
      .applyAxisAngle(rollAxis,.29);
  });
  const core = ctx.scene.getObjectByName("Sphere")?.children.find(o => o instanceof T.Mesh);
  const emitter = core?.material instanceof T.MeshStandardMaterial ? core.material : undefined;
  const originalCompile = emitter?.onBeforeCompile;
  if (emitter && originalCompile) {
    emitter.onBeforeCompile = function(shader, renderer) {
      originalCompile.call(this,shader,renderer);
      shader.uniforms.flowTime = flowTime;
      shader.vertexShader = "varying vec3 surfacePoint;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "$&\n surfacePoint = position;");
      shader.fragmentShader = "varying vec3 surfacePoint; uniform float flowTime;\n" + shader.fragmentShader.replace(
        "#include <opaque_fragment>", photosphere + "\n$&");
    };
    emitter.needsUpdate = true;
  }
  const ray = new T.Raycaster(), plane = new T.Plane();
  const hit = new T.Vector3(), axis = new T.Vector3(), center = new T.Vector3();
  let release = -1, held = false;
  function reset() {
    held = false;
    release = -1;
    flowRelease.value = 0;
    flowPointer.value.w = 0;
  }
  const unbind = bindSubjectDrag(ctx.element, {
    hit(p) {
      ray.setFromCamera(p,ctx.camera);
      points.getWorldPosition(center);
      ctx.camera.getWorldDirection(axis);
      plane.setFromNormalAndCoplanarPoint(axis,center);
      if (!ray.ray.intersectPlane(plane,hit)) return false;
      hit.sub(center);
      const radius = Math.max(1,Math.min(3.28,flowRadius.value))*(1+.32*flowPortrait.value);
      hit.applyAxisAngle(rollAxis,-.29-.89*flowPortrait.value);
      return hit.lengthSq() + hit.y*hit.y < (radius*1.78)**2;
    },
    begin() {
      held = true;
      flowRelease.value = 0;
    },
    move(p) {
      if (!held) return;
      ray.setFromCamera(p,ctx.camera);
      if (!ray.ray.intersectPlane(plane,hit)) return;
      // The entire pick ray projects back onto the cursor, including the
      // far side of the disc. Unity's source buffer uses the opposite Z.
      const direction = ray.ray.direction;
      flowAxis.value.set(direction.x,direction.y,-direction.z);
      points.worldToLocal(hit);
      flowPointer.value.set(hit.x,hit.y,-hit.z,1);
      ctx.requestDraw?.();
    },
    end(cancelled) {
      if (!held) return;
      held = false;
      if (cancelled || ctx.scene.userData.studioPaused) reset();
      else release = flowTime.value;
      ctx.requestDraw?.();
    },
  },ctx.orbit);
  return {
    reset,
    resize() {
      const { x, y } = ctx.renderer.getDrawingBufferSize(flowViewport.value);
      flowPortrait.value = 1-T.MathUtils.smoothstep(x/Math.max(1,y),.6,1.31);
    },
    update(time: number, radius: number) {
      flowTime.value = time;
      flowRadius.value = radius;
      if (held || release<0) return;
      flowRelease.value = time-release;
      if (time<release || flowRelease.value>=1.08) reset();
      else flowPointer.value.w = 1-T.MathUtils.smoothstep(flowRelease.value,.27,1.08);
    },
    dispose() {
      unbind();
      delete stage.showcaseBounds;
      delete stage.showcaseDirection;
      delete stage.showcasePoints;
      if (emitter && originalCompile) {
        emitter.onBeforeCompile = originalCompile;
        emitter.needsUpdate = true;
      }
      Object.assign(material,{ fragmentShader, transparent, blending, depthWrite });
      const u = material.uniforms;
      delete u.flowTime;
      delete u.flowRadius;
      delete u.flowViewport;
      delete u.flowPointer;
      delete u.flowAxis;
      delete u.flowRelease;
      delete u.flowPortrait;
    },
  };
}
