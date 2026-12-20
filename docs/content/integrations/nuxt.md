---
title: Check a Nuxt app
navigation.title: Nuxt
description: Add glosslint/nuxt to check your glossary on startup and lint Vue, TypeScript and @nuxtjs/i18n source locale files.
navigation.order: 3
icon: i-simple-icons-nuxt
---

`glosslint/nuxt` configures `@nuxt/eslint` for Vue, TypeScript and your `@nuxtjs/i18n` source locale, and checks `.agents/glossary.md` when Nuxt starts. It runs only in `nuxt dev`, `nuxt prepare` and `nuxt build`, adding no runtime code.

## Before you start

- In a Nuxt 4 app (`@nuxt/kit >= 4.0.0`), run `pnpm add -D glosslint @nuxt/eslint eslint @nuxtjs/i18n`, plus `jsonc-eslint-parser` for JSON locales or `yaml-eslint-parser` for YAML locales. Omit `@nuxtjs/i18n` from the install and `modules` if you omit `i18n`.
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

Using `@nuxt/eslint`'s `eslint:config:addons` hook, the module adds `...glosslint({ ... })` from `glosslint/eslint`. It adds `jsonc-eslint-parser` or `yaml-eslint-parser` for source locale files, the one place glosslint sets a parser. By default, it ignores detected translation-only files even if your config parses all YAML, keeping files shared with the source locale.

With `corpus`, Nuxt skips the glossary check and passes the resolved module to ESLint when `eslint` is enabled. Setting both `glossary` and `corpus` throws [`GLOSSLINT_C012`](/guide/config-errors#corpus-and-cli-codes), failing `nuxt prepare` and `nuxt build` with exit `1`. The output states the cause and fix without the code, and removing one option restores `prepare`.

## Check the example app

To reproduce this output, copy `.agents/glossary.md`, `app/app.vue` and both `i18n/locales/*.yml` files from [`examples/nuxt`](https://github.com/words-with-agents/glosslint/tree/main/examples/nuxt) alongside the configs above. Run both commands from the app root. The French file repeats `rack` and `check-out`.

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
| Unresolved source locale | With automatic detection and active locales, the module warns and lints code only if the selected locale is inactive or several active locales remain with neither `sourceLocale` nor `defaultLocale`. Set `glosslint.sourceLocale` to an active code. Explicit `localeFiles`, `eslint: false` or no `@nuxtjs/i18n` bypass that warning. |
| Missing locale parser | Warns if source locale files need `jsonc-eslint-parser` or `yaml-eslint-parser` and it is not installed, skips adding that parser and still lints code. Install the parser or set `glosslint.localeFiles: false`. |

Without `@nuxtjs/i18n`, set `localeFiles` to apply the same parsers and rules to your source messages. glosslint reads locale string values, never keys, using the key above each value for its text kind ([Casing and text kinds](/guide/casing)).

## Manual setup

`nuxt.config` cannot pass a `kindOf` function to the generated config. Set `glosslint: { eslint: false }` (keeping the startup glossary check) and spread `glosslint()` in `withNuxt()`. Install `jsonc-eslint-parser` (or `yaml-eslint-parser` for `.yml`) directly for strict package managers like pnpm and add it first, since `withNuxt` includes neither. Exclude translated locales in [`ignores`](/integrations/options#eslint) if another config parses them.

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
