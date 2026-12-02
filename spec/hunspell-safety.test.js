const assert = require("node:assert/strict");
const { after, before, describe, it } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Spellchecker, ALWAYS_USE_HUNSPELL } = require("../lib/spellchecker");

describe("Hunspell Unicode and native buffer safety", () => {
  let directory;
  const longSuggestion = ["é".repeat(90), "ö".repeat(90), "ü".repeat(90)].join(" ");

  function writeDictionary(name, encoding, words) {
    const affix = [
      `SET ${encoding === "latin1" ? "ISO8859-1" : "UTF-8"}`,
      "TRY abcdefghijklmnopqrstuvwxyzéöü",
      "REP 2",
      "REP cafe café",
      `REP longtypo ${longSuggestion.replaceAll(" ", "_")}`,
      "",
    ].join("\n");
    fs.writeFileSync(path.join(directory, `${name}.aff`), affix, encoding);
    fs.writeFileSync(
      path.join(directory, `${name}.dic`),
      `${words.length}\n${words.join("\n")}\n`,
      encoding,
    );
  }

  function createChecker(name = "utf8") {
    const checker = new Spellchecker();
    checker.setSpellcheckerType(ALWAYS_USE_HUNSPELL);
    assert.equal(checker.setDictionary(name, directory), true);
    return checker;
  }

  before(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "native-spelling-safety-"));
    const words = ["hello", "world", "résumé", "naïve", "café", ...longSuggestion.split(" ")];
    writeDictionary("utf8", "utf8", [...words, "東京"]);
    writeDictionary("latin1", "latin1", words);
    fs.writeFileSync(path.join(directory, "unsupported.aff"), "SET X-NOT-AN-ENCODING\n");
    fs.writeFileSync(path.join(directory, "unsupported.dic"), "1\nhello\n");
  });

  after(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it("checks words at the 256-byte limit and skips longer inputs", async () => {
    const checker = createChecker();
    for (const word of ["a".repeat(256), "ö".repeat(128), "अ".repeat(85)]) {
      assert.ok(Buffer.byteLength(word) <= 256);
      assert.equal(checker.isMisspelled(word), true);
    }

    const boundary = "a".repeat(256);
    const text = `${boundary} hello ${boundary}`;
    const ranges = [
      { start: 0, end: 256 },
      { start: 263, end: 519 },
    ];
    assert.deepEqual(checker.checkSpelling(text), ranges);
    assert.deepEqual(await checker.checkSpellingAsync(text), ranges);

    for (const word of ["a".repeat(257), "ö".repeat(129), "अ".repeat(86), "𐅐".repeat(65)]) {
      assert.ok(Buffer.byteLength(word) > 256);
      assert.equal(checker.isMisspelled(word), false);
      assert.deepEqual(checker.getCorrectionsForMisspelling(word), []);
      assert.deepEqual(checker.checkSpelling(`${word} ${word}`), []);
      checker.add(word);
      checker.remove(word);
    }
    assert.equal(checker.isMisspelled("hello"), false);
  });

  for (const dictionary of ["utf8", "latin1"]) {
    it(`round-trips Unicode words and suggestions through ${dictionary}`, () => {
      const checker = createChecker(dictionary);
      assert.equal(checker.isMisspelled("résumé"), false);
      assert.equal(checker.isMisspelled("naïve"), false);
      assert.ok(checker.getCorrectionsForMisspelling("cafe").includes("café"));

      const word = "éclairzz";
      assert.equal(checker.isMisspelled(word), true);
      checker.add(word);
      assert.equal(checker.isMisspelled(word), false);
      checker.remove(word);
      assert.equal(checker.isMisspelled(word), true);
    });
  }

  it("returns complete legacy-encoded suggestions larger than the old fixed buffer", () => {
    const checker = createChecker("latin1");
    assert.ok(Buffer.byteLength(longSuggestion) > 513);
    assert.ok(checker.getCorrectionsForMisspelling("longtypo").includes(longSuggestion));
  });

  it("does not add a best-fit approximation of an unrepresentable Unicode word", () => {
    const checker = createChecker("latin1");
    assert.equal(checker.isMisspelled("qlzx"), true);
    checker.add("qłzx");
    assert.equal(checker.isMisspelled("qlzx"), true);
    checker.remove("qłzx");
    assert.equal(checker.isMisspelled("hello"), false);
  });

  it("keeps the current dictionary when another dictionary cannot be opened or converted", () => {
    const checker = createChecker();
    for (const dictionary of ["missing", "unsupported"]) {
      assert.equal(checker.setDictionary(dictionary, directory), false);
      assert.equal(checker.isMisspelled("東京"), false);
      assert.ok(checker.getCorrectionsForMisspelling("cafe").includes("café"));
    }
  });

  it("opens UTF-8 dictionary paths containing accented and non-Latin characters", () => {
    const unicodeDirectory = path.join(directory, "Zażółć 東京");
    fs.mkdirSync(unicodeDirectory);
    for (const extension of ["aff", "dic"]) {
      fs.copyFileSync(
        path.join(directory, `utf8.${extension}`),
        path.join(unicodeDirectory, `utf8.${extension}`),
      );
    }
    const checker = createChecker();
    assert.equal(checker.setDictionary("utf8", unicodeDirectory), true);
    assert.equal(checker.isMisspelled("東京"), false);
    assert.ok(checker.getCorrectionsForMisspelling("cafe").includes("café"));
  });

  it("continues checking after lone surrogates and empty or embedded-NUL input", () => {
    const checker = createChecker();
    for (const text of ["", "\ud800", "\udc00", "\ud800 hello \udc00", "hello\0world"]) {
      assert.doesNotThrow(() => checker.checkSpelling(text));
    }
    assert.deepEqual(checker.getCorrectionsForMisspelling("hello\0garbage"), []);
    assert.equal(checker.isMisspelled("hello"), false);
    assert.deepEqual(checker.checkSpelling("hello qzzzz"), [{ start: 6, end: 11 }]);
  });

  it("serializes queued checks with repeated dictionary and user-word changes", async () => {
    const checker = createChecker();
    const pending = [];
    const text = "hello qzzzz résumé";
    const expected = [{ start: 6, end: 11 }];
    for (let iteration = 0; iteration < 64; iteration++) {
      pending.push(checker.checkSpellingAsync(text));
      assert.equal(checker.setDictionary(iteration % 2 ? "utf8" : "latin1", directory), true);
      checker.add("éclairzz");
      assert.equal(checker.isMisspelled("éclairzz"), false);
      checker.remove("éclairzz");
      assert.ok(checker.getCorrectionsForMisspelling("cafe").includes("café"));
    }
    for (const result of await Promise.all(pending)) assert.deepEqual(result, expected);
    assert.deepEqual(checker.checkSpelling(text), expected);
  });
});
