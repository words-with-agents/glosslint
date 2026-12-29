// Compiles a corpus into the maps the matcher looks words up in.
import { layersOf } from "../corpus.ts";
import { caseModeOf } from "../kind.ts";
import type { MatcherOptions } from "../matcher.ts";
import type { Corpus } from "../types.ts";
import { phraseKey, escapeRegExp, splitWords, termKey, type WordSet } from "../words.ts";
import { DOTTED_WORDS, endingOf, symbols } from "./forms.ts";
import { type AvoidEntry, type Entry, inflected, lookup, type Table } from "./lookup.ts";

function allowPattern(phrase: string): RegExp {
  const body = phrase.trim().split(/\s+/).map(escapeRegExp).join("[\\s\\-‐‑_]+");
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?:e?s)?(?![\\p{L}\\p{N}])`, "giu");
}

/** An avoid word's keys, for `isSpelling`. */
interface AvoidKey {
  key: string;
  asTerm: string;
  /** Whether a space or hyphen splits the word. */
  split: boolean;
}

type Forms = Pick<Tables, "terms" | "verbs" | "stems">;

/** A corpus's terms, abbreviations and avoid words by key. */
interface Tables {
  terms: Table<Entry>;
  abbrs: Table<Entry>;
  /** The keys `tokenize` keeps as one word: those of exact terms and abbreviations. */
  keep: WordSet;
  /** Terms that take `ed` and `ing`. */
  verbs: Table<Entry>;
  /** Terms ending in `ing`, by their key without it. */
  stems: Table<Entry>;
  avoids: Table<AvoidEntry>;
  /** The keys of every avoid word, those a later one replaced included. */
  avoidKeys: readonly AvoidKey[];
  allow: RegExp[];
  /** Words whose period ends no sentence. */
  dotted: WordSet;
  termLimit: number;
  avoidLimit: number;
  /** Every non-empty prefix of any matchable term, abbreviation, verb or stem key (including inflections). */
  termPrefixes: WordSet;
  /** Every non-empty prefix of any matchable avoid key (including plurals). */
  avoidPrefixes: WordSet;
}

/** A corpus compiled for matching. */
export interface MatcherState extends Tables {
  corpus: Corpus;
  options: MatcherOptions;
}

/** The corpus's terms and abbreviations by key, and the most words any of them has. */
function compileTerms(corpus: Corpus) {
  const terms = new Map<string, Entry>();
  const abbrs = new Map<string, Entry>();
  const keep = new Set<string>();
  let maxWords = 1;
  // `defineCorpus` lists terms from lowest to highest precedence, so a later abbreviation or avoid word wins.
  for (const term of corpus.terms) {
    const key = termKey(term.term);
    const { lead, core, trail } = symbols(term.term);
    const entry: Entry = {
      term,
      canonical: term.term,
      mode: caseModeOf(term),
      skip: new Set(term.skip),
      words: splitWords(core || term.term).map((word) => word.toLowerCase()),
      lead,
      trail,
    };
    terms.set(key, entry);
    if (entry.mode === "exact") for (const part of key.split("&")) keep.add(part);
    maxWords = Math.max(maxWords, entry.words.length);
    for (const abbr of term.abbr ?? []) {
      const abbrKey = termKey(abbr);
      const parts = symbols(abbr);
      const words = splitWords(parts.core || abbr).map((w) => w.toLowerCase());
      abbrs.set(abbrKey, {
        ...entry,
        canonical: abbr,
        mode: "abbr",
        words,
        lead: parts.lead,
        trail: parts.trail,
      });
      for (const part of abbrKey.split("&")) keep.add(part);
      maxWords = Math.max(maxWords, words.length);
    }
  }
  return { terms, abbrs, keep, maxWords };
}

/**
 * Whether an avoid word is a spelling of a term, which the TERM pass reports: one with a term's key, or
 * one split by a space or hyphen with the key of a term's form, such as `pre-rendered`. `canceling`,
 * written as one word, is a form the writer wants avoided.
 */
function isSpelling({ key, asTerm, split }: AvoidKey, { terms, verbs, stems }: Forms): boolean {
  const term = terms.get(asTerm);
  if (term && phraseKey(term.canonical) === key) return true;
  return split && (lookup(terms, key) ?? inflected(verbs, stems, key)) !== undefined;
}

/** The terms' avoid words by key, those `above` or the terms spell left out, and the keys of all kept. */
function compileAvoids(terms: ReadonlyMap<string, Entry>, forms: Forms, above?: Forms) {
  const avoids = new Map<string, AvoidEntry>();
  const avoidKeys: AvoidKey[] = [];
  let maxAvoidWords = 1;
  for (const entry of terms.values()) {
    for (const avoid of entry.term.avoid ?? []) {
      const { word, why } = typeof avoid === "string" ? { word: avoid, why: undefined } : avoid;
      const key = phraseKey(word);
      const avoidKey = { key, asTerm: termKey(word), split: /[\s\-‐‑_]/.test(word.trim()) };
      if (isSpelling(avoidKey, forms) || (above && isSpelling(avoidKey, above))) continue;
      avoidKeys.push(avoidKey);
      avoids.delete(key);
      avoids.set(key, {
        term: entry.term,
        entry,
        word,
        ...(why ? { why } : {}),
        caseSensitive: /\p{Lu}{2}/u.test(word),
        ending: endingOf(word, entry.canonical),
      });
      maxAvoidWords = Math.max(maxAvoidWords, splitWords(word).length);
    }
  }
  return { avoids, avoidKeys, maxAvoidWords };
}

function addPrefixes(set: Set<string>, key: string) {
  for (let len = 1; len <= key.length; len++) set.add(key.slice(0, len));
}

function buildTermPrefixes(
  terms: ReadonlyMap<string, Entry>,
  abbrs: ReadonlyMap<string, Entry>,
  verbs: ReadonlyMap<string, Entry>,
  stems: ReadonlyMap<string, Entry>,
): Set<string> {
  const prefixes = new Set<string>();
  for (const key of terms.keys()) {
    addPrefixes(prefixes, key);
    prefixes.add(`${key}s`);
    prefixes.add(`${key}e`);
    prefixes.add(`${key}es`);
  }
  for (const key of abbrs.keys()) {
    addPrefixes(prefixes, key);
    prefixes.add(`${key}s`);
    prefixes.add(`${key}e`);
    prefixes.add(`${key}es`);
  }
  for (const key of verbs.keys()) {
    prefixes.add(`${key}d`);
    prefixes.add(`${key}e`);
    prefixes.add(`${key}ed`);
    prefixes.add(`${key}i`);
    prefixes.add(`${key}in`);
    prefixes.add(`${key}ing`);
    if (key.endsWith("e")) {
      const base = key.slice(0, -1);
      prefixes.add(`${base}i`);
      prefixes.add(`${base}in`);
      prefixes.add(`${base}ing`);
    }
  }
  for (const key of stems.keys()) {
    addPrefixes(prefixes, key);
    prefixes.add(`${key}s`);
    prefixes.add(`${key}e`);
    prefixes.add(`${key}ed`);
  }
  return prefixes;
}

function buildAvoidPrefixes(avoids: ReadonlyMap<string, AvoidEntry>): Set<string> {
  const prefixes = new Set<string>();
  for (const key of avoids.keys()) {
    addPrefixes(prefixes, key);
    prefixes.add(`${key}s`);
    prefixes.add(`${key}e`);
    prefixes.add(`${key}es`);
  }
  return prefixes;
}

/** Compiles a corpus alone, or, with `above`, only what it adds to those tables. */
function compileTables(corpus: Corpus, above?: Tables) {
  const { terms, abbrs, keep, maxWords } = compileTerms(corpus);
  // Only words take `ed` and `ing`: an exact term is a name, and a term with symbols, such as `C#`, takes no ending.
  const verbs = new Map<string, Entry>();
  const stems = new Map<string, Entry>();
  for (const [key, entry] of terms) {
    if (entry.mode === "exact" || entry.lead || entry.trail) continue;
    verbs.set(key, entry);
    if (key.length > 5 && key.endsWith("ing") && /ing$/i.test(entry.canonical))
      stems.set(key.slice(0, -3), entry);
  }
  const { avoids, avoidKeys, maxAvoidWords } = compileAvoids(terms, { terms, verbs, stems }, above);
  const dotted = new Set(DOTTED_WORDS);
  for (const written of [
    ...[...terms.values(), ...abbrs.values()].map((entry) => entry.canonical),
    ...[...avoids.values()].map((avoid) => avoid.word),
  ]) {
    const last = written.split(/\s+/).at(-1)!;
    if (last.endsWith(".")) dotted.add(last.toLowerCase());
  }
  return {
    terms,
    abbrs,
    keep,
    verbs,
    stems,
    avoids,
    avoidKeys,
    allow: corpus.allow.map(allowPattern),
    dotted,
    termLimit: maxWords + 1,
    avoidLimit: maxAvoidWords + 1,
    termPrefixes: buildTermPrefixes(terms, abbrs, verbs, stems),
    avoidPrefixes: buildAvoidPrefixes(avoids),
  };
}

