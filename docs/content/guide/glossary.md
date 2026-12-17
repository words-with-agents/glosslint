---
title: The glossary file
description: Define terms, avoid words, casing rules, Only in paths and translation fields in .agents/glossary.md.
navigation.order: 9
navigation.group: Reference
icon: i-lucide-file-text
---

`.agents/glossary.md` defines your product vocabulary for people, coding agents and glosslint. Open a glossary with your team in the [glossary viewer](/viewer) using a GitHub repo, path or link. Paste or drop a private file to read every term expanded in your browser. Use **Share link** to copy a URL carrying the compressed file after `#`.

```md [.agents/glossary.md]
# Glossary

<!-- Format and checks: https://glosslint.wordswithagents.com/guide/glossary -->

The words the rider app and the help center use.

Presets: tech, inclusive
Allow: check out our, roof rack
Casing: label sentence, header title

## Dock
What: A powered stand where one bike is locked.
How: A station is a group of docks. Say dock for one stand.
Why: Riders read "dock" on the stand itself.
Avoid:
- rack: Racks are unpowered.
- bay
Good:
- Return the bike to any dock
Bad:
- Return the bike to any rack
Links:
- [Docks](https://example.com/docs/docks)

## eBike

## Day Pass (DP)
Case: context
```

```sh
npx glosslint doctor
```

```txt [Output]
No problems in .agents/glossary.md.
```

## Corpus fields

A corpus field is an optional file-level setting above the first `##` heading. Text and HTML comments between `# Glossary` and the first field are an ignored introduction where you can link this page. Comments among fields, inside a term, or unclosed (`<!--` without `-->`) fail with `GLOSSLINT_G004`. Move them to the introduction or remove them.

