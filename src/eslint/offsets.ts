/**
 * Maps from a string's cooked value back to its source text. Each map has one entry per UTF-16 unit of
 * the cooked value plus one for its end, each an offset into the raw text (the source between the
 * quotes). A map is `undefined` when the raw text can't be read back exactly, and then no fix is offered.
 */

const JS_SIMPLE = new Map([
  ["n", "\n"],
  ["t", "\t"],
  ["r", "\r"],
  ["b", "\b"],
  ["f", "\f"],
  ["v", "\v"],
  ["0", "\0"],
]);

const YAML_SIMPLE = new Map([
  ...JS_SIMPLE,
  ["a", "\x07"],
  ["\t", "\t"],
  ["e", "\x1b"],
  [" ", " "],
  ['"', '"'],
  ["/", "/"],
  ["\\", "\\"],
  ["N", "\u0085"],
  ["_", "\u00a0"],
  ["L", "\u2028"],
  ["P", "\u2029"],
]);

const HEX = new Map([
  ["x", 2],
  ["u", 4],
  ["U", 8],
]);

/** What an escape at an offset reads as: its cooked text and its raw length, or `undefined` when unreadable. */
type Escape = (raw: string, at: number) => readonly [text: string, length: number] | undefined;

/**
 * Walks the raw text, copying each character and reading each one that starts with `marker` through
 * `escape`, and returns the map when the result is the cooked value.
 */
function readBack(
  raw: string,
  cooked: string,
  marker: string,
  escape: Escape,
): number[] | undefined {
  const map: number[] = [];
  let out = "";
  for (let index = 0; index < raw.length;) {
    const read = raw[index] === marker ? escape(raw, index) : ([raw[index]!, 1] as const);
    if (!read) return undefined;
    const [text, length] = read;
    for (let unit = 0; unit < text.length; unit++) map.push(index);
    out += text;
    index += length;
  }
  map.push(raw.length);
  return out === cooked ? map : undefined;
}

/** The character of `size` hex digits after `prefix` characters, as an escape of that length. */
function hexEscape(raw: string, at: number, prefix: number, size: number) {
  const hex = raw.slice(at + prefix, at + prefix + size);
  if (!/^[\da-f]+$/i.test(hex) || hex.length !== size) return undefined;
  return [String.fromCodePoint(Number.parseInt(hex, 16)), prefix + size] as const;
}

const jsEscape: Escape = (raw, at) => {
  const next = raw[at + 1];
  if (next === undefined) return undefined;
  if (next === "\r" && raw[at + 2] === "\n") return ["", 3];
  if ("\n\r\u2028\u2029".includes(next)) return ["", 2];
  if (next === "x") return hexEscape(raw, at, 2, 2);
  if (next === "u" && raw[at + 2] !== "{") return hexEscape(raw, at, 2, 4);
  if (next === "u") {
    const close = raw.indexOf("}", at);
    const read = close === -1 ? undefined : hexEscape(raw, at, 3, close - at - 3);
    return read && [read[0], read[1] + 1];
  }
  // Legacy octal escapes are rare enough to give up on.
  if (/\d/.test(next) && (next !== "0" || /\d/.test(raw[at + 2] ?? ""))) return undefined;
  return [JS_SIMPLE.get(next) ?? next, 2];
};

const yamlEscape: Escape = (raw, at) => {
  const next = raw[at + 1] ?? "";
  const size = HEX.get(next);
  if (size) return hexEscape(raw, at, 2, size);
  const simple = YAML_SIMPLE.get(next);
  return simple === undefined ? undefined : [simple, 2];
};

/** Reads the escapes of a JS string literal or template quasi. */
export function jsMap(raw: string, cooked: string): number[] | undefined {
  return readBack(raw, cooked, "\\", jsEscape);
}

/** Reads text whose parser turned each CRLF or lone CR into LF, as vue-eslint-parser does. */
export function newlineMap(raw: string, cooked: string): number[] | undefined {
  return readBack(raw, cooked, "\r", (text, at) => ["\n", text[at + 1] === "\n" ? 2 : 1]);
}

/** Reads a single-quoted YAML scalar on one line, where `''` is a quote. */
export function yamlSingleMap(raw: string, cooked: string): number[] | undefined {
  if (/[\r\n]/.test(raw)) return undefined;
  return readBack(raw, cooked, "'", (text, at) => (text[at + 1] === "'" ? ["'", 2] : ["'", 1]));
}

/** Reads a double-quoted YAML scalar on one line, with its backslash escapes. */
export function yamlDoubleMap(raw: string, cooked: string): number[] | undefined {
  if (/[\r\n]/.test(raw)) return undefined;
  return readBack(raw, cooked, "\\", yamlEscape);
}
