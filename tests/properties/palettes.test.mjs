import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { collectIssues, issues, studies, stylePrompt } from "../../website/palettes/studies.ts";
import { colorFamily, indexStudy, matchesStudy, searchWords } from "../../website/palettes/filters.ts";
import { exportPalette, nearestPalettes, parseHex } from "../../website/palettes/color-tools.ts";
import editions from "../../website/palettes/editions.json" with { type: "json" };

test("Reissued palettes keep the workbench titles, poster order and game selection", () => {
  assert.deepEqual(issues.slice(-5).map(({ number, studies }) => [number, studies.map(s => s.game)]), [
    [5, ["Dead Cells", "LIMBO", "Journey", "Planet of Lana", "Ori and the Will of the Wisps"]],
    [4, ["The Long Dark", "Celeste", "Animal Crossing: New Horizons", "Frostpunk", "Alto's Adventure"]],
    [3, ["Spiritfarer", "Stardew Valley", "Sea of Stars", "DAVE THE DIVER", "DREDGE"]],
    [2, ["Hollow Knight", "Stray", "Ōkami", "Cuphead", "TUNIC"]],
    [1, ["Hades", "GRIS", "Hyper Light Drifter", "Firewatch", "Monument Valley"]],
  ]);
  assert.equal(issues.length, editions.length);
  for (const [i, issue] of issues.entries()) {
    assert.equal(issue.topic, editions[i].topic);
    assert.equal(issue.studies.length, 5);
    if (i) assert.ok(issues[i - 1].number > issue.number);
  }
});

test("A new reference issue sorts first and supports search, prompt copy and palette export", () => {
  const next = {
    number: editions[0].number + 1, topic: "如何画出晨雾里的路灯",
    studies: editions[0].studies.map(({ scenes, ...card }, i) => ({
      ...card, id: "new-" + i, reference: "https://example.org/frame-" + i + ".jpg", style: ["Paper cutout", "剪纸拼贴"],
    })),
  };
  const feed = [...editions].reverse().concat(next);
  const result = collectIssues(feed);
  assert.equal(feed.at(-1), next);
  assert.equal(result[0].topic, next.topic);
  assert.deepEqual(result[0].studies.map(s => s.id), next.studies.map(s => s.id));
  assert.deepEqual(result.slice(1), issues);
  const study = result[0].studies[0];
  const card = indexStudy(result[0], study);
  assert.ok(matchesStudy(card, { issue: String(next.number), style: "style:剪纸拼贴", colors: [], words: searchWords("晨雾") }));
  assert.equal(study.reference, next.studies[0].reference);
  assert.equal(stylePrompt(study, "zh"), stylePrompt(editions[0].studies[0], "zh"));
  assert.deepEqual(exportPalette(study, "hex").content.split("\n"), study.colors.map(([hex]) => hex));
  assert.throws(() => collectIssues([next, next]), /Invalid palette issue/);
  assert.throws(() => collectIssues([{ ...next, studies: next.studies.slice(1) }]), /Invalid palette issue/);
});

test("Style, issue, color intersection and search narrow the same card, preserving original order", () => {
  const archive = issues.filter(issue => issue.number <= 4);
  const find = ({ issue = "", style = "", colors = [], q = "" }) =>
    archive.flatMap(group => group.studies.filter(study =>
      matchesStudy(indexStudy(group, study), { issue, style, colors, words: searchWords(q) })
    ).map(s => s.game));
  assert.deepEqual(find({ style: "pixel" }), ["Stardew Valley", "DAVE THE DIVER"]);
  assert.deepEqual(find({ colors: ["orange", "blue"] }), ["The Long Dark", "Frostpunk", "DREDGE"]);
  assert.deepEqual(find({ issue: "3", colors: ["green", "orange"], style: "pixel", q: "暖色 #502C20" }), ["Stardew Valley"]);
  assert.deepEqual(find({ issue: "3", style: "pixel", colors: ["blue", "orange"] }), []);
  assert.deepEqual(find({ issue: "4", style: "3d" }), ["Animal Crossing: New Horizons"]);
  assert.deepEqual(find({ style: "painted", q: "okami" }), ["Ōkami"]);
  assert.deepEqual(find({ q: "第01期 指路" }), ["Hades", "GRIS", "Hyper Light Drifter", "Firewatch", "Monument Valley"]);
  assert.equal(find({ q: "游戏配色 02｜留一点暖色" }).length, 5);
  assert.equal(find({ q: "游戏配色 02｜只看配色，能认出主角吗" }).length, 5);
  assert.deepEqual(find({ q: "okami" }), ["Ōkami"]);
});

