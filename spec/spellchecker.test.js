const assert = require("node:assert/strict");
const { beforeEach, describe, it } = require("node:test");

var ALWAYS_USE_HUNSPELL,
  Spellchecker,
  deDE,
  defaultLanguage,
  dictionaryDirectory,
  enUS,
  frFR,
  i,
  invalidLength1Byte,
  invalidLength1BytePair,
  invalidLength2Byte,
  invalidLength2BytePair,
  invalidLength3Byte,
  invalidLength3BytePair,
  invalidLength4Byte,
  invalidLength4BytePair,
  len,
  maximumLength1Byte,
  maximumLength1BytePair,
  maximumLength2Byte,
  maximumLength2BytePair,
  maximumLength3Byte,
  maximumLength3BytePair,
  maximumLength4Byte,
  path,
  ref,
  spellIndex,
  spellType,
  testAlwaysUseHunspell;

({ Spellchecker, ALWAYS_USE_HUNSPELL } = require("../lib/spellchecker"));

path = require("path");

enUS = "A robot is a mechanical or virtual artificial agent, usually an electronic machine";

deDE =
  "Ein Roboter ist eine technische Apparatur, die üblicherweise dazu dient, dem Menschen mechanische Arbeit abzunehmen.";

frFR = "Les robots les plus évolués sont capables de se déplacer et de se recharger par eux-mêmes";

defaultLanguage = "en_US";

dictionaryDirectory = path.join(__dirname, "dictionaries");

// Exact alternatives use small authored fixtures so Hunspell's 100 ms wall
// clock suggestion budget is independent of machine load. The large inherited
// dictionaries still exercise misspellings, complete text and transcoding.
function correctionDictionaryDirectory() {
  return spellType === "hunspell"
    ? path.join(__dirname, "fixtures", "correction-dictionaries")
    : dictionaryDirectory;
}

// Because we are dealing with C++ and buffers, we want
// to make sure the user doesn't pass in a string that
// causes a buffer overrun. We limit our buffers to
// 256 characters (64-character word in UTF-8).
maximumLength1Byte = "a".repeat(256);

maximumLength2Byte = "ö".repeat(128);

maximumLength3Byte = "ऐ".repeat(85);

maximumLength4Byte = "𐅐".repeat(64);

invalidLength1Byte = maximumLength1Byte + "a";

invalidLength2Byte = maximumLength2Byte + "ö";

invalidLength3Byte = maximumLength3Byte + "ऐ";

invalidLength4Byte = maximumLength4Byte + "𐄇";

maximumLength1BytePair = [maximumLength1Byte, maximumLength1Byte].join(" ");

maximumLength2BytePair = [maximumLength2Byte, maximumLength2Byte].join(" ");

maximumLength3BytePair = [maximumLength3Byte, maximumLength3Byte].join(" ");

invalidLength1BytePair = [invalidLength1Byte, invalidLength1Byte].join(" ");

invalidLength2BytePair = [invalidLength2Byte, invalidLength2Byte].join(" ");

invalidLength3BytePair = [invalidLength3Byte, invalidLength3Byte].join(" ");

invalidLength4BytePair = [invalidLength4Byte, invalidLength4Byte].join(" ");

spellType = null;

spellIndex = null;

