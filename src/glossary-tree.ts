// A glossary per folder: each `.agents/glossary.md` applies to its folder's subtree and the folders its
// `Covers` names, and a file's corpus merges the glossaries that reach it, from the root to the nearest.
import { dirname, join, relative, resolve } from "node:path";
import { globSync } from "tinyglobby";
import { addCorpus, defineCorpus } from "./corpus.ts";
import { glossaryPath, loadGlossary, noGlossary, readGlossaryFile } from "./glossary.ts";
import {
  DEFAULT_GLOSSARY,
  GLOSSARY_PROBLEMS,
  type GlossaryLayer,
  type GlossaryProblem,
} from "./glossary-text.ts";
import { toPosix } from "./posix.ts";
import type { Corpus, Term } from "./types.ts";
import { phraseKey, termKey } from "./words.ts";

/** The folders no scan walks into. */
const IGNORED_FOLDERS = ["**/node_modules/**", "**/.git/**"];

/** The glossaries under a root, and the corpus each file gets from them. */
export interface GlossaryTree {
  /** Every glossary found, as absolute paths, sorted. */
  readonly files: readonly string[];
  /** The glossaries that apply to `file`, from the root to the nearest. A relative `file` resolves from the root. */
  chainFor(file: string): readonly string[];
  /**
   * The merged corpus of `file`'s chain, resolved from the root as in `chainFor`: the same object for
   * every file with the same chain.
   */
  corpusFor(file: string): Corpus;
}

/** One term of a glossary that changes what a glossary above it says, as `doctorGlossaries` lists it. */
export interface GlossaryOverride {
  /**
   * `term`: the term replaces the one above with its words. `drop`: an avoid word of the term is a term
   * above, which no longer applies here. `unavoid`: the term is an avoid word above, which is no longer reported.
   */
  kind: "term" | "drop" | "unavoid";
  /** The glossary and the line of the term's heading. */
  file: string;
  line: number;
  term: string;
  /** The glossary above, and its term that is replaced, dropped or whose avoid word is lifted. */
  over: { file: string; line: number; term: string };
}

/** One glossary's problems, including missing paths (`C013`) and same-depth conflicts (`G010`). */
export interface GlossaryReport {
  file: string;
  problems: GlossaryProblem[];
  fixed?: string;
}

interface Node {
  file: string;
  layer: GlossaryLayer;
  /** The folders the glossary applies to: its own, then each one `Covers` names. */
  folders: string[];
}

function discover(root: string): string[] {
  // `**/` skips the root's own `.agents` folder unless hidden folders are walked, which would walk `.git` too.
  return globSync([DEFAULT_GLOSSARY, `**/${DEFAULT_GLOSSARY}`], {
    cwd: root,
    absolute: true,
    ignore: IGNORED_FOLDERS,
    followSymbolicLinks: false,
  })
    .map((file) => resolve(file))
    .sort();
}

function nodeOf(root: string, file: string, layer: GlossaryLayer): Node {
  const own = dirname(dirname(file));
  return { file, layer, folders: [own, ...layer.covers.map((folder) => join(root, folder))] };
}

const folderKey = (path: string): string => {
  const folder = resolve(path);
  return process.platform === "win32" ? folder.toLowerCase() : folder;
};

/** The glossaries that name each folder, by `folderKey`, in the order of `nodes`. */
function byFolder(nodes: readonly Node[]): Map<string, Set<Node>> {
  const scopes = new Map<string, Set<Node>>();
  for (const node of nodes)
    for (const folder of node.folders) {
      const key = folderKey(folder);
      scopes.set(key, (scopes.get(key) ?? new Set()).add(node));
    }
  return scopes;
}

/**
 * The glossaries that reach the folder `key`, one list per folder from the shallowest to `key` itself. Each
 * is in the list of its deepest folder, and the folders above the deepest `Parent: none` are cut.
 */
function reach(scopes: ReadonlyMap<string, ReadonlySet<Node>>, key: string): Node[][] {
  const levels: Node[][] = [];
  const reached = new Set<Node>();
  for (let folder = key; ; folder = dirname(folder)) {
    const level = [...(scopes.get(folder) ?? [])].filter((node) => !reached.has(node));
    for (const node of level) reached.add(node);
    levels.unshift(level);
    if (level.some((node) => node.layer.fresh) || folder === dirname(folder)) return levels;
  }
}

