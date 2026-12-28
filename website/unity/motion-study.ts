import * as T from "three";
import { fieldInput } from "../rendering/field-input";
import { translate } from "../language";
import { spiritFox } from "./spirit-fox";
import { elixir } from "./elixir";
import type { UnityBehaviorContext } from "./behaviors/types";

// Keep the scene's Motion controls and tap action in the original host.
// Primary drags affect the subject, while the empty margins stay orbitable.
export function motionStudy(scene:T.Scene,material:T.ShaderMaterial,liquid:boolean){
  const exhibit=liquid?elixir(scene,material):spiritFox(scene,material);
  let input:ReturnType<typeof fieldInput>;
  let camera:T.Camera;
  let invalidate: (()=>void) | undefined;
  return {
    bind(ctx:UnityBehaviorContext){
      camera=ctx.camera;
      invalidate=ctx.requestDraw;
      input=fieldInput({
        canvas:ctx.renderer.domElement, camera:ctx.camera, orbit:ctx.orbit, requestDraw:ctx.requestDraw,
      },exhibit.target,0,liquid?1.86:1.12);
      return input.dispose;
    },
    gestures(host:HTMLElement){
      const button=document.createElement("button");
      button.type="button";
      button.textContent=translate("Move model","移动模型");
      button.onclick=()=>{
        input.field.set(.46,.23,.085,1);
        invalidate?.();
      };
      (host.closest(".viewport")??host).after(button);
      return {
        implemented:[liquid?"WaterBottle":"Ghost"],
        controls:exhibit.controls,
        update(t:number){
          input.advance(t);
          exhibit.update(t,input.field,camera);
        },
        interactionHint:liquid ? {zh:"点按瓶身，观察液面回弹",en:"Tap the flask to set the liquid in motion"}
          : {zh:"拖动灵狐改变落点",en:"Drag the fox to guide its leap"},
        dispose(){button.remove();},
      };
    },
    get interactionState(){return input.state.interactionState;},
    reset(){input.state.resetInteraction();},
    dispose:exhibit.dispose,
  };
}
