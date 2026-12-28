import * as T from "three";
import { bindSubjectDrag } from "../rendering/subject-drag";
import { slider, type UnityBehaviorContext } from "./behaviors/types";
import { shellVertex } from "./program-vfx";
import { makeCorona } from "./plasma-corona";

// The glow pass is the back face of the original inner sphere. Compute the
// grazing angle after extrusion to avoid a bright cut around its silhouette.
const haloVertex = /* glsl */ `
  uniform mat4 modelViewMatrix, projectionMatrix;
  uniform mat3 normalMatrix;
  uniform float _GlowRange;
  in vec3 position, normal;
  out highp float facing;
  out highp vec3 viewNormal;
  void main() {
    float width = .58*(1.-exp(-4.6*_GlowRange));
    vec4 eye = modelViewMatrix * vec4(position+normal*width,1.);
    gl_Position = projectionMatrix*eye;
    viewNormal = normalize(normalMatrix*normal);
    facing = dot(viewNormal,normalize(-eye.xyz));
  }
`;
const haloFragment = /* glsl */ `
  precision highp float;
  uniform vec4 _GlowColor;
  uniform float _Strength, _GlowRange, impulse;
  in highp float facing;
  in highp vec3 viewNormal;
  out vec4 SV_Target0;
  void main() {
    float depth = clamp(abs(facing),0.,1.);
    float falloff = pow(depth,1.9+_Strength);
    float warm = smoothstep(-.44,.45,viewNormal.x-.35*viewNormal.y);
    vec3 color = mix(_GlowColor.rgb*vec3(.08,.49,.85),_GlowColor.bgr*vec3(.89,.25,.15),warm);
    float a = smoothstep(.0,.1,_GlowRange)*(.37+.20*impulse);
    SV_Target0 = vec4(color,a*falloff);
  }
`;

// Direction coordinates are continuous across the source UV seam. "disc" is
// foreshortened in the current view; "axis" anchors turbulence to the mesh.
const vertex = shellVertex.replace("void main() {", `
    out highp vec3 axis, viewNormal, toEye;
    void main() {
      axis = normalize(position);
      viewNormal = normalize(normalMatrix*axis);
      toEye = -(modelViewMatrix*vec4(position,1.)).xyz;`);
