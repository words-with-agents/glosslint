---
title: Ignored text
description: Look up code spans, AST positions, Comark props and Markdown syntax that glosslint skips by default.
navigation.order: 8
navigation.group: Reference
icon: i-lucide-eye-off
---

glosslint blanks code-shaped spans before matching in ESLint, Oxlint, x18n and the CLI. Exact terms, abbreviations and their matching plurals survive the token filter outside ignored fenced code. Possessive `'s` never forms a word. Lowercase words next to a slash like `nuxt/modules` skip casing checks while spelling and avoid checks still run. Use `Allow:` in [The glossary file](/guide/glossary) or `allow` in [Corpus and term fields](/guide/corpus#allowing-phrases) for real phrases.

## Every runner

| Input | Skipped |
| --- | --- |
| Placeholders and i18n | `{name}`, `{{ count }}`, vue-i18n `@:key`, plural `\|` pipes and ICU syntax (words inside ICU branches are still checked). |
| Links and code spans | URLs, emails, file paths, inline backticks, scoped packages (`@nuxt/kit`) and repo refs (`nuxt/nuxt#18395`). |
| Code-shaped tokens | `camelCase`, `snake_case`, and slugs with 3+ parts or touching `/`, `#`, `@` or `=`, except exact terms, abbreviations and their plurals. |

## ESLint and Oxlint

| Position | Skipped |
| --- | --- |
| Code literals (`term`, `avoid`) | Imports, exports, spaceless object or class keys, member names, literal types, comparisons, `switch` cases, directives, enum names and tagged templates. |
| Translation and ignored calls | `<i18n-t keypath>`, dotted keys, and first argument of `t`, `$t`, `te`, `tm` and `ignoreCallees`. |
| Vue attributes | `class`, `id`, `href`, `data-*` and id-holding `aria-*`. |
| Locale files | YAML and JSON keys (string values are checked). YAML block scalars and escape-sensitive strings report without autofix. |
| Code-shaped strings | Spaceless lowercase keys, `camelCase`, paths, dotted keys (`alarm.activeAlarms`), and strings or templates whose every line is JS source. |
| Comments and identifiers | Directives (`eslint-disable`, `@ts-expect-error`) in `comment`, shorthand destructuring (`const { daypass } = response`) in `identifier`. |

## Markdown and MDX

| Syntax | Skipped by the CLI |
| --- | --- |
| Markdown and MDX | Frontmatter, fenced and inline code, HTML comments and tags, link targets, reference definitions, and `.mdx` lines starting with `import` or `export` plus whitespace. |
| Comark components | `::note`, `#title` slots, YAML props blocks and styling props (`class`). Component text, slots and text props (`title`, `label`) are checked if they pass the code-shape filter, so single lowercase identifiers are skipped. |
| Line ignore comments | Inline `<!-- glosslint-ignore -->` skips its line, standalone skips the next nonblank line, with optional reason (`<!-- glosslint-ignore: keeps the #pre-rendering anchor -->`). |

```md [.agents/glossary.md]
# Glossary

## Dock
What: A powered stand where one bike is locked.
Avoid:
- rack: Racks are unpowered.

## Prerendering
```

````md [docs/file.md]
---
title: rack
---

<!-- glosslint-ignore: keeps the #pre-rendering anchor -->
## Pre-rendering

`rack` [dock](https://example.com/rack)

```sh
rack
```

<!-- rack -->

::note{title="Bike rack" class="rack"}
Return the bike to the rack.
::
````

```mdx [docs/file.mdx]
import rack from "rack"
export const rack = 1

Use a rack.
```

```sh
npx glosslint check docs
```

```txt [Output]
[GLOSSLINT_AVOID] "rack" in docs/file.md:16:20
├▶ why: Racks are unpowered.
├▶ fix: Use "dock": "::note{title="Bike dock" class="rack"}"
╰▶ term: Dock, a powered stand where one bike is locked.

[GLOSSLINT_AVOID] "rack" in docs/file.md:17:24
├▶ why: Racks are unpowered.
├▶ fix: Use "dock": "Return the bike to the dock."
╰▶ term: Dock, a powered stand where one bike is locked.

[GLOSSLINT_AVOID] "rack" in docs/file.mdx:4:7
├▶ why: Racks are unpowered.
├▶ fix: Use "dock": "Use a dock."
╰▶ term: Dock, a powered stand where one bike is locked.

3 findings in 2 of 2 files.
```
