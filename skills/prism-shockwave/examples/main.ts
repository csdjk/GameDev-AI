import { AdditiveBlending, Mesh, ShaderMaterial } from "three";
import entry from "../entry.json";
import { createDemo } from "../src/index";
import { addExampleFloor, mount } from "../../elemental/examples/host";

mount(entry, (host) => {
  const demo = createDemo(host);
  // The standalone host blends straight into an 8-bit display buffer.
  // Leave room for the thin filaments where several glowing sheets overlap.
  host.scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const material = node.material;
    if (!(material instanceof ShaderMaterial) || material.blending !== AdditiveBlending) return;
    material.fragmentShader = material.fragmentShader.replace(
      "#include <colorspace_fragment>",
      "#include <colorspace_fragment>\n gl_FragColor.a *= 0.52;",
    );
  });
  const disposeFloor = addExampleFloor(host.scene, demo.layout.supportY);
  return {
    ...demo,
    dispose() {
      disposeFloor();
      demo.dispose();
    },
  };
});
