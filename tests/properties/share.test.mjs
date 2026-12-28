import { mergePreviewDefaults, setSavedPreviewDefaults } from "../../website/catalog/preview-default-state.ts";
import assert from 'node:assert/strict';
import { previewLink, restoreChoice } from '../../website/unity/preview-link.ts';
import { property } from './property.mjs';

function scene(zh, config) {
  function field(label, integer) {
    return { label, min: -2, max: 8, value: 0, integer,
      set(v) { this.value = v; } };
  }
  const exposure = field(zh ? '强度' : 'Strength', false);
  const material = field('_Detail · ' + (zh ? '细节' : 'Detail'), true);
  return {
    exposure, material, parameters: new Map([[zh ? '相机效果' : 'Camera effect',[exposure]],['Surface',[material]]]),
    manualEdit() {}, pause() {}, restoreCamera(v) { this.camera = v; },
    cameraState() { return this.camera; }, playable: true, pausedTime: () => config.t,
  };
}

property('Unity shares survive a fresh locale, repeated edits, invalid fields and stale URL state', rng => ({
  zh: rng.bool(), t: rng.int(0,8000)/1000, camera: Array.from({length:6},()=>rng.int(-120,120)/10).join(','),
  edits: Array.from({length:rng.int(2,15)},(_,i)=>[i % 2 === 0 ? 'camera' : 'material',rng.int(-109,209)/10]),
  wrong: rng.shuffle(['false','null','{"field":"oops"}','[1]', '["Surface","_Detail",null]','{','["Missing","_",23]']),
}), cfg => {
  const input = new URLSearchParams({camera:cfg.camera,t:String(cfg.t)});
  const expected = {camera:0,material:0};
  for (const [i,[key,value]] of cfg.edits.entries()) {
    const camera = key === 'camera';
    input.append('edit', JSON.stringify(camera ? ['Camera effect','0',value] : ['Surface','_Detail',value]));
    input.append('edit', cfg.wrong[i % cfg.wrong.length]);
    const clamped = Math.max(-2,Math.min(8,value));
    expected[key] = camera ? clamped : Math.round(clamped);
  }
  const original = scene(cfg.zh,cfg), fresh = scene(!cfg.zh,cfg);
  const dest = new URL('https://example.test/effects/?case=saved&lang=en&tag=a&tag=b&edit=stale&output=stale&material=old&contextMaterial=old');
  const previous = Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{ configurable:true, value:{getElementById:()=>null} });
  try {
    const edits = previewLink(original,input);
    assert.equal(original.exposure.value,expected.camera);
    assert.equal(original.material.value,expected.material);
    edits.write(dest);
    assert.deepEqual(dest.searchParams.getAll('tag'),['a','b']);
    assert.equal(dest.searchParams.get('case'),'saved');
    assert.equal(dest.searchParams.get('t'),String(cfg.t));
    for (const key of ['output','material','contextMaterial']) assert.equal(dest.searchParams.has(key),false);
    assert.equal(dest.searchParams.getAll('edit').length,2);
    const restored = previewLink(fresh,dest.searchParams);
    assert.equal(fresh.camera,cfg.camera);
    assert.equal(fresh.exposure.value,original.exposure.value);
    // JSON encodes signed zero as 0. Both values select the same material setting.
    assert.ok(fresh.material.value === original.material.value);
    restored.edited(fresh.material,false);
    const result = restored.write(dest);
    assert.equal(result.searchParams.getAll('edit').length,1);
    const picker = {options:[{value:'default'},{value:cfg.zh ? '相机效果' : 'Camera effect'}],value:'default'};
    restoreChoice(picker,'Camera effect');
    assert.equal(picker.value,picker.options[1].value);
    restoreChoice(picker,'an absent material');
    assert.equal(picker.value,picker.options[1].value);
  } finally {
    if (previous) Object.defineProperty(globalThis,'document',previous);
    else delete globalThis.document;
  }
});

property('Bloom keeps the original mobile sliders and shares only the active algorithm', rng => ({
  zh: rng.bool(), strength: rng.int(1,200)/100, standard: rng.int(1,200)/100,
}), cfg => {
  const view = scene(cfg.zh, {t:null});
  const standard = cfg.zh ? '相机效果' : 'Camera effect';
  const mobile = scene(!cfg.zh, {t:null}).exposure;
  view.parameters.set('Mobile Bloom', [mobile]);
  view.surfacePresets = { current:{group:'Mobile Bloom'} };
  const url = new URL('https://example.test/effects/?studio.surfacePreset=mobile');
  url.searchParams.append('edit',JSON.stringify(['Camera effect','0',cfg.strength]));
  const previous = Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{getElementById:()=>null}});
  try {
    const state = previewLink(view,url.searchParams);
    assert.equal(mobile.value,cfg.strength);
    assert.equal(view.exposure.value,0);
    view.exposure.set(cfg.standard);
    state.edited(view.exposure);
    state.write(url);
    assert.deepEqual(url.searchParams.getAll('edit'),[JSON.stringify(['Mobile Bloom','0',cfg.strength])]);
    view.surfacePresets.current.group=standard;
    url.searchParams.delete('studio.surfacePreset');
    state.write(url);
    assert.deepEqual(url.searchParams.getAll('edit'),[JSON.stringify(['Camera effect','0',cfg.standard])]);
  } finally {
    if (previous) Object.defineProperty(globalThis,'document',previous);
    else delete globalThis.document;
  }
});