function joinTables<T>(own: Table<T>, above: Table<T>): Table<T> {
  if (own.size === 0) return above;
  return { size: own.size + above.size, get: (key) => own.get(key) ?? above.get(key) };
}

const joinSets = (own: WordSet, above: WordSet): WordSet => ({
  has: (key) => own.has(key) || above.has(key),
});

/** The tables of `own` over those `above`, or undefined where `own` replaces or lifts a word above. */
function addTables(own: Corpus, above: Tables): Tables | undefined {
  const added = compileTables(own, above);
  if (
    [...added.abbrs.keys()].some((key) => above.abbrs.get(key)) ||
    [...added.avoids.keys()].some((key) => above.avoids.get(key)) ||
    above.avoidKeys.some((avoid) => isSpelling(avoid, added))
  )
    return undefined;
  return {
    terms: joinTables(added.terms, above.terms),
    abbrs: joinTables(added.abbrs, above.abbrs),
    keep: joinSets(added.keep, above.keep),
    verbs: joinTables(added.verbs, above.verbs),
    stems: joinTables(added.stems, above.stems),
    avoids: joinTables(added.avoids, above.avoids),
    avoidKeys: [...above.avoidKeys, ...added.avoidKeys],
    allow: [...above.allow, ...added.allow],
    dotted: joinSets(added.dotted, above.dotted),
    termLimit: Math.max(added.termLimit, above.termLimit),
    avoidLimit: Math.max(added.avoidLimit, above.avoidLimit),
    termPrefixes: joinSets(added.termPrefixes, above.termPrefixes),
    avoidPrefixes: joinSets(added.avoidPrefixes, above.avoidPrefixes),
  };
}

/** The tables of corpora that other corpora add to. */
const shared = new WeakMap<Corpus, Tables>();

function tablesOf(corpus: Corpus): Tables {
  const layers = layersOf(corpus);
  if (!layers) return compileTables(corpus);
  let above = shared.get(layers.above);
  if (!above) {
    above = tablesOf(layers.above);
    shared.set(layers.above, above);
  }
  return addTables(layers.own, above) ?? compileTables(corpus);
}

export function compile(corpus: Corpus, options: MatcherOptions): MatcherState {
  return { corpus, options, ...tablesOf(corpus) };
}
