import * as T from "three";
import type { sequence } from "../../../website/rendering/elemental";

// Seconds on the shared replay clock. Flight is seconds per world unit.
const shot = 0.95;
const beats = [2.105, 3.735, 5.73] as const;
const cutoff = 7.9;
export const timing = /* glsl */ `
 const float shot=${shot},flight=.021,cutoff=${cutoff};
 const float contact=5.05,halfBox=.2085,faceX=contact-halfBox,shatter=7.5,releaseTime=7.65;
 float transmitted(float x){return smoothstep(0.,.026,p-releaseTime-flight*max(0.,x-faceX));}
 float launch(float i){return i<.5?${beats[0]}:i<1.5?${beats[1]}:${beats[2]};}
`;

// Draw the last strike like a two-pose ink animation. Project the actual
// endpoints each time, so an orbit, resize or seek can't detach the ink.
export function strike(fx: ReturnType<typeof sequence>) {
  const ink = fx.strip(
    1,
    1,
    `
    mat4 mvp=projectionMatrix*modelViewMatrix;
    vec4 a=mvp*vec4(-2.65,1.32,0.,1.);
    vec4 b=mvp*vec4(faceX-2.65,1.32,0.,1.);
    float aspect=projectionMatrix[1][1]/projectionMatrix[0][0];
    vec2 screen=vec2(aspect,1.);
    vec2 base=a.xy*screen/max(.01,a.w);
    vec2 tip=b.xy*screen/max(.01,b.w);
    float size=projectionMatrix[1][1]/max(.01,a.w);
    vec2 dir=length(tip-base)>.0001?normalize(tip-base):vec2(1.,0.);
    vec2 q=((uv*2.-1.)*screen-base)/size;
    axis=vec2(dot(q,dir),dot(q,vec2(-dir.y,dir.x)));
    span=length(tip-base)/size;
    scale=clamp(a.w/max(.01,b.w),.42,2.2);
    vec4 plane=inverse(mvp)*vec4(uv*2.-1.,0.,1.);
    pos=plane.xyz/plane.w;
    `,
    `
    float take=step(5.905,p);
    float x=axis.x,y=axis.y;
    float gap=span-x;
    vec2 ray=normalize(axis+vec2(.0001));
    float r=length(axis);
    float bristle=grain2(ray*109.+take*67.);
    float brush=grain2(ray*31.+take*43.);
    float grit=grain2(axis*vec2(22.,39.)+take*9.);
    float taper=smoothstep(0.,min(2.65,.64*span+.01),gap);
    float lengthwise=smoothstep(-.7,1.,x)*taper;
    float flare=mix(.78,1.23,take);
    float lip=.43+.12*x+.19*sin(3.*x+take)+.31*grain2(axis*vec2(2.,8.));
    float shaft=abs(y)-mix(.1*scale,max(.22,lip*flare),taper);
    float disc=r-(1.17+.32*brush+.18*take);
    float shape=min(disc,max(shaft-(.32*sq(bristle)+.14*grit)*taper,max(-x,-gap)));
    float strokes=step(.78,brush*.56+bristle*.52)*step(1.58+.4*grit,r);
    float speed=step(.62,grain2(vec2(x*1.35+take,y*34.)))*step(abs(y),lip+.52)*lengthwise;
    float edge=1.-smoothstep(-.02,.016,shape);
    float scratch=step(.91,grain2(vec2(x*.85+take,y*65.)))*smoothstep(.64,.99,abs(y));
    float tear=grain2(ray*18.+take*16.);
    float hatching=step(2.1+.57*bristle+.48*grit,r)*step(.66,tear*.68+.39*brush);
    float islands=step(.69,fbm(axis*3.1+take))*step(1.12,r);
    // Bounce the brush marks sideways and back toward the source. Keep
    // the center white, with no stroke continuing down the beam axis.
    vec2 hit=vec2(-gap,y)/scale;
    float d=length(hit);
    vec2 normal=hit/max(.001,d);
    float grain=grain2(normal*24.+take*11.);
    float fan=1.-smoothstep(.12,.82,normal.x);
    float spikes=sq(grain)*1.44+sq(grain2(normal*9.+take))*.71;
    float radius=(.26+spikes*fan)*(.87+.47*take);
    float splash=step(d,radius)*fan;
    float center=step(d,.09+.12*sq(grain)+.16*spikes*fan);
    float ground=max(hatching,max(islands,strokes))*smoothstep(.0,.82,abs(hit.y)+max(0.,gap));
    float black=max(max(edge*(1.-scratch),speed),max(ground,splash))*(1.-center);
    col=mix(vec3(1.8,1.84,1.92),vec3(.0007,.0006,.0014),black);
    `,
    "glass",
    1,
    timing + "varying vec2 axis; varying float span,scale;",
  );
  ink.renderOrder = 100;
  ink.material.depthTest = false;
  ink.visible = false;
  const reduced =
    typeof matchMedia === "function"
      ? matchMedia("(prefers-reduced-motion: reduce)")
      : undefined;
  const eye = new T.Vector3();
  const rotation = new T.Quaternion();
  const offset = new T.Vector3();

  function recoil(age: number) {
    return age <= 0 ? 0 : Math.sin(age * 52) * Math.exp(-12 * age);
  }
  // Apply recoil only for the draw. Never feed an offset back into controls.
  return (
    p: number,
    camera: T.PerspectiveCamera,
    target: T.Vector3,
    render: () => void,
  ) => {
    const distance = camera.position.distanceTo(target);
    const weight = T.MathUtils.smoothstep(distance, 3.2, 6.1);
    ink.visible = !reduced?.matches && p >= 5.85 && p < 5.94 && weight > 0.65;
    if (reduced?.matches || weight === 0) return render();
    const impulse =
      0.52 * recoil(p - shot) +
      0.77 * recoil(p - beats[0]) +
      recoil(p - beats[1]) +
      0.67 * recoil(p - beats[2]) +
      1.57 * recoil(p - 5.94) -
      0.38 * recoil(p - cutoff);
    const drive =
      T.MathUtils.smoothstep(p, 5.94, 6.01) *
      (1 - T.MathUtils.smoothstep(p, 6.03, 6.37));
    eye.copy(camera.position);
    rotation.copy(camera.quaternion);
    offset.set(
      0.015 * impulse,
      -0.011 * impulse,
      0.041 * impulse - 0.057 * drive,
    );
    camera.position.add(
      offset.multiplyScalar(weight * distance).applyQuaternion(rotation),
    );
    camera.rotateZ(0.012 * weight * impulse);
    camera.updateMatrixWorld();
    try {
      render();
    } finally {
      camera.position.copy(eye);
      camera.quaternion.copy(rotation);
      camera.updateMatrixWorld();
    }
  };
}
