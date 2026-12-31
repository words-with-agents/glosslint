---
title: Command line
navigation.title: CLI
description: Reference for all six glosslint CLI commands, flags, color rules, exit codes, autofix limits and baseline snapshots.
navigation.order: 10
navigation.group: Reference
icon: i-lucide-terminal
---

The CLI is not under package `exports`. Run it from the shell as `npx glosslint` or `pnpm exec glosslint`. Pass `--help` for commands and options or `--version` for the package version.

| Command | Summary |
| --- | --- |
| `glosslint [check] [...paths]` | Default command. Checks Markdown, MDX and text files, writes autofixes with `--fix`, and manages baselines. |
| `glosslint doctor` | Checks `.agents/glossary.md` format, values, `Good`/`Bad` examples and `Only in` paths, and rewrites fixable layout issues with `--fix`. |
| `glosslint test` | Runs every term's `Good` and `Bad` examples against the whole loaded corpus, including presets and `--corpus` additions. |
| `glosslint print` | Prints the loaded corpus as Markdown (`--format md`) or JSON (`--format json`). |
| `glosslint explain <query>` | Looks up a term by name, abbreviation, form, avoid word, misspelling or mention. |
| `glosslint export` | Prints an x18n or per-locale diglot glossary as YAML, or merges it into a file with `--merge`. |

| Common input or setting | Rule |
| --- | --- |
| `--glossary <path>` | Reads another glossary file instead of `.agents/glossary.md` in the current folder (all six commands). |
| `--corpus <module>` | Imports a default-exported [`Corpus`](/guide/corpus) on `check`, `test`, `print`, `explain` and `export` (never `doctor`). Resolves a relative path from cwd, then a package from cwd, then from glosslint's install (such as `glosslint/presets/tech`). |
| Mutual exclusion | On the five commands accepting `--corpus`, combining it with `--glossary` exits `2` with `GLOSSLINT_USAGE` (`--corpus and --glossary both name the corpus.`). |
| Color (`check`, `test`, `doctor`) | `--color` and `--no-color` override auto detection. Otherwise any nonempty `NO_COLOR` disables color even if `FORCE_COLOR` is set. Otherwise `FORCE_COLOR=0` or `false` disables and any other value enables. Else color runs only on a terminal when `TERM` is not `dumb`. JSON stdout never has color codes. |

| Exit code | Meaning |
| --- | --- |
| `0` | Clean `check`, `--update-baseline` write, clean `doctor`, passing or empty `test`, matched `explain`, `print` or `export`. |
| `1` | `check` findings (or findings left after `--fix`), remaining `doctor` problems, failing `test` example, or unmatched `explain`. |
| `2` | Configuration, glossary-loading or usage error on stderr (invalid flags, bad `--format`, missing `explain` query or invalid baseline). |

## check

Without write flags (`--fix` or `--update-baseline`), `glosslint check` is read-only. Passing no path checks the current folder.

