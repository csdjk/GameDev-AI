import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
const vite = await createServer({ configFile:false, appType:"custom", logLevel:"error", server:{middlewareMode:true,hmr:false,watch:null,ws:false}, optimizeDeps:{noDiscovery:true,include:[]} });
after(()=>vite.close());
const { createFighter, duration } = await vite.ssrLoadModule("/skills/water-strike/src/fighter.ts");
const { bladeSamples, sweeps } = await vite.ssrLoadModule("/skills/water-strike/src/currents.ts");
const { tideFrame } = await vite.ssrLoadModule("/skills/tide-cut/src/combo.ts");
const { finishingCrest } = await vite.ssrLoadModule("/skills/tide-cut/src/whitecaps.ts");
const { water, defaults } = await vite.ssrLoadModule("/skills/tide-cut/src/torrent.ts");
const bytes = await readFile(new URL("../../website/public/models/Quinn.glb",import.meta.url));
test("Tide variant reuses all three Quinn sweep events and the original folded tide shader",async t=>{
 const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,"");
 const fighter=createFighter(scene), blade=bladeSamples(fighter); t.after(()=>fighter.dispose());
 assert.equal(duration,4.2); const settings={...defaults};
 for(const [i,s] of sweeps.entries()){
  const wave=water(); t.after(()=>wave.mesh.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}}));
  const draw=f=>wave.draw(tideFrame(blade,i,f,settings));
  const pos=wave.mesh.geometry.attributes.position;
  draw(s.launch-.1); assert.equal(wave.mesh.visible,false);
  const peak=s.stop+1; draw(peak); assert.ok(wave.mesh.visible); assert.ok(pos.array.every(Number.isFinite));
  const points=pos.array.slice();
  const spread=()=>new T.Vector3().fromBufferAttribute(pos,128).distanceTo(new T.Vector3().fromBufferAttribute(pos,pos.count-129));
  const w=spread(); settings.width=1.31; draw(peak); assert.ok(spread()>w*1.15); settings.width=1;
  draw(peak+1); assert.ok(pos.array.some((v,k)=>Math.abs(v-points[k])>.05));
  draw(125); assert.equal(wave.mesh.visible,false); draw(peak); assert.deepEqual(pos.array,points);
  assert.ok(wave.mesh.material.fragmentShader.includes("pigment") && wave.mesh.children.length>0);
 }
});

test("Polished blade film and floor contacts are history independent and end with the shared loop",async t=>{
 const {edgeFilm,groundWake}=await vite.ssrLoadModule("/skills/tide-cut/src/polish.ts");
 const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,"");
 const fighter=createFighter(scene),blade=bladeSamples(fighter);t.after(()=>fighter.dispose()); const settings={...defaults};
 const dragon = finishingCrest(blade);
 t.after(() => dragon.dispose());
 const film=edgeFilm(blade,settings),wet=groundWake(blade,settings,dragon.impact);
 t.after(()=>{wet.mesh.dispose();for(const a of [film,wet]){a.mesh.geometry.dispose();a.mesh.material.dispose();}});
 film.draw(0);wet.draw(0);assert.ok(!film.mesh.visible&&!wet.mesh.visible);
 for(const s of sweeps){
   const f=s.launch+.5;film.draw(f);assert.ok(film.mesh.visible);const pos=film.mesh.geometry.attributes.position.array.slice();assert.ok(pos.every(Number.isFinite));
   film.draw(f+1);film.draw(f);assert.deepEqual(film.mesh.geometry.attributes.position.array,pos);
 }
 let sweepContact=false, impactContact=false;
 for(let f=0;f<126;f++){
   dragon.draw(f, tideFrame(blade, 2, f, settings));
   wet.draw(f);
   if (!wet.mesh.visible) continue;
   if (f < sweeps[2].start) sweepContact = true;
   if (f > sweeps[2].dissolve) {
     const first = new T.Vector3().setFromMatrixPosition(new T.Matrix4().fromArray(wet.mesh.instanceMatrix.array));
     if (first.distanceTo(dragon.impact) < .001) impactContact = true;
   }
   assert.ok(wet.mesh.instanceMatrix.array.every(Number.isFinite));
 }
 assert.ok(sweepContact && impactContact);film.draw(125);wet.draw(125);assert.ok(!film.mesh.visible&&!wet.mesh.visible);
});

