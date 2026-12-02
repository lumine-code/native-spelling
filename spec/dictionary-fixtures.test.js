"use strict";

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { Spellchecker, ALWAYS_USE_HUNSPELL, getDictionaryPath } = require("../lib/spellchecker");

const directory = path.join(__dirname, "dictionaries");

function checkerFor(language) {
  const checker = new Spellchecker();
  checker.setSpellcheckerType(ALWAYS_USE_HUNSPELL);
  assert.equal(checker.setDictionary(language, directory), true, language);
  return checker;
}

describe("maintained Hunspell dictionary fixtures", () => {
  it("uses the shipped American English release as its English fixture", () => {
    for (const extension of ["aff", "dic"]) {
      const name = `en_US.${extension}`;
      assert.deepEqual(
        fs.readFileSync(path.join(directory, name)),
        fs.readFileSync(path.join(getDictionaryPath(), name)),
        name,
      );
    }

    const checker = checkerFor("en_US");
    for (const word of ["doomscrolling", "neurodiversity", "smartphones", "can’t"]) {
      assert.equal(checker.isMisspelled(word), false, word);
    }
    assert.ok(checker.getCorrectionsForMisspelling("doomscroling").includes("doomscrolling"));
  });

  for (const language of ["de_DE_frami", "de_DE"]) {
    it(`recognizes updated German vocabulary and accented compounds through ${language}`, () => {
      const checker = checkerFor(language);
      for (const word of ["Selfie", "Selfies", "Straße", "Fußgänger", "Fußgängerzone"]) {
        assert.equal(checker.isMisspelled(word), false, word);
      }
      for (const [misspelling, correction] of [
        ["Selfei", "Selfie"],
        ["Fußgängr", "Fußgänger"],
        ["möchtzn", "möchten"],
      ]) {
        assert.equal(checker.isMisspelled(misspelling), true, misspelling);
        assert.ok(
          checker.getCorrectionsForMisspelling(misspelling).includes(correction),
          misspelling,
        );
      }
    });
  }

  it("returns identical German UTF-16 ranges from the ISO and UTF-8 fixtures", async () => {
    const text = "😀 Selfies in der Fußgängerzone möchtzn";
    const start = text.indexOf("möchtzn");
    const ranges = [{ start, end: start + "möchtzn".length }];
    const legacy = checkerFor("de_DE_frami");
    const unicode = checkerFor("de_DE");

    assert.deepEqual(legacy.checkSpelling(text), ranges);
    assert.deepEqual(unicode.checkSpelling(text), ranges);
    assert.deepEqual(await legacy.checkSpellingAsync(text), ranges);
    assert.deepEqual(await unicode.checkSpellingAsync(text), ranges);
  });

  it("recognizes current French vocabulary, inflections and ligatures", () => {
    const checker = checkerFor("fr");
    for (const word of [
      "télétravailler",
      "télétravaillons",
      "influenceur",
      "influenceuse",
      "émoji",
      "émojis",
      "événement",
      "évènement",
      "cœur",
      "cœurs",
      "œuvre",
      "œuvres",
    ]) {
      assert.equal(checker.isMisspelled(word), false, word);
    }
    for (const [misspelling, correction] of [
      ["télétravaillr", "télétravailler"],
      ["influenseur", "influenceur"],
      ["coeur", "cœur"],
      ["coeurs", "cœurs"],
    ]) {
      assert.equal(checker.isMisspelled(misspelling), true, misspelling);
      assert.ok(
        checker.getCorrectionsForMisspelling(misspelling).includes(correction),
        misspelling,
      );
    }
  });

  it("checks the updated French vocabulary around surrogate pairs", async () => {
    const checker = checkerFor("fr");
    const text = "😀 nous télétravaillons avec des émojis et des coeurs";
    const start = text.indexOf("coeurs");
    const ranges = [{ start, end: start + "coeurs".length }];

    assert.deepEqual(checker.checkSpelling(text), ranges);
    assert.deepEqual(await checker.checkSpellingAsync(text), ranges);
  });
});
