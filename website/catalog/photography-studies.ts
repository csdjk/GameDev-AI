import * as T from "three";
import type { Values } from "./data";
import type { PostStudyContext } from "./post-studies";
import { block, disposeStudyGroup, mesh, surface } from "./post-study-subjects";
import { harborCity, harborSky } from "./flare-harbor";
import { bindSubjectDrag } from "../rendering/subject-drag";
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
  // Use the neutral card as the illuminance reference. Model a soft-box
  // falloff on the surrounding sweep without grading any of the six chips.
  white.onBeforeCompile=program=>{
    program.vertexShader="varying vec3 meterPoint;\n"+program.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      meterPoint=(modelMatrix*vec4(position,1.)).xyz;`);
    program.fragmentShader="varying vec3 meterPoint;\n"+program.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      float key=exp(-.31*dot(meterPoint.xy-vec2(-.94,.64),meterPoint.xy-vec2(-.94,.64)));
      vec3 ambient=mix(vec3(.135,.185,.25),vec3(.9,.92,.96),key);
      float floorLight=.52+.16*cos(meterPoint.z*1.3);
      diffuseColor.rgb*=mix(ambient,vec3(.57,.69,.78)*floorLight,step(meterPoint.y,-.85));`);
  };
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
  const brass=surface(0xc99351,.66,.27);
  block(root,[2.66,1.376,.04],brass,0,-.02,-.201,.018);
  block(root,[2.74,1.46,.085],shell,0,-.02,-.265,.039);
  for(let i=0;i<6;i++)block(root,[.015,.058,.015],brass,(i-2.5)*.403,.51,-.076,.004);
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
  const shade=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 st; void main(){st=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st; void main(){gl_FragColor=vec4(.003,.008,.018,.79*exp(-25.*dot(st,st)));}`,
  });
  for(const sign of [-1,0,1])mesh(root,new T.PlaneGeometry(.78,.88),shade,.59*sign,-.867,sign?.59:.46).rotation.x=-Math.PI/2;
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
  const sun = { value: new T.Vector2() };
  const time = { value: 0 };
  const towers = harborCity(root, sun, time);
  root.add(harborSky(sun, time));
  const lamp = new T.Group();
  root.add(lamp);
  lamp.position.set(-.9,.58,-.16);
  const emitter = mesh(lamp,new T.SphereGeometry(.14,48,32),
    new T.MeshBasicMaterial({color:new T.Color(16,10,4.8)}));
  emitter.userData.flareRadius = .14;
  const flag = new T.Group();
  root.add(flag);
  block(flag,[.62,.72,.05],surface(0x1a242c,.16),0,.74,.42,.018);
  block(flag,[.044,1.30,.045],surface(0x142136,.72,.29),0,-.20,.40,.006);
  return { lamp, emitter, flag, towers, sun, time };
}

export function createPhotographyStudy({ scene, canvas, camera, orbit, requestDraw }: PostStudyContext, study: Study) {
  const root = new T.Group();
  root.rotation.y = .65;
  scene.add(root);
  if (study === "color-grading-lut" && !scene.userData.studioReferenceImage) colorChart(root);
  const lighting = study === "auto-exposure" ? lightMeterScene(root) : undefined;
  const flare = study === "lens-flare" ? flareScene(root) : undefined;
  if (flare) scene.userData.studioFlareSource = flare.emitter;
  let setting = "cycle", lastTime = 0, sunPosition = 0;
  const held = new T.Vector2();
  let dragging = false, released = -1;
  const ray = new T.Raycaster(), local = new T.Matrix4(), hit = new T.Vector3();
  const skyPlane = new T.Plane(new T.Vector3(0,0,1),.16);
  function aim(p: T.Vector2) {
    ray.setFromCamera(p, camera);
    ray.ray.applyMatrix4(local.copy(root.matrixWorld).invert());
    return ray.ray.intersectPlane(skyPlane,hit);
  }
  const unbind = flare && bindSubjectDrag(canvas, {
    hit(p) { return !!aim(p) && hit.y > .18 && hit.y < 1.25 && Math.abs(hit.x) < 1.82; },
    begin() { dragging = true; },
    move(p) {
      if (!aim(p)) return;
      held.set(T.MathUtils.clamp(hit.x,-1.55,1.55),T.MathUtils.clamp(hit.y,.04,1.05));
      moveSun();
      requestDraw();
    },
    end(cancelled) {
      dragging = false;
      released = cancelled || scene.userData.studioPaused ? -1 : lastTime;
      moveSun();
      requestDraw();
    },
  }, orbit);
  function moveSun() {
    if (!flare) return;
    const sweep = flare.flag.visible ? 0 : .55*(1-Math.cos(lastTime*1.36));
    const follow = dragging ? 1 : released < 0 ? 0 : 1-T.MathUtils.smoothstep(lastTime-released,0,.68);
    const sun = flare.sun.value.set(sunPosition*(1.55-sweep),.58).lerp(held,follow);
    flare.lamp.position.set(sun.x,sun.y,-.16);
    flare.time.value = lastTime;
  }
  function updateLights() {
    if (lighting) lighting(setting === "bright" || (setting === "cycle" && Math.floor((lastTime+1.6)/3)%2 === 0));
  }
  return {
    staticPreview: !lighting && !flare,
    // Include the reflection below the promenade, keeping the orbit pivot on the quay.
    previewBounds: flare ? () => new T.Box3(new T.Vector3(-1.43,-1.24,-.28),new T.Vector3(1.43,1.09,.28)) : undefined,
    set(values: Values) {
      scene.userData.applyPostAdjustment?.(values);
      const enabled = values.enabled !== false;
      if (study === "color-grading-lut") {
        const look = values.look === "identity" ? 3 : values.look === "cool" ? 2 : 1;
        setStudioEffectOverrides(canvas,{lut:enabled ? look : 0,lutStrength:Number(values.amount)});
      } else if (flare) {
        if (sunPosition !== Number(values.position) || flare.flag.visible !== values.occluder) released = -1;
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
      if (time < lastTime) released = -1;
      lastTime = time;
      moveSun();
      if (lighting && setting === "cycle") updateLights();
    },
    dispose() {
      unbind?.();
      flare?.towers.dispose();
      if (flare && scene.userData.studioFlareSource === flare.emitter) delete scene.userData.studioFlareSource;
      setStudioEffectOverrides(canvas,{});
      disposeStudyGroup(root);
    },
  };
}
