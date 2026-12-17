---
title: Casing and text kinds
description: Choose spelling, exact or context casing per term, see how glosslint classifies text kinds and configure styles.
navigation.order: 5
navigation.group: Concepts
icon: i-lucide-case-sensitive
---

Set `Case:` per term in `.agents/glossary.md` to control capitalization. Use `Casing:` at glossary or term level for text-kind styles, and `wholeLabel` in [`defineCorpus`](/guide/corpus) to style whole labels or headers.

```md [.agents/glossary.md]
# Glossary

Casing: header upper

## Day Pass (DP)
Case: context
```

```js [example.mjs]
import { fromGlossary, createMatcher } from "glosslint";
const matcher = createMatcher(fromGlossary());
console.log(JSON.stringify(["label", "header", "sentence"].map(kind => matcher.check("Day pass", kind).map(f => f.fix.replace)), null, 2));
```

```sh
node example.mjs
```

```json [Output]
[
  [
    "Day Pass"
  ],
  [
    "DAY PASS"
  ],
  []
]
```

## Case modes

| Mode | Rule | Example |
| --- | --- | --- |
| `spelling` | Default. Checks splits and hyphens while keeping capitals. | `"Check-out"` → `"Checkout"`, `"check-out"` → `"checkout"` |
| `exact` | One form everywhere. | `"E-bike"`, `"Ebike"` → `"eBike"` |
| `context` | Capitals follow the text kind. | `"Buy a day pass"` → `"Buy a Day Pass"` on a button, lowercase in a sentence |

In `.agents/glossary.md`, a name with a capital right after a letter (`eBike`, `SOS`) infers `exact` when it has no term-level `Case:` or `Casing:`. Other names default to `spelling`. Term-level `Casing:` without `Case:`, or `casing` without `case` on a term in `defineCorpus`, implies `context`.

Every term matches `s` or `es` plurals. Outside `exact`, terms match `ed` and `ing` forms, and an `ing` term matches its stem (`Prerendering` fixes `"pre-rendered"` to `"prerendered"` and `"pre-renders"` to `"prerenders"`). Only spelling is checked on `ed` and `ing` forms, never casing, so `"Another Day Passed"` in a label passes. Doubled consonants like `"shipped"` are not read.

A one-word `exact` name like `NuxtApp` skips spaced words (`"a Nuxt app"` passes, `"Nuxt-app"` fails). One-letter words still count, so `"E Bike"` becomes `"eBike"`. List spaced forms under `Avoid:` to flag them, as `tech` does with `web assembly` for `WebAssembly`.

An abbreviation is a short form in heading parentheses like `DP` for `Day Pass`. Abbreviations always check as `exact`, except all-lowercase forms pass (`"dp"` passes, `"Dp"` fails).

## How glosslint picks a text kind

A text kind classifies where a string sits so `context` terms apply the right capitals. Name matching, sentence openers and Title Case assume English source text.

| Text kind | Placement rules |
| --- | --- |
| `header` | Column or section header. Whole key words include `header`, `column`, `col` or `th` (`headerName`), max 7 words, no closing `.`, `!` or `?`. Also Vue `<template #header>`. Markdown rows starting with `\|` after indentation split into cells, and the row directly above the delimiter is a `header`. |
| `label` | Short UI name. Whole key words include `label`, `title`, `subtitle`, `button`, `tab`, `heading`, `subheading` or `h1`–`h6`, or the last word is `name`, max 7 words, no closing stop. Also Vue `<h2>` and Markdown headings. |
| `sentence` | Body prose. Whole key words include `description`, `tooltip`, `text`, `message`, `intro`, `outro`, `hint`, `explanation`, `body` or `help`, or string ends in `.`, `!` or `?`. A trailing sentence word takes priority over header and label keys (`headerTooltip` is a sentence). Also Markdown paragraphs and list items. |

In `.md` and `.markdown`, body text starts a new paragraph after Comark markup. A Comark `title` prop ending in `.`, `!` or `?` is a sentence. Longer titles without a closing stop fall back to shape.

