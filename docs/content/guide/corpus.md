---
title: Corpus and term fields
description: Build a frozen Corpus with defineCorpus, look up all CorpusInput and Term fields, allow matching and merge order.
navigation.order: 10
navigation.group: Reference
icon: i-lucide-book-marked
---

A corpus is the validated, frozen `Corpus` (`{ kind: "glosslint.corpus", terms, allow, casing?, wholeLabel? }`) returned by `fromGlossary` or `defineCorpus`. Build one in TypeScript for `skip`, `wholeLabel` or merged corpora across packages. glosslint finds no config file automatically. Pass the corpus to each runner, or export it as default for CLI `--corpus <module>`.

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

export default corpus;
```

```sh
npx glosslint check docs --corpus ./glossary.ts
```

Calling `fromGlossary()` reads `.agents/glossary.md` from `process.cwd()`. Pass `fromGlossary(new URL("./docs/glossary.md", import.meta.url))` for another path. Calling `defineCorpus(input: CorpusInput)` validates eagerly and throws `GlosslintConfigError` ([Glossary and configuration errors](/guide/config-errors)). Bad field types throw `GLOSSLINT_C007` and bad `casing` throws `GLOSSLINT_C011`.

## `CorpusInput` fields

Calling `defineCorpus` requires a plain object. All fields are optional.

| Field | Type | Constraints and default |
| --- | --- | --- |
| `extends` | `Corpus[]` | Base corpora merged first (`fromGlossary(...)`, presets or `defineCorpus(...)`). Must be a list of corpora. |
| `terms` | `Term[]` | List of `{ term }` objects replacing matching keys from `extends`. |
| `allow` | `string[]` | Non-empty phrases never reported ([Allowing phrases](#allowing-phrases)). |
| `casing` | `Casing` | `Partial<Record<CasingKind, CaseStyle>>` (`label`, `header`, `sentence` → `title`, `sentence`, `lower`, `upper` or `as-written`). |
| `wholeLabel` | `boolean` | Checks every word of a `title` or `upper` label or header holding a `context` term. Off by default. |

## Term fields

Every `Term` requires `term` and accepts 16 optional fields, including `skip`, `decisions`, `patterns` and `hints`.

| Field | Type | Constraints and meaning |
| --- | --- | --- |
| `term` | `string` | Required string with letters or digits. |
| `description`, `nuance`, `why` | `string` | Meaning, nuance and rationale strings. |
| `abbr` | `string[]` | Non-empty abbreviations checked as `exact`. |
| `avoid` | `(string \| Avoid)[]` | Non-empty strings or `Avoid` (`{ word; why? }`) with string `why`. |
| `onlyIn` | `OnlyIn[]` | `OnlyIn` (`{ path; why? }`) with absolute `path`, like `fileURLToPath(new URL("./app/components/BatteryBadge.vue", import.meta.url))`, and string `why`. |
| `examples` | `{ good?: string[]; bad?: string[] }` | Object with lists of non-empty strings. |
| `links` | `Link[]` | `Link` (`{ title; url }`), both strings required. |
| `case` | `CaseMode` | `"exact" \| "spelling" \| "context"`. Defaults to `"spelling"` (`"context"` if `casing` is set). |
| `casing` | `Casing` | Per-term style object overriding corpus `casing`. |
| `skip` | `("lower" \| "upper")[]` | TypeScript-only whole-word casings that always pass (`tech` sets both). |
| `translations` | `Record<string, string>` | Locale-to-translation string map passed to x18n. |
| `decisions` | `Record<string, TranslationDecision>` | Locale map of `{ decision: "keep" }`, `{ decision: "keep-gloss", gloss }` (non-blank `gloss`) or `{ decision: "translate", target? }`, permitting only its own keys. |
| `forms` | `Record<string, string[]>` | Locale map of lists of nonblank forms for x18n and `explain`. |
| `patterns` | `Record<string, string[]>` | Locale map of lists of nonblank regex sources for diglot matching and accepted translations. |
| `hints` | `Record<string, string>` | Locale map of translator note strings. |

```js [example.mjs]
import { defineCorpus } from "glosslint";
console.log(JSON.stringify(defineCorpus({ terms: [{term: "Dock", skip: ["lower"], decisions: {fr:{decision:"translate",target:"borne"}}, hints:{fr:"la borne"}, patterns:{fr:["bornes?"]}}] }), null, 2));
```

```sh
node example.mjs
```

```json [Output]
{
  "kind": "glosslint.corpus",
  "terms": [
    {
      "term": "Dock",
      "skip": [
        "lower"
      ],
      "decisions": {
        "fr": {
          "decision": "translate",
          "target": "borne"
        }
      },
      "hints": {
        "fr": "la borne"
      },
      "patterns": {
        "fr": [
          "bornes?"
        ]
      }
    }
  ],
  "allow": []
}
```

## Allowing phrases

Findings inside an `allow` or `Allow:` phrase are dropped. Phrases match in any case, across spaces, hyphens and underscores, and with `s` or `es` plurals.

## Merge order

A term key is a term's lowercase letters and digits with internal ampersands kept. For example, `"Re-charge point"` and `"recharge point"` share a key, while `"Bike Gear"` and `"Bike & Gear"` do not.

1. `extends` merges left to right, with later corpora replacing earlier terms by key.
2. Own `terms` replace matching keys from `extends` whole without merging fields. Duplicate own keys throw `GLOSSLINT_C005` (`GLOSSLINT_G005` in Markdown).
3. `allow` lists concatenate, `extends` first and then own.
4. `casing` merges per kind (`label`, `header`, `sentence`), last wins. `wholeLabel` takes the last defined boolean.
