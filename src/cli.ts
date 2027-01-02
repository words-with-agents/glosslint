#!/usr/bin/env node
import { realpathSync, existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { cac } from "cac";
import pkg from "../package.json" with { type: "json" };
import type { CheckOptions } from "./cli-check.ts";
import type { ExportOptions } from "./cli-export.ts";
import type { CliIo, CommandOptions, ConfigErrorLike } from "./cli-corpus.ts";
import type { GlossaryProblem } from "./glossary.ts";
import type { Corpus, CorpusTestFailure, Finding } from "./types.ts";

export { checkFileText, maskMarkdown } from "./check-text.ts";

const DEFAULT_GLOSSARY = ".agents/glossary.md";
const DEFAULT_BASELINE = ".agents/glossary-baseline.json";

/** Options of `glosslint print`. */
export interface PrintOptions extends CommandOptions {
  /** `md` (default) or `json`. */
  format?: string;
}

/** Options of `glosslint doctor`. */
export interface DoctorOptions {
  /** The glossary file. Default: `.agents/glossary.md` in `cwd`. */
  glossary?: string;
  /** Rewrite the file in canonical form when that drops no text. */
  fix?: boolean;
  /** `text` (default) or `json`. */
  format?: string;
  /** Color the output. Default: `io.color`. */
  color?: boolean;
}

/** One problem of the glossary, as `glosslint doctor --format json` prints it. */
export interface DoctorProblem extends GlossaryProblem {
  /** The glossary, relative to `cwd`. */
  file: string;
}

/** The JSON `glosslint doctor` prints: the problems left, and how many `--fix` fixed. */
export interface DoctorReport {
  problems: DoctorProblem[];
  summary: { file: string; problems: number; fixable: number; fixed: number };
}

function describe(finding: Finding): string {
  if (finding.code === "GLOSSLINT_AVOID")
    return `"${finding.text}" is an avoid word for ${finding.term.term}.`;
  const replace = finding.fix?.replace ?? finding.term.term;
  return finding.code === "GLOSSLINT_CASE"
    ? `"${finding.text}" is written "${replace}".`
    : `"${finding.text}" is spelled "${replace}".`;
}

function failureLines(failure: CorpusTestFailure): string[] {
  const key = failure.term.term;
  if (failure.expected === "none") {
    const about = failure.findings.filter((finding) => finding.term.term === key);
    const avoid = about.some((finding) => finding.code === "GLOSSLINT_AVOID");
    return [
      `good example "${failure.example}" was flagged:`,
      ...about.map(describe),
      avoid
        ? "└ narrow the avoid word or move the example"
        : "└ fix the example or the term's spelling",
    ];
  }
  if (failure.findings.length === 0)
    return [
      `bad example "${failure.example}" was not flagged.`,
      '└ add the wording to "avoid" or fix the example',
    ];
  return [
    `bad example "${failure.example}" was flagged only for other terms:`,
    ...failure.findings.map(describe),
    '└ add the wording to "avoid" or fix the example',
  ];
}

/** `glosslint test`: checks every term's good and bad examples. Exits 1 when one fails. */
export async function runTest(options: CommandOptions, io: CliIo): Promise<number> {
  const [{ createStyle }, { count, loadCorpus, useColor }, { testCorpus }] = await Promise.all([
    import("readerly/color"),
    import("./cli-corpus.ts"),
    import("./tools.ts"),
  ]);
  const { corpus } = await loadCorpus(io.cwd, options);
  const style = createStyle(useColor(options, io));
  const tested = corpus.terms.filter(
    (term) => (term.examples?.good?.length ?? 0) + (term.examples?.bad?.length ?? 0) > 0,
  );
  if (tested.length === 0) {
    io.stdout("No term has examples.\n");
    return 0;
  }
  const failures = testCorpus(corpus);
  const width = Math.max(...tested.map((term) => term.term.length)) + 2;
  const indent = " ".repeat(width + 2);
  const lines: string[] = [];
  let failing = 0;
  for (const term of tested) {
    const own = failures.filter((failure) => failure.term === term);
    const name = term.term.padEnd(width);
    if (own.length === 0) {
      const good = term.examples?.good?.length ?? 0;
      const bad = term.examples?.bad?.length ?? 0;
      lines.push(`${style("green", "✓")} ${name}${good} good, ${bad} bad`);
      continue;
    }
    failing++;
    const details = own.flatMap(failureLines);
    lines.push(`${style("red", "✗")} ${name}${details[0]}`);
    for (const detail of details.slice(1)) lines.push(`${indent}${detail}`);
  }
  io.stdout(`${lines.join("\n")}\n\n${count(tested.length, "term")}, ${failing} failing.\n`);
  return failing > 0 ? 1 : 0;
}

/** Keep the corpus's absolute paths in JSON and show readers paths from their working directory. */
function forDisplay(
  corpus: Corpus,
  cwd: string,
  displayPath: (cwd: string, file: string) => string,
): Corpus {
  const terms = corpus.terms.map((term) => {
    if (!term.onlyIn) return term;
    const onlyIn = term.onlyIn.map(({ path, why }) => ({ path: displayPath(cwd, path), why }));
    return { ...term, onlyIn };
  });
  return { ...corpus, terms };
}

/** `glosslint print`: writes the corpus as a Markdown glossary or as JSON. */
export async function runPrint(options: PrintOptions, io: CliIo): Promise<number> {
  const [{ displayPath, loadCorpus, usage }, { printCorpus }] = await Promise.all([
    import("./cli-corpus.ts"),
    import("./tools.ts"),
  ]);
  const format = options.format ?? "md";
  if (format !== "md" && format !== "json")
    throw usage(`--format is "${format}".`, "Use --format md or --format json.");
  const { corpus } = await loadCorpus(io.cwd, options);
  io.stdout(
    printCorpus(format === "json" ? corpus : forDisplay(corpus, io.cwd, displayPath), format),
  );
  return 0;
}

function printCommand(options: CommandOptions): string {
  const input = options.corpus ?? options.glossary;
  if (input === undefined) return "glosslint print";
  const value = /^[\w./@-]+$/u.test(input) ? input : `'${input.replaceAll("'", "'\\''")}'`;
  return `glosslint print --${options.corpus === undefined ? "glossary" : "corpus"}=${value}`;
}

/** `glosslint explain`: what the corpus says about a word or phrase. Exits 1 when no term matches. */
export async function runExplain(
  query: string,
  options: CommandOptions,
  io: CliIo,
): Promise<number> {
  const [{ displayPath, loadCorpus }, { explain, explainMatches }] = await Promise.all([
    import("./cli-corpus.ts"),
    import("./tools.ts"),
  ]);
  const { corpus } = await loadCorpus(io.cwd, options);
  const matched = explainMatches(corpus, query).length > 0;
  const output = explain(forDisplay(corpus, io.cwd, displayPath), query);
  io.stdout(
    matched ? `${output}\n` : `${output}\nRun \`${printCommand(options)}\` to list terms.\n`,
  );
  return matched ? 0 : 1;
}

/**
 * `glosslint doctor`: reports the problems of the glossary file, and with `fix` rewrites it in canonical
 * form when no problem would drop text. Exits 0 with no problems left, 1 with problems, 2 with no file.
 */
export async function runDoctor(options: DoctorOptions, io: CliIo): Promise<number> {
  const [
    { displayPath, missingGlossary, usage, useColor },
    { formatDoctor },
    { readGlossaryFile },
  ] = await Promise.all([
    import("./cli-corpus.ts"),
    import("./format.ts"),
    import("./glossary.ts"),
  ]);
  const format = options.format ?? "text";
  if (format !== "text" && format !== "json")
    throw usage(`--format is "${format}".`, "Use --format text or --format json.");
  const file = resolve(io.cwd, options.glossary ?? DEFAULT_GLOSSARY);
  if (!existsSync(file)) throw missingGlossary(io.cwd, file, options.glossary !== undefined, false);
  const shown = displayPath(io.cwd, file);
  let result = readGlossaryFile(file, true);
  let fixed = 0;
  if (options.fix && result.fixed !== undefined) {
    fixed = result.problems.filter((problem) => problem.fixable).length;
    writeFileSync(file, result.fixed);
    result = readGlossaryFile(file, true);
  }
  const problems = result.problems.map((problem) => ({ file: shown, ...problem }));
  const fixable = problems.filter((problem) => problem.fixable).length;
  if (format === "json") {
    const report: DoctorReport = {
      problems,
      summary: { file: shown, problems: problems.length, fixable, fixed },
    };
    io.stdout(`${JSON.stringify(report, null, 2)}\n`);
    return problems.length > 0 ? 1 : 0;
  }
  const text = formatDoctor(
    { file: shown, problems: result.problems, fixed, rewritable: result.fixed !== undefined },
    { color: useColor(options, io), fix: options.fix ?? false },
  );
  io.stdout(`${text}\n`);
  return problems.length > 0 ? 1 : 0;
}

function requestedFormat(argv: readonly string[]): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") break;
    if (arg === "--format") return argv[i + 1];
    if (arg.startsWith("--format=")) return arg.slice("--format=".length);
  }
  return undefined;
}