const avoidWords = (term: Term): string[] =>
  (term.avoid ?? []).map((avoid) => (typeof avoid === "string" ? avoid : avoid.word));

function dropKeys(term: Term, above: ReadonlyMap<string, { term: Term }>): string[] {
  return avoidWords(term).flatMap((word) => {
    const key = termKey(word);
    const other = above.get(key);
    return other && phraseKey(other.term.term) === phraseKey(word) ? [key] : [];
  });
}

/** The corpus a chain merges to, and what the glossaries below it need to know. */
interface Merged {
  corpus: Corpus;
  /** The presets the chain loaded. */
  loaded: ReadonlySet<Corpus>;
  /** The keys of the terms the chain dropped. */
  dropped: ReadonlySet<string>;
  /** The corpus's terms by key, from `termsOf`. */
  terms?: ReadonlyMap<string, { term: Term }>;
}

const termsOf = (merged: Merged) =>
  (merged.terms ??= new Map(merged.corpus.terms.map((term) => [termKey(term.term), { term }])));

/**
 * Adds a glossary to the chain above it as `defineCorpus({ extends })` does, with two steps more: a
 * preset a glossary above loaded is not loaded again, and an avoid word that is a term above drops that
 * term for the rest of the chain, presets included, until a nearer glossary defines the term itself.
 */
function merge(above: Merged, layer: GlossaryLayer): Merged {
  const inherited = termsOf(above);
  const ownKeys = layer.own.terms.map((term) => termKey(term.term));
  const drops = layer.own.terms.flatMap((term) => dropKeys(term, inherited));
  const presets = layer.presets.filter((preset) => !above.loaded.has(preset));
  const loaded = new Set([...above.loaded, ...presets]);
  const dropped = new Set([...above.dropped, ...drops]);
  for (const key of ownKeys) dropped.delete(key);
  if (
    inherited.size > 0 &&
    presets.length === 0 &&
    drops.length === 0 &&
    !ownKeys.some((key) => inherited.has(key))
  )
    return { corpus: addCorpus(above.corpus, layer.own), loaded, dropped };
  let parts = [above.corpus, ...presets];
  if (dropped.size > 0) {
    const base = defineCorpus({ extends: parts });
    parts = [{ ...base, terms: base.terms.filter((term) => !dropped.has(termKey(term.term))) }];
  }
  return { corpus: defineCorpus({ extends: [...parts, layer.own] }), loaded, dropped };
}

/**
 * Reads every `.agents/glossary.md` under `root` (the current folder by default), skipping
 * `node_modules`, `.git` and hidden folders. Throws a `GlosslintConfigError` as `fromGlossary` does when a
 * glossary cannot be read, or `GLOSSLINT_C009` for `<root>/.agents/glossary.md` when there is none.
 */
export function fromGlossaries(options: { root?: string | URL } = {}): GlossaryTree {
  const root = glossaryPath(options.root ?? ".");
  const files = discover(root);
  if (files.length === 0) throw noGlossary(join(root, DEFAULT_GLOSSARY));
  const nodes = files.map((file) => nodeOf(root, file, loadGlossary(file).layer));
  const merged = new Map<string, Merged>();
  const scopes = byFolder(nodes);
  const chains = new Map<string, Node[]>();
  const chainOf = (file: string) => {
    // A chain can only change at a glossary folder or a path named in Covers.
    let path = folderKey(resolve(root, file));
    while (!scopes.has(path)) {
      const parent = dirname(path);
      if (parent === path) return [];
      path = parent;
    }
    let chain = chains.get(path);
    if (!chain) {
      chain = reach(scopes, path).flat();
      chains.set(path, chain);
    }
    return chain;
  };
  const mergedOf = (chain: readonly Node[]): Merged => {
    const key = chain.map((node) => node.file).join("\n");
    let result = merged.get(key);
    if (!result) {
      const nearest = chain.at(-1);
      result = nearest
        ? merge(mergedOf(chain.slice(0, -1)), nearest.layer)
        : { corpus: defineCorpus({}), loaded: new Set(), dropped: new Set() };
      merged.set(key, result);
    }
    return result;
  };
  return {
    files,
    chainFor: (file) => chainOf(file).map((node) => node.file),
    corpusFor: (file) => mergedOf(chainOf(file)).corpus,
  };
}

/** An own term and the glossary that defines it. */
interface Defined {
  node: Node;
  term: Term;
}

