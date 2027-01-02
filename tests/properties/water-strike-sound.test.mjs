import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false, appType: "custom", logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());
const { createAttackSound } = await vite.ssrLoadModule("/skills/water-strike/src/sound.ts");
const { createAttackSound: createTrack } = await vite.ssrLoadModule("/website/ui/attack-sound.ts");

// Run the visual clock and the audio clock independently, without an audio device.
function setup(t, decode = async () => ({ duration: 4.2 })) {
  const voices = [], contexts = [], gains = [];
  class Context {
    state = "suspended";
    currentTime = 0;
    destination = {};
    constructor() { contexts.push(this); }
    async resume() { this.state = "running"; }
    async close() { this.state = "closed"; }
    decodeAudioData = decode;
    createGain() {
      const levels = [];
      gains.push(levels);
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime(v) { levels.push(v); }, cancelScheduledValues() {}, setTargetAtTime(v) { levels.push(v); } },
        connect() {}, disconnect() {},
      };
    }
    createBufferSource() {
      return {
        playbackRate: { value: 1 },
        connect(node) { return node; }, disconnect() {},
        start(when, offset) { this.offset = offset; voices.push(this); },
        stop(when) { this.stopAt = when; },
      };
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "AudioContext", original);
    else delete globalThis.AudioContext;
  });
  globalThis.AudioContext = Context;
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(4)));
  const sound = createAttackSound();
  const active = () => voices.filter(v => v.stopAt === undefined);
  return { sound, voices, active, contexts, fetch, gains };
}

test("target sounds stay aligned and toggle without restarting the attack", async t => {
  const { sound, voices, active, contexts, gains } = setup(t, async () => ({ duration: 4.8 }));
  const attack = createTrack("attack.wav", "target.wav");
  t.after(() => { attack.dispose(); sound.dispose(); });
  await attack.enable();
  attack.sync(3.6, true, 1, false);
  assert.equal(contexts.length, 1);
  assert.deepEqual(active().map(v => v.offset), [3.6, 3.6]);
  assert.equal(gains[1].at(-1), 0);
  contexts[0].currentTime += .1;
  attack.sync(3.7, true, 1, true);
  assert.equal(gains[0].at(-1), gains[1].at(-1));
  assert.ok(gains[1].at(-1) > 0);
  attack.sync(3.7, true, 1, false);
  assert.equal(gains[1].at(-1), 0);
  assert.equal(voices.length, 2);
  attack.sync(4.1, true, .25, true);
  assert.deepEqual(active().map(v => [v.offset, v.playbackRate.value]), [[4.1, .25], [4.1, .25]]);
  attack.mute();
  assert.equal(active().length, 0);
});

test("attacks follow the visual clock through wrap, rate changes, scrubbing and mute", async t => {
  const { sound, active, voices, contexts } = setup(t);
  sound.sync(1.3, true, 1);
  assert.equal(contexts.length, 0);
  await sound.enable();
  sound.sync(4.1, true, 1);
  const context = contexts[0];
  function playing(offset, rate) {
    assert.equal(active().length, 1);
    const [voice] = active();
    assert.ok(voice.loop);
    assert.ok(Math.abs(voice.offset - offset) < 1e-5);
    assert.equal(voice.playbackRate.value, rate);
  }
  playing(4.1, 1);
  const beforeWrap = voices.length;
  context.currentTime += .095;
  sound.sync(.005, true, 1);
  assert.equal(voices.length, beforeWrap, "a continuous loop must not retrigger");
  sound.sync(.1, true, .25);
  playing(.1, .25);
  assert.ok(voices[0].stopAt > context.currentTime && voices[0].stopAt < context.currentTime + 1 / 30,
    "let the old voice fade but retire it before the next frame");
  context.currentTime += 1;
  sound.sync(.35, true, .25);
  playing(.1, .25);
  context.currentTime += 1;
  sound.sync(.37, true, .25);
  playing(.37, .25);
  sound.sync(3, false, 1);
  sound.sync(3 + 1 / 30, false, 1);
  assert.equal(active().length, 0);
  sound.sync(3.1, true, 1);
  playing(3.1, 1);
  sound.stop();
  assert.equal(active().length, 0);
  sound.sync(0, true, 1);
  playing(0, 1);
  sound.mute();
  sound.sync(1.4, true, 1);
  assert.equal(active().length, 0);
  await sound.enable();
  sound.sync(1.8, true, 1);
  playing(1.8, 1);
  sound.dispose();
  assert.equal(active().length, 0);
  assert.ok(contexts.every(c => c.state === "closed"));
});

test("a failed request stays silent until an explicit retry succeeds", async t => {
  const { sound, voices, fetch } = setup(t);
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  await assert.rejects(sound.enable(), /503/);
  sound.sync(1.3, true, 1);
  assert.equal(voices.length, 0);
  await sound.enable();
  sound.sync(2.7, true, 1);
  assert.equal(voices.length, 1);
  assert.equal(voices[0].offset, 2.7);
  sound.dispose();
});

test("a different attack loads its own track and wraps at its own duration", async t => {
  const { sound: water, contexts, fetch, active, voices } = setup(t, async () => ({ duration: 4.8 }));
  const url = "/skills/thunder-flash/assets/attack.wav";
  const thunder = createTrack(url);
  t.after(() => { thunder.dispose(); water.dispose(); });
  assert.equal(fetch.mock.callCount(), 0);
  await thunder.enable();
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [url]);
  thunder.sync(4.79, true, 1);
  contexts[0].currentTime = .02;
  thunder.sync(.01, true, 1);
  assert.equal(voices.length, 1, "do not restart at the boundary of the 144-frame take");
  thunder.mute();
  assert.equal(active().length, 0);
  await water.enable();
  assert.match(fetch.mock.calls[1].arguments[0], /water-strike\/assets\/attack\.wav/);
  water.sync(1, true, 1);
  thunder.sync(.2, true, 1);
  assert.equal(active().length, 1, "switching attacks must not re-enable the muted track");
});

test("a late water technique cannot replace the blade sound after a switch", async t => {
  const { sound, fetch, active, contexts } = setup(t);
  const stale = Promise.withResolvers();
  fetch.mock.mockImplementationOnce(() => stale.promise);
  const sword = createTrack("wheel.wav");
  t.after(() => { sound.dispose(); sword.dispose(); });
  const old = sword.enable();
  assert.equal(sword.select("rain.wav"), true);
  await sword.enable();
  sword.sync(1.5, true, 1);
  const [rain] = active();
  assert.ok(rain);
  stale.resolve(new Response(new Uint8Array(4)));
  await old;
  assert.equal(sword.select("rain.wav"), false);
  assert.deepEqual(active(), [rain]);
  sword.select("thrust.wav");
  assert.equal(active().length, 0);
  await sword.enable();
  sword.sync(0.5, true, 0.25);
  assert.equal(contexts.length, 1);
  assert.deepEqual(active().map(v => [v.offset, v.playbackRate.value]), [[0.5, 0.25]]);
});

for (const cancel of ["mute", "dispose"]) {
  test(`late decoding cannot undo ${cancel}`, async t => {
    const started = Promise.withResolvers(), pending = Promise.withResolvers();
    const { sound, voices } = setup(t, () => { started.resolve(); return pending.promise; });
    const loading = sound.enable();
    await started.promise;
    sound[cancel]();
    pending.resolve({ duration: 4.2 });
    await loading;
    sound.sync(1.3, true, 1);
    assert.equal(voices.length, 0);
    if (cancel === "mute") sound.dispose();
  });
}
