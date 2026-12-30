# native-spelling

Provides native system and Hunspell dictionary bindings.

Fork of [pulsar-edit/node-spellchecker](https://github.com/pulsar-edit/node-spellchecker).

The library uses the platform spelling API on macOS and Windows, with bundled Hunspell support as a portable fallback. The native addon is implemented with Node-API for ABI stability.

## Features

- **System dictionaries**: uses NSSpellChecker on macOS and the Windows Spell Check API.
- **Hunspell fallback**: loads bundled or user-selected Hunspell dictionaries on every platform.
- **Synchronous checks**: checks words or complete strings and returns UTF-16 ranges.
- **Asynchronous checks**: checks complete strings without blocking the main JavaScript thread.
- **Asynchronous dictionary loading**: prepares an isolated Hunspell dictionary on the Node worker pool.
- **Dictionary control**: switches languages and adds or removes session words.

## Installation

```sh
npm install @lumine-code/native-spelling
```

The package builds from source during installation and requires a C++20 toolchain supported by Node.js.

## Bundled sources

The portable backend uses [Hunspell 1.7.5](https://github.com/hunspell/hunspell/releases/tag/v1.7.5) and the standard American English dictionary from [SCOWL 2026.02.25](https://github.com/en-wl/wordlist/releases/tag/rel-2026.02.25). The engine and the matched `en_US.aff`/`en_US.dic` pair are vendored separately; their revisions and SHA-256 checksums are recorded in `vendor/sources.json`.

The English test fixture uses the same release as the bundled dictionary. German fixtures use igerman98 20161207 with frami 20170109 in both the original ISO-8859-1 encoding and a documented UTF-8 conversion; French fixtures use Grammalecte Classique 7.7. The retained German and French hyphenation fixtures come from the stable LibreOffice 26.8.2.2 sources. `vendor/sources.json` records every test dictionary's source, version, derivation and checksum, and `THIRD_PARTY_NOTICES` retains the applicable upstream notices.

Run `npm run build`, `npm test`, and `npm run test:memory` after changing the bundled sources. The standalone memory harness checks the native backend with AddressSanitizer; on Linux it also enables UndefinedBehaviorSanitizer and leak detection. It requires a compiler with sanitizer support, including the C++ AddressSanitizer component on Windows.

## Usage

```js
const spellchecker = require("@lumine-code/native-spelling");

async function main() {
  spellchecker.setDictionary("en_US", spellchecker.getDictionaryPath());
  console.log(spellchecker.isMisspelled("worrd"));
  console.log(await spellchecker.checkSpellingAsync("hello worrd"));
}

main();
```

Create an isolated checker when separate dictionaries or custom words are needed:

```js
const checker = new spellchecker.Spellchecker();
checker.setSpellcheckerType(spellchecker.ALWAYS_USE_HUNSPELL);
checker.setDictionary("en_US", spellchecker.getDictionaryPath());
```

To load Hunspell off the JavaScript thread, call `await checker.loadHunspellAsync(language, directory)` on a fresh instance before selecting a backend. It resolves to `true` when ready. A missing or unsupported dictionary returns `false` and leaves the instance available for the next directory. If another operation initializes the instance first, the pending load rejects and preserves that choice. Use `setDictionary` to change a configured checker.

For large results, `await checker.checkSpellingOffsetsAsync(text)` returns a fresh `Uint32Array` of consecutive start and exclusive end offsets in UTF-16 code units. The pairs follow the same order as `checkSpellingAsync`.

The public methods are `setSpellcheckerType`, `loadHunspellAsync`, `setDictionary`, `isMisspelled`, `checkSpelling`, `checkSpellingAsync`, `checkSpellingOffsetsAsync`, `getCorrectionsForMisspelling`, `getAvailableDictionaries`, `add`, and `remove`.

On Windows, `await spellchecker.checkWindowsSpellingAsync(language, text)` opens the system dictionary, checks the text and releases the service on one background thread. An empty language selects the default. The result is a list of UTF-16 ranges, or `null` if the dictionary is unavailable.

## Contributing

Got ideas to make this package better, found a bug, or want to help add new features? Just drop your thoughts on GitHub. Any feedback is welcome!