/** The own terms a chain leaves in effect, by key, and those that avoid each phrase, by phrase key. */
interface Inherited {
  terms: Map<string, Defined>;
  avoiders: Map<string, Set<Defined>>;
}

function inherited(chain: readonly Node[]): Inherited {
  const terms = new Map<string, Defined>();
  for (const node of chain) {
    for (const term of node.layer.own.terms)
      for (const key of dropKeys(term, terms)) terms.delete(key);
    for (const term of node.layer.own.terms) terms.set(termKey(term.term), { node, term });
  }
  const avoiders = new Map<string, Set<Defined>>();
  for (const defined of terms.values())
    for (const word of avoidWords(defined.term)) {
      const key = phraseKey(word);
      avoiders.set(key, (avoiders.get(key) ?? new Set()).add(defined));
    }
  return { terms, avoiders };
}

/**
 * Reads every glossary under `root` as `glosslint doctor` does: each file's problems, `G010` for a
 * term two glossaries define for one folder at the same depth, and every override. Filesystem errors
 * such as a discovered glossary being unreadable propagate to the caller.
 */
export function doctorGlossaries(options: { root?: string | URL } = {}): {
  reports: GlossaryReport[];
  overrides: GlossaryOverride[];
} {
  const root = glossaryPath(options.root ?? ".");
  const shown = (file: string) => toPosix(relative(root, file));
  const reportOf = new Map<Node, GlossaryReport>();
  const reports = discover(root).map((file) => {
    const { problems, fixed, layer } = readGlossaryFile(file, true);
    const report = { file, problems, ...(fixed === undefined ? {} : { fixed }) };
    if (layer) reportOf.set(nodeOf(root, file, layer), report);
    return report;
  });
  const scopes = byFolder([...reportOf.keys()]);
  // Sibling folders have the same glossaries above them.
  const inheritedBy = new Map<string, Inherited>();
  const overrides: GlossaryOverride[] = [];
  const seen = new Set<string>();
  for (const [node, report] of reportOf) {
    const line = (term: Term) => node.layer.lines.get(term)!;
    const ownKeys = new Set(node.layer.own.terms.map((term) => termKey(term.term)));
    for (const folder of node.folders) {
      const levels = reach(scopes, folderKey(folder));
      const nearest = levels.pop()!;
      const sameDepth = nearest.slice(0, nearest.indexOf(node));
      for (const other of sameDepth) {
        const theirs = new Set(other.layer.own.terms.map((term) => termKey(term.term)));
        for (const term of node.layer.own.terms) {
          const key = `${other.file}\n${node.file}\n${termKey(term.term)}`;
          if (!theirs.has(termKey(term.term)) || seen.has(key)) continue;
          seen.add(key);
          report.problems.push({
            code: GLOSSARY_PROBLEMS.sameDepth,
            line: line(term),
            why: `"${term.term}" is also a term of ${shown(other.file)}, and both glossaries reach ${shown(folder) || "the root"} at the same depth, so neither is nearer.`,
            fix: "Define the term in one of the two glossaries, or remove the `Covers` entry that makes them meet.",
            fixable: false,
            term: term.term,
          });
        }
      }
      const before = [...levels.flat(), ...sameDepth];
      const chain = before.map((other) => other.file).join("\n");
      const above = inheritedBy.get(chain) ?? inherited(before);
      inheritedBy.set(chain, above);
      const { terms, avoiders } = above;
      for (const term of node.layer.own.terms) {
        const found: [GlossaryOverride["kind"], Defined | undefined][] = [
          ["term", terms.get(termKey(term.term))],
          ...dropKeys(term, terms)
            .filter((key) => !ownKeys.has(key))
            .map((key): [GlossaryOverride["kind"], Defined | undefined] => [
              "drop",
              terms.get(key),
            ]),
        ];
        if (!terms.has(termKey(term.term)))
          for (const avoider of avoiders.get(phraseKey(term.term)) ?? [])
            found.push(["unavoid", avoider]);
        for (const [kind, over] of found) {
          if (!over) continue;
          const override = {
            kind,
            file: node.file,
            line: line(term),
            term: term.term,
            over: {
              file: over.node.file,
              line: over.node.layer.lines.get(over.term)!,
              term: over.term.term,
            },
          };
          const key = JSON.stringify(override);
          if (seen.has(key)) continue;
          seen.add(key);
          overrides.push(override);
        }
      }
    }
    report.problems.sort((a, b) => a.line - b.line);
  }
  return { reports, overrides };
}
