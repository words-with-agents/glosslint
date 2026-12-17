---
title: Playground
description: Edit a small bike-share app, run glosslint check, ESLint, x18n and doctor in your browser, and apply each fix from its hover card.
icon: i-lucide-play
layout: playground
render: app/playground/render.ts
tabs:
  - value: terminal
    label: Terminal
  - value: glossary
    label: Glossary
examples:
  - id: bike-share
    label: Bike share
    description: A small Vue app with a glossary, a checkout card, its English messages and a help page.
    dir: playground/bike-share
    open: src/components/CheckoutCard.vue
seo.title: glosslint playground
# The playground renders in the browser only, so its prerendered page has no text for search engines.
seo.index: false
---

This bike-share Vue app runs glosslint's own code in your browser. Its glossary requires `eBike`, prefers `dock` over `rack` and prefers `Rider` over `customer`.

- **Lint** checks `docs/` with `glosslint check`, `src/` with ESLint and `locales/en.json` with x18n.
- **Doctor** checks the glossary file.
- Hover or tap a finding to read it and apply an available quick fix.
- **Fix all** runs glossary, ESLint and x18n fixes, then applies `docs/` `autofix` edits in one pass. Unlike the CLI, it skips repeated passes, guessed-`context` filtering and literal-match checks.

Edit any file to rerun the last command and update output.
