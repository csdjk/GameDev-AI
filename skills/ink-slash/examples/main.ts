import * as T from "three";
import { createInkSlash, contact } from "../src";
const world = new T.Scene(),
  camera = new T.OrthographicCamera(-5, 5, 4, -4, 0.1, 50);
world.background = new T.Color(0xf6f0e4);
camera.position.set(0, 8, 12);
camera.lookAt(0, 1, 0);
const renderer = new T.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
function resize() {
  const aspect = innerWidth / innerHeight;
  camera.right = Math.max(4, 3 * aspect);
  camera.left = -camera.right;
  camera.top = camera.right / aspect;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
resize();
window.addEventListener("resize", resize);
const fx = createInkSlash(world);
const play = () => fx.trigger(new T.Vector3(-1, 0, 0), new T.Vector3(1, 0, 0));
play();
window.addEventListener("pointerdown", play);
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (fx.time < contact && fx.time + dt * fx.settings.speed >= contact)
    fx.impact(new T.Vector3(2.4, 0.9, 0));
  fx.update(dt);
  renderer.render(world, camera);
});
window.addEventListener("pagehide", (e) => {
  if (!e.persisted) {
    renderer.setAnimationLoop(null);
    fx.dispose();
    renderer.dispose();
  }
});
