import * as T from "three";

// Only the isolated swatches use these shaders. The composed Unity scenes
// still use the exported programs, their original layers and blend states.
export function prepareFlame(material: T.ShaderMaterial) {
  material.depthWrite = false;
  material.side = T.DoubleSide;
  material.forceSinglePass = true;
  material.fragmentShader = /* glsl */ `
    precision highp float;
    uniform sampler2D _MainTex;
    uniform vec4 _Time, _Color;
    uniform float _speed, _scale, _len;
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

    void main() {
      vec2 uv = vs_TEXCOORD0;
      float t = _Time.x * _speed;
      vec4 mask = texture(_MainTex, uv);
      float y = uv.y;
      float sway = noise2D(vec2(uv.x * 2., y * 2.2 - t * 1.9));
      float x = uv.x - .5 + sway * y * .42;
      vec2 flow = vec2(x * 7., y * 3.1 - t * 3.6);
      float tongues = noise2D(flow) + .48 * noise2D(flow * 2.47 + vec2(9., t))
                    + .17 * noise2D(flow * vec2(6.5, 4.2) - t);
      float heat = 1.06 - y * 1.12 - abs(x) * 1.95
                 + (.28 + y * .76) * tongues + .16 * sway;
      heat = pow(max(.0, heat * _scale * 1.7), _len * .5);
      float coverage = smoothstep(.0, .13, heat) * mask.a * _Color.a;
      float foot = .58 * x * x;
      coverage *= smoothstep(foot, foot + .09, y) * (1. - smoothstep(.81, .99, y));
      coverage *= 1. - smoothstep(.34, .5, abs(uv.x - .5));
      vec3 ember = _Color.rgb * (.72 + .62 * heat);
      vec3 gold = _Color.rgb + .74 * _Color.brg;
      vec3 flame = mix(ember, gold, smoothstep(.18, .68, heat));
      flame = mix(flame, vec3(1.18, 1.08, .78) * max(max(_Color.r, _Color.g), _Color.b),
                  smoothstep(.60, .94, heat));
      SV_Target0 = vec4(flame * (.72 + .43 * mask.rgb), coverage);
    }`;
}

const shellVertex = /* glsl */ `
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

function prepareCoreShell(shell: T.ShaderMaterial, index: number) {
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
    in float facing;
    in vec2 drift;
    in vec2 vs_TEXCOORD0;
    out vec4 SV_Target0;
    void main() {
      vec2 uv = vs_TEXCOORD0;
      float large = texture(_NoiseTex, uv + drift * .28).r;
      float fine = texture(_NoiseTex, 3. * uv - drift * .42 + large * .19).r;
      float field = .76 * large + .24 * fine;
      float d = field - _Area;
      float aa = max(.012, fwidth(field));
      float thread = 1. - smoothstep(.0, .035 + aa, abs(d));
      float rim = 1. - abs(facing);
      vec3 plasma = mix(_Color.rgb, _Color1.rgb, smoothstep(.0, .42, d));
      plasma += _Color1.rgb * (thread * .96 + rim * rim * .74);
      float alpha = smoothstep(-aa, aa, d) * (.48 + .45 * fine);
      SV_Target0 = vec4(plasma, max(alpha, thread * .86));
    }`;
}

export function prepareOrb(material: T.ShaderMaterial, name: "energyBallBack" | "energyBallCenter") {
  const u = material.uniforms;
  if (name === "energyBallCenter") {
    // Keep the expanding glow pass. The authored white-on-white gradient
    // otherwise erases the distinction between the two editable shell colors.
    u._Color.value.set([.07, .21, .57, 1]);
    u._Color1.value.set([.52, .97, 1., 1]);
    material.userData.preparePreviewPass = prepareCoreShell;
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
