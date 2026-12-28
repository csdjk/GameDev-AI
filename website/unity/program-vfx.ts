import * as T from "three";
import { slider } from "./behaviors/types";

// Only the isolated swatches use these shaders. The composed Unity scenes
// still use the exported programs, their original layers and blend states.
export function prepareFlame(material: T.ShaderMaterial) {
  material.depthWrite = false;
  material.side = T.DoubleSide;
  material.forceSinglePass = true;
  const curl = material.uniforms.flameCurl = { value: .78 };
  const sparks = material.uniforms.flameSparks = { value: .73 };
  material.userData.studyFields = [
    slider("Flame curl", "火舌卷曲", curl.value, 0, 1.6, .01, v => curl.value = v),
    slider("Rising embers", "飞散火星", sparks.value, 0, 1.6, .01, v => sparks.value = v),
  ];
  material.fragmentShader = /* glsl */ `
    precision highp float;
    uniform sampler2D _MainTex;
    uniform vec4 _Time, _Color;
    uniform float _speed, _scale, _len, flameCurl, flameSparks;
    in vec2 vs_TEXCOORD0;
    out vec4 SV_Target0;

    // Evaluate the four corners together, without a sine hash or an octave loop.
    float noise2D(vec2 p) {
      vec2 f = fract(p);
      f = f*f*(3. - 2.*f);
      vec4 h = dot(floor(p), vec2(1., 37.)) + vec4(0., 1., 37., 38.);
      h = fract(h * .1031);
      h *= h + 33.33;
      h = fract(h * (h + h));
      vec2 row = mix(h.xz, h.yw, f.x);
      return mix(row.x, row.y, f.y) - .5;
    }

    float embers(vec2 uv, float t) {
      vec2 p = uv * vec2(14., 6.);
      p.y -= t * (4.5 + 2. * fract(floor(p.x) * .397));
      vec2 cell = floor(p);
      vec2 q = fract(p) - .5;
      float seed = fract(dot(cell, vec2(.8121, .6309)) * 9.471);
      q.x += .27 * sin(6.28 * seed + t * 4.);
      q.x -= q.y * .42 * cos(t + seed * 19.);
      q.y *= .87;
      float r = dot(q,q);
      return smoothstep(.62, .95, seed) * (1.6 * exp(-r * 210.) + .28 * exp(-r * 34.));
    }

    void main() {
      vec2 uv = vs_TEXCOORD0;
      float t = _Time.x * _speed;
      vec4 mask = texture(_MainTex, uv);
      float y = uv.y;
      float x = uv.x - .5;
      vec2 wind = vec2(x * 3., y * 2.9 - t * 2.7);
      float bend = noise2D(wind) + .28 * sin(y * 8. - t * 5.2);
      float dx = x + flameCurl * (.045 + .31 * y) * bend;
      vec2 flow = vec2(dx * 8.8, y * 3.9 - t * 5.);
      float warp = noise2D(flow * .86);
      flow += flameCurl * vec2(warp * .8, bend * .63);
      float tongues = noise2D(flow) + .46 * noise2D(flow * 2.21 + vec2(9., t))
                    + .19 * noise2D(flow * vec2(4.6, 3.9) - t);
      float base = y - 1.02 * dx * dx;
      float envelope = .97 - 1.19 * y - abs(dx) * (2.14 + .55 * y);
      float field = envelope + (.28 + y * .64) * tongues + .12 * bend;
      float heat = pow(max(.0001, field), max(.1, _len * .47)) * _scale * 1.92;
      float border = smoothstep(.006, .065, base) * (1. - smoothstep(.36, .50, abs(x)))
                   * (1. - smoothstep(.83, .99, y));
      float flecks = flameSparks * (embers(vec2(dx, y), t) + embers(uv * 1.38, t + 2.67))
                   * smoothstep(.08, .38, y);
      float body = smoothstep(.047, .11, heat);
      float haze = .28 * smoothstep(-.32, .16, field) * smoothstep(0., .39, _scale);
      float coverage = clamp(body + haze + flecks, 0., 1.) * border * mask.a * _Color.a;
      vec3 gold = _Color.rgb + .55 * _Color.brg;
      float peak = max(max(_Color.r, _Color.g), _Color.b);
      vec3 flame = mix(.86 * _Color.rgb, 1.22 * gold, smoothstep(.08, .34, heat));
      flame = mix(flame, (vec3(1.24, 1.05, .31) * peak + .21 * gold),
                  smoothstep(.39, .46, heat + .06 * tongues));
      flame = mix(flame, vec3(1.58,1.43,1.03) * peak, smoothstep(.53, .82, heat));
      flame += .54 * _Color.bgr * (1. - smoothstep(.025,.11,base)) * body;
      SV_Target0 = vec4((flame + flecks * gold) * (.67 + .4 * mask.rgb), coverage);
    }`;
}