test("Color families work from the HEX values including dark, near-white and neutral swatches", () => {
  assert.deepEqual(["#FF0000", "#FF9600", "#FFFF00", "#00ff00", "#00FFFF", "#0000FF", "#9933DD", "#FF5599"]
    .map(colorFamily), ["red", "orange", "yellow", "green", "cyan", "blue", "purple", "pink"]);
  assert.deepEqual(["#000000", "#100B08", "#808080", "#E2F1F3", "#FFFFFF", "#132631"]
    .map(colorFamily), ["black", "black", "gray", "white", "white", "blue"]);
});

test("HEX search accepts RGB and RRGGBB with an optional hash and rejects malformed colors", () => {
  for (const value of ["  #aBc ", "abc", "AABBcc", "#aabbcc"]) assert.equal(parseHex(value), "#AABBCC");
  for (const value of ["", "#", "##fff", "1234", "12345678", "0xFF00FF", "#abcxyz", "blue", "a b c"]) {
    assert.equal(parseHex(value), undefined, value);
  }
});

test("Nearest-color results rank games by their closest swatch and only use the filtered cards", () => {
  const cards = issues.filter(i => i.number <= 4).flatMap(issue => issue.studies.map(study => ({ study })));
  const order = cards.slice();
  const result = nearestPalettes(cards, "#DACB70");
  assert.deepEqual(result.map(({card, swatch}) => [card.study.game, card.study.colors[swatch][0]]), [
    ["The Long Dark", "#DACB70"], ["Ōkami", "#F5B949"], ["GRIS", "#F5C120"],
    ["TUNIC", "#EFDE74"], ["Spiritfarer", "#FFD27A"],
  ]);
  assert.equal(result[0].distance, 0);
  assert.deepEqual(cards, order);
  assert.deepEqual(nearestPalettes([], "#001122"), []);
  const filtered = cards.slice(-2);
  assert.deepEqual(nearestPalettes(filtered, "#DACB70").map(hit => hit.card), filtered);
  const tie = [{ study: studies[0], id: 1 }, { study: studies[0], id: 2 }];
  assert.deepEqual(nearestPalettes(tie, "#FFFFFF").map(hit => hit.card.id), [1, 2]);
});

