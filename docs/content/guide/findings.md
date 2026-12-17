---
title: Findings and fixes
description: "Reference for glosslint findings: JSON and tree reports, character offsets, finding codes and fix kinds."
navigation.order: 11
navigation.group: Reference
icon: i-lucide-list-checks
---

A finding names the finding code, matched text, message and term. Its `why`, `term.description`, `term.nuance`, `fix` and `see` fields are optional. They are omitted when undefined or when an in-place edit is unsafe.

## CLI report

A CLI report (`CliReport`) is the `{ findings, summary }` object printed by `glosslint check --format json`. `summary` counts `files`, `findings` and each code. With `--fix`, `summary.fixed` counts edits written and `findings` lists what remains.

Without `--format json`, `glosslint check` prints a tree starting with `[CODE] "text" in file:line:column`, optional `why`, `fix`, `term` and `see` branches, and a summary line. In [`examples/basic`](https://github.com/words-with-agents/glosslint/tree/main/examples/basic):

```sh
npx glosslint check docs/guide/riding.md --format json
```

```json [Output]
{
  "findings": [
    {
      "code": "GLOSSLINT_AVOID",
      "file": "docs/guide/riding.md",
      "line": 3,
      "column": 56,
      "start": 71,
      "end": 75,
      "text": "rack",
      "message": "Use \"dock\" instead of \"rack\". Racks are unpowered. Dock: A powered stand where one bike is locked. A station is a group of docks. See https://example.com/docs/docks",
      "why": "Racks are unpowered.",
      "fix": {
        "kind": "suggestion",
        "replace": "dock",
        "result": "Unlock a bike at any station, then return it to a free dock when you finish."
      },
      "term": {
        "term": "Dock",
        "description": "A powered stand where one bike is locked.",
        "nuance": "A station is a group of docks."
      },
      "see": "https://example.com/docs/docks"
    },
    {
      "code": "GLOSSLINT_TERM",
      "file": "docs/guide/riding.md",
      "line": 4,
      "column": 15,
      "start": 107,
      "end": 113,
      "text": "e-bike",
      "message": "\"e-bike\" is spelled \"eBike\".",
      "fix": {
        "kind": "autofix",
        "replace": "eBike",
        "result": "Check out our eBike fleet if the hill feels long."
      },
      "term": {
        "term": "eBike"
      }
    }
  ],
  "summary": {
    "files": 1,
    "findings": 2,
    "GLOSSLINT_TERM": 1,
    "GLOSSLINT_AVOID": 1,
    "GLOSSLINT_CASE": 0
  }
}
```

## Fields

`CliFinding` adds file positions, `fix.result` (the line after replacing `text`) and `TermSummary` (`Pick<Term, "term" | "description" | "nuance">`) to a matcher `Finding`.

| Field | Meaning |
| --- | --- |
| `code` | Finding code (`FindingCode`). |
| `file`, `line`, `column` | Relative path and 1-based start position. |
| `start`, `end` | Character offsets (0-based start and exclusive end) in the file. |
| `text` | Matched text as written. |
| `message` | One-line diagnostic printed by ESLint and Oxlint. |
| `why` | Optional avoid reason, else `Why`, else `How`. |
| `fix` | Optional `{ kind, replace, result }`. Omitted when unsafe in place, such as across a line break. |
| `term` | `TermSummary` (`{ term, description?, nuance? }`). |
| `see` | Optional first URL from `Links`. |

## Finding codes

A finding code identifies the mismatch and doubles as the ESLint and Oxlint `messageId`.

| Code | Reported when |
| --- | --- |
| `GLOSSLINT_TERM` | Wrong splits or hyphens, an avoid word sharing a term key, or a split identifier. |
| `GLOSSLINT_AVOID` | Text holds an avoid word. |
| `GLOSSLINT_CASE` | Wrong capitals for `exact`, `context` or an abbreviation. |

[`glosslint/only-in`](/integrations/rules#glosslintonly-in) reports `GLOSSLINT_ONLY_IN` in ESLint and Oxlint only, never in `glosslint check`.

## Fix kinds

A fix kind (`FixKind` on `Fix`, `{ kind, replace }`) states whether a runner may apply the change.

| Kind | Meaning |
| --- | --- |
| `autofix` | Safe spelling or casing fix (`e-bike` to `eBike`). On a guessed `context` kind, ESLint and Oxlint offer a suggestion, x18n drops `safe` so `--fix` skips it, and CLI `--fix` skips it. |
| `suggestion` | Avoid-word replacement (`rack` to `dock`) with reason and meaning for a person to confirm. |
| `rename` | Split identifier name (`daypassTotal`), never applied automatically because it touches callers. |

`createMatcher(corpus).check(text, kind)` returns `Finding[]`, omitting `file`, `line`, `column` and `fix.result` while attaching the full `Term`. Format findings with [JavaScript API](/guide/api) or automate edits with [Command line](/integrations/cli#fixing-findings).
