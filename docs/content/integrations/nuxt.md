---
title: Check a Nuxt app
navigation.title: Nuxt
description: Add glosslint/nuxt to check your glossary on startup and lint Vue, TypeScript and @nuxtjs/i18n source locale files.
navigation.order: 3
icon: i-simple-icons-nuxt
---

`glosslint/nuxt` configures `@nuxt/eslint` for Vue, TypeScript and your `@nuxtjs/i18n` source locale, and checks `.agents/glossary.md` when Nuxt starts. It runs only in `nuxt dev`, `nuxt prepare` and `nuxt build`, adding no runtime code.

## Before you start

- Install Nuxt 4, `@nuxt/kit >= 4.0.0`, `@nuxt/eslint` and `glosslint`.
- Create `.agents/glossary.md` ([Check your first file](/guide/installation)).

## Add the module

Add `"glosslint/nuxt"` to `modules` in any order and keep `eslint.config.mjs` as `@nuxt/eslint` writes it.

```ts [nuxt.config.ts]
export default defineNuxtConfig({
  modules: ["@nuxt/eslint", "@nuxtjs/i18n", "glosslint/nuxt"],
  i18n: {
    defaultLocale: "en",
    locales: [
      { code: "en", file: "en.yml" },
      { code: "fr", file: "fr.yml" },
    ],
  },
});
```

```js [eslint.config.mjs]
import withNuxt from "./.nuxt/eslint.config.mjs";

export default withNuxt();
```

Using `@nuxt/eslint`'s `eslint:config:addons` hook, the module adds `...glosslint({ ... })` from `glosslint/eslint`. It adds `jsonc-eslint-parser` or `yaml-eslint-parser` for source locale files, the one place glosslint sets a parser. Every other locale goes into `ignores`, even when your config parses every YAML file.

With `corpus`, Nuxt skips the glossary check and passes the resolved module to ESLint when `eslint` is enabled. Setting both `glossary` and `corpus` throws [`GLOSSLINT_C012`](/guide/config-errors#corpus-and-cli-codes), failing `nuxt prepare` and `nuxt build` with exit `1`. The output states the cause and fix without the code, and removing one option restores `prepare`.

## Check the example app

[`examples/nuxt`](https://github.com/words-with-agents/glosslint/tree/main/examples/nuxt) sets `defaultLocale: "en"` with `en.yml` and `fr.yml`, repeating `"rack"` and `"check-out"` in `fr.yml`.

```sh
npx nuxt prepare
```

```txt [Output]
◆ Types generated in .nuxt.
```

```sh
npx eslint .
```

`app/app.vue`

```text
  4:29  error  Use "dock" instead of "rack". Racks are unpowered. Dock: A powered stand where one bike is locked  glosslint/avoid
```

`i18n/locales/en.yml`

```text
  2:12  error  "check-out" is spelled "checkout". Checkout: Paying for a ride or a pass  glosslint/term
```

`i18n/locales/fr.yml` gets no finding.

## When it warns

Setup issues log a warning with a fix without stopping Nuxt. Except where noted, the module skips adding glosslint to ESLint.

| Condition | Warning and effect |
| --- | --- |
| No glossary | Warns `[GLOSSLINT_C009] No glossary at <path>, so glosslint lints nothing.` and skips ESLint. |
| Missing `corpus` module | Warns to check `glosslint.corpus` (a path from `rootDir` or a package exporting a corpus) and skips ESLint. |
| No `@nuxt/eslint` | Warns to run `npx nuxt module add eslint` or set `glosslint.eslint: false` to keep only the glossary check. Skips ESLint. |
| `eslint.config: false` | Warns to remove `config: false`, or set `glosslint.eslint: false` and spread `glosslint()` manually. Skips ESLint. |
| Duplicate `glosslint/eslint` import | Warns if `eslint.config.*` already imports `glosslint/eslint` and adds no second copy, which ESLint would reject. |
| Glossary problems | Prints what `glosslint doctor` prints as one warning starting with `` `npx glosslint doctor` reports: `` and each fix. Fixable problems and example failures do not stop linting. Blocking problems or a missing `Only in` path skip ESLint setup so the rest of ESLint still runs. |
| Unresolved source locale | With multiple `@nuxtjs/i18n` locales and no `defaultLocale`, or an unknown `sourceLocale`, warns and lints code only. Without `@nuxtjs/i18n` or with `eslint: false`, the module says nothing about locales. |

Without `@nuxtjs/i18n`, the module lints code only, and `localeFiles` applies the same parsers and rules. glosslint reads locale string values, never keys, using the key above each value for its text kind ([Casing and text kinds](/guide/casing)).

## Manual setup

`nuxt.config` cannot pass a `kindOf` function to the generated config. Set `glosslint: { eslint: false }` (keeping the startup glossary check) and spread `glosslint()` in `withNuxt()`. Add `jsonc-eslint-parser` (or `yaml-eslint-parser` for `.yml`) first, since `withNuxt` includes neither, and exclude translated locales in [`ignores`](/integrations/options#eslint) if another config parses them.

```js [eslint.config.mjs]
import glosslint from "glosslint/eslint";
import * as jsoncParser from "jsonc-eslint-parser";
import withNuxt from "./.nuxt/eslint.config.mjs";

export default withNuxt(
  { files: ["i18n/locales/en.json"], languageOptions: { parser: jsoncParser } },
  ...glosslint({
    files: ["app/**/*.{ts,vue}", "shared/**/*.ts", "i18n/locales/en.json"],
    kindOf: ({ name }) => (name?.endsWith("Title") ? "header" : undefined),
  }),
);
```

Custom `<i18n>` blocks in `.vue` files are not read. Files parsed by `@eslint/json` are not read either, because glosslint listens for `JSONLiteral` nodes from `jsonc-eslint-parser`.

## Next

- [Integration options](/integrations/options#nuxt), `ModuleOptions`, locale discovery and parsers
- [ESLint and Oxlint rules](/integrations/rules), every rule ID and fix behavior
- [Check source messages with x18n](/integrations/x18n), source messages and translator glossaries
