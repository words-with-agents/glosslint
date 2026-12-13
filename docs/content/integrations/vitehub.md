---
title: ViteHub Console
description: See which terms need attention, where glosslint found them, and why it suggests a change.
navigation.order: 7
icon: i-lucide-book-open-check
---

Open **More → Glosslint** in ViteHub Console to read each term and its findings together. In the [bike example](https://github.com/words-with-agents/glosslint/tree/main/examples/basic), search for **rack**. The **Dock** entry explains why `rack` in `docs/guide/riding.md:3:56` should be `dock`. A dock is a powered stand that locks one bike. A rack has no power.

## Add the plugin

Use a version of ViteHub that supports [component views for plugin sections](https://github.com/vite-hub/vitehub/pull/6927). The adapter needs Node.js 24.15 or later and two optional peers.

```sh
pnpm add -D glosslint @vite-hub/runtime valibot
```

Add the plugin alongside ViteHub in your existing Vite config. Keep your Console access policy in place.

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

In a Nuxt app that already uses ViteHub, put the same plugin in `vite.plugins`.

```ts [nuxt.config.ts]
import glosslintConsole from 'glosslint/vitehub'

export default defineNuxtConfig({
  modules: ['vite-hub/nuxt'],
  vite: {
    plugins: [glosslintConsole({ root: import.meta.dirname, files: ['docs'] })],
  },
})
```

Include `glosslint:read` in the sections your [Console authorization callback](https://vitehub.dev/docs/console/access) grants to a reviewer. The grant covers the full report through one operation, `glosslint.list`. The app can use any framework.

## Use the glossary viewer in your own Console

Console and your app have separate builds. Any Console that supports plugin entries can show the term, description and findings. To see the same layout as the [web viewer](/viewer), install the same version of `glosslint` in the Console build and register its Vue entry. From the ViteHub workspace, run

```sh
VITEHUB_CONSOLE_COMPONENTS='{"glosslint":"glosslint/console"}' pnpm --filter vite-hub build:console-account
```

Build your Console server with that page. If you already register other viewers, add the Glosslint pair to the same JSON object. The [Console host](https://vitehub.dev/docs/console/plugin-sections#reuse-a-vue-component) chooses which packages run with access to the page. Installing the plugin in an app alone leaves that choice with the host.

## Choose what to check

- `root` is the project folder. It defaults to the current working directory.
- `files` takes files, folders or glob patterns relative to `root`. Folders include Markdown, MDX and plain text, just like [glosslint check](/integrations/cli#check).
- The plugin reads `.agents/glossary.md` under `root`. Set `glossary` to another path or `corpus` to a corpus module.

## Read the report

Console shows terms with findings in alphabetical order. With the viewer installed, you can compare examples, translations and words to avoid on the page. Links open in a new tab.

Under **Findings**, you can read the suggested change and the file, line and column. Search matches terms, definitions and file paths. The viewer also searches words to avoid. Each entry shows up to 50 findings in file order and counts the rest. The plugin limits each entry to 256 KiB and can omit long glossary fields. Suggestions need review. Use the CLI to [apply autofixes](/integrations/cli#fixing-findings).

The plugin writes the report to `.vitehub/glosslint/operations.mjs` for the server build. Keep `.vitehub/` out of version control and outside any public asset directory. The plugin denies client access to the report through Vite's dev server and requires `server.fs.strict` to stay enabled (the Vite default). The server needs no source files and Console never edits them. Restart the dev server or rebuild after editing your copy or glossary.
