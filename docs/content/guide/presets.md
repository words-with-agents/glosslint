---
title: Use a preset
description: Load the built-in tech and inclusive presets in your glossary or corpus, override a single term or silence entries.
navigation.order: 4
icon: i-lucide-layers
---

A preset is a built-in [corpus](/guide/corpus) of ready-made terms you can extend from your glossary or code. glosslint ships two optional presets with non-overlapping keys, off by default, so you can enable either or both.

- `tech` (`glosslint/presets/tech`): 477 product and technology names built from [case-police](https://github.com/antfu/case-police), such as `GitHub` and `Apple Pay`, plus 7 allowed joined spellings. Every term uses `exact` casing with `skip: ["lower", "upper"]`, so `github` and `GITHUB` pass while `Github` fails.
- `inclusive` (`glosslint/presets/inclusive`): 37 terms with avoid reasons, examples and an empty `allow` list. It suggests `allowlist` for `"whitelist"` and `placeholder` for `"dummy data"`. It flags phrases like `"master server"` while leaving uses like a git `master` branch alone.

## Load presets

With [glosslint installed](/guide/installation), use only the two files below in a fresh project. List presets under `Presets:` in `.agents/glossary.md` and check `docs`:

```md [.agents/glossary.md]
# Glossary

Presets: tech, inclusive
```

```md [docs/guide.md]
Use Github or github. Use a whitelist. Pay with Apple pay.
```

```sh
npx glosslint check docs
```

```txt [Output]
[GLOSSLINT_CASE] "Github" in docs/guide.md:1:5
├▶ fix: Change to "GitHub": "Use GitHub or github. Use a whitelist. Pay with Apple pay."
╰▶ term: GitHub

[GLOSSLINT_AVOID] "whitelist" in docs/guide.md:1:29
├▶ why: It ties white to good and permitted.
├▶ fix: Use "allowlist": "Use Github or github. Use a allowlist. Pay with Apple pay."
╰▶ term: allowlist, a list of entries that are let through.

[GLOSSLINT_CASE] "Apple pay" in docs/guide.md:1:49
├▶ fix: Change to "Apple Pay": "Use Github or github. Use a whitelist. Pay with Apple Pay."
╰▶ term: Apple Pay

3 findings in 1 of 1 file.
```

Notice `"a allowlist"` still needs a human edit. In code, import the default `Corpus` exports into [`defineCorpus`](/guide/corpus):

```ts [glossary.ts]
import { defineCorpus, fromGlossary } from "glosslint";
import inclusive from "glosslint/presets/inclusive";
import tech from "glosslint/presets/tech";

export default defineCorpus({
  extends: [tech, inclusive, fromGlossary()],
});
```

## Override a term

Defining a term replaces the preset entry whole. Adding `## GitHub` drops `tech`'s `lower` and `upper` skips. In `docs/guide.md`, `github` now fails, and `GITHUB` would too:

```md [.agents/glossary.md]
# Glossary

Presets: tech

## GitHub
```

```sh
npx glosslint check docs
```

```txt [Output]
[GLOSSLINT_CASE] "Github" in docs/guide.md:1:5
├▶ fix: Change to "GitHub": "Use GitHub or github. Use a whitelist. Pay with Apple pay."
╰▶ term: GitHub

[GLOSSLINT_CASE] "github" in docs/guide.md:1:15
├▶ fix: Change to "GitHub": "Use Github or GitHub. Use a whitelist. Pay with Apple pay."
╰▶ term: GitHub

[GLOSSLINT_CASE] "Apple pay" in docs/guide.md:1:49
├▶ fix: Change to "Apple Pay": "Use Github or github. Use a whitelist. Pay with Apple Pay."
╰▶ term: Apple Pay

3 findings in 1 of 1 file.
```

## Allow a word or phrase

An allowed phrase is text glosslint never flags. Add entries under `Allow:` to silence a preset term. List both spaced and joined forms for multi-word names because spaces match separators only:

```md [.agents/glossary.md]
# Glossary

Presets: tech, inclusive
Allow: Apple Pay, ApplePay, whitelist
```

```sh
npx glosslint check docs
```

```txt [Output]
[GLOSSLINT_CASE] "Github" in docs/guide.md:1:5
├▶ fix: Change to "GitHub": "Use GitHub or github. Use a whitelist. Pay with Apple pay."
╰▶ term: GitHub

1 finding in 1 of 1 file.
```

## Next

- [case-police spellings](/guide/case-police), inspect the seven joined spellings in `tech`
- [Corpus and term fields](/guide/corpus#merge-order), read merge order rules
- [The glossary file](/guide/glossary), look up every glossary field
