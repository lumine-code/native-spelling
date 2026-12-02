"use strict";

const assert = require("node:assert/strict");
const { beforeEach, describe, it } = require("node:test");
const { Spellchecker, ALWAYS_USE_HUNSPELL, getDictionaryPath } = require("../lib/spellchecker");

describe("bundled en_US dictionary", () => {
  let checker;

  beforeEach(() => {
    checker = new Spellchecker();
    checker.setSpellcheckerType(ALWAYS_USE_HUNSPELL);
    assert.equal(checker.setDictionary("en_US", getDictionaryPath()), true);
  });

  it("recognizes modern vocabulary and the affixes shipped with it", () => {
    for (const word of [
      "smartphone",
      "smartphones",
      "codebase",
      "codebases",
      "tokenize",
      "tokenization",
      "doomscrolling",
      "neurodiversity",
      "staycation",
      "ChatGPT",
      "LLM",
    ]) {
      assert.equal(checker.isMisspelled(word), false, word);
    }
  });

  it("uses the current place name and still recognizes ordinary American spellings", () => {
    for (const word of ["Kyiv", "color", "organize", "yogurt", "peddler", "ax", "axe"]) {
      assert.equal(checker.isMisspelled(word), false, word);
    }
    assert.equal(checker.isMisspelled("Kiev"), true);
  });

  it("keeps the standard American dictionary's spelling choices", () => {
    for (const word of ["colour", "organise", "yoghurt", "yogourt", "pedlar"]) {
      assert.equal(checker.isMisspelled(word), true, word);
    }
  });

  it("suggests newly included words for their misspellings", () => {
    for (const [misspelling, correction] of [
      ["smartphne", "smartphone"],
      ["codebse", "codebase"],
      ["toknization", "tokenization"],
      ["doomscroling", "doomscrolling"],
      ["Kyvi", "Kyiv"],
    ]) {
      assert.equal(checker.isMisspelled(misspelling), true, misspelling);
      assert.ok(
        checker.getCorrectionsForMisspelling(misspelling).includes(correction),
        misspelling,
      );
    }
  });

  it("accepts ASCII and Unicode apostrophes with the UTF-8 affix rules", () => {
    for (const word of ["can't", "can’t", "developer's", "developer’s"]) {
      assert.equal(checker.isMisspelled(word), false, word);
    }
  });

  it("checks the refreshed vocabulary and returns UTF-16 ranges around Unicode", async () => {
    const text = "😀 can’t tokenize the codebse on smartphones";
    const start = text.indexOf("codebse");
    const ranges = [{ start, end: start + "codebse".length }];

    assert.deepEqual(checker.checkSpelling(text), ranges);
    assert.deepEqual(await checker.checkSpellingAsync(text), ranges);
  });
});