ref = [true, false];
for (i = 0, len = ref.length; i < len; i++) {
  testAlwaysUseHunspell = ref[i];
  ((testAlwaysUseHunspell) => {
    var buildSpellChecker;
    let fixture;
    describe(`SpellChecker (${testAlwaysUseHunspell ? "Hunspell" : "platform default"})`, function () {
      describe(".setDictionary", function () {
        beforeEach(function () {
          fixture = buildSpellChecker();
        });
        it("returns true for en_US", function () {
          assert.equal(fixture.setDictionary("en_US", dictionaryDirectory), true);
        });
        it("returns true for de_DE_frami", function () {
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", dictionaryDirectory), true);
        });
        it("returns true for de_DE", function () {
          assert.equal(fixture.setDictionary("de_DE", dictionaryDirectory), true);
        });
        it("returns true for fr", function () {
          assert.equal(fixture.setDictionary("fr", dictionaryDirectory), true);
        });
      });
      describe(".isMisspelled(word)", function () {
        beforeEach(function () {
          fixture = buildSpellChecker();
          assert.equal(fixture.setDictionary(defaultLanguage, dictionaryDirectory), true);
        });
        it("returns true if the word is mispelled", function () {
          fixture.setDictionary("en_US", dictionaryDirectory);
          return assert.equal(fixture.isMisspelled("wwoorrddd"), true);
        });
        it("returns false if the word is not mispelled: word", function () {
          fixture.setDictionary("en_US", dictionaryDirectory);
          return assert.equal(fixture.isMisspelled("word"), false);
        });
        it("returns false if the word is not mispelled: cheese", function () {
          fixture.setDictionary("en_US", dictionaryDirectory);
          return assert.equal(fixture.isMisspelled("cheese"), false);
        });
        it("returns true if Latin German word is misspelled with ISO8859-1 file", function () {
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", dictionaryDirectory), true);
          return assert.equal(fixture.isMisspelled("Kine"), true);
        });
        it("returns true if Latin German word is misspelled with UTF-8 file", function () {
          assert.equal(fixture.setDictionary("de_DE", dictionaryDirectory), true);
          return assert.equal(fixture.isMisspelled("Kine"), true);
        });
        it("returns false if Latin German word is not misspelled with ISO8859-1 file", function () {
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", dictionaryDirectory), true);
          return assert.equal(fixture.isMisspelled("Nacht"), false);
        });
        it("returns false if Latin German word is not misspelled with UTF-8 file", function () {
          assert.equal(fixture.setDictionary("de_DE", dictionaryDirectory), true);
          return assert.equal(fixture.isMisspelled("Nacht"), false);
        });
        it("returns true if Unicode German word is misspelled with ISO8859-1 file", function () {
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", dictionaryDirectory), true);
          return assert.equal(fixture.isMisspelled("möchtzn"), true);
        });
        it("returns true if Unicode German word is misspelled with UTF-8 file", function () {
          assert.equal(fixture.setDictionary("de_DE", dictionaryDirectory), true);
          return assert.equal(fixture.isMisspelled("möchtzn"), true);
        });
        it("returns false if Unicode German word is not misspelled with ISO8859-1 file", function () {
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", dictionaryDirectory), true);
          return assert.equal(fixture.isMisspelled("vermöchten"), false);
        });
        it("returns false if Unicode German word is not misspelled with UTF-8 file", function () {
          assert.equal(fixture.setDictionary("de_DE", dictionaryDirectory), true);
          return assert.equal(fixture.isMisspelled("vermöchten"), false);
        });
        it("throws an exception when no word specified", function () {
          return assert.throws(function () {
            return fixture.isMisspelled();
          });
        });
        it("returns true for a string of 256 1-byte characters", function () {
          if (process.platform === "linux") {
            return assert.equal(fixture.isMisspelled(maximumLength1Byte), true);
          }
        });
        it("returns true for a string of 128 2-byte characters", function () {
          if (process.platform === "linux") {
            return assert.equal(fixture.isMisspelled(maximumLength2Byte), true);
          }
        });
        it("returns true for a string of 85 3-byte characters", function () {
          if (process.platform === "linux") {
            return assert.equal(fixture.isMisspelled(maximumLength3Byte), true);
          }
        });
        it("returns true for a string of 64 4-byte characters", function () {
          if (process.platform === "linux") {
            return assert.equal(fixture.isMisspelled(maximumLength4Byte), true);
          }
        });
        it("returns false for a string of 257 1-byte characters", function () {
          if (process.platform === "linux") {
            return assert.equal(fixture.isMisspelled(invalidLength1Byte), false);
          }
        });
        it("returns false for a string of 65 2-byte characters", function () {
          if (process.platform === "linux") {
            return assert.equal(fixture.isMisspelled(invalidLength2Byte), false);
          }
        });
        it("returns false for a string of 86 3-byte characters", function () {
          if (process.platform === "linux") {
            return assert.equal(fixture.isMisspelled(invalidLength3Byte), false);
          }
        });
        it("returns false for a string of 65 4-byte characters", function () {
          if (process.platform === "linux") {
            return assert.equal(fixture.isMisspelled(invalidLength4Byte), false);
          }
        });
      });
      describe(".checkSpelling(string)", function () {
        beforeEach(function () {
          fixture = buildSpellChecker();
          assert.equal(fixture.setDictionary(defaultLanguage, dictionaryDirectory), true);
        });
        it("automatically detects languages on OS X", function () {
          if (process.platform !== "darwin" || spellType === "hunspell") {
            return;
          }
          assert.deepEqual(fixture.checkSpelling(enUS), []);
          assert.deepEqual(fixture.checkSpelling(deDE), []);
          return assert.deepEqual(fixture.checkSpelling(frFR), []);
        });
        it("correctly switches languages", function () {
          assert.equal(fixture.setDictionary("en_US", dictionaryDirectory), true);
          assert.deepEqual(fixture.checkSpelling(enUS), []);
          assert.notDeepEqual(fixture.checkSpelling(deDE), []);
          assert.notDeepEqual(fixture.checkSpelling(frFR), []);
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType === "hunspell") {
            if (fixture.setDictionary("de_DE_frami", dictionaryDirectory)) {
              assert.notDeepEqual(fixture.checkSpelling(enUS), []);
              assert.deepEqual(fixture.checkSpelling(deDE), []);
              assert.notDeepEqual(fixture.checkSpelling(frFR), []);
            }
          }
          if (fixture.setDictionary("de_DE", dictionaryDirectory)) {
            assert.notDeepEqual(fixture.checkSpelling(enUS), []);
            assert.deepEqual(fixture.checkSpelling(deDE), []);
            assert.notDeepEqual(fixture.checkSpelling(frFR), []);
          }
          fixture = buildSpellChecker();
          if (fixture.setDictionary("fr_FR", dictionaryDirectory)) {
            assert.notDeepEqual(fixture.checkSpelling(enUS), []);
            assert.notDeepEqual(fixture.checkSpelling(deDE), []);
            return assert.deepEqual(fixture.checkSpelling(frFR), []);
          }
        });
        it("returns an array of character ranges of misspelled words", function () {
          var string;
          string = "cat caat dog dooog";
          return assert.deepEqual(fixture.checkSpelling(string), [
            {
              start: 4,
              end: 8,
            },
            {
              start: 13,
              end: 18,
            },
          ]);
        });
        it("returns an array of character ranges of misspelled German words with ISO8859-1 file", function () {
          var string;
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", dictionaryDirectory), true);
          string = "Kein Kine vermöchten möchtzn";
          return assert.deepEqual(fixture.checkSpelling(string), [
            {
              start: 5,
              end: 9,
            },
            {
              start: 21,
              end: 28,
            },
          ]);
        });
        it("returns an array of character ranges of misspelled German words with UTF-8 file", function () {
          var string;
          assert.equal(fixture.setDictionary("de_DE", dictionaryDirectory), true);
          string = "Kein Kine vermöchten möchtzn";
          return assert.deepEqual(fixture.checkSpelling(string), [
            {
              start: 5,
              end: 9,
            },
            {
              start: 21,
              end: 28,
            },
          ]);
        });
        it("returns an array of character ranges of misspelled French words", function () {
          var string;
          assert.equal(fixture.setDictionary("fr", dictionaryDirectory), true);
          string = "Française Françoize";
          return assert.deepEqual(fixture.checkSpelling(string), [
            {
              start: 10,
              end: 19,
            },
          ]);
        });
        it("accounts for UTF16 pairs", function () {
          var string;
          string = "😎 cat caat dog dooog";
          return assert.deepEqual(fixture.checkSpelling(string), [
            {
              start: 7,
              end: 11,
            },
            {
              start: 16,
              end: 21,
            },
          ]);
        });
        it("accounts for other non-word characters", function () {
          var string;
          string = "'cat' (caat. <dog> :dooog)";
          return assert.deepEqual(fixture.checkSpelling(string), [
            {
              start: 7,
              end: 11,
            },
            {
              start: 20,
              end: 25,
            },
          ]);
        });
        it("does not treat non-english letters as word boundaries", function () {
          fixture.add("cliché");
          assert.deepEqual(fixture.checkSpelling("what cliché nonsense"), []);
          return fixture.remove("cliché");
        });
        it("handles words with apostrophes", function () {
          var string;
          string = "doesn't isn't aint hasn't";
          assert.deepEqual(fixture.checkSpelling(string), [
            {
              start: string.indexOf("aint"),
              end: string.indexOf("aint") + 4,
            },
          ]);
          string = "you say you're 'certain', but are you really?";
          assert.deepEqual(fixture.checkSpelling(string), []);
          string = "you say you're 'sertan', but are you really?";
          return assert.deepEqual(fixture.checkSpelling(string), [
            {
              start: string.indexOf("sertan"),
              end: string.indexOf("',"),
            },
          ]);
        });
        it("handles invalid inputs", function () {
          assert.deepEqual(fixture.checkSpelling(""), []);
          assert.throws(
            function () {
              return fixture.checkSpelling();
            },
            { name: "TypeError", message: "Bad argument" },
          );
          assert.throws(
            function () {
              return fixture.checkSpelling(null);
            },
            { name: "TypeError", message: "Bad argument" },
          );
          return assert.throws(
            function () {
              return fixture.checkSpelling({});
            },
            { name: "TypeError", message: "Bad argument" },
          );
        });
        it("returns values for a pair of 256 1-byte character strings", function () {
          if (process.platform === "linux") {
            return assert.deepEqual(fixture.checkSpelling(maximumLength1BytePair), [
              {
                start: 0,
                end: 256,
              },
              {
                start: 257,
                end: 513,
              },
            ]);
          }
        });
        it("returns values for a string of 128 2-byte character strings", function () {
          if (process.platform === "linux") {
            return assert.deepEqual(fixture.checkSpelling(maximumLength2BytePair), [
              {
                start: 0,
                end: 128,
              },
              {
                start: 129,
                end: 257,
              },
            ]);
          }
        });
        it("returns values for a string of 85 3-byte character strings", function () {
          if (process.platform === "linux") {
            return assert.deepEqual(fixture.checkSpelling(maximumLength3BytePair), [
              {
                start: 0,
                end: 85,
              },
              {
                start: 86,
                end: 171,
              },
            ]);
          }
        });
        it("returns nothing for a pair of 257 1-byte character strings", function () {
          if (process.platform === "linux") {
            return assert.deepEqual(fixture.checkSpelling(invalidLength1BytePair), []);
          }
        });
        it("returns nothing for a pair of 129 2-byte character strings", function () {
          if (process.platform === "linux") {
            return assert.deepEqual(fixture.checkSpelling(invalidLength2BytePair), []);
          }
        });
        it("returns nothing for a pair of 86 3-byte character strings", function () {
          if (process.platform === "linux") {
            return assert.deepEqual(fixture.checkSpelling(invalidLength3BytePair), []);
          }
        });
        it("returns nothing for a pair of 65 4-byte character strings", function () {
          if (process.platform === "linux") {
            return assert.deepEqual(fixture.checkSpelling(invalidLength4BytePair), []);
          }
        });
        it("returns values for a pair of 256 1-byte character strings with encoding", function () {
          if (process.platform === "linux") {
            // de_DE_frami is invalid outside of Hunspell dictionaries.
            if (spellType !== "hunspell") {
              return;
            }
            fixture.setDictionary("de_DE_frami", dictionaryDirectory);
            return assert.deepEqual(fixture.checkSpelling(maximumLength1BytePair), [
              {
                start: 0,
                end: 256,
              },
              {
                start: 257,
                end: 513,
              },
            ]);
          }
        });
        it("returns values for a string of 128 2-byte character strings with encoding", function () {
          if (process.platform === "linux") {
            // de_DE_frami is invalid outside of Hunspell dictionaries.
            if (spellType !== "hunspell") {
              return;
            }
            fixture.setDictionary("de_DE_frami", dictionaryDirectory);
            return assert.deepEqual(fixture.checkSpelling(maximumLength2BytePair), [
              {
                start: 0,
                end: 128,
              },
              {
                start: 129,
                end: 257,
              },
            ]);
          }
        });
        it("returns values for a string of 85 3-byte character strings with encoding", function () {
          if (process.platform === "linux") {
            // de_DE_frami is invalid outside of Hunspell dictionaries.
            if (spellType !== "hunspell") {
              return;
            }
            fixture.setDictionary("de_DE_frami", dictionaryDirectory);
            return fixture.checkSpelling(invalidLength3BytePair);
          }
        });
        it("returns nothing for a pair of 257 1-byte character strings with encoding", function () {
          if (process.platform !== "linux" || spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", dictionaryDirectory), true);
          assert.deepEqual(fixture.checkSpelling(invalidLength1BytePair), []);
        });
        it("returns nothing for a pair of 129 2-byte character strings with encoding", function () {
          // We are only testing for allocation errors.
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          fixture.setDictionary("de_DE_frami", dictionaryDirectory);
          return fixture.checkSpelling(invalidLength2BytePair);
        });
        it("returns nothing for a pair of 86 3-byte character strings with encoding", function () {
          // We are only testing for allocation errors.
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          fixture.setDictionary("de_DE_frami", dictionaryDirectory);
          return fixture.checkSpelling(invalidLength3BytePair);
        });
        it("returns nothing for a pair of 65 4-byte character strings with encoding", function () {
          // We are only testing for allocation errors.
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          fixture.setDictionary("de_DE_frami", dictionaryDirectory);
          return fixture.checkSpelling(invalidLength4BytePair);
        });
      });
      describe(".checkSpellingAsync(string)", function () {
        beforeEach(function () {
          fixture = buildSpellChecker();
          assert.equal(fixture.setDictionary(defaultLanguage, dictionaryDirectory), true);
        });
        it("returns an array of character ranges of misspelled words", async function () {
          const string = "cat caat dog dooog";
          const ranges = await fixture.checkSpellingAsync(string);
          assert.deepEqual(ranges, [
            {
              start: 4,
              end: 8,
            },
            {
              start: 13,
              end: 18,
            },
          ]);
        });
        it("handles invalid inputs", function () {
          assert.throws(
            () => {
              return fixture.checkSpelling();
            },
            { name: "TypeError", message: "Bad argument" },
          );
          assert.throws(
            () => {
              return fixture.checkSpelling(null);
            },
            { name: "TypeError", message: "Bad argument" },
          );
          return assert.throws(
            () => {
              return fixture.checkSpelling(47);
            },
            { name: "TypeError", message: "Bad argument" },
          );
        });
      });
      describe(".getCorrectionsForMisspelling(word)", function () {
        beforeEach(function () {
          fixture = buildSpellChecker();
          assert.equal(fixture.setDictionary(defaultLanguage, dictionaryDirectory), true);
        });
        it("returns an array of possible corrections", function () {
          var correction, corrections;
          correction = ["word", "world", "word"][spellIndex];
          corrections = fixture.getCorrectionsForMisspelling("worrd");
          assert.ok(corrections.length > 0);
          return assert.deepEqual(corrections[0], correction);
        });
        it("throws an exception when no word specified", function () {
          return assert.throws(function () {
            return fixture.getCorrectionsForMisspelling();
          });
        });
        it("returns an array of possible corrections for a correct English word", function () {
          var correction, corrections;
          assert.equal(fixture.isMisspelled("cheese"), false);
          correction = ["cheeses", "chaise", "cheesy"][spellIndex];
          corrections = fixture.getCorrectionsForMisspelling("cheese");
          assert.ok(corrections.length > 0);
          assert.ok(corrections.includes(correction));
          return assert.equal(fixture.isMisspelled(correction), false);
        });
        it("returns an array of possible corrections for a correct Latin German word with ISO8859-1 file", function () {
          var correction, corrections;
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", correctionDictionaryDirectory()), true);
          assert.equal(fixture.isMisspelled("Nacht"), false);
          correction = ["Acht", "Macht", "Acht"][spellIndex];
          corrections = fixture.getCorrectionsForMisspelling("Nacht");
          assert.ok(corrections.length > 0);
          assert.ok(corrections.includes(correction));
          return assert.equal(fixture.isMisspelled(correction), false);
        });
        it("returns an array of possible corrections for a correct Latin German word with UTF-8 file", function () {
          var correction, corrections;
          assert.equal(fixture.setDictionary("de_DE", correctionDictionaryDirectory()), true);
          assert.equal(fixture.isMisspelled("Nacht"), false);
          correction = ["Acht", "Macht", "Acht"][spellIndex];
          corrections = fixture.getCorrectionsForMisspelling("Nacht");
          assert.ok(corrections.length > 0);
          assert.ok(corrections.includes(correction));
          return assert.equal(fixture.isMisspelled(correction), false);
        });
        it("returns an array of possible corrections for a incorrect Latin German word with ISO8859-1 file", function () {
          var correction, corrections;
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", dictionaryDirectory), true);
          assert.equal(fixture.isMisspelled("Nachtt"), true);
          correction = "Nacht";
          corrections = fixture.getCorrectionsForMisspelling("Nachtt");
          assert.ok(corrections.length > 0);
          assert.ok(corrections.includes(correction));
          return assert.equal(fixture.isMisspelled(correction), false);
        });
        it("returns an array of possible corrections for a incorrect Latin German word with UTF-8 file", function () {
          var correction, corrections;
          assert.equal(fixture.setDictionary("de_DE", dictionaryDirectory), true);
          assert.equal(fixture.isMisspelled("Nachtt"), true);
          correction = "Nacht";
          corrections = fixture.getCorrectionsForMisspelling("Nachtt");
          assert.ok(corrections.length > 0);
          assert.ok(corrections.includes(correction));
          return assert.equal(fixture.isMisspelled(correction), false);
        });
        it("returns an array of possible corrections for correct Unicode German word with ISO8859-1 file", function () {
          var correction, corrections;
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", correctionDictionaryDirectory()), true);
          assert.equal(fixture.isMisspelled("vermöchten"), false);
          correction = ["vermöchte", "vermochten", "vermochte"][spellIndex];
          corrections = fixture.getCorrectionsForMisspelling("vermöchten");
          assert.ok(corrections.length > 0);
          assert.ok(corrections.includes(correction));
          return assert.equal(fixture.isMisspelled(correction), false);
        });
        it("returns an array of possible corrections for correct Unicode German word with UTF-8 file", function () {
          var correction, corrections;
          assert.equal(fixture.setDictionary("de_DE", correctionDictionaryDirectory()), true);
          assert.equal(fixture.isMisspelled("vermöchten"), false);
          correction = ["vermöchte", "vermochten", "vermochte"][spellIndex];
          corrections = fixture.getCorrectionsForMisspelling("vermöchten");
          assert.ok(corrections.length > 0);
          assert.ok(corrections.includes(correction));
          return assert.equal(fixture.isMisspelled(correction), false);
        });
        it("returns an array of possible corrections for incorrect Unicode German word with ISO8859-1 file", function () {
          var correction, corrections;
          // de_DE_frami is invalid outside of Hunspell dictionaries.
          if (spellType !== "hunspell") {
            return;
          }
          assert.equal(fixture.setDictionary("de_DE_frami", dictionaryDirectory), true);
          correction = ["möchten", "möchten", "möchten"][spellIndex];
          corrections = fixture.getCorrectionsForMisspelling("möchtzn");
          assert.ok(corrections.length > 0);
          return assert.deepEqual(corrections[0], correction);
        });
        it("returns an array of possible corrections for incorrect Unicode German word with UTF-8 file", function () {
          var correction, corrections;
          assert.equal(fixture.setDictionary("de_DE", dictionaryDirectory), true);
          correction = ["möchten", "möchten", "möchten"][spellIndex];
          corrections = fixture.getCorrectionsForMisspelling("möchtzn");
          assert.ok(corrections.length > 0);
          return assert.deepEqual(corrections[0], correction);
        });
        it("returns an array of possible corrections for correct Unicode French word", function () {
          var corrections;
          assert.equal(fixture.setDictionary("fr", correctionDictionaryDirectory()), true);
          assert.equal(fixture.isMisspelled("Française"), false);
          corrections = fixture.getCorrectionsForMisspelling("Française");
          assert.equal(Array.isArray(corrections), true);
          assert.ok(corrections.length > 0);
          for (const correction of corrections) {
            assert.equal(typeof correction, "string");
            assert.ok(correction.length > 0);
            assert.equal(Buffer.from(correction, "utf8").toString("utf8"), correction);
            assert.ok(!correction.includes("\ufffd"));
          }
          if (spellType === "hunspell") {
            // Fixture dictionaries have deterministic alternatives. Native
            // dictionaries own their suggestions and can change with the OS.
            assert.ok(corrections.includes("Françoise"));
            assert.equal(fixture.isMisspelled("Françoise"), false);
          }
          return assert.equal(
            corrections.some(
              (correction) => /\P{ASCII}/u.test(correction) && !fixture.isMisspelled(correction),
            ),
            true,
          );
        });
        it("returns an array of possible corrections for incorrect Unicode French word", function () {
          var correction, corrections;
          assert.equal(fixture.setDictionary("fr", dictionaryDirectory), true);
          correction = ["Françoise", "Françoise", "Françoise"][spellIndex];
          corrections = fixture.getCorrectionsForMisspelling("Françoize");
          assert.ok(corrections.length > 0);
          return assert.deepEqual(corrections[0], correction);
        });
      });
      describe(".add(word) and .remove(word)", function () {
        beforeEach(function () {
          fixture = buildSpellChecker();
          assert.equal(fixture.setDictionary(defaultLanguage, dictionaryDirectory), true);
        });
        it("allows words to be added and removed to the dictionary", function () {
          // NB: Windows spellchecker cannot remove words, and since it holds onto
          // words, rerunning this test >1 time causes it to incorrectly fail
          if (process.platform === "win32") {
            return;
          }
          assert.equal(fixture.isMisspelled("wwoorrdd"), true);
          fixture.add("wwoorrdd");
          assert.equal(fixture.isMisspelled("wwoorrdd"), false);
          fixture.remove("wwoorrdd");
          return assert.equal(fixture.isMisspelled("wwoorrdd"), true);
        });
        it("add throws an error if no word is specified", function () {
          var errorOccurred;
          errorOccurred = false;
          try {
            fixture.add();
          } catch {
            errorOccurred = true;
          }
          return assert.equal(errorOccurred, true);
        });
        it("remove throws an error if no word is specified", function () {
          var errorOccurred;
          errorOccurred = false;
          try {
            fixture.remove();
          } catch {
            errorOccurred = true;
          }
          return assert.equal(errorOccurred, true);
        });
      });
      describe(".getAvailableDictionaries()", function () {
        beforeEach(function () {
          fixture = buildSpellChecker();
          assert.equal(fixture.setDictionary(defaultLanguage, dictionaryDirectory), true);
        });
        it("returns an array of string dictionary names", function () {
          var dictionaries, dictionary;
          // NB: getAvailableDictionaries is nop'ped in hunspell and it also doesn't
          // work inside Appveyor's CI environment
          if (spellType === "hunspell" || process.env.CI) {
            return;
          }
          dictionaries = fixture.getAvailableDictionaries();
          assert.equal(Array.isArray(dictionaries), true);
          assert.ok(dictionaries.length > 0);
          for (dictionary of dictionaries) {
            assert.equal(typeof dictionary, "string");
            assert.ok(dictionary.length > 0);
          }
        });
      });
      describe(".setDictionary(lang, dictDirectory)", function () {
        it("sets the spell checkers language, and dictionary directory", function () {
          const checker = buildSpellChecker();
          assert.equal(checker.setDictionary("en_US", dictionaryDirectory), true);
          assert.equal(checker.isMisspelled("cheese"), false);
          assert.equal(checker.setDictionary("de_DE", correctionDictionaryDirectory()), true);
          assert.equal(checker.isMisspelled("cheese"), true);
          assert.equal(checker.isMisspelled("nacht"), false);
        });
      });
    });
    buildSpellChecker = function () {
      var checker;
      checker = new Spellchecker();
      if (testAlwaysUseHunspell) {
        checker.setSpellcheckerType(ALWAYS_USE_HUNSPELL);
        spellType = "hunspell";
        spellIndex = 0;
      } else {
        // We can get different results based on using Hunspell, Mac, or Windows
        // checkers. To simplify the rules, we create a variable that contains
        // 'hunspell', 'mac', or 'win' for filtering. We also create an index variable
        // to go into arrays.
        if (process.env.SPELLCHECKER_PREFER_HUNSPELL) {
          spellType = "hunspell";
          spellIndex = 0;
        } else if (process.platform === "darwin") {
          spellType = "mac";
          spellIndex = 1;
        } else if (process.platform === "win32") {
          spellType = "win";
          spellIndex = 2;
        } else {
          spellType = "hunspell";
          spellIndex = 0;
        }
      }
      return checker;
    };
  })(testAlwaysUseHunspell);
}
