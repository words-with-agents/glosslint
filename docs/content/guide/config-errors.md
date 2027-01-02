---
title: Glossary and configuration errors
navigation.title: Config errors
description: "Reference for glosslint G001 to G010, C001 to C013, USAGE and ERROR codes, their causes, remedies and effects."
navigation.order: 12
navigation.group: Reference
icon: i-lucide-shield-alert
---

A config error is a `GlosslintConfigError` (`Error` subclass constructed with `{ code, why, fix, term? }`) thrown on load. Calls to `defineCorpus`, `fromGlossary`, `fromGlossaries`, ESLint, Oxlint, x18n and Nuxt throw it with readonly `code`, `why`, `fix` and optional `term`. Its `message` is `why`, plus ` (term "<term>")` when `term` is set.

The `CONFIG_ERRORS` object maps error names to `GLOSSLINT_C001`–`C009` and `C011`–`C013`. Codes `GLOSSLINT_C010`, `GLOSSLINT_USAGE` and `GLOSSLINT_ERROR` are CLI-only. Config and usage errors exit `2`. With `--format json`, stdout carries an `error` object with `code`, `message`, `fix` and optional `term` and `corpus`. Otherwise stderr shows plain lines for agents or a tree for people (`[CODE] why`, `fix`, `term` unless quoted in `why`, and `corpus` for module errors when present). YAML validation failures during a merge print a `[GLOSSLINT_ERROR]` tree with a fix. Unexpected failures print one `[GLOSSLINT_ERROR]` line. Both exit `2`. Lint findings, `doctor` problems, test failures and unmatched `explain` queries exit `1`.

Run both examples from the [quick start](/guide/installation) project root with `"type": "module"` in `package.json`. The second example reads `.agents/glossary.md`.

```ts [bad.corpus.ts]
import { defineCorpus, fromGlossary } from "glosslint";
export default defineCorpus({ terms: [{ term: "Dock", avoids: ["rack"] }] });
```

```sh
npx glosslint check docs --corpus ./bad.corpus.ts
```

```txt [Output]
[GLOSSLINT_C001] Unknown field "avoids" in term "Dock".
├▶ fix: Rename it to "avoid".
╰▶ corpus: bad.corpus.ts
```

## Glossary problem codes

Calling `readGlossary` returns `GLOSSLINT_G001`–`G009` as `GlossaryProblem` (`{ code, line, why, fix, fixable, term? }`), and `doctorGlossaries` adds `G010`. A fixable problem (`G001`–`G003`) still lets `fromGlossary`, ESLint, Oxlint and `check` load the file as fixed, and `doctor --fix` rewrites it. A blocking problem (`G004`–`G008`) stops loading and leaves files untouched under `doctor --fix`. On a blocking problem, `fromGlossary` throws `GlosslintConfigError`. Commands loading the glossary exit `2` with the first blocking problem's `path:line` and fix. If more remain, the CLI adds their count and the `doctor` command. `doctor` itself reports problems and exits `1`.

