import * as T from "three";
import entry from "../entry.json";
import { createDemo } from "../src/index";
import { mount } from "../../elemental/examples/host";

// Fit the full composition within the standalone camera's fixed far plane.
mount(entry, host => {
  const scene = new T.Group();
  scene.scale.setScalar(0.24);
  scene.updateMatrix();
  host.scene.add(scene);
  // A scene surface gives the lens something to bend in the standalone viewer.
  const dark = [48, 57, 76, 255], pale = [65, 74, 94, 255];
  const tiles = new T.DataTexture(new Uint8Array([...dark, ...pale, ...pale, ...dark]), 2, 2);
  tiles.colorSpace = T.SRGBColorSpace;
  tiles.wrapS = tiles.wrapT = T.RepeatWrapping;
  tiles.repeat.set(60, 60);
  tiles.generateMipmaps = true;
  tiles.minFilter = T.NearestMipmapLinearFilter;
  tiles.needsUpdate = true;
  const floor = new T.Mesh(new T.PlaneGeometry(360, 360), new T.MeshBasicMaterial({ map: tiles }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const stage = host.scene instanceof T.Scene ? host.scene : null;
  const previousFog = stage?.fog;
  if (stage) stage.fog = new T.Fog(0x080f20, 9, 31);
  const demo = createDemo({ scene });
  floor.position.y = demo.layout.motion.min.y;
  const motion = demo.layout.motion.clone().applyMatrix4(scene.matrix);
  const framing = demo.layout.framing.clone().applyMatrix4(scene.matrix);
  return {
    ...demo,
    layout: { kind: "grounded", motion, framing, supportY: motion.min.y },
    dispose() {
      demo.dispose();
      tiles.dispose();
      floor.material.dispose();
      floor.geometry.dispose();
      if (stage) stage.fog = previousFog ?? null;
      scene.removeFromParent();
    },
  };
});
