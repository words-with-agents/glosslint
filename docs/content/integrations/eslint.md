---
title: Check code and locales with ESLint
navigation.title: ESLint
description: Configure glosslint/eslint in ESLint flat config to check JavaScript, TypeScript, Vue templates, YAML and JSON locales.
navigation.order: 2
icon: i-simple-icons-eslint
---

`glosslint/eslint` checks JavaScript, TypeScript, Vue templates, YAML and JSON locale files, comments and declared identifiers. For Nuxt apps using `@nuxt/eslint` and `@nuxtjs/i18n`, see [Check a Nuxt app](/integrations/nuxt).

## Before you start

- In a fresh project with Node.js 22.18+, install `glosslint`, ESLint `>=9.15.0`, the parsers your files use and a peer-compatible `typescript` version. For this example: `pnpm add -D glosslint eslint typescript-eslint typescript vue-eslint-parser yaml-eslint-parser`.
- Create `.agents/glossary.md` by following [Check your first file](/guide/installation).

## Add glosslint to flat config

`glosslint/eslint` sets no parser of its own. Supply `typescript-eslint`, `vue-eslint-parser`, `yaml-eslint-parser` or `jsonc-eslint-parser` for the files you lint. Plain JavaScript needs no extra parser.

```js [eslint.config.mjs]
import glosslint from "glosslint/eslint";
import tseslint from "typescript-eslint";
import vueParser from "vue-eslint-parser";
import * as yamlParser from "yaml-eslint-parser";

export default [
  { files: ["**/*.ts"], languageOptions: { parser: tseslint.parser } },
  {
    files: ["**/*.vue"],
    languageOptions: { parser: vueParser, parserOptions: { parser: tseslint.parser } },
  },
  { files: ["**/*.yml"], languageOptions: { parser: yamlParser } },
  ...glosslint({ files: ["src/**/*.{ts,vue}", "locales/en.yml"] }),
];
```

> [!NOTE]
> For `eslint.config.ts`, install `jiti` 2.2 or later, or pass `--flag unstable_native_nodejs_ts_config` on ESLint versions that support native Node.js TypeScript loading.

Pass `glossary` to read another glossary file, or `corpus` for a [`defineCorpus`](/guide/corpus) object. Override a rule's severity or turn it off in a config object after the spread, such as `{ rules: { "glosslint/identifier": "off" } }`.

## Check code and locales

Copy [`examples/basic/.agents/glossary.md`](https://github.com/words-with-agents/glosslint/blob/main/examples/basic/.agents/glossary.md) to `.agents/glossary.md` in place of the quick start glossary, keep `eslint.config.mjs`, and add these three files:

```yaml [locales/en.yml]
station:
  title: Buy a day pass
  description: Check-out starts when the dock lets go.
```

```vue [src/StationCard.vue]
<template>
  <button title="Buy a Day pass">Find a hub near you</button>
</template>
```

```ts [src/rides.ts]
// Free the rack when the ride ends.
export const endRide = () => "Return your e-bike to any dock.";
export const daypassTotal = 2;
```

Run ESLint across the project:

```sh
npx eslint .
```

In `locales/en.yml`:

```text
  2:16  error  "day pass" is written "Day Pass" in labels  glosslint/term
  3:16  error  "Check-out" is spelled "Checkout"           glosslint/term
```

In `src/StationCard.vue`:

```text
  2:24  error  "Day pass" is written "Day Pass" in labels                                                                                                               glosslint/term
  2:41  error  Use "station" instead of "hub". Riders confuse it with the depot. Station: A group of docks on one street corner. See https://example.com/docs/stations  glosslint/avoid
```

In `src/rides.ts`:

```text
  1:13  error    Use "dock" instead of "rack". Racks are unpowered. Dock: A powered stand where one bike is locked. A station is a group of docks. See https://example.com/docs/docks  glosslint/comment
  2:43  error    "e-bike" is spelled "eBike"                                                                                                                                           glosslint/term
  3:14  warning  Rename "daypass" to "dayPass": the term is "Day Pass"                                                                                                                 glosslint/identifier
```

## Apply safe fixes

```sh
npx eslint . --fix
```

Running `eslint --fix` applies the four `glosslint/term` autofixes across `locales/en.yml`, `src/StationCard.vue` and `src/rides.ts`. It leaves `hub`, `rack` and the `daypassTotal` rename warning for a person.

## Next

- [ESLint and Oxlint rules](/integrations/rules), every rule ID, message format and fix behavior
- [Integration options](/integrations/options#eslint), `glossary`, `corpus`, `files`, `ignores`, `ignoreCallees`, `identifierAvoid` and `kindOf`
- [Check a Nuxt app](/integrations/nuxt), automatic source-locale parser setup with `@nuxt/eslint`
