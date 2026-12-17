---
title: Check scripts with Oxlint
navigation.title: Oxlint
description: Run glosslint rules as an Oxlint JavaScript plugin on JS, TS and Vue script blocks from your glossary file.
navigation.order: 4
icon: i-simple-icons-oxc
---

Use `glosslint/oxlint` to run glosslint's five rules in [Oxlint](https://oxc.rs/docs/guide/usage/linter.html) (`>=1.94.0`) on JavaScript, TypeScript and `<script>` blocks inside `.vue` files.

> [!WARNING]
> JavaScript plugins are alpha in Oxlint 1.94. The `glosslint/oxlint` entry point or `.oxlintrc.json` shape can break across Oxlint releases.

## Before you start

- Install Oxlint `>=1.94.0` and `glosslint`.
- Create `.agents/glossary.md` by following [Check your first file](/guide/installation).

## Enable the plugin

Add `"glosslint/oxlint"` to `jsPlugins` and enable all five rules under `rules` in `.oxlintrc.json`. Configure options under `settings.glosslint`, including `settings.glosslint.glossary` to read another glossary path ([Integration options](/integrations/options#oxlint)).

```md [.agents/glossary.md]
# Glossary

## Dock
What: A powered stand where one bike is locked.
Avoid:
- rack: Racks are unpowered.
```

```json [.oxlintrc.json]
{
  "jsPlugins": ["glosslint/oxlint"],
  "rules": {
    "glosslint/term": "error",
    "glosslint/avoid": "error",
    "glosslint/comment": "error",
    "glosslint/identifier": "warn",
    "glosslint/only-in": "error"
  }
}
```

```js [src/ride.js]
export const hint = "Use a rack.";
```

## Check a script

```sh
npx oxlint src/ride.js
```

```text
  x glosslint(avoid): Use "dock" instead of "rack". Racks are unpowered. Dock: A powered stand where one bike is locked.
   ,-[src/ride.js:1:28]
 1 | export const hint = "Use a rack.";
   :                            ^^^^
   `----

Found 0 warnings and 1 error.
```

Run `npx oxlint --fix` to apply spelling and casing autofixes ([ESLint and Oxlint rules](/integrations/rules)).

## Cover templates, YAML and Markdown

Oxlint lints `<script>` inside `.vue` files, never `<template>`, because Oxlint JS plugins do not expose Vue template parser services. Oxlint also skips `.yml` and `.yaml` files. Because `jsPlugins` entries are module specifiers and `settings` are JSON, `glosslint/oxlint` takes a glossary path only and cannot accept a `Corpus` object or `kindOf` callback.

Use [ESLint](/integrations/eslint) for Vue templates, YAML locales, `defineCorpus` or `kindOf`, and use the [CLI](/integrations/cli) for Markdown docs.

## Next

- [ESLint and Oxlint rules](/integrations/rules), every rule ID, message format and `--fix` behavior
- [Integration options](/integrations/options#oxlint), `settings.glosslint` defaults and process caching
- [Check code and locales with ESLint](/integrations/eslint), lint Vue templates and YAML or JSON locales