property('Pool controls in old and new links survive a change of site language', rng => ({
  zh: rng.bool(), ripple: rng.int(1,149)/100, absorption: rng.int(1,199)/100,
}), cfg => {
  function pool(zh) {
    const view = scene(zh, {t: 0});
    view.parameters = new Map([[zh ? '水体质感' : 'Water appearance', [
      {...view.exposure, label: zh ? '基础细波强度' : 'Surface ripple strength'},
      {...view.exposure, label: zh ? '水色吸收' : 'Water absorption'},
    ]]]);
    return view;
  }
  const input = new URLSearchParams();
  input.append('edit', JSON.stringify(['水体质感', '基础细波强度', cfg.ripple]));
  input.append('edit', JSON.stringify(['Water appearance', 'Water absorption', cfg.absorption]));
  const original = pool(cfg.zh), fresh = pool(!cfg.zh);
  const previous = Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true, value:{getElementById:()=>null}});
  try {
    const url = previewLink(original,input).write(new URL('https://example.test/'));
    previewLink(fresh,url.searchParams);
    assert.deepEqual([...fresh.parameters.values()][0].map(f=>f.value),[cfg.ripple,cfg.absorption]);
  } finally {
    if (previous) Object.defineProperty(globalThis,'document',previous);
    else delete globalThis.document;
  }
});


property('Legacy foam settings and new defaults resolve to one canonical control', rng => ({
  zh: rng.bool(), value: rng.int(1,99)/100, fallback: rng.int(1,99)/100,
}), cfg => {
  const group = cfg.zh ? '水体质感' : 'Water appearance';
  const oldKey = cfg.zh ? '泡沫破碎程度' : 'Foam breakup';
  const input = new URLSearchParams();
  input.append('edit', JSON.stringify([group,oldKey,cfg.value]));
  const defaults = [['edit',JSON.stringify(['Water appearance','Foam noise cutoff',cfg.fallback])]];
  mergePreviewDefaults(input,defaults);
  assert.equal(input.getAll('edit').length,1);
  const view = scene(cfg.zh,{t:0});
  const field = {...view.exposure,label:'Foam noise cutoff',min:0,max:1,value:.799};
  view.parameters = new Map([[group,[field]]]);
  setSavedPreviewDefaults(defaults);
  try {
    const link=previewLink(view,input);
    assert.equal(field.value,cfg.value);
    assert.equal(link.defaults.get(field),cfg.fallback);
  } finally { setSavedPreviewDefaults(null); }
});

property('Energy layer edits survive old localized links, saved defaults and a language change', rng => ({
  zh: rng.bool(), core: rng.int(0,1), shell: rng.int(0,1),
}), cfg => {
  function orb(zh) {
    const view = scene(zh, {t: 1.28});
    view.parameters = new Map([[zh ? '能量分层' : 'Energy layers', [
      {...view.exposure, label: zh ? '能量球内核' : 'Plasma core'},
      {...view.exposure, label: zh ? '流动外壳' : 'Outer shell'},
    ]]]);
    return view;
  }
  const input = new URLSearchParams();
  input.append('edit', JSON.stringify(['能量分层','能量球内核',cfg.core]));
  input.append('edit', JSON.stringify(['能量分层','流动外壳',cfg.shell]));
  mergePreviewDefaults(input,[['edit',JSON.stringify(['Energy layers','Outer shell',1-cfg.shell])]]);
  assert.equal(input.getAll('edit').length,2);
  const previous = Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true, value:{getElementById:()=>null}});
  try {
    const url = previewLink(orb(cfg.zh),input).write(new URL('https://example.test/'));
    assert.deepEqual(url.searchParams.getAll('edit').map(value => JSON.parse(value)), [
      ['Energy layers','Plasma core',cfg.core], ['Energy layers','Outer shell',cfg.shell],
    ]);
    const fresh = orb(!cfg.zh);
    previewLink(fresh,url.searchParams);
    assert.deepEqual([...fresh.parameters.values()][0].map(f=>f.value),[cfg.core,cfg.shell]);
  } finally {
    if (previous) Object.defineProperty(globalThis,'document',previous);
    else delete globalThis.document;
  }
});

property('A paused page saves the displayed angle without turning playback into an override', rng => ({
  angle: rng.int(0,1800)/10, t: rng.int(0,1000)/10,
}), cfg => {
  const view = scene(false,cfg);
  const pose = {...view.exposure, label:'_Angle · Page angle', value:cfg.angle, min:0, max:180};
  view.pausedPose = pose;
  view.parameters = new Map([['Book',[pose,view.material]]]);
  const link = previewLink(view,new URLSearchParams());
  const previous = Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true, value:{getElementById:()=>null}});
  try {
    const url = link.write(new URL('https://example.test/'));
    assert.deepEqual(url.searchParams.getAll('edit'),[JSON.stringify(['Book','_Angle',cfg.angle])]);
    assert.equal(link.has(pose),false);
    view.pausedTime = () => null;
    link.write(url);
    assert.equal(url.searchParams.has('edit'),false);
    assert.equal(url.searchParams.has('t'),false);
  } finally {
    if (previous) Object.defineProperty(globalThis,'document',previous);
    else delete globalThis.document;
  }
});
