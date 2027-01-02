import * as T from "three";
import { length as bladeLength } from "../../tide-cut/src/motion";
import { profile } from "../../tide-cut/src/sword";
import { flameBrush } from "./brush";
import { latchFrame } from "./pose";
import { close, continueCut, frontAt, recordBlade, type Fighter, type Samples, type Section } from "./path";

export type FireSettings = {
  flames: boolean;
  flameWidth: number;
  curl: number;
  trails: number;
  embers: number;
  flare: number;
};

function ribbon(
  columns: number,
  rows: number,
  write: (i: number, v: number, p: T.Vector3, dir: T.Vector3) => void,
) {
  const geo = new T.PlaneGeometry(1, 1, columns - 1, rows);
  const { position, normal, uv } = geo.attributes;
  const p = new T.Vector3(),
    d = new T.Vector3();
  for (let j = 0; j < position.count; ++j) {
    write(j % columns, uv.getY(j), p, d);
    position.setXYZ(j, p.x, p.y, p.z);
    normal.setXYZ(j, d.x, d.y, d.z);
  }
  return geo;
}

function stations(geo: T.BufferGeometry, columns: number, data: (i: number) => number[]) {
  const table = Array.from({ length: columns }, (_, i) => data(i));
  const buffer = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < buffer.length / 3; ++i) buffer.set(table[i % columns], 3 * i);
  geo.setAttribute("station", new T.BufferAttribute(buffer, 3));
  return geo;
}

// Each column is the swept edge at one measured instant. A reverse seek
// only changes the age of those columns, never the shape or the emitter.
function bladeHistory(samples: Samples) {
  const geo = ribbon(samples.length, 10, (i, v, p, dir) => {
    const { guard, tip, back } = samples[i];
    const k = 0.09 + v * 1.04;
    p.lerpVectors(guard, tip, k);
    p.addScaledVector(back, -0.055 * k * (1 - k) * Math.min(1, guard.distanceTo(tip)));
    dir.subVectors(tip, guard).normalize();
  });
  return stations(geo, samples.length, (i) => {
    const s = samples[i];
    return [s.f, s.length, s.speed];
  });
}

function arcGeometry(path: Section[]) {
  const geo = ribbon(path.length, 12, (i, _v, p, dir) => {
    p.copy(path[i].tip);
    dir.copy(path[i].dir);
  });
  return stations(geo, path.length, (i) => {
    const s = path[i];
    return [s.f, s.progress, s.expires];
  });
}

function liveEdge() {
  return ribbon(81, 10, (i, _v, p, d) => {
    const k = i / 80;
    const section = profile(k);
    p.set(bladeLength * k, section.back - section.width, 0);
    d.set(0, -1, 0);
  });
}

const common = /* glsl */ `
  uniform float frame, width, curl, burst, streak;
  varying vec4 paint;
  varying vec3 shading;
  const float tau = 6.283185307;
`;

