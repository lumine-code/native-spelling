"use strict";

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const { Spellchecker, ALWAYS_USE_SYSTEM } = require("../lib/spellchecker");

// The system service exists on Windows and macOS; Linux has Hunspell only.
const hasSystemService = process.platform === "win32" || process.platform === "darwin";

describe("setDictionary with no language", { skip: !hasSystemService }, () => {
  it("selects a system default rather than failing", () => {
    const checker = new Spellchecker();
    checker.setSpellcheckerType(ALWAYS_USE_SYSTEM);

    // An empty language means "whatever the system is set to". Both platforms
    // that have a system service honour it.
    assert.equal(checker.setDictionary("", ""), true);
    assert.equal(checker.isMisspelled("mispelled"), true);
    assert.equal(checker.isMisspelled("misspelled"), false);
  });

  it("still rejects a language the system does not have", () => {
    const checker = new Spellchecker();
    checker.setSpellcheckerType(ALWAYS_USE_SYSTEM);

    assert.equal(checker.setDictionary("zz-ZZ", ""), false);
  });
});

// macOS provides this dictionary with its system service. Windows coverage
// uses its installed default language and the portable Hunspell French fixture.
describe("macOS French Unicode corrections", { skip: process.platform !== "darwin" }, () => {
  it("returns valid Unicode alternatives for an already-correct French word", () => {
    const checker = new Spellchecker();
    checker.setSpellcheckerType(ALWAYS_USE_SYSTEM);
    assert.equal(checker.setDictionary("fr", ""), true);
    assert.equal(checker.isMisspelled("Française"), false);

    // The system owns the alternatives and can change them with an OS update.
    // Validate Unicode and dictionary membership rather than its current list.
    const corrections = checker.getCorrectionsForMisspelling("Française");
    assert.equal(Array.isArray(corrections), true);
    assert.ok(corrections.length > 0);
    for (const correction of corrections) {
      assert.equal(typeof correction, "string");
      assert.ok(correction.length > 0);
      assert.equal(Buffer.from(correction, "utf8").toString("utf8"), correction);
      assert.ok(!correction.includes("\ufffd"));
    }
    assert.equal(
      corrections.some(
        (correction) => /\P{ASCII}/u.test(correction) && !checker.isMisspelled(correction),
      ),
      true,
    );
  });

  it("corrects the Unicode French misspelling through the system service", () => {
    const checker = new Spellchecker();
    checker.setSpellcheckerType(ALWAYS_USE_SYSTEM);
    assert.equal(checker.setDictionary("fr", ""), true);
    assert.equal(checker.getCorrectionsForMisspelling("Françoize")[0], "Françoise");
  });
});
