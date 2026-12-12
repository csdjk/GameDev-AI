import { animateArrival, captureLayout } from "../ui/motion";
import * as T from "three";
import type { TransformControls } from "three/addons/controls/TransformControls.js";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { canEditLight, createLightWire, defaultLightMode, lightAngles, lightOrientation, moveLight, orientLight, type LightGizmoMode } from "./studio-light-gizmos";
import { icon, setIconAction, type ActionIcon } from "../ui/action-icons";
import { parameterLanguage, parameterLocalizer } from "../ui/parameter-language";
import { translate } from "../language";
import { parameterText } from "../ui/parameter-language";
import { createInlineVectorRow, createParameterModule } from "../ui/parameter-modules";
import type { ParameterHistory } from "../ui/parameter-history";

export const studioLightsKey = "studio.lights";
export const maxCustomLights = 8;
type Vec = [number, number, number];
type Kind = "directional" | "hemisphere" | "ambient" | "point" | "spot";
type Light = T.DirectionalLight | T.HemisphereLight | T.AmbientLight | T.PointLight | T.SpotLight;
type State = { id: string; kind: Kind; enabled: boolean; color: string; intensity: number;
  position: Vec; target: Vec; ground: string; distance: number; decay: number;
  angle: number; penumbra: number; shadow: boolean };
type NamedLight = { id: string; light: Light; en: string; zh: string };
type Caption = {en:string;zh:string};
const kinds: Record<Kind, Caption> = {
  directional: {en:"Directional light",zh:"平行光"}, hemisphere:{en:"Hemisphere light",zh:"环境补光"},
  ambient:{en:"Ambient light",zh:"环境光"}, point:{en:"Point light",zh:"点光源"}, spot:{en:"Spot light",zh:"聚光灯"},
};
const lightIcons:Record<Kind,ActionIcon>={directional:"sun",hemisphere:"hemisphere",ambient:"sun",point:"bulb",spot:"spotlight"};
const tuple = (v: T.Vector3): Vec => v.toArray() as Vec;
const hex = (c: T.Color) => "#" + c.getHexString(T.SRGBColorSpace);
const clone = (items: State[]): State[] => JSON.parse(JSON.stringify(items));
const clamp = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo,v)) : fallback;
const color = (v: unknown, fallback: string) => typeof v === "string" && /^#[a-f0-9]{6}$/i.test(v) ? v.toLowerCase() : fallback;
const vector = (v: unknown, fallback: Vec): Vec =>
  Array.isArray(v) && v.length===3 ? v.map((n,i)=>clamp(n,-100,100,fallback[i])) as Vec : [...fallback];
const lightKind = (l: Light): Kind => l instanceof T.DirectionalLight ? "directional" : l instanceof T.HemisphereLight ? "hemisphere" :
  l instanceof T.PointLight ? "point" : l instanceof T.SpotLight ? "spot" : "ambient";
