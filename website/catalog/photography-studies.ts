import * as T from "three";
import type { Values } from "./data";
import type { PostStudyContext } from "./post-studies";
import { bezel, block, disposeStudyGroup, mesh, surface } from "./post-study-subjects";
import { setStudioEffectOverrides } from "./studio-panel";

type Study = "color-grading-lut" | "auto-exposure" | "lens-flare";

export function colorChart(root: T.Group) {
  const stand = surface(0x283538, .45);
  block(root,[2.45,1.55,.11],stand,-.12,.04,-.14,.055);
  block(root,[1.44,.09,.58],stand,-.12,-.88,-.10);
  block(root,[.12,.32,.17],stand,-.12,-.76,-.12);
  const colors = [
    0x955e4a,0xe2b998,0x77a4c2,0x668573,0xa49bc3,0x70c3bc,
    0xdf9953,0x6677b8,0xcc727a,0x88739e,0xbac864,0xe1c05e,
    0x4a5bad,0x71a776,0xc25155,0xe7bd4c,0xbd6aa3,0x51a1bd,
    0xe8e7e1,0xc3c3bf,0xa3a39f,0x83827f,0x5b5c5c,0x373b3c,
  ];
  colors.forEach((color,i) => {
    const x = -.12 + (i%6-2.5)*.38;
    const y = .04 + (1.5-Math.floor(i/6))*.34;
    block(root,[.337,.292,.025],surface(color,0,.9),x,y,-.071,.009);
  });
  const backdrop = surface(0x667575,0,.87);
  block(root,[15,.12,10],backdrop,0,-1.00,0);
  const balls = [[-.91,0xca584d],[.06,0xd8a551],[1.0,0x4c9695]] as const;
  for (const [x,color] of balls) mesh(root,new T.SphereGeometry(.22,48,32),surface(color,.25,.22),x,-.72,.59);
}

function lightMeterScene(root: T.Group) {
  const white = new T.MeshBasicMaterial();
  const neutrals = [.015,.045,.09,.18,.36,.72];
  const chips = neutrals.map(() => new T.MeshBasicMaterial());
  const frame = new T.MeshBasicMaterial();
  // Large neutral surfaces dominate the meter even when the camera orbits.
  // They remain in the exposure pass without shrinking the calibration subject.
  block(root,[24,12,.12],white,0,4,-1.85).userData.previewFraming = false;
  block(root,[24,.12,16],white,0,-.93,2).userData.previewFraming = false;
  block(root,[2.62,1.33,.12],frame,0,-.02,-.15,.055);
  chips.forEach((material,i) => {
    block(root,[.35,.90,.037],material,(i-2.5)*.403,-.02,-.067,.014);
  });
  const shell = surface(0x334144,.68,.24);
  block(root,[1.60,.11,.72],shell,0,-.81,-.04);
  block(root,[.18,.30,.20],shell,0,-.68,-.12);
  mesh(root,new T.SphereGeometry(.285,48,32),surface(0xaca59c,.94,.13),.70,-.585,.57);
  mesh(root,new T.SphereGeometry(.205,48,32),surface(0x637d87,.21,.51),-.74,-.665,.48);
  return (bright: boolean) => {
    const level = bright ? 5 : .075;
    white.color.setRGB(level*.68,level*.73,level*.77);
    frame.color.setScalar(level*.016);
    chips.forEach((material,i) => material.color.setScalar(level*neutrals[i]));
  };
}

function flareScene(root: T.Group) {
  const plinth = surface(0x344852,.45,.46);
  block(root,[3.48,.12,1.30],plinth,0,-.90,0);
  const buildings = [
    [-1.42,.32,.34],[-1.09,.59,.29],[-.73,.48,.31],[-.38,.87,.28],
    [-.05,.49,.33],[.32,.66,.30],[.66,.40,.32],[1.00,.83,.33],[1.37,.56,.34],
  ];
  const facade = surface(0x384c54,.33,.52);
  const glass = surface(0x86a39e,.31,.33);
  for (const [x,height,width] of buildings) {
    block(root,[width,height,.34],facade,x,-.84+height/2,.10,.013);
    for (let y=.09;y<height-.035;y+=.13) {
      for (const dx of [-.070,.07]) block(root,[.061,.053,.006],glass,x+dx,-.84+y,.274,.003);
    }
  }
  const col = new T.Float32BufferAttribute([
    .012,.025,.051, .012,.025,.051, .15,.24,.29, .15,.24,.29,
  ],3);
  const sky = new T.PlaneGeometry(14,6);
  sky.setAttribute("color",col);
  mesh(root,sky,new T.MeshBasicMaterial({ vertexColors:true,side:T.DoubleSide }),0,1.45,-1.6)
    .userData.previewFraming = false;
  const lamp = new T.Group();
  root.add(lamp);
  lamp.position.set(-.9,.69,-.16);
  const emitter = mesh(lamp,new T.SphereGeometry(.14,48,32),
    new T.MeshBasicMaterial({color:new T.Color(16,10,4.8)}));
  emitter.userData.flareRadius = .14;
  bezel(lamp,.17,.014,surface(0xb99c79,.57),0,0,-.032);
  const flag = new T.Group();
  root.add(flag);
  block(flag,[.62,.72,.05],surface(0x1a242c,.16),0,.74,.42,.018);
  block(flag,[.044,1.30,.045],plinth,0,-.20,.40,.006);
  return { lamp, emitter, flag };
}

export function createPhotographyStudy({ scene,canvas }: PostStudyContext, study: Study) {
  const root = new T.Group();
  root.rotation.y = .65;
  scene.add(root);
  if (study === "color-grading-lut" && !scene.userData.studioReferenceImage) colorChart(root);
  const lighting = study === "auto-exposure" ? lightMeterScene(root) : undefined;
  const flare = study === "lens-flare" ? flareScene(root) : undefined;
  if (flare) scene.userData.studioFlareSource = flare.emitter;
  let setting = "cycle", lastTime = 0;
  function updateLights() {
    if (lighting) lighting(setting === "bright" || (setting === "cycle" && Math.floor((lastTime+1.6)/3)%2 === 0));
  }
  return {
    staticPreview: !lighting,
    set(values: Values) {
      const enabled = values.enabled !== false;
      if (study === "color-grading-lut") {
        const look = values.look === "identity" ? 3 : values.look === "cool" ? 2 : 1;
        setStudioEffectOverrides(canvas,{lut:enabled ? look : 0,lutStrength:Number(values.amount)});
      } else if (flare) {
        flare.lamp.position.x = Number(values.position)*1.7;
        flare.flag.visible = values.occluder === true;
        setStudioEffectOverrides(canvas,{lensFlare:enabled ? Number(values.amount) : 0});
      } else {
        setting = String(values.lighting);
        updateLights();
        setStudioEffectOverrides(canvas,{autoExposure:enabled ? 1 : 0,adaptationSpeed:Number(values.speed)});
      }
    },
    update(time: number) {
      lastTime = time;
      if (lighting && setting === "cycle") updateLights();
    },
    dispose() {
      if (flare && scene.userData.studioFlareSource === flare.emitter) delete scene.userData.studioFlareSource;
      setStudioEffectOverrides(canvas,{});
      disposeStudyGroup(root);
    },
  };
}