const field = /* glsl */ `
  precision highp float;
  uniform sampler2D _NoiseTex;
  uniform vec4 _Color, _Time, contact;
  uniform float _Speed, _Area, shock, impulse;
  in highp vec3 axis, viewNormal, toEye;
  in highp float facing;
  in highp vec2 vs_TEXCOORD0;
  out vec4 SV_Target0;
  mat2 spin(float a) {
    float s=sin(a), c=cos(a);
    return mat2(c,s,-s,c);
  }
  float noiseAt(vec2 p) { return texture(_NoiseTex,p).r; }
  float sq(float x) { return x*x; }
  float wire(float d, float width) {
    float aa = max(.001, fwidth(d)*.86);
    return (1.-smoothstep(max(0.,width-aa),width+aa,abs(d)))*min(1.,width/aa);
  }
  void main() {
    vec3 n = normalize(axis);
    float t = _Time.y*_Speed;
    float depth = clamp(abs(dot(normalize(viewNormal),normalize(toEye))),0.,1.);
    float r = sqrt(max(0.,1.-depth*depth));
    vec3 eye = normalize(toEye);
    vec2 disc = (normalize(viewNormal)-depth*eye).xy;
    vec2 ray = disc/max(.001,length(disc));
    float arc = length(n-contact.xyz);
    float pull = exp(-5.*arc*arc)*contact.w;
    float wave = arc-2.12*shock;
    float front = exp(-300.*wave*wave)*sin(3.14159*shock);
    float flare = pull+front;
    vec2 uv = vs_TEXCOORD0 + vec2(n.y,-n.x)*(.08*pull+.065*front);
    vec2 drift = vec2(sin(t),cos(t));
    float a = noiseAt(uv*.91+.23*drift);
    vec2 curl = spin(.56*t-2.9*r+.46*a)*disc;
    float b = noiseAt(curl*1.86+uv*.5+a*.22-.21*drift);
    float c = texture(_NoiseTex,curl*4.8+b*.32+uv+drift*.45,.52).r;
    float f = a*.47+b*.36+c*.17;
    float d = f-_Area;
    float veil = smoothstep(-.07,.13,d);
    float filament = wire(d,.016);
    float heat = smoothstep(-.48,.54,ray.x-.46*ray.y+.46*(b-.5)+.17*sin(t*.6));
    float fresnel = sq(1.-depth);
    float mask = 1.-smoothstep(.91,1.,_Area);
`;
const inner = field.replace("void main()", "uniform vec4 _Color1;\nvoid main()") + /* glsl */ `
    // Differential rotation sweeps streams toward the dark pupil. Sampling
    // with unit vectors keeps the flow continuous through a full revolution.
    vec2 eddy = spin(.85*t-5.6*r+.24*b)*ray;
    float w = noiseAt(eddy*.53+r*.35+.075*c);
    float v = noiseAt(eddy*1.7+w*.19-b*.11);
    float radius = .46+.024*sin(2.5*t)+.077*impulse-.155*contact.w;
    float edge = r-radius+.087*(w-.5)+.05*(c-.5);
    float hot = exp(-abs(edge)*17.);
    float band = wire(edge,.012);
    float fold = f*.35+w*.45+v*.2;
    float streams = wire(fold-.32-.23*_Area,.016)+.28*wire(fold-.22,.009);
    vec3 ice = mix(_Color.rgb,_Color1.rgb,.74)*vec3(.2,.82,1.22);
    vec3 fire = vec3(1.19,.39,.067)*_Color1.bgr;
    vec3 tint = mix(ice,fire,heat)+vec3(.17,-.13,.21)*(1.-abs(heat*2.-1.));
    vec3 shadow = _Color.rgb * vec3(.48,.26,.18);
    vec3 color = shadow*(.24+.66*r);
    float outside = smoothstep(-.014,.018,edge);
    float haze = (.07+.42*veil)*(.16+.74*fold);
    color += outside*(tint*(.084+haze+streams*.43+filament*.22)+_Color.rgb*.19*veil);
    color += tint*(1.28*hot+.33*exp(-5.8*abs(edge))+.37*fresnel);
    color += mix(ice,vec3(1.,.73,.29),heat)*(1.58*band+hot*streams);
    color += _Color1.rgb*(.39+.48*impulse)*wire(r-.96-.04*(w-.5),.009);
    // A small, hard pinpoint gives the negative space a scale reference.
    vec2 p = ray*r;
    float star = 2.2*exp(-52.*r)+.7*exp(-16.*r);
    float crossLight = exp(-170.*abs(p.y)-7.*abs(p.x))+exp(-140.*abs(p.x)-13.*abs(p.y));
    color += vec3(.6,.78,1.)*star;
    color += vec3(.85,.82,1.)*crossLight*(1.17+1.6*impulse);
    color += vec3(1.,.36,.17)*flare*.28;
    if (mask<.001) discard;
    SV_Target0 = vec4(color,mask);
  }
`;
const shell = field + /* glsl */ `
    // Leave windows between filaments so the rotating layer below stays visible.
    float branch = wire(d-.108+.044*c,.008);
    float limb = r-.88+.12*(b-.5)+.046*(c-.5);
    float fireline = wire(limb,.009);
    float arcLight = exp(-10.*abs(limb));
    float dark = smoothstep(.44,.85,r);
    vec3 cold = _Color.rgb*vec3(.31,1.02,1.22);
    vec3 hot = _Color.bgr*vec3(1.27,.55,.47);
    vec3 tint = mix(cold,hot,heat);
    float light = (.68*filament+.33*branch+.9*fireline)*(.47+.69*b);
    vec3 color = tint*(.075+.24*veil+.2*arcLight+1.03*light+.84*fresnel);
    color += mix(vec3(.08,.62,1.),vec3(1.,.55,.13),heat)*(fireline+.44*filament)*(.42+c);
    color += vec3(.24,.09,.31)*(.19+fresnel);
    float coverage = dark*(.13*veil+.64*light+.35*arcLight+.74*fresnel);
    float spark = (exp(-19.*arc)+.48*wire(arc-.198-.015*b,.014))*contact.w;
    color += vec3(1.48,.71,.25)*(pull*.52+front*1.11)+vec3(2.,2.3,2.2)*spark;
    coverage += flare*(.65+.35*sin(arc*32.-_Time.y*12.))+spark;
    SV_Target0 = vec4(color,mask*min(1.,coverage));
  }
`;

