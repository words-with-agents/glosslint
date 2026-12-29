// Finds corpus keys in a run of words, as written or inflected.
import type { CaseMode, Term } from "../types.ts";
import { isUpper, splitWords, type WordSet } from "../words.ts";
import { ALNUM, isAllCaps, upperFirst } from "./forms.ts";

/** The part of a `Map` that lookups read, so two maps can be read as one. */
export type Table<T> = Pick<ReadonlyMap<string, T>, "get" | "size">;

export interface Entry {
  term: Term;
  /** The form to write, with any leading or trailing symbols such as the `++` of `Notepad++`. */
  canonical: string;
  mode: CaseMode | "abbr";
  skip: ReadonlySet<string>;
  /** The canonical form's words without its symbols, lowercased. */
  words: string[];
  /** Symbols the canonical form starts with, such as the `.` of `.NET`, which must stand right before the word. */
  lead: string;
  /** Symbols the canonical form ends with, such as the `#` of `C#`, which must stand right after the word. */
  trail: string;
}

export interface AvoidEntry {
  term: Term;
  entry: Entry;
  word: string;
  why?: string;
  caseSensitive: boolean;
  /** The `ed` or `ing` the avoid word ends with, which the fix keeps, or "". */
  ending: string;
}

export interface Hit<T> {
  value: T;
  start: number;
  end: number;
  /** Index of the first word past the hit. */
  next: number;
  /** The ending as written past the matched form, such as `s`, `ES`, `ed` or `ing`, or "". */
  suffix: string;
  /** Letters to drop from the end of the canonical form before the ending goes on: the `e` of `cache` before `ing`, the `ing` of `prerendering`. */
  cut: number;
  /** Whether the ending is `ed` or `ing`, or a form of a term that ends in `ing`, which only a different spelling reports. */
  verb: boolean;
}

/** A key found as written or as one of its inflected forms. */
export interface Found<T> {
  value: T;
  /** Letters of the key past the form, which the text holds as the ending. */
  suffix: number;
  cut?: number;
  verb?: boolean;
}

export interface Word {
  key: string;
  start: number;
  end: number;
}

/** Finds a key in `map`, as written or as a plural ending in `s` or `es`. */
export function lookup<T>(map: Table<T>, key: string): Found<T> | undefined {
  const exact = map.get(key);
  if (exact) return { value: exact, suffix: 0 };
  if (key.length > 2 && key.endsWith("s")) {
    const single = map.get(key.slice(0, -1));
    if (single) return { value: single, suffix: 1 };
    const es = key.endsWith("es") ? map.get(key.slice(0, -2)) : undefined;
    if (es) return { value: es, suffix: 2 };
  }
  return undefined;
}

/**
 * Words of a term in another form: `ed` and `ing` endings, with the `e` of `cache` dropped before
 * `ing`, from `verbs`; and the stem forms of a term that ends in `ing`, so `prerendered` and
 * `prerenders` find Prerendering, from `stems`. A doubled consonant, as in `shipped`, is not read.
 */
export function inflected<T>(verbs: Table<T>, stems: Table<T>, key: string): Found<T> | undefined {
  if (key.length < 3 || (verbs.size === 0 && stems.size === 0)) return undefined;
  if (verbs.size > 0) {
    if (key.length >= 5 && key.endsWith("ing")) {
      const base = key.slice(0, -3);
      if (base.length >= 3) {
        const direct = verbs.get(base);
        if (direct) return { value: direct, suffix: 3, cut: 0, verb: true };
      }
      const withE = verbs.get(`${base}e`);
      if (withE) return { value: withE, suffix: 3, cut: 1, verb: true };
    } else if (key.length >= 4 && key.endsWith("ed")) {
      if (key.length >= 5) {
        const dropped = verbs.get(key.slice(0, -2));
        if (dropped) return { value: dropped, suffix: 2, cut: 0, verb: true };
      }
      const keepingE = verbs.get(key.slice(0, -1));
      if (keepingE) return { value: keepingE, suffix: 1, cut: 0, verb: true };
    }
  }
  if (stems.size > 0) {
    // A stem is its term's key without `ing`, so the term's own canonical form loses three letters.
    const exact = stems.get(key);
    if (exact) return { value: exact, suffix: 0, cut: 3, verb: true };
    if (key.length >= 4 && key.endsWith("s")) {
      const plural = stems.get(key.slice(0, -1));
      if (plural) return { value: plural, suffix: 1, cut: 3, verb: true };
    } else if (key.length >= 5 && key.endsWith("ed")) {
      const past = stems.get(key.slice(0, -2));
      if (past) return { value: past, suffix: 2, cut: 3, verb: true };
    }
  }
  return undefined;
}

