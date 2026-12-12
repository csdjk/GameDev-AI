import { readStudioState, isStudioStateKey } from "./studio-state";
import { createParameterModule } from "../ui/parameter-modules";
import { parameterText, parameterLanguage } from "../ui/parameter-language";
import { translate } from "../language";

export type StudioPreset = {version:1; name:string; values:Record<string,string>};
const storageKey = "gamedev.studio-presets.v1";
const maxPresets=20;
export function parseStudioPreset(raw:unknown):StudioPreset|undefined{
  if(!raw||typeof raw!=="object")return;
  const input=raw as Partial<StudioPreset>;
  if(input.version!==1||typeof input.name!=="string"||!input.name.trim()||!input.values||typeof input.values!=="object")return;
  const query=new URLSearchParams();
  for(const [key,value] of Object.entries(input.values)){
    if(typeof value==="string"&&isStudioStateKey(key))query.set(key,value);
  }
  return {version:1,name:input.name.trim().slice(0,60),values:readStudioState(query,true).values};
}
export function parseStudioPresetList(raw:string|null):StudioPreset[]{
  if(!raw||raw.length>600000)return [];
  try{
    const items=JSON.parse(raw);if(!Array.isArray(items))return [];
    const unique=new Map<string,StudioPreset>();
    for(const item of items){const p=parseStudioPreset(item);if(p)unique.set(p.name,p);}
    return [...unique.values()].slice(0,maxPresets);
  }catch{return [];}
}
type Bindings={read():Record<string,string>;apply(values:Record<string,string>):void;reset():void};
export function mountStudioPresets(binding:Bindings){
  const module=createParameterModule("studio-presets",{en:"Scene presets",zh:"场景预设"},{open:false});
  const select=document.createElement("select");select.className="parameter-select";select.dataset.studioPreset="true";
  const name=document.createElement("input");name.type="text";name.maxLength=60;name.className="studio-preset-name";
  name.placeholder=translate("Preset name","预设名称",parameterLanguage());
  const status=document.createElement("small");status.setAttribute("role","status");status.className="studio-light-hint";
  let presets:StudioPreset[]=[];
  try{presets=parseStudioPresetList(localStorage.getItem(storageKey));}catch{}
  let selected="";
  function notify(en:string,zh:string){status.textContent=translate(en,zh,parameterLanguage());}
  function persist(){
    try{localStorage.setItem(storageKey,JSON.stringify(presets));return true;}
    catch{notify("Local storage is unavailable. Export this preset to keep it.","本地存储不可用，请导出预设保存。");return false;}
  }
  function button(en:string,zh:string,action:()=>void){
    const b=document.createElement("button");b.type="button";parameterText(b,en,zh);b.onclick=action;return b;
  }
  function refresh(){
    const none=new Option(translate("Choose a saved preset","选择已保存预设",parameterLanguage()),"");
    select.replaceChildren(none,...presets.map(p=>new Option(p.name,p.name)));
    select.value=selected;remove.disabled=!selected;apply.disabled=!selected;
    module.setCount(presets.length);
  }
  function save(p:StudioPreset){
    const old=presets.findIndex(x=>x.name===p.name);
    if(old<0&&presets.length>=maxPresets){notify("Preset limit reached (20).","最多保存 20 个预设。");return;}
    if(old>=0)presets[old]=p;else presets.push(p);
    selected=p.name;name.value=p.name;refresh();
    if(persist())notify("Preset saved locally.","预设已保存在本机。");
  }
  const saveButton=button("Save current","保存当前",()=>{
    const p=parseStudioPreset({version:1,name:name.value,values:binding.read()});
    if(!p){notify("Enter a preset name.","请输入预设名称。");return;}save(p);
  });
  saveButton.dataset.saveStudioPreset="true";
  const apply=button("Apply","应用",()=>{
    const p=presets.find(x=>x.name===selected);if(p){binding.apply(p.values);notify("Preset applied.","预设已应用。");}
  });apply.dataset.applyStudioPreset="true";
  const remove=button("Delete","删除",()=>{if(!selected)return;presets=presets.filter(p=>p.name!==selected);selected="";name.value="";persist();refresh();});
  const reset=button("Default","默认场景",()=>{binding.reset();selected="";refresh();notify("Default studio restored.","已恢复默认摄影棚。");});
  const exportButton=button("Export JSON","导出 JSON",()=>{
    const preset=parseStudioPreset({version:1,name:name.value||selected||"Studio",values:binding.read()})!;
    const url=URL.createObjectURL(new Blob([JSON.stringify(preset,null,2)],{type:"application/json"}));
    const link=document.createElement("a");link.href=url;link.download="gamedev-studio.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  const file=document.createElement("input");file.type="file";file.accept=".json,application/json";file.hidden=true;
  const importButton=button("Import JSON","导入 JSON",()=>file.click());
  file.onchange=async()=>{
    const selectedFile=file.files?.[0];file.value="";
    if(!selectedFile||selectedFile.size>100000){notify("Invalid preset file.","预设文件无效或过大。");return;}
    try{
      const preset=parseStudioPreset(JSON.parse(await selectedFile.text()));
      if(!preset)throw Error("format");save(preset);binding.apply(preset.values);
      notify("Preset imported and applied.","预设已导入并应用。");
    }catch{notify("Invalid preset file.","预设文件格式无效。");}
  };
  select.onchange=()=>{selected=select.value;name.value=selected;refresh();};
  const actions=document.createElement("div");actions.className="studio-preset-actions";
  actions.append(saveButton,apply,remove,reset,exportButton,importButton);
  module.body.classList.add("studio-preset-controls");
  module.body.append(select,name,actions,file,status);refresh();
  return module.element;
}