const extraState = (id:string,kind:"point"|"spot"): State => ({
  id,kind,enabled:true,color:"#ffffff",intensity:kind==="point"?12:20,position:[2,3,2],target:[0,.8,0],
  ground:"#655d58",distance:10,decay:2,angle:35,penumbra:.25,shadow:false,
});
function snapshot(item:NamedLight):State {
  const l=item.light, kind=lightKind(l);
  return {id:item.id,kind,enabled:l.visible,color:hex(l.color),intensity:l.intensity,
    position:tuple(l.position),target:l instanceof T.DirectionalLight||l instanceof T.SpotLight?tuple(l.target.position):[0,0,0],
    ground:l instanceof T.HemisphereLight?hex(l.groundColor):"#655d58",
    distance:l instanceof T.PointLight||l instanceof T.SpotLight?l.distance:10,
    decay:l instanceof T.PointLight||l instanceof T.SpotLight?l.decay:2,
    angle:l instanceof T.SpotLight?T.MathUtils.radToDeg(l.angle):35,
    penumbra:l instanceof T.SpotLight?l.penumbra:.25,shadow:l.castShadow};
}
/** Validate URLs before touching GPU objects; preserve built-in IDs, cap custom lights. */
export function parseStudioLights(raw:string|null, defaults:State[]):State[] {
  if (!raw || raw.length>24000) return clone(defaults);
  let data:unknown;
  try {data=JSON.parse(raw);} catch {return clone(defaults);}
  if (!Array.isArray(data)) return clone(defaults);
  const seen=new Set<string>(), result:State[]=[];
  let extra=0;
  for (const v of data) {
    if (!v || typeof v!=="object" || typeof v.id!=="string" || seen.has(v.id)) continue;
    const d=defaults.find(x=>x.id===v.id);
    if (!d && (!/^light-[1-9]\d{0,5}$/.test(v.id)||!["point","spot"].includes(v.kind)||extra>=maxCustomLights)) continue;
    const base=d??extraState(v.id,v.kind);
    if(!d)extra++;
    seen.add(v.id);
    result.push({...base,enabled:typeof v.enabled==="boolean"?v.enabled:base.enabled,
      color:color(v.color,base.color),ground:color(v.ground,base.ground),
      intensity:clamp(v.intensity,0,1000,base.intensity),position:vector(v.position,base.position),target:vector(v.target,base.target),
      distance:clamp(v.distance,0,100,base.distance),decay:clamp(v.decay,0,4,base.decay),angle:clamp(v.angle,1,89,base.angle),
      penumbra:clamp(v.penumbra,0,1,base.penumbra),shadow:typeof v.shadow==="boolean"?v.shadow:base.shadow});
  }
  return result;
}
type Orbit = OrbitControls;
export type StudioLightRig = ReturnType<typeof createStudioLightRig>;
export function createStudioLightRig(renderer:T.WebGLRenderer, camera:T.PerspectiveCamera, root:T.Object3D, existing:NamedLight[], invalidate:()=>void) {
  const defaults=existing.map(snapshot);
  let states=clone(defaults), disposed=false, orbit:Orbit|undefined;
  let navigation: { element: HTMLElement | SVGElement; enabled: boolean; mouse: Orbit["mouseButtons"]; touch: Orbit["touches"] } | undefined;
  let gizmoPointer: number | undefined, dragOrbitEnabled: boolean | undefined;
  const cameraPointers=new Set<number>();
  const originals=new Map(existing.map(i=>[i.id,i.light]));
  const lights=new Map(originals);
  const originalShadowType=renderer.shadowMap.type, originalShadowEnabled=renderer.shadowMap.enabled;
  const overlay=new T.Scene(), proxy=new T.Object3D();overlay.add(proxy);
  let gizmo:TransformControls|undefined, gizmoRevision=0;
  let selected:{id:string;field:LightGizmoMode}|undefined;
  let chosen=defaults[0]?.id ?? "";
  let space:"world"|"local"="world";
  let layer:HTMLDivElement|undefined, workspace:HTMLElement|null=null;
  let visual:ReturnType<typeof createLightWire>|undefined;
  const markers=new Map<string,HTMLButtonElement>();
  const events=new AbortController();
  let dragBase:State|undefined;
  const dragAnchor=new T.Vector3();
  const rootRotation=new T.Quaternion();
  const localize=(en:string,zh:string)=>translate(en,zh,parameterLanguage());
  let listener:((before:string,after:string,commit:boolean)=>void)|undefined;
  let dragStart="", syncing=false;
  const selectedKey=()=>selected?selected.id+":"+selected.field:"";
  const read=()=>JSON.stringify(states), initial=JSON.stringify(defaults);
  const subscribers=new Set<()=>void>();
  const scene = root.parent instanceof T.Scene ? root.parent : undefined;
  let capability:"full"|"legacy"|"unlit"|"mixed"="mixed";
  function publish(){subscribers.forEach(fn=>fn());invalidate();}
  function targetFor(l:Light){return l instanceof T.DirectionalLight||l instanceof T.SpotLight?l.target:undefined;}
  function detach(l:Light){l.removeFromParent();targetFor(l)?.removeFromParent();}
  function disposeLight(l:Light){detach(l); if("shadow" in l)l.shadow.dispose();l.dispose();}
  function create(s:State):Light {
    const l=s.kind==="point"?new T.PointLight():new T.SpotLight();
    l.name="Studio "+s.kind+" "+s.id;
    l.shadow.mapSize.set(512,512);l.shadow.bias=-.0004;l.shadow.normalBias=.012;
    lights.set(s.id,l);return l;
  }
  function updateScale(){
    const unit=Math.max(.001,root.getWorldScale(new T.Vector3()).length()/Math.sqrt(3));
    for(const s of states){
      const l=lights.get(s.id);
      if(l instanceof T.PointLight||l instanceof T.SpotLight){
        l.distance=s.distance*unit;l.decay=s.decay;
        l.shadow.camera.near=Math.max(.001,.03*unit);
        l.shadow.camera.far=Math.max(l.shadow.camera.near*2,(s.distance||25)*unit);
        l.shadow.camera.updateProjectionMatrix();
      }
    }
  }
  function sync(){
    if(disposed)return;
    const active=new Set(states.map(s=>s.id));
    for(const [id,l] of lights)if(!active.has(id)){
      if(originals.has(id)){l.visible=false;continue;}
      disposeLight(l);lights.delete(id);
    }
    for(const s of states){
      const l=lights.get(s.id)??create(s);
      if(l.parent!==root)root.add(l);
      l.visible=s.enabled;l.color.set(s.color);l.intensity=s.intensity;l.position.fromArray(s.position);
      if(l instanceof T.HemisphereLight)l.groundColor.set(s.ground);
      if(l instanceof T.DirectionalLight||l instanceof T.SpotLight){
        if(l.target.parent!==root)root.add(l.target);
        l.target.position.fromArray(s.target);
        // Avoid a zero direction when an edited target coincides with its source.
        if(l.target.position.distanceToSquared(l.position)<1e-8)l.target.position.y-=.001;
      }
      if(l instanceof T.SpotLight){l.angle=T.MathUtils.degToRad(s.angle);l.penumbra=s.penumbra;}
      if("shadow" in l){l.castShadow=s.shadow;if(!s.shadow&&l.shadow.map){l.shadow.map.dispose();l.shadow.map=null;}}
    }
    // Three's VSM shadow maps do not implement omnidirectional point shadows.
    const pointShadow=states.some(s=>s.kind==="point"&&s.shadow&&s.enabled);
    renderer.shadowMap.type=pointShadow?T.PCFShadowMap:originalShadowType;
    renderer.shadowMap.enabled=originalShadowEnabled||states.some(s=>s.enabled&&s.shadow);
    root.updateMatrixWorld(true);updateScale();
    if(scene)scene.userData.galleryStudioLights={ edited:read()!==initial,
      lights:states.map(s=>lights.get(s.id)).filter((l):l is Light=>!!l&&l.visible&&l.intensity>0) };
    if(!states.some(s=>s.id===chosen))chosen=states[0]?.id??"";
    if(selected&&!states.some(s=>s.id===selected!.id&&s.enabled)) stopGizmo();
    else updateProxy();
  }
  function apply(raw:string){
    states=parseStudioLights(raw,defaults);sync();publish();
  }
  function anchorFor(s:State,field:LightGizmoMode){
    root.updateWorldMatrix(true,false);camera.updateMatrixWorld(true);
    const local=new T.Vector3().fromArray(field==="target"?s.target:s.position);
    // Directional lights have no positional falloff. Keep their representation
    // near the subject even when the authored source is far outside the view.
    if(field!=="target"&&(s.kind==="directional"||s.kind==="hemisphere")){
      const center=new T.Vector3().fromArray(s.kind==="hemisphere"?[0,0,0]:s.target);
      const offset=local.clone().sub(center);
      local.copy(center).add(offset.setLength(Math.min(2.3,offset.length())));
    }
    const anchor=root.localToWorld(local), screen=anchor.clone().project(camera);
    if(screen.z < -1 || screen.z > 1 || ![screen.x,screen.y,screen.z].every(Number.isFinite))
      screen.copy(root.getWorldPosition(new T.Vector3()).project(camera));
    // Keep the proxy visible, clear of the right-side inspector. Dragging a
    // proxy applies a world delta to the actual light, never snaps it to UI.
    screen.x=T.MathUtils.clamp(screen.x,-.78,.28);
    screen.y=T.MathUtils.clamp(screen.y,-.70,.72);
    screen.z=T.MathUtils.clamp(screen.z,-.99,.9999);
    return screen.unproject(camera);
  }
  function updateProxy(){
    if(!selected||!gizmo||gizmo.dragging)return;
    const s=states.find(x=>x.id===selected!.id);if(!s)return;
    syncing=true;
    proxy.position.copy(anchorFor(s,selected.field));
    root.getWorldQuaternion(rootRotation);
    proxy.quaternion.copy(rootRotation).multiply(lightOrientation(s));
    proxy.updateMatrixWorld(true);syncing=false;
  }
  function finishDrag(){
    if(dragStart){listener?.(dragStart,read(),true);dragStart="";}
    dragBase=undefined;
  }
  function stopGizmo(){
    ++gizmoRevision;
    endGizmoPointer();
    finishDrag();
    selected=undefined;gizmo?.detach();if(gizmo)gizmo.enabled=false;
    if(layer)layer.hidden=true;
    if(workspace)delete workspace.dataset.lightEditor;
    restoreNavigation();publish();
  }
  // OrbitControls keeps its original camera, target, damping and listeners.
  // Only its event surface changes during editing. The light picker owns a
  // pointer *only* if a transform handle is actually hit.
  function activateNavigation(input:HTMLElement){
    if(!orbit||navigation||!orbit.domElement)return;
    navigation={element:orbit.domElement,enabled:orbit.enabled,mouse:{...orbit.mouseButtons},touch:{...orbit.touches}};
    orbit.connect(input);
    orbit.enabled=true;
    orbit.mouseButtons.LEFT=T.MOUSE.ROTATE;
    orbit.mouseButtons.MIDDLE=T.MOUSE.PAN;
    orbit.mouseButtons.RIGHT=T.MOUSE.ROTATE;
    orbit.touches.ONE=T.TOUCH.ROTATE;
    orbit.touches.TWO=T.TOUCH.DOLLY_PAN;
  }
  function restoreNavigation(){
    if(navigation&&orbit){
      for(const id of cameraPointers)if(layer?.hasPointerCapture(id))layer.releasePointerCapture(id);
      orbit.connect(navigation.element);
      Object.assign(orbit.mouseButtons,navigation.mouse);
      Object.assign(orbit.touches,navigation.touch);
      orbit.enabled=navigation.enabled;
    }
    navigation=undefined;cameraPointers.clear();
  }
  function pointer(event:PointerEvent,button=event.button){
    const rect=layer!.getBoundingClientRect();
    // TransformControls uses its normalized {x,y,button} pointer interface.
    return {x:(event.clientX-rect.left)/Math.max(1,rect.width)*2-1,
      y:1-(event.clientY-rect.top)/Math.max(1,rect.height)*2,button} as PointerEvent;
  }
  function endGizmoPointer(){
    const id=gizmoPointer;gizmoPointer=undefined;
    if(gizmo?.dragging)gizmo.pointerUp(null);
    if(id!==undefined&&layer?.hasPointerCapture(id))layer.releasePointerCapture(id);
    if(orbit&&dragOrbitEnabled!==undefined)orbit.enabled=dragOrbitEnabled;
    dragOrbitEnabled=undefined;
    if(layer)delete layer.dataset.dragging;
    finishDrag();
  }
  function hoverHandle(event:PointerEvent){
    if(!gizmo||!selected)return;
    const before=gizmo.axis;
    updateProxy();overlay.updateMatrixWorld(true);
    gizmo.pointerHover(pointer(event));
    if(before!==gizmo.axis)invalidate();
    if(layer)layer.style.cursor=gizmo.axis?"grab":"";
  }
  function ensureLayer(){
    if(layer)return layer;
    const parent=renderer.domElement.parentElement;
    if(!parent)return;
    workspace=renderer.domElement.closest<HTMLElement>(".preview-workspace");
    layer=document.createElement("div");
    layer.className="studio-light-editor-overlay";
    layer.hidden=true;layer.setAttribute("aria-label",localize("Light editing viewport","灯光编辑视口"));
    parent.append(layer);
    // Real browser pointer capture is shared by exactly one owner. Unclaimed
    // pointers bubble to OrbitControls' document-level move/up handlers.
    const capture={capture:true,signal:events.signal};
    const consume=(e:PointerEvent)=>{e.preventDefault();e.stopImmediatePropagation();};
    layer.addEventListener("pointerdown",e=>{
      if(!selected||!gizmo||(e.target as Element).closest(".studio-light-marker"))return;
      if(gizmoPointer!==undefined){consume(e);return;}
      if(!cameraPointers.size&&e.button===0&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
        hoverHandle(e);
        if(gizmo.axis){
          gizmo.pointerDown(pointer(e));
          if(gizmo.dragging){
            gizmoPointer=e.pointerId;
            if(orbit){dragOrbitEnabled=orbit.enabled;orbit.enabled=false;}
            layer!.dataset.dragging="true";layer!.setPointerCapture(e.pointerId);
            consume(e);return;
          }
        }
      }
      gizmo.axis=null;cameraPointers.add(e.pointerId);
      invalidate();
    },capture);
    layer.addEventListener("pointermove",e=>{
      if(gizmoPointer!==undefined){
        if(e.pointerId===gizmoPointer)gizmo?.pointerMove(pointer(e,-1));
        consume(e);return;
      }
      if(!cameraPointers.size&&!e.buttons&&!(e.target as Element).closest(".studio-light-marker"))hoverHandle(e);
    },capture);
    const release=(e:PointerEvent)=>{
      if(gizmoPointer===e.pointerId){endGizmoPointer();consume(e);publish();}
      else cameraPointers.delete(e.pointerId);
    };
    layer.addEventListener("pointerup",release,capture);
    layer.addEventListener("pointercancel",release,capture);
    layer.addEventListener("lostpointercapture",e=>{if(gizmoPointer===e.pointerId){endGizmoPointer();publish();}cameraPointers.delete(e.pointerId);},{signal:events.signal});
    layer.addEventListener("pointerleave",()=>{if(!cameraPointers.size&&gizmoPointer===undefined&&gizmo){gizmo.axis=null;invalidate();}},{signal:events.signal});
    layer.addEventListener("mousedown",e=>{if(e.button===1)e.preventDefault();},{signal:events.signal});
    layer.addEventListener("contextmenu",e=>e.preventDefault(),{signal:events.signal});
    window.addEventListener("blur",()=>{if(gizmoPointer!==undefined){endGizmoPointer();publish();}},{signal:events.signal});
    workspace?.addEventListener("previewpanelchange",event=>{
      const d=(event as CustomEvent).detail;
      if(!d?.open||d.scope!=="scene")stopGizmo();
    },{signal:events.signal});
    visual=createLightWire();overlay.add(visual.lines);
    return layer;
  }
  async function showGizmo(id:string,field:LightGizmoMode, toggle=true){
    const next=id+":"+field;
    if(toggle&&selectedKey()===next){stopGizmo();return;}
    const s=states.find(x=>x.id===id);
    if(!s?.enabled||disposed||!canEditLight(s.kind,field))return;
    chosen=id;
    const rev=++gizmoRevision;
    const input=ensureLayer();if(!input)return;
    const {TransformControls}=await import("three/addons/controls/TransformControls.js");
    if(disposed||rev!==gizmoRevision||chosen!==id||!states.some(x=>x.id===id&&x.enabled))return;
    if(!gizmo){
      gizmo=new TransformControls(camera,input);
      // Use its public picking/transform methods, not its independent native
      // pointer listeners. Otherwise both controls capture the same pointer.
      gizmo.disconnect();
      gizmo.setSize(.68);overlay.add(gizmo.getHelper());
      gizmo.addEventListener("mouseDown",()=>{
        dragStart=read();dragAnchor.copy(proxy.position);
        const s=states.find(x=>x.id===selected?.id);dragBase=s?{...s,position:[...s.position],target:[...s.target]}:undefined;
      });
      gizmo.addEventListener("objectChange",()=>{
        if(syncing||!selected||!gizmo?.dragging||!dragBase)return;
        const s=states.find(x=>x.id===selected!.id);if(!s)return;
        if(selected.field==="rotation"){
          root.getWorldQuaternion(rootRotation);
          // Preserve the starting light-to-target distance across the gesture.
          s.position=[...dragBase.position];s.target=[...dragBase.target];
          orientLight(s,rootRotation.clone().invert().multiply(proxy.quaternion));
        }else{
          const delta=root.worldToLocal(proxy.position.clone()).sub(root.worldToLocal(dragAnchor.clone()));
          moveLight(s,dragBase,delta,selected.field);
        }
        sync();listener?.(dragStart,read(),false);publish();
      });
      gizmo.addEventListener("mouseUp",()=>{finishDrag();publish();});
    }
    if(gizmo.dragging)endGizmoPointer();
    selected={id,field};input.hidden=false;
    activateNavigation(input);
    if(workspace)workspace.dataset.lightEditor=field;
    gizmo.setMode(field==="rotation"?"rotate":"translate");gizmo.setSpace(space);
    gizmo.showX=true;gizmo.showY=true;gizmo.showZ=!(field==="rotation"&&space==="local");
    gizmo.enabled=true;updateProxy();gizmo.attach(proxy);publish();
  }
  function chooseLight(id:string,edit=true){
    const s=states.find(x=>x.id===id);if(!s||disposed)return;
    chosen=id;
    if(edit&&s.enabled&&canEditLight(s.kind,defaultLightMode(s.kind))){
      const field=selected&&canEditLight(s.kind,selected.field)?selected.field:defaultLightMode(s.kind);
      void showGizmo(id,field,false);
    }else stopGizmo();
    publish();
  }
  function updateMarkers(){
    if(!layer||!selected)return;
    const canvas=renderer.domElement;
    const parent=layer.parentElement!;
    const c=canvas.getBoundingClientRect(),p=parent.getBoundingClientRect();
    const boxWidth=parent.offsetWidth||p.width,boxHeight=parent.offsetHeight||p.height;
    layer.style.left=((c.left-p.left)*boxWidth/Math.max(1,p.width))+"px";
    layer.style.top=((c.top-p.top)*boxHeight/Math.max(1,p.height))+"px";
    layer.style.width=(c.width*boxWidth/Math.max(1,p.width))+"px";
    layer.style.height=(c.height*boxHeight/Math.max(1,p.height))+"px";
    for(const [id,button] of markers)if(!states.some(s=>s.id===id)){button.remove();markers.delete(id);}
    for(const s of states){
      if(s.kind==="ambient")continue;
      let button=markers.get(s.id);
      if(!button){
        button=document.createElement("button");button.type="button";button.className="studio-light-marker";
        button.dataset.lightMarker=s.id;layer.append(button);markers.set(s.id,button);
        for(const type of ["pointerdown","pointerup","pointermove","click"] as const)
          button.addEventListener(type,e=>e.stopPropagation(),{signal:events.signal});
        button.onclick=()=>chooseLight(s.id,true);
      }
      const name=existing.find(i=>i.id===s.id);
      const label=name?localize(name.en,name.zh):localize(kinds[s.kind].en,kinds[s.kind].zh)+" "+s.id.slice(6);
      if(button.title!==label||button.dataset.actionIcon!==lightIcons[s.kind])setIconAction(button,lightIcons[s.kind],label);
      button.setAttribute("aria-pressed",String(chosen===s.id));
      button.style.setProperty("--light-color",s.color);
      button.dataset.enabled=String(s.enabled);
      const point=anchorFor(s,defaultLightMode(s.kind)).project(camera);
      button.style.left=((point.x+1)*50)+"%";button.style.top=((1-point.y)*50)+"%";
      button.hidden=gizmo?.dragging===true;
    }
  }
  function focusLight(){
    const state=states.find(s=>s.id===chosen);
    if(!state||!orbit)return;
    const anchor=anchorFor(state,selected?.field??defaultLightMode(state.kind));
    const offset=camera.position.clone().sub(orbit.target);
    orbit.target.copy(anchor);camera.position.copy(anchor).add(offset);
    orbit.update();invalidate();
  }
  const escape=(e:KeyboardEvent)=>{
    if(!selected||e.defaultPrevented)return;
    if(e.key==="Escape"){stopGizmo();e.preventDefault();e.stopPropagation();return;}
    if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.repeat||
      (e.target instanceof Element&&e.target.closest("input,textarea,select,[contenteditable=true]")))return;
    if(e.key.toLowerCase()==="f"){focusLight();e.preventDefault();return;}
    const mode=e.key.toLowerCase()==="w"?"position":e.key.toLowerCase()==="e"?"rotation":undefined;
    if(mode){void showGizmo(selected.id,mode,false);e.preventDefault();}
  };
  renderer.domElement.ownerDocument?.addEventListener("keydown",escape,true);
  sync();
  return {
    initial,read,apply,
    get capability(){return capability;},
    setCapability(value:typeof capability){if(capability!==value){capability=value;publish();}},
    defaultStates:()=>clone(defaults),states:()=>clone(states),
    names:existing.map(i=>({id:i.id,en:i.en,zh:i.zh})),
    setOrbit(next:Orbit){orbit=next;},
    subscribe(fn:()=>void){subscribers.add(fn);return()=>{subscribers.delete(fn);};},
    setDragListener(fn:typeof listener){listener=fn;},
    get selected(){return selectedKey();},
    get selectedLight(){return chosen;},
    get space(){return space;},
    chooseLight,focusLight,
    setSpace(next:"world"|"local"){
      if(gizmo?.dragging)return;
      space=next;gizmo?.setSpace(space);
      if(gizmo&&selected)gizmo.showZ=!(selected.field==="rotation"&&space==="local");
      publish();
    },
    get canAdd(){return states.filter(s=>!originals.has(s.id)).length<maxCustomLights;},
    append(kind:"point"|"spot"){let i=1;while(states.some(s=>s.id==="light-"+i))i++;return JSON.stringify([...states,extraState("light-"+i,kind)]);},
    showGizmo,stopGizmo,updateScale,
    drawGizmos(){
      if(!selected||!gizmo||disposed)return;
      updateProxy();updateMarkers();
      const s=states.find(x=>x.id===selected?.id);
      if(s)visual?.update(s,root,anchorFor(s,defaultLightMode(s.kind)));
      const before=renderer.autoClear, target=renderer.getRenderTarget();
      if(target)return;
      renderer.autoClear=false;renderer.clearDepth();
      try{renderer.render(overlay,camera);}finally{renderer.autoClear=before;}
    },
    dispose(){
      if(disposed)return;stopGizmo();disposed=true;
      renderer.domElement.ownerDocument?.removeEventListener("keydown",escape,true);
      events.abort();layer?.remove();markers.clear();
      visual?.dispose();gizmo?.detach();gizmo?.getHelper().removeFromParent();gizmo?.dispose();
      for(const [id,l] of lights)if(!originals.has(id))disposeLight(l);
      if(scene)delete scene.userData.galleryStudioLights;
      renderer.shadowMap.type=originalShadowType;renderer.shadowMap.enabled=originalShadowEnabled;
      subscribers.clear();listener=undefined;lights.clear();overlay.clear();
    },
  };
}

