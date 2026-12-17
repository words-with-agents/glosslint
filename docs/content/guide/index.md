---
title: Introduction to glosslint
description: Check product terminology across code, source-locale messages and Markdown docs from one glossary file.
navigation.order: 1
navigation.title: Introduction
icon: i-lucide-book-open
---

glosslint checks your product vocabulary from one Markdown file, `.agents/glossary.md`, which every runner reads by default. Each mismatch between your text and that glossary is a finding.

```sh pm
pnpm add -D glosslint
```

Write one term in `.agents/glossary.md` and one Markdown file to test it. Because `eBike` has a capital after its first letter, glosslint enforces `Case: exact` automatically.

```md [.agents/glossary.md]
# Glossary

## eBike
```

```md [docs/ride.md]
Unlock your e-bike.
```

```sh
npx glosslint check docs
```

```txt [Output]
[GLOSSLINT_TERM] "e-bike" in docs/ride.md:1:13
├▶ fix: Change to "eBike": "Unlock your eBike."
╰▶ term: eBike

1 finding in 1 of 1 file.
```

## When to use it

- Keep product names, UI labels, code identifiers and Markdown docs consistent across people and coding agents.
- Check messages in your source locale, the primary language your product is authored in, and export terms for translators.

Use a spellchecker or style linter for general spelling and grammar. Use a translation linter for translated files because glosslint checks only the source locale.

## Next

- [Check your first file](/guide/installation), set up a two-file project, run `doctor` and verify an edit
- [Integrations](/integrations), pick ESLint, Oxlint, Nuxt, x18n, ViteHub or the CLI
- [The glossary file](/guide/glossary), look up every corpus and term field