A guessed kind comes from text shape when shown text (template text, YAML values or long props) has no decisive name. Without a closing stop, shown text is a label when in Title Case or up to four words without a sentence opener (`"There is"`, `"This"`, `"Are you"`). Otherwise it is a sentence. Comments and unplaced strings skip `context` checks.

For a `context` term's autofix on a guessed text kind, ESLint and Oxlint offer a suggestion, x18n drops `safe`, and CLI `--fix` skips it. In JSON, `fix.kind` still reads `"autofix"`. CLI `--fix` also requires a differing literal match ([Command line](/integrations/cli#fixing-findings)).

Run this `--fix` example in a fresh project with only these two files:

```md [.agents/glossary.md]
# Glossary

## Checkout
Case: spelling

## eBike
Case: exact

## Day Pass (DP)
Case: context
```

```md [docs/props.md]
::card{title="Buy a day pass"}
::

::card{title="Buy a Day Pass!"}
::

::card{description="Buy a Day Pass!"}
::

::card{label="Day pass"}
::

::card{title="Buy a Day Pass for your ride tomorrow"}
::
```

```sh
npx glosslint check docs --fix --format json
```

```json [Output]
{
  "findings": [
    {
      "code": "GLOSSLINT_CASE",
      "file": "docs/props.md",
      "line": 13,
      "column": 21,
      "start": 162,
      "end": 170,
      "text": "Day Pass",
      "message": "\"Day Pass\" is written \"day pass\" in sentences.",
      "fix": {
        "kind": "autofix",
        "replace": "day pass",
        "result": "::card{title=\"Buy a day pass for your ride tomorrow\"}"
      },
      "term": {
        "term": "Day Pass"
      }
    }
  ],
  "summary": {
    "files": 1,
    "findings": 1,
    "fixed": 4,
    "GLOSSLINT_TERM": 0,
    "GLOSSLINT_AVOID": 0,
    "GLOSSLINT_CASE": 1
  }
}
```

### Overriding with `kindOf`

In [ESLint](/integrations/eslint) and [x18n](/integrations/x18n), `kindOf({ text, name, file, shown })` runs first. Return any [`TextKind`](/guide/api#exported-types) (such as `"label"`, `"header"`, `"sentence"` or `"unknown"`) to bypass guessing, or `undefined` to defer. Because the kind is not guessed, `context`-term autofixes stay automatic on fixable sites while suggestions stay manual. [Oxlint](/integrations/oxlint) lacks this option.

```ts
kindOf: ({ name, file }) => (file?.includes("/charts/") && name === "text" ? "label" : undefined),
```

## Case styles and `wholeLabel`

A style defines how a `context` term is capitalized in one text kind.

| Style | `Day Pass` becomes |
| --- | --- |
| `title` | `Day Pass` (default in labels and headers) |
| `sentence` | `day pass`, or `Day pass` at sentence start (default in sentences) |
| `lower` | `day pass` |
| `upper` | `DAY PASS` |
| `as-written` | As written in the corpus |

Headers inherit the label style unless set. Words with an inner capital like `eBike` keep it except in `upper`. In any kind styled `upper`, all-caps forms pass for `exact` terms and abbreviations (`EBIKE`, `DP`). Per-term `Casing:` takes `<kind> <style>` pairs and overrides the glossary. Under glossary `Casing: header upper`, `## Ride history` with `Casing: label as-written` stays as written in labels, lowercase in sentences and `"RIDE HISTORY"` in headers.

By default, only the term is checked (`"Day pass price"` → `"Day Pass price"`). Setting `wholeLabel: true` in [`defineCorpus`](/guide/corpus) (no glossary field) checks every word of a `title` or `upper` label or header holding a `context` term in one fix (`"Day Pass Price"`). In `title` style, small words (`"a"`, `"of"`) stay lowercase unless first or after a dash or colon. Text in parentheses keeps its case.

```ts
import { defineCorpus, fromGlossary } from "glosslint";

const corpus = defineCorpus({ extends: [fromGlossary()], wholeLabel: true });
```

## Related

- [The glossary file](/guide/glossary), `Case` and `Casing` syntax
- [Corpus and term fields](/guide/corpus), `wholeLabel` and `casing` in code
- [Integration options](/integrations/options), `kindOf` in ESLint and x18n
