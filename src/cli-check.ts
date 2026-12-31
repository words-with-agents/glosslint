import {
  type BigIntStats,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { escapePath, glob, isDynamicPattern } from "tinyglobby";
import { applyBaseline, parseBaseline, stringifyBaseline, toBaseline } from "./baseline.ts";
import type { Baseline } from "./baseline.ts";
import { checkFileText, fixFileText } from "./check-text.ts";
import {
  CLI_ERRORS,
  CliError,
  count,
  displayPath,
  loadCorpus,
  usage,
  useColor,
} from "./cli-corpus.ts";
import type { CliIo, CommandOptions, LoadedCorpus } from "./cli-corpus.ts";
import { fixLine, formatFindings, formatFixed, toJson } from "./format.ts";
import { GlosslintConfigError } from "./errors.ts";
import { DEFAULT_GLOSSARY } from "./glossary.ts";
import { createMatcher } from "./matcher.ts";
import { toPosix } from "./posix.ts";
import type { CliFinding, Corpus } from "./types.ts";

const DEFAULT_EXTENSIONS = ["md", "mdx", "txt"];
/** Not `glossary.md`, so no folder's glossary lookup can read it. */
export const DEFAULT_BASELINE = ".agents/glossary-baseline.json";
const MARKDOWN = new Set([".md", ".mdx", ".markdown"]);
const FILE_CONCURRENCY = 16;

/** Options of `glosslint check`. */
export interface CheckOptions extends CommandOptions {
  /** `text`, `agent` or `json`. Default: `agent` when a coding agent reads the output, else `text`. */
  format?: string;
  /** The arguments given, for the commands the `agent` format says to rerun and its `--full`. */
  argv?: readonly string[];
  /** File extensions read in folders, comma-separated. Default: `md,mdx,txt`. */
  ext?: string;
  /** Write every autofix into the files, then report what is left. */
  fix?: boolean;
  /** Report only findings the baseline file does not list. A bare flag reads the default file. */
  baseline?: string | boolean;
  /** Write the findings to the baseline file and exit 0. A bare flag writes the default file. */
  updateBaseline?: string | boolean;
}

/** A symlink or hard link can let a checked file overwrite the glossary or baseline. */
function sameFile(file: BigIntStats, path: string): boolean {
  const other = statSync(path, { bigint: true });
  return file.dev === other.dev && file.ino === other.ino;
}

/** The files `check` reads: named files as they are, folders by extension, and glob patterns. */
export async function collectFiles(
  paths: readonly string[],
  cwd: string,
  loaded?: LoadedCorpus,
  extensions: readonly string[] = DEFAULT_EXTENSIONS,
): Promise<string[]> {
  const files = new Set<string>();
  const patterns: string[] = [];
  const ext = extensions.length === 1 ? extensions[0]! : `{${extensions.join(",")}}`;
  for (const path of paths.length > 0 ? paths : ["."]) {
    const absolute = resolve(cwd, path);
    if (!existsSync(absolute)) {
      if (!isDynamicPattern(path))
        throw usage(
          `"${path}" does not exist.`,
          "Pass files, folders or glob patterns that exist.",
        );
      patterns.push(path);
      continue;
    }
    if (statSync(absolute).isDirectory()) {
      const folder = toPosix(relative(cwd, absolute));
      patterns.push(folder ? `${escapePath(folder)}/**/*.${ext}` : `**/*.${ext}`);
    } else files.add(absolute);
  }
  if (patterns.length > 0)
    for (const file of await glob(patterns, {
      cwd,
      absolute: true,
      ignore: ["**/node_modules/**", "**/.git/**"],
    }))
      files.add(resolve(file));
  // The glossary names every avoid word, so checking it would only report the glossary itself.
  if (loaded?.from === "glossary") {
    const glossary = statSync(loaded.file, { bigint: true });
    for (const file of files) if (sameFile(glossary, file)) files.delete(file);
  }
  return [...files].sort((a, b) => displayPath(cwd, a).localeCompare(displayPath(cwd, b)));
}

const baselinePath = (given: string | boolean): string =>
  typeof given === "string" ? given : DEFAULT_BASELINE;

function readBaseline(path: string, shown: string): Baseline {
  const baseline = parseBaseline(readFileSync(path, "utf8"));
  if (!baseline)
    throw usage(
      `"${shown}" is not a valid baseline.`,
      "Move the file aside and rerun glosslint check with the full original paths and --update-baseline for that file.",
    );
  return baseline;
}

function baselineOutput(
  cwd: string,
  given: string,
  loaded: LoadedCorpus,
  files: readonly string[],
) {
  const path = resolve(cwd, given);
  const output = statSync(path, { bigint: true, throwIfNoEntry: false });
  const aliases = (input: string) => path === input || (output && sameFile(output, input));
  const fix = `Write it to another file, such as ${DEFAULT_BASELINE}.`;
  if (basename(path) === "glossary.md" || aliases(loaded.file))
    throw usage(`The baseline "${given}" would overwrite the glossary or corpus.`, fix);
  if (files.some(aliases)) throw usage(`The baseline "${given}" is a checked input.`, fix);
  if (output) {
    if (!output.isFile()) throw usage(`The baseline "${given}" is not a regular file.`, fix);
    readBaseline(path, given);
  }
  return { path, given };
}

function parseExtensions(ext: string | undefined): string[] {
  if (ext === undefined) return DEFAULT_EXTENSIONS;
  const list = String(ext)
    .split(",")
    .map((item) => item.trim().replace(/^\./, ""))
    .filter(Boolean);
  if (list.length === 0) throw usage(`--ext is empty.`, "Pass extensions such as --ext md,mdx.");
  return list;
}

// Each alias keeps its own extension rules and must read the preceding alias's edits.
function groupFixes(files: readonly string[]) {
  const groups = new Map<string, number[]>();
  for (const [index, file] of files.entries()) {
    const key = fileIdentity(file);
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  }
  return [...groups.values()];
}

function fileIdentity(file: string): string {
  const { dev, ino } = statSync(file, { bigint: true });
  return `${dev}:${ino}`;
}

export async function checkFiles(
  files: readonly string[],
  cwd: string,
  loaded: LoadedCorpus,
  fix = false,
) {
  const matcher = createMatcher(loaded.corpus);
  return { ...(await checkWithMatchers(files, cwd, () => matcher, fix)), matcher };
}

async function checkWithMatchers(
  files: readonly string[],
  cwd: string,
  matcherFor: (file: string) => ReturnType<typeof createMatcher>,
  fix: boolean,
) {
  const perFile: Array<{ findings: CliFinding[]; fixed: number }> = Array.from({
    length: files.length,
  });
  const groups = fix ? groupFixes(files) : undefined;
  const count = groups?.length ?? files.length;
  let failed = false;
  const processFile = async (index: number) => {
    if (failed) return;
    const file = files[index]!;
    const matcher = matcherFor(file);
    const extension = extname(file).toLowerCase();
    const text = await readFile(file, "utf8");
    const shown = displayPath(cwd, file);
    const as = { markdown: MARKDOWN.has(extension), mdx: extension === ".mdx" };
    if (!fix) {
      perFile[index] = { findings: checkFileText(matcher, text, shown, as), fixed: 0 };
      return;
    }
    const result = fixFileText(matcher, text, shown, as);
    if (result.fixed > 0) await writeFile(file, result.text);
    perFile[index] = { findings: result.findings, fixed: result.fixed };
  };
  let next = 0;
  const worker = async () => {
    while (!failed && next < count) {
      const index = next++;
      try {
        if (!groups) await processFile(index);
        else {
          for (const alias of groups[index]!) {
            await processFile(alias);
          }
        }
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(FILE_CONCURRENCY, count) }, () => worker()));
  const findings: CliFinding[] = [];
  let fixed = 0;
  let fixedFiles = 0;
  for (const entry of perFile) {
    findings.push(...entry.findings);
    if (entry.fixed > 0) {
      fixed += entry.fixed;
      fixedFiles++;
    }
  }
  return { findings, fixed, fixedFiles };
}

async function checkFormat(options: CheckOptions, io: CliIo): Promise<"text" | "agent" | "json"> {
  const format = options.format ?? ((await io.agent?.()) ? "agent" : "text");
  if (format !== "text" && format !== "agent" && format !== "json")
    throw usage(`--format is "${format}".`, "Use --format text, --format agent or --format json.");
  return format;
}

/** Prints the findings with readerly: the verdict first, one line each, within its character budget. */
async function printForAgent(
  findings: readonly CliFinding[],
  run: {
    files: number;
    fixed?: number;
    fixedFiles?: number;
    baselined?: { suppressed: number; stale: number };
  },
  options: CheckOptions,
  io: CliIo,
): Promise<void> {
  const { createOut } = await import("readerly/out");
  const { DEFAULT_REPORT_BUDGET } = await import("readerly/budget");
  function write(report: string): void {
    // When the two rerun commands alone overflow, readerly hides every finding.
    if (
      report.length > DEFAULT_REPORT_BUDGET &&
      report.startsWith("hidden:", report.indexOf("\n") + 1)
    ) {
      io.stdout(`${report.split(". rerun:", 1)[0]}. Repeat the original command with --full.\n`);
      return;
    }
    io.stdout(report);
  }
  const withFiles = new Set(findings.map((finding) => finding.file)).size;
  const read = count(run.files, "file");
  const out = createOut({
    tool: "glosslint",
    // `checkFormat` already chose the format, so neither detection nor GLOSSLINT_FORMAT may change it.
    argv: ["--format", "agent", ...(options.argv ?? [])],
    io: { env: {}, stdout: { write }, stderr: { write: io.stderr } },
    summary: () =>
      [
        findings.length > 0 ? `in ${withFiles} of ${read}` : `in ${read}`,
        ...(run.fixed ? [`fixed ${run.fixed} in ${count(run.fixedFiles ?? 0, "file")}`] : []),
        ...(run.baselined
          ? [`baseline: ${run.baselined.suppressed} suppressed, ${run.baselined.stale} stale`]
          : []),
      ].join("; "),
  });
  for (const finding of findings)
    out.error({
      code: finding.code,
      message: finding.message,
      file: finding.file,
      line: finding.line,
      column: finding.column,
      ...(finding.fix ? { fix: fixLine(finding.fix) } : {}),
    });
  out.end();
}

/**
 * `glosslint check`: reports every finding in the files, for a person, an agent or a program, and with `fix` first writes
 * every autofix into them. Exits 1 on findings left.
 */
export async function runCheck(
  paths: readonly string[],
  options: CheckOptions,
  io: CliIo,
): Promise<number> {
  const format = await checkFormat(options, io);
  const extensions = parseExtensions(options.ext);
  const loaded = await loadCorpus(io.cwd, options);
  const updateTo =
    options.updateBaseline === undefined || options.updateBaseline === false
      ? undefined
      : baselinePath(options.updateBaseline);
  let baseline: Baseline | undefined;
  if (updateTo === undefined && options.baseline !== undefined && options.baseline !== false) {
    const file = baselinePath(options.baseline);
    if (!existsSync(resolve(io.cwd, file)))
      throw usage(
        `The baseline "${file}" does not exist.`,
        "Write it with glosslint check and --update-baseline for that file.",
      );
    baseline = readBaseline(resolve(io.cwd, file), file);
  }
  const files = await collectFiles(paths, io.cwd, loaded, extensions);
  const output =
    updateTo === undefined ? undefined : baselineOutput(io.cwd, updateTo, loaded, files);
  const {
    findings: checked,
    fixed,
    fixedFiles,
  } = await checkFiles(files, io.cwd, loaded, options.fix);
  let findings = checked;
  if (output !== undefined) {
    const entries = toBaseline(findings);
    mkdirSync(dirname(output.path), { recursive: true });
    writeFileSync(output.path, stringifyBaseline(entries));
    if (format === "json")
      io.stdout(
        `${JSON.stringify(toJson(findings, files.length, options.fix ? fixed : undefined), null, 2)}\n`,
      );
    else
      io.stdout(
        `Wrote ${count(findings.length, "finding")} in ${entries.entries.length} ${entries.entries.length === 1 ? "entry" : "entries"} to ${toPosix(output.given)}.\n`,
      );
    return 0;
  }
  let baselined: { suppressed: number; stale: number } | undefined;
  if (baseline) {
    const shown = new Set(files.map((path) => displayPath(io.cwd, path)));
    const result = applyBaseline(findings, baseline, shown);
    findings = result.findings;
    baselined = { suppressed: result.suppressed, stale: result.stale };
  }
  if (format === "json") {
    const report = toJson(findings, files.length, options.fix ? fixed : undefined);
    if (baselined) report.summary.baseline = baselined;
    io.stdout(`${JSON.stringify(report, null, 2)}\n`);
  } else if (format === "agent") {
    await printForAgent(
      findings,
      { files: files.length, fixed, fixedFiles, baselined },
      options,
      io,
    );
  } else {
    const color = useColor(options, io);
    io.stdout(
      `${
        fixed > 0
          ? formatFixed(findings, { color, files: files.length, fixed, fixedFiles })
          : formatFindings(findings, { color, files: files.length })
      }\n`,
    );
    if (baselined)
      io.stdout(
        `Baseline: ${count(baselined.suppressed, "finding")} suppressed, ${baselined.stale} no longer occur${baselined.stale > 0 ? " (run --update-baseline with the full original paths and the same baseline file to shrink it)" : ""}.\n`,
      );
  }
  return findings.length > 0 ? 1 : 0;
}

function firstCheckRoot(cwd: string): string {
  let root = cwd;
  for (let folder = cwd; ; folder = dirname(folder)) {
    if (existsSync(join(folder, DEFAULT_GLOSSARY))) root = folder;
    // Covers paths are relative to the project, even inside a package with its own glossary.
    if ([".git", "pnpm-workspace.yaml"].some((file) => existsSync(join(folder, file))))
      return folder;
    const manifest = join(folder, "package.json");
    if (existsSync(manifest)) {
      root = folder;
      try {
        if (JSON.parse(readFileSync(manifest, "utf8"))?.workspaces) return folder;
      } catch {
        // An unreadable manifest cannot establish a workspace boundary.
      }
    }
    if (folder === dirname(folder)) return root;
  }
}

export async function runFirstCheck(options: CheckOptions, io: CliIo): Promise<number> {
  const format = await checkFormat(options, io);
  const { fromGlossaries } = await import("./glossary-tree.ts");
  const tree = (() => {
    try {
      return fromGlossaries({ root: firstCheckRoot(io.cwd) });
    } catch (error) {
      if (!(error instanceof GlosslintConfigError)) throw error;
      if (error.code === CLI_ERRORS.noCorpus)
        throw new CliError({
          code: error.code,
          why: `No glossary at ${DEFAULT_GLOSSARY} or in the project.`,
          fix: `Create ${DEFAULT_GLOSSARY} with a \`# Glossary\` heading and a \`## Term\` section per term, then run npx glosslint check .`,
        });
      const file = error.file ? displayPath(io.cwd, error.file) : DEFAULT_GLOSSARY;
      const path =
        file === DEFAULT_GLOSSARY ? "" : ` --glossary '${file.replaceAll("'", "'\\''")}'`;
      throw new CliError({
        code: error.code,
        why: error.why,
        fix: `Run npx glosslint doctor${path} to see how to fix the glossary.`,
        ...(error.term === undefined ? {} : { term: error.term }),
      });
    }
  })();
  const glossaries = new Set(tree.files.map(fileIdentity));
  const files = (await collectFiles([], io.cwd)).filter(
    (file) => tree.chainFor(file).length && !glossaries.has(fileIdentity(file)),
  );
  if (!files.length)
    throw usage(
      "No Markdown or text files covered by a glossary.",
      "Add a file next to the glossary's .agents folder, then run npx glosslint check . there.",
    );
  const matchers = new Map<Corpus, ReturnType<typeof createMatcher>>();
  const { findings } = await checkWithMatchers(
    files,
    io.cwd,
    (file) => {
      const corpus = tree.corpusFor(file);
      let matcher = matchers.get(corpus);
      if (!matcher) {
        matcher = createMatcher(corpus);
        matchers.set(corpus, matcher);
      }
      return matcher;
    },
    false,
  );
  if (format === "json") io.stdout(`${JSON.stringify(toJson(findings, files.length), null, 2)}\n`);
  else if (format === "agent") await printForAgent(findings, { files: files.length }, options, io);
  else
    io.stdout(
      `${formatFindings(findings, { color: useColor(options, io), files: files.length })}\n`,
    );
  return findings.length > 0 ? 1 : 0;
}
