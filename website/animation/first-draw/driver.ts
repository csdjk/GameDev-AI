import * as T from "three";
import { bindSwordRig } from "../../../skills/instanced-grass/src/sword-rig";
import { stance } from "../quinn-motion";
import { createSteel } from "./steel";
import { arcAt, length } from "./arc";
import { grasp } from "./hands";
import { body, supportFoot, stride, place, handle, throat, fps } from "./poses";

export type DrawPlan = {
  body: typeof body;
  supportFoot: typeof supportFoot;
  stride: typeof stride;
  place: typeof place;
  held?: { right: typeof body; left: typeof body };
  bindArms?: (rig: ReturnType<typeof bindSwordRig>, sword: T.Group, saya: T.Group) => (frame: number) => void;
};

export function bindDraw(actor: T.Object3D, plan: DrawPlan = { body, supportFoot, stride, place }) {
  const root = new T.Group(),
    rig = bindSwordRig(actor, "quinn");
  const { sword, saya, dispose } = createSteel();
  root.add(actor, sword, saya);
  const marker = (obj: T.Object3D, name: string, point: T.Vector3) => {
    const socket = new T.Object3D();
    socket.name = name;
    socket.position.copy(point);
    obj.add(socket);
  };
  sword.name = "blade-guard";
  saya.name = "scabbard-mouth";
  marker(sword, "blade-tip", arcAt(length, new T.Vector3()));
  marker(sword, "sword-grip", new T.Vector3(-handle, 0, 0));
  marker(saya, "saya-grip", arcAt(throat, new T.Vector3()));
  const balance = stance(actor, rig, plan.body, plan.supportFoot, plan.stride);
  function bindStandardGrips() {
    const right = grasp(rig.arm, rig.elbow, rig.hand, sword, true, plan.held?.right);
    const left = grasp(rig.left, rig.forearm, rig.leftHand, saya, false, plan.held?.left);
    return (f: number) => {
      right(f);
      left(f);
    };
  }
  const arms = plan.bindArms ? plan.bindArms(rig, sword, saya) : bindStandardGrips();
  const hip = new T.Vector3();
  function pose(sec: number) {
    const f = sec * fps;
    balance(f);
    plan.place(f, rig.pelvis.getWorldPosition(hip), saya, sword);
    arms(f);
  }
  return { root, pose, dispose };
}