// Sample the assigned sprite sheet at the original rate. Ejected fragments
// share its time origin and row/column count, including during a paused seek.
export function prepareBurst(material: T.ShaderMaterial) {
  const ejection = material.uniforms.burstSparks = { value: .92 };
  material.userData.studyFields = [
    slider("Ejected sparks", "迸射火星", ejection.value, 0, 2, .01, v => ejection.value = v),
  ];
  material.fragmentShader = material.fragmentShader
    .replace("void main()", `
      uniform float burstSparks;
      float ejecta(vec2 p, float frame, float sectors) {
        float a = atan(p.y,p.x+.000001) * (.15915494 * sectors);
        float seed = fract(sin(floor(a) * 831.47 + sectors) * 486.271);
        float r = length(p);
        float speed = fract(seed * 19.18);
        float age = max(0., frame - seed * .16);
        float radius = (.16 + .37 * speed) * (1. - exp(-6.8 * age));
        float ray = abs(fract(a) - .20 - .6 * seed) * r / sectors;
        float tail = abs(radius-r) / (.003+.015 * seed);
        return seed * exp(-ray * 2380. - tail * tail) * smoothstep(.03,.14,age) * (1.-smoothstep(.45,1.,age));
      }
      void main()`)
    .replace("SV_Target0.w = u_xlat0.w;", `
      float cycle = max(1., abs(_HorizontalAmount * _VerticalAmount));
      // The source addresses row zero at the bottom of its repeating texture.
      float age = fract((_Time.y * _Speed - abs(_HorizontalAmount)) / cycle);
      vec2 q = vs_TEXCOORD0.xy - .5;
      q.y += age * age * .13;
      float fragment = ejecta(q, age, 91.) + ejecta(q, age, 48.);
      float fade = 1. - smoothstep(.42,.5, max(abs(q.x),abs(vs_TEXCOORD0.y-.5)));
      float flash = exp(-dot(q,q)*14.) * (1. - smoothstep(.01,.58,age));
      float light = burstSparks * fade * (fragment * 2.35 + .29 * flash);
      SV_Target0.rgb = mix(SV_Target0.rgb * 1.07, vec3(1.83,.97,.40) * _Color.rgb, min(1.,light));
      SV_Target0.w = min(1., u_xlat0.w + light);`);
}

export const shellVertex = /* glsl */ `
  uniform mat4 modelViewMatrix, projectionMatrix;
  uniform mat3 normalMatrix;
  uniform vec4 _MainTex_ST;
  in vec3 position, normal;
  out highp float facing;
  out highp vec2 vs_TEXCOORD0;
  void main() {
    vec4 eye = modelViewMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * eye;
    facing = dot(normalize(normalMatrix * normal), normalize(-eye.xyz));
    // Both sphere meshes have UV cuts. Project the unit direction instead;
    // a twist in Z keeps the front and rear fields from coinciding.
    vec3 n = normalize(position);
    vec2 flow = .5 + .43 * n.xy + n.z * (vec2(.23, -.10) + .28 * vec2(n.y, -n.x));
    vs_TEXCOORD0 = flow * _MainTex_ST.xy + _MainTex_ST.zw;
  }`;

