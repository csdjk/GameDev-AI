import * as T from "three";
import { length as bladeLength } from "../../tide-cut/src/motion";
import { profile } from "../../tide-cut/src/sword";
import { FPS } from "./pose";
import { flameBrush } from "./brush";
import type { createRisingFlame } from "./performer";

type Fighter = Awaited<ReturnType<typeof createRisingFlame>>;
const turn = Math.PI * 2;
export const centerY = 1.54;
export const radius = 1.33;
export const planeZ = 0.27;

export type FireSettings = {
  flames: boolean;
  flameWidth: number;
  curl: number;
  trails: number;
  embers: number;
  flare: number;
};

// Store the moving edge, its outward vector and the time it passed. The
// bottom of the sweep is sampled more densely than the steady rise so the
// trail follows the point even when a render frame is skipped.
function trace(fighter: Fighter) {
  const path = [];
  const { tip, guard } = fighter;
  for (let f = 38; f <= 49; f += f < 45 ? 1 / 12 : 1 / 4) {
    fighter.sample(f / FPS);
    const angle = Math.atan2(-tip.x, centerY - tip.y);
    if (path.length && angle <= path[path.length - 1].angle) continue;
    path.push({
      angle,
      f,
      tip: tip.clone(),
      dir: tip.clone().sub(guard).normalize(),
    });
  }
  return path;
}

function trailGeometry(path: ReturnType<typeof trace>) {
  const columns = 336;
  const geometry = new T.PlaneGeometry(1, 1, columns, 12);
  const { uv, position, normal } = geometry.attributes;
  const time = new T.BufferAttribute(new Float32Array(uv.count), 1);
  const p = new T.Vector3(),
    d = new T.Vector3();
  const start = path[0].angle;
  const ignition = path.find((s) => s.f >= 46)!.angle;
  let index = 1;
  for (let i = 0; i <= columns; i++) {
    const a = start + (turn * i) / columns;
    while (index < path.length - 1 && path[index].angle < a) index++;
    const prev = path[index - 1],
      next = path[index];
    const w = T.MathUtils.clamp(
      (a - prev.angle) / (next.angle - prev.angle),
      0,
      1,
    );
    p.lerpVectors(prev.tip, next.tip, w);
    d.lerpVectors(prev.dir, next.dir, w).normalize();
    const f = T.MathUtils.lerp(prev.f, next.f, w);
    // After ignition the front runs ahead of the tip and closes behind the back.
    const born =
      a < ignition
        ? f
        : T.MathUtils.mapLinear(a, ignition, start + turn, 46, 52);
    for (let j = i; j < uv.count; j += columns + 1) {
      position.setXYZ(j, p.x, p.y, p.z);
      normal.setXYZ(j, d.x, d.y, d.z);
      time.setX(j, born);
    }
  }
  geometry.setAttribute("passed", time);
  return geometry;
}

// The recovery crosses the same angle twice. Sample it in time rather
// than projecting it onto the ring, so the short trail turns with the wrist.
function returnGeometry(fighter: Fighter) {
  const columns = 116;
  const geometry = new T.PlaneGeometry(1, 1, columns, 4);
  const { uv, position, normal } = geometry.attributes;
  const time = new T.BufferAttribute(new Float32Array(uv.count), 1);
  const direction = new T.Vector3();
  for (let i = 0; i <= columns; ++i) {
    const f = 87 + i / 4;
    fighter.sample(f / FPS);
    const { tip, guard } = fighter;
    direction.subVectors(tip, guard).normalize();
    for (let j = i; j < uv.count; j += columns + 1) {
      position.setXYZ(j, tip.x, tip.y, tip.z);
      normal.setXYZ(j, direction.x, direction.y, direction.z);
      time.setX(j, f);
    }
  }
  geometry.setAttribute("passed", time);
  return geometry;
}

