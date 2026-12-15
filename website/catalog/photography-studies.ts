import * as T from "three";
import type { Values } from "./data";
import type { PostStudyContext } from "./post-studies";
import { block, disposeStudyGroup, mesh, surface } from "./post-study-subjects";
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
  // Bake a fixed directional light into both references. Only the incident
  // energy changes, so the two albedos stay comparable during adaptation.
  const reference = () => new T.ShaderMaterial({
    uniforms: {energy:{value:1}},
    vertexShader: `varying vec3 n;
      void main(){
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `uniform float energy; varying vec3 n;
      void main(){
        vec3 normal = normalize(n);
        float diffuse = smoothstep(-.42,1.,dot(normal,normalize(vec3(-.56,.69,.47))));
        float glint = pow(max(0.,dot(normal,normalize(vec3(-.24,.39,.92)))),35.);
        gl_FragColor=vec4(vec3(energy*(.085+.91*diffuse+.26*glint)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const grayBall = reference(), whiteBall = reference();
  const sphere = new T.SphereGeometry(.225,48,32);
  mesh(root,sphere,grayBall,-.59,-.62,.58);
  mesh(root,sphere,whiteBall,.59,-.62,.58);
  mesh(root,new T.SphereGeometry(.285,48,32),surface(0xaca59c,.94,.13),0,-.55,.45);
  // Preserve a fixed albedo ratio under both lighting conditions.
  return (bright: boolean) => {
    const level = bright ? 2.45 : .125;
    white.color.setRGB(level*.68,level*.73,level*.77);
    grayBall.uniforms.energy.value=level*.18;
    whiteBall.uniforms.energy.value=level*.92;
    frame.color.setScalar(level*.0035);
    chips.forEach((material,i) => material.color.setScalar(level*neutrals[i]));
  };
}

function flareScene(root: T.Group) {
  const plinth = surface(0x344852,.45,.46);
  block(root,[3.48,.12,1.30],plinth,0,-.90,0);
  // A single taller building crosses the emitter path on each pass.
  const towers = new T.InstancedMesh(new T.BoxGeometry(), new T.ShaderMaterial({
    vertexShader: `
      varying vec3 p, face;
      void main(){
        p=(instanceMatrix*vec4(position,1.)).xyz;
        face=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 p, face;
      void main(){
        vec2 cell=vec2(abs(face.z)>.5?p.x:p.z,p.y)*vec2(28.,21.);
        vec2 dist=abs(fract(cell)-.5);
        vec2 aa=max(fwidth(cell)*.5,vec2(.01));
        vec2 pane=1.-smoothstep(vec2(.31,.23)-aa,vec2(.31,.23)+aa,dist);
        float light=fract(sin(dot(floor(cell),vec2(15.47,43.11)))*2159.);
        float window=pane.x*pane.y*(1.-abs(face.y));
        vec3 color=vec3(.012,.023,.054)+vec3(.09,.045,.04)*max(0.,face.y-.6*face.x);
        color+=window*mix(vec3(.035,.079,.13),vec3(1.6,.62,.17),step(.72,light));
        color=mix(color,vec3(.43,.19,.22),.48*(1.-smoothstep(-.54,.38,p.z)));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), 90);
  const transform = new T.Matrix4();
  let index = 0;
  function tower(x: number, z: number, w: number, h: number, base = -.84) {
    towers.setMatrixAt(index++,transform.makeScale(w,h,w*.92).setPosition(x,base+h*.5,z));
  }
  for (let row=0;row<3;row++) {
    for (let i=0;i<15;i++) {
      const x=(i-7)*.214+(row-1)*.043, z=(row-1)*.39;
      const silhouette = row===1 && i===3;
      const h=silhouette ? 1.62
        : .22+.21*(2-row)+.19*Math.sin(i*4.1+row*7.3)+.28*Math.sin(i*1.7+row)**2;
      tower(x,z,silhouette ? .35 : .19,h);
      tower(x,z,.11,h*.15,h-.84);
    }
  }
  root.add(towers);
  const sky = new T.PlaneGeometry(24,12,1,64);
  const colors = [], dusk = new T.Color(0xff9868), zenith = new T.Color(0x182049);
  for (let i=0;i<sky.attributes.position.count;i++) {
    const y=sky.attributes.position.getY(i);
    const color=dusk.clone().lerp(zenith,T.MathUtils.smoothstep(y,-.6,1.45));
    colors.push(color.r,color.g,color.b);
  }
  sky.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  mesh(root,sky,new T.MeshBasicMaterial({vertexColors:true}),0,0,-1.6).userData.previewFraming=false;
  const lamp = new T.Group();
  root.add(lamp);
  lamp.position.set(-.9,.58,-.16);
  const emitter = mesh(lamp,new T.SphereGeometry(.14,48,32),
    new T.MeshBasicMaterial({color:new T.Color(16,10,4.8)}));
  emitter.userData.flareRadius = .14;
  const flag = new T.Group();
  root.add(flag);
  block(flag,[.62,.72,.05],surface(0x1a242c,.16),0,.74,.42,.018);
  block(flag,[.044,1.30,.045],plinth,0,-.20,.40,.006);
  return { lamp, emitter, flag, towers };
}

export function createPhotographyStudy({ scene,canvas }: PostStudyContext, study: Study) {
  const root = new T.Group();
  root.rotation.y = .65;
  scene.add(root);
  if (study === "color-grading-lut" && !scene.userData.studioReferenceImage) colorChart(root);
  const lighting = study === "auto-exposure" ? lightMeterScene(root) : undefined;
  const flare = study === "lens-flare" ? flareScene(root) : undefined;
  if (flare) scene.userData.studioFlareSource = flare.emitter;
  let setting = "cycle", lastTime = 0, sunPosition = 0;
  function moveSun() {
    if (!flare) return;
    const sweep = flare.flag.visible ? 0 : .55*(1-Math.cos(lastTime*1.36));
    flare.lamp.position.x = sunPosition*(1.55-sweep);
  }
  function updateLights() {
    if (lighting) lighting(setting === "bright" || (setting === "cycle" && Math.floor((lastTime+1.6)/3)%2 === 0));
  }
  return {
    staticPreview: !lighting && !flare,
    set(values: Values) {
      const enabled = values.enabled !== false;
      if (study === "color-grading-lut") {
        const look = values.look === "identity" ? 3 : values.look === "cool" ? 2 : 1;
        setStudioEffectOverrides(canvas,{lut:enabled ? look : 0,lutStrength:Number(values.amount)});
      } else if (flare) {
        sunPosition = Number(values.position);
        flare.flag.visible = values.occluder === true;
        moveSun();
        setStudioEffectOverrides(canvas,{lensFlare:enabled ? Number(values.amount) : 0});
      } else {
        setting = String(values.lighting);
        updateLights();
        setStudioEffectOverrides(canvas,{autoExposure:enabled ? 1 : 0,adaptationSpeed:Number(values.speed)});
      }
    },
    update(time: number) {
      lastTime = time;
      moveSun();
      if (lighting && setting === "cycle") updateLights();
    },
    dispose() {
      flare?.towers.dispose();
      if (flare && scene.userData.studioFlareSource === flare.emitter) delete scene.userData.studioFlareSource;
      setStudioEffectOverrides(canvas,{});
      disposeStudyGroup(root);
    },
  };
}
