import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG_ERRORS } from "./corpus.ts";
import { GlosslintConfigError } from "./errors.ts";
import { BLOCKING, DEFAULT_GLOSSARY, type GlossaryLayer, parseGlossary } from "./glossary-text.ts";
import { toPosix } from "./posix.ts";
import type { Corpus } from "./types.ts";

export { DEFAULT_GLOSSARY, readGlossary } from "./glossary-text.ts";
export type { GlossaryProblem } from "./glossary-text.ts";

function displayPath(file: string): string {
  const shown = relative(process.cwd(), file);
  return shown && !shown.startsWith("..") && !isAbsolute(shown) ? shown : file;
}

/** The absolute path of a glossary: a string resolves from the current folder. */
export function glossaryPath(path: string | URL = DEFAULT_GLOSSARY): string {
  return typeof path === "string" ? resolve(process.cwd(), path) : fileURLToPath(path);
}

/**
 * Reads a glossary file, `.agents/glossary.md` by default, as a corpus. Throws a `GlosslintConfigError`
 * when the file is missing (`GLOSSLINT_C009`), a listed path is missing (`GLOSSLINT_C013`), or the
 * glossary has a problem only a person can fix (`G004` to `G008`).
 * A file with only fixable problems loads as its fixed form would.
 */
export function fromGlossary(path: string | URL = DEFAULT_GLOSSARY): Corpus {
  return loadGlossary(glossaryPath(path)).corpus;
}

/** The `GLOSSLINT_C009` error for a glossary path with no file. */
export function noGlossary(file: string): GlosslintConfigError {
  const shown = displayPath(file);
  return new GlosslintConfigError({
    code: CONFIG_ERRORS.noGlossary,
    why: `No glossary at ${shown}.`,
    fix: `Create ${shown} with \`# Glossary\` and a \`## Term\` section per term, or pass the path of your glossary.`,
  });
}

/** The folder a glossary's `Only in` paths start from: the one holding its `.agents` folder, else its own. */
function glossaryRoot(file: string): string {
  const folder = dirname(file);
  return basename(folder) === ".agents" ? dirname(folder) : folder;
}

/** A file has a root for Only in paths, which a glossary read from text lacks. */
export function readGlossaryFile(
  file: string,
  examples: boolean,
): ReturnType<typeof parseGlossary> {
  const root = glossaryRoot(file);
  const result = parseGlossary(readFileSync(file, "utf8"), examples, (path) => resolve(root, path));
  if (!result.layer) return result;
  const { problems } = result;
  for (const [term, line] of result.layer.lines) {
    for (const { path } of term.onlyIn ?? []) {
      if (existsSync(path)) continue;
      problems.push({
        code: CONFIG_ERRORS.onlyInMissing,
        line,
        why: `"${term.term}" is only in ${toPosix(relative(root, path))}, which does not exist.`,
        fix: `Write the file or folder that holds the term, relative to ${displayPath(root)}, or remove it from Only in.`,
        term: term.term,
        fixable: false,
      });
    }
  }
  if (problems.some((problem) => problem.code === CONFIG_ERRORS.onlyInMissing))
    return {
      problems: problems.sort((a, b) => a.line - b.line),
      fixed: result.fixed,
      layer: result.layer,
    };
  return result;
}

/**
 * Reads the glossary at an absolute path as `fromGlossary` does, with the layer a chain of glossaries
 * merges. Throws `GLOSSLINT_C013` for an `Only in` path with no file or folder, since the rule would
 * then report the term in the file that holds it.
 */
export function loadGlossary(file: string): { corpus: Corpus; layer: GlossaryLayer } {
  if (!existsSync(file)) throw noGlossary(file);
  const { problems, corpus, layer } = readGlossaryFile(file, false);
  if (corpus) return { corpus, layer: layer! };
  const blocking = problems.filter(
    ({ code }) => BLOCKING.has(code) || code === CONFIG_ERRORS.onlyInMissing,
  );
  const [first] = blocking;
  const more =
    blocking.length > 1
      ? ` ${blocking.length - 1} more problem${blocking.length > 2 ? "s" : ""}: run \`glosslint doctor\` to list them.`
      : "";
  throw new GlosslintConfigError({
    code: first!.code,
    file,
    why: `${displayPath(file)}:${first!.line}: ${first!.why}`,
    fix: `${first!.fix}${more}`,
    ...(first!.term === undefined ? {} : { term: first!.term }),
  });
}
