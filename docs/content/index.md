---
title: glosslint
description: Keep one .agents/glossary.md file and enforce your product vocabulary in ESLint, Oxlint, x18n source messages and Markdown docs.
layout: home
seo.title: glosslint · Lint your product vocabulary
---

::glosslint-hero
# Lint your product's words

A glossary is a Markdown file that defines each product term, a preferred word or phrase. Keep it at `.agents/glossary.md` to check code, source-locale messages and Markdown docs.

#agents
```text
Install glosslint as a dev dependency.
Write our product's terms to .agents/glossary.md following https://glosslint.wordswithagents.com/guide/glossary, with a comment under the title that links that page.
Run npx glosslint doctor --fix until it passes.
Add the glosslint/eslint or glosslint/oxlint plugin. In a Nuxt app, add glosslint/nuxt to modules instead, and add @nuxt/eslint with npx nuxt module add eslint if the app does not have it.
```

#humans
```sh pm
pnpm add -D glosslint
```
::

Run a two-file check in [Check your first file](/guide/installation), or choose a runner in [Integrations](/integrations).

::code-group
```md [.agents/glossary.md]
## Dock
Avoid:
- rack: Racks are unpowered.

## eBike
```

```diff [locales/en.yml]
- hint: Return your e-bike to any rack.
+ hint: Return your eBike to any dock.
```
::
