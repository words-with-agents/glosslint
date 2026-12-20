---
title: Integration options
navigation.title: Options
description: Option tables, literal types, defaults, parser rules and limits for ESLint, Nuxt, Oxlint, x18n and ViteHub Console.
navigation.order: 9
navigation.group: Reference
icon: i-lucide-sliders-horizontal
---

Look up every adapter option, peer dependency, default and precedence rule below. Passing both `glossary` and `corpus` throws `GLOSSLINT_C012` in ESLint, x18n and Nuxt, and fails report loading in ViteHub.

## ESLint

`glosslint/eslint` default exports `glosslint(options?: GlosslintEslintOptions): Linter.Config[]` (returning one flat config named `"glosslint"`) and the type `GlosslintEslintOptions`. Optional peer: `eslint >= 9.15.0`. When `corpus` is omitted, it loads `glossary` or `.agents/glossary.md` once when the config builds. See [Check code and locales with ESLint](/integrations/eslint).

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `glossary` | `string \| URL` | `".agents/glossary.md"` | Glossary path resolved from `process.cwd()`, or a `URL`. Mutually exclusive with `corpus`. |
| `corpus` | `Corpus` | none | Frozen corpus from [`defineCorpus`](/guide/corpus). Mutually exclusive with `glossary`. |
| `files` | `string[]` | every file | Glob patterns limiting which files the rules run on. |
| `ignores` | `string[]` | none | Glob patterns for files the rules skip, such as translated locales. |
| `ignoreCallees` | `string[]` | `["endsWith", "startsWith", "includes", "querySelector*"]` | Callees whose first argument is skipped. Trailing `*` matches a prefix, and passing a list replaces the default. The first argument of `t`, `$t`, `te` and `tm` is always skipped. |
| `identifierAvoid` | `boolean` | `false` | When `true`, `glosslint/identifier` also reports avoid words in declared names. |
| `kindOf` | `KindOf` | none | Decides a string's text kind before glosslint's built-in classifier runs ([Casing and text kinds](/guide/casing)). |

## Nuxt

`glosslint/nuxt` default exports the Nuxt 4 module and the type `ModuleOptions`, configured under `glosslint` in `nuxt.config`. Optional peers: `@nuxt/kit >= 4.0.0`, `jsonc-eslint-parser >= 3.0.0` and `yaml-eslint-parser >= 2.0.0`. Setting both `glossary` and `corpus` throws `GLOSSLINT_C012` with `` `glosslint` in nuxt.config sets both `glossary` and `corpus`. `` Globs in `localeFiles` and `eslint.files` resolve relative to `@nuxt/eslint`'s `config.rootDir`, else the app's `rootDir`. See [Check a Nuxt app](/integrations/nuxt).

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `glossary` | `string` | `".agents/glossary.md"` | Looked up in app `rootDir`, then workspace root. Mutually exclusive with `corpus`. |
| `corpus` | `string` | none | Module path from `rootDir` or package whose default export is a corpus, as in CLI `--corpus`. Mutually exclusive with `glossary`. |
| `sourceLocale` | `string` | `i18n.defaultLocale` | Locale the glossary is written in. |
| `localeFiles` | `string[] \| false` | source locale `file` or `files` | ESLint globs for source locale files. `false` skips all detected locale files. |
| `eslint` | `boolean \| { files?: string[]; ignoreCallees?: string[]; identifierAvoid?: boolean }` | `true` | `false` adds nothing to ESLint and keeps only the glossary check. `eslint.files` defaults to every file ESLint lints with locale files added. `eslint.ignoreCallees` and `eslint.identifierAvoid` match ESLint's defaults. |

