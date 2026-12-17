---
title: Share terms with translators
navigation.title: Share terms
description: Export shared x18n or per-locale diglot YAML and see which fields a merge updates or preserves.
navigation.order: 7
icon: i-lucide-languages
---

A shared x18n glossary is a YAML list of term entries shared across languages. A diglot glossary is a per-locale YAML `terms:` map of decisions, accepted forms, hints and source patterns. A merge edits the file in place: x18n keeps existing translations, while diglot overwrites `decision`, `target` and `gloss` and removes unused ones.

## Before you start

- Install `glosslint` and add [`Translations`, `Forms` and `Hints`](/guide/glossary#translations-and-forms) to `.agents/glossary.md`.

## x18n

The `glosslint export` command writes [`toX18nGlossary`](/guide/api) entries as YAML, or merges them into an existing file with `--merge`. Preset terms (`tech` and `inclusive`) are excluded, while your own term sharing a preset name stays. A locale with `keep` or `keep (gloss)` receives the term as its translation, and a bare `translate` receives none. Both `` `/pattern/` `` forms and `Hints` are omitted. A gloss appends after the description as `fr: keep, gloss as "couche"`, even with `--note short`.

Start from this glossary and shared YAML file.

```md [.agents/glossary.md]
# Glossary

## Server route
What: A handler that answers HTTP requests at a path.
How: An API route is a server route under `/api`.
Translations: fr: route serveur

## Prerender
What: Render a route to HTML at build time.
Forms:
- en: prerendering, prerendered

## NuxtApp
What: The per-request runtime app.
```

```yaml [../translations/glossary.yml]
# Shared terms, in x18n's glossary shape.
- term: Nuxt
  doNotTranslate: true
- term: prerendering
  translations:
    fr: prérendu
    de: Prerendering
```

Run `--merge` with `--note short`.

```sh
npx glosslint export --note short --merge ../translations/glossary.yml
```

```txt [Output]
../translations/glossary.yml: 3 terms merged, 2 added, 1 updated, 0 unchanged.
+ Server route
+ NuxtApp
~ prerendering (Prerender): note, forms
```

A second run changes no bytes.

```sh
npx glosslint export --note short --merge ../translations/glossary.yml
```

```txt [Output]
../translations/glossary.yml: 3 terms merged, 0 added, 0 updated, 3 unchanged.
```

Existing translations win. Only a different incoming value prints `!`. Missing forms in an existing locale are appended.

```yaml [glossary.yml]
- term: Server route
  translations:
    fr: trajet
- term: Prerender
  forms:
    en:
      - render
```

```sh
npx glosslint export --merge glossary.yml --source-locale en
```

```txt [Output]
glossary.yml: 3 terms merged, 1 added, 2 updated, 0 unchanged.
+ NuxtApp
~ Server route: note
~ Prerender: note, forms
! Server route: kept fr "trajet" over "route serveur" from the glossary
```

A match pairs a glossary term with a file entry sharing the term or a source-locale `forms` spelling (default `en`, set via `--source-locale`). Matching ignores case, spaces and hyphens while keeping other punctuation (`C#` does not match `C++`). Exact term matches win over forms (`Render` with form `Rendering` goes to `Render` when both exist).

| x18n field | Merge behavior |
| --- | --- |
| `term`, other fields | Matched entries keep their `term` and every field glosslint does not write. |
| `note` | Updated from `What` and `How` (or `What` with `--note short`) plus gloss notes. |
| `translations` | Adds missing locales only. Existing translations win. Only a different incoming value prints `!`. |
| `forms` | Adds missing locales and appends forms missing from existing locales. |
| `doNotTranslate` | On matched entries, added only if the file has no `translations` field. New exact terms without a translate decision can carry both the flag and keep translations. Stops if a `doNotTranslate: true` entry gets a translation differing from both terms after normalization (kept-term locales agree). |
| Layout | New terms append at the end. Comments, order and untouched formatting stay. Prints summary, `+`, `~` and `!`. |

## diglot

Run `glosslint export --diglot <locale>` to export a locale's diglot glossary from `Translations`, `Forms` and `Hints`. Only terms with an entry for `<locale>` in `Translations` are exported. A `Case: exact` term without one stays in the shared x18n file.

Run the export in [`examples/basic`](https://github.com/words-with-agents/glosslint/tree/main/examples/basic).

```sh
npx glosslint export --diglot fr
```

```yaml [Output]
terms:
  - term: Week Pass
    match: \b(?:weekly[- ]?tickets|weekly[- ]?ticket|Week[- ]?Passing|Week[- ]?Passed|Week[- ]?Passes|Week[- ]?Pass|WPs|WP)\b
    decision: keep-gloss
    gloss: abonnement hebdomadaire
  - term: Dock
    match: \b(?:Docking|Docked|Docks|racks|bays|Dock|rack|bay)\b
    note: "Feminine: la borne."
    decision: translate
    target: borne
    accept:
      - bornes
```

In a diglot entry, `accept` lists alternate target-language forms and regex patterns allowed for `translate` decisions. Merging with `--merge <file>` matches by term then source-locale form and keeps the file's `term` spelling. CRLF line endings stay intact, and a second merge changes no bytes.

> [!WARNING]
> A diglot merge overwrites `decision`, `target` and `gloss` and removes unused ones. Run it on tracked files or a copy.

```yaml [../translations/fr/glossary.yml]
terms:
  - term: dock
    match: \bdocks?\b
    decision: keep
```

```sh
npx glosslint export --diglot fr --merge ../translations/fr/glossary.yml
```

```txt [Output]
../translations/fr/glossary.yml: 2 terms merged, 1 added, 1 updated, 0 unchanged, 1 kept `match`.
+ Week Pass
~ dock: note, decision (was keep), target, accept
```

```sh
npx glosslint export --diglot fr --merge ../translations/fr/glossary.yml
```

```txt [Output]
../translations/fr/glossary.yml: 2 terms merged, 0 added, 0 updated, 2 unchanged, 1 kept `match`.
```

| Diglot field | Generated value | Merge ownership |
| --- | --- | --- |
| `decision`, `target`, `gloss` | `keep`, `keep-gloss` with `gloss`, or `translate` with `target` (none for bare `translate`). | Glosslint overwrites `decision`, `target` and `gloss`, removing a `target` or `gloss` the new decision no longer uses. Updates print `~ <term>: <changes>` (such as `decision (was keep)`). |
| `accept` | For `translate` only: escaped locale `Forms` (outer backticks stripped) and `` `/pattern/` `` verbatim. | Owned by glosslint. Appends missing patterns and removes none. |
| `note` | Locale `Hints` item. | Owned by glosslint when a hint exists, otherwise file's note stays. |
| `match` | Whole-word regex of term, abbreviations, source-locale `Forms` and `Avoid` words, with plurals when ending in a letter or digit. Non-exact terms starting and ending with a letter or digit also add `ed` and `ing` to the term and source-locale `Forms`. Literal spellings go longest first with optional space or hyphen, followed by source-locale `` `/pattern/` `` entries. | File keeps its own `match` or absence. `` kept `match` `` counts only entries with both file and generated `match` defined and different. New terms get generated `match`. |
| `caseSensitive` | `true` on `Case: exact` terms only. | File keeps its own value or absence. New terms get generated value. |
| Layout | New terms append at the end. | Unmatched entries, `style`, other keys, comments and order stay. |

## Merge errors

Every failure below exits `2` and writes nothing.

| Failure | Condition and message |
| --- | --- |
| Missing file | `--merge` needs an existing file (`The x18n glossary "<path>" does not exist.` or `The diglot glossary "<path>" does not exist.`). |
| Bad `--diglot` locale | Missing value (``option `--diglot <locale>` value is missing.``), non-string or non-BCP 47 locale (`--diglot needs a locale.` or `--diglot is "<value>", which is not a BCP 47 locale.`), or no term has `<locale>` (`No term in the glossary has <locale> in Translations.`). |
| Invalid YAML | Fails with `GLOSSLINT_ERROR`, `Not valid YAML: <message>` and filename. |
| Wrong x18n shape | Non-list top level (``The file is not a list of glossary entries, such as `- term: Nuxt`.``) or a matched entry with a non-map `translations` or `forms` field that the merge needs to extend (`"<key>" of "<term>" is not a map of locales.`). |
| Wrong diglot shape | Top-level x18n list (suggests the locale file), non-map document (``The file is not a diglot glossary, a map with `terms:`.``), non-list `terms` (``The file's `terms` is not a list of entries, such as `- term: layer`.``), or a matched entry with a non-list `accept` when the merge supplies patterns (`"accept" of "<term>" is not a list of patterns.`). |
| Ambiguous matches | Term matches multiple entries (`"<term>" matches <count> entries: <names>.`) or two terms match one entry (`"<term1>" and "<term2>" both match the entry <entry>.`). |

## Next

- [Command line](/integrations/cli#export), flags for `glosslint export`
- [Check source messages with x18n](/integrations/x18n), wire `toX18nGlossary` in `x18n.config.ts`
- [The glossary file](/guide/glossary#translations-and-forms), write `Translations`, `Forms` and `Hints`
