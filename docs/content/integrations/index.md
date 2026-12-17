---
title: Integrations
navigation.title: Overview
description: Choose the glosslint runner or plugin for JavaScript, TypeScript, Vue, Nuxt, x18n, ViteHub Console or Markdown docs.
navigation.order: 1
icon: i-lucide-plug
---

A runner checks text against your glossary or corpus. A plugin connects glosslint to ESLint, Oxlint, x18n or Vite.

Every runner reads [`.agents/glossary.md`](/guide/glossary) by default, while corpus support varies by tool. Oxlint reads a glossary file only. ESLint and x18n accept a glossary file or a [`Corpus`](/guide/corpus) object. The CLI, Nuxt and ViteHub accept a glossary file or a corpus module.

## Choose by input

| Tool | Checks | Writes | Input form | Setup |
| --- | --- | --- | --- | --- |
| ESLint | JS, TS, Vue templates and `<script>`, YAML and JSON locales, comments, identifiers | Autofixes via `eslint --fix` | Glossary file or `Corpus` object (`glosslint({ corpus })` in `eslint.config.ts`) | [Check code and locales](/integrations/eslint) |
| Nuxt | Vue, TS and `@nuxtjs/i18n` source locale via `@nuxt/eslint`, plus startup glossary check | Autofixes via `eslint --fix` | Glossary file or corpus module | [Check a Nuxt app](/integrations/nuxt) |
| Oxlint | JS, TS, Vue `<script>`, comments, identifiers (no Vue templates or YAML) | Autofixes via `oxlint --fix` | Glossary file only (`.agents/glossary.md` or `settings.glosslint.glossary`) | [Check scripts](/integrations/oxlint) |
| x18n | Source-locale messages and hard-coded strings, plus translator glossary export | Safe message fixes via `x18n check --fix` | Glossary file or `Corpus` object (`glosslint({ corpus })` and `toX18nGlossary(corpus)` in `x18n.config.ts`) | [Check source messages](/integrations/x18n) |
| CLI | Markdown, MDX and text docs, plus `doctor`, `test`, `print`, `explain` and `export` | `check --fix`, `check --update-baseline`, `doctor --fix`, `export --merge` | Glossary file or corpus module (`doctor` reads glossary files only) | [Command line](/integrations/cli) |
| ViteHub Console | Terms with findings, searchable by word or file path | Read-only (writes snapshot report) | Glossary file or corpus module | [Review in Console](/integrations/vitehub) |

## Typical setups

| Stack | Setup |
| --- | --- |
| Nuxt | Add `"glosslint/nuxt"` to `modules` and run the [CLI](/integrations/cli) on docs in CI. |
| Vue without Nuxt | Spread `glosslint()` from `glosslint/eslint` into flat config with a source-locale parser. |
| Oxlint | Add `"glosslint/oxlint"` to `.oxlintrc.json` for JS and TS, and run the [CLI](/integrations/cli) on Markdown docs. |
| x18n or diglot | Wire `glosslint/x18n` and `toX18nGlossary` in `x18n.config.ts`, or merge YAML via [Share terms](/integrations/export). |

Read [ESLint and Oxlint rules](/integrations/rules) and [Integration options](/integrations/options) for exact details.
