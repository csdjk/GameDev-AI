import type { InstancedBufferGeometry } from "three";
import type { sequence } from "../../../website/rendering/elemental";

// Interleave eight lanes so a lower density takes a stable subset of every
// emitter. One instanced draw, no state to rewind on pause, scrub or replay.
const perUnit = 8 * 96;
export function driftingMotes(fx: ReturnType<typeof sequence>, beam: string) {
  const layer = fx.strip(
    2 * perUnit,
    1,
    `
    float lane=mod(id,8.);
    float angle=tau*seed.x;
    float weight=hash(vec2(id,77.));
    float size=hash(vec2(id,64.));
    float age,life,heat;
    vec3 center,velocity;
    float strength=1.;
    float spinRate=(seed.y-.5)*4.1;
    // Repeated emissions get a new heading, stable even after a time jump.
    if(lane<.5 && p<shot){
      // Particles spiral into the emitter and leave a clean gap at ignition.
      float start=.09+.44*seed.z;
      life=.90-start+.046*seed.y;
      age=max(0.,p-start);
      float u=sat(age/life);
      float a=angle+2.65*u+1.71*u*u;
      float extent=(.69+1.93*weight)*orbRadius;
      float r=extent*(1.-u*u);
      vec3 d=vec3(cos(a),sin(a)*.78,.63*sin(a+seed.y*5.));
      center=origin+r*d;
      velocity=r*vec3(-sin(a),.78*cos(a),.63*cos(a+seed.y*5.))*(2.65+3.42*u)-2.*extent*u*d;
      heat=0.;
      strength=1.06;
    }else if(lane<.5){
      // The same lane now carries cool grains shed from the bright rim.
      life=1.03+1.12*seed.z;
      float elapsed=max(0.,p-shot-weight*.47);
      float cycle=floor(elapsed/life);
      float birth=shot+weight*.47+cycle*life;
      age=mod(elapsed,life);
      float a=angle+cycle*2.4+age*(1.8-.89*weight);
      float drag=exp(-1.84*age);
      float r=orbRadius*(.54*powerAt(birth)+(.88+1.12*seed.y)*(1.-drag));
      center=origin+r*vec3(-.29+.75*cos(a),sin(a),.72*cos(a+seed.z*5.));
      center.y+=.47*age;
      velocity=vec3(-sin(a),cos(a)+.37,-.65*sin(a+seed.z*5.));
      heat=0.;
      strength=.98*step(birth,cutoff-.29);
    }else if(lane<4.5){
      // The wave lifts a sheet of dust along its path. Exponential drag
      // separates the first fast flecks from the slower curling wake.
      float beat=lane-2.;
      float x=.05+4.54*seed.z;
      float birth=(beat<0.?shot:front(beat))+flight*x+.21*sq(weight);
      age=max(0.,p-birth);
      life=1.12+1.16*seed.y;
      float speed=(2.9+5.7*weight)*(.77+.17*lane);
      float drag=exp(-age*3.94);
      float distanceOut=speed*(1.-drag)/3.94;
      float scatter=min(1.29,.5+.31*waveSize);
      float r=beamRadius*.58+distanceOut*scatter;
      vec2 turn=polar(angle+spinRate*.49*age);
      vec2 cw=vec2(-turn.y,turn.x);
      float drift=.42+.83*seed.x;
      float along=x+drift*distanceOut;
      float dx=along-faceX+.18;
      // Peel off to the sides before the blocking face, never through it.
      float forward=1.-smoothstep(-.53,.0,dx);
      vec2 swirl=turn*r+vec2(.37*age-.19*sq(age),.23*sin(age*2.71+angle));
      center=origin+vec3(min(along,faceX-.18)-.7*max(0.,dx),swirl);
      velocity=vec3(drift*speed*drag*(1.7*forward-.7),
        turn*speed*drag*scatter+cw*spinRate*.49*r+vec2(.37-.38*age,.62*cos(age*2.71+angle)));
      heat=smoothstep(.53,4.64,x)*step(1.,beat);
      strength=.94+.16*lane;
    }else if(lane<5.5){
      // A few hot flakes outlive the short straight sparks at the target.
      life=1.09+1.07*seed.z;
      float start=shot+flight*faceX+.88*weight;
      float elapsed=max(0.,p-start);
      float cycle=floor(elapsed/life);
      float birth=start+cycle*life;
      age=mod(elapsed,life);
      float drag=exp(-age*3.2);
      vec3 dir=vec3(-.11-.87*seed.y,polar(angle+cycle*2.4));
      float speed=1.73+3.94*weight;
      center=origin+vec3(faceX-.04,0.,0.)+dir*speed*((1.-drag)/3.2);
      velocity=dir*speed*drag;
      center.y+=age*(.47-.081*age);
      center.z+=.29*sin(age*3.4+angle);
      velocity.y+=.47-.162*age;
      velocity.z+=.986*cos(age*3.4+angle);
      heat=smoothstep(launch(1.),launch(1.)+.16,birth);
      strength=1.36*step(birth,shatter);
    }else{
      // Embers rise from within the open slit. The part beyond the cube
      // only starts emitting after the released tail has crossed it.
      float x=mix(-2.83,4.77,seed.z);
      float u=x-origin.x;
      float start=(u<faceX-.12?launch(0.)+flight*u:releaseTime+flight*max(0.,u-faceX))+.54*weight;
      life=1.15+.92*seed.y;
      float elapsed=max(0.,p-start);
      float cycle=floor(elapsed/life);
      float birth=start+cycle*life;
      age=mod(elapsed,life);
      float omega=1.08+seed.y*1.34;
      float a=angle+cycle*2.4+age*omega;
      float drift=(.17+.29*weight)*fractureScale;
      float lift=.35+1.16*seed.x;
      center=vec3(x,.086+age*lift*(1.-.16*age),drift*sin(a));
      center.x+=.12*age+drift*.68*cos(a);
      center.z+=.33*age*(seed.y-.45);
      velocity=vec3(.12-drift*.68*omega*sin(a),lift*(1.-.32*age),drift*omega*cos(a)+.33*(seed.y-.45));
      heat=smoothstep(.32,4.25,u)*smoothstep(3.73,4.14,p);
      strength=(.68+.43*smoothstep(6.,8.24,p))*smoothstep(.0,.28,fractureScale)*step(birth,8.52);
    }

    float u=sat(age/life);
    float envelope=smoothstep(.0,.081,u)*(1.-smoothstep(.44,1.,u));
    float twinkle=.66+.34*sin(angle+p*(3.4+seed.y*4.29));
    float shine=.41+.96*weight+.51*size;
    float fade=smoothstep(.025,.29,center.y)*(1.-smoothstep(9.34,9.94,p));
    float avoid=length(center-origin-vec3(contact,0.,0.));
    fade*=mix(smoothstep(.29,.62,avoid),1.,smoothstep(shatter,releaseTime,p));
    alpha=envelope*twinkle*strength*fade*shine;
    hue=spectrum(heat);
    float bright=sq(sq(size));
    // Project the local velocity onto the camera plane. A soft leading
    // point becomes a short tapered dash only while travelling quickly.
    vec2 motion=(mat3(modelViewMatrix)*velocity).xy;
    float speed=length(motion);
    vec2 axis2=motion/max(speed,.0001);
    vec2 q=uv*2.-1.;
    float stretch=min(4.7,max(0.,speed-.94)*.59)*(.28+.72*seed.y);
    float radius=(.021+.015*seed.y+.033*bright)*mix(.56,1.,sqrt(envelope));
    vec2 offset=axis2*q.x*(1.+stretch)+vec2(-axis2.y,axis2.x)*q.y;
    pos=center+vec3(offset*radius,0.)*mat3(modelViewMatrix);
    if(alpha<.001)pos=origin;
    aspect=stretch;
    `,
    `
    vec2 q=st*2.-1.;
    float d=length(q);
    float pixel=clamp(.33*length(fwidth(q)),.15,.55);
    float width=max(pixel,.165+.047*seed.z);
    float body=bell(d,width)*sq(.2/width);
    float tail=bell(q.y,.103)*bell(q.x,.45);
    float core=body+.69*tail*sat(aspect);
    float sheen=glint(q*1.12)*smoothstep(.78,1.,seed.z);
    col=hue*(5.1*core+.32*bell(d,.49)+.68*sheen)
      +vec3(1.64,1.59,1.58)*(core+.34*sheen);
    opacity=alpha*(1.-smoothstep(.38,.86,d));
    `,
    "glow",
    1,
    beam + "varying vec3 hue;varying float alpha,aspect;",
  );
  const geometry = layer.geometry as InstancedBufferGeometry;
  return {
    setDensity(value: number) {
      geometry.instanceCount = Math.round(value * perUnit);
    },
    update(phase: number) {
      layer.visible =
        geometry.instanceCount > 0 && phase > 0.09 && phase < 9.94;
    },
  };
}