function matchCandidate<T>(
  text: string,
  candidate: Found<T>,
  start: number,
  end: number,
  next: number,
  accept: (hit: Hit<T>) => Hit<T> | undefined,
): Hit<T> | undefined {
  return accept({
    value: candidate.value,
    start,
    end,
    next,
    suffix: candidate.suffix ? text.slice(end - candidate.suffix, end) : "",
    cut: candidate.cut ?? 0,
    verb: candidate.verb ?? false,
  });
}

function isCandidateList<T>(
  found: Found<T> | ReadonlyArray<Found<T> | undefined>,
): found is ReadonlyArray<Found<T> | undefined> {
  return Array.isArray(found);
}

/** The longest run of words from `index` whose joined key `find` knows, up to `max` words. */
export function longest<T>(
  text: string,
  words: readonly Word[],
  index: number,
  max: number,
  gap: (between: string) => boolean,
  find: (key: string) => Found<T> | ReadonlyArray<Found<T> | undefined> | undefined,
  accept: (hit: Hit<T>) => Hit<T> | undefined = (hit) => hit,
  prefixes?: WordSet,
): Hit<T> | undefined {
  const first = words[index]!.key;
  if (prefixes && !prefixes.has(first)) return undefined;
  const start = words[index]!.start;
  let keys: string[] | undefined;
  let current = first;
  let count = 1;
  while (count < max && index + count < words.length) {
    const next = index + count;
    const between = text.slice(words[next - 1]!.end, words[next]!.start);
    if (!gap(between)) break;
    const joined = current + (between.includes("&") ? "&" : "") + words[next]!.key;
    if (prefixes && !prefixes.has(joined)) break;
    keys ??= [first];
    keys.push(joined);
    current = joined;
    count++;
  }
  if (!keys) {
    const found = find(first);
    if (!found) return undefined;
    const end = words[index]!.end;
    if (isCandidateList(found)) {
      for (const candidate of found) {
        if (!candidate) continue;
        const hit = matchCandidate(text, candidate, start, end, index + 1, accept);
        if (hit) return hit;
      }
      return undefined;
    }
    return matchCandidate(text, found, start, end, index + 1, accept);
  }
  for (let n = keys.length; n >= 1; n--) {
    const found = find(keys[n - 1]!);
    if (!found) continue;
    const end = words[index + n - 1]!.end;
    if (isCandidateList(found)) {
      for (const candidate of found) {
        if (!candidate) continue;
        const hit = matchCandidate(text, candidate, start, end, index + n, accept);
        if (hit) return hit;
      }
    } else {
      const hit = matchCandidate(text, found, start, end, index + n, accept);
      if (hit) return hit;
    }
  }
  return undefined;
}

export function identifierWords(text: string): Word[] {
  const words: Word[] = [];
  let cursor = 0;
  for (const word of splitWords(text)) {
    const found = text.indexOf(word, cursor);
    if (found === -1) continue;
    cursor = found + word.length;
    // `splitWords` keeps a `$` inside a word, as in `$dockCount`: the rename leaves it in place.
    const lead = /^[^\p{L}\p{N}]*/u.exec(word)?.[0].length ?? 0;
    const trail = /[^\p{L}\p{N}]*$/u.exec(word)?.[0].length ?? 0;
    const start = found + lead;
    const end = Math.max(start, cursor - trail);
    const key = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (key) words.push({ key, start, end });
  }
  return words;
}

/**
 * The separator `part` uses: `_` or `-` between its words, none between camel humps, and for a
 * single word the one joining it to a neighbouring word of `identifier`. A leading `_`, as in
 * `_dockCount`, joins no words, so it is not a separator.
 */
export function separatorOf(part: string, identifier: string, start: number, end: number): string {
  const inner = /[\p{L}\p{N}]([_-])[\p{L}\p{N}]/u.exec(part)?.[1];
  if (inner) return inner;
  if (splitWords(part).length > 1) return "";
  const before = identifier[start - 1] ?? "";
  if (/[_-]/.test(before) && ALNUM.test(identifier[start - 2] ?? "")) return before;
  const after = identifier[end] ?? "";
  if (/[_-]/.test(after) && ALNUM.test(identifier[end + 1] ?? "")) return after;
  return "";
}

/** Writes words in the casing style of `part`, the matched words of an identifier: snake, kebab or camel. */
export function identifierStyle(words: readonly string[], part: string, separator: string): string {
  const upper = isAllCaps(part);
  if (upper) return words.join(separator || "_").toUpperCase();
  if (separator) return words.join(separator);
  const camel = words.map((word, index) => (index === 0 ? word : upperFirst(word))).join("");
  return isUpper(part.charAt(0)) ? upperFirst(camel) : camel;
}