const vertex =
  common +
  /* glsl */ `
  uniform vec3 base, tip;
  uniform mat4 steel;
  uniform float front;
  attribute vec3 station;
  void main(){
    float t=frame/30.;
    float v=uv.y;
    float age=frame-station.x;
    vec3 p=position;
    #ifdef LIVE_EDGE
      // At the mouth, only exposed steel is hot. The whole cutting edge
      // becomes the leading boundary of the wake as it clears the sheath.
      float k=uv.x;
      float outOfSheath=smoothstep(34.85,35.65,frame)*(1.-smoothstep(103.,105.,frame));
      float open=length(tip-base);
      vec3 axis=(tip-base)/max(.001,open);
      vec3 across=normalize(vec3(-axis.y,axis.x,.14));
      vec3 metal=(steel*vec4(position,1.)).xyz;
      p=mix(mix(base,tip,k),metal,outOfSheath);
      float hot=smoothstep(18.,29.,frame)*(1.-smoothstep(81.,103.,frame));
      // One short glint recedes with the last exposed span of steel.
      float beforeLatch=${latchFrame}.-frame;
      hot+=.86*smoothstep(.0,.6,beforeLatch)*(1.-smoothstep(3.,6.,beforeLatch));
      float power=smoothstep(26.,36.,frame)*(1.-smoothstep(46.,56.,frame));
      float skirt=.75+.25*sin(13.*k+15.*t);
      float span=(v-.28)*(.11+power*.56*width*skirt*(.3+.7*k))*min(1.,open*4.);
      float gust=max(0.,span)*smoothstep(31.,35.,frame)*(1.-smoothstep(38.,42.,frame));
      p+=across*span+axis*(.32*span+.94*gust);
      p.z+=.018+.048*power*sin(k*8.+t*14.)*v;
      paint=vec4(.57*(1.-k)-t*.88,v-.28,hot*smoothstep(.01,.15,k),power);
      shading=vec3(k,span,skirt);
    #elif defined(HISTORY)
      float speed=smoothstep(.04,.85,station.z);
      float mainPass=smoothstep(36.,40.,station.x)*(1.-smoothstep(46.45,49.,station.x));
      float flick=smoothstep(79.,83.,station.x)*(1.-smoothstep(87.,90.,station.x));
      float turn=smoothstep(93.,96.,station.x)*(1.-smoothstep(100.,104.,station.x));
      float drive=max(mainPass,max(.55*flick,.19*turn));
      float k=.09+v*1.04;
      float duration=(1.+6.4*speed)*streak*(.03+.97*k)*(.44+.56*mainPass);
      float life=max(0.,age)/max(.02,duration);
      float ripple=sin(10.*k-6.*t)+.43*cos(22.*k+10.*t);
      // The base of the hot band remains on the blade as the outer
      // strands accelerate and roll off it in the wake.
      p+=normal*(.09*curl*ripple*min(1.,life)*k);
      p.z+=(.14*sin(9.*k+station.y*2.6-6.*t)+.08)*min(1.,life);
      p.y+=.12*min(1.,life*life)*drive;
      paint=vec4(k,life,age,drive);
      shading=vec3(speed,ripple,station.y);
    #elif defined(DRAW_WAKE)
      // Wind the draw along the actual route of the sword. Direction
      // reversals and the deceleration of the footfall survive a seek.
      float lift=1.36*v-.44;
      float speed=smoothstep(.08,.74,station.z);
      float life=max(0.,age)/max(.08,8.9*streak);
      float fuel=smoothstep(28.,32.8,station.x)*(1.-smoothstep(39.,41.,station.x));
      float rip=sin(7.*station.y+8.*t)+.42*cos(13.*station.y-6.*t);
      float scale=(1.-smoothstep(.26,1.,life))*(.16+.84*fuel);
      float height=lift*width*(.5+.19*speed)*(.9+curl*.21*rip)*scale;
      p+=normal*.11;
      p.x+=1.24*height;
      p.y+=height+.043*rip-.11*min(1.,life);
      p.z+=.21*lift*curl+.083*sin(4.*station.y);
      paint=vec4(-.35*station.y-t*.62,lift,age,fuel);
      shading=vec3(speed,life,rip);
    #else
      // Only the emitted sections participate. The leading edge travels
      // along one continuous spatial path, including the free-flight arc.
      float u=station.y;
      float a=tau*u;
      vec2 tangent=vec2(normal.y,-normal.x);
      float closeUp=smoothstep(${close - 1}.,${close + 3}.,frame);
      float behind=max(0.,front-u);
      float taper=mix(smoothstep(0.,.083,behind)*smoothstep(0.,.052,u),1.,closeUp);
      float rip=sin(4.*a-9.*t)+.49*cos(9.*a+6.*t)+.23*sin(15.*a-13.*t);
      float wave=sin(3.*a-4.7*t+.6)+.54*sin(7.*a-11.*t);
      float hot=(1.-smoothstep(.01,.27,behind))*(1.-closeUp);
      float spent=smoothstep(station.z,station.z+9.,frame);
      float h=1.53*v-.43;
      float vol=(.76+.24*hot+.10*wave+.072*rip) * width;
      float fat=smoothstep(41.,46.,frame)*(1.-smoothstep(53.,62.,frame));
      // Compress towards the hot core before peeling off into the air.
      float bottom=1.-smoothstep(.13,.8,position.y);
      float spread=h*vol*(1.-.57*bottom);
      float excess=max(0.,spread-.31);
      spread-=excess*excess/(excess+.24);
      float radius=spread-.169*width-.09*fat;
      radius+=curl*(.024*wave+.017*rip)+.057*hot;
      float wind=max(0.,h)*(.11*rip-.47)*curl;
      float depth=.078*wave+.032*rip+.28*spread*cos(3.*a-5.*t);
      float offset=0.;
      #ifdef FOLD
        radius=.82*radius+.074*wave-.057;
        wind*=1.32;
        depth+=.43*spread-.138+.105*rip;
        offset=.41;
      #endif
      float open=max(.004,taper)*(1.-.74*spent);
      p.xy+=normal.xy*radius*open + tangent*wind*open;
      p.z+=depth*open;
      p.y+=spent*spent*(.22+.035*wave);
      p.xy+=tangent*spent*(.25+.16*rip);
      float flow=.72*t+.82*smoothstep(41.,61.,frame);
      float s=3.*u-flow+offset+.018*rip;
      paint=vec4(s,h,age,spent);
      shading=vec3(rip,taper,hot);
    #endif
    p.y=max(.014,p.y);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`;

