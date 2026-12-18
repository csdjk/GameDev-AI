import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";
// Keep the synchronized cue and travel distance for the ensemble.
export function createDuelWave(host: Host) {
  const fx = sequence(host, {
    duration: 3.6,
    frame: [5.5, 2.95, 1.25],
    extent: 4,
    view: [0.24, 0.28, 1],
    fields: ["arcHeight", "curve", "trail", "edgeWidth"],
  });
  const path = `
 float front(){return mix(-1.93,2.28,smoothstep(.53,2.42,p));}
 float crest(float y){return front()+(.47-1.19*y*y)*curve;}
 vec3 wavePos(float y){return vec3(crest(y),1.415+1.37*arcHeight*y,.56*y);}
 `;
  fx.strip(
    1,
    128,
    `
 float a=mix(1.58,-1.65,uv.x*smoothstep(.04,.78,p));
 pos=vec3(-1.7,1.426,0.)+vec3(polar(a)*(.13+uv.y*1.28),uv.y*a*.35);
 `,
    `col=tint+vec3(1.,.46,.095)*st.y;opacity=(.22*st.y+bell(st.y-.94,.038))*sq(st.x)*pulse(.04,.37,.63,1.12);`,
    "glow",
    3,
  );
  fx.strip(
    1,
    140,
    `
 float y=uv.x*2.-1.;pos=wavePos(y);
 pos.x+=((uv.y-.81)*(.025+.97*(1.-y*y))*edgeWidth);
 `,
    `
 float w=st.y,mask=pow(max(.0,sin(st.x*3.14159)),.38);
 float lace=fbm(vec2(st.x*26.,w*3.-p*8.));
 col=mix(vec3(.24,.037,.85),tint*1.8,w)+vec3(2.5,1.94,1.3)*bell(w-.782,.077);
 opacity=mask*pulse(.31,.74,2.15,2.67)*(.45*sq(w)+bell(w-.75,.13)+.55*bell(w-.55,.32)*lace);
 `,
    "glow",
    1,
    path,
  );
  fx.strip(
    78,
    52,
    `
 float y=(seed.x*2.-1.)*.97;
 float u=uv.x;
 pos=wavePos(y);
 float d=(1.-u)*trail*(.34+2.29*seed.y);
 pos.x-=d;
 pos.y+=.08*sin(d*2.8+id)*d+.011*(uv.y-.5)*(1.+3.*seed.z);
 pos.z+=d*(seed.z-.5)*.29;
 `,
    `col=mix(tint*1.8,vec3(2.,.8,.2),step(.83,seed.z));opacity=st.x*st.x*bell(st.y-.5,.33)*pulse(.32,.81,2.06,2.54)*(.32+.68*seed.y);`,
    "glow",
    1,
    path,
  );
  fx.strip(
    9,
    116,
    `
 float y=uv.x*2.-1.;pos=wavePos(y);
 pos.x+=(uv.y-.5)*(id<.5?.068:.014)+step(.5,id)*(.32*seed.z-.36*seed.y)*(1.-y*y);
 pos.z+=.04;
 `,
    `col=tint*2.+vec3(1.74,1.21,.65);opacity=bell(st.y-.5,.26)*pulse(.3,.72,2.22,2.65)*sin(st.x*3.14159);`,
    "glow",
    1,
    path,
  );
  fx.disk(
    `pos*=vec3(3.,1.,1.12);pos.y=.018;`,
    `
 float x=q.x*3.,z=q.y+.28+.12*(grain2(vec2(14.*x,1.))-.5);
 float d=front()-x;
 col=mix(tint,vec3(1.85,.55,.13),bell(z,.15));
 opacity=(bell(z,.036)+.21*bell(z,.17)+.37*bell(d,.42)*bell(q.y,.64))*smoothstep(-.22,.16,d)*pulse(.4,.6,2.17,3.43);
 `,
    1,
    "glow",
    path,
  );
  fx.flare(
    `
 float age=mod(p+seed.z,.65);
 pos=vec3(front()-.41-age*(.33+seed.x*2.4),.06+age*(seed.y*3.3-3.7*age),-.44+seed.x*.63);
 radius=vec2(.067,.029)*(.32+seed.y);
 `,
    `col=vec3(2.,1.16,.36);opacity=glint(q)*pulse(.49,.65,2.21,2.75);`,
    175,
    path,
  );
  return fx.finish();
}

const duration = 3.6;
const sweep = 0.55,
  lift = 1.204,
  release = 2.19,
  impact = 2.46;
const cuts = [sweep, lift, release];
const samples = 54;