| Code | Effect | Cause and remedy |
| --- | --- | --- |
| `GLOSSLINT_G001` | Fixable | Missing `# Glossary` or wrong H1 (`# Bike words`). Retitle or run `doctor --fix`. |
| `GLOSSLINT_G002` | Fixable | Wrong field case (`what:`) or close typo (`Avod:`). Rename or run `doctor --fix`. |
| `GLOSSLINT_G003` | Fixable | Layout mismatch: blank line after term heading or between fields, `*`/`+` bullets, split list, mixed inline and bullet comma field, inline item on `-`-only field (`Good`, `Bad`, `Links`, `Forms`, `Hints`), bare URL (becomes `[url](url)`), field order, CRLF, trailing spaces or final newline. Run `doctor --fix`. |
| `GLOSSLINT_G004` | Blocking | Unknown field (`Note: Only powered stands count.`, `Parents:` in a term), misplaced field (corpus field like `Parent:` in a term, term field before `##`), second `#`, HTML comment outside intro or unclosed, stray text/list, table, fence or `###`–`######`. Move to valid field, reword or remove. |
| `GLOSSLINT_G005` | Blocking | Duplicate term key (`## Station` and `## station`), duplicate field in one section, or duplicate case-insensitive locale in `Translations`, `Forms` or `Hints`. Merge duplicates (put a locale's forms on one comma line). |
| `GLOSSLINT_G006` | Blocking | Any empty field or list item, or invalid `Presets` (not `tech`/`inclusive`), `Case` (`exact`/`spelling`/`context`), `Casing` (`<kind> <style>`), `Covers`, `Parent`, `Avoid` (no letters/digits), `Only in` (absolute, `..`, root, glob), `Links` (neither `[title](http(s)://...)` nor a bare http(s) URL) or `Translations`/`Forms`/`Hints` (bad BCP 47 tag, empty value, empty `keep ()`, bad regex). Fix or remove ([The glossary file](/guide/glossary#term-fields)). |
| `GLOSSLINT_G007` | Blocking | Heading without words (`## ---`) or non-abbreviations in parentheses (`## Day Pass (day ticket)`). Keep abbreviations only ([The glossary file](/guide/glossary#term-fields)) and move notes to `How:`. |
| `GLOSSLINT_G008` | Blocking | `Avoid` matches its term or another term in the same file (`## Dock` avoiding `station` beside `## Station`). Remove conflict or use `Case: exact`. |
| `GLOSSLINT_G009` | `doctor` exits `1` | `Good` example flagged or `Bad` missed against the file and its `Presets`. Adjust avoid word or example. `fromGlossary` and `check` skip examples. |
| `GLOSSLINT_G010` | `doctorGlossaries` | Same term from two glossaries at one depth via `Covers` (like `packages/queue` covering `docs/queue` beside `docs/queue/.agents/glossary.md`). Define once or remove `Covers`. `fromGlossaries` merges in path order. |

## Corpus and CLI codes

| Code | `CONFIG_ERRORS` | Cause and remedy |
| --- | --- | --- |
| `GLOSSLINT_C001` | `unknownField` | Unknown field in corpus input, term, avoid, `onlyIn`, link or `examples`. Fix suggests closest field or lists valid names ([Corpus and term fields](/guide/corpus#term-fields)). |
| `GLOSSLINT_C002` | `missingTerm` | Term omits `term`, is not a string, or has no letters or digits (`"--"`). |
| `GLOSSLINT_C003` | `badCase` | `case` is not `"exact"`, `"spelling"` or `"context"` (`"title"`). Use `casing` for styles. |
| `GLOSSLINT_C004` | `avoidIsTerm` | Avoid word equals term after trim, collapsed spaces and lowercasing (`"ebike"` for `eBike`). Alternate spellings sharing a key (`"check-out"` for `Checkout`) pass. |
| `GLOSSLINT_C005` | `duplicateTerm` | Two entries in one `terms` list share a key (`"Day Pass"`, `"day-pass"`). Replacing an `extends` term is allowed. |
| `GLOSSLINT_C006` | `badSkip` | `skip` is not an array or holds values other than `"lower"` or `"upper"` (`"title"`). |
| `GLOSSLINT_C007` | `badType` | Wrong field type (`abbr: "DP"`, non-boolean `wholeLabel`, link missing `title` or `url`). |
| `GLOSSLINT_C008` | `notCorpus` | `extends` entry or `--corpus` default export is not a corpus. End the module with `export default defineCorpus({ ... })`. |
| `GLOSSLINT_C009` | `noGlossary` | Missing `.agents/glossary.md` (`No glossary at .agents/glossary.md.`), missing `--glossary` (`The glossary "missing.md" does not exist.`), missing `fromGlossary`/`fromGlossaries` file, or unresolved `--corpus` path/package (suggests install for packages). |
| `GLOSSLINT_C010` | CLI-only | Importing a `--corpus` module failed (`Could not load <file>: <error>`), for example on syntax or imports. A `GlosslintConfigError` keeps its own code. |
| `GLOSSLINT_C011` | `badCasing` | `casing` is not an object, or has an unknown kind or style (`"caps"`). |
| `GLOSSLINT_C012` | `glossaryAndCorpus` | ESLint, x18n or Nuxt received both `glossary` and `corpus`. Keep one. Nuxt throws `GLOSSLINT_C012`, prints its own message without the code and exits `1` in `prepare` and `build`. |
| `GLOSSLINT_C013` | `onlyInMissing` | Missing `Only in` path (`BateryBadge.vue`). `fromGlossary` and `fromGlossaries` throw, CLI and `doctorGlossaries` report it, and Nuxt warns and skips the glossary because a wrong path would flag the term in its own file. |
| `GLOSSLINT_USAGE` | CLI-only | Invalid flags, arguments or paths (such as `--corpus` with `--glossary` or unknown `--format`). Parser errors suggest `glosslint --help`. Other usage errors give a specific remedy. |
| `GLOSSLINT_ERROR` | CLI-only | Other failure such as an unreadable file. Exits `2`. With `--format json`, read `error.message` on stdout. |

With `.agents/glossary.md` present, omitting `export default` fails with `GLOSSLINT_C008`:

```ts [glossary.ts]
import { defineCorpus, fromGlossary } from "glosslint";

const corpus = defineCorpus({
  extends: [fromGlossary()],
  terms: [
    {
      term: "Dock",
      description: "A powered stand where one bike is locked.",
      nuance: "A station is a group of docks.",
      why: 'Riders read "dock" on the stand itself.',
      avoid: [{ word: "rack", why: "Racks are unpowered." }, "bay"],
      examples: { good: ["Return the bike to any dock"], bad: ["Return the bike to any rack"] },
      links: [{ title: "Docks", url: "https://example.com/docs/docks" }],
      translations: { de: "Dock" },
      forms: { de: ["Dockingstation", "Dockingstationen"] },
    },
  ],
  wholeLabel: true,
});
```

```sh
npx glosslint check docs --corpus ./glossary.ts
```

```txt [Output]
[GLOSSLINT_C008] glossary.ts does not export a corpus as its default export.
├▶ fix: End the module with `export default defineCorpus({ … })`.
╰▶ corpus: glossary.ts
```
