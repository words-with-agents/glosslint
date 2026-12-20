import type { OperationContributionEntry } from "@vite-hub/runtime/operations";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { checkFiles, collectFiles } from "./cli-check.ts";
import { loadCorpus } from "./cli-corpus.ts";
import { badExamples, casingOf } from "./glossary-entry.ts";
import type { Term } from "./types.ts";
import { toPosix } from "./posix.ts";
import operations from "./vitehub/operations.ts";

interface Options {
  root?: string | URL;
  files: readonly string[];
  glossary?: string;
  corpus?: string;
}

const reportDeny = "**/.vitehub/glosslint/**";
const defaultDeny = [
  ".env",
  ".env.*",
  "*.{crt,pem,key,p12,pfx,cer,der}",
  ".npmrc",
  ".yarnrc.yml",
  "**/.git/**",
];
const maxEntryBytes = 256 * 1024;
// Only send fields the entry displays, in the order to drop them if it grows too large.
const viewerFields = [
  "forms",
  "translations",
  "links",
  "examples",
  "avoid",
  "why",
  "nuance",
  "description",
  "abbr",
] as const;

const section = {
  id: "glosslint",
  label: "Glosslint",
  description: "Review the words that differ from your glossary.",
  icon: "i-lucide-book-open-check",
  view: {
    kind: "operation-view",
    component: "glosslint/console",
    layout: "entries",
    columns: [
      { key: "term.term", label: "Term" },
      { key: "term.description", label: "Description" },
      { key: "findings", label: "Findings" },
    ],
    operation: "glosslint.list",
    notice: "Checked at startup or build time. Each term shows up to 50 findings.",
  },
} as const;

async function report(root: string, options: Options) {
  const loaded = await loadCorpus(root, options);
  const files = options.files.length ? await collectFiles(options.files, root, loaded) : [];
  const { findings, matcher } = await checkFiles(files, root, loaded);
  const byTerm = Map.groupBy(findings, (finding) => finding.term.term);
  return loaded.corpus.terms
    .flatMap((term) => {
      const id = term.term;
      const group = byTerm.get(id);
      if (!group) return [];

      const findings = group.slice(0, 50).map(({ file, line, column, text, fix }) => {
        const label = !fix ? "Review" : fix.kind === "autofix" ? "Autofix" : "Suggestion";
        const change = fix ? `${text} → ${fix.replace}` : text;
        return `${change} · ${label}\n${file}:${line}:${column}`;
      });
      const fields: Term = { term: id };
      for (const key of viewerFields) {
        if (key === "examples") {
          if (term.examples?.good) fields.examples = { good: term.examples.good };
        } else if (term[key] !== undefined) Object.assign(fields, { [key]: term[key] });
      }
      const entry = {
        id,
        term: fields,
        bad: badExamples(term, matcher),
        casing: casingOf(term, loaded.corpus),
        count: group.length,
        findings: "",
      };
      const size = () => Buffer.byteLength(JSON.stringify(entry));
      for (const key of viewerFields) {
        if (size() <= maxEntryBytes) break;
        if (key === "examples") entry.bad = [];
        delete fields[key];
      }
      do {
        const more = group.length - findings.length;
        entry.findings = [...findings, more ? `${more} more in the CLI` : ""]
          .filter(Boolean)
          .join("\n\n");
        if (size() <= maxEntryBytes) return [entry];
      } while (findings.pop());
      throw new Error("glosslint: The term name exceeds the Console entry size limit.");
    })
    .sort((a, b) => a.id.localeCompare(b.id, "en", { sensitivity: "base" }));
}

export default function glosslintConsole(options: Options) {
  const root =
    options.root instanceof URL ? fileURLToPath(options.root) : resolve(options.root ?? ".");
  const module = resolve(root, ".vitehub/glosslint/operations.mjs");
  const moduleId = toPosix(module);
  return {
    name: "glosslint",
    // Vite also applies the file deny list to its server module runner.
    applyToEnvironment: (environment: { config: { consumer: string } }) =>
      environment.config.consumer === "server",
    load(id: string) {
      if (id === moduleId) return readFile(module, "utf8");
    },
    config: {
      order: "post" as const,
      handler(
        config: { server?: { fs?: { deny?: string[] } } },
        { command }: { command: "build" | "serve" },
      ) {
        if (command === "serve") {
          const fs = ((config.server ??= {}).fs ??= {});
          fs.deny = [...new Set([...(fs.deny ?? defaultDeny), reportDeny])];
        }
      },
    },
    configResolved(config: {
      command: "build" | "serve";
      publicDir: string;
      server: { fs: { strict: boolean; deny: string[] } };
    }) {
      if (
        config.command === "serve" &&
        (!config.server.fs.strict || !config.server.fs.deny.includes(reportDeny))
      ) {
        throw new Error("glosslint: Vite's strict filesystem protection must deny the report.");
      }
      if (config.publicDir) {
        const path = relative(config.publicDir, module);
        if (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path)) {
          throw new Error(
            "glosslint: The generated report must be outside Vite's public directory.",
          );
        }
      }
    },
    vitehub: {
      consoleSections: [section],
      async operations(): Promise<OperationContributionEntry[]> {
        const terms = await report(root, options);
        await mkdir(dirname(module), { recursive: true });
        await writeFile(
          module,
          `import operations from "glosslint/vitehub/operations"\nexport default operations(${JSON.stringify(terms)})\n`,
        );
        return [{ module, load: async () => operations(terms) }];
      },
    },
  };
}