/** Prints a corpus or usage error for the active reader: JSON on stdout, plain text for agents, or a tree on stderr. */
async function printError(
  error: ConfigErrorLike & { corpus?: string },
  io: CliIo,
  color: boolean,
  format: string | undefined,
): Promise<void> {
  if (format === "json") {
    io.stdout(
      `${JSON.stringify(
        {
          error: {
            code: error.code,
            message: error.why,
            fix: error.fix,
            ...(error.term ? { term: error.term } : {}),
            ...(error.corpus ? { corpus: error.corpus } : {}),
          },
        },
        null,
        2,
      )}\n`,
    );
    return;
  }
  if (format === "agent" || (format === undefined && (await io.agent?.()))) {
    const lines = [`[${error.code}] ${error.why}`];
    if (error.term && !error.why.includes(`"${error.term}"`)) lines.push(`term: ${error.term}`);
    lines.push(`fix: ${error.fix}`);
    if (error.corpus) lines.push(`corpus: ${error.corpus}`);
    io.stderr(`${lines.join("\n")}\n`);
    return;
  }
  const [{ createStyle }, { tree }] = await Promise.all([
    import("readerly/color"),
    import("readerly/tree"),
  ]);
  const branches: Array<[string, string]> = [];
  if (error.term && !error.why.includes(`"${error.term}"`)) branches.push(["term", error.term]);
  branches.push(["fix", error.fix]);
  if (error.corpus) branches.push(["corpus", error.corpus]);
  const style = createStyle(color);
  io.stderr(`${tree(`${style("red", `[${error.code}]`)} ${error.why}`, branches, style)}\n`);
}