const vertexShader = /* glsl */ `
  attribute float passed;
  uniform float frame, startAngle, width, curl, burst, streak;
  uniform vec3 base, tip;
  uniform mat4 steel;
  uniform int layer;
  varying vec3 brush;
  varying vec3 heat;
  const float TAU = 6.2831853;
  void main(){
    float a = (layer==2 || layer==4) ? .89*uv.x : uv.x * TAU + startAngle;
    float t = frame / 30.;
    float v = uv.y * 1.56 - .45;
    float flow = t * 1.32 + smoothstep(41.,56.,frame) * .84;
    float crest = smoothstep(42.,50.,frame)*(1.-smoothstep(68.,88.,frame));
    float phase = a - flow;
    float wave = sin(7.*phase + 2.1*t) + .58*sin(11.*a - 12.5*t) + .26*cos(17.*a+6.8*t);
    float fold = sin(5.*phase-4.2*t) + .4*sin(14.*phase+1.2*t);
    float release = smoothstep(42.,47.5,frame);
    float age = frame-passed;
    float end = smoothstep(51.,53.,frame);
    float tail = smoothstep(85.,110.,frame);
    float breakAt = .4+.21*sin(5.*a+2.4)+.15*cos(9.*a-1.)+.09*sin(19.*a+.8);
    float tear = clamp(breakAt + .09*sin(12.*a+6.*v+2.*wave),.11,.7);
    float loss = smoothstep(tear-.11,tear+.25,tail);
    float head = smoothstep(-.1,.32,age);
    float front = mix(head * smoothstep(0.,.065,uv.x),1.,end);
    float pressure = (1.-loss) * front;
    vec2 outwards = vec2(-sin(a),-cos(a));
    vec2 along = vec2(outwards.y,-outwards.x);
    float bottom = smoothstep(.48,1.,-outwards.y);
    float shape = .75 + curl*(.25+.12*wave+.13*fold);
    float swell = sin(2.*a-1.3*flow+.8)*.08 + .075*sin(5.*a-2.*flow-.7);
    float breadth = (.70 + swell + .105*sin(phase*3. + .6) + .1*crest) * mix(1.,.48,bottom) * width;
    breadth *= (1.+.29*burst) * (.12+.88*pressure);
    // Drive the inside edge too. A perfectly round hole makes the
    // painterly contour look like a texture on a rigid hoop.
    float pulse = (.019*wave + .026*fold + .039*sin(3.*phase+.8));
    float r = ${radius} + pulse*curl + .012*sin(3.*a+1.6) - .085*(width-1.) - .048*crest;
    float thickness = breadth * v * clamp(shape,.45,1.3);
    // The tips curl over as the hot air rises. Let extra width feed the
    // shoulders of a tongue instead of pushing its point past the frame.
    float overflow = max(0.,thickness-.29);
    float cap = .37-.17*smoothstep(.52,1.,outwards.y);
    thickness -= overflow*overflow/(overflow+cap);
    float offset = curl * max(v,0.) * (.062*fold + .036*wave-.22);
    float z = .13*sin(3.*phase+t) + .04*wave + .13*cos(2.*a-flow);
    vec3 anchor = position + normal*(thickness-.135*width*head);
    anchor.y = max(.025,anchor.y);
    vec3 p = vec3(outwards * (r+thickness) + along*offset, z + .22*thickness*fold);
    p += vec3(0.,${centerY},${planeZ});
    // A shorter fold wraps back through the depth of the plume. From the
    // side the burning edge remains visible between the separated sheets.
    if(layer==1){
      // A shorter inner lick breaks off the edge as the wrist turns over,
      // then merges into the folded sheet when the front reaches the crest.
      anchor -= normal*(.33+.075*wave+thickness*.41);
      anchor.z -= .05;
      float split = smoothstep(39.,40.,frame)*smoothstep(0.,.46,age)*
        (1.-smoothstep(1.7,4.9,age))*smoothstep(-.32,.62,wave+.36);
      pressure *= mix(split,1.,release);
      p.xy -= outwards * (thickness*.62+(.028+.064*fold)*curl*width);
      p.z += thickness*(1.04+.4*fold)-.13;
      p.xy += outwards * (.042+.02*wave);
      phase += 1.36;
    }
    p = mix(anchor,p,max(release,smoothstep(46.,47.6,passed)));
    float buoyancy = .43-.34*smoothstep(.4,1.,outwards.y);
    p.xy += tail*(outwards*(.13+.035*wave)+vec2(.012,buoyancy)+along*(.2+.13*wave))*tail;
    p.z += tail*.19*wave;
    p.y = max(.008,p.y);
    float s = phase/TAU*3.+.009*wave;
    float light = pressure;
    float tall = 1.;
    if(layer==2){
      vec3 axis = normalize(tip-base);
      vec3 up = normalize(vec3(-axis.y,axis.x,0.));
      float k = 1.-uv.x;
      float fuel = smoothstep(24.,35.,frame);
      float lift = smoothstep(0.,.56,k) * (1.-smoothstep(.62,1.,k));
      float free = smoothstep(34.9,36.2,frame);
      float bladeLength = length(tip-base);
      p = mix(base,tip,k);
      p += axis * lift * (.12+.16*free) * v;
      p += up * (v-.17) * width * (.048+.28*fuel)*lift*bladeLength;
      p.z += .018+lift*.052*fold*v;
      p.y = max(.012,p.y);
      s = .42*uv.x + .47*t - .009*wave;
      // During the cut the flame fans out, leaving a narrow incandescent
      // edge on the actual steel all the way up to the point.
      float sharpen = smoothstep(38.2,40.8,frame);
      vec3 edge = (steel*vec4(position,1.)).xyz;
      p = mix(p,edge,sharpen);
      light = smoothstep(23.,28.,frame)*(1.-smoothstep(84.,107.,frame)) * smoothstep(0.,.17,k)*(1.-smoothstep(.83,1.,k)*(1.-sharpen));
      tall = .91+.11*wave;
      loss=0.;
    }
    // A separate, wind-stretched plume. Its root stays on exposed steel
    // and its tail follows the low pass before the cut turns skyward.
    if(layer==4){
      float u = uv.x;
      float strike = smoothstep(38.,41.,frame);
      float travel = smoothstep(32.,36.,frame);
      float cooling = smoothstep(40.5,44.5,frame);
      float arc = sin(3.14159*u);
      float bend = sin(10.*u-15.*t) + .34*sin(19.*u-26.*t);
      float reach = (.45+1.22*travel)*(1.-.45*cooling);
      float free = smoothstep(34.8,36.6,frame);
      vec3 anchor = mix(base,tip,.32+.38*free);
      anchor = mix(anchor,vec3(-.74,.118,.21),smoothstep(40.,41.6,frame));
      p = anchor + vec3(u*reach,0.,.04+.18*u+.12*arc);
      p.y += u*(.24*strike-.095) - arc*(.29-.27*strike) + .049*bend*arc*curl;
      p.x += v*(.74*arc+.12)*free;
      p.y += (v-.08)*(.11+.53*travel)*width*(.33+.67*arc);
      p.y = max(.024,p.y);
      p.z += .08*arc*bend*v;
      s = .53*(1.-u) + t*.99;
      tall = 1.+.18*bend;
      light = smoothstep(31.5,35.,frame)*(1.-cooling)*smoothstep(0.,.21,u)*(1.-smoothstep(.78,1.,u));
      loss = .3*cooling;
    }
    // Each column stores the edge direction at the instant it crossed
    // this angle. Keep just a sliver of the last two frames of steel.
    if(layer==5){
      float span = uv.y;
      p = position - normal * (.96*span);
      float elapsed = max(0.,age) / max(.01,2.2*streak);
      float falloff = 1.-smoothstep(.0,1.,elapsed);
      float slice = smoothstep(39.6,41.,frame)*(1.-smoothstep(45.,47.,frame));
      slice *= 1.-smoothstep(45.7,46.,passed);
      if(passed>80.){
        float flick = smoothstep(87.,92.,passed)*(1.-smoothstep(94.,99.,passed));
        float turn = smoothstep(103.,106.,passed)*(1.-smoothstep(111.,115.,passed));
        slice = .89*flick+.68*turn;
      }
      light = slice * falloff * smoothstep(-.02,.16,age);
      s = elapsed;
      v = span;
      loss = 0.;
    }
    // The leading crest unfurls from the blade, then overtakes it.
    // Keep a clear aperture through the impact, even at full brightness.
    if(layer==3){
      float open = smoothstep(43.,53.,frame);
      float reach = smoothstep(42.,51.,frame);
      float j = uv.x;
      float tipAngle = 1.48 + 4.85*reach;
      float spin = mix(.32 + 2.46*open,tipAngle,j);
      float envelope = smoothstep(0.,.29,j)*(1.-smoothstep(.85,1.,j));
      float radius = 1.32 + .29*(1.-open) + .064*sin(spin*3.+.4) - .15*open;
      radius -= .31*smoothstep(.53,.98,cos(spin));
      float h = radius + (v-.23)*(.42+.35*width)*(1.-.45*open)*envelope;
      spin -= (.35-.14*open)*(v-.12)*envelope;
      p = vec3(-h*sin(spin),max(.014,${centerY}-h*cos(spin)),.51+.24*open+.062*sin(3.*spin-2.*open));
      s = spin*.32-.38*open;
      wave = sin(spin*5.-open*4.6);
      tall = 1.02;
      light = smoothstep(42.,44.,frame) * (1.-smoothstep(47.,53.,frame))*smoothstep(0.,.16,envelope);
      loss = .24*open;
    }
    brush = vec3(s,v,tall);
    heat = vec3(light,loss,wave);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D contours;
  uniform float frame, curl, burst;
  uniform int layer;
  varying vec3 brush;
  varying vec3 heat;
  void main(){
    float v = brush.y;
    float t = frame/30.;
    float u = brush.x;
    // Let the advancing heat bend the outer hooks without scalloping the
    // inner edge. Both color boundaries follow the same moving silhouette.
    if(layer==5){
      float rim = exp2(-54.*abs(u-.16))+.45*exp2(-74.*abs(u-.52));
      float slash = (1.-smoothstep(.35,1.,v)) * heat.x;
      float edge = exp2(-55.*abs(v-.012))+.48*exp2(-88.*abs(v-.13));
      float strength = frame>80. ? (.29+.35*rim+.78*edge)*slash : (.34+.68*rim)*slash;
      if(frame>80.) rim = min(1.,rim+.78*edge);
      gl_FragColor = vec4(mix(vec3(1.5,.18,.014),vec3(4.,2.,.48),rim),strength);
      #include <colorspace_fragment>
      gl_FragColor.rgb *= strength;
      return;
    }
    float flare = sin(31.4159265*u-7.*t+v*9.);
    float lift = max(.0,v);
    float bent = u + curl * lift * (.016*flare + .023*cos(u*18.849556+4.*t));
    float h = v / (brush.z * (1.+curl*(.113*flare+.067*cos(bent*56.54867+t*9.))));
    float coat = (texture2D(contours,vec2(bent,h)).r-.5)*.1;
    float flame = (texture2D(contours,vec2(bent,h*1.29+.006)).g-.5)*.1;
    float aa = clamp(.6*fwidth(h),.002,.026);
    float seam = h;
    if(layer<2){
      float billow = sin(u*37.6991+5.*t)+.54*sin(u*69.115-6.*t);
      seam += curl*.027*billow;
    }
    float edge = min(coat,seam);
    float erode = heat.y*.046 + (1.-heat.x)*.025;
    float core = min(flame,seam-.012) - erode;
    edge -= erode;
    float mask = smoothstep(-.019-aa,-.019+aa,edge) * smoothstep(.1,.58,heat.x);
    float yellow = smoothstep(-aa,aa,core);
    float interior = smoothstep(-aa,aa,edge);
    float lip = smoothstep(.021-aa,.021+aa,edge);
    float tipLight = smoothstep(.042,.24,h+.043*heat.z);
    float vein = 1.-smoothstep(.004,.017+aa,abs(core+.008));
    vec3 red = mix(vec3(.84,.008,.001),vec3(1.64,.094,.001),clamp(.79+.2*heat.z-.68*h,0.,1.));
    vec3 gold = mix(vec3(1.83,.60,.002),vec3(2.28,1.25,.055),1.-smoothstep(.01,.24,h+.073*heat.z));
    gold *= 1.+.07*heat.z;
    vec3 color = mix(red,gold,yellow);
    color *= 1.-.8*vein;
    color = mix(color,vec3(3.1,2.14,1.14),(1.-lip)*tipLight);
    color = mix(vec3(.049,.002,.001),color,interior);
    float flash = min(.64,burst*.55)*(1.-smoothstep(44.,47.,frame));
    color = mix(color,vec3(3.8,1.6,.38),flash*interior*yellow);
    vec3 halo = vec3(.49,.045,.002) * exp2(-7.4*abs(v-.095)) * heat.x;
    if(layer==0) {
      // Rim spill follows the breaks and flares rather than tracing a
      // hard, unbroken circle behind the individual tongues.
      float spill = .51 + .24*heat.z + .25*yellow;
      halo += vec3(.24,.019,.001)*max(0.,spill)*exp2(-3.6*abs(v-.34))*heat.x;
    }
    halo *= smoothstep(-.45,-.07,v)*(1.-smoothstep(.44,1.,v));
    if(layer==1) halo *= .16;
    if(layer==2){
      float line = abs(v-.17);
      float sharpen = smoothstep(38.2,40.8,frame);
      float energy = heat.x * (.59+.41*(1.-smoothstep(45.,55.,frame)));
      mask = mix(mask, (1.-smoothstep(.022,.09,line))*energy,sharpen);
      color = mix(color,vec3(4.1,1.48,.17),sharpen);
      halo = mix(halo,vec3(.74,.073,.003)*energy*exp2(-line*11.),sharpen);
    }
    if(layer==3){
      float arc = v + .021*heat.z;
      float edgeLight = 1.-smoothstep(.005,.029+aa,abs(arc+.095));
      float ribbon = smoothstep(-.19,-.16,arc)*(1.-smoothstep(.049,.064,arc));
      color = mix(color,vec3(1.76,.29,.007)+edgeLight*vec3(3.4,2.3,.86),ribbon);
      mask = max(mask,ribbon) * heat.x * min(1.,burst*1.6);
      halo *= burst;
    }
    gl_FragColor = vec4(color,mask);
    #include <colorspace_fragment>
    gl_FragColor.rgb = gl_FragColor.rgb * mask + halo * (1.-mask);
  }
`;

