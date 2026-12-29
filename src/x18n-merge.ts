// Writes x18n glossary YAML. The `yaml` package's Document API edits the parsed file in place, so the
// comments, entry order, key order and quoting of a shared glossary survive a merge.
import {
  isAlias,
  isCollection,
  isMap,
  isScalar,
  isSeq,
  parseDocument,
  Scalar,
  stringify,
  visit,
} from "yaml";
import type { Document, Node, YAMLMap } from "yaml";
import type { X18nGlossaryEntry } from "./types.ts";
import { matchKey } from "./words.ts";

/** Options of `mergeX18nGlossary`. */
export interface X18nMergeOptions {
  /** The locale whose `forms` are other spellings of the term itself, used to match entries. Default: `en`. */
  sourceLocale?: string;
}

/** A translation the file already has, kept over a different one from the glossary. */
interface X18nMergeConflict {
  /** The entry's `term`, as the file writes it. */
  term: string;
  locale: string;
  /** The file's translation, which stays. */
  kept: string;
  /** The glossary's translation, which is not written. */
  dropped: string;
}

/** What `mergeX18nGlossary` changed. */
export interface X18nMergeResult {
  /** The merged file. */
  text: string;
  /** The glossary's terms added as new entries, in glossary order. */
  added: string[];
  /** The entries that got a field, as `{ term, from, fields }`: the file's term, the glossary's term and the fields set. */
  updated: { term: string; from: string; fields: string[] }[];
  /** The glossary's terms whose entry already said everything. */
  unchanged: string[];
  /** Translations kept over the glossary's. */
  conflicts: X18nMergeConflict[];
}

/** Why `mergeX18nGlossary` could not read the file or merge into it. Nothing is merged. */
export class X18nMergeError extends Error {
  override name = "X18nMergeError";
  /** How to fix it, when the file is a glossary but the merge would make it wrong. */
  readonly fix: string | undefined;

  constructor(message: string, fix?: string) {
    super(message);
    this.fix = fix;
  }
}

const YAML_OPTIONS = { lineWidth: 0 } as const;

/** The entries as x18n glossary YAML, with the keys in the order a shared glossary writes them. */
export function stringifyX18nGlossary(entries: readonly X18nGlossaryEntry[]): string {
  return stringify(entries.map(ordered), YAML_OPTIONS);
}

function ordered(entry: X18nGlossaryEntry): X18nGlossaryEntry {
  const { term, note, translations, forms, doNotTranslate } = entry;
  return {
    term,
    ...(note === undefined ? {} : { note }),
    ...(translations === undefined ? {} : { translations }),
    ...(forms === undefined ? {} : { forms }),
    ...(doNotTranslate === undefined ? {} : { doNotTranslate }),
  };
}

export const text = (node: unknown): string | undefined =>
  isScalar(node) && typeof node.value === "string" ? node.value : undefined;

/** Follows the document's aliases, and sets fields without letting a followed alias go stale. */
interface Aliases {
  /** The node an alias refers to, the nearest anchor of its name before it. Any other node is itself. */
  follow: (node: unknown) => unknown;
  /** `map.set(key, value)`. */
  set: (map: YAMLMap, key: string, value: unknown) => void;
}

/** `Alias.resolve` visits the whole document for each alias, so this visits it once for all of them. */
function aliasesOf(doc: Document): Aliases {
  let targets: Map<Node, Node | undefined> | undefined;
  const read = () => {
    const anchors = new Map<string, Node>();
    const found = new Map<Node, Node | undefined>();
    visit(doc, {
      Node: (_, node) => {
        if (isAlias(node)) found.set(node, anchors.get(node.source));
        else if (node.anchor) anchors.set(node.anchor, node);
      },
    });
    return found;
  };
  return {
    follow: (node) => (isAlias(node) ? (targets ??= read()).get(node) : node),
    set: (map, key, value) => {
      const before = map.get(key, true);
      map.set(key, value);
      // A replaced node takes its anchors with it. A scalar set to another is edited in place and keeps its own.
      if ((isScalar(before) || isCollection(before)) && map.get(key, true) !== before)
        targets = undefined;
    },
  };
}

/** Whether the entry's `doNotTranslate` is `true`, with an alias such as `*locked` resolved to its anchor. */
function marked(aliases: Aliases, map: YAMLMap): boolean {
  const value = aliases.follow(map.get("doNotTranslate", true));
  return isScalar(value) && value.value === true;
}

/** The source-locale forms of an entry, as keys. */
function formKeys(map: YAMLMap, locale: string): string[] {
  const forms = map.get("forms");
  if (!isMap(forms)) return [];
  const list = forms.get(locale);
  return isSeq(list) ? list.items.flatMap((item) => text(item) ?? []).map(matchKey) : [];
}

