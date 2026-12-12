import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { captureReflectionGeometry } from "../../website/catalog/reflection-capture.ts";

test("geometry-only reflection capture is independent of the display background and restores state even on failure", () => {
  const scene = new T.Scene(), sky = new T.Group(), floor = new T.Group(), authored = new T.Group(), subject = new T.Group();
  scene.add(sky,floor,authored,subject);
  scene.userData.studioBackdrop = [sky,floor];
  authored.userData.displayOnlySky = true;
  floor.visible = false;
  const background = new T.Color(.5,.4,.3), environment = new T.Texture();
  scene.background = background; scene.environment = environment;
  const state = { texture:environment,intensity:1,enabled:true };
  scene.userData.studioEnvironment=state;
  const color = new T.Color(.2,.3,.4); let alpha=.7;
  const renderer = { autoClearColor:false, getClearColor(out){return out.copy(color)},getClearAlpha(){return alpha},
    setClearColor(c,a){color.set(c);alpha=a;} };
  function checkCapture(){
    assert.equal(sky.visible,false);assert.equal(floor.visible,false);assert.equal(authored.visible,false);
    assert.equal(subject.visible,true);assert.equal(scene.background,null);
    assert.equal(scene.environment,environment);assert.equal(scene.userData.studioEnvironment,state);
    assert.equal(color.getHex(),0);assert.equal(alpha,0);assert.equal(renderer.autoClearColor,true);
  }
  function checkRestored(){
    assert.equal(sky.visible,true);assert.equal(floor.visible,false);assert.equal(authored.visible,true);
    assert.equal(subject.visible,true);assert.equal(scene.background,background);assert.equal(scene.environment,environment);
    assert.deepEqual(color.toArray(),[.2,.3,.4]);assert.equal(alpha,.7);assert.equal(renderer.autoClearColor,false);
  }
  for(let i=0;i<5;i++){
    assert.equal(captureReflectionGeometry(renderer,scene,()=>{checkCapture();return 12;}),12);
    checkRestored();
    assert.throws(()=>captureReflectionGeometry(renderer,scene,()=>{checkCapture();throw Error("simulated render failure")}));
    checkRestored();
  }
  environment.dispose();
});