test("Every swatch is searchable and every export preserves its RGB channels and position", () => {
  const files = new Set();
  for (const study of studies) {
    const colors = study.colors.map(([hex]) => hex);
    for (const [index, hex] of colors.entries()) {
      const [match] = nearestPalettes([{ study }], hex);
      assert.equal(match.swatch, index);
      assert.equal(match.distance, 0);
    }
    const hex = exportPalette(study, "hex");
    const css = exportPalette(study, "css");
    const unity = exportPalette(study, "unity");
    assert.deepEqual(hex.content.split("\n"), colors);
    assert.deepEqual([...css.content.matchAll(/--[\w-]+-(\d): (#[A-F0-9]{6});/g)].map(([,n,code]) => [Number(n),code]),
      colors.map((code, i) => [i + 1, code]));
    assert.equal(unity.content.match(/public static class (\w+)/)[1] + ".cs", unity.filename);
    const values = [...unity.content.matchAll(/new Color32\((\d+), (\d+), (\d+), 255\)/g)];
    assert.deepEqual(values.map(row => "#" + row.slice(1).map(n => Number(n).toString(16).padStart(2,"0")).join("").toUpperCase()), colors);
    for (const file of [hex, css, unity]) {
      assert.match(file.filename, /^[\w-]+\.(txt|css|cs)$/);
      assert.ok(!files.has(file.filename), file.filename);
      files.add(file.filename);
    }
  }
});

test("Each workbench issue appears once, newest first, with five bilingual studies and no private copy", () => {
  const games = new Set();
  for (const card of studies) {
    const game = card.game.toLowerCase();
    assert.ok(!games.has(game), game);
    games.add(game);
  }
  let offset = 0;
  let previous = Infinity;
  for (const issue of editions) {
    assert.ok(Number.isInteger(issue.number) && issue.number < previous);
    previous = issue.number;
    assert.equal(issue.studies.length, 5);
    assert.deepEqual(Object.keys(issue).sort(), ["number", "studies", "topic"]);
    for (const row of issue.studies) {
      const card = studies[offset++];
      assert.equal(card.id, row.id);
      if (issue.number <= 7) {
        assert.ok(card.reference && card.referenceKind, card.game);
        assert.ok(card.heroFocus, card.game);
      }
      assert.ok(card.tags.includes(issue.topic));
      assert.equal(card.colors.length, 4);
      if (card.reference !== undefined) {
        assert.equal(new URL(card.reference).protocol, "https:");
        assert.ok(!("scenes" in row));
        assert.ok(!("points" in row));
        if (card.referenceKind !== undefined) {
          assert.ok(["key_art", "cover", "gameplay"].includes(card.referenceKind), card.game);
          assert.equal(card.heroFocus.length, 2);
          assert.ok(card.heroFocus.every(x => Number.isFinite(x) && x >= 0 && x <= 100));
        }
      } else {
        assert.equal(card.scenes.length, 3);
      }
      for (const pair of [card.subject, card.style, card.note, card.prompt, ...(card.scenes ?? [])]) {
        assert.equal(pair.length, 2);
        assert.ok(pair.every(text => text.trim()));
      }
      assert.equal(new URL(card.source).protocol, "https:");
      for (const key of ["paper", "ink", "accent"]) assert.match(card.edition[key], /^#[0-9a-f]{6}$/i);
      for (const key of ["art_prompt", "copy", "x", "xhs", "cuts", "folder", "media"]) assert.ok(!(key in row));
    }
  }
});

test("Each issue uses five different card designs with an available ornament and swatch style", () => {
  const frames = readFileSync(new URL("../../website/palettes/frames.svg", import.meta.url), "utf8");
  const css = readFileSync(new URL("../../website/palettes/frames.css", import.meta.url), "utf8");
  const motifs = new Set([...frames.matchAll(/<symbol id="pf-([a-z]+)"/g)].map(m => m[1]));
  for (const issue of issues) {
    assert.equal(new Set(issue.studies.map(s => s.frame)).size, 5, issue.topic);
    for (const card of issue.studies) assert.ok(motifs.has(card.frame), card.game);
  }
  for (const motif of motifs) assert.ok(css.includes("[data-frame=" + motif + "]"), motif);
});

test("Palette prompts use every displayed swatch exactly once in both languages", () => {
  for (const study of studies) {
    const expected = study.colors.map(([hex]) => hex).sort();
    for (const language of ["en", "zh"]) {
      const prompt = stylePrompt(study, language);
      assert.deepEqual(prompt.match(/#[0-9A-F]{6}/g)?.sort(), expected, study.id + " " + language);
      assert.doesNotMatch(prompt, /[{}]/, study.id);
    }
  }
});

test("Each detail links to a real area of the source image, and its labels and genres can be searched", () => {
  for (const issue of issues) {
    for (const study of issue.studies) {
      assert.ok(study.reference, study.game);
      assert.ok(study.details, study.game);
      assert.equal(study.details.length, 2);
      assert.equal(study.genres.length, 3);
      const entry = indexStudy(issue, study);
      for (const { box: [x, y, w, h] } of study.details) {
        assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 100 && y + h <= 100, study.game);
      }
      for (const pair of [...study.genres, ...study.details.map(d => d.label)]) {
        assert.equal(pair.length, 2);
        for (const text of pair) {
          assert.ok(text.trim());
          assert.ok(matchesStudy(entry, { issue: "", style: "", colors: [], words: searchWords(text) }), text);
        }
      }
    }
  }
});

test("Every palette has its own cover and legacy cards retain their scene images and panorama", () => {
  const ids = new Set();
  for (const { id, reference } of studies) {
    assert.ok(!ids.has(id), "Duplicate palette " + id);
    ids.add(id);
    for (const suffix of reference ? [""] : ["", "-1", "-2", "-3", "-wide"]) {
      const url = new URL("../../website/public/game-palettes/" + id + suffix + ".webp", import.meta.url);
      const data = readFileSync(url);
      assert.equal(data.toString("ascii", 8, 12), "WEBP", url.href);
      assert.equal(data.readUInt32LE(4) + 8, data.length, url.href);
    }
  }
});
