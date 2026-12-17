---
title: Review terms in ViteHub Console
navigation.title: ViteHub Console
description: Register glosslintConsole in Vite or Nuxt, grant glosslint:read access, protect the snapshot and review findings.
navigation.order: 6
icon: i-lucide-book-open-check
---

Open **More → Glosslint** in ViteHub Console to review terms alongside their findings. The plugin writes a report, a static snapshot at `.vitehub/glosslint/operations.mjs`, and serves it through one read operation, `glosslint.list`.

## Before you start

- Use Node.js `24.15` or later and a ViteHub version supporting [component views for plugin sections](https://github.com/vite-hub/vitehub/pull/6927).
- Install `glosslint` with optional peers `@vite-hub/runtime` (`>=0.12.0`) and `valibot` (`>=1.5.0`):

```sh
pnpm add -D glosslint @vite-hub/runtime valibot
```

## Register the plugin

In a Vite or Nuxt app using ViteHub Console with `.agents/glossary.md` and `docs/`, add `glosslintConsole` from `glosslint/vitehub` next to `vitehub(...)`. Keep your authorization callback (substitute your path for `./server/console-authorize.ts`).

```ts [vite.config.ts]
import glosslintConsole from 'glosslint/vitehub'
import { defineConfig } from 'vite'
import { vitehub } from 'vite-hub'

export default defineConfig({
  plugins: [
    vitehub({ console: { authorize: './server/console-authorize.ts' } }),
    glosslintConsole({ root: import.meta.dirname, files: ['docs'] }),
  ],
})
```

In a Nuxt app using `vite-hub/nuxt`, pass the same plugin in `vite.plugins`.

```ts [nuxt.config.ts]
import glosslintConsole from 'glosslint/vitehub'

export default defineNuxtConfig({
  modules: ['vite-hub/nuxt'],
  vite: {
    plugins: [glosslintConsole({ root: import.meta.dirname, files: ['docs'] })],
  },
})
```

Grant `glosslint:read` in your [Console authorization callback](https://vitehub.dev/docs/console/access) so reviewers can open the report.

## Verify the report

For a local check, copy `.agents/glossary.md` and `docs/` from [`examples/basic`](https://github.com/words-with-agents/glosslint/tree/main/examples/basic) next to `example.mjs` in your installed project and run it there. This writes the snapshot and reads `Dock` directly without testing Console authorization.

```js [example.mjs]
import glosslintConsole from "glosslint/vitehub";
const plugin = glosslintConsole({ root: import.meta.dirname, files: ["docs"] });
const [entry] = await plugin.vitehub.operations();
const [operation] = await entry.load();
const terms = await operation.run();
console.log(JSON.stringify(terms.find(t => t.id === "Dock"), null, 2));
```

```sh
node example.mjs
```

```json [Output]
{
  "id": "Dock",
  "term": {
    "term": "Dock",
    "forms": {
      "fr": [
        "bornes"
      ]
    },
    "translations": {
      "fr": "borne"
    },
    "links": [
      {
        "title": "Docks",
        "url": "https://example.com/docs/docks"
      }
    ],
    "examples": {
      "good": [
        "Return the bike to any dock"
      ]
    },
    "avoid": [
      {
        "word": "rack",
        "why": "Racks are unpowered."
      },
      "bay"
    ],
    "nuance": "A station is a group of docks.",
    "description": "A powered stand where one bike is locked."
  },
  "bad": [
    [
      {
        "text": "Return the bike to any "
      },
      {
        "text": "rack",
        "fix": "dock"
      }
    ]
  ],
  "casing": [],
  "count": 1,
  "findings": "rack → dock · Suggestion\ndocs/guide/riding.md:3:56"
}
```

## Enable viewers and search

ViteHub bundles `glosslint/console` at startup or build time and supplies Vue and its theme for any framework. Console lists only terms with findings, sorted alphabetically. Under **Findings**, each item lists any suggested replacement, its fix or review label, and its file, line and column.

An embedded Console on the same origin opens the [web viewer](/viewer) layout automatically. On a shared Console, **Enable viewers** grants viewer permission, letting current and future project viewers run JavaScript in your signed-in Console. Check the project address and trust its deployers first. This applies to your account and project in the current browser. Without viewers, Console shows columns for term, description and findings, and **Disable viewers** restores that layout.

The viewer displays examples, translations and avoid words when available, opening HTTP and HTTPS links in a new tab. Search matches term names, descriptions, abbreviations, avoid words, translations and findings, including file paths.

## Protect and refresh the report

Console only reads source files and needs none at runtime. Apply autofixes with [`glosslint check --fix`](/integrations/cli#fixing-findings), review suggestions by hand, and restart the dev server or rebuild after editing. Keep `.vitehub/` out of version control.

| Requirement | Error when violated |
| --- | --- |
| Keep the generated report outside Vite's public directory | `glosslint: The generated report must be outside Vite's public directory.` |
| Keep `server.fs.strict` enabled in development and deny client access to the report | `glosslint: Vite's strict filesystem protection must deny the report.` |
| Keep each entry within `256 KiB` after trimming fields and findings | `glosslint: The term name exceeds the Console entry size limit.` |

## Next

- [Integration options](/integrations/options#vitehub), plugin options and limits
- [Command line](/integrations/cli#fixing-findings), apply autofixes
- [JavaScript API](/guide/api), ViteHub operations and console component
