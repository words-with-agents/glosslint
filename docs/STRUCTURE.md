# Glosslint documentation

A developer with one preferred product name wants to catch a different spelling in a file. Start with a glossary and a check they can run. Show how to adopt the same terms in their tools, then put the exact settings, limits and failure modes where they can look them up.

Site total: at most 11,900 words of prose and tables

Budget counts prose outside tables and code. Table words are estimates. Examples show the input file, the command and its result. Leave room for corrections within the site total. Each fact has one home. Link to it from the other pages.

| Page | Kind | Group | Title | Budget | Table words | Holds |
| --- | --- | --- | --- | ---: | ---: | --- |
| `index.md` | home | Header | glosslint | 65 | 0 | Keep the hero, human install, agent prompt and direct route to the first check. Link the tool chooser. |
| `guide/index.md` | entry | Guide | Introduction to glosslint | 185 | 0 | See the spelling check in two files. Decide whether this is the right tool. Link straight to setup and integrations. |
| `guide/installation.md` | quick start | Guide | Check your first file | 240 | 0 | Install, write a term and one sentence, see a suggestion and verify the edit. Include one prompt for an agent. |
| `guide/agents.md` | guide | Guide | Check edits with a coding agent | 265 | 0 | Start with the uncorrected file. Wire AGENTS.md to a project script. Explain a word, review the edit and rerun. |
| `guide/presets.md` | guide | Guide | Use a preset | 265 | 0 | Add tech and inclusive, override one name or allow both spellings. Include the two package imports. |
| `guide/casing.md` | concept | Concepts | Casing and text kinds | 620 | 140 | How glosslint chooses spelling, case, label, header and sentence. Cover plurals, inflections, classification order, guesses, kindOf and wholeLabel. |
| `guide/folders.md` | concept | Concepts | A glossary per folder | 330 | 0 | How depth, Covers, Parent, conflicting terms, presets and overrides determine what one file sees. Only the tree API chooses per file. |
| `guide/case-police.md` | reference | Reference | case-police spellings | 80 | 35 | Look up the seven joined spellings that tech allows, their spaced terms and the effect of lowercase and uppercase skips. |
| `guide/ignored-text.md` | reference | Reference | Ignored text | 115 | 235 | Look up exceptions by input, including exact terms, skips, file syntax and the scope of glosslint-ignore. Distinguish readable Comark props from code and styling. |
| `guide/glossary.md` | reference | Reference | The glossary file | 440 | 600 | One complete file, layout, all five corpus and thirteen term fields in canonical order. Detail Avoid, Only in, locale syntax and links to the viewer and folder rules. |
| `guide/corpus.md` | reference | Reference | Corpus and term fields | 250 | 310 | Define the corpus. One default export followed by defineCorpus input, defaults, types, allow matching, merge order and all Term fields including decisions, patterns, hints and skip. |
| `guide/findings.md` | reference | Reference | Findings and fixes | 240 | 175 | Read a CLI report. Distinguish codes, optional fields, match offsets, editor messages, fix kinds and automatic edits. Contrast the matcher result. |
| `guide/config-errors.md` | reference | Reference | Glossary and configuration errors | 275 | 495 | Look up G001–G010, C001–C013, USAGE and ERROR. Map each to cause, remedy and load or write consequence. Include CONFIG_ERRORS and the error shape. Include the adapters that reject competing glossary and corpus settings. |
| `guide/api.md` | reference | Reference | JavaScript API | 290 | 540 | Index ten JS entry points by import. Own readers, trees, matcher, formatters, helpers, decisions and conversion. Cross-link types and options to their owners. |
| `integrations/index.md` | reference | Integrations | Integrations | 90 | 130 | Pick by input, whether the tool writes and the form of the glossary or corpus it takes. Point to a single setup per tool. |
| `integrations/eslint.md` | guide | Integrations | Check code and locales with ESLint | 295 | 0 | Wire flat config with the right parsers and source files. Check one Vue, TS and YAML example and see what fixing leaves. |
| `integrations/nuxt.md` | guide | Integrations | Check a Nuxt app | 415 | 0 | Add the module and check the source locale. Resolve missing locales or warnings and show where manual parser setup is required. Separate configuration errors from warnings. |
| `integrations/oxlint.md` | guide | Integrations | Check scripts with Oxlint | 245 | 0 | Enable five rules, choose a glossary path and check a script. Explain what to run for templates, YAML and Markdown. |
| `integrations/x18n.md` | guide | Integrations | Check source messages with x18n | 285 | 0 | Use one corpus for the plugin and the translator glossary. Identify safe message fixes, manual actions and hard-coded strings. Verify the entries. |
| `integrations/vitehub.md` | guide | Integrations | Review terms in ViteHub Console | 375 | 0 | Register Vite or Nuxt plugin, authorize access, protect the report, decide whether to enable viewers, find a term and refresh. |
| `integrations/export.md` | guide | Integrations | Share terms with translators | 450 | 160 | Prepare and merge shared x18n or per-locale diglot YAML. Warn before merging which translator edits can be lost. Explain matching and conflicts. |
| `integrations/rules.md` | reference | Reference | ESLint and Oxlint rules | 200 | 280 | Map five rule IDs to sites, messages and fixes. Detail only-in, identifiers and exceptional positions once for both plugins. |
| `integrations/options.md` | reference | Reference | Integration options | 270 | 650 | One option table per adapter with literal types, defaults and precedence. Include parsers, exclusions, source-locale discovery, severity and ViteHub limits. |
| `integrations/cli.md` | reference | Reference | Command line | 435 | 625 | Six commands, common inputs, color, flags by command, exits and writes. Include the baseline lifecycle, its safety checks and the ten-pass ceiling. |
| `playground.md` | home | Header | Playground | 120 | 0 | Keep the app, sample, tabs, lint, doctor, quick fixes, editing and the precise Fix all behavior. |
| `viewer.md` | home | Header | Glossary viewer | 5 | 0 | Keep the existing component alone. No body copy. |

## What to leave out

- A second table of the same fields, rules or options. Link to the first one.
- Dictionary test counts, source locations and internal implementation details that do not affect a decision.
- Repeated sample transformations when one example already shows the behavior.
- Installation logs, local paths and output that depends on a hosted session.
- A separate troubleshooting entry for a message that already gives the remedy. Keep stable codes and the effect on loading and writing files.
