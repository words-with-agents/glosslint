---
title: ESLint and Oxlint rules
navigation.title: Lint rules
description: Reference for the five glosslint ESLint and Oxlint rules, their default severities, fix behavior and Only in limits.
navigation.order: 8
navigation.group: Reference
icon: i-lucide-scale
---

`glosslint/eslint` default-exports a flat config factory that registers the five rules. `glosslint/oxlint` default-exports the plugin object directly (`{ meta: { name: "glosslint" }, rules: { term, avoid, comment, identifier, "only-in" } }`). Both run the same rules and skip the same strings, comments and identifiers ([Ignored text](/guide/ignored-text)). Autofixes apply through `eslint --fix` or `oxlint --fix`.

Each diagnostic is one line joining the headline, the avoid or term reason, `Term: description`, the nuance and `See <url>` for the fields that exist.

Autofixes and suggestions require a safely editable source range. For example, Vue text containing HTML entities can produce a finding without a fix.

| Rule | ESLint default | Sites and codes | `--fix` in ESLint and Oxlint |
| --- | --- | --- | --- |
| `glosslint/term` | `error` | `GLOSSLINT_TERM` and `GLOSSLINT_CASE` in JS/TS string and template literals, plus (in ESLint) Vue template text, static attributes and YAML or JSON string values. | Autofixes spelling and casing. Offers an editor suggestion instead (left alone by `--fix`) when a `context` term's kind was guessed from text shape. |
| `glosslint/avoid` | `error` | `GLOSSLINT_AVOID` in the same string positions as `glosslint/term`. | Never autofixes. Offers an editor suggestion when the source range is editable. |
| `glosslint/comment` | `error` | All three codes in JS/TS line and block comments plus (in ESLint) Vue HTML comments. Checks spellings, avoid words and `exact` or abbreviation casing while ignoring `context` casing. | Autofixes spelling and casing. Offers suggestions for avoid words (left alone by `--fix`). |
| `glosslint/identifier` | `warn` | Checks how declared variable, function, parameter, class and property names split multi-word non-`exact` terms, preserving camel, snake, kebab or `SCREAMING_SNAKE` style. Checks avoid words only when `identifierAvoid` is `true`. | Never autofixes. The message names the rename. |
| `glosslint/only-in` | `error` | `GLOSSLINT_ONLY_IN` for a term's whole string outside files its [`Only in`](/guide/glossary#only-in) lists. | Never autofixes. The message names the allowed files. |

## `glosslint/only-in`

`glosslint/only-in` reports a term's label in any file its [`Only in`](/guide/glossary#only-in) field does not list, and does nothing for a glossary with no `Only in` field. Its message prints the listed paths followed by the entry's reason, such as ``"Low Battery" is only written in "app/components/BatteryBadge.vue" or "i18n/locales". Render `BatteryBadge`.`` Add `eslint-disable-next-line glosslint/only-in` to turn the rule off for one line.

| Aspect | Behavior |
| --- | --- |
| Whole-string match | Reports only a string equal to the whole term ignoring case, spaces and hyphens. `"Low Battery"` and `"low battery"` are reported, while `"3 bikes at Low Battery"` and the key `LOW_BATTERY` are not. |
| String positions | Uses `glosslint/term` positions and also checks code-shaped spellings of multi-word or hyphenated terms, such as `low-battery` for `Low Battery`. |
| Skipped positions | Skips text fragments of interpolated template literals and Vue text nodes with other content in the same element, except decorative siblings `<svg aria-hidden="true">` and `<img alt="">`. |
| Pathless inputs | Skips files with no path on disk, such as text piped to `eslint --stdin`. |
| Path resolution | Resolves relative filenames from ESLint's working directory, counts symlinks to listed files or folders, and prints paths relative to the working directory. |