| Source-locale discovery and parsers | Behavior |
| --- | --- |
| Precedence | Used when `localeFiles` is omitted: `glosslint.sourceLocale`, else `i18n.defaultLocale`, else the single active locale after `i18n.bundle.onlyLocales`. With active locales, an inactive selection warns and skips detected files. With none, glosslint accepts an explicit `sourceLocale` silently. |
| Layer lookup | Reads `file` or `files` from each layer's `i18n` config and `@nuxtjs/i18n` module tuple under `<layer>/<restructureDir ?? "i18n">/<langDir ?? "locales">/<file>`. With `restructureDir: false` in i18n 9, `langDir` resolves from layer `srcDir` (default `srcDir`). Empty `restructureDir` or `langDir` means the parent folder. |
| Overrides and edge cases | Bare locale codes and `node_modules` layers count toward source selection, while files in packaged layers are not linted automatically. Shared source and translated locale files are linted. Dynamically registered locales need `glosslint.localeFiles`. An explicit `localeFiles` list overrides inference (unmatched detected locale files are skipped even if another config parses them). `localeFiles: false` or failed inference without an explicit list skips every detected locale file. |
| Parsers | `.json`, `.json5` and `.jsonc` get `jsonc-eslint-parser`. `.yml` and `.yaml` get `yaml-eslint-parser`. `.ts` and `.js` locales get no parser (already parsed as code). Both parsers are optional peers; install the one your source locale uses. Automatic mode resolves installed parsers from the app and warns when a needed one is missing. |

## Oxlint

`glosslint/oxlint` default exports `GlosslintOxlintPlugin` (`{ meta: { name: "glosslint" }; rules: Record<"term" | "avoid" | "comment" | "identifier" | "only-in", OxlintRule> }`) and the type `GlosslintOxlintSettings`. Optional peer: `oxlint >= 1.94.0`. It loads the glossary from `context.cwd` on the first file and caches the corpus for the process. See [Check scripts with Oxlint](/integrations/oxlint).

| Setting (`settings.glosslint`) | Type | Default | Description |
| --- | --- | --- | --- |
| `glossary` | `string` | `".agents/glossary.md"` | Path to the glossary file resolved from Oxlint's working directory. |
| `ignoreCallees` | `string[]` | ESLint default | Same prefix `*` and replacement rules as [ESLint](#eslint). `t`, `$t`, `te` and `tm` stay skipped. |
| `identifierAvoid` | `boolean` | `false` | Same behavior as [ESLint](#eslint). |

## x18n

`glosslint/x18n` default exports `glosslint(options?: GlosslintX18nOptions): Plugin` (named `"glosslint"`) and the type `GlosslintX18nOptions`. Optional peer: `@x18n/core >= 0.1.14`. With no `glossary` or `corpus`, it reads `.agents/glossary.md` once when the config loads. See [Check source messages with x18n](/integrations/x18n).

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `glossary` | `string \| URL` | `".agents/glossary.md"` | Path from the current folder or a `URL`. Mutually exclusive with `corpus`. |
| `corpus` | `Corpus` | none | Corpus used instead of a file. Mutually exclusive with `glossary`. |
| `sourceLocale` | `string` | project source locale | Locale whose messages are checked. |
| `kindOf` | `KindOf` | none | Decides a message's kind before glosslint runs. |

| x18n check | Default severity | Reports |
| --- | --- | --- |
| `glosslint-term` | `error` | `GLOSSLINT_TERM` |
| `glosslint-avoid` | `warning` | `GLOSSLINT_AVOID` |
| `glosslint-case` | `error` | `GLOSSLINT_CASE` |

## ViteHub

`glosslint/vitehub` default exports `glosslintConsole(options)`. Optional peers: `@vite-hub/runtime >= 0.12.0`, `valibot >= 1.5.0` and `vue ^3.5.0`. See [Review terms in ViteHub Console](/integrations/vitehub).

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `root` | `string \| URL` | `process.cwd()` | Project folder. |
| `files` | `readonly string[]` | required | File paths, folders or globs relative to `root` with `glosslint check` folder extensions. `[]` checks no files. |
| `glossary` | `string` | `".agents/glossary.md"` | Glossary file under `root`. Fails report load if combined with `corpus`. |
| `corpus` | `string` | none | Corpus module path or package. Fails report load if combined with `glossary`. |

| ViteHub limit | Value |
| --- | --- |
| Findings per term | At most `50` in file order, plus the count left for the CLI. |
| Entry size | At most `256 KiB`. The plugin may omit long glossary fields or show fewer findings to fit. |