test("Ground wakes follow the low arcs, retain their contact points and clear on rewind", async t => {
  const { sweepWake } = await vite.ssrLoadModule("/skills/tide-cut/src/polish.ts");
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
  const fighter = createFighter(scene), blade = bladeSamples(fighter);
  t.after(() => fighter.dispose());
  for (const i of [0, 1]) {
    const params = { ...defaults }, sweep = sweeps[i];
    const { mesh, draw } = sweepWake(blade, i, params);
    t.after(() => { mesh.geometry.dispose(); mesh.material.dispose(); });
    const { position, contact } = mesh.geometry.attributes;
    const wet = [], dry = [];
    for (let j = 0; j < contact.count; j++) {
      assert.ok(position.getY(j) > 0 && position.getY(j) < .05);
      if (contact.getY(j) > .65) wet.push(j);
      if (contact.getY(j) === 0) dry.push(j);
    }
    assert.ok(wet.length && dry.length, "only the low part should leave a wet arc");
    assert.ok(contact.getX(wet[0]) < contact.getX(wet.at(-1)));
    const snapshot = position.array.slice();
    draw(sweep.launch); assert.equal(mesh.visible, false);
    draw(sweep.stop + 4); assert.ok(mesh.visible);
    params.linger = .73;
    draw(sweep.end); assert.equal(mesh.visible, false);
    params.linger = 1.18;
    draw(sweep.end); assert.ok(mesh.visible);
    draw(125); assert.equal(mesh.visible, false);
    draw(sweep.stop + 4); assert.deepEqual(position.array, snapshot);
  }
});

test("Only the rising cut carries a dragon, attached through its dive and repeatable after seeking", async t => {
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
  const fighter = createFighter(scene), blade = bladeSamples(fighter);
  const dragon = finishingCrest(blade), head = dragon.root, wave = water();
  t.after(() => {
    fighter.dispose();
    dragon.dispose();
    wave.mesh.traverse(node => {
      if (node.isMesh) { node.geometry.dispose(); node.material.dispose(); }
    });
  });
  const { widthSegments, heightSegments } = wave.mesh.geometry.parameters;
  const joint = (widthSegments + 1) * heightSegments / 2;
  const neck = new T.Vector3(), direction = new T.Vector3();
  for (const [width, linger] of [[.6, .73], [1, 1], [1.31, 1.18]]) {
    const params = { ...defaults, width, linger };
    const draw = f => {
      const tide = tideFrame(blade, 2, f, params);
      dragon.draw(f, tide);
      if (!head.visible) return;
      wave.draw(tide);
      assert.ok(wave.mesh.visible);
      neck.fromBufferAttribute(wave.mesh.geometry.attributes.position, joint);
      assert.ok(neck.distanceTo(head.position) < 1e-5, "neck separates at " + f);
      direction.set(1, 0, 0).applyQuaternion(head.quaternion);
      assert.ok(Math.abs(direction.length() - 1) < 1e-6);
      head.updateMatrixWorld(true);
      return head.children.map(m => [...m.matrixWorld.elements, ...(m.morphTargetInfluences ?? [])]);
    };
    for (const f of [0, 42, 55, 78, 80]) assert.equal(draw(f), undefined);
    for (const f of [81, 81.5, 82, 82.5, 83]) {
      const tip = blade(f, 1, new T.Vector3());
      wave.draw(tideFrame(blade, 2, f, params));
      const position = wave.mesh.geometry.attributes.position;
      let distance = Infinity;
      for (let i = 0; i < position.count; i++) {
        distance = Math.min(distance, neck.fromBufferAttribute(position, i).distanceTo(tip));
      }
      assert.ok(distance < .01, "filament leaves the moving steel at " + f);
    }
    assert.ok(draw(84));
    assert.ok(direction.x < -.5, "the head should follow the upward sweep over the shoulder");
    const high = head.position.y;
    const peak = draw(90);
    assert.ok(peak && direction.y < -.9 && head.position.y < high - 1, "the open jaw must dive");
    draw(92);
    const tip = new T.Vector3(1.19, .12, 0).applyMatrix4(head.matrixWorld);
    assert.ok(tip.distanceTo(dragon.impact) < .35, "spray should break at the muzzle");
    assert.equal(draw(110), undefined);
    assert.deepEqual(draw(90), peak);
    assert.equal(draw(125), undefined);
  }
});
