---
title: JavaScript API
description: Index all ten ESM entry points of glosslint, glossary readers, tree loaders, matcher, formatters and helpers.
navigation.order: 13
navigation.group: Reference
icon: i-lucide-braces
---

glosslint ships ESM with ten JavaScript entry points plus `glosslint/package.json`. An entry point is an import subpath exported by `package.json`.

## Entry points

| Import | Exports | Details |
| --- | --- | --- |
| `glosslint` | Readers, `defineCorpus`, matcher, `kindOf`, formatters, tools, `GlosslintConfigError`, `CONFIG_ERRORS`, core types | Below |
| `glosslint/eslint` | Default flat-config factory `glosslint(options?)`, `GlosslintEslintOptions` | [ESLint](/integrations/eslint), [Options](/integrations/options#eslint) |
| `glosslint/nuxt` | Default Nuxt 4 module, `ModuleOptions` | [Nuxt](/integrations/nuxt), [Options](/integrations/options#nuxt) |
| `glosslint/oxlint` | Default JS plugin `{ meta, rules }`, `GlosslintOxlintPlugin`, `GlosslintOxlintSettings` | [Oxlint](/integrations/oxlint), [Options](/integrations/options#oxlint) |
| `glosslint/x18n` | Default plugin factory `glosslint(options?)`, `GlosslintX18nOptions` | [x18n](/integrations/x18n), [Options](/integrations/options#x18n) |
| `glosslint/vitehub` | Default Vite plugin `glosslintConsole(options)` | [ViteHub](/integrations/vitehub), [Options](/integrations/options#vitehub) |
| `glosslint/vitehub/operations` | Default `operations(terms: TermReport[])` returning `[glosslint.list]`, which accepts only `{}` and returns the supplied reports, plus `TermReport` | [ViteHub](/integrations/vitehub) |
| `glosslint/console` | Default Vue component (`items: TermReport[]`, `query: string`) | [ViteHub](/integrations/vitehub) |
| `glosslint/presets/tech` | Default `Corpus` (477 `exact` terms, 7 allowed joined spellings) | [Use a preset](/guide/presets) |
| `glosslint/presets/inclusive` | Default `Corpus` (37 inclusive terms) | [Use a preset](/guide/presets) |
| `glosslint/package.json` | Package metadata JSON | Package root |

## Reading glossaries

The main entry point exports synchronous readers and folder-tree helpers.

| Function | Signature and behavior |
| --- | --- |
| `fromGlossary` | `fromGlossary(path?: string \| URL): Corpus`. Reads `.agents/glossary.md` by default (strings from `process.cwd()`, `URL` as file URL). Loads `G001`–`G003` as fixed. Throws `GlosslintConfigError` on `C009`, first `G004`–`G008`, or `C013`. |
| `readGlossary` | `readGlossary(text: string): { problems; corpus?; fixed? }`. Parses text in memory, checks `Only in` syntax while omitting `onlyIn` (no folder), sorts `problems` by line (including `G009`), sets `corpus` without `G004`–`G008` and sets `fixed` when canonical output differs without dropping text. |
| `doctorGlossaries` | `doctorGlossaries(options?: { root?: string \| URL }): { reports; overrides }`. Checks every glossary like `readGlossary`, adding `G010`, `C013`, `fixed` and `term`/`drop`/`unavoid` overrides. Read errors can throw. |

### fromGlossaries

```ts
function fromGlossaries(options?: { root?: string | URL }): GlossaryTree
```

A glossary tree (`GlossaryTree`) holds every `.agents/glossary.md` under `root` (default `process.cwd()`, skipping `node_modules`, `.git` and hidden folders). Its `files` array lists sorted absolute paths. Calling `chainFor(file)` returns glossaries reaching `file` (relative paths resolve from `root`) from root to nearest. Calling `corpusFor(file)` returns their merged corpus and reuses one object per chain. It throws like `fromGlossary` on invalid files, or `GLOSSLINT_C009` for `<root>/.agents/glossary.md` when none exist. A one-glossary tree matches `fromGlossary`. See [The glossary file](/guide/glossary#a-glossary-per-folder) and [A glossary per folder](/guide/folders).

```js [example.mjs]
import { readGlossary } from "glosslint";
console.log(JSON.stringify(readGlossary("# Words\n\n## Dock\n"), null, 2));
```

```sh
node example.mjs
```

```json [Output]
{
  "problems": [
    {
      "code": "GLOSSLINT_G001",
      "line": 1,
      "why": "The title is \"Words\", not \"Glossary\".",
      "fix": "Retitle it \"# Glossary\".",
      "fixable": true
    }
  ],
  "corpus": {
    "kind": "glosslint.corpus",
    "terms": [
      {
        "term": "Dock"
      }
    ],
    "allow": []
  },
  "fixed": "# Glossary\n\n## Dock\n"
}
```

## Matching, formatting and tools

A matcher (`Matcher`) is a compiled `Corpus` with readonly `corpus` and `check(text, kind?)`.

| Function | Signature and behavior |
| --- | --- |
| `defineCorpus` | `defineCorpus(input: CorpusInput): Corpus`. Validates and returns a frozen flat `Corpus` ([Corpus and term fields](/guide/corpus)). |
| `createMatcher` | `createMatcher(corpus: Corpus, options?: MatcherOptions): Matcher`. Pass `{ identifierAvoid: true }` to flag avoid words in `"identifier"` checks. |
| `check` | `check(matcher: Matcher, text: string, kind?: TextKind): Finding[]`. Calls `matcher.check(text, kind)` with default kind `"unknown"`. |
| `kindOf` | `kindOf(site: KindSite): TextKind`. Default classifier from `name`, closing punctuation and (when `shown` is `true`) length and capitals. Adapters call it unless custom `kindOf` returns a kind first. |
| `formatFinding` | `formatFinding(finding: Finding \| CliFinding, options?: FormatOptions): string`. Tree format with `term` and optional `why`, `fix` and `see` branches. `options.color` defaults to `false`. |
| `formatFindings` | `formatFindings(findings: (Finding \| CliFinding)[], options?: FormatOptions): string`. Joins trees with blank lines plus summary (`options.files` adds file count, `options.color` defaults to `false`). |
| `toJson` | `toJson(findings: CliFinding[], files: number, fixed?: number): CliReport`. Builds the JSON report from positioned `CliFinding[]`, counting files, findings, per-code totals and optional `summary.fixed`. |
| `testCorpus` | `testCorpus(corpus: Corpus): CorpusTestFailure[]`. Checks `examples.good` and `examples.bad` with `createMatcher(corpus)` and `kindOf({ text, shown: true })`. Returns one failure for each `good` example reported for its own term and each `bad` example missed for that term. |
| `printCorpus` | `printCorpus(corpus: Corpus, format: "md" \| "json"): string`. Markdown (detailed `##` sections plus bare terms under `## Spelling`) or pretty JSON `{ terms, allow }`. |
| `explain` | `explain(corpus: Corpus, query: string): string`. Matches term, abbreviation, locale form, avoid word, matcher findings or mentions, printing description, nuance, reason, avoid words, examples, links and related terms when present, or `No term in the corpus matches "<query>".`. |
| `termDecisions` | `termDecisions(term: Term): Record<string, TranslationDecision>`. Maps `translations` to `translate` (stripping full-string backticks) and lets `decisions` override by locale. |
| `toX18nGlossary` | `toX18nGlossary(corpus: Corpus, options?: X18nGlossaryOptions): X18nGlossaryEntry[]`. Converts non-preset terms, setting `doNotTranslate: true` for `exact` terms whose decisions all keep or have none. `note: "full"` (default) joins `description` and `nuance`. `note: "short"` omits `nuance` while still appending any `keep-gloss` notes after `description`. |

## Exported types

Except `TermReport` from `glosslint/vitehub/operations`, the main `glosslint` entry exports the types below. It also exports corpus types ([Corpus and term fields](/guide/corpus)), finding types ([Findings and fixes](/guide/findings)) and error exports ([Glossary and configuration errors](/guide/config-errors)). Adapter option types (`GlosslintEslintOptions`, `ModuleOptions`, `GlosslintOxlintPlugin`, `GlosslintOxlintSettings`, `GlosslintX18nOptions`) come from their entry points ([Integration options](/integrations/options)).

| Type | Shape |
| --- | --- |
| `CorpusTestFailure` | `{ term; example; expected: "finding" \| "none"; findings }` |
| `FormatOptions` | `{ color?: boolean; files?: number }` |
| `GlossaryOverride` | `{ kind: "term" \| "drop" \| "unavoid"; file; line; term; over: { file; line; term } }` |
| `GlossaryProblem` | `{ code; line; why; fix; fixable; term? }` |
| `GlossaryReport` | `{ file; problems: GlossaryProblem[]; fixed?: string }` |
| `GlossaryTree` | `{ files: readonly string[]; chainFor(file): readonly string[]; corpusFor(file): Corpus }` |
| `KindOf`, `KindSite` | `(site: KindSite) => TextKind \| undefined`, `{ text; name?; file?; shown? }` |
| `MatcherOptions` | `{ identifierAvoid?: boolean }` |
| `TextKind` | `"label" \| "header" \| "sentence" \| "comment" \| "identifier" \| "unknown"` |
| `X18nGlossaryEntry`, `X18nGlossaryOptions` | `{ term; translations?; forms?; note?; doNotTranslate? }`, `{ note?: "full" \| "short" }` |
| `TermReport` | `{ id; term; bad; casing; count; findings }` |
