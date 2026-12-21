import assert from 'node:assert/strict';
import { after } from 'node:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, win32 } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { createServer } from 'vite';
import { property } from './property.mjs';

const vite = await createServer({
  configFile: false, logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { makeInkPrompt } = await vite.ssrLoadModule('/website/ink-prompt.ts');
const { briefHeadings, makeRecipePrompt } = await vite.ssrLoadModule('/website/catalog/effect-brief.ts');
const { archive } = await vite.ssrLoadModule('/vite.config.js');
const templates = Object.fromEntries(await Promise.all(['en','zh'].map(async lang =>
  [lang, (await readFile('skills/ink-slash/prompts/' + lang + '.md', 'utf8')).replace(/\r\n?/g,'\n')]
)));

const { urpEntries } = await vite.ssrLoadModule('/website/urp/catalog.ts');
const { makeStudyPrompt } = await vite.ssrLoadModule('/website/unity/effect-brief.ts');
const archiveIndex = JSON.parse(await readFile('website/public/unity-index.json','utf8'));
const programs = new Map(archiveIndex.programs.map(p=>[p.id,p]));

const guide = await readFile('docs/unity-studies.md','utf8');
const exportDocs = await readFile('tools/unity-assets/README.md','utf8');
const indexSource = guide.match(/^python tools\/unity-index\.py (\S+)/m)?.[1];
const exportSources = [...exportDocs.matchAll(/^.*?export\.ps1\s+-Source\s+'([^']+)'/gm)].map(m=>m[1]);
after(() => vite.close());

property('abc3fa5 / 9046108 | ink instructions survive line-ending changes and preserve live settings', rng => ({
  lang: rng.pick(['en','zh']), combo: rng.bool(),
  settings: { radius: rng.int(100,350)/100, speed: rng.int(20,200)/100,
    color: '#' + rng.int(0,0xffffff).toString(16).padStart(6,'0'), dry: rng.int(0,100)/100,
    count: rng.pick([0,1,30,64,120,160]) },
  separators: rng.shuffle(['\r\n','\n']), extras: rng.shuffle(['Bloom 0.63','曝光 +1','AA 8x']).slice(0,rng.int(0,3)),
}), ({lang, combo, settings, separators, extras}) => {
  const lf = templates[lang];
  const oracle = makeInkPrompt(lf,lang,settings,combo,extras);
  let index = 0;
  for (const template of [lf.replaceAll('\n','\r\n'), lf.replaceAll('\n','\r'), lf.replace(/\n/g,() => separators[index++ % separators.length])]) {
    const prompt = makeInkPrompt(template,lang,settings,combo,extras);
    assert.equal(prompt,oracle);
    assert.deepEqual([...prompt.matchAll(/^## (.+)$/gm)].map(x=>x[1]),briefHeadings[lang]);
    assert.equal(prompt.includes(lang === 'en' ? '0.25, 0.56 and 2.04' : '0.25、0.56、2.04'),combo);
    assert.ok(prompt.includes(settings.color));
    assert.ok(prompt.includes(lang === 'en' ? settings.count + ' droplets' : settings.count + ' 个墨滴'));
    for (const extra of extras) assert.ok(prompt.includes(extra));
    assert.doesNotMatch(prompt,/\{\{|\bNaN\b|\bundefined\b/);
  }
});

property('a6549a0 | prompts describe current Unity and URP settings without external dependencies', rng => ({
  lang: rng.pick(['zh','en']), urp: rng.int(0,urpEntries.length-1), program: rng.int(0,archiveIndex.programs.length-1),
  level: rng.pick([0,1,rng.int(1,98)/100]),
}), ({lang,urp,program,level}) => {
  const item = archiveIndex.programs[program];
  // Standalone materials group their uniforms by program name in the viewer.
  const speed = item.properties.find(p => /^_speed$/i.test(p.key));
  const label = speed?.key ?? '_Strength';
  const view = { parameters: new Map([[speed ? item.name : 'Runtime controls',[{label,value:level}]]]) };
  const unity = makeStudyPrompt(item,undefined,programs,lang,view);
  const recipe = makeRecipePrompt(urpEntries[urp],{strength:level},lang);
  for (const prompt of [unity,recipe]) {
    assert.deepEqual([...prompt.matchAll(/^## (.+)$/gm)].map(m=>m[1]),briefHeadings[lang]);
    assert.doesNotMatch(prompt,/https?:\/\/|(?:Assets|Packages)[\\/]|[A-Z]:[\\/]|\b[a-f0-9]{32}\b|\{\{[\w -]+\}\}|\b(?:undefined|null|NaN)\b/i);
  }
  assert.ok(unity.includes(label + '=' + level), item.name + ' prompt omitted the live uniform ' + label);
  assert.ok(recipe.includes('(strength) = ' + level), 'URP prompt omitted the live control');
});

property('13f32f6 / a6549a0 | the same Skill produces identical, standalone ZIPs across checkouts', rng => ({
  lines: ['// ' + rng.int(0,99999), '// 中文', 'export const level = ' + rng.int(0,20), ''],
  level: rng.int(0,8), bytes: [13,10,0,255,...Array.from({length:rng.int(1,48)},()=>rng.int(0,255))],
  eolFirst: rng.bool(), reverse: rng.bool(),
}), async ({lines,level,bytes,eolFirst,reverse}) => {
  const temp = await mkdtemp(join(tmpdir(),'gamedev-skill-'));
  const id = 'portable-demo';
  try {
    const build = async (variant, crlf, reverseOrder) => {
      const folder = join(temp,variant);
      const source = join(folder,id);
      const eol = crlf ? '\r\n' : '\n';
      const files = [
        ['entry.json',JSON.stringify({slug:id,controls:[{key:'level',default:level}]},null,2).replaceAll('\n',eol)],
        ['SKILL.md',lines.join(eol)], ['src/示例.ts',lines.join(eol)],
        ['prompts/en.md','level {{level}}' + eol], ['prompts/zh.md','数值 {{level}}' + eol],
        ['assets/texture.bin',Buffer.from(bytes)], ['src/dist/junk.ts','generated'],
        ['examples/main.ts',"import '../../../website/ui/standalone-parameters.ts'" + eol],
      ];
      for (const [file,content] of reverseOrder ? files.reverse() : files) {
        const path = join(source,file);
        await mkdir(join(path,'..'),{recursive:true});
        await writeFile(path,content);
      }
      return archive(id,folder);
    };
    const first = await build('a',eolFirst,reverse);
    const other = await build('b',!eolFirst,!reverse);
    assert.deepEqual(first,other);
    const files = unzipSync(first);
    assert.deepEqual([...files[id+'/assets/texture.bin']],bytes);
    assert.equal(strFromU8(files[id+'/src/示例.ts']),lines.join('\n'));
    assert.equal(strFromU8(files[id+'/prompts/en.md']),'level ' + level + '\n');
    assert.equal(strFromU8(files[id+'/prompts/zh.md']),'数值 ' + level + '\n');
    assert.ok(!Object.keys(files).some(k=>k.includes('/dist/') || !k.startsWith(id+'/')));
    assert.match(strFromU8(files[id+'/examples/main.ts']),/['"]\.\/standalone-parameters\.ts['"]/);
    assert.ok(files[id+'/examples/standalone-parameters.ts']?.length);
  } finally { await rm(temp,{recursive:true,force:true}); }
}, {runs:18});

property('4ef9e75 | documented Unity inputs resolve to the sibling project from any checkout', rng => ({
  drive: rng.pick(['C','D','E','I','Z']), owner: rng.pick(['工作区','Repo With Spaces','projects']),
  nested: 'checkout-' + rng.int(0,100000),
}), ({drive,owner,nested}) => {
  const parent = win32.join(drive + ':\\',owner,nested);
  assert.ok(indexSource && exportSources.length >= 2,'rebuild and export examples must specify a source');
  for (const source of [indexSource,...exportSources]) {
    assert.equal(win32.resolve(parent,'GameDev-AI',source),win32.join(parent,'LearnUnityShader'));
  }
});
