// Spuštění: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { chord, guess, isCL, isTab, missingStarts, opts, parse, shape, tidy } from "../js/music.js";
import { build } from "../tools/verze.mjs";

test("řádek s akordy se pozná i s českým moll, závorkami a opakováním", () => {
  for (const l of ["Am  G/B  C", " Ami   Dmi  E7", "Fm  G  C  ( Am )", "G C (x4)", "N.C. | H7 |"])
    assert.ok(isCL(l), l);
  for (const l of ["Ahoj, tady je text", "A teď jdeme dál", "", "Dm = Em"]) assert.ok(!isCL(l), l);
});
test("tabulatura i ve sníženém ladění", () => {
  assert.ok(isTab("e|---0---2---|"));
  assert.ok(isTab("Eb||-1---1--1-|-0--|"));
  assert.ok(!isTab("Am | G | C"));
});
test("transpozice a české značení", () => {
  assert.equal(chord("Am/G", 2), "Bm/A");
  assert.equal(chord("C#m7", -1), "Cm7");
  opts.h = true;
  assert.equal(chord("B7", 0), "H7");
  assert.equal(chord("Bb", 0), "B");
  opts.h = false;
});
test("akord nad textem zůstane u svého řádku", () => {
  const r = parse("[Verse 1]\nAm      G\nzkušební řádek\n\n[Chorus]\nC\ndalší řádek");
  assert.deepEqual(
    r.map((x) => x.k),
    ["sec", "ln", "sec", "ln"],
  );
  assert.equal(r[1].c.trim(), "Am      G");
});
test("akordy v hranatých závorkách se přesunou nad text", () => {
  const r = parse(tidy("[Am]zkušební [G]řádek\ndruhý [C]řádek"));
  const l = r.find((x) => x.k === "ln");
  assert.match(l.c, /^Am\s+G/);
  assert.equal(l.t.trim(), "zkušební řádek");
});
test("jazyk, hmaty, chybějící akordy", () => {
  assert.equal(guess("když jsem byl ještě malý kluk a měl jsem tě rád, že se to stalo"), "cs");
  assert.equal(guess("when the night has come and the land is dark and you are with me"), "en");
  assert.deepEqual(shape("Ami"), shape("Am"));
  assert.ok(shape("F#m"));
  assert.equal(missingStarts("[Verse 1]\nbez akordu\nC\ns akordem\n\n[Verse 2]\nbez akordu\nG\ns akordem"), 2);
});
test("sw.js odpovídá obsahu souborů (jinak spusť node tools/verze.mjs)", () => {
  const { src, out } = build();
  assert.equal(src, out);
});
