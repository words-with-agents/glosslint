---
title: A glossary per folder
description: Organize monorepo glossaries by folder, understand depth, Covers, Parent and overrides and load per-file corpora.
navigation.order: 6
navigation.group: Concepts
icon: i-lucide-folder-tree
---

Any folder can hold its own `.agents/glossary.md`, applying to that folder and every file under it. Only `fromGlossaries()` selects glossaries per file. ESLint, Oxlint, x18n, the Nuxt module and the CLI each load one glossary.

## How chains and depth work

A chain is the ordered list of glossaries that reach a file, from root to nearest. Depth is how many folders below the root a glossary's scope sits.

Calling `fromGlossaries()` scans down from `root` once, skipping `node_modules`, `.git` and hidden folders. The `Covers:` field extends a glossary to extra root-relative folders. Each covered folder counts at its own depth below the root. For example, `docs/content/docs/queue` sits at depth 4, so a glossary covering it is nearer there than `docs/.agents/glossary.md` at depth 1.

Setting `Parent: none` cuts every glossary above it to start a fresh chain. Use it in examples and fixtures that must not inherit the project's words.

```md [.agents/glossary.md]
# Glossary

## Job
What: A task.

## Worker
Avoid: agent
```

```md [packages/queue/.agents/glossary.md]
# Glossary

The words of the queue package and its docs page.

Covers: docs/content/docs/queue

## Job
What: One unit of work the queue runs.
```

```md [fixtures/.agents/glossary.md]
# Glossary

Parent: none

## Task
```

```js [example.mjs]
import { fromGlossaries } from "glosslint";
console.log(JSON.stringify(fromGlossaries().corpusFor("packages/queue/start.md"), null, 2));
```

```sh
node example.mjs
```

```json [Output]
{
  "kind": "glosslint.corpus",
  "terms": [
    {
      "term": "Worker",
      "avoid": [
        "agent"
      ]
    },
    {
      "term": "Job",
      "description": "One unit of work the queue runs."
    }
  ],
  "allow": []
}
```

## Overrides and merging

An override occurs when a nearer glossary changes what a farther glossary in the chain says.

- A nearer term replaces a farther term with the same words whole.
- `Allow` lists join across the chain.
- `Casing` is set per kind by the nearest glossary that sets that kind.
- A nearer term lifts a farther avoid word that has its words.
- A nearer avoid word matching a farther term drops that term in nearer folders, including presets loaded there, until a deeper glossary defines it again.
- A preset loaded by a farther glossary is not loaded again, so root overrides stay.

## Checking conflicts with `doctorGlossaries`

Calling `doctorGlossaries()` checks every glossary under `root` and lists each override. It reports `GLOSSLINT_G010` when two glossaries define the same term for one folder at the same depth. Only `Covers:` can cause that conflict.

```md [docs/content/docs/queue/.agents/glossary.md]
# Glossary

## Job
What: A queued operation.
```

```js [example.mjs]
import { doctorGlossaries } from "glosslint";
console.log(JSON.stringify(doctorGlossaries().reports.flatMap(report => report.problems), null, 2));
```

```sh
node example.mjs
```

```json [Output]
[
  {
    "code": "GLOSSLINT_G010",
    "line": 7,
    "why": "\"Job\" is also a term of docs/content/docs/queue/.agents/glossary.md, and both glossaries reach docs/content/docs/queue at the same depth, so neither is nearer.",
    "fix": "Define the term in one of the two glossaries, or remove the `Covers` entry that makes them meet.",
    "fixable": false,
    "term": "Job"
  }
]
```

## Related

- [The glossary file](/guide/glossary#a-glossary-per-folder), syntax for `Covers` and `Parent`
- [JavaScript API](/guide/api#fromglossaries), `fromGlossaries` and `doctorGlossaries` signatures
- [Glossary and configuration errors](/guide/config-errors#glossary-problem-codes), `GLOSSLINT_G010` details