const fragment =
  common +
  /* glsl */ `
  uniform sampler2D contours;
  // Constant screen-width ink across the taper, with a thin, broken
  // near-white rim on the windward side of the orange envelope.
  vec4 tongue(float s, float h, float wave, float hot, float spent){
    float v=max(0.,h);
    float whorl=sin(tau*4.*s+v*8.+.29*frame);
    float x=s+v*curl*(.027*whorl+.024*cos(3.*tau*s-.16*frame));
    float y=h/(1.+.12*curl*whorl+.063*wave);
    float crack=sin(tau*7.*x+.35*frame+v*11.);
    float inner=y+.032*curl*wave+.015*crack;
    float outer=(texture2D(contours,vec2(x,y-.036)).r-.5)*.1;
    float gold=(texture2D(contours,vec2(x-.011*whorl,y*1.41-.054)).g-.5)*.1;
    float loss=spent*(.063+.023*crack);
    float edge=min(outer,inner)-loss;
    float core=min(gold,inner-.012)-loss;
    float aa=clamp(fwidth(edge)*.57+.38*fwidth(inner),.002,.026);
    float cover=smoothstep(-.016-aa,-.016+aa,edge);
    float seam=smoothstep(-aa,aa,edge);
    float yellow=smoothstep(-aa,aa,core);
    float ink=1.-smoothstep(.002,.012+aa,abs(core+.008));
    float rim=(1.-smoothstep(.014-aa,.014+aa,edge))*smoothstep(.08,.28,y+.05*wave);
    vec3 red=mix(vec3(.57,.002,.0002),vec3(2.13,.096,.001),clamp(.78+.19*wave-.91*y,0.,1.));
    vec3 sun=mix(vec3(1.88,.55,.001),vec3(2.6,1.27,.025),1.-smoothstep(.015,.115,inner-.023*wave));
    vec3 paint=mix(red,sun,yellow)*(1.-ink*.71);
    paint=mix(paint,vec3(4.2,2.96,1.72),rim*(.84+.14*crack));
    paint=mix(vec3(.091,.001,.0004),paint,seam);
    float white=(.37*hot+.14*burst)*seam*yellow;
    paint=mix(paint,vec3(5.,3.3,1.22),min(.88,white));
    return vec4(paint,cover);
  }

  void main(){
    float s=paint.x,h=paint.y;
    float intensity=paint.w;
    vec3 light=vec3(0.);
    vec4 flame;
    #if defined(LIVE_EDGE)
      float energy=paint.z*(.36+.64*intensity);
      flame=tongue(s,h,shading.z,1.,0.);
      float line=1.-smoothstep(.002,.012+fwidth(shading.y),abs(shading.y));
      flame.rgb=mix(flame.rgb,vec3(4.7,2.1,.24),line);
      float rim=smoothstep(-.28,-.08,h)*(1.-smoothstep(.53,.72,h));
      flame.a=max(line,flame.a*(.51+intensity*.45))*energy*rim;
      light=vec3(.64,.048,.001)*exp2(-13.*abs(h))*energy*rim;
    #elif defined(HISTORY)
      // Hot paint spans the actual edge from the guard to the point.
      // The leading samples are white; cooling ones split into streaks.
      float k=paint.x;
      float q=paint.y;
      float age=paint.z;
      float rip=shading.y;
      float u=.94*k+.041*shading.z-.025*frame+.27*q;
      vec2 hook=texture2D(contours,vec2(u,q-.14)).rg;
      float bands=sin(22.*k+3.*q+.63*rip)+.55*sin(47.*k-2.2*q)+.31*cos(87.*k+8.*q);
      float score=1.-smoothstep(.005,.043+fwidth(k),abs(k-.968-.012*bands));
      float split=smoothstep(-.07,.14,bands+.48-1.27*q+.61*hook.r);
      float slash=1.-smoothstep(.43,.91,q-.12*bands-.17*hook.r);
      float fade=smoothstep(0.,.04,age)*smoothstep(.12,.41,k)*(1.-smoothstep(1.,1.12,k));
      float white=exp2(-24.*q)+score*(1.-smoothstep(.18,1.,q));
      float fill=1.-smoothstep(.075,.29,q-.042*bands-.11*hook.g);
      float alpha=slash*fade*intensity*mix(1.,.095+.905*split,smoothstep(.025,.2,q));
      vec3 c=mix(vec3(1.35,.02,.0004),vec3(2.26,.66,.006),fill);
      c=mix(c,vec3(5.,3.35,1.39),min(1.,white));
      flame=vec4(c,alpha*(.66+.27*shading.x));
      light=vec3(.49,.036,.001)*alpha*(.38+.92*score);
    #elif defined(DRAW_WAKE)
      float life=shading.y;
      float keep=smoothstep(0.,.19,paint.z)*(1.-smoothstep(.29,.91,life))*intensity;
      flame=tongue(s,h+.11,shading.z,.24,life*.46);
      float sweep=exp2(-16.*abs(h+.09));
      flame.a*=keep;
      light=vec3(.71,.064,.002)*sweep*keep;
    #else
      float wave=shading.x;
      float hot=shading.z;
      float spent=paint.w;
      float taper=shading.y;
      float fuel=smoothstep(0.,.24,paint.z)*smoothstep(.002,.15,taper)*(1.-smoothstep(.42,1.,spent));
      flame=tongue(s,h,wave,hot,spent);
      float spill=exp2(-6.7*abs(h-.14))*(1.+.16*wave)*smoothstep(-.42,-.10,h)*(1.-smoothstep(.63,1.07,h));
      light=vec3(.54,.049,.001)*spill*fuel*(1.+hot);
      #ifdef ARC
        // Two streaks of hot air bend along the outside of the cut. Their
        // tips ride the new edge and their tails split as the sword brakes.
        float peel=smoothstep(.015,2.7,paint.z);
        float wake=peel*(1.-smoothstep(3.,9.,paint.z))*(1.-smoothstep(46.,54.,frame));
        float across=h-.42-.34*peel-.057*wave;
        float edge=abs(across)-.045*wake;
        float split=abs(across-.175+.037*sin(27.*s))-.017*wake;
        float aa=max(.001,fwidth(across)*.7);
        float line=1.-smoothstep(-aa,aa,min(edge,split));
        float shine=wake*line*smoothstep(-1.,.2,wave+.28*sin(22.*s));
        flame.rgb=mix(flame.rgb,vec3(4.8,2.25,.54),shine);
        flame.a=max(flame.a,shine);
        light+=vec3(.27,.039,.002)*wake*exp2(-13.*abs(across))*fuel;
      #else
        flame.rgb*=vec3(.77,.18,.045);
        fuel*=.82*smoothstep(-.56,.25,wave+.34*sin(33.*s-.28*frame));
        light*=.22;
      #endif
      flame.a*=fuel;
    #endif
    gl_FragColor=flame;
    #include <colorspace_fragment>
    gl_FragColor.rgb=gl_FragColor.rgb*flame.a+light*(1.-flame.a);
  }
`;

