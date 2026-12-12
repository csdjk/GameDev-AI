import assert from "node:assert/strict";
import test from "node:test";
import { property } from "./property.mjs";
import { glossaryBatch, glossaryLevels, matchesCategory, readGlossaryState, writeGlossaryState } from "../../website/catalog/glossary-model.ts";

const categories = ["visuals","rendering","game-feel","ui-ux"];
const topics = ["material","rendering","ui-layout","systems"];
const paths = ["responsive-controls","readable-ui"];
const read = params => readGlossaryState(params,categories,topics,paths);

property("Glossary URLs accept only known facets and always bound pagination", rng => ({
  category:rng.pick([...categories,"unknown","__proto__",""]), topic:rng.pick([...topics,"constructor",""]),
  level:rng.pick([...Object.keys(glossaryLevels),"expert",""]), path:rng.pick([...paths,"missing",""]),
  shown:rng.pick(["NaN","Infinity","-Infinity","0","-1","0.1","1e100","24","25",String(rng.int(1,5000))]),
  demo:rng.pick(["0","1","true","false",""]),
}), row => {
  const state=read(new URLSearchParams({...row,lab:row.demo}));
  assert.ok(!state.category || categories.includes(state.category));
  assert.ok(!state.topic || topics.includes(state.topic));
  assert.ok(!state.level || Object.hasOwn(glossaryLevels,state.level));
  assert.ok(!state.path || paths.includes(state.path));
  assert.equal(state.demo,row.demo==="1");
  assert.ok(Number.isSafeInteger(state.shown) && state.shown>=glossaryBatch && state.shown<=3000);
  assert.equal(state.shown%glossaryBatch,0);
});

property("Glossary filter round trips preserve unrelated URL state without mutating the source", rng => ({
  category:rng.pick(["",...categories]),topic:rng.pick(["",...topics]),
  level:rng.pick(["",...Object.keys(glossaryLevels)]),path:rng.pick(["",...paths]),
  query:rng.pick(["法线", "  UI 对比度  ","x & y / + # ?", "naïve éclair", ""]),demo:rng.bool(),
  shown:glossaryBatch*rng.int(1,125),locale:rng.pick(["zh","en","ja","pt-BR","de"]),
}), ({locale,...state}) => {
  const url=new URL("https://example.test/GameDev-AI/terms/?lang="+locale+"&custom=kept&tag=one&tag=two#section");
  const original=url.href;
  const saved=writeGlossaryState(url,state);
  assert.equal(url.href,original);
  assert.equal(saved.searchParams.get("lang"),locale);
  assert.equal(saved.searchParams.get("custom"),"kept");
  assert.deepEqual(saved.searchParams.getAll("tag"),["one","two"]);
  assert.equal(saved.hash,"#section");
  assert.deepEqual(read(saved.searchParams),{...state,query:state.query.trim()});
  assert.equal(writeGlossaryState(saved,read(saved.searchParams)).href,saved.href);
  if(state.shown===glossaryBatch)assert.equal(saved.searchParams.has("shown"),false);
});

property("A cross-disciplinary term appears in primary and secondary categories only", rng => ({
  primary:rng.pick(categories),areas:rng.shuffle(categories).slice(0,rng.int(0,4)),
}), ({primary,areas}) => {
  const term={category:primary,topic:"material",areas};
  assert.equal(matchesCategory(term,""),true);
  for(const category of [...categories,"missing"])
    assert.equal(matchesCategory(term,category),category===primary||areas.includes(category));
});

test("Legacy topic URLs stay valid and unknown parameters do not acquire prototype values",()=>{
  for(const topic of ["material","rendering","systems"])assert.equal(read(new URLSearchParams({topic})).topic,topic);
  assert.equal(read(new URLSearchParams({level:"toString",category:"__proto__",path:"constructor"})).level,"");
  assert.equal(matchesCategory({topic:"interaction"},"game-feel"),true);
  assert.equal(read(new URLSearchParams()).shown,24);
});