export function makeFire(fighter: Fighter) {
  const path = trace(fighter);
  const geometry = trailGeometry(path);
  const edge = new T.PlaneGeometry(1, 1, 72, 10);
  const { uv, position } = edge.attributes;
  for (let i = 0; i < uv.count; i++) {
    const u = 1 - uv.getX(i),
      section = profile(u);
    position.setXYZ(
      i,
      bladeLength * u,
      section.back - section.width + (uv.getY(i) - 0.4) * 0.93,
      0,
    );
  }
  edge.setAttribute(
    "passed",
    new T.BufferAttribute(new Float32Array(edge.attributes.uv.count), 1),
  );
  const contours = flameBrush();
  const uniforms = {
    contours: { value: contours },
    frame: { value: 0 },
    startAngle: { value: path[0].angle },
    width: { value: 1 },
    curl: { value: 1 },
    burst: { value: 0 },
    streak: { value: 1 },
    base: { value: fighter.guard },
    tip: { value: fighter.exposedTip },
    steel: { value: fighter.blade.matrixWorld },
  };
  function layer(id: number, geo: T.BufferGeometry, name: string) {
    const material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...uniforms, layer: { value: id } },
      side: T.DoubleSide,
      transparent: true,
      forceSinglePass: true,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
    });
    const mesh = new T.Mesh(geo, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = id === 1 ? 3 : 4;
    return mesh;
  }
  const main = layer(0, geometry, "Rising arc");
  const fold = layer(1, geometry, "Rolling flame");
  const blade = layer(2, edge, "Kindled blade");
  const plume = layer(4, edge, "Wake of the draw");
  const sweep = layer(5, geometry, "Steel afterimage");
  sweep.renderOrder = 3;
  const flick = layer(5, returnGeometry(fighter), "Returning edge");
  flick.renderOrder = 3;
  const fan = layer(3, geometry, "Expanding flame");
  fan.renderOrder = 5;
  return {
    path,
    main,
    fold,
    blade,
    plume,
    sweep,
    flick,
    fan,
    draw(f: number, settings: FireSettings, flash: number) {
      sweep.visible = f > 39.6 && f < 47 && settings.trails > 0;
      uniforms.streak.value = settings.trails;
      flick.visible = f > 87 && f < 119 && settings.trails > 0;
      plume.visible = f > 29 && f < 44.5;
      main.visible = f > 38 && f < 111;
      fold.visible = f > 39 && f < 111;
      blade.visible = f > 23 && f < 107;
      fan.visible = f > 42 && f < 53 && flash > 0;
      uniforms.frame.value = f;
      uniforms.width.value = settings.flameWidth;
      uniforms.curl.value = settings.curl;
      uniforms.burst.value = flash;
    },
    dispose() {
      contours.dispose();
      geometry.dispose();
      edge.dispose();
      flick.geometry.dispose();
      for (const mesh of [main, fold, blade, plume, sweep, flick, fan])
        mesh.material.dispose();
    },
  };
}
