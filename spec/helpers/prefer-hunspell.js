"use strict";

// The test runner preloads this file before each test process imports the addon.
// This selects Hunspell for the portable dictionary tests on every platform.
//
// Cases that want the platform's own service ask for it explicitly with
// `ALWAYS_USE_SYSTEM`, which overrides this.
process.env.SPELLCHECKER_PREFER_HUNSPELL = "1";