const rigs=new WeakMap<HTMLCanvasElement,StudioLightRig>();
export function registerStudioLights(canvas:HTMLCanvasElement,rig:StudioLightRig){rigs.set(canvas,rig);return()=>{if(rigs.get(canvas)===rig)rigs.delete(canvas);};}
export const studioLightsFor=(canvas:HTMLCanvasElement)=>rigs.get(canvas);

export function mountStudioLights(rig:StudioLightRig,history:ParameterHistory|undefined,change:()=>void, saved: string | null = null){
  const module=createParameterModule("studio-lights",{en:"Lighting",zh:"场景灯光"},{open:true});
  const host=module.body;host.classList.add("studio-lights");
  const buttons=document.createElement("div");buttons.className="studio-light-add";
  const list=document.createElement("div");list.className="studio-light-list";
  list.setAttribute("role","group");
  const details=document.createElement("div");details.className="studio-light-inspector";
  const info=document.createElement("span");info.className="studio-light-hint studio-light-help";
  const help=(lang=parameterLanguage())=>setIconAction(info,"info",translate(
    "W Move · E Rotate · F Focus · Esc Exit. Alt+drag or right drag to orbit, middle drag to pan, wheel to zoom. Coordinates are studio-relative.",
    "W 移动 · E 旋转 · F 聚焦 · Esc 退出。Alt+左键或右键环绕，中键平移，滚轮缩放。坐标为摄影棚相对值。",lang));
  parameterLocalizer(info,help);help();info.tabIndex=0;
  const support=document.createElement("small");support.className="studio-light-hint";
  function reflectSupport(){
    const copy={
      full:["Physically lit materials respond to all studio lights.","标准光照材质支持所有场景灯光。"],
      legacy:["Translated shaders use their supported main/additive light inputs; fixed-light and unlit passes retain their authored shading.","移植着色器使用其支持的主光及附加光源；固定光照与无光照通道保持原效果。"],
      unlit:["This subject uses unlit or fixed shading; lights affect the stage, not its authored colors.","此主体使用无光照或固定着色；灯光只影响展台，不改变其固有颜色。"],
      mixed:["Some effect passes use their own lighting; studio lights affect compatible surfaces and the stage.","部分效果通道具有独立光照计算，场景灯光作用于兼容的表面和展台。"],
    }[rig.capability];parameterText(support,copy[0],copy[1]);
  }
  buttons.append(info);host.append(buttons,list,details,support);reflectSupport();
  if(saved)rig.apply(saved);
  const defaultLights=rig.read();
  rig.apply(rig.initial);
  const requested=new URL(location.href).searchParams.get(studioLightsKey);
  // Legacy multiplier-only shares still reproduce their original lighting.
  if(requested)rig.apply(requested);
  else{
    const query=new URL(location.href).searchParams, states=rig.states();
    for(const id of ["key","fill"]){const s=states.find(x=>x.id===id),v=query.get("studio."+id);if(s&&v!==null&&Number.isFinite(Number(v)))s.intensity*=Math.min(3,Math.max(0,Number(v)));}
    rig.apply(JSON.stringify(states));
  }
  const key=Symbol("studio lights");
  let signature="", detailSignature="", reflectors:(()=>void)[]=[], listReflectors:(()=>void)[]=[];
  function writeURL(raw:string){
    const url=new URL(location.href);
    url.searchParams.delete("studio.key");url.searchParams.delete("studio.fill");
    if(raw===rig.initial&&!saved)url.searchParams.delete(studioLightsKey);else url.searchParams.set(studioLightsKey,raw);
    if(url.href!==location.href)window.history.replaceState(window.history.state,"",url);
  }
  function restore(raw:string){rig.apply(raw);writeURL(rig.read());reflect();change();}
  function edit(raw:string,record=true){const before=rig.read();if(raw===before)return;restore(raw);if(record)history?.record(key,before,rig.read(),restore);}
  function update(id:string,field:keyof State,value:unknown,record=true){
    const next=rig.states();const s=next.find(x=>x.id===id);if(!s)return;
    if(field==="position"&&Array.isArray(value)){
      const base={...s,position:[...s.position] as Vec,target:[...s.target] as Vec};
      moveLight(s,base,new T.Vector3().fromArray(value).sub(new T.Vector3().fromArray(base.position)),"position");
    }else Object.assign(s,{[field]:value});edit(JSON.stringify(next),record);
  }
  function button(en:string,zh:string,action:()=>void,glyph?:ActionIcon){
    const b=document.createElement("button");b.type="button";
    if(glyph){
      const localize=(lang=parameterLanguage())=>setIconAction(b,glyph,translate(en,zh,lang));
      parameterLocalizer(b,localize);localize();
    }else parameterText(b,en,zh);
    b.onclick=action;return b;
  }
  function addLight(kind:"point"|"spot"){
    if(!rig.canAdd)return;
    const raw=rig.append(kind), added=(JSON.parse(raw) as State[]).at(-1);
    edit(raw);if(added)rig.chooseLight(added.id);
  }
  const addMenu=document.createElement("div");addMenu.className="studio-light-add-menu";addMenu.hidden=true;
  const add=button("Add light","新增灯光",()=>{addMenu.hidden=!addMenu.hidden;add.setAttribute("aria-expanded",String(!addMenu.hidden));},"plus");
  add.classList.add("studio-light-add-toggle");add.setAttribute("aria-expanded","false");
  const closeAdd=()=>{addMenu.hidden=true;add.setAttribute("aria-expanded","false");};
  const point=button("Add point light","新增点光源",()=>{closeAdd();addLight("point");},"bulb");
  point.dataset.addStudioLight="point";
  const spot=button("Add spot light","新增聚光灯",()=>{closeAdd();addLight("spot");},"spotlight");
  spot.dataset.addStudioLight="spot";
  addMenu.append(point,spot);buttons.prepend(add,addMenu);
  function row(parent:HTMLElement,en:string,zh:string){
    const r=document.createElement("label");r.className="studio-light-field";
    const t=document.createElement("span");parameterText(t,en,zh);r.append(t);parent.append(r);return r;
  }
  // Axis labels scrub numeric values; a full drag is a single history entry.
  function scrub(label:HTMLElement,read:()=>number,apply:(value:number)=>void,sensitivity:number){
    label.classList.add("studio-axis-scrub");
    label.title=translate("Drag to adjust value","拖动调整数值",parameterLanguage());
    let start:{id:number;x:number;value:number;raw:string}|undefined;
    label.addEventListener("pointerdown",e=>{
      if(e.button!==0||!e.isPrimary)return;
      e.preventDefault();label.setPointerCapture(e.pointerId);
      start={id:e.pointerId,x:e.clientX,value:read(),raw:rig.read()};
    });
    label.addEventListener("pointermove",e=>{
      if(start?.id!==e.pointerId)return;
      const delta=e.clientX-start.x;if(Math.abs(delta)<2)return;
      apply(start.value+delta*sensitivity*(e.shiftKey?.1:1));
    });
    const end=(e:PointerEvent)=>{
      if(start?.id!==e.pointerId)return;
      const raw=start.raw;start=undefined;
      history?.record(key,raw,rig.read(),restore);
    };
    label.addEventListener("pointerup",end);
    label.addEventListener("pointercancel",end);
    label.addEventListener("lostpointercapture",end);
  }
  function numeric(parent:HTMLElement,id:string,field:keyof State,en:string,zh:string,min:number,max:number,step:number,axis?:number){
    const r=row(parent,en,zh), input=document.createElement("input");
    input.type="number";input.min=String(min);input.max=String(max);input.step=String(step);input.className="studio-number";
    input.dataset.lightField=axis===undefined?field:field+"."+axis;
    const get=()=>rig.states().find(x=>x.id===id)!;
    const read=()=>Number(axis===undefined?get()[field]:(get()[field] as Vec)[axis]);
    function set(v:number,record=true){
      if(!Number.isFinite(v))return;
      const value=+clamp(v,min,max,0).toFixed(4);
      if(axis===undefined)update(id,field,value,record);
      else{const vec=[...(get()[field] as Vec)];vec[axis]=value;update(id,field,vec,record);}
    }
    let slider:HTMLInputElement|undefined;
    if(axis===undefined){
      r.classList.add("studio-light-slider-row","parameter-slider-row");
      slider=document.createElement("input");slider.type="range";
      slider.dataset.lightSlider=field;slider.min=String(min);slider.step=String(field==="intensity"?.01:step);
      slider.setAttribute("aria-label",translate(en,zh,parameterLanguage()));
      slider.oninput=()=>set(slider!.valueAsNumber);
      r.append(slider);
    }else{
      r.dataset.axis=en.toLowerCase();
      scrub(r.firstElementChild as HTMLElement,read,v=>set(v,false),step);
    }
    r.append(input);
    function reflect(){
      const v=read();
      if(document.activeElement!==input)input.value=String(v);
      if(slider){
        // Useful slider ranges with the full numeric range still available.
        const normal=field==="intensity"?(["point","spot"].includes(get().kind)?50:8):field==="distance"?20:max;
        const upper=Math.min(max,Math.max(normal,Math.ceil(v/normal)*normal));
        slider.max=String(upper);slider.value=String(v);
        slider.style.setProperty("--range-fill",((v-min)/Math.max(.00001,upper-min)*100)+"%");
      }
    }
    input.onchange=()=>{
      if(!Number.isFinite(input.valueAsNumber)){input.value=String(read());return;}
      set(input.valueAsNumber);input.value=String(read());reflect();
    };
    reflectors.push(reflect);reflect();
  }
  function bool(parent:HTMLElement,id:string,field:"enabled"|"shadow",en:string,zh:string){
    const r=row(parent,en,zh),input=document.createElement("input");input.type="checkbox";input.className="studio-toggle";
    input.dataset.lightField=field;r.append(input);input.onchange=()=>update(id,field,input.checked);
    reflectors.push(()=>{input.checked=Boolean(rig.states().find(x=>x.id===id)?.[field]);});
  }
  function swatch(parent:HTMLElement,id:string,field:"color"|"ground",en:string,zh:string){
    const r=row(parent,en,zh),input=document.createElement("input");input.type="color";input.dataset.lightField=field;
    const value=document.createElement("code");r.append(input,value);
    input.oninput=()=>update(id,field,input.value);
    reflectors.push(()=>{const c=rig.states().find(x=>x.id===id)![field];input.value=c;value.textContent=c.toUpperCase();});
  }
  function lightVectorRow(parent:HTMLElement,en:string,zh:string,fullEn:string,fullZh:string) {
    const group=createInlineVectorRow(translate(en,zh,parameterLanguage()));
    const localize=(lang=parameterLanguage())=>group.setCaption(translate(en,zh,lang),translate(fullEn,fullZh,lang));
    parameterLocalizer(group.element,localize);localize();
    group.values.classList.add("studio-light-vector");
    parent.append(group.element);
    return group.values;
  }
  function vectorRow(parent:HTMLElement,s:State,field:"position"|"target"){
    const axes=field==="position"?lightVectorRow(parent,"Position","位置","Position XYZ","位置 XYZ"):
      lightVectorRow(parent,"Target","目标","Aim target XYZ","照射目标 XYZ");
    ["X","Y","Z"].forEach((axis,i)=>numeric(axes,s.id,field,axis,axis,-100,100,.1,i));
  }
  function angleRow(parent:HTMLElement,s:State){
    const axes=lightVectorRow(parent,"Rotation °","旋转 °","Rotation (degrees)","旋转角度 (°)");
    axes.classList.add("studio-light-angles");
    for(const [axis,i] of [["X",0],["Y",1]] as const){
      const r=row(axes,axis,axis), input=document.createElement("input");
      input.type="number";input.min="-180";input.max="180";input.step="1";input.className="studio-number";
      input.dataset.lightField="rotation."+i;r.append(input);
      function reflect(){const current=rig.states().find(x=>x.id===s.id);if(current&&document.activeElement!==input)input.value=String(lightAngles(current)[i]);}
      function apply(value:number,record=true){
        const items=rig.states(),current=items.find(x=>x.id===s.id);
        if(!current||!Number.isFinite(value))return;
        const angles=lightAngles(current);angles[i]=T.MathUtils.clamp(value,-180,180);
        orientLight(current,new T.Quaternion().setFromEuler(new T.Euler(T.MathUtils.degToRad(angles[0]),T.MathUtils.degToRad(angles[1]),0,"YXZ")));
        edit(JSON.stringify(items),record);input.value=String(lightAngles(current)[i]);
      }
      input.onchange=()=>{if(Number.isFinite(input.valueAsNumber))apply(input.valueAsNumber);else{input.blur();reflect();}};
      r.dataset.axis=axis.toLowerCase();
      scrub(r.firstElementChild as HTMLElement,()=>lightAngles(rig.states().find(x=>x.id===s.id)!)[i],v=>apply(v,false),.5);
      reflectors.push(reflect);reflect();
    }
  }
  function gizmoToolbar(parent:HTMLElement,s:State){
    const toolbar=document.createElement("div");toolbar.className="studio-light-gizmo-tools";
    const modes:[LightGizmoMode,string,string,ActionIcon][]=[["position","Move (W)","移动 (W)","move"],["rotation","Rotate (E)","旋转 (E)","rotate"],["target","Aim target","照射目标","crosshair"]];
    for(const [mode,en,zh,glyph] of modes){
      if(!canEditLight(s.kind,mode))continue;
      const b=button(en,zh,()=>{void rig.showGizmo(s.id,mode);},glyph);
      b.dataset.lightGizmo=mode;toolbar.append(b);
      reflectors.push(()=>{b.setAttribute("aria-pressed",String(rig.selected===s.id+":"+mode));b.disabled=!rig.states().find(x=>x.id===s.id)?.enabled;});
    }
    if(toolbar.childElementCount){
      const space=document.createElement("select");space.className="parameter-select studio-light-space";
      space.dataset.lightSpace="true";
      for(const [value,en,zh] of [["world","World","世界"],["local","Local","局部"]]){
        const o=document.createElement("option");o.value=value;parameterText(o,en,zh);space.append(o);
      }
      space.setAttribute("aria-label",translate("Gizmo coordinates","手柄坐标系",parameterLanguage()));
      space.onchange=()=>rig.setSpace(space.value==="local"?"local":"world");toolbar.append(space);
      reflectors.push(()=>{space.value=rig.space;});
      const focus=button("Focus light (F)","聚焦灯光 (F)",()=>rig.focusLight(),"focus");toolbar.append(focus);
      const exit=button("Exit editing (Esc)","退出编辑 (Esc)",()=>rig.stopGizmo(),"close");
      exit.className="studio-light-exit";exit.dataset.lightGizmoExit="true";toolbar.append(exit);
      reflectors.push(()=>{exit.hidden=!rig.selected;});
    }
    const remove=button("Delete light","删除灯光",()=>edit(JSON.stringify(rig.states().filter(x=>x.id!==s.id))),"trash");
    remove.className+=" studio-light-delete";remove.dataset.deleteStudioLight=s.id;toolbar.append(remove);
    parent.append(toolbar);
  }
  function lightName(s:State){return rig.names.find(n=>n.id===s.id)??{en:kinds[s.kind].en+" "+s.id.slice(6),zh:kinds[s.kind].zh+" "+s.id.slice(6)};}
  function reflect(){
    reflectSupport();
    const items=rig.states();
    const chosenIndex=items.findIndex(s=>s.id===rig.selectedLight);
    list.dataset.motionSelection="";
    list.style.setProperty("--light-index",String(Math.max(0,chosenIndex)));
    list.style.setProperty("--light-selected",chosenIndex<0?"0":"1");
    const next=items.map(s=>s.id+":"+s.kind).join("|");
    if(next!==signature){
      const finishMotion=captureLayout(list,".studio-light-row");
      signature=next;list.replaceChildren();listReflectors=[];
      for(const s of items){
        const block=document.createElement("div");block.className="studio-light-row";block.dataset.studioLight=s.id;
        const select=document.createElement("button");select.type="button";select.className="studio-light-select";
        select.dataset.selectStudioLight=s.id;
        const glyph=icon(lightIcons[s.kind]);glyph.classList.add("studio-light-kind-icon");
        const name=lightName(s),caption=document.createElement("span");
        const short=s.id==="key"?{en:"Key",zh:"主光"}:s.id==="fill"?{en:"Fill",zh:"补光"}:s.id==="rim"?{en:"Rim",zh:"轮廓光"}:name;
        parameterText(caption,short.en,short.zh);
        const label=(lang=parameterLanguage())=>{select.title=translate(name.en,name.zh,lang)+" · "+translate(kinds[s.kind].en,kinds[s.kind].zh,lang);select.setAttribute("aria-label",select.title);};
        parameterLocalizer(select,label);label();
        select.append(glyph,caption);select.onclick=()=>rig.chooseLight(s.id);
        const enabled=document.createElement("button");enabled.type="button";enabled.className="studio-light-enabled";
        enabled.dataset.toggleStudioLight=s.id;enabled.onclick=()=>update(s.id,"enabled",!rig.states().find(x=>x.id===s.id)?.enabled);
        function enabledLabel(lang=parameterLanguage()){
          const on=Boolean(rig.states().find(x=>x.id===s.id)?.enabled);
          setIconAction(enabled,on?"eye":"eye-off",translate(on?"Disable light":"Enable light",on?"禁用灯光":"启用灯光",lang)+" · "+translate(name.en,name.zh,lang));
          enabled.setAttribute("aria-pressed",String(on));
        }
        parameterLocalizer(enabled,enabledLabel);
        block.append(select,enabled);list.append(block);
        listReflectors.push(()=>{
          const current=rig.states().find(x=>x.id===s.id);if(!current)return;
          const selected=rig.selectedLight===s.id;
          select.setAttribute("aria-pressed",String(selected));block.dataset.selected=String(selected);
          block.dataset.lightEnabled=String(current.enabled);enabledLabel();
          glyph.style.setProperty("--light-color",current.color);
        });
      }
      finishMotion();
      module.setCount(items.length);
    }
    const s=items.find(x=>x.id===rig.selectedLight),detailKey=s?s.id+":"+s.kind:"";
    if(detailKey!==detailSignature||(!details.childElementCount&&s)){
      detailSignature=detailKey;details.replaceChildren();reflectors=[];
      if(s){
        const form=document.createElement("div");form.className="studio-light-form";form.dataset.studioLightDetails=s.id;
        gizmoToolbar(form,s);
        swatch(form,s.id,"color","Color","颜色");
        if(s.kind==="hemisphere")swatch(form,s.id,"ground","Ground color","地面颜色");
        numeric(form,s.id,"intensity","Intensity","强度",0,1000,.05);
        if(canEditLight(s.kind,"position"))vectorRow(form,s,"position");
        if(canEditLight(s.kind,"rotation"))angleRow(form,s);
        if(canEditLight(s.kind,"target"))vectorRow(form,s,"target");
        if(s.kind==="point"||s.kind==="spot"){
          numeric(form,s.id,"distance","Range (0 unlimited)","范围（0 无限）",0,100,.1);
          numeric(form,s.id,"decay","Decay","衰减",0,4,.1);
        }
        if(s.kind==="spot"){
          numeric(form,s.id,"angle","Cone half-angle (°)","锥角半角 (°)",1,89,1);
          numeric(form,s.id,"penumbra","Penumbra","边缘柔和度",0,1,.05);
        }
        if(["directional","point","spot"].includes(s.kind))bool(form,s.id,"shadow","Cast shadows","投射阴影");
        details.append(form);animateArrival(form);
      }
    }
    listReflectors.forEach(fn=>fn());reflectors.forEach(fn=>fn());add.disabled=point.disabled=spot.disabled=!rig.canAdd;
  }
  const unsubscribe=rig.subscribe(reflect);
  rig.setDragListener((before,after,commit)=>{writeURL(after);change();if(commit)history?.record(key,before,after,restore);});
  reflect();writeURL(rig.read());
  return{element:module.element,read:rig.read,apply:edit,initial:defaultLights,canReset:()=>rig.read()!==defaultLights,reset:()=>{rig.stopGizmo();edit(defaultLights); },
    dispose(){unsubscribe();rig.setDragListener(undefined);rig.stopGizmo();}};
}
