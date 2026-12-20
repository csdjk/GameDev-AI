import { clone } from "three/addons/utils/SkeletonUtils.js";
import { loadQuinn } from "../../../website/catalog/preview-model";
import * as T from "three";
import {
  sequence,
  cells,
  type Host,
} from "../../../website/rendering/elemental";
// The smaller, slower wave stays synchronized with the caster in Vesper Duel.
export function createDuelTide(host: Host) {
  const fx = sequence(host, {
    duration: 4.5,
    frame: [5.6, 3.18, 2.2],
    extent: 4,
    view: [0.28, 0.38, 1],
    fields: ["spireHeight", "slant", "heat", "eject"],
  });
  const path = `
 float born(float x){return .27+.31*(x+2.25);}
 float growth(float age){return smoothstep(0.,.27,age)*(1.-smoothstep(1.53,2.65,age))+.12*bell(age-.27,.09);}
 `;
  const stone = new T.CylinderGeometry(
    0.085,
    0.48,
    1,
    6,
    3,
    false,
  ).toNonIndexed();
  fx.layer(
    stone,
    `
 float cluster=floor(id/5.),slot=mod(id,5.);
 float x=-2.16+cluster*.61;
 float age=p-born(x)-seed.y*.13;
 float h=growth(age);
 float size=slot<.5?1.:.23+.41*seed.x;
 float y=position.y+.5;
 vec2 base=polar(slot*2.37+cluster)*(.21+.38*seed.z)*step(.1,slot);
 pos.xz=spin(id*3.57)*position.xz*(.66+size*.47);
 pos.xz+=base+vec2(x,.16*sin(2.*cluster))+y*slant*(base*.86+vec2(.47,.04))*size;
 pos.y=(y*(1.41+1.19*seed.x)+.27*position.x-.16*position.z)*size*spireHeight*h-.04;
 pos.y-=1.-h;
 `,
    `
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 float shade=.13+.87*abs(dot(n,normalize(vec3(-.49,.83,.26))));
 vec2 v=vec2(point3.x+point3.z*.67,point3.y*.53);
 vec2 grain=v*5.3;
 float noise=fbm(grain*5.);
 float vein=cell(grain+.41*noise).x;
 float lava=(bell(vein,.033)+.39*bell(vein,.114))*smoothstep(.31,.7,noise);
 float ember=heat*(lava+.64*exp(-point3.y*3.2));
 col=vec3(.066,.104,.18)*sq(shade)*(.48+noise)+vec3(.009,.006,.015);
 col+=tint*ember*2.33+vec3(1.,.42,.05)*sq(ember);
 `,
    "solid",
    40,
    path + cells,
  );
  fx.disk(
    `pos*=vec3(3.13,1.,1.49);pos.y=.014;`,
    `
 float x=q.x*3.13,age=p-born(x);
 float z=q.y+.113*sin(x*6.)+.14*grain2(vec2(x*17.,2.));
 float crack=cell(vec2(x,z)*4.+.28*grain2(q*57.)).x;
 float m=bell(z,.57)*(1.-smoothstep(.77,1.,r))*smoothstep(-.23,.02,age)*(1.-smoothstep(1.5,2.5,age));
 col=tint*heat*1.9+vec3(.45,.124,.014);
 opacity=m*(.36+bell(crack,.051)*1.3+bell(z,.094));
 `,
    1,
    "glow",
    path + cells,
  );
  fx.layer(
    new T.DodecahedronGeometry(0.096),
    `
 float x=mix(-2.18,2.18,seed.x);
 float a=p-born(x)-seed.y*.2;
 float u=max(0.,a);
 float y=max(0.,u*(1.25-u)*3.5)+.35*max(0.,(u-1.25)*(1.87-u)*6.);
 pos.xz=spin(id+u*5.)*pos.xz;pos.xy=spin(u*7.)*pos.xy;
 pos*=step(0.,a)*(.3+seed.z)*(1.-smoothstep(1.56,2.26,u));
 pos+=vec3(x+u*(seed.z-.38),.046+y*eject*(.2+1.31*seed.y),sin(id)*(.39+u*.69));
 `,
    `col=vec3(.09,.13,.2)*sq(faceN.y)+tint*heat*max(0.,faceN.x)*.51;`,
    "solid",
    135,
    path,
  );
  fx.flare(
    `
 float x=mix(-2.24,2.24,seed.x),age=p-born(x)-seed.y*.59;
 pos=vec3(x+age*(seed.y-.32),.05+age*(seed.z*4.5-age*3.16)*eject,sin(id)*.78);
 radius=vec2(.022,.13)*step(.0,age)*seed.z;
 `,
    `col=tint*2.1+vec3(1.,.52,.08);opacity=bell(r,.58);`,
    430,
    path,
  );
  fx.flare(
    `
 float x=mix(-2.14,2.14,seed.x),a=p-born(x);
 pos=vec3(x,.17+.35*a,.27+seed.y*.46);
 radius=vec2(.77,.56)*growth(a);
 `,
    `col=tint*heat;opacity=.19*bell(r,.52)*fbm(q*4.-p);`,
    32,
    path,
  );
  return fx.finish();
}