/**
 * Merges glossary entries into the text of an x18n glossary YAML file, a list of `{ term, … }` maps.
 * An entry matches one in the file when the two share a term or a source-locale form, in any case and with
 * hyphens and spaces ignored, so "Prerendering" matches "prerendering", and "Prerender" with the form
 * "prerendering" matches it too. Other punctuation counts, so "C#" does not match "C++". A match keeps the
 * file's `term` and every field and translation it has: the glossary sets `note`, adds `doNotTranslate: true`,
 * adds translations for locales the entry lacks, and adds forms the entry lacks. Every other entry is added
 * at the end. An entry whose term matches one in the file goes to that one, before any form is compared.
 * Comments and order are kept. Throws an `X18nMergeError`, and merges nothing, when an entry matches more
 * than one in the file, when two entries match the same one, or when an entry gives translations to one
 * marked `doNotTranslate: true`, other than the term itself, which a locale that keeps it writes.
 */
export function mergeX18nGlossary(
  source: string,
  entries: readonly X18nGlossaryEntry[],
  options: X18nMergeOptions = {},
): X18nMergeResult {
  const locale = options.sourceLocale ?? "en";
  const parsed = parseDocument(source);
  const error = parsed.errors[0];
  if (error) throw new X18nMergeError(`Not valid YAML: ${error.message.split("\n")[0]}`);
  // Widened from a parsed document, whose contents can't take the list an empty file needs.
  const doc: Document = parsed;
  const list = (doc.contents ??= doc.createNode([]));
  if (!isSeq(list))
    throw new X18nMergeError("The file is not a list of glossary entries, such as `- term: Nuxt`.");

  const aliases = aliasesOf(doc);
  const items = list.items.filter(isMap);
  const byTerm = indexEntries(items, (_, term) => [matchKey(term)]);
  const byForm = indexEntries(items, (item) => formKeys(item, locale));
  // A term wins over a form: "prerendering" the entry beats "prerendering" a form of another entry. The
  // glossary's own term goes first: "Render" with the form "Rendering" is the entry "Render", when the file
  // has one, and not the entry "Rendering".
  const matches = matchEntries(entries, (entry) => {
    const keys = [entry.term, ...(entry.forms?.[locale] ?? [])];
    return [
      [byTerm, [entry.term]],
      [byTerm, keys],
      [byForm, keys],
    ];
  });

  const result: Omit<X18nMergeResult, "text"> = {
    added: [],
    updated: [],
    unchanged: [],
    conflicts: [],
  };
  for (const [entry, map] of matches) {
    if (!map) {
      list.items.push(doc.createNode(ordered(entry)));
      result.added.push(entry.term);
      continue;
    }
    const term = text(map.get("term", true))!;
    let merged = entry;
    if (marked(aliases, map)) {
      // A locale that keeps the term agrees with doNotTranslate, so only another translation conflicts.
      const kept = (value: string) =>
        [entry.term, term].some((same) => matchKey(same) === matchKey(value));
      const translations = Object.entries(entry.translations ?? {});
      // x18n reads doNotTranslate before translations, so an entry with both is never translated.
      const locales = translations.filter(([, value]) => !kept(value)).map(([locale]) => locale);
      if (locales.length > 0)
        throw new X18nMergeError(
          `"${term}" has doNotTranslate: true, and the glossary's "${entry.term}" gives it translations (${locales.join(", ")}).`,
          `Remove doNotTranslate: true from "${term}" in the file to translate it, or remove Translations from "${entry.term}" in the glossary to keep it as written.`,
        );
      merged = { ...entry, translations: undefined };
    }
    const fields = mergeEntry(doc, aliases, map, merged, (local, kept, dropped) =>
      result.conflicts.push({ term, locale: local, kept, dropped }),
    );
    if (fields.length > 0) result.updated.push({ term, from: entry.term, fields });
    else result.unchanged.push(entry.term);
  }
  return { text: doc.toString(YAML_OPTIONS), ...result };
}

/** The file's entries that have a `term`, by each of the match keys `keys` gives them. */
export function indexEntries(
  items: readonly YAMLMap[],
  keys: (item: YAMLMap, term: string) => string[],
): Map<string, YAMLMap[]> {
  const index = new Map<string, YAMLMap[]>();
  for (const item of items) {
    const term = text(item.get("term", true));
    if (term === undefined) continue;
    for (const key of new Set(keys(item, term))) index.set(key, [...(index.get(key) ?? []), item]);
  }
  return index;
}

