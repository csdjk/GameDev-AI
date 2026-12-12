import assert from "node:assert/strict";
import test, { after } from "node:test";
import * as T from "three";
import { createServer } from "vite";
import { property } from "./property.mjs";
import { readStudioState,replaceStudioState,postFeatures,controls } from "../../website/catalog/studio-state.ts";
import { studioRenderSize,createQualityGovernor } from "../../website/catalog/studio-quality.ts";
const vite=await createServer({root:"website",configFile:false,appType:"custom",logLevel:"error",
 server:{middlewareMode:true,hmr:false,watch:null,ws:false},optimizeDeps:{noDiscovery:true,include:[],entries:[]}});
after(()=>vite.close());
const { parseStudioPreset,parseStudioPresetList }=await vite.ssrLoadModule("/catalog/studio-presets.ts");
const { parseStudioLights }=await vite.ssrLoadModule("/catalog/studio-lights.ts");
const { attachUnityFrame }=await vite.ssrLoadModule("/unity/shaders-frame.ts");
const {createPreviewModel}=await vite.ssrLoadModule("/catalog/preview-model.ts");
property("Studio state round-trips every supported nested post-processing key",rng=>({
 bloom:rng.int(0,100)/100, states:postFeatures.map(f=>[f.id,String(rng.int(0,1))]),
 phase:rng.int(0,500)/100,
}),({bloom,states,phase})=>{
 const q=new URLSearchParams({lang:"zh","studio.bloom":String(bloom),"preview.phase":String(phase),"studio.fake":"bad","studio.post.fake":"1","token":"secret","studio.model":"cube"});
 for(const [id,value] of states)q.set("studio.post."+id,value);
 const target=new URLSearchParams({lang:"en",case:"demo","studio.post.bloom":"1","studio.environment":"default"});
 replaceStudioState(target,q);
 assert.deepEqual(readStudioState(target),readStudioState(q));
 assert.equal(target.get("lang"),"en");assert.equal(target.get("case"),"demo");
 assert.equal(target.has("studio.fake"),false);assert.equal(target.has("token"),false);
 const portable=readStudioState(q,true);
 assert.equal(portable.values["studio.model"],undefined);
 assert.equal(portable.values["preview.phase"],undefined);
 assert.equal(portable.values["studio.post.bloom"],q.get("studio.post.bloom"));
});
test("Preset codec rejects invalid versions and never carries model or arbitrary fields",()=>{
 const preset=parseStudioPreset({version:1,name:" Demo ",values:{"studio.bloom":".6","studio.post.bloom":"0","studio.model":"custom","studio.fake":"1","studio.aa":"NaN","preview.phase":"3"}});
 assert.deepEqual(preset,{version:1,name:"Demo",values:{"studio.bloom":".6","studio.post.bloom":"0"}});
 assert.equal(parseStudioPreset({version:2,name:"demo",values:{}}),undefined);
 assert.deepEqual(parseStudioPresetList(JSON.stringify([preset,preset])),[preset]);
});
property("Studio quality keeps render targets finite and within pixel budgets",rng=>[rng.int(1,12000),rng.int(1,12000),rng.int(0,1)],([w,h,m])=>{
 const [a,b]=studioRenderSize(w,h,0,!!m);
 assert.ok(a>=1&&b>=1&&a<=w&&b<=h);
 assert.ok(a*b<=(m?1300000:3200000)+w+h);
 const [loW,loH]=studioRenderSize(w,h,1,!!m),[hiW,hiH]=studioRenderSize(w,h,2,!!m);
 assert.ok(loW<=a&&loH<=b&&a<=hiW&&b<=hiH);
});
test("Quality governor only reacts to sustained frame pressure and recovers with hysteresis",()=>{
 const governor=createQualityGovernor();
 for(let i=0;i<17;i++)assert.equal(governor.sample(33),false);
 assert.equal(governor.sample(33),true);
 for(let i=0;i<500;i++)governor.sample(33);
 assert.equal(governor.scale,.55);
 governor.sample(5000);
 for(let i=0;i<1500;i++)governor.sample(12);
 assert.equal(governor.scale,1);
 governor.reset();assert.equal(governor.scale,1);
});
test("Primitive preview initialization does not fetch Quinn and stays compatible with local geometry",async()=>{
 const previous=globalThis.fetch;let requests=0;
 globalThis.fetch=async()=>{requests++;throw Error("unexpected network");};
 try{
  const view=await createPreviewModel({model:"cube"});
  assert.equal(requests,0);assert.equal(view.model,"cube");
  const g=view.geometry;assert.ok(g.getAttribute("position").count>0);
  view.setModel("sphere");assert.equal(view.geometry,g);assert.equal(view.model,"sphere");
  assert.equal(view.update(1),false);view.dispose();
 }finally{globalThis.fetch=previous;}
});
test("Studio light adapter uses edited live light color, power and individual additive draws",()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),obj=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());
 const authored=new T.DirectionalLight(0xff0000,1),green=new T.PointLight(0x00ff00,3),blue=new T.PointLight(0x0000ff,2);
 authored.position.set(1,2,3);green.position.set(2,3,4);blue.position.set(-2,1,3);scene.add(obj,authored,green,blue);
 scene.userData.unityPreviewLights=[authored];scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
 const uniforms={_WorldSpaceLightPos0:{value:new Float32Array(4)},_LightColor0:{value:new Float32Array(4)}};
 const mat=new T.RawShaderMaterial({uniforms});
 attachUnityFrame(mat,"FORWARDADD",new Map());
 const renderer={info:{render:{frame:0}},getDrawingBufferSize(v){return v.set(100,100);},getRenderTarget(){return null;}};
 function draw(){mat.onBeforeRender(renderer,scene,camera,obj.geometry,obj,null);return Array.from(uniforms._LightColor0.value);}
 assert.deepEqual(draw(),[1,0,0,1]);
 scene.userData.galleryStudioLights={edited:true,lights:[green,blue]};
 renderer.info.render.frame++;
 obj.userData.galleryAddLight=green;assert.deepEqual(draw(),[0,3,0,1]);
 obj.userData.galleryAddLight=blue;assert.deepEqual(draw(),[0,0,2,1]);
 delete obj.userData.galleryAddLight;scene.userData.galleryStudioLights={edited:true,lights:[]};
 renderer.info.render.frame++;assert.deepEqual(draw(),[0,0,0,1]);
 obj.geometry.dispose();obj.material.dispose();mat.dispose();
});
test("Light URL input is bounded and rejects duplicate/invalid custom lights",()=>{
 const many=Array.from({length:100},(_,i)=>({id:"light-"+(i+1),kind:"point",intensity:1e9,position:[1e5,0,-1e5],color:"bad"}));
 const parsed=parseStudioLights(JSON.stringify(many),[]);
 assert.equal(parsed.length,8);
 assert.ok(parsed.every(l=>l.intensity===1000&&l.position[0]===100&&l.position[2]===-100));
 assert.deepEqual(parseStudioLights("[{broken",[]),[]);
});