// Seven pressure fronts. The same clock drives the fault, slabs and ejecta.
// vSurface is measured on the stone before translation so the crust stays put.
const fault = /* glsl */ `
  float startX(float k){return -2.29+.705*k;}
  // Two accelerating bursts, then a held beat before the capstone.
  float onset(float k){
    return .36+.242*k-.021*sq(k)+.126*max(0.,k-3.)+.386*max(0.,k-5.);
  }
  float arrival(float x){return onset(clamp((x+2.29)/.705,0.,6.));}
  float opening(float a){return smoothstep(-.21,-.032,a)*(1.-smoothstep(1.37,2.31,a));}
  float seam(float x){return .132*sin(3.9*x)+.061*sin(x*14.)+.047*(grain2(vec2(x*20.,4.))-.5);}
  float up(float a){return 1.-pow(1.-sat(a/.155),3.);}
  float punch(float a){return smoothstep(-.013,.041,a)*(1.-smoothstep(.074,.321,a));}
  vec3 magma(float t){
    return tint*(.73+1.61*t)+vec3(1.11,.38,.037)*sq(t)+vec3(.58,.47,.19)*pow(sat(t),5.);
  }
`;

// A split crown, broken shoulder and keyed widths give every radial facet a
// different silhouette. The rock translates out of the ground at full size.
const column =
  fault +
  /* glsl */ `
  varying vec3 vSurface;
  varying float age;
  #ifdef IS_VERTEX
  vec3 outcrop(float k,float slot,vec3 v){
    const float height[7]=float[7](1.22,1.66,1.31,2.32,1.34,1.74,3.04);
    float x=startX(k);
    float hero=1.-step(.5,slot);
    float companion=1.-step(3.5,slot);
    float a=slot*2.4+1.44*k;
    vec2 fan=polar(a)*(1.-hero);
    vec2 base=vec2(x,.13*sin(3.9*x))+fan*(.28+.42*seed.z);
    age=p-onset(k)-(1.-hero)*(.013+.123*seed.x);
    float t=v.y+.5;
    vec2 radial=v.xz;
    float noise=hash(floor(radial*11.+.5)+id*7.61);
    float tilt=dot(radial,polar(1.71*id+.45));
    float h=height[int(k)]*mix(mix(.105,.33+.314*seed.x,companion),1.,hero)*spireHeight;
    float w=mix(.14+.155*seed.y,.414+.127*seed.x+.225*step(5.5,k),hero);
    float tip=smoothstep(.68,1.,t);
    float y=t+(.062+.126*tip)*tilt*t+(.139*noise-.087)*t;
    float top=mix(.55,.32,seed.y);
    float stepIn=.084*sin(16.*t+id)+.115*step(.56,t);
    float width=(1.04-.19*t-top*tip-stepIn)*(.74+.47*noise);
    if(slot>3.5)width*=1.-.52*tip;
    vec2 face=spin(.79*id)*radial*w*width;
    face+=w*vec2(.139*sin(8.*t+id),.107*sin(4.6*t-id))*t;
    float sink=smoothstep(1.61+.16*seed.x,2.23+.09*seed.y,age+.27*step(5.5,k));
    vec2 lean=vec2(.37+.22*seed.y+.12*cos(k*2.6),-.064)+fan*.72;
    vec2 shift=lean*h*.61*slant*(y-1.+up(age)-sink);
    shift+=sink*fan*w*.39;
    vSurface=vec3(face.x+base.x,h*y,face.y+base.y);
    float lift=up(age)+.061*bell(age-.129,.041)-sink;
    return vec3(base.x+face.x+shift.x,h*(y-1.23*(1.-lift)-.13*(1.-t))-.074,base.y+face.y+shift.y);
  }
  #endif
`;

