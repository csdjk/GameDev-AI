import * as T from "three";
import type { Edit } from "./material-inputs";
import { createCloudEmission, moteLife, motes, slotStride, sparkLife, sparks } from "./cloud-emission";

// gl_VertexID follows the same barycentric anchor throughout the action.
// Released particles are evaluated against the view matrix only.
export function styleSurfaceCloud(material: T.ShaderMaterial) {
  const time = { value: 0 }, size = { value: 1 }, wind = { value: 1 };
  const density = { value: 1 }, wave = { value: 1 };
  const span = { value: 2 };
  const origin = { value: new T.Vector3() };
  const emission = createCloudEmission();
  const inertia = { value: 1 }, trails = { value: 1 };
  Object.assign(material.uniforms, {
    cloudTime: time, cloudSize: size, cloudWind: wind, cloudDensity: density,
    cloudWave: wave, cloudSpan: span, cloudOrigin: origin,
    cloudBirths: { value: emission.texture }, cloudInertia: inertia, cloudTrails: trails,
  });
  material.blending = T.AdditiveBlending;
  material.vertexShader = /* glsl */ `
    precision highp float;
    precision highp int;
    uniform mat4 modelViewMatrix, projectionMatrix, viewMatrix;
    uniform highp sampler2D cloudBirths;
    uniform float cloudInertia, cloudTrails;
    uniform mat3 normalMatrix;
    uniform vec3 cloudOrigin;
    uniform vec2 geometryViewport;
    uniform float cloudTime, cloudSize, cloudWind, cloudDensity, cloudWave, cloudSpan;
    uniform vec4 _Color;
    in vec3 position, normal;
    out vec4 light;
    out vec3 streak;
    out vec2 arc;
    vec3 hash(float id) {
      vec3 p = fract(id * vec3(.1031, .1030, .0973));
      p += dot(p, p.yzx + 33.33);
      return fract((p.xxy + p.yzz) * p.zyx);
    }
    // Integrate the launch analytically. The signed angular momentum bends
    // each wake in its original direction even after a counter-turn.
    vec3 flight(vec3 launch, float seconds, float drag, float curl, float lift) {
      float travel = 1. - exp(-seconds * drag);
      float theta = curl * travel;
      vec3 d = launch * (travel / drag);
      d.xz = mat2(cos(theta), -sin(theta), sin(theta), cos(theta)) * d.xz;
      d.y += lift * travel * travel;
      return d;
    }
    void main() {
      vec3 seed = hash(float(gl_VertexID) + 1.);
      if (fract(seed.y*127.13) > cloudDensity) {
        gl_Position = vec4(2., 2., 2., 1.);
        gl_PointSize = 1.;
        return;
      }
      vec3 p = (position + cloudOrigin) / cloudSpan;
      float t = cloudTime;
      float ridge = p.y - .5*p.x + .039*sin(14.*p.x + 4.*p.z + 1.1*t + 2.4);
      vec4 mv = modelViewMatrix * vec4(position, 1.);
      float fade = 1., motion = 0., spark = 0., wake = 0.;
      float fleck = 0.;
      vec3 midpoint = vec3(0.);
      vec3 tail = vec3(0.);
      int lane = gl_VertexID % 20;
      bool detached = lane < 6 && cloudWind > 0.;
      if (detached) {
        int group = gl_VertexID / 20;
        int slot = lane == 5 ? ${motes} + (group * ${slotStride}) % ${sparks}
                             : ((group * 5 + lane) * ${slotStride}) % ${motes};
        int width = textureSize(cloudBirths, 0).x;
        ivec2 uv = ivec2(2*slot % width, 2*slot / width);
        vec4 birth = texelFetch(cloudBirths, uv, 0);
        vec4 kick = texelFetch(cloudBirths, uv + ivec2(1,0), 0);
        float seconds = max(0., t - birth.w);
        spark = lane == 5 ? 1. : 0.;
        float age = seconds / mix(${moteLife}, ${sparkLife}, spark);
        float speed = length(kick.xyz) / cloudSpan;
        motion = smoothstep(.055, .88, speed) * min(1.,cloudInertia);
        float spin = dot(birth.zx * vec2(1.,-1.), kick.xz) / (cloudSpan*cloudSpan);
        // Sample the eddy at release. Reversing the model or moving the
        // camera leaves the existing particles on their original paths.
        float tangent = spin / max(.045,length(birth.xz)/cloudSpan);
        wake = smoothstep(.06,.42,abs(tangent))*min(1.,cloudInertia);
        float drag = mix(2.8, 3.3, spark);
        vec3 launch = kick.xyz * (mix(.29,.89,spark) * cloudInertia);
        float curl = clamp(7.*spin,-1.,1.) * (.48 + .45*seed.y);
        float lift = motion * cloudSpan * (seed.z-.32) * .14;
        if (wake > 0.) {
          fleck = smoothstep(.57,.98,fract(seed.y*13.7));
          vec3 source = birth.xyz/cloudSpan;
          float phase = dot(source,vec3(5.,21.,-4.)) - 2.3*birth.w;
          float billow = sin(phase) + .42*sin(phase*2.3 + source.z*9.);
          float flow = wake*mix(.54,1.,spark);
          drag = mix(drag, 2.3+1.2*seed.y, flow);
          launch *= mix(1., .62+.36*seed.z+.34*fleck, flow);
          curl = mix(curl, sign(spin)*(1.15+.44*cos(phase)+.35*seed.y), flow);
          lift = mix(lift, cloudSpan*(.052+.24*billow+.08*(seed.z-.5)), flow);
        }
        vec3 path = flight(launch, seconds, drag, curl, lift);
        vec3 base = birth.xyz + path;
        float side = seed.y > .5 ? 1. : -1.;
        float travel = age*age * (.28 + .81*seed.z*seed.z) * mix(1.,.19,spark);
        float strand = 13.*base.y/cloudSpan + 6.*travel - t*.83 + 1.2;
        float bend = sin(strand) + .42*sin(2.*strand + 3.*base.z/cloudSpan);
        vec3 wind = vec3(side*travel, travel*(.13 + .21*side + .25*bend) + .05*age,
                         .22*cos(strand)*age);
        wind += .035 * age * vec3(sin(strand+seed.z*6.), seed.x, cos(strand+seed.x*6.));
        vec3 world = base + wind * cloudWind * cloudSpan;
        mv = viewMatrix * vec4(world, 1.);
        fade = smoothstep(0., .038, age) * (1.-smoothstep(.27,1.,age))
             * smoothstep(-.02,.012,world.y/cloudSpan);
        ridge = kick.w;
        t = birth.w;
        if (spark > .5 && motion > .0) {
          // Most points remain round. A few bright grains stretch briefly
          // after clearing the source, then break back into points.
          float envelope = smoothstep(.02,.17,age)*(1.-smoothstep(.29,.76,age));
          float separation = smoothstep(.025,.16,length(path)/cloudSpan);
          float shutter = mix(.065*(.5+seed.z),.078*fleck*envelope*separation,wake);
          float exposure = min(seconds,shutter*cloudTrails);
          if (exposure > 0.) {
            tail = mat3(viewMatrix) * (path - flight(launch, seconds-exposure, drag, curl, lift));
            midpoint = mat3(viewMatrix) * (path - flight(launch, seconds-.5*exposure, drag, curl, lift));
          }
        }
      }
      float crest = .5 + .5*cos(ridge * 12. - t*1.7 - 2.35);
      float pulse = pow(crest, 14.);
      float warm = smoothstep(.28,.94,crest + .12*(seed.x-.5));
      warm = mix(warm, step(.25,seed.z), spark*motion*.86*(1.-wake));
      vec3 n = normalize(normalMatrix * normal);
      float facing = dot(n, normalize(-mv.xyz));
      // A released mote no longer has a surface normal on the rotating mesh.
      float rim = detached ? .35 : pow(1.-min(1.,abs(facing)),2.);
      float key = detached ? .46 : max(0.,dot(n,vec3(-.66,.65,.37)));
      float glint = pow(seed.x, 25.) * (.56 + .44*sin(3.2*t + seed.y*80.));
      float power = (.24 + .74*key + .94*rim) * mix(.12,1.,smoothstep(-.22,.22,facing));
      if (detached) power = .27 + .25*seed.z + motion*(.31 + spark*.52);
      vec3 ice = _Color.rgb * mix(vec3(.27,.48,1.),vec3(.85,1.25,1.28), key + rim*.5);
      vec3 fire = mix(vec3(1.,.29,.055),vec3(1.36,.89,.37),pulse);
      vec3 tint = mix(ice, fire, warm*cloudWave);
      tint += spark*motion*vec3(.17,.23,.24);
      if (wake > 0.) {
        // Preserve the hue of the surface patch and soften the hot highlights.
        tint += wake*warm*cloudWave*vec3(.0,.19,.12);
        power *= mix(1.,mix(.91,.52+.27*fleck,spark),wake);
      }
      tint += vec3(.4,.48,.5)*glint + vec3(.23,.26,.27)*pulse*cloudWave;
      light = vec4(tint*(.74 + .52*seed.z + .38*glint),
                   _Color.a*power*fade*(.76 + .46*pulse*cloudWave));
      gl_Position = projectionMatrix * mv;
      float pixels = .5 * projectionMatrix[1][1] * geometryViewport.y * cloudSpan / max(.1,-mv.z);
      float diameter = clamp((.0052 + .0048*seed.z + .012*glint) * pixels * cloudSize, 2., 34.);
      diameter = mix(diameter,min(diameter*(.80+.14*fleck),.011*pixels*cloudSize+1.),wake*spark);
      streak = vec3(0., 0., 1.);
      arc = vec2(0.);
      gl_PointSize = diameter;
      if (dot(tail,tail) > 0. && mv.z < -.01) {
        // Project both ends through the same camera. Moving the eye alone
        // cannot generate a streak. Point sprites have a top-left UV origin.
        vec4 back = projectionMatrix * vec4(mv.xyz - tail, 1.);
        vec2 delta = (gl_Position.xy/gl_Position.w - back.xy/max(.01,back.w)) * .5 * geometryViewport;
        float limit = mix(48.,min(26.,4.4*diameter),wake);
        float shorten = min(1., limit/max(.001,length(delta)));
        // Fit a quadratic through the projected middle of the path. Keep
        // only its bend; drag also skews the midpoint along the chord.
        vec4 mid = projectionMatrix * vec4(mv.xyz - midpoint, 1.);
        vec2 offset = .5*delta-(gl_Position.xy/gl_Position.w-mid.xy/max(.01,mid.w))*.5*geometryViewport;
        offset -= delta*dot(offset,delta)/max(.001,dot(delta,delta));
        arc = offset*vec2(2.,-2.)*shorten*shorten/diameter;
        arc *= min(1.,1.4/max(.001,length(arc)));
        delta *= shorten;
        gl_Position.xy -= delta / geometryViewport * gl_Position.w;
        gl_PointSize += max(abs(delta.x),abs(delta.y))+diameter*length(arc);
        streak = vec3(delta.x,-delta.y,gl_PointSize) / diameter;
      }
    }
  `;
  material.fragmentShader = /* glsl */ `
    precision highp float;
    in vec4 light;
    in vec3 streak;
    in vec2 arc;
    out vec4 SV_Target0;
    void main() {
      vec2 d = (gl_PointCoord * 2. - 1.) * streak.z;
      float along = clamp(dot(d,streak.xy)/max(.0001,dot(streak.xy,streak.xy)), -1., 1.);
      d -= along*streak.xy + (1.-along*along)*arc;
      float u = .5+.5*along;
      float stretch = smoothstep(0.,1.,dot(streak.xy,streak.xy));
      float taper = mix(1.,u*u*(.46+.54*u),stretch);
      d /= mix(1.,.3+.7*u,stretch);
      float r2 = dot(d,d);
      float core = 1.-smoothstep(.008,.125,r2);
      float halo = max(1.-r2,0.);
      float glow = mix(.135,.22*u,stretch);
      SV_Target0 = vec4(light.rgb, light.a * (taper*core + glow*halo*halo*halo));
    }
  `;
  function control(label: string, uniform: T.IUniform<number>, min: number, max: number): Edit {
    return { label, value: uniform.value, min, max, step: .05, set(v) { this.value = uniform.value = v; } };
  }
  return {
    emission,
    time,
    span,
    origin,
    controls: [
      control("Point size", size, .4, 2),
      control("Point density", density, .1, 1),
      control("Drift distance", wind, 0, 1.6),
      control("Velocity inheritance", inertia, 0, 2),
      control("Trail length", trails, 0, 2),
      control("Gold sweep", wave, 0, 1),
    ],
  };
}
