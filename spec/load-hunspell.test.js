"use strict";

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const { Spellchecker, ALWAYS_USE_HUNSPELL, getDictionaryPath } = require("..");

const directory = path.join(__dirname, "dictionaries");

describe("asynchronous Hunspell initialization", () => {
  it("can retry a missing dictionary and reuse the loaded checker for suggestions and checks", async () => {
    const checker = new Spellchecker();
    assert.equal(await checker.loadHunspellAsync("missing", directory), false);
    assert.equal(await checker.loadHunspellAsync("en-US", getDictionaryPath()), true);
    assert.ok(checker.getCorrectionsForMisspelling("thiss").includes("this"));
    const text = "😀 correct thiss word";
    assert.deepEqual(await checker.checkSpellingAsync(text), [{ start: 11, end: 16 }]);
    checker.add("thiss");
    assert.deepEqual(checker.checkSpelling(text), []);
    assert.throws(() => checker.loadHunspellAsync("fr", directory), /already initialized/);
    assert.throws(() => checker.setSpellcheckerType(ALWAYS_USE_HUNSPELL), /configured or used/);
    assert.equal(checker.setDictionary("fr", directory), true);
    assert.equal(checker.isMisspelled("émoji"), false);
  });

  it("never overwrites a synchronous choice made before publication", async () => {
    const checker = new Spellchecker();
    assert.throws(() => checker.loadHunspellAsync("en_US"), TypeError);
    const pending = checker.loadHunspellAsync("en_US", directory);
    checker.setSpellcheckerType(ALWAYS_USE_HUNSPELL);
    assert.equal(checker.setDictionary("de_DE_frami", directory), true);
    await assert.rejects(pending, /already initialized/);
    assert.equal(checker.isMisspelled("Fußgängerzone"), false);
  });

  it("publishes only one winner when two dictionaries race on the same instance", async () => {
    const checker = new Spellchecker();
    const results = await Promise.allSettled([
      checker.loadHunspellAsync("en_US", directory),
      checker.loadHunspellAsync("de_DE_frami", directory),
    ]);
    const winner = results.findIndex((entry) => entry.status === "fulfilled");
    assert.ok(winner >= 0);
    assert.equal(results[winner].value, true);
    assert.match(results[1 - winner].reason.message, /already initialized/);
    assert.equal(checker.isMisspelled(winner ? "Fußgängerzone" : "smartphones"), false);
  });

  it("loads independent dictionaries in a second Node environment", async () => {
    const worker = new Worker(
      `
      const {parentPort,workerData} = require("node:worker_threads");
      const {Spellchecker} = require(workerData.module);
      const checker = new Spellchecker();
      checker.loadHunspellAsync("de_DE_frami", workerData.directory).then(async ready => {
        parentPort.postMessage([ready, await checker.checkSpellingAsync("Fußgängerzone")]);
      });
    `,
      { eval: true, workerData: { module: require.resolve(".."), directory } },
    );
    const result = new Promise((resolve, reject) => {
      worker.once("error", reject);
      worker.once("message", resolve);
      worker.once("exit", () => reject(new Error("worker exited before reporting its result")));
    });
    const local = new Spellchecker();
    const [remote, ready] = await Promise.all([
      result,
      local.loadHunspellAsync("en_US", directory),
    ]);
    assert.equal(ready, true);
    assert.deepEqual(remote, [true, []]);
    assert.equal(local.isMisspelled("smartphones"), false);
  });
});
