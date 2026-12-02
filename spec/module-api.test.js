const assert = require("node:assert/strict");
const { afterEach, beforeEach, describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const modulePath = require.resolve("../lib/spellchecker");
const dictionaryDirectory = path.join(__dirname, "dictionaries");

function loadFreshSpellchecker() {
  delete require.cache[modulePath];
  return require(modulePath);
}

describe("the module-level spellchecker", () => {
  let spellchecker;

  beforeEach(() => {
    spellchecker = loadFreshSpellchecker();
  });

  afterEach(() => {
    delete require.cache[modulePath];
  });

  it("lazily constructs itself on first use", () => {
    assert.equal(typeof spellchecker.isMisspelled("cheese"), "boolean");
  });

  it("reuses the same instance across calls", () => {
    if (process.platform === "win32") return;

    assert.equal(spellchecker.setDictionary("en_US", dictionaryDirectory), true);
    assert.equal(spellchecker.isMisspelled("wwoorrdd"), true);

    spellchecker.add("wwoorrdd");
    assert.equal(spellchecker.isMisspelled("wwoorrdd"), false);

    spellchecker.remove("wwoorrdd");
    assert.equal(spellchecker.isMisspelled("wwoorrdd"), true);
  });

  it("checks spelling through the singleton", () => {
    assert.equal(spellchecker.setDictionary("en_US", dictionaryDirectory), true);
    assert.deepEqual(spellchecker.checkSpelling("cat caat dog dooog"), [
      { start: 4, end: 8 },
      { start: 13, end: 18 },
    ]);
  });

  it("checks spelling asynchronously through the singleton", async () => {
    assert.equal(spellchecker.setDictionary("en_US", dictionaryDirectory), true);
    assert.deepEqual(await spellchecker.checkSpellingAsync("cat caat dog dooog"), [
      { start: 4, end: 8 },
      { start: 13, end: 18 },
    ]);
  });

  it("returns corrections through the singleton", () => {
    assert.equal(spellchecker.setDictionary("en_US", dictionaryDirectory), true);
    const corrections = spellchecker.getCorrectionsForMisspelling("worrd");
    assert.equal(Array.isArray(corrections), true);
    assert.ok(corrections.length > 0);
  });

  it("resolves the bundled dictionary directory", () => {
    const dictionaryPath = spellchecker.getDictionaryPath();
    assert.equal(typeof dictionaryPath, "string");
    assert.equal(fs.existsSync(path.join(dictionaryPath, "en_US.dic")), true);
  });
});
