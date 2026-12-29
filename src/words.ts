import { splitByCase } from "scule";

const SEPARATORS = [" ", "\t", "\n", "-", "‐", "‑", "_", "/", ".", "&"] as const;

/** Splits text or an identifier into words: `dayPass`, `day-pass` and `day pass` all give day, pass. */
export function splitWords(text: string): string[] {
  return splitByCase(text.trim(), SEPARATORS).filter((word) => word.length > 0);
}

/** A term's key keeps internal ampersands; `Re-charge point` and `recharge point` still share a key. */
export function termKey(text: string): string {
  return phraseKey(text).replace(/^&+|&+$/g, "");
}

/** A phrase key preserves ampersands, including at the edges. */
export const phraseKey = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{N}&]/gu, "");

/** A word of checked text, with its offsets in the original string. */
export interface Token {
  /** The word as written, such as `Dock` or `Node.js`. */
  word: string;
  /** The word's letters and digits, lowercased. */
  key: string;
  start: number;
  end: number;
}

/** The part of a `Set` that lookups read, so two sets can be read as one. */
export type WordSet = Pick<ReadonlySet<string>, "has">;

/** Lowercase, trimmed, with each run of whitespace one space, for comparing spellings. */
export function squash(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/** A match key that ignores case, spaces and hyphens, but keeps other punctuation. */
export const matchKey = (text: string): string => text.toLowerCase().replace(/[\s\-‐‑]+/g, "");

/** Escapes the characters a regular expression reads as syntax. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The text with single spaces and a closing period, unless it already ends a sentence or a clause. */
export function endSentence(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  return /[.!?:]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/**
 * Starts a reason that opens a sentence with a capital, so "riders confuse it" reads "Riders confuse it". A
 * first word with a capital of its own, such as `eBike`, stays as written.
 */
export function capitalise(text: string): string {
  return text.replace(
    /^(\s*)(\p{Ll})(?=[\p{Ll}\p{N}'’-]*(?![\p{L}\p{N}]))/u,
    (_, space: string, letter: string) => space + letter.toUpperCase(),
  );
}

/** A word of shown text, for case styles: a letter, then letters, digits, periods and apostrophes. */
export const WORD = /\p{L}[\p{L}\p{N}.'’]*/gu;

/** English words that Title Case leaves lowercase past a label's first word. */
export const SMALL_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "for",
  "from",
  "in",
  "of",
  "on",
  "or",
  "per",
  "the",
  "to",
  "via",
  "vs",
  "with",
]);

export const isUpper = (char: string): boolean =>
  char !== char.toLowerCase() && char === char.toUpperCase();

/** Whether every word but a small one past the first starts with a capital, as "Buy a Day Pass" does. */
export function isTitled(text: string): boolean {
  const words = text.match(WORD) ?? [];
  return (
    words.length > 1 &&
    words.every((word, index) => isUpper(word.charAt(0)) || (index > 0 && SMALL_WORDS.has(word)))
  );
}

/** Characters allowed between the words of one term: spaces, hyphens and underscores. */
export const WORD_GAP = /^[\s\-‐‑_]+$/;

const TOKEN = /[\p{L}\p{N}](?:[\p{L}\p{N}.]*[\p{L}\p{N}])?/gu;
const PLACEHOLDER =
  /\{\{[\s\S]*?\}\}|\{\s*[\p{L}\p{N}_$.-]+\s*(?:,\s*(?:number|date|time)[^{}]*)?\}/gu;
const ICU_HEAD = /\{\s*[\p{L}\p{N}_$.-]+\s*,\s*(?:plural|select|selectordinal)\s*,/gu;
const ICU_BRANCH = /(?:=\d+|(?<![\p{L}\p{N}_])[\p{L}\p{N}_]+)\s*\{|[{}#]/gu;
const SCHEME = /\b[a-z][a-z\d+.-]*/iuy;
const URL_TAIL = /:\/\/[^\s<>"'`)\]]*/uy;
const URL = /\bwww\.[^\s<>"'`)\]]+|\bmailto:[^\s<>"'`)\]]+/giu;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu;
const BACKTICKS = /(`+)[\s\S]*?\1/gu;
/** A vue-i18n linked message, such as `@:common.save`, `@.lower:common.save` or `@:{'common.save'}`. */
const LINKED = /@(?:\.\p{L}+)?:(?:\{\s*'(?:[^'\\]|\\.)*'\s*\}|[\p{L}\p{N}_$.-]+)/gu;
/** An npm scoped package, such as `@nuxt/kit`, also after a Markdown escape (`\\@nuxt/kit`). */
const SCOPED_PACKAGE =
  /(?<![\p{L}\p{N}_.@])@[\p{L}\p{N}][\p{L}\p{N}_.~-]*\/[\p{L}\p{N}][\p{L}\p{N}_.~-]*/gu;
/** A repository issue or ref, such as `nuxt/nuxt#18395` or `nuxt/nuxt@v3`. */
const REPO_REF =
  /(?<![\p{L}\p{N}_./@-])[\p{L}\p{N}][\p{L}\p{N}_.-]*\/[\p{L}\p{N}_.-]+(?:#\d+|@[\p{L}\p{N}_.-]*[\p{L}\p{N}])/gu;
const SPANS = [URL, LINKED, REPO_REF, SCOPED_PACKAGE].map((pattern) => pattern.source);
const CODE_SPAN = new RegExp([...SPANS, EMAIL.source].join("|"), "iuy");
const RUN_START_SPAN = new RegExp([...SPANS, `(?<![\\w.+-])${EMAIL.source}`].join("|"), "iuy");

/** The first span wins, so a URL keeps a package inside it and an email its www. domain. */
function blankSpans(text: string): string {
  let out = "";
  let end = 0;
  let schemeEnd = 0;
  for (let i = 0; i < text.length;) {
    // All starts inside a failed scheme run would reach the same missing ://.
    let next = 0;
    if (i >= schemeEnd) {
      SCHEME.lastIndex = i;
      if (SCHEME.test(text)) {
        schemeEnd = SCHEME.lastIndex;
        URL_TAIL.lastIndex = schemeEnd;
        if (URL_TAIL.test(text)) next = URL_TAIL.lastIndex;
      }
    }
    if (!next) {
      // Only a preceding span can expose an email inside a run of local-part characters.
      const pattern = i === end ? CODE_SPAN : RUN_START_SPAN;
      pattern.lastIndex = i;
      if (pattern.test(text)) next = pattern.lastIndex;
    }
    if (!next) {
      i += text.codePointAt(i)! > 0xffff ? 2 : 1;
      continue;
    }
    out += text.slice(end, i) + " ".repeat(next - i);
    end = i = next;
  }
  return out + text.slice(end);
}

const PATH = /(?<![\p{L}\p{N}.~])(?:\.{1,2}|~)?\/[\p{L}\p{N}_.~/-]+/gu;
const CHUNK = /[\p{L}\p{N}_]+(?:[-.][\p{L}\p{N}_]+)*/gu;
const CAMEL = /\p{Ll}\p{Lu}/u;
const SLUG = /^[\p{Ll}\p{N}]+(?:-[\p{Ll}\p{N}]+)+$/u;
const PATH_EDGE = /[/#@=]/;

function blankAll(text: string, pattern: RegExp): string {
  return text.replace(pattern, (match) => " ".repeat(match.length));
}

const LINKED_HINT = /@(?:\.\p{L}+)?:/u;
const URL_HINT = /:\/\/|www\.|mailto:/i;

function blankCodeSpans(text: string): string {
  if (LINKED_HINT.test(text)) return blankSpans(text);
  if (!text.includes("@") && !URL_HINT.test(text) && !(text.includes("/") && text.includes("#")))
    return text;
  if (!text.includes("\n")) return blankSpans(text);
  let changed = false;
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.includes("@") || URL_HINT.test(line) || (line.includes("/") && line.includes("#"))) {
      const next = blankSpans(line);
      if (next !== line) {
        lines[i] = next;
        changed = true;
      }
    }
  }
  return changed ? lines.join("\n") : text;
}

/**
 * Blanks an ICU message's syntax and keeps the words of its branches, such as `docks` in
 * `{n, plural, other {# docks}}`. Odd brace depth is an argument, even depth is branch text.
 * Returns undefined when the braces don't balance.
 */
function maskIcu(text: string): string | undefined {
  let depth = 0;
  let out = "";
  for (const char of text) {
    if (char === "{") depth++;
    else if (char === "}" && --depth < 0) return undefined;
    const keep = char !== "{" && char !== "}" && (depth === 0 || (depth % 2 === 0 && char !== "#"));
    out += keep ? char : " ".repeat(char.length);
  }
  return depth === 0 ? out : undefined;
}

/** Whether a token with this key is spared from masking because it names an exact term, singular or plural. */
function isKept(key: string, keep: WordSet): boolean {
  return (
    keep.has(key) ||
    (key.endsWith("s") && keep.has(key.slice(0, -1))) ||
    (key.endsWith("es") && keep.has(key.slice(0, -2)))
  );
}

const HAS_MASKABLE = /[_-]|\p{Ll}\p{Lu}/u;

/**
 * Blanks out what is code rather than words, keeping every offset: placeholders, linked messages, URLs,
 * paths, backtick code, scoped packages, repository refs, and camel, snake and slug tokens unless their
 * key is in `keep`.
 */
function mask(text: string, keep: WordSet = new Set()): string {
  let out = text.includes("`") ? blankAll(text, BACKTICKS) : text;
  out = blankCodeSpans(out);
  if (out.includes("/")) out = blankAll(out, PATH);
  if (out.includes("{")) {
    if (out.search(ICU_HEAD) !== -1) {
      const icu = maskIcu(out);
      if (icu !== undefined) out = icu;
      else {
        out = blankAll(out, ICU_HEAD);
        out = blankAll(out, ICU_BRANCH);
      }
    }
    out = blankAll(out, PLACEHOLDER);
  }
  if (!HAS_MASKABLE.test(out)) return out;
  return out.replace(CHUNK, (chunk, start: number) => {
    if (chunk.includes("_")) return isKept(termKey(chunk), keep) ? chunk : " ".repeat(chunk.length);
    const hasDash = chunk.includes("-");
    const hasDot = chunk.includes(".");
    if (!hasDash && !hasDot) {
      return CAMEL.test(chunk) && !isKept(termKey(chunk), keep) ? " ".repeat(chunk.length) : chunk;
    }
    if (hasDash) {
      const end = start + chunk.length;
      const slugLike =
        SLUG.test(chunk) &&
        (chunk.split("-").length >= 3 ||
          PATH_EDGE.test(text[start - 1] ?? "") ||
          PATH_EDGE.test(text[end] ?? ""));
      if (slugLike) return isKept(termKey(chunk), keep) ? chunk : " ".repeat(chunk.length);
    }
    if (!CAMEL.test(chunk)) return chunk;
    return chunk
      .split(/([-.])/)
      .map((part) =>
        CAMEL.test(part) && !isKept(termKey(part), keep) ? " ".repeat(part.length) : part,
      )
      .join("");
  });
}

const LETTER = /\p{L}/u;

/**
 * The words of `text` with their offsets, after `mask`. A word right after an apostrophe that follows
 * a letter, such as the `s` of a possessive or the `t` of `don't`, never forms a token.
 */
export function tokenize(text: string, keep: WordSet = new Set()): Token[] {
  const masked = mask(text, keep);
  const tokens: Token[] = [];
  for (const match of masked.matchAll(TOKEN)) {
    const start = match.index;
    const prev = start > 0 ? text.charCodeAt(start - 1) : 0;
    if ((prev === 0x27 || prev === 0x2019) && LETTER.test(text[start - 2] ?? "")) continue;
    const word = match[0];
    const lower = word.toLowerCase();
    tokens.push({
      word,
      key: lower.includes(".") ? lower.replaceAll(".", "") : lower,
      start,
      end: start + word.length,
    });
  }
  return tokens;
}

/** A string with no spaces, all in lowercase, shaped like a key, slug, path or single code word. */
const LOWER_SHAPE = /^[\p{Ll}\p{N}_\-./:#@~]+$/u;
/** A camelCase name, such as a column id. Capitalised words and hyphenated labels don't match. */
const CAMEL_SHAPE = /^\p{Ll}[\p{Ll}\p{N}]*\p{Lu}[\p{L}\p{N}_\-./:]*$/u;
/** A dotted path of names that each start in lowercase, such as the i18n key `alarm.activeAlarms`. */
const PATH_SHAPE = /^\p{Ll}[\p{L}\p{N}_$-]*(?:\.[\p{Ll}\p{N}_$][\p{L}\p{N}_$-]*)+$/u;

/**
 * A line of JS source: a statement keyword, an object property, a member access called, indexed
 * or assigned, a line of brackets, or a line that opens a block or ends a statement. Sentences don't.
 */
const SOURCE_LINES = [
  /^(?:import\s*[{*'"]|import\s+[\w$]+\s*(?:,|from\s*['"])|export\s+(?:(?:default|const|let|function|class|async)\b|[{*]))/u,
  /^(?:const|let|var)\s+[\w${}[\],\s]+=/u,
  /^(?:if|for|while|switch)\s*\(/u,
  /^[\p{Ll}_$][\w$]*:\s*(?:.*,|'[^']*'|"[^"]*"|[\w$.]+)$/u,
  /^[\p{Ll}_$][\w$]*(?:\.[\w$]+)+(?:[([]|\s*=(?!=))/u,
  /^[\s()[\]{},;]+$/u,
  /(?:[{([;]|=>)$/u,
];

/** Whether every line of a text is a line of JS source, as in a module a template writes to disk. */
function isSource(text: string): boolean {
  const lines = text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    lines.length > 0 && lines.every((line) => SOURCE_LINES.some((pattern) => pattern.test(line)))
  );
}

/** Whether a JS string, attribute or prop value is shaped like code, so it is skipped (decision 7). */
export function isCodeShape(text: string): boolean {
  return (
    LOWER_SHAPE.test(text) || CAMEL_SHAPE.test(text) || PATH_SHAPE.test(text) || isSource(text)
  );
}