/** One place to look an entry up: an index of the file's entries and the spellings to look up in it. */
type Lookup = readonly [index: Map<string, YAMLMap[]>, spellings: readonly string[]];

/**
 * Finds the file's entry for each input, trying its lookups in order until one finds an entry. Every match
 * is found before anything is written, so the merge fails as a whole, with an `X18nMergeError`, when one
 * lookup finds two entries or two inputs find the same entry, instead of the second overwriting the first.
 */
export function matchEntries<Input extends { term: string }>(
  inputs: readonly Input[],
  lookups: (input: Input) => Lookup[],
): (readonly [Input, YAMLMap | undefined])[] {
  const termOf = (item: YAMLMap) => `"${text(item.get("term", true))}"`;
  const find = (input: Input): YAMLMap | undefined => {
    for (const [index, spellings] of lookups(input)) {
      const found = [...new Set(spellings.flatMap((key) => index.get(matchKey(key)) ?? []))];
      if (found.length > 1) {
        const names = found.map(termOf);
        throw new X18nMergeError(
          `"${input.term}" matches ${found.length} entries: ${names.slice(0, -1).join(", ")} and ${names.at(-1)}.`,
          "Merge those entries into one in the file, or rename the term or the form in the glossary that matches the wrong one.",
        );
      }
      if (found.length === 1) return found[0];
    }
    return undefined;
  };
  const matches = inputs.map((input) => [input, find(input)] as const);
  const claims = new Map<YAMLMap, Input>();
  for (const [input, item] of matches) {
    if (!item) continue;
    const other = claims.get(item);
    if (other)
      throw new X18nMergeError(
        `"${other.term}" and "${input.term}" both match the entry ${termOf(item)}.`,
        "Merge those terms into one in the glossary, or remove the form that matches the wrong entry.",
      );
    claims.set(item, input);
  }
  return matches;
}

/** Sets the fields the glossary owns on one entry and returns their names. */
function mergeEntry(
  doc: Document,
  aliases: Aliases,
  map: YAMLMap,
  entry: X18nGlossaryEntry,
  conflict: (locale: string, kept: string, dropped: string) => void,
): string[] {
  const fields: string[] = [];
  if (entry.note !== undefined && text(map.get("note", true)) !== entry.note) {
    if (map.has("note")) aliases.set(map, "note", entry.note);
    else {
      // A new note goes right after the term, where a shared glossary writes it.
      const at = map.items.findIndex((pair) => text(pair.key) === "term") + 1;
      map.items.splice(at, 0, doc.createPair("note", entry.note));
    }
    fields.push("note");
  }
  // An entry the file translates is not marked untranslatable because the glossary has no translations.
  if (entry.doNotTranslate && !marked(aliases, map) && !map.has("translations")) {
    aliases.set(map, "doNotTranslate", true);
    fields.push("doNotTranslate");
  }
  const translations = Object.entries(entry.translations ?? {}).filter(([locale, value]) => {
    const kept = text(aliases.follow(localeMap(map, "translations")?.get(locale, true)));
    if (kept !== undefined && kept !== value) conflict(locale, kept, value);
    return kept === undefined;
  });
  if (translations.length > 0) {
    const target = child(doc, map, "translations");
    for (const [locale, value] of translations) aliases.set(target, locale, value);
    fields.push("translations");
  }
  const forms = Object.entries(entry.forms ?? {}).flatMap(([locale, values]) => {
    const seq = localeMap(map, "forms")?.get(locale, true);
    const have = new Set(isSeq(seq) ? seq.items.map(text) : []);
    const missing = values.filter((value) => !have.has(value));
    return missing.length > 0 ? [[locale, missing] as const] : [];
  });
  if (forms.length > 0) {
    const target = child(doc, map, "forms");
    for (const [locale, values] of forms) {
      const seq = target.get(locale, true);
      if (isSeq(seq)) seq.items.push(...values.map((value) => new Scalar(value)));
      else aliases.set(target, locale, doc.createNode(values));
    }
    fields.push("forms");
  }
  return fields;
}

/** The entry's `translations` or `forms` map, when it has one. */
function localeMap(map: YAMLMap, key: string): YAMLMap | undefined {
  const found = map.get(key, true);
  return isMap(found) ? found : undefined;
}

/** The entry's `translations` or `forms` map, created when it has none. */
function child(doc: Document, map: YAMLMap, key: string): YAMLMap {
  const found = map.get(key, true);
  if (isMap(found)) return found;
  if (found !== undefined)
    throw new X18nMergeError(
      `"${key}" of "${text(map.get("term", true))}" is not a map of locales.`,
    );
  const created = doc.createNode({});
  map.set(key, created);
  return created;
}