// A single clock drives the sphere and its wake. The knots at each contact
// pin the motion to the capsule, even when seeking or changing trail length.
type Point = [number, number, number];
type Leg = [end: number, controlA: Point, controlB: Point, to: Point];
const rest: Point = [-2.19, -0.12, 0];
// prettier-ignore
const flight: Leg[] = [
  [.389, [-2.1, .09, 0], [-2.82, .49, -.34], [-2.82, .35, -.34]],
  [sweep, [-2.82, -.71, -.19], [-1.01, -.65, .59], [-.32, -.05, .114]],
  [.773, [-.23, .31, -.21], [-.68, .34, -.78], [-.75, -.08, -.57]],
  [1.087, [-.82, -.51, -.36], [-1.23, -.68, .01], [-1.12, -.69, .12]],
  [lift, [-.78, -.69, .33], [-.57, -.18, .18], [-.31, .08, .09]],
  [1.698, [.18, 1.96, -1.2], [2.92, 2.02, -.48], [2.73, -.84, -.06]],
  [2.063, [2.67, -.38, 0], [3.11, .82, -.29], [2.96, .93, -.13]],
  [release, [2.83, 1.01, .03], [2.65, .68, .34], [2.31, .222, .11]],
  [2.32, [.19, -.38, 1.18], [-1.36, -.58, .58], [-1.59, -.4, .18]],
  [2.94, [-1.82, -.28, .01], [-1.91, -.24, -.17], [-1.97, -.19, -.14]],
  [duration, [-2.39, -.39, -.09], [-2.28, -.33, 0], rest],
];
const legs = flight.map(([end, a, b, to], i) => {
  const start = i ? flight[i - 1][0] : 0;
  const from = i ? flight[i - 1][3] : rest;
  return {
    start,
    end,
    path: new T.CubicBezierCurve3(
      new T.Vector3(...from),
      new T.Vector3(...a),
      new T.Vector3(...b),
      new T.Vector3(...to),
    ),
  };
});
function positionAt(seconds: number, out: T.Vector3) {
  let i = 0;
  while (i < legs.length - 1 && seconds > legs[i].end) i++;
  const leg = legs[i];
  let u = T.MathUtils.clamp(
    (seconds - leg.start) / (leg.end - leg.start),
    0,
    1,
  );
  // Accelerate into contact and spend the remaining momentum on the rebound.
  if (leg.end === sweep || leg.end === lift || leg.end === release) u *= u;
  if (leg.start === release) u = 1 - (1 - u) ** 3;
  if (leg.start === sweep || leg.start === lift) u = 1 - (1 - u) ** 2;
  return leg.path.getPoint(u, out);
}

// Spline channels share the attack clock so a seek needs no previous frame.
function track(keys: number[][]) {
  return new T.CubicInterpolant(
    new Float64Array(keys.map((row) => row[0])),
    new Float64Array(keys.flatMap((row) => row.slice(1))),
    keys[0].length - 1,
  );
}

// Local to the user's orbit. Pan, rise, dolly ratio, yaw, elevation, roll.
// Frame the space the blade is about to enter. Don't chase it on the crossing.
// prettier-ignore
const shots = track([
  [0,    -.21, .00, 1,     -8,  3, 0],
  [.34,  -.49, .04, .793, -24, -4, -3],
  [.49,  -.25,-.08, .885, -13, -5, -2],
  [.59,   .24,-.13, .76,   -4, -7, 2],
  [.88,   .34,-.09, .78,    8,  1, 1],
  [1.09,  .28,-.18, .72,   13,  7, 3],
  [1.25,  .32, .21, .848,  10,  1, -3],
  [1.48, 1.14, .33, .95,   30, -5, -4],
  [1.75, 1.41,-.06, .746,  18,  3, 0],
  [2.03, 1.33, .24, .758,   5,  6, 4],
  [2.14, 1.05, .31, .83,    0,  4, 3],
  [2.27,  .12, .14, .973, -12, -3, -3],
  [2.39, -.04, .04, .968, -14, -4, -2],
  [2.46,  .06, .01, .934, -14, -4, -2],
  [2.54,  -.11,-.08, .826, -21, -5, 1],
  [2.71, -.15, .00, .933,  -8,  1, 1],
  [3.18, -.21, .00, 1,     -8,  3, 0],
  [duration,-.21,0, 1,     -8,  3, 0],
]);