| Flag or input | Behavior |
| --- | --- |
| `[...paths]` | Mix of files, folders and globs. Missing literal path triggers `"<path>" does not exist.` Deduplicates absolute paths and sorts by display path. |
| Folder walk and `--ext <list>` | Folder walks select `.md`, `.mdx` and `.txt`. Both folder walks and globs skip `node_modules` and `.git`. `--ext md,mdx` filters folders only (explicit files and globs bypass it), trims whitespace, strips one leading dot and errors with `--ext is empty.` if none remain. Explicit `.markdown` files parse as Markdown though folder walks omit them by default. |
| Glossary exclusion | Directly loaded glossaries are skipped even by explicit path, symlink or hard link. `--corpus` excludes no glossary by name. |
| `--format <text\|agent\|json>` | Default `agent` when a [coding agent](/guide/agents#review-edits-and-rerun) runs the command, else `text`. Invalid values trigger `Use --format text, --format agent or --format json.` ([Findings and fixes](/guide/findings)). |
| `--full` | Prints every finding in the `agent` format, past its 8,000-character limit. |
| `--fix` | Writes eligible autofixes in up to ten passes ([Fixing findings](#fixing-findings)). |
| `--baseline [file]` | Suppresses findings recorded in `.agents/glossary-baseline.json` or `<file>`. |
| `--update-baseline [file]` | Replaces the full snapshot at `.agents/glossary-baseline.json` or `<file>` and exits `0`. |

Run the next command in [`examples/basic`](https://github.com/words-with-agents/glosslint/tree/main/examples/basic), where `Allow:` permits `check out our` and `roof rack`, fenced code is skipped, `tech` supplies `Apple Pay` and `inclusive` supplies `staffed` for `Manned`.

```sh
npx glosslint check docs/guide
```

```txt [Output]
[GLOSSLINT_CASE] "day pass" in docs/guide/passes.md:1:12
├▶ fix: Change to "Day Pass": "# Buying a Day Pass"
╰▶ term: Day Pass

[GLOSSLINT_CASE] "Day Pass" in docs/guide/passes.md:3:7
├▶ fix: Change to "day pass": "Buy a day pass at the kiosk, or pay with Apple pay in the app."
╰▶ term: Day Pass

[GLOSSLINT_CASE] "Apple pay" in docs/guide/passes.md:3:42
├▶ fix: Change to "Apple Pay": "Buy a Day Pass at the kiosk, or pay with Apple Pay in the app."
╰▶ term: Apple Pay

[GLOSSLINT_AVOID] "Manned" in docs/guide/passes.md:4:1
├▶ why: It assumes the people on duty are men.
├▶ fix: Use "Staffed": "Staffed stations sell passes from 7:00 to 19:00."
╰▶ term: staffed, having people on duty.

[GLOSSLINT_AVOID] "rack" in docs/guide/riding.md:3:56
├▶ why: Racks are unpowered.
├▶ fix: Use "dock": "Unlock a bike at any station, then return it to a free dock when you finish."
├▶ term: Dock, a powered stand where one bike is locked.
╰▶ see: https://example.com/docs/docks

[GLOSSLINT_TERM] "e-bike" in docs/guide/riding.md:4:15
├▶ fix: Change to "eBike": "Check out our eBike fleet if the hill feels long."
╰▶ term: eBike

6 findings in 2 of 2 files.
```

In `passes.md`, `day pass` in the heading becomes `Day Pass`, and `Day Pass` in the sentence becomes `day pass`.

### Fixing findings

The `--fix` flag writes only non-overlapping literal matches marked `autofix` whose replacement differs from the match. It skips guessed `context` changes, avoid-word suggestions, skipped code, frontmatter and ignored lines. Fixing repeats for up to ten passes until no edits remain, so pathological inputs may still change on a second run.

When edits are written, text output prints remaining findings, the fix count and changed files out of checked files, exiting `1` only if findings remain. For this separate example, use the two files from [Introduction](/guide) in a fresh project:

```sh
npx glosslint check docs --fix
```

```txt [Output]
Fixed 1 finding in 1 of 1 file.
```

### Baselines

A baseline is a JSON snapshot of existing findings that reports only new matches. A suppression hides a recorded file, code and text up to its stored count. A stale occurrence is a stored count that no longer appears in checked files.

In a separate project, use the `Dock` glossary and original `docs/ride.md` from [step 2 of the quick start](/guide/installation). Add `docs/help.txt` containing `Use a dock here.` Run both commands from that project's root:

```sh
npx glosslint check docs --update-baseline
```

```txt [Output]
Wrote 1 finding in 1 entry to .agents/glossary-baseline.json.
```

```json [.agents/glossary-baseline.json]
{
  "version": 1,
  "entries": [
    {
      "file": "docs/ride.md",
      "code": "GLOSSLINT_AVOID",
      "text": "rack",
      "count": 1
    }
  ]
}
```

```sh
npx glosslint check docs --baseline
```

```txt [Output]
No findings in 2 files.
Baseline: 1 finding suppressed, 0 no longer occur.
```

| Baseline rule | Details |
| --- | --- |
| Snapshot format | `version: 1` with unique entries grouped by relative `/`-separated `file`, `code` and `text` with positive safe integer `count`. Moving lines preserves suppression, while extra occurrences report in file order. |
| Reports | Text counts suppressed and stale occurrences in checked files only. `--baseline --format json` adds `summary.baseline: { suppressed, stale }`. |
| Updating | `--update-baseline` replaces the full snapshot, so pass all original paths to retain suppressions outside a partial check. |
| Safety checks | Destination must be new or a valid regular baseline file (`"<path>" is not a valid baseline.` or `The baseline "<path>" is not a regular file.`). It cannot alias a checked input including symlink or hard-link aliases (`The baseline "<path>" is a checked input.`), or the glossary, corpus or any `glossary.md` (`The baseline "<path>" would overwrite the glossary or corpus.`). Missing `--baseline` triggers `The baseline "<path>" does not exist.` Move an invalid baseline aside and regenerate with all original paths. |
| Flag order | Invalid or missing baselines stop before `--fix` writes files. `--update-baseline` overrides `--baseline`. `--fix --update-baseline` snapshots findings left after fixing. `--update-baseline --format json` prints the full JSON report while writing the snapshot. `--fix --baseline` fixes before suppressing remaining findings. |

## doctor

See [Glossary and configuration errors](/guide/config-errors#glossary-problem-codes) for every `G001`–`G009` and `C013` code.

| Option or rule | Behavior |
| --- | --- |
| `--fix` | Rewrites fixable title, field-name and layout problems (`G001`–`G003`) when no blocking problem exists. Repeating `--fix` on a canonical file changes no bytes. Missing `Only in` paths still report `GLOSSLINT_C013`. |
| `--format <text\|json>` | Default `text` prints code, path, line, reason, fix and term (when not quoted in reason), or `No problems in .agents/glossary.md.` when clean. `json` prints `{ problems, summary }` after fixes, adding `file` to each problem and `file`, `problems`, `fixable` and `fixed` in `summary`. Invalid values trigger `Use --format text or --format json.` |

In [`examples/basic`](https://github.com/words-with-agents/glosslint/tree/main/examples/basic):

```sh
npx glosslint doctor
```

```txt [Output]
No problems in .agents/glossary.md.
```

## test

| Outcome | Behavior |
| --- | --- |
| Examples present | Counts only terms with examples. A failure names the input, explains what the matcher found or missed and suggests a fix, exiting `1`. |
| No examples | Prints `No term has examples.` and exits `0`. |

> [!WARNING]
> Piping to `tail` or `sed` replaces `$?` with the last command's exit status unless `pipefail` is set, hiding a non-zero `glosslint` exit.

In [`examples/basic`](https://github.com/words-with-agents/glosslint/tree/main/examples/basic):

```sh
npx glosslint test | tail -n 3
```

```txt [Output]
✓ Dock                    1 good, 1 bad

38 terms, 0 failing.
```

## print

| Flag | Behavior |
| --- | --- |
| `--format md` (default) | Prints Markdown with `Only in` paths relative to the current folder and any reason. |
| `--format json` | Prints `{ terms, allow }` keeping absolute `onlyIn` paths. Unsupported formats trigger `Use --format md or --format json.` |

In [`examples/basic`](https://github.com/words-with-agents/glosslint/tree/main/examples/basic):

```sh
npx glosslint print | sed -n '/^## Dock$/,/^$/p'
```

```txt [Output]
## Dock
A powered stand where one bike is locked.
- A station is a group of docks.
- Don't write: rack (racks are unpowered), bay.
- Good: "Return the bike to any dock". Bad: "Return the bike to any rack".
- See: [Docks](https://example.com/docs/docks).
```

## explain

| Case | Behavior |
| --- | --- |
| `<query>` | Required (omitting exits `2`). Matches term, abbreviation, `forms`, avoid word, misspelling or mention, showing `Only in` relative to cwd. |
| Exits | `0` on a match, or `1` with `No term in the corpus matches "<query>".` |

In [`examples/basic`](https://github.com/words-with-agents/glosslint/tree/main/examples/basic):

```sh
npx glosslint explain e-bike
```

```txt [Output]
eBike
  "e-bike" is spelled "eBike".
  Always written "eBike".
```

```sh
npx glosslint explain scooter
```

```txt [Output]
No term in the corpus matches "scooter".
```

## export

Prints YAML unless given `--merge <file>`. See [Share terms with translators](/integrations/export#x18n) and [diglot](/integrations/export#diglot).

| Flag | Default | Behavior |
| --- | --- | --- |
| `--merge <file>` | none | Updates an existing x18n or diglot YAML file in place. |
| `--note <full\|short>` | `full` | Outside `--diglot`, sets `note` to `What` and `How` (`full`) or `What` without `How` (`short`), keeping any `keep (gloss)` notes. Invalid values trigger `--note is "<value>".` recommending `full` or `short`. |
| `--source-locale <locale>` | `en` | Locale whose `forms` match entries during `--merge` and feed diglot `match` patterns. |
| `--diglot <locale>` | none | Exports one locale's diglot `terms:` map, bypassing `--note` and using the locale's `Hints` item. |
