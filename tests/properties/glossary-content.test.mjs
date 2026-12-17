import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
const read = path => JSON.parse(readFileSync(new URL("../../"+path,import.meta.url),"utf8").replace(/^\uFEFF/,""));
const terms=read("website/content/terms.json");
const notes=read("website/content/term-explanations.json");
const categories=read("website/content/glossary-categories.json");
const topics=read("website/content/term-topics.json");
const paths=read("website/content/glossary-paths.json");
const bySlug=new Map(terms.map(term=>[term.slug,term]));
const bilingual=(value,label)=>{
  for(const locale of ["en","zh"])assert.ok(typeof value?.[locale]==="string" && value[locale].trim().length>1,label+" / "+locale);
};

test("Each term has its own examples, instructions and project checks",()=>{
  for(const locale of ["zh","en"]){
    const seen=new Map();
    for(const term of terms){
      const guide=notes[term.slug];
      assert.ok(guide && typeof guide==="object",term.slug+" needs an individual guide");
      for(const [field,values] of Object.entries({
        use:[guide.use],principle:[guide.principle],example:[guide.example],steps:guide.steps,
        tradeoffs:[guide.tradeoffs],pitfalls:guide.pitfalls,tryIt:[term.tryIt]
      })){
        for(const value of values){
          const text=value[locale].normalize("NFKC").toLowerCase().replace(/[\p{P}\s]/gu,"");
          const key=field+" "+text;
          assert.ok(!seen.has(key),term.slug+" repeats "+field+" from "+seen.get(key)+" / "+locale);
          seen.set(key,term.slug);
        }
      }
    }
  }
});

test("Every glossary entry has a bilingual practical guide and valid classification",()=>{
  assert.equal(bySlug.size,terms.length,"duplicate term slug");
  assert.deepEqual(Object.keys(notes).sort(),[...bySlug.keys()].sort(),"orphan or missing guide");
  for(const term of terms){
    assert.match(term.slug,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(Object.hasOwn(categories,term.category),term.slug+" category");
    assert.ok(Object.hasOwn(topics,term.topic),term.slug+" topic");
    assert.ok(["foundation","intermediate","advanced"].includes(term.level),term.slug+" level");
    for(const area of term.areas??[])assert.ok(Object.hasOwn(categories,area),term.slug+" area");
    for(const field of ["title","summary","tryIt"])bilingual(term[field],term.slug+" "+field);
    for(const locale of ["en","zh"])assert.ok(Array.isArray(term.aliases?.[locale])&&term.aliases[locale].length,term.slug+" aliases "+locale);
    const guide=notes[term.slug];
    for(const field of ["use","principle","example","tradeoffs"])bilingual(guide[field],term.slug+" "+field);
    assert.ok(guide.steps?.length>=2,term.slug+" needs actionable steps");
    assert.ok(guide.pitfalls?.length>=1,term.slug+" needs a concrete pitfall");
    for(const entry of [...guide.steps,...guide.pitfalls])bilingual(entry,term.slug+" practice");
    assert.ok(guide.references?.length>=1,term.slug+" reference");
    for(const ref of guide.references){
      bilingual(ref.label,term.slug+" reference label");
      const url=new URL(ref.url);
      assert.ok(["http:","https:"].includes(url.protocol),term.slug+" unsafe reference");
      assert.ok(!url.username&&!url.password,term.slug+" reference credentials");
    }
  }
  for(const category of Object.keys(categories))
    assert.ok(terms.some(term=>term.category===category),category+" must contain a primary term");
});

test("Related concepts, prerequisites and learning paths resolve without prerequisite cycles",()=>{
  for(const term of terms)for(const key of ["related","prerequisites"]){
    const list=term[key]??[];
    assert.equal(new Set(list).size,list.length,term.slug+" duplicate "+key);
    for(const slug of list){assert.ok(bySlug.has(slug),term.slug+" -> "+slug);assert.notEqual(slug,term.slug);}
  }
  const done=new Set(),stack=new Set();
  function visit(slug){
    if(done.has(slug))return;
    assert.ok(!stack.has(slug),"prerequisite cycle at "+slug);
    stack.add(slug);
    for(const other of bySlug.get(slug).prerequisites??[])visit(other);
    stack.delete(slug);done.add(slug);
  }
  for(const slug of bySlug.keys())visit(slug);
  assert.equal(new Set(paths.map(path=>path.id)).size,paths.length,"duplicate path");
  for(const path of paths){
    bilingual(path.title,path.id+" title");bilingual(path.summary,path.id+" summary");
    assert.ok(path.terms.length>=3,path.id+" learning sequence");
    assert.equal(new Set(path.terms).size,path.terms.length,path.id+" repeats a term");
    for(const slug of path.terms)assert.ok(bySlug.has(slug),path.id+" -> "+slug);
  }
});

test("Concept demos have actual static covers; guide-only concepts are explicit",()=>{
  const concepts=["color-contrast","easing-functions","difficulty-curve","resource-sources-sinks","attack-telegraph","finite-state-machine","spring-damping","frame-budget"];
  for(const slug of concepts)assert.equal(bySlug.get(slug)?.lab,"concept",slug);
  for(const term of terms){
    if(term.lab)assert.ok(existsSync(new URL("../../website/public/term-covers/"+term.slug+".webp",import.meta.url)),term.slug+" cover");
    const linked=Boolean(term.lab||term.demos?.length||term.examples?.length);
    if(!linked)assert.equal(term.definitionOnly,true,term.slug+" needs an explicit guide-only designation");
  }
});
