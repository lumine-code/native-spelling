"use strict";

const assert = require("node:assert/strict");
const { beforeEach, describe, it } = require("node:test");
const path = require("node:path");
const { Spellchecker, ALWAYS_USE_HUNSPELL } = require("../lib/spellchecker");

const dictionaryDirectory = path.join(__dirname, "dictionaries");

function hunspell() {
  const checker = new Spellchecker();
  checker.setSpellcheckerType(ALWAYS_USE_HUNSPELL);
  checker.setDictionary("en_US", dictionaryDirectory);
  return checker;
}

describe("checkSpelling over a whole corpus", () => {
  let checker;

  beforeEach(() => {
    checker = hunspell();
  });

  const flagged = (text) =>
    checker.checkSpelling(text).map(({ start, end }) => text.slice(start, end));

  it("agrees with isMisspelled on every word, however often it repeats", () => {
    // A verdict is remembered for the rest of a call, so a word that occurs
    // hundreds of times must still be judged the same as one that occurs once.
    const vocabulary = [
      "robot",
      "mechanical",
      "documnet",
      "artificial",
      "mispelled",
      "electronic",
      "recieve",
      "machine",
      "seperate",
      "agent",
    ];
    let text = "";
    for (let i = 0; i < 400; i++) text += `${vocabulary[i % vocabulary.length]} `;

    const expected = [];
    for (let i = 0; i < 400; i++) {
      const word = vocabulary[i % vocabulary.length];
      if (checker.isMisspelled(word)) expected.push(word);
    }

    assert.deepEqual(flagged(text), expected);
    assert.ok(expected.length > 0);
  });

  it("keeps verdicts for words that differ only in case", () => {
    // Distinct keys, and one must not answer for the other.
    const text = "Robot robot ROBOT documnet Documnet";

    assert.deepEqual(
      flagged(text),
      checker.checkSpelling(text).map(({ start, end }) => text.slice(start, end)),
    );
    assert.ok(flagged(text).includes("documnet"));
    assert.ok(!flagged(text).includes("robot"));
  });

  it("judges words too long to remember", () => {
    // Longer than the cache's key limit, so these take the
    // uncached path on every occurrence and must still agree with the oracle.
    const words = [
      "pneumonoultramicroscopicsilicovolcanoconiosis",
      "antidisestablishmentarianism",
      "internationalization",
    ];
    const text = [...words, ...words].join(" ");
    const expected = [...words, ...words].filter((word) => checker.isMisspelled(word));

    assert.deepEqual(flagged(text), expected);
  });

  it("reflects a word added to the dictionary on the next check", () => {
    const text = "znorkle znorkle znorkle";

    assert.deepEqual(flagged(text), ["znorkle", "znorkle", "znorkle"]);

    checker.add("znorkle");

    assert.deepEqual(flagged(text), []);

    checker.remove("znorkle");

    assert.deepEqual(flagged(text), ["znorkle", "znorkle", "znorkle"]);
  });

  it("returns the same ranges from the asynchronous entry point", async () => {
    let text = "";
    for (let i = 0; i < 500; i++) text += "the documnet is mispelled here. ";

    assert.deepEqual(await checker.checkSpellingAsync(text), checker.checkSpelling(text));
  });

  it("keeps UTF-16 offsets independent across concurrent checks and dictionary edits", async () => {
    const inputs = ["", "🐈 documnet\0word documnet", "zz ".repeat(12000), "cat\r\nmispelled"];
    await Promise.all(
      inputs.map(async (text) => {
        const expected = checker.checkSpelling(text);
        const offsets = await checker.checkSpellingOffsetsAsync(text);
        assert.ok(offsets instanceof Uint32Array);
        assert.deepEqual(
          [...offsets],
          expected.flatMap(({ start, end }) => [start, end]),
        );
        assert.deepEqual(await checker.checkSpellingAsync(text), expected);
      }),
    );
    const text = "🐈 znorkle znorkle";
    const original = await checker.checkSpellingOffsetsAsync(text);
    checker.add("znorkle");
    assert.equal((await checker.checkSpellingOffsetsAsync(text)).length, 0);
    assert.deepEqual([...original], [3, 10, 11, 18]);
    await assert.rejects(checker.checkSpellingOffsetsAsync(null), TypeError);
  });
});
