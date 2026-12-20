import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { loadQuinn } from "../../../website/catalog/preview-model";
import { sequence, type Host } from "../../../website/rendering/elemental";
import { createDuelGuard as guard, glass } from "../../rose-aegis/src/index";
import { createDuelTide as basalt } from "../../basalt-tide/src/index";
import { createDemo as cut } from "../../molten-cleave/src/index";
import { createDemo as windowLight } from "../../rose-shafts/src/index";
import shield from "../../rose-aegis/entry.json";
import rock from "../../basalt-tide/entry.json";
import split from "../../molten-cleave/entry.json";
import light from "../../rose-shafts/entry.json";

// Keep the synchronized cue and travel distance for the ensemble.
function wave(host: Host) {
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

// The duel pairs this lattice and grip with its guard and swing.
function forge(host: Host) {
  const fx = glass(host, true);
  // Guard, filigree and grip share the blade's pivot.
  fx.strip(
    1,
    1,
    `
 pos.xy=spin(radians(lean))*((uv*2.-1.)*vec2(.87,.56)-vec2(0.,.999))*(1.-smoothstep(4.78,5.54,p));
 pos.y+=1.68;pos.z=.032;
 `,
    `
 vec2 v=(st*2.-1.)*vec2(.87,.56);float x=abs(v.x),y=v.y;
 float b=smoothstep(1.56,2.28,p);
 float wing=abs(y-.088-.44*sq(x)+.079*sin(5.*x))-.11*(1.-x/.82);
 wing=max(wing,x-.82*b);
 float feather=max(abs(y-.07+.16*sin(5.*x))-.042*(1.-x/.58),x-.58*b);
 float stem=max(x-.052-.007*cos(y*64.),abs(y+.164)-.29);
 float gem=x+abs(y-.102)*.76-.178;
 float pom=x+abs(y+.422)*.71-.081;
 float d=min(min(wing,feather),min(stem,min(gem,pom)));
 if(d>0.||b<.01)discard;
 col=vec3(1.55,.84,.19)*(.18+bell(d+.015,.012)+.4*b);
 if(min(gem,pom)<-.026)col=mix(vec3(.7,.003,.06),tint*1.95,bell(x,.047));
 opacity=b;
 `,
    "glass",
  );
  fx.flare(
    `pos.xy=spin(radians(lean))*vec2(0.,id<.5?-.897:1.56);pos.y+=1.68;pos.z=.088;
 radius=vec2(.76,.45);`,
    `
 col=tint+vec3(1.,.65,.23);opacity=(glint(q)*1.86+.07*bell(r,.54))*pulse(1.76+id*1.49,2.14+id*1.49,3.54+id*.19,4.72);`,
    2,
  );
  fx.strip(
    2,
    98,
    `
 float y=uv.x;
 vec2 xy=vec2((id-.5)*(.49-.104*y)*min(1.,(1.-y)*5.)*bladeWidth+(uv.y-.5)*.053,-.85+y*2.44);
 pos.xy=spin(radians(lean))*xy;pos.y+=1.68;pos.z=.014;`,
    `
 col=vec3(2.,1.42,.59)+tint;opacity=bell(st.y-.5,.18)*pulse(1.65+st.x*1.54,2.12+st.x*1.54,4.63,4.82);`,
  );
  return fx.finish();
}

const ramp = T.MathUtils.smoothstep;
// Drive the caster independently of the selectable cut target. The source
// geometry belongs to the shared GLTF cache, only the cloned rig is mutable.
function conjurer(
  asset: Awaited<ReturnType<typeof loadQuinn>>,
  stage: T.Group,
) {
  const actor = clone(asset.scene);
  const idle = T.AnimationClip.findByName(asset.animations, "Idle");
  if (!idle) throw new Error("The caster requires the Quinn idle clip");
  const mixer = new T.AnimationMixer(actor);
  mixer.clipAction(idle).play();
  mixer.setTime(0);
  actor.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(actor, true);
  const scale = 2.36 / (bounds.max.y - bounds.min.y);
  const pivot = new T.Group();
  pivot.add(actor);
  pivot.scale.setScalar(scale);
  pivot.position.set(-4.02, -bounds.min.y * scale, 0.08);
  pivot.rotation.y = 1.03;
  stage.add(pivot);
  const robes = new T.ShaderMaterial({
    uniforms: { charge: { value: 0 } },
    vertexShader: `
 #include <common>
 #include <skinning_pars_vertex>
 varying vec3 N;
 void main(){
 #include <beginnormal_vertex>
 #include <skinbase_vertex>
 #include <skinnormal_vertex>
 #include <begin_vertex>
 #include <skinning_vertex>
 N=normalMatrix*objectNormal;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.);
 }`,
    fragmentShader: `
 varying vec3 N;
 uniform float charge;
 void main(){
 vec3 n=normalize(N);
 float key=max(0.,dot(n,normalize(vec3(.71,.43,.51))));
 float rim=pow(1.-abs(n.z),2.);
 vec3 color=mix(vec3(.013,.021,.085),vec3(.24,.47,.75),key);
 color+=vec3(.29,.8,1.)*(.53+charge)*rim+vec3(.68,.37,.11)*max(0.,-n.x);
 gl_FragColor=vec4(color,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const skeletons = new Set<T.Skeleton>();
  actor.traverse((node) => {
    if (node instanceof T.Mesh) {
      node.material = robes;
      node.frustumCulled = false;
    }
    if (node instanceof T.SkinnedMesh) skeletons.add(node.skeleton);
  });
  const axis = new T.Vector3(1, 0, 0).applyQuaternion(pivot.quaternion);
  const q = new T.Quaternion(),
    basis = new T.Quaternion();
  const joints = [
    "spine_02",
    "upperarm_l",
    "upperarm_r",
    "lowerarm_l",
    "lowerarm_r",
  ].map((name) => {
    const joint = actor.getObjectByName(name);
    if (!joint?.parent) throw new Error("Missing caster joint: " + name);
    return { joint, rest: joint.quaternion.clone() };
  });
  function rotate(index: number, angle: number) {
    const bone = joints[index].joint;
    bone.parent!.getWorldQuaternion(basis);
    q.setFromAxisAngle(axis, angle);
    q.multiply(basis).premultiply(basis.invert());
    bone.quaternion.premultiply(q);
  }
  return {
    update(t: number) {
      for (const { joint, rest } of joints) joint.quaternion.copy(rest);
      mixer.setTime(t);
      for (const { joint, rest } of joints) rest.copy(joint.quaternion);
      const hold = ramp(t, 0.27, 1.24) * (1 - ramp(t, 4.48, 5.19));
      const raise = ramp(t, 4.61, 7.82),
        strike = ramp(t, 8.12, 8.93);
      const release = 1 - ramp(t, 9.6, 11.46);
      const wind = (raise * 2.43 - strike * 1.42) * release;
      const recoil =
        hold * Math.pow(Math.max(0, Math.cos(5.78 * (t - 1.91))), 8);
      rotate(
        0,
        -0.19 * raise * (1 - strike) + 0.32 * strike * release - 0.12 * recoil,
      );
      rotate(1, -1.26 * hold - wind + 0.27 * recoil);
      rotate(2, -0.84 * hold - 0.94 * wind + 0.24 * recoil);
      rotate(3, -0.23 * hold - 0.18 * wind);
      rotate(4, -0.37 * hold - 0.26 * wind);
      robes.uniforms.charge.value = recoil + 0.51 * wind;
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(actor);
      for (const rig of skeletons) rig.dispose();
      robes.dispose();
    },
  };
}

function sanctuary(parent: T.Group) {
  const fx = sequence(
    { scene: parent },
    { duration: 15, fields: [], view: [0, 0, 1], frame: [9, 5, 7], extent: 3 },
  );
  // Gilded lancets stand behind the central window. Instances share one
  // point of perspective, but vary in height and distance from the nave.
  fx.strip(
    8,
    1,
    `
 float side=mod(id,2.)*2.-1.,bay=floor(id*.5);
 pos=vec3(side*(2.34+bay*.98+(uv.x-.5)*1.02),uv.y*(4.68-.51*bay),-4.12+.51*bay);
 `,
    `
 vec2 v=vec2(abs(st.x-.5)*2.,st.y);
 float top=1.-.13*pow(v.x,1.4);
 if(st.y>top)discard;
 float frame=max(v.x,(st.y-.87)*7.69+.95*pow(v.x,1.4));


 float inset=1.-smoothstep(.64,.74,frame);
 vec3 blue=mix(vec3(.006,.014,.049),vec3(.045,.18,.56),inset);
 blue*=.23+.77*smoothstep(.08,.76,v.y);
 float lattice=abs(sin(13.*v.x+st.y*43.)*sin(13.*v.x-st.y*43.));
 blue*=.45+.55*smoothstep(.0,.17,lattice);
 float trim=bell(frame-.83,.023)+bell(v.x-.1,.028)+bell(frame-.971,.015);
 col=blue+vec3(.45,.27,.096)*trim*(.29+.71*st.y);
 col*=.68+.36*pulse(10.,12.6,13.7,15.);
 `,
    "solid",
  );
  fx.disk(
    `pos*=vec3(4.9,1.,2.27);pos.y=.014;`,
    `
 float sigil=bell(r-.91,.003)+bell(r-.87,.002)+bell(r-.82,.012)*pow(abs(cos(angle*54.)),8.);
 float counter=pulse(5.24,7.82,8.7,10.7);
 col=mix(vec3(1.,.5,.13),tint,counter);
 opacity=sigil*(.21+counter*.51);
 `,
  );
  fx.flare(
    `
 float side=mod(id,2.)*2.-1.;
 pos=vec3(side*(1.46+seed.y*4.),.17+seed.z*.32,-2.8+seed.x);
 radius=vec2(.097,.19)*(.91+.12*sin(t*7.+id));
 `,
    `col=vec3(2.,.77,.18);opacity=bell(r,.17)+.24*bell(r,.62);`,
    84,
  );
  fx.flare(
    `
 float lift=pulse(9.74,11.34,13.59,15.);
 pos=vec3((seed.x-.5)*10.,.16+mod(seed.y*4.84+t*.32,4.84),-2.6+seed.z*3.7);
 radius=vec2(.021+.046*seed.y)*(.36+lift);
 `,
    `col=mix(tint,vec3(2.,1.34,.45),seed.z);opacity=glint(q)*sq(sin(2.1*t+id));`,
    445,
  );
  return fx.finish();
}

export async function createDemo(host: Host) {
  const asset = await loadQuinn();
  const cast = new T.Group();
  const duration = 15;
  const caster = conjurer(asset, cast);
  const nave = sanctuary(cast);
  const framing = new T.Box3(
    new T.Vector3(-4.85, 0, -1.7),
    new T.Vector3(4.2, 4.3, 1.7),
  );
  function track(
    make: typeof guard,
    entry: {
      elemental: { model: boolean };
      controls: { key: string; default: string | number | boolean }[];
    },
    x: number,
    z: number,
    scale: number,
  ) {
    const group = new T.Group();
    group.position.set(x, 0, z);
    group.scale.setScalar(scale);
    const clip = make({
      scene: group,
      previewModel: entry.elemental.model ? host.previewModel : undefined,
    });
    cast.add(group);
    const defaults = Object.fromEntries(
      entry.controls.map((c) => [c.key, c.default]),
    );
    function seek(seconds: number) {
      group.visible = seconds >= 0 && seconds < clip.timeline.duration;
      if (group.visible) clip.update(seconds);
    }
    return { clip, group, defaults, seek };
  }
  const hall = track(windowLight, light, 0.43, -2.65, 1.05);
  const rockWave = track(basalt, rock, 0.05, 0.05, 0.89);
  rockWave.group.rotation.y = Math.PI;
  const aegis = track(guard, shield, -2.31, 0.17, 1);
  function localTrack(values: Record<string, string | number>) {
    return {
      elemental: { model: false },
      controls: Object.entries(values).map(([key, value]) => ({
        key,
        default: value,
      })),
    };
  }
  const slash = localTrack({
    arcHeight: 1,
    curve: 1,
    trail: 1,
    edgeWidth: 1,
    tint: "#46ecff",
    playRate: 1,
  });
  const sword = localTrack({
    whirl: 1,
    twist: 1,
    bladeWidth: 1,
    lean: -19,
    tint: "#5eeaff",
    playRate: 1,
  });
  const blade = track(forge, sword, -2.31, 0.17, 1.09);
  const arc = track(wave, slash, 0, 0.44, 1.1);
  const target = track((h) => cut(h, true), split, 2.39, 0, 1.17);
  target.group.rotation.y = -0.75;
  aegis.group.rotation.y = 0.53;
  const actors = [hall, rockWave, aegis, blade, arc, target];
  host.scene.add(cast);
  let rate = 1;
  // Hold the hit, then let the cut open. Clamp the target pose while the
  // preceding tracks play so a seek never depends on the previous frame.
  const cutTime = (t: number) =>
    t < 9.27
      ? (t / 9.27) * 0.94
      : t < 9.62
        ? 0.94 + ((t - 9.27) * 0.24) / 0.35
        : Math.min(4.58, 1.18 + Math.max(0, t - 9.82));
  return {
    layout: {
      kind: "grounded" as const,
      framing,
      motion: framing.clone().expandByScalar(8),
      supportY: 0,
    },
    previewModel: host.previewModel,
    previewBounds: () => framing,
    homeOffset: new T.Vector3(0.19, 0.24, 1),
    timeline: {
      duration,
      advance: (time: number, dt: number) => (time + dt * rate) % duration,
      modelTime: (time: number) =>
        target.clip.timeline.modelTime!(cutTime(time % duration)),
    },
    set(values: Parameters<typeof target.clip.set>[0]) {
      rate = Number(values.playRate);
      nave.set(values);
      for (const actor of actors) {
        const v: typeof values = { ...actor.defaults };
        for (const key of Object.keys(v)) {
          if (
            key === "tint" &&
            (actor === rockWave || actor === target || actor === hall)
          )
            continue;
          if (key in values) v[key] = values[key];
        }
        actor.clip.set(v);
      }
    },
    update(seconds: number) {
      const t = seconds % duration;
      caster.update(t);
      nave.update(t);
      hall.seek(t % 8);
      const rise = ramp(t, 10.2, 13.9) * (1 - ramp(t, 14, 15));
      hall.group.scale.setScalar(1.05 + rise * 0.09);

      rockWave.seek((t - 0.45) * 0.81);

      aegis.seek(t < 4.5 ? Math.min(3.21, t * 0.735) : -1);
      blade.seek((t - 4.5) * 0.94);
      const swing = ramp(t, 8.02, 8.94);
      blade.group.rotation.y = 0.53 * (1 - ramp(t, 4.5, 5.66));
      blade.group.rotation.z = 0.32 * ramp(t, 6.3, 7.89) - 1.63 * swing;
      blade.group.position.x = -2.31 - 1.13 * swing;
      blade.group.position.y = -0.15 + 1.45 * swing;
      arc.seek((t - 7.87) * 1.13);
      target.seek(cutTime(t));
    },
    dispose() {
      cast.removeFromParent();
      caster.dispose();
      nave.dispose();
      for (const actor of actors) actor.clip.dispose();
    },
  };
}
