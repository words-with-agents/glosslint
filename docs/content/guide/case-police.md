---
title: case-police spellings
description: Look up the seven joined spellings allowed by the tech preset and how lowercase and uppercase skips work.
navigation.order: 7
navigation.group: Reference
icon: i-lucide-arrow-right-left
---

The `tech` [preset](/guide/presets) is generated from [case-police](https://github.com/antfu/case-police) 2.2.1 (MIT license) with 477 terms and 7 allowed joined spellings. Every term uses `case: "exact"` and `skip: ["lower", "upper"]`, so all-lowercase and all-uppercase words pass.

| Term in `tech` | Allowed joined spelling |
| --- | --- |
| `Ant Design` | `AntDesign` |
| `Ant Design Vue` | `AntDesignVue` |
| `Composition API` | `CompositionAPI` |
| `Graph RAG` | `GraphRAG` |
| `Naive UI` | `NaiveUI` |
| `Tailwind CSS` | `TailwindCSS` |
| `Windi CSS` | `WindiCSS` |

With `tech`, `Antdesign` stays unchanged while `Ant design` becomes `Ant Design`:

```md [.agents/glossary.md]
# Glossary

Presets: tech
```

```md [docs/guide.md]
Use Github, github, GITHUB, Antdesign, and Ant design.
```

```sh
npx glosslint check docs
```

```txt [Output]
[GLOSSLINT_CASE] "Github" in docs/guide.md:1:5
├▶ fix: Change to "GitHub": "Use GitHub, github, GITHUB, Antdesign, and Ant design."
╰▶ term: GitHub

[GLOSSLINT_CASE] "Ant design" in docs/guide.md:1:44
├▶ fix: Change to "Ant Design": "Use Github, github, GITHUB, Antdesign, and Ant Design."
╰▶ term: Ant Design

2 findings in 1 of 1 file.
```