export function plasma(core: T.Object3D, surface: T.Mesh, center: T.ShaderMaterial, outer: T.ShaderMaterial) {
  const contact={ value:new T.Vector4(0,0,1,0) }, shock={ value:0 }, impulse={ value:0 };
  const pulse = { contact, shock, impulse };
  const preview=center.userData.preparePreviewPass;
  const glow=center.fragmentShader, glowVertex=center.vertexShader;
  const skin=outer.fragmentShader, original=outer.vertexShader;
  const depthWrite=center.depthWrite, order=surface.renderOrder;
  center.depthWrite=false;
  center.uniforms.impulse=impulse;
  surface.renderOrder=order+1;
  center.vertexShader=haloVertex;
  center.fragmentShader=haloFragment;
  center.userData.preparePreviewPass=(pass:T.ShaderMaterial,index:number) => {
    if (index!==1) return preview?.(pass,index);
    pass.vertexShader=vertex;
    pass.fragmentShader=inner;
    // An opaque core blocks the far half of each winding, even in orbit.
    pass.side=T.FrontSide;
    pass.depthWrite=true;
    Object.assign(pass.uniforms,pulse);
  };
  outer.vertexShader=vertex;
  outer.fragmentShader=shell;
  Object.assign(outer.uniforms,pulse);
  const corona=makeCorona(surface,outer.uniforms);
  let held=false, time=0, pressed=0, released=-1;
  function reset() {
    held=false;
    released=-1;
    shock.value=0;
    contact.value.set(0,0,1,0);
  }
  const ray=new T.Raycaster(), sphere=new T.Sphere(), point=new T.Vector3();
  const bind=(ctx:UnityBehaviorContext)=>bindSubjectDrag(ctx.element,{
    hit(p) {
      if (!surface.visible && !core.visible) return false;
      sphere.center.set(0,0,0);
      sphere.radius=.5;
      sphere.applyMatrix4((surface.visible ? surface : core).matrixWorld);
      ray.setFromCamera(p,ctx.camera);
      return ray.ray.intersectsSphere(sphere);
    },
    begin() {
      held=true;
      pressed=time;
      released=-1;
      shock.value=0;
    },
    move(p) {
      if (!held) return;
      ray.setFromCamera(p,ctx.camera);
      if (!ray.ray.intersectSphere(sphere,point)) ray.ray.closestPointToPoint(sphere.center,point);
      surface.worldToLocal(point).normalize();
      contact.value.set(point.x,point.y,point.z,1);
      ctx.requestDraw?.();
    },
    end(cancelled) {
      if (!held) return;
      held=false;
      released=cancelled || ctx.scene.userData.studioPaused ? -1 : time;
      if (released<0) contact.value.w=0;
      ctx.requestDraw?.();
    },
  },ctx.orbit);
  return {
    bind,
    controls:[
      slider("Plasma core","能量球内核",1,0,1,1,v=>{core.visible=v>.5;}),
      slider("Outer shell","流动外壳",1,0,1,1,v=>{surface.visible=v>.5;}),
    ],
    update(t:number) {
      if (t<time) reset();
      time=t;
      if (released>=0 && t-released>=.87) released=-1;
      const beat=.6*(.5+.5*Math.cos(2.4*t-.62))**7;
      const strength=.55+.45*T.MathUtils.smoothstep((held ? t : released)-pressed,0,.68);
      const phase=released<0 ? 0 : (t-released)/.87;
      shock.value=phase;
      if (held) {
        contact.value.w=strength;
        impulse.value=beat*(1-T.MathUtils.smoothstep(t-pressed,0,.12));
      } else if (released>=0) {
        contact.value.w=strength*(1-T.MathUtils.smoothstep(t-released,0,.32));
        const blast=Math.sin(Math.PI*phase)*Math.exp(-4*phase)*(3.6+2.6*strength);
        impulse.value=T.MathUtils.lerp(blast,beat,T.MathUtils.smoothstep(phase,.65,1));
      } else {
        contact.value.w=0;
        impulse.value=beat;
      }
    },
    dispose() {
      center.userData.preparePreviewPass=preview;
      center.vertexShader=glowVertex;
      center.fragmentShader=glow;
      outer.vertexShader=original;
      outer.fragmentShader=skin;
      delete outer.uniforms.contact;
      delete outer.uniforms.shock;
      delete outer.uniforms.impulse;
      delete center.uniforms.impulse;
      center.depthWrite=depthWrite;
      surface.renderOrder=order;
      corona.dispose();
    },
  };
}