function shotRig() {
  const saved = new T.Vector3(),
    orientation = new T.Quaternion();
  const focus = new T.Vector3(),
    bearing = new T.Spherical();
  const reduce =
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)");
  const rad = T.MathUtils.DEG2RAD;
  return (
    camera: T.PerspectiveCamera,
    target: T.Vector3,
    render: () => void,
    time: number,
    amount: number,
  ) => {
    if (amount === 0 || (reduce && reduce.matches)) return render();
    saved.copy(camera.position);
    orientation.copy(camera.quaternion);
    const [pan, rise, distance, yaw, tilt, roll] = shots.evaluate(time);
    const hit =
      time >= impact
        ? impact
        : time >= release
          ? release
          : time >= lift
            ? lift
            : sweep;
    const a = time - hit;
    const recoil =
      a > 0 && a < 0.2
        ? Math.sin(82 * a) *
          Math.exp(-a * 22) *
          (hit === impact ? 0.145 : 0.064)
        : 0;
    try {
      bearing.setFromVector3(camera.position.sub(target));
      bearing.radius *= 1 + (distance - 1) * amount;
      bearing.theta += yaw * rad * amount;
      bearing.phi -= tilt * rad * amount;
      bearing.makeSafe();
      focus
        .set(pan + recoil, rise + recoil * (hit === lift ? -1 : 0.46), 0)
        .multiplyScalar(amount)
        .add(target);
      camera.position.setFromSpherical(bearing).add(focus);
      camera.lookAt(focus);
      camera.rotateZ(roll * rad * amount);
      camera.updateMatrixWorld();
      render();
    } finally {
      camera.position.copy(saved);
      camera.quaternion.copy(orientation);
      camera.updateMatrixWorld();
    }
  };
}

// Blade pitch in the action plane and sweep into depth, both in degrees.
// The three contacts point down the cut, up the cut, then back to the left.
// prettier-ignore
const bladeAngles=track([
  [0,29,12],[.18,52,-9],[.396,111,-39],[.47,95,-56],[.516,41,-38],
  [sweep,5,-5],[.607,-18,42],[.74,-17,59],[.94,-9,53],[1.1,0,34],
  [1.17,1,17],[lift,5,-4],[1.274,79,-24],[1.384,155,-26],[1.52,184,-62],
  [1.698,148,-48],[1.86,122,-9],[2.063,95,26],[2.133,109,17],
  [release,188,-4],[2.24,190,39],[2.32,181,48],[2.46,177,44],[2.67,166,33],
  [2.97,120,13],[3.32,32,10],[3.5,29,12],[duration,29,12],
]);
const bladeLength = 1.68;
function bladeAt(time: number, origin: T.Vector3, tip: T.Vector3) {
  const angles = bladeAngles.evaluate(time);
  const pitch = angles[0] * T.MathUtils.DEG2RAD,
    yaw = angles[1] * T.MathUtils.DEG2RAD;
  const c = Math.cos(yaw);
  tip.set(Math.cos(pitch) * c, Math.sin(pitch) * c, Math.sin(yaw));
  tip.multiplyScalar(bladeLength).add(origin);
}

const waveMath = /* glsl */ `
 const float sweepAt=${sweep},liftAt=${lift},passAt=${release},burstAt=${impact};
 const float floorY=-1.08, mark=1.04;
 const vec3 ink=vec3(.001,.002,.013), blue=vec3(.042,.12,1.34);
 const vec3 violet=vec3(.29,.21,1.53), white=vec3(3.24,3.68,4.);
 uniform vec3 orb;
 uniform float swing,cutAt;
 float charge(){return pulse(cutAt-.31,cutAt-.082,cutAt-.036,cutAt+.057);}
 float finalCut(){return step(2.,cutAt);}
 float rising(){return step(.9,cutAt)-finalCut();}
 vec3 ice(){return .68*tint+.56*blue;}
 float strikeAt(float i){return i<.5?sweepAt:i<1.5?liftAt:i<2.5?passAt:burstAt;}
 vec3 center(float i){return vec3(mark,i<.5?.07:i<1.5?.21:.045,.436);}
 float kick(float a){return smoothstep(.012,.132,a)*(1.-smoothstep(.146,.462,a));}
 float knock(){return smoothstep(.008,.282,p-burstAt)*(1.-smoothstep(.42,.99,p-burstAt));}
 float sway(){return .27*kick(p-sweepAt)+.146*kick(p-liftAt)-.56*kick(p-burstAt)-.122*knock();}
 float shock(){return bell(p-sweepAt-.029,.049)+bell(p-liftAt-.034,.064)+bell(p-passAt-.034,.039)+bell(p-burstAt-.043,.072);}
`;

