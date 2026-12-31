import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createServer } from 'vite';

function checkCopy(text, key, lang, mode) {
  const label = `${key} (${lang}, ${mode})`;
  const dependency = text.match(/(?:https?|file):\/\/|\blocalhost\b|\b127\.0\.0\.1\b|\b(?:website|skills|Assets|Packages)[\\/]|[a-z]:[\\/]|\b(?:source\.zip|recipe\.json|replay-assets\.json|npm ci)\b|复现包|replay kit/i);
  assert(!dependency, `${label}: "${dependency?.[0]}" belongs in the download kit, not replayPrompt()`);
  const assumedAsset = text.match(/LearnUnityShader|LearnURP|\bbundled (?:GPU-skinned )?Quinn|(?:附带的?|内置(?: GPU 蒙皮的)?)\s*Quinn/i);
  assert(!assumedAsset, `${label}: "${assumedAsset?.[0]}" assumes unavailable assets. Describe a procedural or redistributable input.`);
  const match = text.match(/```json\s*([\s\S]*?)\s*```/);
  assert(match, label + ': missing preview settings');
  const recipe = JSON.parse(match[1]);
  assert.equal(recipe.key, key, label);
  assert(!('site' in recipe || 'sources' in recipe), label + ': private project metadata');
  assert.match(recipe.route, /^[\w-]+\/\?/, label);
  if (['skills:crimson-cross', 'skills:water-strike', 'skills:tide-cut', 'skills:thunder-flash', 'skills:rising-flame'].includes(key)) {
    assert.equal(recipe.studioConfig.values['studio.environment'], 'rain-night', label);
    assert.equal(recipe.studioConfig.values['studio.grid'], '45', label);
  }
  if (key === 'skills:rainbow-black-hole') {
    const prose = text.slice(0, match.index);
    assert.equal(prose.match(/00GameDevs \(@00vchannel\)/g)?.length, 1, label + ': missing or duplicate credit');
    assert.ok(prose.includes(lang === 'zh' ? '七彩黑洞' : 'Rainbow Black Hole'), label);
    assert.match(prose, /\bMIT\b/, label);
  }
  assert(!text.includes('private-canary'), label + ': leaked URL, file name or source path');
  assert(text.includes('Three.js') && text.includes('Vite'), label + ': missing standalone deliverable');
  if (mode === 'live') {
    assert.deepEqual(recipe.viewport, [980, 640], label);
    assert.equal(recipe.studio.stageBrightness, '0.55', label);
    assert(text.slice(0, match.index).includes('1.234'), label + ': missing camera');
  }
}

// Run the real card, locale and prompt modules. Only the preview DOM and
// static JSON endpoints are fixtures. No renderer or local server is required.
test('every gallery copy is usable outside the authoring project', async t => {
  const vite = await createServer({
    configFile: false, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => vite.close());
  const load = name => vite.ssrLoadModule('/website/' + name + '.ts');
  const json = file => JSON.parse(readFileSync('website/' + file, 'utf8'));
  const archive = json('public/unity-index.json');
  const unity = [...archive.scenes, ...archive.programs];
  const url = new URL('http://localhost/private-canary/?orbit=1.234,2,3&tag=private-canary');
  globalThis.location = url;
  globalThis.window = globalThis;
  globalThis.matchMedia = () => ({ matches: false });
  const { localeOptions, loadLocale } = await load('language');
  const { urpGalleryIndex, urpEntries } = await load('urp/catalog');
  const resources = new Map([
    ['/unity-index.json', archive],
    ['/unity-cards.json', { groups: archive.groups, items: unity }],
    ['/urp-index.json', urpGalleryIndex()],
    ['/preview-defaults.json', json('content/preview-defaults.json')],
  ]);
  t.mock.method(globalThis, 'fetch', async path => {
    assert(resources.has(path), 'Unexpected prompt dependency: ' + path);
    return { ok: true, json: async () => resources.get(path) };
  });
  const { rawSkills, loadUnityCards, loadUrpCards } = await load('catalog/gallery-items');
  const cards = [...rawSkills, ...await loadUnityCards(true), ...await loadUrpCards(true)];
  const { cardPrompt } = await load('catalog/card-prompt');
  const { makeUnityDelivery } = await load('unity/prompt-delivery');
  const { replayPrompt } = await load('ui/reproduction');
  const { makeEffectPrompt, skillPromptTemplate } = await load('catalog/effect-prompt');
  const { makeInkPrompt } = await load('ink-prompt');
  const { presets } = await vite.ssrLoadModule('/skills/ink-slash/src/presets.ts');
  const { readValues } = await load('catalog/data');
  const programs = new Map(archive.programs.map(p => [p.id, p]));
  const studies = new Map(archive.scenes.map(s => [s.id, s]));
  globalThis.document = {
    querySelector: () => ({ clientWidth: 980, clientHeight: 640 }),
    querySelectorAll: () => [{ dataset: { studioKey: 'stageBrightness' }, value: '0.55' }],
  };
  const binding = { id: 'wall', material: 'Stone', key: 'normalMap', colorSpace: 'linear', flipY: false };
  const custom = replayPrompt('Material study', {
    key: 'skills:material', url, model: { localModelFile: new Blob() },
    maps: { files: () => [{ ...binding, file: new File([], 'private-canary.png') }] },
  }, 'en');
  assert.doesNotMatch(custom, /private-canary|replacements\/|gd-mesh-v1/);
  const settings = JSON.parse(custom.split('```json\n')[1].split('```')[0]);
  assert.deepEqual(settings.textures, [binding]);
  assert.equal(settings.model, 'custom');
  const adjusted = replayPrompt('Wide shot', {
    key: 'skills:crimson-cross', url: new URL('?shot=wide&studio.environment=default&studio.grid=0', url),
  }, 'en');
  const scene = JSON.parse(adjusted.split('```json\n')[1].split('```')[0]).studioConfig.values;
  assert.equal(scene['studio.environment'], 'default');
  assert.equal(scene['studio.grid'], '0');
  for (const { id: lang } of localeOptions) {
    await loadLocale(lang);
    for (const card of cards) {
      const key = card.collection + ':' + card.id;
      checkCopy(await cardPrompt(card, lang), key, lang, 'card');
      let body, state;
      if (card.collection === 'unity') {
        const item = studies.get(card.id) ?? programs.get(card.id);
        const study = item.kind === 'scene' ? item : studies.get(item.scenes?.[0]);
        const view = { parameters: new Map(), modelCreditURL: 'private-canary' };
        ({ body, state } = makeUnityDelivery(item, study, programs, lang, url, view));
      } else if (key === 'skills:ink-slash') {
        body = makeInkPrompt(skillPromptTemplate(card.id, lang), lang, presets.ink, true, []);
        state = { key, url, parameters: presets.ink };
      } else {
        const entry = card.entry ?? urpEntries.find(e => e.id === card.id);
        const parameters = readValues(entry, url.searchParams);
        body = makeEffectPrompt(entry, parameters, lang);
        state = { key, url, parameters };
      }
      checkCopy(replayPrompt(body, state, lang), key, lang, 'live');
    }
  }
  t.diagnostic(`${cards.length} effects × ${localeOptions.length} locales × card and live prompts`);
});
