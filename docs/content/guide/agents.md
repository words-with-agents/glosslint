---
title: Check edits with a coding agent
description: Wire AGENTS.md to a package.json script so coding agents look up terms, review edits and verify clean runs.
navigation.order: 3
icon: i-lucide-bot
---

Coding agents read `.agents/glossary.md` directly, the same file your linters enforce. Wire the `glosslint` binary into `package.json` and point agents to it from `AGENTS.md`.

## Before you start

- Follow [Check your first file](/guide/installation) through step 3 in a clean project folder, leaving `rack` in `docs/ride.md` for the first run.

## Wire the script and instructions

Add a `lint:terms` script to `package.json` (keeping your installed dependencies) and document it in `AGENTS.md`:

```json [package.json]
{
  "scripts": {
    "lint:terms": "glosslint doctor && glosslint check docs"
  }
}
```

```md [AGENTS.md]
## Vocabulary

Read `.agents/glossary.md` before writing UI copy or docs. Run `npm run lint:terms` after edits, and `npx glosslint doctor --fix` after changing the glossary.
```

With `Return the bike to any rack.` in `docs/ride.md`, run the script before editing:

```sh
npm run lint:terms
```

```txt [Output]

> lint:terms
> glosslint doctor && glosslint check docs

No problems in .agents/glossary.md.
[GLOSSLINT_AVOID] "rack" in docs/ride.md:1:24
├▶ why: Racks are unpowered.
├▶ fix: Use "dock": "Return the bike to any dock."
╰▶ term: Dock, a powered stand where one bike is locked.

1 finding in 1 of 1 file.
```

## Review edits and rerun

When a coding agent runs `glosslint check`, it gets one line per finding, up to 8,000 characters. [readerly](https://readerly.wordswithagents.com/guide/readers) detects the agent, and `--format text` turns this off:

```txt [Output]
glosslint: failed. 1 error in 1 of 1 file.
error GLOSSLINT_AVOID docs/ride.md:1:24 Use "dock" instead of "rack". Racks are unpowered. Dock: A powered stand where one bike is locked. fix: Use "dock": "Return the bike to any dock."
```

A `hidden:` line counts the findings left out and names the command that prints them all. Pass `--format json` when a program parses the findings. Act on each finding's [fix kind](/guide/findings#fix-kinds). Let your runner apply safe autofixes, automatic spelling or casing edits, then reread remaining findings. Read `why` and `term.nuance` before applying a suggestion or a [guessed `context` edit](/guide/casing#how-glosslint-picks-a-text-kind). For a rename, an identifier change glosslint never applies automatically, update every caller yourself.

After updating `docs/ride.md`, rerun `lint:terms`:

```md [docs/ride.md]
Return the bike to any dock.
```

```sh
npm run lint:terms
```

```txt [Output]

> lint:terms
> glosslint doctor && glosslint check docs

No problems in .agents/glossary.md.
No findings in 1 file.
```

## Look up a word

Run `npx glosslint explain <word>` to see which term a word belongs to. In [`examples/basic`](https://github.com/words-with-agents/glosslint/tree/main/examples/basic):

```sh
npx glosslint explain rack
```

```txt [Output]
Dock
  "rack" is an avoid word for Dock. Racks are unpowered.
  A powered stand where one bike is locked.
  A station is a group of docks.
  Avoid: rack (racks are unpowered), bay.
  Good: "Return the bike to any dock". Bad: "Return the bike to any rack".
  See: Docks https://example.com/docs/docks
  Related: Station
```

With a [`defineCorpus`](/guide/corpus) module, pass `--corpus <module>` to `npx glosslint print` and `npx glosslint test` ([Command line](/integrations/cli#print)). On the docs site, every page has raw Markdown at `/raw/<page>.md` (such as `/raw/guide/agents.md`), and `/llms.txt` indexes all pages except `/playground` and `/viewer`.

## Next

- [Findings and fixes](/guide/findings), inspect JSON reports and fix kinds
- [Command line](/integrations/cli), check every CLI flag and exit code
- [Integrations](/integrations), connect ESLint, Oxlint, Nuxt or x18n