export function createDemo(host: Host) {
  const shoot = shotRig();
  const fx = sequence(host, {
    duration,
    frame: [8.72, 3.34, 2.02],
    floor: -1.08,
    extent: 4.5,
    view: [0.091, 0.19, 1],
    fields: ["arcHeight", "curve", "trail", "edgeWidth", "cameraMotion"],
  });
  const history = Array.from({ length: samples }, () => new T.Vector3());
  const tips = history.map(() => new T.Vector3());
  const core = fx.layer(
    new T.SphereGeometry(0.212, 48, 32),
    `pos=orb+position*(1.-.13*charge()+.09*shock());`,
    `
      vec3 n=normalize(faceN);
      float rim=pow(1.-abs(n.z),1.65);
      float lit=sat(dot(n,normalize(vec3(-.48,.82,.37)))*.65+.44);
      float gleam=bell(length(n.xy-vec2(-.33,.49)),.165);
      float bounce=bell(n.y+.67,.2)*(.82-.37*n.x);
      col=mix(vec3(.012,.028,.089),vec3(.83,.958,1.15),lit*lit);
      col+=ice()*(.63*bounce+.92*rim)+white*(gleam+.26*rim);
      col+=charge()*(ice()*.25+lit*.37)+shock()*.23;
    `,
    "solid",
    1,
    waveMath,
  );
  const uniforms = core.material.uniforms;
  uniforms.orb = { value: history[samples - 1] };
  uniforms.cutAt = { value: sweep };
  uniforms.swing = { value: 0 };
  uniforms.history = { value: history };
  uniforms.tip = { value: tips[samples - 1] };
  uniforms.tips = { value: tips };

  fx.disk(
    `pos*=vec3(.87,1.,.53);pos+=vec3(orb.x,floorY+.012,orb.z);`,
    `
      col=ice();
      opacity=bell(r,.46)*(.048+.38*bell(orb.y-floorY,.52)+.12*charge());
    `,
    1,
    "glow",
    waveMath,
  );
  fx.flare(
    `pos=orb;radius=vec2(.61+.29*charge()+.18*shock());`,
    `
      col=ice();
      opacity=(.076+.155*charge()+.12*shock())*bell(r,.56)+.56*charge()*glint(spin(.23)*q);
    `,
    1,
    waveMath,
  );

  // Sample the actual path in time order. Keep the wake behind the ball;
  // the detached blade below can carry on past it after contact.
  const ribbonMath =
    waveMath +
    `
    #ifdef IS_VERTEX
      uniform vec3 history[${samples}],tips[${samples}];
    #endif
  `;
  // Faceted spine, narrow cutting bevel and a curved guard. The grip passes
  // through the sphere. Its tip is also the outside edge of the live slash.
  const sword =
    waveMath +
    `
    uniform vec3 tip;
    #ifdef IS_VERTEX
    vec3 forward(){return normalize(tip-orb);}
    vec3 across(){vec3 d=forward();return normalize(vec3(-d.y,d.x,0.));}
    #endif
  `;
  const section = `
    vec3 d=forward(),e=across(),n=cross(d,e);
    float a=uv.y*tau,u=uv.x;
  `;
  fx.strip(
    1,
    54,
    section +
      `
    float r=smoothstep(.71,1.,u);
    float width=(.096-.035*u)*(1.-r);
    float curveY=.064*u*(1.-u)*4.;
    pos=mix(orb,tip,.201+.799*u)+e*(width*cos(a)-curveY)+n*(.035*sin(a)*(1.-r));
  `,
    `
    float u=st.x,v=cos(tau*st.y);
    float bevel=smoothstep(.13,.24,v);
    float shine=bell(u-.71+.12*v,.126)+charge()*bell(u-.64,.28);
    col=mix(vec3(.016,.029,.068),vec3(.49,.76,.99),bevel);
    col+=ice()*(.21+.43*shine+bell(v+.77,.14)) + white*(.56*bell(v-.92,.14)+.64*bell(v-.14,.064)+.25*shine);
    col+=tint*shock()*.48;
  `,
    "solid",
    8,
    sword,
  );
  fx.strip(
    3,
    22,
    section +
      `
    float h=u*2.-1.;
    if(id<.5)pos=orb+d*mix(-.46,.35,u)+.042*(cos(a)*e+sin(a)*n);
    else if(id<1.5)pos=orb+d*(.288+.084*h*h)+e*.28*h+(.058-.038*abs(h))*(cos(a)*d+sin(a)*n);
    else pos=orb+d*(-.46+.087*cos(u*3.14159))+.069*sin(u*3.14159)*(cos(a)*e+sin(a)*n);
  `,
    `
    float metal=step(.5,id);
    col=mix(vec3(.04,.042,.093),vec3(.81,.52,.213),metal)*(.58+.45*cos(st.y*tau));
    col+=ice()*(.26+.31*metal)*bell(st.y-.24,.105)+white*.39*bell(st.y-.87,.048);
  `,
    "solid",
    8,
    sword,
  );
  fx.flare(
    `pos=tip;radius=vec2(.365+.24*charge());`,
    `
    col=white;
    opacity=(glint(spin(.58)*q)+.11*bell(r,.37))*(.036+.64*charge()+.27*shock());
  `,
    1,
    sword,
  );
  fx.strip(
    1,
    samples - 1,
    `
    int i=int(uv.x*${samples - 1}.+.5);
    pos=mix(history[i],tips[i],.29+.71*uv.y);
  `,
    `
    float f=pulse(cutAt-.108,cutAt-.036,cutAt+.044,cutAt+.159);
    float y=st.y;
    float edge=bell(y-.968,.025)+.34*bell(y-.841,.013);
    col=ice()+white*edge;
    opacity=f*smoothstep(.15,.91,st.x)*(edge+.22*sq(y));
  `,
    "glow",
    3,
    ribbonMath,
  );
  const sampledPath = `
    int i=int(uv.x*${samples - 1}.+.5);
    vec3 before=history[max(0,i-1)],after=history[min(${samples - 1},i+1)];
    vec3 delta=after-before;
    float speed=smoothstep(.001,.11,length(delta));
    vec3 side=cross(delta,normalize(cameraPosition-history[i]));
    side/=max(length(side),.00001);
    float taper=sin(uv.x*3.14159);
    float width=(.012+.178*edgeWidth*speed)*taper;
  `;
  const sweepVertex =
    sampledPath +
    `
    pos=history[i]+side*((uv.y*2.-1.)*width+.084*taper*speed);
    pos.y=max(pos.y,floorY+.016);
  `;
  fx.strip(
    1,
    samples - 1,
    sweepVertex,
    `
    float grain=grain2(vec2(3.*st.x-p*5.,31.*st.y));
    col=mix(ink,blue*.18,grain*.64);
    opacity=smoothstep(.04,.48,st.x)*.9;
  `,
    "glass",
    1,
    ribbonMath,
  );
  fx.strip(
    1,
    samples - 1,
    sweepVertex,
    `
    float x=st.x,y=st.y;
    float bristle=grain2(vec2(4.*x-p*7.,27.*y));
    float lip=bell(y-.83,.042)+.57*bell(y-.068,.023)+.22*bell(y-.29,.013);
    float hot=bell(y-.68,.13)*x*x;
    col=ice()*(.41+.73*bristle)+white*(lip*.62+hot);
    opacity=smoothstep(.0,.46,x)*(.095*bristle+.75*lip+.46*hot);
  `,
    "glow",
    1,
    ribbonMath,
  );
  fx.flare(
    `
    int k=int(seed.x*${samples - 1}.);
    float age=1.-seed.x;
    float speed=smoothstep(.005,.062,length(history[k+1]-history[k]));
    pos=history[k]+(seed.zyx-.5)*age*vec3(.59,.84,.56);
    radius=vec2(.024+.102*seed.z)*sin(age*3.14159)*speed;
  `,
    `
    if(point3.y<floorY)discard;
    col=ice()+white*bell(r,.14);
    opacity=bell(r,.28)+glint(q);
  `,
    54,
    ribbonMath,
  );

  // Fine displaced edges fan out from the high-speed sections, leaving
  // a clean ball silhouette when velocity drops.
  fx.strip(
    8,
    samples - 1,
    sampledPath +
      `
    float gap=width*(1.09+seed.x*.82)*mix(-1.,1.,step(.5,seed.z));
    pos=history[i]+side*(gap+(uv.y-.5)*(.033+.024*seed.y)*speed);
    pos.z+=width*(seed.y-.5);
  `,
    `
    if(point3.y<floorY)discard;
    float v=smoothstep(.02+.29*seed.z,.48,st.x)*(1.-smoothstep(.59+.22*seed.x,1.,st.x));
    col=mix(ice(),white,.38*seed.y);
    opacity=v*bell(st.y-.5,.28)*(.082+.131*seed.z);
  `,
    "glow",
    1,
    ribbonMath,
  );
  // A second, detached edge opens from the cut and rolls around its plane.
  // The last crescent is left suspended across the gap after the pass.
  const moon = `
    float u=uv.x,v=uv.y;
    float upstroke=rising(),fin=finalCut();
    float age=sat((swing+.02)/.36);
    float draw=smoothstep(-.083,.068,swing);
    float lo=mix(-2.69,-1.62,upstroke);
    float hi=mix(.34,1.56,upstroke);
    float a=mix(lo,hi,u*draw)+age*.49;
    float taper=pow(max(.0,sin(3.14159*u)),.73);
    float radius=(1.81+.39*curve+.22*age)*(1.+.066*id);
    float r=radius-(1.-v)*(.21+.24*edgeWidth)*taper;
    float h=sin(a)*r*arcHeight;
    float b=cos(a)*r;
    vec3 sweepArc=vec3(-1.02+b,.22+.445*h,-.84*h);
    vec3 liftArc=vec3(-.91+b,.235+.905*h,-.48*h);
    // A steep half moon cuts across the target from high right to low left.
    float theta=mix(.043,3.256,u*draw)+.074*age;
    vec3 eclipse=vec3(.77+cos(theta)*r*1.23,-.41+sin(theta)*r*1.078*arcHeight,.48*cos(theta)-.18);
    pos=mix(mix(sweepArc,liftArc,upstroke),eclipse,fin);
    pos.x+=(1.-fin)*.48*age;
    pos.y+=.05*id;
    pos.z+=.085*id;
  `;
  fx.strip(
    1,
    96,
    moon,
    `
    if(point3.y<floorY)discard;
    float x=st.x,y=st.y;
    float bristle=grain2(vec2(2.7*x,28.*y));
    col=ink+vec3(.011,.016,.059)*bristle;
    opacity=pulse(cutAt-.071,cutAt+.032,cutAt+.128,cutAt+.327)*smoothstep(.0,.14,x)*smoothstep(.18,.46,bristle+.18*y+.18*x);
  `,
    "glass",
    2,
    waveMath,
  );
  fx.strip(
    2,
    96,
    moon,
    `
    if(point3.y<floorY)discard;
    float x=st.x,y=st.y;
    float q=grain2(vec2(x*4.-p*6.,36.*y));
    float edge=bell(y-.929,.044)+.42*bell(y-.075,.024);
    float fine=bell(y-.759,.021)+.27*bell(y-.295,.016);
    float hot=bell(x-sat(.45+swing*4.),.263);
    col=ice()+white*edge*(.5+hot)+violet*.51*fine;
    float stripe=hot*bell(y-.795,.24)*(.37+.58*q)+edge+.246*fine;
    opacity=mix(stripe,edge*.4*hot,step(.5,id))*pulse(cutAt-.043,cutAt+.042,cutAt+.108,cutAt+.322)*smoothstep(0.,.23,x)*(1.-smoothstep(.916,1.,x));
  `,
    "glow",
    2,
    waveMath,
  );
  // The landing leaves a short skid on the far side before the return.
  fx.strip(
    42,
    6,
    `
    float f=sat((p-1.678-.061*seed.z)/(.156+.24*seed.y));
    float u=max(0.,f-.24*(1.-uv.x));
    pos=vec3(2.41+seed.z*.493+u*(.246+.87*seed.x),floorY+.028+.84*seed.y*u*(1.-u),.31*(seed.x-.5));
    pos.y+=(uv.y-.5)*.033*uv.x*(1.-f);
  `,
    `
    col=ice()+.42;
    opacity=st.x*bell(st.y-.52,.346);
  `,
    "glow",
    1,
    waveMath,
  );
  // One target. The rising slash lifts it, the pass arrests it in silhouette,
  // then the stored cut opens and kicks it to the opposite side.
  fx.layer(
    new T.CapsuleGeometry(0.347, 1.26, 12, 32),
    `
    float blow=shock();
    vec3 v=position;
    v.y+=.977;
    v.x*=1.-.176*blow;
    v.z*=1.+.121*blow;
    v.xy=spin(-sway())*v.xy;
    pos=v+vec3(mark-.513*knock(),floorY+.021+.432*kick(p-liftAt)+.238*kick(p-burstAt),.19*kick(p-sweepAt));
  `,
    `
    vec3 n=normalize(faceN*mat3(viewMatrix));n.xy=spin(-sway())*n.xy;
    float side=dot(n,normalize(vec3(-.67,.91,.44)));
    float rim=pow(1.-sat(dot(n,normalize(cameraPosition-point3))),3.);
    float seal=pulse(passAt,passAt+.044,burstAt,burstAt+.192);
    float flash=shock();
    col=mix(vec3(.025,.041,.085),vec3(.436,.55,.72),sat(side*.8+.19));
    col+=vec3(.36,.69,1.16)*rim+.13*ice()*bell(st.y-.735,.008);
    col=mix(col,ink+.37*ice()*rim,sat(seal+flash));
    col+=flash*(white*.25*rim+ice()*.092);
  `,
    "solid",
    1,
    waveMath,
  );
  fx.disk(
    `pos*=vec3(1.023,1.,.619);pos+=vec3(mark-.513*knock(),floorY+.013,0.);`,
    `
    col=ink;opacity=.85*bell(r,.51);
  `,
    1,
    "glass",
    waveMath,
  );

  // One cut mark per contact. Let the black wedge arrive before the
  // narrow white core, and keep the pass visible until the delayed break.
  const cross = `
    float i=floor(id*.5),branch=mod(id,2.);
    float t0=strikeAt(i), a=p-t0;
    float open=smoothstep(-.008,.023,a);
    float heavy=step(1.5,i);
    float size=(1.54+.76*heavy)*mix(1.,.398,branch);
    float theta=i<.5?.42:i<1.5?1.07:i<2.5?.77:-.84;
    float u=2.*uv.x-1.;
    vec2 dir=polar(theta+branch*1.574);
    float w=(1.-abs(u))*mix(.228,.078,branch)*(.23+.77*bell(a-.028,.051));
    pos=center(i)+vec3(dir*u*size*open+vec2(-dir.y,dir.x)*w*(uv.y-.5),.161);
  `;
  fx.strip(
    8,
    12,
    cross,
    `
    float i=floor((id+.5)*.5);
    float a=p-strikeAt(i);
    col=ink;
    opacity=smoothstep(-.009,.008,a)*(1.-smoothstep(.041,.11,a));
  `,
    "glass",
    1,
    waveMath,
  );
  fx.strip(
    8,
    12,
    cross,
    `
    float i=floor((id+.5)*.5);
    float a=p-strikeAt(i);
    float wait=step(1.5,i)*(1.-step(2.5,i))*.167;
    float branch=mod(floor(id+.5),2.);
    col=white+ice();
    opacity=smoothstep(.007,.026,a)*(1.-smoothstep(.094+wait,.239+wait,a))*bell(st.y-.5,.26)*mix(1.,.76,branch);
  `,
    "glow",
    1,
    waveMath,
  );
  fx.flare(
    `
    float i=id;
    pos=center(i)+vec3(0.,0.,.21);
    radius=vec2(.99+.61*step(1.5,i));
  `,
    `
    float i=floor(id+.5);
    float a=p-strikeAt(i);
    vec2 v=spin(i<.5?-.42:i<1.5?-1.07:i<2.5?-.77:.84)*q;
    col=ice()+white*bell(r,.13);
    opacity=(glint(v)*1.32+.27*bell(r,.433))*bell(a-.057,.067)*smoothstep(.008,.037,a);
  `,
    4,
    waveMath,
  );
  // Jagged pressure bloom. The gaps and near-black faces preserve the
  // target outline even when several edges catch light simultaneously.
  const petals = `
    float i=floor(id/14.);
    float a=p-strikeAt(i);
    float u=uv.x,v=uv.y*2.-1.;
    float end=step(2.5,i);
    float life=sat((a-.018*seed.z)/(.273+.16*end));
    float size=(.42+.71*seed.x+.34*end)*(1.-pow(1.-sat(life*2.42),3.));
    float angle=id*2.39996+life*.181+.471*seed.z;
    float arc=(1.-u)*(.64+.32*seed.y)+.139*sin(3.14159*u);
    float r=mix(.082+.60*life,1.+.288*sq(seed.y),u);
    vec2 b=spin(angle)*vec2(size*r,size*(v*(.069+.227*seed.y)*arc+.146*r*r));
    pos=vec3(mark,(i>.5&&i<1.5)?.23:.04,-.219)+vec3(b,.293*seed.z);
  `;
  fx.strip(
    56,
    14,
    petals,
    `
    float i=floor((id+.5)/14.);
    float a=p-strikeAt(i);
    float end=step(2.5,i);
    float dry=grain2(vec2(st.x*4.,st.y*11.+id));
    col=ink+.023*ice()*st.x;
    opacity=smoothstep(.0,.025,a)*(1.-smoothstep(.052,.142+.033*end,a))*smoothstep(.14,.53,dry+.4-st.x*.61);
  `,
    "glass",
    1,
    waveMath,
  );
  fx.strip(
    56,
    14,
    petals,
    `
    float i=floor((id+.5)/14.);
    float a=p-strikeAt(i);
    float u=st.x,v=st.y;
    float end=step(2.5,i);
    float lip=bell(v-.92,.141)+.51*bell(v-.04,.071);
    float rip=grain2(vec2(3.*u+id,12.*v));
    col=ice()+white*bell(u-.52,.26);
    opacity=bell(a-.072,.058+.014*end)*smoothstep(.008,.043,a)*(.86*lip+.42*sq(u))*(1.-smoothstep(.32+.23*rip,.65+.35*rip,u))*smoothstep(.06,.54,rip);
  `,
    "glow",
    1,
    waveMath,
  );
  fx.strip(
    164,
    4,
    `
    float i=floor(id/41.);
    float a=p-strikeAt(i);
    float f=sat((a-.021*seed.x)/(.219+.34*seed.z));
    float u=max(0.,f-(1.-uv.x)*(.09+.26*seed.y));
    float r=(.317+1.43*seed.y+.514*step(2.5,i))*(1.-pow(1.-u,3.));
    vec2 d=polar(seed.z*tau);
    vec2 b=d*r+vec2(-d.y,d.x)*(.015+.038*seed.x)*sin(uv.x*3.14159)*(uv.y-.5)*(1.-f);
    pos=center(i)+vec3(b.x,b.y-.92*u*u,.51*u*(seed.x-.5));
  `,
    `
    if(point3.y<floorY)discard;
    col=mix(ice(),white,seed.x);
    opacity=st.x*bell(st.y-.5,.38);
  `,
    "glow",
    1,
    waveMath,
  );

  // A broken rim opens behind the target on the delayed hit. Offset
  // its crest and split the strokes as they accelerate out of the cut.
  fx.strip(
    9,
    46,
    `
    float a=sat((p-burstAt-.012*seed.y)/.294);
    float f=1.-pow(1.-a,3.);
    float u=uv.x;
    float ang=id*2.39996+u*(.41+.93*seed.y)-.45*f;
    float w=sin(3.14159*u)*(1.-a);
    float r=(.134+f*(.91+seed.x*.8))*(1.+w*(uv.y-.5)*.44);
    vec2 dir=polar(ang);
    pos=vec3(mark-.38*f,.058,-.23)+vec3(dir*r,.46*sin(2.*ang)*f);
  `,
    `
    if(point3.y<floorY)discard;
    float a=p-burstAt;
    float f=grain2(vec2(st.x*5.+id,st.y*11.));
    float edge=bell(st.y-.819,.042);
    col=ice()+white*edge;
    opacity=smoothstep(.027,.069,a)*(1.-smoothstep(.097,.293,a))*(edge+.56*f*bell(st.y-.62,.224))*sin(3.14159*st.x);
  `,
    "glow",
    2,
    waveMath,
  );
  fx.flare(
    `
    float f=sat((p-burstAt-.055*seed.y)/.55);
    float a=seed.z*tau;
    float d=(1.-pow(1.-f,3.))*(.54+1.33*seed.x);
    pos=vec3(mark+cos(a)*d-.482*f,.07+sin(a)*d-.69*f*f,.51+.216*sin(a*4.));
    radius=vec2(.051+.143*seed.y)*sin(f*3.14159);
  `,
    `
    if(point3.y<floorY)discard;
    col=ice()+.83;
    opacity=glint(spin(.61)*q)+bell(r,.238);
  `,
    48,
    waveMath,
  );
  // A low wedge of air marks the entry. On the crossing cut it reverses,
  // narrows to a line and clears before the delayed release.
  fx.strip(
    54,
    12,
    `
    float fin=step(23.5,id);
    float d=1.-uv.x;
    float x=orb.x+(2.*fin-1.)*(.075+d*(1.14+seed.x*2.52));
    float r=(seed.y-.5)*(.13+1.19*d);
    float w=(.026+.135*pow(seed.z,4.))*sin(3.14159*uv.x);
    pos=vec3(x,orb.y+r+w*(uv.y-.5)+mix(-.26,.32,fin)*d,orb.z+.28*(seed.y-.5));
  `,
    `
    float fin=step(23.5,id);
    float a=p-mix(sweepAt,passAt,fin);
    col=mix(blue,white,seed.x);
    if(point3.y<floorY)discard;
    opacity=smoothstep(-.098+.038*fin,-.028+.016*fin,a)*(1.-smoothstep(-.011+.054*fin,.054+.053*fin,a))*sq(st.x)*smoothstep(.0,.53,st.x)*bell(st.y-.5,.27);
  `,
    "glow",
    1,
    waveMath,
  );
  fx.disk(
    `
    float a=p-strikeAt(id);
    float f=sat(a/.356);
    pos*=vec3(1.38+1.75*f,1.,1.37*f+.52);
    pos+=vec3(mark,floorY+.016,.01);
  `,
    `
    float a=p-strikeAt(floor(id+.5));
    float n=grain2(point3.xz*4.);
    col=ice();
    opacity=bell(a-.087,.131)*smoothstep(.003,.061,a)*(.31*bell(r,.46)+.33*bell(r-.66-.094*n,.023)*n);
  `,
    4,
    "glow",
    waveMath,
  );

  const effect = fx.finish();
  const offset = new T.Vector3(0.184, 0, 0);
  effect.layout.framing.translate(offset);
  effect.layout.motion.translate(offset);
  return {
    ...effect,
    renderShot(
      camera: T.PerspectiveCamera,
      target: T.Vector3,
      render: () => void,
    ) {
      shoot(
        camera,
        target,
        render,
        uniforms.p.value,
        uniforms.cameraMotion.value,
      );
    },
    update(seconds: number) {
      const time = seconds % duration;
      const k =
        time < (sweep + lift) * 0.5 ? 0 : time < (lift + release) * 0.5 ? 1 : 2;
      uniforms.cutAt.value = cuts[k];
      uniforms.swing.value = time - cuts[k];
      const span =
        (0.196 + 0.082 * T.MathUtils.smoothstep(time, 1.79, 2.06)) *
        Number(uniforms.trail.value);
      for (let i = 0; i < samples; i++) {
        const past = time - span * (1 - i / (samples - 1));
        const sample = past < 0 ? past + duration : past;
        positionAt(sample, history[i]);
        bladeAt(sample, history[i], tips[i]);
      }
      effect.update(seconds);
    },
  };
}
