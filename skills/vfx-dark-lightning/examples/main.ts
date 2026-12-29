import * as T from "three";
import entry from "../entry.json";
import { createDemo } from "../src/index";
import { addExampleFloor, mount } from "../../elemental/examples/host";

// Fit the full composition within the standalone camera's fixed far plane.
mount(entry, host => {
  const scene = new T.Group();
  scene.scale.setScalar(0.35503);
  scene.updateMatrix();
  host.scene.add(scene);
  const demo = createDemo({ scene });
  const motion = demo.layout.motion.clone().applyMatrix4(scene.matrix);
  const framing = demo.layout.framing.clone().applyMatrix4(scene.matrix);
  const disposeFloor = addExampleFloor(host.scene, 0);
  return {
    ...demo,
    layout: { kind: "grounded", motion, framing, supportY: 0 },
    dispose() {
      demo.dispose();
      disposeFloor();
      scene.removeFromParent();
    },
  };
});
