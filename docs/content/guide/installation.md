---
title: Check your first file
description: Install glosslint, write a two-file glossary project, validate it with doctor and confirm your first edit.
navigation.order: 2
icon: i-lucide-download
---

Set up a fresh two-file project, flag a forbidden word and verify your fix in four steps. Or paste this prompt into a coding agent:

```text [Prompt]
Follow https://glosslint.wordswithagents.com/guide/installation to install glosslint, add a Dock term that flags rack, validate and check the file, update it to dock and verify the clean run.
```

## Before you start

- Node 22.18 or later with `npm`, `npx` and your package manager in a clean project folder holding an empty `package.json` (`{}`).

::steps
### 1. Install glosslint

```sh pm
pnpm add -D glosslint
```

Create the `.agents` and `docs` folders if they do not exist yet.

### 2. Write two files

Define `Dock` with an avoid word, a word your glossary forbids in favor of a preferred term. Keep `docs/ride.md` as the only file in `docs`.

```md [.agents/glossary.md]
# Glossary

## Dock
What: A powered stand where one bike is locked.
Avoid:
- rack: Racks are unpowered.
```

```md [docs/ride.md]
Return the bike to any rack.
```

### 3. Validate and check

Validate `.agents/glossary.md` and check `docs`. The first command exits `0` and the second exits `1`. Neither edits the file.

```sh
npx glosslint doctor
```

```txt [Output]
No problems in .agents/glossary.md.
```

```sh
npx glosslint check docs
```

```txt [Output]
[GLOSSLINT_AVOID] "rack" in docs/ride.md:1:24
├▶ why: Racks are unpowered.
├▶ fix: Use "dock": "Return the bike to any dock."
╰▶ term: Dock, a powered stand where one bike is locked.

1 finding in 1 of 1 file.
```

An avoid word creates a suggestion, a proposed replacement that you confirm yourself. Even `check --fix` leaves suggestions unchanged.

### 4. Edit and verify

Replace `rack` with `dock` in `docs/ride.md`, then rerun the check. It now exits `0`.

```md [docs/ride.md]
Return the bike to any dock.
```

```sh
npx glosslint check docs
```

```txt [Output]
No findings in 1 file.
```
::

## Next

- [The glossary file](/guide/glossary), add casing rules, examples, links and translation fields
- [Check edits with a coding agent](/guide/agents), wire a project script into `AGENTS.md`
- [Command line](/integrations/cli), explore check flags, autofix and baselines
