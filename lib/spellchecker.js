"use strict";

const fs = require("node:fs");
const path = require("node:path");
const bindings = require("../build/Release/spellchecker.node");

const { Spellchecker } = bindings;
const checkSpellingAsyncCallback = Spellchecker.prototype.checkSpellingAsyncCallback;
const checkOffsets = Spellchecker.prototype.checkSpellingOffsetsAsyncCallback;

if (checkOffsets) {
  Spellchecker.prototype.checkSpellingOffsetsAsync = function checkSpellingOffsetsAsync(corpus) {
    return new Promise((resolve, reject) => {
      checkOffsets.call(this, corpus, (error, result) => {
        if (error) reject(error);
        else resolve(result);
      });
    });
  };
}

Spellchecker.prototype.checkSpellingAsync = function checkSpellingAsync(corpus) {
  return new Promise((resolve, reject) => {
    // Building ordinary JS objects here avoids crossing Node-API for each
    // property of each range. Older bindings still return the object array.
    const check = checkOffsets ?? checkSpellingAsyncCallback;
    check.call(this, corpus, (error, result) => {
      if (error) return reject(error);
      if (!checkOffsets) return resolve(result);
      const ranges = new Array(result.length / 2);
      for (let i = 0; i < result.length; i += 2) {
        ranges[i / 2] = { start: result[i], end: result[i + 1] };
      }
      resolve(ranges);
    });
  });
};

let defaultSpellchecker = null;

function getDictionaryPath() {
  let dictionaryPath = path.join(__dirname, "..", "vendor", "hunspell_dictionaries");
  const unpackedPath = dictionaryPath.replace(`.asar${path.sep}`, `.asar.unpacked${path.sep}`);
  if (fs.existsSync(unpackedPath)) dictionaryPath = unpackedPath;
  return dictionaryPath;
}

function ensureDefaultSpellchecker() {
  if (defaultSpellchecker) return defaultSpellchecker;
  const language = process.env.LANG?.split(".")[0] || "en_US";
  defaultSpellchecker = new Spellchecker();
  defaultSpellchecker.setDictionary(language, getDictionaryPath());
  return defaultSpellchecker;
}

module.exports = {
  ...(process.platform === "win32" && {
    checkWindowsSpellingAsync: bindings.checkWindowsSpellingAsync,
  }),
  setDictionary(language, dictionaryPath) {
    return ensureDefaultSpellchecker().setDictionary(language, dictionaryPath);
  },
  add(...args) {
    return ensureDefaultSpellchecker().add(...args);
  },
  remove(...args) {
    return ensureDefaultSpellchecker().remove(...args);
  },
  isMisspelled(...args) {
    return ensureDefaultSpellchecker().isMisspelled(...args);
  },
  checkSpelling(...args) {
    return ensureDefaultSpellchecker().checkSpelling(...args);
  },
  checkSpellingAsync(...args) {
    return ensureDefaultSpellchecker().checkSpellingAsync(...args);
  },
  getAvailableDictionaries(...args) {
    return ensureDefaultSpellchecker().getAvailableDictionaries(...args);
  },
  getCorrectionsForMisspelling(...args) {
    return ensureDefaultSpellchecker().getCorrectionsForMisspelling(...args);
  },
  getDictionaryPath,
  Spellchecker,
  USE_SYSTEM_DEFAULTS: 0,
  ALWAYS_USE_SYSTEM: 1,
  ALWAYS_USE_HUNSPELL: 2,
};