// A planted back foot carries the weight while the front knee lifts. Targets
// are authored relative to the caster, independent of the gallery orbit.
const origin = -4.05;
const stamp = 0.17;
function createStomper(asset: Awaited<ReturnType<typeof loadQuinn>>) {
  const actor = clone(asset.scene),
    root = new T.Group();
  const idle = T.AnimationClip.findByName(asset.animations, "Idle");
  if (!idle) throw new Error("Quinn is missing the Idle pose");
  const mixer = new T.AnimationMixer(actor);
  mixer.clipAction(idle).play();
  mixer.setTime(0);
  actor.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(actor, true);
  const scale = 2.15 / (bounds.max.y - bounds.min.y);
  actor.scale.multiplyScalar(scale);
  actor.position.y -= bounds.min.y * scale;
  actor.rotation.y += 1.17;
  root.add(actor);
  root.position.set(origin, 0, 0.22);
  root.updateMatrixWorld(true);

  const light = { value: 0 },
    color = new T.Color(),
    palm = new T.Vector3();
  const suit = new T.MeshStandardMaterial({
    color: 0x526078,
    roughness: 0.62,
    metalness: 0,
  });
  suit.onBeforeCompile = (shader) => {
    shader.uniforms.lavaTint = { value: color };
    shader.uniforms.radiance = light;
    shader.uniforms.fist = { value: palm };
    shader.fragmentShader =
      "uniform vec3 lavaTint,fist;uniform float radiance;\n" +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
      vec3 key=mat3(viewMatrix)*normalize(vec3(-.41,.79,.28));
      vec3 delta=(viewMatrix*vec4(fist,1.)).xyz+vViewPosition;
      float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
      float bounce=max(0.,dot(normal,mat3(viewMatrix)*normalize(vec3(.86,-.45,-.13))));
      float glow=.44/(1.+17.*dot(delta,delta));
      totalEmissiveRadiance+=vec3(.14,.21,.33)*(.13+max(0.,dot(normal,key))+.96*rim)
       +lavaTint*radiance*(.53*bounce+glow+.43*rim*bounce);
    `,
      );
  };
  const rigs = new Set<T.Skeleton>();
  actor.traverse((n) => {
    if (n instanceof T.Mesh) {
      n.material = suit;
      n.frustumCulled = false;
    }
    if (n instanceof T.SkinnedMesh) rigs.add(n.skeleton);
  });

  const joint = (name: string) => {
    const bone = actor.getObjectByName(name);
    if (!bone?.parent) throw new Error("Missing Quinn joint: " + name);
    return bone;
  };
  const v = () => new T.Vector3();
  const hip = joint("pelvis"),
    spine = joint("spine_02"),
    neck = joint("neck_01");
  const restHip = root.worldToLocal(hip.getWorldPosition(v()));
  const restSpine = spine.quaternion.clone(),
    restNeck = neck.quaternion.clone();
  const basis = new T.Quaternion(),
    rotation = new T.Quaternion(),
    turn = new T.Quaternion();
  const up = new T.Vector3(0, 1, 0),
    side = new T.Vector3(0, 0, 1);
  function lean(
    bone: T.Object3D,
    rest: T.Quaternion,
    yaw: number,
    roll: number,
  ) {
    bone.parent!.getWorldQuaternion(basis);
    rotation
      .setFromAxisAngle(up, yaw)
      .premultiply(turn.setFromAxisAngle(side, roll));
    bone.quaternion
      .copy(rotation.multiply(basis).premultiply(basis.invert()))
      .multiply(rest);
  }
  // Store each segment's rest direction once. Solve the bend in the plane
  // of the pole and the target, then restore the sole's initial orientation.
  function chain(names: string[], pole: T.Vector3, plant = false) {
    const [a, b, c] = names.map(joint);
    const A = a.getWorldPosition(v()),
      B = b.getWorldPosition(v()),
      C = c.getWorldPosition(v());
    const first = B.clone().sub(A),
      second = C.clone().sub(B);
    const l = first.length(),
      m = second.length();
    first.normalize();
    second.normalize();
    const qa = a.getWorldQuaternion(new T.Quaternion()),
      qb = b.getWorldQuaternion(new T.Quaternion());
    const qc = c.getWorldQuaternion(new T.Quaternion());
    const axis = v(),
      mid = v(),
      end = v();
    return (x: number, y: number, z: number) => {
      a.getWorldPosition(A);
      axis.subVectors(root.localToWorld(end.set(x, y, z)), A);
      const d = T.MathUtils.clamp(
        axis.length(),
        Math.abs(l - m) + 0.001,
        l + m - 0.002,
      );
      axis.normalize();
      const along = (d * d + l * l - m * m) / (2 * d);
      mid
        .copy(pole)
        .addScaledVector(axis, -pole.dot(axis))
        .setLength(Math.sqrt(Math.max(0, l * l - along * along)))
        .addScaledVector(axis, along);
      end.copy(axis).multiplyScalar(d).sub(mid).normalize();
      a.parent!.getWorldQuaternion(basis);
      a.quaternion
        .setFromUnitVectors(first, mid.normalize())
        .multiply(qa)
        .premultiply(basis.invert());
      a.getWorldQuaternion(basis);
      b.quaternion
        .setFromUnitVectors(second, end)
        .multiply(qb)
        .premultiply(basis.invert());
      if (plant)
        c.quaternion.copy(qc).premultiply(b.getWorldQuaternion(basis).invert());
    };
  }
  const left = chain(
    ["thigh_l", "calf_l", "foot_l"],
    new T.Vector3(1, 0, -0.32),
    true,
  );
  const right = chain(
    ["thigh_r", "calf_r", "foot_r"],
    new T.Vector3(0.83, 0, 0.75),
    true,
  );
  const strike = chain(
    ["upperarm_r", "lowerarm_r", "hand_r"],
    new T.Vector3(-0.44, -0.91, 0.77),
  );
  const guard = chain(
    ["upperarm_l", "lowerarm_l", "hand_l"],
    new T.Vector3(-0.69, -0.72, -0.39),
  );
  const hand = joint("hand_r"),
    restHand = hand.quaternion.clone();
  const knuckle = joint("middle_01_r");
  // In Quinn's idle stance the forward sole is 4.7 mm higher than the support foot.
  const soleL =
    root.worldToLocal(joint("foot_l").getWorldPosition(v())).y - 0.0047;
  const soleR = root.worldToLocal(joint("foot_r").getWorldPosition(v())).y;
  const shift = v();
  const ease = T.MathUtils.smoothstep;
  return {
    root,
    color,
    palm,
    update(t: number, heat: number) {
      // The anticipation wraps around the loop instead of delaying eruption.
      const load = ease(t, 3.83, 4.46) + 1 - ease(t, 0.025, stamp);
      const down = ease(t, 0.025, stamp) * (1 - ease(t, 3.62, 4.16));
      const recoil = ease(t, 1.27, 1.66) * (1 - ease(t, 1.66, 1.825));
      const finish = ease(t, 1.69, 1.82) * (1 - ease(t, 1.92, 2.52));
      const push =
        ease(t, 0.15, 0.305) * (1 - ease(t, 2.22, 3.14)) - 0.56 * recoil;
      const shock = Math.exp(-(((t - 0.224) / 0.103) ** 2));
      const brace = ease(t, 0.22, 0.62) * (1 - ease(t, 2.41, 3.55));
      const pulse =
        Math.exp(-(((t - 0.41) / 0.095) ** 2)) +
        0.74 * Math.exp(-(((t - 0.96) / 0.14) ** 2)) +
        0.88 * Math.exp(-(((t - 1.91) / 0.08) ** 2));
      const breath = 0.015 * Math.cos((t * Math.PI * 2) / 4.5);
      shift.copy(restHip);
      shift.x +=
        -0.164 * load +
        0.094 * down +
        0.062 * push -
        0.038 * pulse -
        0.145 * recoil +
        0.058 * finish;
      shift.y +=
        -0.093 +
        0.059 * load -
        0.152 * down -
        0.11 * shock +
        0.036 * brace -
        0.074 * recoil -
        0.069 * finish +
        breath;
      hip.position.copy(hip.parent!.worldToLocal(root.localToWorld(shift)));
      lean(
        spine,
        restSpine,
        -0.51 * load + 0.53 * push,
        0.16 * load -
          0.65 * push -
          0.13 * shock +
          0.21 * brace +
          0.085 * pulse -
          0.18 * finish,
      );
      lean(
        neck,
        restNeck,
        0.3 + 0.4 * load - 0.48 * push,
        -0.18 * load + 0.28 * push,
      );
      left(0.21 + 0.23 * down + 0.065 * load, soleL + 0.45 * load, -0.15);
      right(-0.37, soleR, 0.18);
      strike(
        0.11 -
          0.36 * load +
          0.99 * push -
          0.092 * pulse -
          0.31 * recoil +
          0.124 * finish,
        1.06 +
          0.57 * load -
          0.28 * shock +
          0.24 * brace +
          0.19 * recoil -
          0.22 * finish +
          breath -
          0.051 * pulse,
        0.44 - 0.23 * push + 0.17 * recoil,
      );
      guard(
        0.39 + 0.13 * load - 0.79 * push + 0.43 * recoil,
        1.12 + 0.36 * load - 0.19 * push + 0.28 * recoil + breath,
        -0.32 - 0.11 * push,
      );
      lean(hand, restHand, 0, 0.48 * load + 1.17 * push);
      hand.getWorldPosition(palm).lerp(knuckle.getWorldPosition(shift), 0.53);
      light.value =
        heat *
        (0.71 * load +
          1.51 * shock +
          0.78 * push +
          0.22 * brace +
          0.41 * pulse +
          0.91 * recoil +
          0.6 * finish);
    },
    dispose() {
      root.removeFromParent();
      mixer.stopAllAction();
      mixer.uncacheRoot(actor);
      for (const rig of rigs) rig.dispose();
      suit.dispose();
    },
  };
}

export async function createDemo(host: Host) {
  const caster = createStomper(await loadQuinn());
  const fx = sequence(host, {
    duration: 4.5,
    frame: [6.76, 3.43, 2.89],
    extent: 4,
    view: [0.18, 0.29, 1],
    fields: ["spireHeight", "slant", "heat", "eject"],
  });
  fx.layer(
    new T.CylinderGeometry(1, 1, 1, 7, 5, false).toNonIndexed(),
    `pos=outcrop(floor(id/8.),mod(id,8.),position);`,
    `
    if(point3.y<.0)discard;
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    vec3 eye=normalize(cameraPosition-point3);
    float facing=sat(dot(n,normalize(vec3(-.68,.83,.24))));
    float rim=pow(1.-sat(dot(n,eye)),3.);
    vec2 uvp=vec2(vSurface.x+.65*vSurface.z,vSurface.y);
    vec2 uvRock=uvp*vec2(2.62,1.28);
    float band=fbm(uvRock*vec2(3.1,12.));
    float grit=grain2(uvp*117.);
    vec2 warped=uvRock+vec2(.38,.51)*(band-.5)+.035*(grit-.5);
    vec2 edge=cell(warped);
    float plates=smoothstep(.22,.8,band+.136*edge.y);
    float timeCool=smoothstep(.18,1.74,age+.14*point3.y);
    float hearth=exp(-point3.y*2.49)*opening(age);
    float burst=punch(age);
    // Broken crust stays fixed. Only the liquid visible in the cuts descends.
    float liquid=fbm(uvp*vec2(4.1,1.68)+vec2(.0,age*1.42));
    float flow=sat(.28+.79*liquid-.49*timeCool+.41*hearth+.31*burst);
    float cut=edge.x+.075*(.53-band);
    float core=bell(max(0.,cut),.017+.126*sq(flow))*smoothstep(.34,.83,flow+.14*band)*(.28+.72*smoothstep(.12,.62,edge.y));
    float layers=fract(uvp.y*6.3-uvp.x*2.4+.19*band+.46*edge.y);
    float ledge=bell(layers-.69,.051)*smoothstep(.22,.69,band);
    float pits=smoothstep(.55,.85,grit)*smoothstep(.26,.62,band);
    float halo=bell(edge.x,.23)*flow*flow;
    float hot=heat*(core+.24*halo+.61*hearth+.098*burst+.073*ledge*flow);
    vec3 coal=mix(vec3(.008,.008,.019),vec3(.109,.12,.163),sq(facing)*(.39+.61*plates));
    coal*=(.48+.51*band+.18*grit+.21*ledge)*(1.-.59*pits);
    coal*=.63+.37*smoothstep(.13,.36,layers);
    coal+=vec3(.126,.163,.238)*(.36*rim+.217*sat(n.y));
    coal+=vec3(.18,.21,.27)*pow(sat(dot(n,normalize(eye+vec3(-.4,.61,-.71)))),18.)*plates;
    float bevel=bell(cut-.14,.038)*plates;
    coal+=vec3(.16,.19,.25)*bevel*(.24+facing);
    float orange=sat(.59*core+.48*hearth+.46*burst+.24*liquid);
    col=coal+hot*mix(tint*vec3(.82,.16,.07),magma(orange),orange);
    col+=tint*heat*(.12+.7*max(.0,-n.y))*(flow*.16+hearth);
    `,
    "solid",
    56,
    column + cells,
  );

  // Dark broken banks under the roots and a moving incision down the centre.
  const ground = `
    float x=point3.x,z=point3.z-seam(x);
    float a=p-arrival(x);
    float border=1.-smoothstep(.76,1.,r);
    float rough=fbm(vec2(x*4.,z*5.));
    float edge=abs(z)+.38*(rough-.5);
    float mask=border*opening(a)*smoothstep(${stamp},.225,p)*(1.-smoothstep(4.14,4.48,p));
  `;
  fx.disk(
    `pos*=vec3(3.55,1.,1.86);pos.y=.012;`,
    ground +
      `
    col=vec3(.009,.005,.013);
    opacity=mask*(1.-smoothstep(.39,1.07,edge));
  `,
    1,
    "glass",
    fault,
  );
  fx.disk(
    `pos*=vec3(3.55,1.,1.86);pos.y=.018;`,
    ground +
      `
    vec2 rock=cell(vec2(x*2.06,z*2.57)+.46*rough);
    float veins=bell(rock.x,.038+.055*rough)*(1.-smoothstep(.25,1.19,edge));
    float center=bell(z,.053+.183*rough);
    float spread=bell(edge,.49+.21*punch(a));
    float f=1.-smoothstep(.84,2.06,a);
    col=magma(sat(.27*spread+.55*center+.41*veins+.37*punch(a)));
    opacity=heat*mask*((.29*spread+.67*veins+center)*(.43+.57*f)+.37*bell(edge-.82*up(a),.043)*punch(a));
  `,
    1,
    "glow",
    fault + cells,
  );

  // A lip of dark plates peels up on both banks before the large spires.
  fx.layer(
    new T.CylinderGeometry(0.81, 1, 1, 5, 1).toNonIndexed(),
    `
    float x=-2.68+5.34*fract(id*.618034);
    float a=p-arrival(x)+.08;
    float signZ=mod(id,2.)*2.-1.;
    float open=opening(a);
    float rise=up(a)+.41*punch(a);
    float width=.09+.19*seed.z;
    pos.xz=spin(id*12.78)*pos.xz;
    pos*=vec3(width,.11+.18*seed.y,width*.86)*open;
    pos.yz=spin(signZ*rise*(.38+.48*seed.y))*pos.yz;
    pos.x+=x;
    pos.y+=.043*rise*open-.061;
    pos.z+=seam(x)+signZ*(.29+seed.x*.54+.153*rise);
  `,
    `
    if(point3.y<.0)discard;
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    float a=p-arrival(point3.x);
    float rough=fbm(point3.xz*24.);
    float hot=(.2+.66*max(0.,-n.z*sign(point3.z)))*bell(a-.29,.76);
    col=vec3(.024,.032,.048)*(.28+rough+sat(n.y)) + tint*heat*hot*(.08+rough);
  `,
    "solid",
    86,
    fault,
  );

  // Pressure builds underneath the last slab, opening branching cuts before
  // the impact front pushes past them. Keep the centre clear for the column.
  fx.disk(
    `pos*=vec3(2.83,1.,2.41);pos+=vec3(startX(6.),.026,0.);`,
    `
    float a=p-onset(6.);
    float charge=smoothstep(-.46,-.035,a)*(1.-smoothstep(.02,.32,a));
    float front=1.-sq(1.-sat(a/.48));
    float n=fbm(q*8.7);
    float d=r+.126*(n-.5);
    float arc=angle*6.+n*2.8;
    float spokes=abs(sin(arc+.66*sin(arc*3.)));
    float tear=bell(spokes,.21+fwidth(spokes)*.25)*smoothstep(.28,.66,n+.12*sin(arc));
    float ring=bell(d-.86*front,.018+.032*n);
    float wave=(ring*(.18+tear+n)+.51*bell(d-.79*front,.145))*punch(a);
    float cracks=(tear+.22*bell(d,.51))*(1.-smoothstep(.34,.91,d))*
      (charge+smoothstep(-.04,.07,a)*(1.-smoothstep(.33,1.47,a)));
    col=magma(sat(.16+wave+cracks));
    opacity=heat*(wave+.99*cracks)*(1.-smoothstep(.85,1.,r));
    `,
    1,
    "glow",
    fault,
  );

  // A few broad, torn sheets of melt curl out behind the basalt. The leading
  // edge travels farther than the root, then separates into airborne drops.
  fx.strip(
    21,
    18,
    `
    float k=floor(id/3.),lane=mod(id,3.);
    float a=p-onset(k)-.046*seed.z;
    float f=sat(a/(.55+.19*seed.x));
    float u=uv.x,v=uv.y-.5;
    float s=mix(.81*f*f,f,u);
    float big=step(5.5,k),accent=big+.43*step(2.5,k)*step(k,3.5);
    float side=lane<.5?-1.:1.;
    float reach=(.69+.42*seed.y+.59*accent)*side;
    float peak=(1.03+.87*seed.z+1.26*accent)*sqrt(eject);
    float width=(.23+.35*seed.x+.39*accent)*(1.-.87*u)*sin(3.14159*f);
    float sweep=s*(.41+1.68*s);
    pos.x=startX(k)+side*(.21+.36*big)+reach*sweep+v*width+.45*s;
    pos.y=.026+4.*peak*s*(1.-s)+.32*v*width;
    pos.z=.13*sin(3.9*startX(k))-.38-.36*seed.y+.24*sin(s*6.+id);
    if(lane>1.5){pos.z+=1.39;pos.y*=.46;}
    `,
    `
    float k=floor((id+.5)/3.);
    float a=p-onset(k)-.046*seed.z;
    float f=sat(a/(.55+.19*seed.x));
    vec2 flow=vec2(st.x*2.9-f*3.5,st.y*4.+id);
    float n=fbm(flow);
    float edge=abs(2.*st.y-1.+.58*(n-.5));
    float fire=n-.26*edge-.31*st.x+.1-.44*f;
    float flame=smoothstep(.04,.245,fire)*(1.-smoothstep(.46,1.,edge));
    float core=smoothstep(.21,.49,fire);
    col=mix(tint*vec3(1.5,.29,.19),magma(.54+.46*core),.23+.77*core);
    opacity=heat*flame*smoothstep(.0,.078,f)*(1.-smoothstep(.41,.91,f))*
      smoothstep(.0,.32,st.x)*(1.-smoothstep(.81,1.,st.x));
    `,
    "glow",
    3,
    fault,
  );

  // Heavy angular fragments roll outwards and bounce only once. A second
  // layer of chips crosses them at higher speed and fades before landing.
  fx.layer(
    new T.IcosahedronGeometry(1, 0),
    `
    float k=floor(id/34.);
    float x=startX(k);
    float a=p-onset(k)-.123*seed.z;
    float small=step(10.,mod(id,34.));
    vec2 dir=polar(id*2.4);
    float f=sat(a/(.56+.36*seed.x));
    float hop=sat((a-.56-.36*seed.x)/.33);
    float big=step(5.5,k);
    float h=4.*f*(1.-f)*(.41+1.45*seed.y)*eject*(.67+.59*small+.47*big);
    float size=(.054+.12*seed.z)*(1.-.71*small)*(1.+.46*big);
    float decay=1.-smoothstep(.87-.56*small,1.85-.76*small,a);
    pos*=.68+.53*hash(floor(position.xy*11.)+id);
    pos.xy=spin(3.17*id+(3.+5.*small)*f+hop)*pos.xy;
    pos.xz=spin(5.*f+id)*pos.xz;
    pos*=vec3(.73+.63*seed.x,.52+.41*seed.z,.74+.39*seed.y)*size*decay*step(0.,a);
    pos.xz+=vec2(x,.12*sin(x*3.9))+dir*(.36+f*(.43+.63*seed.x+.33*small+.63*big)+.27*hop);
    pos.y+=h+size*decay*.47+.49*hop*(1.-hop)*(1.-small);
  `,
    `
    if(point3.y<.0)discard;
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    float a=p-onset(floor((id+.5)/34.));
    float light=sat(dot(n,normalize(vec3(-.58,.86,.21))));
    float ember=sat(.59-n.y)*bell(a-.19,.61)*(.46+.71*seed.y);
    float grit=grain2(st*61.+id);
    col=vec3(.014,.014,.024)+vec3(.13,.153,.185)*light*light+magma(.31)*heat*ember;
    col*=.43+.7*grit;
  `,
    "solid",
    238,
    fault,
  );

  // Ballistic strings of incandescent melt emerge from behind the leading lip.
  fx.strip(
    245,
    8,
    `
    float k=floor(id/35.);
    float a=p-onset(k)-seed.y*.21;
    float u=sat(a/(.54+.34*seed.z));
    float t=max(0.,u-(1.-uv.x)*(.068+.24*pow(seed.z,3.)));
    vec2 dir=polar(2.4*id);
    float x=startX(k);
    float big=step(5.5,k);
    pos.xz=vec2(x,.13*sin(x*3.9))+dir*(.49+t*(.8+seed.y+1.57*big))+.39*t;
    float h=(.56+1.77*seed.x+.94*big)*eject;
    pos.y=.03+4.*h*t*(1.-t);
    vec2 tangent=vec2(dir.x*(.8+seed.y+1.57*big)+.39,4.*h*(1.-2.*t));
    pos.xy+=vec2(-tangent.y,tangent.x)/max(.1,length(tangent))*(uv.y-.5)*(.024+.07*pow(seed.z,4.))*uv.x*(1.-u);
  `,
    `
    float a=p-onset(floor((id+.5)/35.))-.21*seed.y;
    col=magma(sq(st.x));
    opacity=heat*st.x*bell(st.y-.5,.34)*smoothstep(.0,.051,a)*(1.-smoothstep(.28,.54+.34*seed.z,a));
  `,
    "glow",
    1,
    fault,
  );
  fx.flare(
    `
    float k=floor(id/62.),x=startX(k);
    float a=p-onset(k)-.65*seed.y;
    float u=sat(a/(.72+.87*seed.z));
    pos=vec3(x+.42*u,.1+u*(1.27+1.89*seed.x-.71*u),.13*sin(x*3.9));
    pos.xz+=polar(id*2.4)*(.19+u*(.52+seed.x));
    radius=vec2(.035,.068)*(.49+seed.z)*sin(3.14159*u);
  `,
    `
    col=magma(.81);
    opacity=heat*(bell(r,.31)+.57*glint(q));
  `,
    434,
    fault,
  );
  // Short fountains over the banks, narrowing and tearing into droplets.
  fx.strip(
    49,
    14,
    `
    float k=floor(id/7.);
    float a=p-onset(k)-.095*seed.y;
    float f=sat(a/(.34+.28*seed.x));
    float u=uv.x;
    float t=mix(f*f,f,u);
    vec2 dir=polar(id*2.4);
    float x=startX(k);
    pos.xz=vec2(x,.13*sin(x*3.9))+dir*(.46+t*(.89+seed.y));
    pos.x+=.6*t;
    pos.y=4.*t*(1.-t)*(.36+1.04*seed.z)*eject+.035;
    pos.xz+=(vec2(-dir.y,dir.x)*.79+vec2(.75,0.))*(.13+.21*seed.z)*(.5-uv.y)*(1.-u*u);
  `,
    `
    float a=p-onset(floor((id+.5)/7.))-.095*seed.y;
    float n=grain2(vec2(9.*st.x-p*4.,5.*st.y+id));
    float hot=bell(st.y-.52,.27);
    col=magma(hot);
    opacity=heat*smoothstep(.01,.075,a)*(1.-smoothstep(.126,.34+.28*seed.x,a))*hot*smoothstep(.23,.59,n+hot*.19-st.x*.21);
  `,
    "glow",
    2,
    fault,
  );
  fx.flare(
    `
    float k=floor(id/4.);
    float a=p-onset(k);
    float x=startX(k);
    pos=vec3(x+.38*(seed.y-.5),.17+.19*up(a),.13*sin(x*3.9)+.56*sin(id*2.4));
    radius=vec2(1.08,.76)*punch(a);
  `,
    `
    col=magma(.38);
    opacity=heat*(.46*bell(r,.44)+glint(q)*.31);
  `,
    28,
    fault,
  );
  // Backlit rolls billow out from the final impact. Advect the hotter core
  // up through a slower, cooling envelope so that it breaks into flecks.
  fx.flare(
    `
    float a=p-onset(6.)-.048*seed.z;
    float f=sat(a/(.56+.29*seed.y));
    float side=mod(id,2.)*2.-1.;
    float speed=1.-pow(1.-f,5.);
    pos=vec3(startX(6.)+side*(.36+speed*(.61+1.11*seed.y))+.33*speed,
      .12+speed*(.67+1.41*seed.x)+f*.41,-.61+.41*seed.z);
    radius=vec2(.64,.89)*(.68+.56*seed.z)*speed*(1.-smoothstep(.59,1.,f));
    `,
    `
    float a=p-onset(6.)-.048*seed.z;
    vec2 flow=q*2.15+id-vec2(.0,2.9*a);
    float n=fbm(flow+.67*grain2(flow*1.7+a));
    float cloud=n+.49*(1.-r)-.18*q.y-.53*a;
    float hot=smoothstep(.49,.94,cloud);
    col=mix(vec3(.12,.032,.027),tint*vec3(1.3,.37,.11),hot)+magma(.65)*hot*hot;
    opacity=heat*.73*smoothstep(.25,.63,cloud)*(1.-smoothstep(.17,.58,a));
    `,
    14,
    fault,
  );
  // Fine ejecta outrun the heavier chunks at the crest.
  fx.strip(
    96,
    4,
    `
    float f=sat((p-onset(6.)-.1*seed.x)/(.51+.34*seed.z));
    float u=max(0.,f-(1.-uv.x)*(.024+.071*seed.z));
    float angle=id*2.4;
    vec2 dir=polar(angle);
    float h=(1.3+2.46*seed.y)*sqrt(eject);
    float reach=1.41+1.62*seed.x;
    pos.xz=vec2(startX(6.),0.)+dir*(.34+u*reach);
    pos.x+=.69*u;
    pos.y=.06+4.*h*u*(1.-u);
    vec2 slope=vec2(.69+dir.x*reach,4.*h*(1.-2.*u));
    pos.xy+=vec2(-slope.y,slope.x)/max(.1,length(slope))*(uv.y-.5)*(.009+.027*seed.x)*uv.x*(1.-f)*step(.001,f);
    `,
    `col=magma(.35+.65*st.x);opacity=heat*st.x;`,
    "glow",
    1,
    fault,
  );
  // Cooling ash rolls away from the split, lit from below.
  fx.flare(
    `
    float k=floor(id/9.),x=startX(k);
    float a=p-onset(k)-.21*seed.y;
    float u=sat(a/(.64+.56*seed.z));
    pos=vec3(x,.07+u*(.49+.89*seed.y),.13*sin(3.9*x));
    pos.xz+=polar(id*2.4)*(.39+u*(.56+.73*seed.x));
    radius=vec2(.83,.69)*(.35+.84*u)*sin(3.14159*u);
  `,
    `
    float n=fbm(q*3.5+id-vec2(.0,p*1.48));
    col=mix(tint*heat,vec3(.22,.137,.126),sat(.5+q.y));
    opacity=.39*bell(r,.68)*smoothstep(.27,.69,n);
  `,
    63,
    fault,
  );
  const foot = fx.disk(
    `
    pos*=vec3(.99,1.,.55);pos+=vec3(${origin},.013,.22);
  `,
    `col=vec3(.003,.002,.006);opacity=.91*bell(r,.53);`,
    1,
    "glass",
  );
  // A hot fault travels from the sole to the first rock. The negative half
  // of the anticipation lives at the end of the loop.
  const charge = fx.disk(
    `pos*=vec3(1.74,1.,.98);pos+=vec3(${origin + 0.8},.019,.1);`,
    `
    float a=(p>3.?p-4.5:p)-${stamp};
    float gather=smoothstep(-.83,-.18,a)*(1.-smoothstep(.0,.27,a));
    float x=point3.x-(${origin + 0.47});
    float z=point3.z-.06;
    float d=length(vec2(x+.31,z));
    float n=fbm(point3.xz*6.);
    float path=z+.14*sin(7.*x)+.18*(n-.5);
    float travel=bell(x-a*8.,.58)*smoothstep(-.04,.015,a);
    float vein=bell(path,.074+.074*n)+.43*bell(path,.32);
    float glow=bell(d,.57)*(.22+smoothstep(.56,.75,n))+.65*bell(d-.66+.23*n,.03)*n;
    col=magma(.47+.46*travel);
    opacity=heat*(glow*gather+travel*vein)*(1.-smoothstep(.76,1.,r));
    `,
    1,
    "glow",
    fault,
  );
  const ignition = fx.disk(
    `
    pos*=vec3(.97,1.,.72);
    pos+=vec3(${origin + 0.55},.021,.07);
  `,
    `
    float a=p-${stamp};
    float d=r+.073*grain2(q*9.);
    float front=smoothstep(.0,.31,a);
    float mark=bell(d-.72*front,.043)+.72*bell(d,.36);
    col=magma(.78);
    opacity=heat*mark*pulse(${stamp},.191,.256,.56);
  `,
    1,
    "glow",
    fault,
  );
  const sparks = fx.flare(
    `
    float age=sat((p-${stamp}-.037*seed.y)/.44);
    vec2 outflow=polar(id*2.4)*age*(.36+.74*seed.x);
    pos=vec3(${origin + 0.5}+outflow.x,.051+age*(1.-age)*1.76*seed.z,.07+outflow.y);
    radius=vec2(.036,.068)*sin(3.14159*age);
  `,
    `col=magma(.84);opacity=heat*glint(q);`,
    38,
    fault,
  );
  const fist = fx.flare(
    `
    float f=.89*(smoothstep(3.79,4.46,p)+1.-smoothstep(.0,.26,p))+
      pulse(.06,.29,1.96,2.76)+.63*bell(p-1.68,.18);
    pos=wrist;
    radius=vec2(.39)*f;
  `,
    `
    col=magma(.51);
    opacity=heat*(.22*bell(r,.54)+.52*glint(spin(.36)*q));
  `,
    1,
    fault + "uniform vec3 wrist;",
  );
  fist.material.uniforms.wrist = { value: caster.palm };
  const drawIn = fx.strip(
    58,
    4,
    `
    float phase=p>3.?p-4.5:p;
    float a=phase>1.?phase-1.82:phase-.22;
    float f=sat((a+.72-.35*seed.x)/(.37+.31*seed.y));
    float u=max(0.,f-(1.-uv.x)*(.06+.17*seed.z));
    float angle=2.4*id+1.74*u;
    pos=wrist;
    pos.xz+=polar(angle)*(.48+seed.x)*(1.-u);
    pos.y=mix(.04+seed.z*.45,wrist.y,u*u)+.19*sin(u*3.14159);
    pos.x+=(uv.y-.5)*.032*sin(3.14159*f)*uv.x;
    `,
    `col=magma(st.x);opacity=heat*st.x*bell(st.y-.5,.35);`,
    "glow",
    1,
    fault + "uniform vec3 wrist;",
  );
  drawIn.material.uniforms.wrist = fist.material.uniforms.wrist;
  const effect = fx.finish();
  const reducedMotion = globalThis.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  );
  const eye = new T.Vector3();
  const offset = new T.Vector3();
  host.scene.add(caster.root);
  const solo = effect.layout.framing
    .clone()
    .translate(new T.Vector3(0.24, 0, 0));
  const combined = solo.clone();
  combined.min.x = -5.06;
  combined.max.x = 3.97;
  solo.max.x = combined.max.x;
  effect.layout.framing.copy(combined);
  effect.layout.motion.copy(combined).expandByScalar(4);
  let layout = effect.layout;
  const bounds = new T.Box3();
  return {
    ...effect,
    get layout() {
      return layout;
    },
    renderShot(
      camera: T.PerspectiveCamera,
      target: T.Vector3,
      render: () => void,
    ) {
      if (!caster.root.visible || reducedMotion?.matches) return render();
      const t = foot.material.uniforms.p.value;
      const ease = T.MathUtils.smoothstep;
      // Fade the shot out for close inspection. Preserve the orbit, including
      // its target and damping state, even when a render pass fails.
      eye.copy(camera.position);
      const distance = offset.subVectors(eye, target).length();
      const weight = ease(distance, 4, 8);
      const close = ease(t, 3.57, 4.46) + 1 - ease(t, 0.14, 1.32);
      const brace = ease(t, 1.33, 1.8) * (1 - ease(t, 1.8, 1.98));
      const a = Math.max(0, t - 1.82);
      const kick = Math.sin(42 * a) * Math.exp(-11 * a);
      const zoom = 0.39 * close + 0.062 * brace - 0.055 * kick;
      camera.position.addScaledVector(offset, -weight * zoom);
      camera.position.x -= weight * (2.46 * close - 0.16 * brace);
      camera.position.y += weight * (-0.53 * close + 0.122 * kick);
      camera.updateMatrixWorld();
      try {
        render();
      } finally {
        camera.position.copy(eye);
        camera.updateMatrixWorld();
      }
    },
    set(values: Parameters<typeof effect.set>[0]) {
      effect.set(values);
      const visible = values.caster !== false;
      caster.root.visible =
        foot.visible =
        charge.visible =
        drawIn.visible =
        ignition.visible =
        sparks.visible =
        fist.visible =
          visible;
      caster.color.set(String(values.tint));
      bounds.copy(visible ? combined : solo);
      bounds.max.y += 3.5 * Math.max(0, Number(values.spireHeight) - 1);
      bounds.max.x += 1.16 * Math.max(0, Number(values.slant) - 1);
      if (!bounds.equals(layout.framing)) {
        layout = {
          ...layout,
          framing: bounds.clone(),
          motion: bounds.clone().expandByScalar(4),
        };
      }
    },
    update(seconds: number) {
      if (caster.root.visible)
        caster.update(
          seconds % effect.timeline.duration,
          Number(foot.material.uniforms.heat.value),
        );
      effect.update(seconds);
    },
    dispose() {
      caster.dispose();
      effect.dispose();
    },
  };
}
