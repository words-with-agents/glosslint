import type { OperationContributionEntry } from "@vite-hub/runtime/operations";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { checkFiles, collectFiles } from "./cli-check.ts";
import { loadCorpus } from "./cli-corpus.ts";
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
const maxDetailBytes = 256 * 1024;

const section = {
  id: "glosslint",
  label: "Glosslint",
  description: "Review the words that differ from your glossary.",
  icon: "i-lucide-book-open-check",
  view: {
    kind: "operation-view",
    operation: "glosslint.list",
    columns: [
      { key: "term", label: "Term" },
      { key: "count", label: "Findings" },
    ],
    notice: "Checked when the app started or was built. Open a term to see up to 50 findings.",
    detail: {
      kind: "spec",
      version: 1,
      operation: "glosslint.get",
      spec: {
        root: "term",
        elements: {
          term: { type: "Stack", props: {}, children: ["description", "nuance", "uses"] },
          description: { type: "Text", props: { text: { $state: "/description" } } },
          nuance: { type: "Text", props: { text: { $state: "/nuance" } } },
          uses: {
            type: "Stack",
            props: {},
            repeat: { statePath: "/findings" },
            children: ["finding"],
          },
          finding: {
            type: "Section",
            props: { title: { $item: "/location" } },
            children: ["change", "why"],
          },
          change: {
            type: "KeyValue",
            props: { label: { $item: "/label" }, value: { $item: "/change" } },
          },
          why: { type: "Text", props: { text: { $item: "/why" } } },
        },
      },
    },
  },
} as const;

async function report(root: string, options: Options) {
  const loaded = await loadCorpus(root, options);
  const files = options.files.length ? await collectFiles(options.files, root, loaded) : [];
  const { findings } = checkFiles(files, root, loaded);
  return Array.from(
    Map.groupBy(findings, (finding) => finding.term.term),
    ([id, group]) => {
      const { description, nuance } = group[0]!.term;
      const term = {
        id,
        description,
        nuance,
        count: group.length,
        findings: group.slice(0, 50).map(({ file, line, column, text, why, fix, start, end }) => ({
          location: `${file}:${line}:${column}`,
          label: !fix ? "Review" : fix.kind === "autofix" ? "Autofix" : "Suggestion",
          change: fix ? `${text} → ${fix.replace}` : text,
          why: why === nuance ? undefined : why,
          start,
          end,
        })),
      };
      const findings = term.findings.splice(0);
      const size = () => Buffer.byteLength(JSON.stringify(term));
      if (size() > maxDetailBytes) term.nuance = undefined;
      if (size() > maxDetailBytes) term.description = undefined;
      let bytes = size();
      for (const finding of findings) {
        bytes += Buffer.byteLength(JSON.stringify(finding)) + (term.findings.length ? 1 : 0);
        if (bytes > maxDetailBytes) break;
        term.findings.push(finding);
      }
      return term;
    },
  ).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

export default function glosslintConsole(options: Options) {
  const root =
    options.root instanceof URL ? fileURLToPath(options.root) : resolve(options.root ?? ".");
  const module = resolve(root, ".vitehub/glosslint/operations.mjs");
  return {
    name: "glosslint",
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