| Field | Format | What it does |
| --- | --- | --- |
| `Presets` | comma or `-` list | Merges `tech` or `inclusive` before your terms so yours win ([Use a preset](/guide/presets)). |
| `Allow` | comma or `-` list | Phrases never flagged (`check out` in `"check out our"`, `rack` in `"roof rack"`). |
| `Casing` | comma or `-` list | `<kind> <style>` pairs for `Case: context` terms ([Casing and text kinds](/guide/casing)). |
| `Covers` | comma or `-` list | Extends the glossary to extra root-relative folders ([A glossary per folder](#a-glossary-per-folder)). |
| `Parent` | `none` | Starts a fresh chain inheriting nothing from parent folders ([A glossary per folder](#a-glossary-per-folder)). |

## Term fields

Each `##` heading starts one term. A term field configures that term, and every field is optional so `## eBike` works alone. Options without Markdown fields (`skip`, `wholeLabel`, merging corpora) live in [`defineCorpus`](/guide/corpus).

| Field | Format | What it does |
| --- | --- | --- |
| `What` | text | Definition printed on every finding for the term. |
| `How` | text | Nuance distinguishing nearby terms, appended to ESLint and Oxlint messages and fallback `why`. |
| `Why` | text | Rationale in `glosslint explain` and fallback reason for `Avoid` entries. |
| `Avoid` | comma or `-` list | Words flagged instead of the term ([Avoid entries](#avoid-entries)). |
| `Only in` | comma or `-` list | Files or folders allowed to write the term as a whole string ([Only in](#only-in)). |
| `Good` | `-` list | Phrases that must pass for this term. |
| `Bad` | `-` list | Phrases that must trigger a finding for this term. |
| `Links` | `-` list | `[title](url)` links (`http://` or `https://`). Findings print the first URL. |
| `Case` | value | `spelling` (default), `exact` or `context` ([Casing and text kinds](/guide/casing)). |
| `Casing` | comma or `-` list | Per-term override. Without `Case`, treats the term as `context`. |
| `Translations` | comma or `-` list | Per-locale translation or decision ([Translations and forms](#translations-and-forms)). |
| `Forms` | `-` list | Per-locale alternate forms or regex patterns ([Translations and forms](#translations-and-forms)). |
| `Hints` | `-` list | Per-locale translator notes ([Translations and forms](#translations-and-forms)). |

| Heading rule | Behavior |
| --- | --- |
| Inner capital | Without a term-level `Case` or `Casing`, names with a capital right after a letter (`eBike`, `SOS`) infer `Case: exact`. |
| Abbreviations | Trailing parentheses accept comma-separated abbreviations only (`(DP, D)`), each one uppercase letter or a word with an inner capital (`DP`, `D`, `eB`), checked `exact`. Notes like `(day ticket)` fail with `GLOSSLINT_G007`. |
| Term identity | `Day Pass`, `day-pass` and `dayPass` share one term. An ampersand separates `Bike & Gear` from `Bike Gear`. |

## Avoid entries

Write each entry as `word` or `word: reason` (split at `: `), inline or under `-` bullets. Wrap commas or colons in backticks, like ``Avoid: rack, stand, `bay, berth`: Old words.`` or ``- `zone: west`: Retired name.``.

| Rule | Behavior |
| --- | --- |
| Reason order | Entry reason first, then `Why`, then `How`. |
| Ampersands | `Bike & Gear` matches `Bike&Gear` and `Bike & Gear`, not `Bike Gear`. |
| Plurals and endings | Matches `s`/`es` plurals (`rack` → `"racks"` suggests `"docks"`). An `ed`/`ing` avoid word whose term ends in the same word without it keeps that ending (`automatically imported` under `Auto-import` → `"auto-imported"`). |
| Conflicts and splits | Matching the term or another term in the same file is `GLOSSLINT_G008` (use `Case: exact` for capitals). A split spelling of a term form (`pre-rendered` under `Prerendering`) reports `GLOSSLINT_TERM` with the entry reason while `"prerendered"` passes. |

## Only in

An `Only in` path names a file or folder allowed to write the term as a whole string, with an optional `: reason` printed in the finding, split like an avoid entry. Paths start in the folder holding `.agents`, or the glossary's folder outside `.agents`. Missing paths fail with [`GLOSSLINT_C013`](/guide/config-errors#corpus-and-cli-codes). Paths cannot name a drive, be absolute, hold `..`, name root or use `*`, `?` or braces. Routes like `pages/[id].vue` are valid. See [`glosslint/only-in`](/integrations/rules#glosslintonly-in).

## Translations and forms

glosslint sends translations and plain forms to [x18n's glossary](/integrations/export#x18n). Regex patterns and hints go to [diglot](/integrations/export#diglot). Each item is `locale: value` with a BCP 47 tag (`fr`, `de`, `pt-BR`). A translation decision tells translators whether to translate or keep a term. A gloss explains a kept term. A form is an alternate locale spelling (`Forms`), a pattern is a backticked regex `` `/calques?/` `` compiled with `u` (bare `/api/` stays plain), and a hint is a translator note (`Hints`).

| Field or value | Syntax and validation |
| --- | --- |
| `Translations` target | One translation per locale, inline (`Translations: fr: route serveur, de: Server-Route`) or `-` list. Backticks make values literal (`` `keep` `` → `"keep"`). |
| `keep`, `keep (couche)`, `translate` | Keep as written, keep with a gloss (commas allowed: `fr: keep (couche, calque)`), or translate with no target. |
| `Forms` and `Hints` | Always `-` lists (inline `Forms` is fixable `GLOSSLINT_G003`). Comma-separated forms per locale (backticks for commas). Bad/missing tag, empty value, empty `keep ()` or bad regex blocks with `GLOSSLINT_G006`. Duplicate locale in one field blocks with `GLOSSLINT_G005`. |

## Layout

Keep Prettier and other Markdown formatters off `.agents/glossary.md` because they reflow lines and indent fields after lists. Run `glosslint doctor --fix` to restore canonical layout.

| Rule | Detail |
| --- | --- |
| Spacing and bullets | Start with `# Glossary` and a blank line. One field per line, no blank lines between a heading and its fields or between fields, one blank line before each `##` and after the intro. Use `-` bullets (`*`/`+` are fixable `GLOSSLINT_G003`). `Good`, `Bad`, `Links`, `Forms` and `Hints` are always `-` lists. |
| Wrapping | Text fields can span paragraphs. `Word:` continues text within a paragraph but starts an unknown field after a blank line. Exact and near-miss field names start fields even after bullets. Indented lines, including near-misses, wrap inline lists unless they name a field exactly. Unindented `Word:` after an inline list (`Allow: text`) is `GLOSSLINT_G004`. Comma-list values wrap inside an open backtick span or `Translations` gloss parenthesis that closes before the next field, or after a trailing comma (where an unindented 3+-letter word one edit from a field name like `Preset:` is `GLOSSLINT_G004`, while `ja: ドック` still wraps). |

## A glossary per folder

Place `.agents/glossary.md` in any subfolder, extend it with `Covers:` and isolate fixtures with `Parent: none`. See [A glossary per folder](/guide/folders) and [`fromGlossaries`](/guide/api#fromglossaries).