function prepareCoreShell(shell: T.ShaderMaterial, index: number, vortex = false) {
  if (index !== 1) return;
  shell.vertexShader = shellVertex.replace("void main() {", `
    uniform vec4 _Time;
    uniform float _Speed;
    out highp vec2 drift;
    void main() {
      float t = _Time.y * _Speed;
      drift = vec2(sin(t), cos(t));`);
  shell.fragmentShader = /* glsl */ `
    precision highp float;
    uniform sampler2D _NoiseTex;
    uniform vec4 _Color, _Color1;
    uniform float _Area;
    ${vortex ? 'uniform float shellTwist;' : ''}
    in float facing;
    in vec2 drift;
    in vec2 vs_TEXCOORD0;
    out vec4 SV_Target0;
    void main() {
      vec2 uv = vs_TEXCOORD0;
      ${vortex ? `
        vec2 axis = uv - .5;
        float angle = shellTwist * (dot(axis, axis) * 2.5 + .12 * drift.x);
        float c = cos(angle), s = sin(angle);
        uv = .5 + mat2(c, s, -s, c) * axis;` : ""}
      float large = texture(_NoiseTex, uv + drift * .28).r;
      float fine = texture(_NoiseTex, 3. * uv - drift * .42 + large * .19).r;
      float field = ${vortex ? ".86 * large + .14 * fine" : ".76 * large + .24 * fine"};
      float d = field - _Area;
      float aa = max(.012, fwidth(field));
      float thread = 1. - smoothstep(.0, ${vortex ? ".017" : ".035"} + aa, abs(d));
      float rim = 1. - abs(facing);
      vec3 plasma = mix(_Color.rgb, _Color1.rgb, smoothstep(.0, .42, d));
      plasma += _Color1.rgb * (thread * .96 + rim * rim * .74);
      float alpha = smoothstep(-aa, aa, d) * (.48 + .45 * fine);
      ${vortex ? `
        float ridge = abs(field - _Area - .095 - .041 * (fine - .5));
        float fringe = 1. - smoothstep(.004, .021 + .5 * aa, ridge);
        plasma = mix(_Color.rgb * (.67 + .73 * fine) + _Color1.rgb * rim * .38, _Color1.rgb * 1.34, thread);
        plasma += _Color1.bgr * (.52 * fringe + .34 * pow(max(0., rim), 3.));
        alpha = max(alpha, fringe * .66);` : ""}
      SV_Target0 = vec4(plasma, max(alpha, thread * .86));
    }`;
}

export function prepareOrb(material: T.ShaderMaterial, name: "energyBallBack" | "energyBallCenter", vortex = false) {
  const u = material.uniforms;
  if (name === "energyBallCenter") {
    // Keep the expanding glow pass. The authored white-on-white gradient
    // otherwise erases the distinction between the two editable shell colors.
    u._Color.value.set([.07, .21, .57, 1]);
    u._Color1.value.set([.52, .97, 1., 1]);
    material.userData.preparePreviewPass = prepareCoreShell;
    if (vortex) {
      const twist = u.shellTwist = { value: 2.18 };
      u._Strength.value = .93;
      u._GlowRange.value = .148;
      u._GlowColor.value.set([.26, .34, .91, .72]);
      u._Color.value.set([.16, .047, .55, 1]);
      u._Color1.value.set([.23, .92, 1, 1]);
      material.userData.studyFields = [
        slider("Vortex twist", "涡旋扭转", twist.value, -4, 4, .01, v => twist.value = v),
      ];
      material.userData.preparePreviewPass = (shell: T.ShaderMaterial, index: number) => {
        shell.uniforms.shellTwist = twist;
        prepareCoreShell(shell, index, true);
      };
    }
    return;
  }

  // The original simplex field and time/UV controls stay intact. Retain its
  // continuous value for the luminous contour before the binary coverage test.
  u._Area.value = .27;
  u._Color.value.set([.14, .62, 1., 1]);
  material.vertexShader = shellVertex;
  const split = material.fragmentShader.indexOf("u_xlatb0 = u_xlat0.x>=_Area;");
  if (split < 0) throw Error("Energy ball simplex threshold not found");
  material.fragmentShader = material.fragmentShader.slice(0, split)
    .replace("in highp vec2 vs_TEXCOORD0;", "in highp float facing;\nin highp vec2 vs_TEXCOORD0;")
    + /* glsl */ `
      float d = u_xlat0.x - _Area;
      float aa = max(.024, fwidth(d));
      float rim = 1. - abs(facing);
      float edge = 1. - smoothstep(.0, .12 + aa, abs(d));
      float veil = smoothstep(-aa, aa, d);
      vec3 deep = _Color.rgb * _Color.rgb * (.44 + .7 * rim);
      vec3 glow = _Color.rgb + .28 * _Color.gbr;
      vec3 color = mix(deep, glow, edge) + _Color.rgb * (rim * rim + .38 * edge);
      float alpha = max(veil * (.38 + .49 * rim), edge * .95);
      SV_Target0 = vec4(color, alpha * (1. - smoothstep(.94, 1., _Area)));
    }`;
}