function wrapHelpLine(line: string, width = 80): string {
  const trimmed = line.trimEnd();
  if (trimmed.length <= width) return trimmed;
  const col = /^( {2}\S+(?: \S+)*? {2,})(?=\S)/u.exec(trimmed);
  const indent = col ? " ".repeat(Math.min(col[1]!.length, 32)) : "";
  const out: string[] = [];
  let current = col ? col[1]! : "";
  for (const word of (col ? trimmed.slice(col[1]!.length) : trimmed).split(/\s+/u)) {
    if (!word) continue;
    if (!current.trim()) {
      current += word;
    } else if (current.length + 1 + word.length <= width) {
      current += ` ${word}`;
    } else {
      out.push(current.trimEnd());
      current = `${indent}${word}`;
    }
  }
  if (current.trim()) out.push(current.trimEnd());
  return out.join("\n");
}

function defaultIo(): CliIo {
  return {
    cwd: process.cwd(),
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    agent: async () => (await import("readerly/detect")).detect().reader === "agent",
  };
}

/** Runs the CLI on `argv` (the arguments after the program name) and resolves to the exit code. */
export async function main(argv: readonly string[], givenIo?: CliIo): Promise<number> {
  const usingDefaultIo = givenIo === undefined;
  const io = givenIo ?? defaultIo();
  if (argv.length === 1 && (argv[0] === "--version" || argv[0] === "-v")) {
    io.stdout(
      `glosslint/${pkg.version} ${process.platform}-${process.arch} node-${process.version}\n`,
    );
    return 0;
  }
  const cli = cac("glosslint");
  let run: (() => Promise<number>) | undefined;
  let explicitColor: boolean | undefined;
  const ensureColor = async (): Promise<boolean> => {
    if (explicitColor !== undefined) return explicitColor;
    if (io.color === undefined && usingDefaultIo) {
      const { colorEnabled } = await import("readerly/color");
      // Glosslint gives NO_COLOR precedence over FORCE_COLOR.
      io.color =
        !process.env.NO_COLOR &&
        colorEnabled({ env: process.env, isTTY: process.stdout.isTTY === true });
    }
    return io.color ?? false;
  };
  const corpusOption =
    "Module or package whose default export is a corpus, such as glosslint/presets/tech, instead of a glossary file";
  const glossaryOption = `Glossary file (default: ${DEFAULT_GLOSSARY})`;
  const colorOption = "Color the output (default: when writing to a terminal)";

  cli
    .command("[...paths]", "Check Markdown and text files against the corpus")
    .alias("check")
    .option("--glossary <path>", glossaryOption)
    .option("--corpus <module>", corpusOption)
    .option("--format <format>", "Output format: text, agent or json (default: by reader)")
    .option("--full", "Print every finding to an agent, past its 8,000-character budget")
    .option("--ext <list>", "Extensions read in folders, comma-separated (default: md,mdx,txt)")
    .option("--fix", "Write every finding with one replacement into the files")
    .option(
      "--baseline [file]",
      `Report only findings the baseline lacks (default: ${DEFAULT_BASELINE})`,
    )
    .option("--update-baseline [file]", "Write the findings to the baseline and exit 0")
    .option("--color", colorOption)
    .action((paths: string[], options: CheckOptions) => {
      run = async () => {
        const { runCheck, runFirstCheck } = await import("./cli-check.ts");
        const given = { ...options, argv };
        // Output-only reruns of a bare check must discover the same glossaries.
        return argv.every(
          (arg, i) =>
            arg === "--full" ||
            arg === "--color" ||
            arg === "--no-color" ||
            arg === "--format" ||
            arg.startsWith("--format=") ||
            argv[i - 1] === "--format",
        )
          ? runFirstCheck(given, io)
          : runCheck(paths, given, io);
      };
    });

  cli
    .command("test", "Check every term's good and bad examples")
    .option("--glossary <path>", glossaryOption)
    .option("--corpus <module>", corpusOption)
    .option("--color", colorOption)
    .action((options: CommandOptions) => {
      run = () => runTest(options, io);
    });

  cli
    .command("print", "Print the corpus as a Markdown glossary or JSON")
    .option("--glossary <path>", glossaryOption)
    .option("--corpus <module>", corpusOption)
    .option("--format <format>", "Output format: md or json", { default: "md" })
    .action((options: PrintOptions) => {
      run = () => runPrint(options, io);
    });

  cli
    .command("explain <query>", "Show what the corpus says about a word or phrase")
    .option("--glossary <path>", glossaryOption)
    .option("--corpus <module>", corpusOption)
    .action((query: string, options: CommandOptions) => {
      run = () => runExplain(String(query), options, io);
    });

  cli
    .command(
      "export",
      "Print the corpus as an x18n or diglot glossary in YAML, or merge it into one",
    )
    .option("--glossary <path>", glossaryOption)
    .option("--corpus <module>", corpusOption)
    .option("--diglot <locale>", "Export the locale's diglot glossary instead of the x18n one")
    .option("--merge <file>", "Glossary YAML to merge into, keeping its entries and comments")
    .option("--note <length>", "Note per term: full (What and How) or short (What)", {
      default: "full",
    })
    .option(
      "--source-locale <locale>",
      "Locale whose forms spell the term, matching entries in --merge (default: en)",
    )
    .action((options: ExportOptions) => {
      run = async () => (await import("./cli-export.ts")).runExport(options, io);
    });

  cli
    .command("doctor", "Report the glossary file's problems, and fix the ones it can with --fix")
    .option("--glossary <path>", `Glossary file (default: ${DEFAULT_GLOSSARY})`)
    .option("--fix", "Rewrite the file in canonical form, unless that would drop text")
    .option("--format <format>", "Output format: text or json", { default: "text" })
    .option("--color", colorOption)
    .action((options: DoctorOptions) => {
      run = () => runDoctor(options, io);
    });

  cli.help((sections) =>
    sections.map((section) => ({
      ...section,
      body: section.body
        .split("\n")
        .map((line) => wrapHelpLine(line, 80))
        .join("\n"),
    })),
  );
  cli.version(pkg.version);

  const format = requestedFormat(argv);
  try {
    const parsed = cli.parse(["node", "glosslint", ...argv], { run: false });
    if (typeof parsed.options.color === "boolean") explicitColor = parsed.options.color;
    if (!cli.matchedCommand) return 0;
    cli.runMatchedCommand();
    if (!run) return 0;
    await ensureColor();
    return await run();
  } catch (error) {
    const color = await ensureColor();
    const { CLI_ERRORS, CliError, isConfigError } = await import("./cli-corpus.ts");
    if (error instanceof CliError || isConfigError(error)) {
      await printError(error, io, color, format);
      return 2;
    }
    if (error instanceof Error && error.name === "CACError") {
      await printError(
        {
          code: CLI_ERRORS.usage,
          why: `${error.message}.`,
          fix: "Run glosslint --help for the commands and options.",
        },
        io,
        color,
        format,
      );
      return 2;
    }
    // Anything else, such as a file it may not read, is one line on stderr, not a stack trace.
    const message = (error instanceof Error ? error.message : String(error)).split("\n")[0]!;
    if (format === "json") {
      io.stdout(`${JSON.stringify({ error: { code: CLI_ERRORS.failed, message } }, null, 2)}\n`);
      return 2;
    }
    const { createStyle } = await import("readerly/color");
    const failed = createStyle(color)(["bold", "red"], `[${CLI_ERRORS.failed}]`);
    io.stderr(`${failed} ${message}\n`);
    return 2;
  }
}

function isBin(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isBin()) {
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") throw error;
    process.exit(141);
  });
  process.exitCode = await main(process.argv.slice(2));
}