export function makeFire(fighter: Fighter) {
  const attack = recordBlade(fighter, 25, 51);
  const path = continueCut(attack);
  const glow = flameBrush();
  const arc = arcGeometry(path);
  const edge = liveEdge();
  const history = bladeHistory(attack);
  const returnStroke = bladeHistory(recordBlade(fighter, 79, 104, 8));
  const head = new T.Vector3();
  const uniforms = {
    contours: { value: glow },
    frame: { value: 0 },
    width: { value: 1 },
    curl: { value: 1 },
    burst: { value: 0 },
    streak: { value: 1 },
    front: { value: 0 },
    base: { value: fighter.guard },
    tip: { value: fighter.exposedTip },
    steel: { value: fighter.blade.matrixWorld },
  };
  function layer(kind: string, geometry: T.BufferGeometry, name: string, order: number) {
    const material = new T.ShaderMaterial({
      uniforms,
      defines: { [kind]: 1 },
      vertexShader: vertex,
      fragmentShader: fragment,
      side: T.DoubleSide,
      transparent: true,
      forceSinglePass: true,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
  }
  const main = layer("ARC", arc, "Travelling crest", 6);
  const fold = layer("FOLD", arc, "Turned flame", 3);
  const blade = layer("LIVE_EDGE", edge, "Burning edge", 7);
  const draw = layer("DRAW_WAKE", history, "Flash step wake", 3);
  const sweep = layer("HISTORY", history, "Blade sweep", 5);
  const flick = layer("HISTORY", returnStroke, "Recovery trail", 5);
  const layers = [main, fold, blade, draw, sweep, flick];
  return {
    path,
    contours: glow,
    layers,
    head,
    draw(f: number, settings: FireSettings, flash: number) {
      main.visible = fold.visible = f > path[0].f && f < 106;
      blade.visible = f > 18 && f < latchFrame;
      draw.visible = settings.trails > 0 && f > 28 && f < 56;
      sweep.visible = settings.trails > 0 && f > 36 && f < 64;
      flick.visible = settings.trails > 0 && f > 79 && f < 110;
      uniforms.frame.value = f;
      uniforms.width.value = settings.flameWidth;
      uniforms.curl.value = settings.curl;
      uniforms.burst.value = flash;
      uniforms.streak.value = settings.trails;
      uniforms.front.value = frontAt(path, f, head);
      return uniforms.front.value;
    },
    dispose() {
      for (const geo of [arc, edge, history, returnStroke]) geo.dispose();
      for (const mesh of layers) mesh.material.dispose();
      glow.dispose();
    },
  };
}
