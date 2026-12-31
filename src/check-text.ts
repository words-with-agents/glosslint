// Checks one file's text the way `glosslint check` does, without a file system, so a browser can run it too.
import { type ComarkProp, LINK_TARGET, maskComark } from "./comark.ts";
import { caseModeOf, classify } from "./kind.ts";
import type { CliFinding, Finding, Matcher, Term, TermSummary, TextKind } from "./types.ts";

/** Blanks a span with spaces, keeping line breaks, so every offset and line stays where it was. */
function blank(text: string): string {
  if (!text.includes("\n")) {
    const cr = text.indexOf("\r");
    if (cr === -1) return " ".repeat(text.length);
    if (cr === text.length - 1) return `${" ".repeat(text.length - 1)}\r`;
  }
  return text.replace(/[^\n\r]/g, " ");
}

function startsWithAsciiLetter(line: string): boolean {
  if (line.length === 0) return false;
  const code = line.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

const FRONTMATTER = /^(?:---|\+\+\+)\r?\n[\s\S]*?\r?\n(?:---|\+\+\+|\.\.\.)[ \t]*(?:\r?\n|$)/;
// A fence may sit in a list item or a blockquote: `- ```ts`, `> ~~~`.
const QUOTE_PREFIX = /^(?:[ \t]*>)*[ \t]*/;
const CONTAINER_MARKER = /^(?:(?:[-*+]|\d{1,9}[.)])[ \t]+|>[ \t]*)/;
const FENCE = /^(`{3,}|~{3,})([^\n]*)$/;
const HTML_COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
/** `<!-- glosslint-ignore -->`, with an optional reason after a space or colon. */
const IGNORE = /<!--\s*glosslint-ignore(?:[\s:][\s\S]*?)?-->/;
// Only an odd number of backslashes escapes an opening backtick. Inside code they are literal.
// A code span never crosses a blank line, written with LF or CRLF.
const INLINE_CODE =
  /(?<!\\)(?:\\\\)*\\`|(?<!`)(`+)(?!`)(?:(?!\r?\n[ \t]*\r?\n)[\s\S])*?[^`]\1(?!`)/g;
const LINK_REFERENCE = /(?<=\])\[[^\]\n]*\]/g;
const REFERENCE_DEFINITION = /^ {0,3}\[[^\]\n]+\]:[ \t]*\S.*$/gm;
const AUTOLINK = /<(?:[a-z][a-z\d+.-]*:[^\s<>]*|[^\s<>@]+@[^\s<>]+)>/gi;
const TAG = /<\/?[A-Za-z][^<>]*>/g;
const LINE_PREFIX =
  /^( {0,3}(?:>[ \t]?)*)(#{1,6}(?=[ \t]|\r?$)|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t]))?([ \t]+\[[ xX]\](?=[ \t]))?/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|\r?$)/;
const THEMATIC_BREAK = /^([*_-])(?:[ \t]*\1){2,}[ \t]*\r?$/;
const LIST_ITEM = /^ {0,3}(?:>[ \t]?)*(?:[-*+]|\d{1,9}[.)])[ \t]/;

/**
 * Blanks what is not prose in Markdown, keeping every offset: frontmatter, fenced code, HTML
 * comments and tags, inline code, link targets and references, and the markers of headings, lists
 * and quotes. In MDX, `import` and `export` lines too; in other Markdown, Comark component markup.
 */
export function maskMarkdown(text: string, options: { mdx?: boolean } = {}): string {
  return maskMarkdownParts(text, options).masked;
}

/**
 * The lines `<!-- glosslint-ignore -->` comments skip, 0-based: a comment alone on its line skips the
 * next line with text, such as a heading kept for its anchor, and one beside text skips its own line.
 * `lines` has its fenced code blanked, so a comment inside a code block skips nothing.
 */
function ignoredLines(lines: readonly string[]): Set<number> {
  const ignored = new Set<number>();
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    if (!line.includes("glosslint-ignore")) continue;
    const comment = IGNORE.exec(line);
    if (!comment) continue;
    if (line.replace(comment[0], "").trim() !== "") {
      ignored.add(index);
      continue;
    }
    let next = index + 1;
    while (next < lines.length && lines[next]!.trim() === "") next++;
    if (next < lines.length) ignored.add(next);
  }
  return ignored;
}

// Markdown tabs advance to four-column stops. The optional space after ">"
// belongs to the quote marker, not to a nested list's indentation.
function quoteLevels(prefix: string): string[] {
  if (!prefix) return [""];
  let extra = 0;
  const expanded = prefix.replace(/\t/g, (_, offset: number) => {
    const width = 4 - ((offset + extra) % 4);
    extra += width - 1;
    return " ".repeat(width);
  });
  return expanded.split(/> ?/);
}

type MarkdownBlock = {
  // At each quote level, the content columns of the nested lists and any indented code.
  indents: number[][];
} & ({ kind: "fence"; marker: string } | { kind: "paragraph" | "indented" | "closed" });

function openBlock(prefix: string, parent?: MarkdownBlock, marker?: string): MarkdownBlock {
  const indents: number[][] = [];
  for (const [level, part] of quoteLevels(prefix).entries()) {
    const columns = parent?.indents[level]?.slice() ?? [];
    indents.push(columns);
    if (!columns.length && part.startsWith("    ")) {
      columns.push(4);
      return { kind: "indented", indents };
    }
    for (const item of part.matchAll(/\S+ +/g)) {
      // With five or more spaces, only the first belongs to the list marker.
      if (/ {5}$/.test(item[0])) {
        const start = item.index + item[0].trimEnd().length + 1;
        columns.push(start, start + 4);
        return { kind: "indented", indents };
      }
      columns.push(item.index + item[0].length);
    }
  }
  return marker ? { kind: "fence", marker, indents } : { kind: "paragraph", indents };
}

function continueBlock(
  block: MarkdownBlock,
  levels: string[],
  blankLine: boolean,
): MarkdownBlock | "lazy" | undefined {
  for (const [level, indents] of block.indents.entries()) {
    const width = levels[level]!.length;
    // A blank line can omit the final list indent, but still needs all quote markers.
    const last = level === levels.length - 1;
    const leftQuote = last && levels.length < block.indents.length;
    // The line after a closing marker can start code in the same list.
    const afterFence = block.kind === "closed" && level === block.indents.length - 1;
    if (blankLine && last) {
      if (leftQuote || block.kind === "paragraph")
        return { kind: "closed", indents: block.indents.slice(0, levels.length) };
      continue;
    }
    // Indented code cannot interrupt a paragraph, even when it omits a quote marker.
    const start = indents.at(-1) ?? 0;
    if (
      block.kind === "paragraph" &&
      width >= (indents.findLast((indent) => indent <= width) ?? 0) + 4
    )
      return "lazy";
    if (!leftQuote && !afterFence && width >= start) continue;
    // Leaving a quote or list ends its fence. Measure code from the remaining list.
    const parents = indents.filter((indent) => indent <= width);
    const code = (parents.at(-1) ?? 0) + 4;
    const indentsLeft = block.indents.slice(0, level);
    if (width >= code) return { kind: "indented", indents: [...indentsLeft, [...parents, code]] };
    if (parents.length || indentsLeft.some((columns) => columns.length))
      return { kind: "paragraph", indents: [...indentsLeft, parents] };
    return;
  }
  return block;
}

/** {@link maskMarkdown}, plus the Comark text props it blanked, which are checked on their own. */
function maskMarkdownParts(
  text: string,
  options: { mdx?: boolean },
): { masked: string; maskedLines: string[]; props: ComarkProp[]; ignored: Set<number> } {
  let out =
    text.startsWith("---") || text.startsWith("+++") ? text.replace(FRONTMATTER, blank) : text;
  const lines = out.split("\n");
  let block: MarkdownBlock | undefined;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    if (
      (block === undefined || block.kind === "paragraph") &&
      startsWithAsciiLetter(line) &&
      (!options.mdx || (!line.startsWith("import") && !line.startsWith("export")))
    ) {
      block ??= { kind: "paragraph", indents: [[]] };
      continue;
    }
    const quote = QUOTE_PREFIX.exec(line)![0];
    const rest = line.slice(quote.length);
    const levels = block ? quoteLevels(quote) : [];
    // A thematic break takes precedence over list markers, even inside another list.
    let content = rest;
    let lastMarker: string | undefined;
    while (content) {
      const item = CONTAINER_MARKER.exec(content)?.[0];
      if (!item) break;
      // Only scan a run of identical markers once.
      if (item[0] !== lastMarker && THEMATIC_BREAK.test(content)) break;
      lastMarker = item[0];
      content = content.slice(item.length);
    }
    const prefix = rest.slice(0, rest.length - content.length);
    const match = FENCE.exec(content);
    const marker = match?.[1];
    // A backtick fence's info string has no backtick: "```a```" is a code span.
    const opensFence = marker && !(marker[0] === "`" && match[2]!.includes("`"));
    const boundary = HEADING.test(content) || THEMATIC_BREAK.test(content);
    const container = !!prefix || quote.includes(">");
    const previous = block;
    const underline = block?.kind === "paragraph" && /^(?:-+|=+)\s*$/.test(rest);
    // A paragraph can continue without repeating the surrounding quote and list markers.
    const prose = !container && !opensFence && !underline && !boundary && rest.trim();
    if (block && !(block.kind === "paragraph" && prose)) {
      const next = continueBlock(block, levels, !rest.trim());
      if (next === "lazy") continue;
      block = next;
    }
    if (block?.kind === "indented" || block?.kind === "fence") {
      const listIndent = block.indents.at(-1)!.at(-1);
      if (
        block.kind === "fence" &&
        marker &&
        !prefix &&
        levels.length === block.indents.length &&
        levels.at(-1)!.length < (listIndent ?? 0) + 4 &&
        marker[0] === block.marker[0] &&
        marker.length >= block.marker.length &&
        match[2]!.trim() === ""
      )
        block = { kind: "closed", indents: block.indents };
      lines[index] = blank(line);
    } else if (opensFence) {
      // A list marker can introduce more quotes, as in "- > ~~~".
      block = openBlock(quote + prefix, block, marker);
      lines[index] = blank(line);
    } else if (underline && block && block === previous && levels.length === block.indents.length) {
      // A setext underline ends the paragraph without starting another list item.
      block = { kind: "closed", indents: block.indents };
    } else if (block && !container && boundary) {
      block = { kind: "closed", indents: block.indents };
    } else if (options.mdx && /^(?:import|export)\s/.test(line)) {
      lines[index] = blank(line);
    } else if (container || (!block && (prose || boundary))) {
      // Track top-level paragraphs too, so indentation cannot interrupt their prose.
      block = openBlock(quote + prefix, block);
      if (block.kind === "indented") lines[index] = blank(line);
      else if (boundary || !content.trim()) block = { kind: "closed", indents: block.indents };
    }
  }
  const ignored = ignoredLines(lines);
  out = lines.join("\n");
  if (out.includes("<!--")) out = out.replace(HTML_COMMENT, blank);
  if (out.includes("`")) out = out.replace(INLINE_CODE, blank);
  // MDX reads `{...}` as code and has no Comark syntax.
  let props: ComarkProp[] = [];
  if (!options.mdx && (out.includes(":") || out.includes("{"))) {
    const comark = maskComark(out.split("\n"), blank);
    out = comark.lines.join("\n");
    props = comark.props;
  }
  if (out.includes("]:")) out = out.replace(REFERENCE_DEFINITION, blank);
  if (out.includes("](")) out = out.replace(LINK_TARGET, blank);
  if (out.includes("][")) out = out.replace(LINK_REFERENCE, blank);
  if (out.includes("<")) {
    out = out.replace(AUTOLINK, blank);
    out = out.replace(TAG, blank);
  }
  const maskedLines = out.split("\n");
  for (let i = 0; i < maskedLines.length; i++) {
    const line = maskedLines[i]!;
    if (startsWithAsciiLetter(line)) continue;
    let masked = line.replace(LINE_PREFIX, blank);
    if (line.includes("#") && HEADING.test(line))
      masked = masked.replace(/[ \t]#+[ \t]*(?=\r?$)/, blank);
    maskedLines[i] = masked;
  }
  const masked = maskedLines.join("\n");
  return { masked, maskedLines, props, ignored };
}

// Spaces after an optional pipe belong to that pipe: two `\s*` in a row take quadratic time on the
// long run of spaces a masked HTML tag leaves.
const TABLE_DELIMITER = /^\s*(?:\|\s*)?:?-+:?\s*(?:\|\s*:?-+:?\s*)*(?:\|\s*)?$/;

interface Block {
  start: number;
  end: number;
  kind: TextKind;
  /** Whether only the text's shape decided `kind`, so a `context` term's fix there needs a person. */
  guessed?: boolean;
  /** The text to check, when it isn't the masked text at these offsets, as for a Comark prop. */
  text?: string;
}

/** Splits text into the pieces checked one at a time: headings, table cells, list items and paragraphs. */
function blocks(original: string, lines: readonly string[], markdown: boolean): Block[] {
  const found: Block[] = [];
  let current: Block | undefined;
  const flush = () => {
    if (current) found.push(current);
    current = undefined;
  };
  let start = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const end = start + line.length;
    const source = original.slice(start, end);
    if (line.trim() === "") flush();
    else if (markdown && HEADING.test(source)) {
      flush();
      found.push({ start, end, kind: "label" });
    } else if (markdown && source.trimStart().startsWith("|")) {
      flush();
      // A row right above the `| --- |` delimiter row is the table's header.
      const header = TABLE_DELIMITER.test(lines[index + 1] ?? "");
      let cellStart = start;
      for (const cell of line.split("|")) {
        if (cell.trim() !== "") {
          const { kind, guessed } = header
            ? { kind: "header" as const, guessed: false }
            : classify({ text: cell });
          found.push({ start: cellStart, end: cellStart + cell.length, kind, guessed });
        }
        cellStart += cell.length + 1;
      }
    } else if (markdown && LIST_ITEM.test(source)) {
      flush();
      current = { start, end, kind: "sentence" };
    } else if (current) current.end = end;
    else current = { start, end, kind: "sentence" };
    start = end + 1;
  }
  flush();
  return found;
}

function summarize(term: Term): TermSummary {
  return {
    term: term.term,
    ...(term.description ? { description: term.description } : {}),
    ...(term.nuance ? { nuance: term.nuance } : {}),
  };
}

/** A finding at its offsets in the file, and whether `--fix` may apply it unasked. */
interface Placed {
  finding: CliFinding;
  autofix: boolean;
}

/** Every finding of one file's text, in file order. Markdown is masked first. */
function scan(
  matcher: Matcher,
  text: string,
  file: string,
  options: { markdown?: boolean; mdx?: boolean },
): Placed[] {
  const markdown = options.markdown ?? false;
  const { masked, maskedLines, props, ignored } = markdown
    ? maskMarkdownParts(text, { mdx: options.mdx ?? false })
    : { masked: text, maskedLines: text.split("\n"), props: [], ignored: new Set<number>() };
  const lineStarts = [0];
  for (let index = text.indexOf("\n"); index !== -1; index = text.indexOf("\n", index + 1))
    lineStarts.push(index + 1);
  const lineOf = (offset: number): number => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (lineStarts[mid]! <= offset) low = mid;
      else high = mid - 1;
    }
    return low;
  };
  const lineEnd = (line: number): number => (lineStarts[line + 1] ?? text.length + 1) - 1;
  const placed: Placed[] = [];
  const all: Block[] = [
    ...blocks(text, maskedLines, markdown),
    ...props.map((prop) => ({
      start: prop.start,
      end: prop.end,
      ...classify({ text: prop.text, name: prop.name, shown: true }),
      text: prop.text,
    })),
  ].sort((a, b) => a.start - b.start);
  for (const block of all) {
    const read = block.text ?? masked.slice(block.start, block.end);
    for (const finding of matcher.check(read, block.kind)) {
      const start = block.start + finding.start;
      const end = block.start + finding.end;
      const line = lineOf(start);
      if (ignored.has(line)) continue;
      const lineStart = lineStarts[line]!;
      placed.push({
        finding: toCliFinding(finding, {
          file,
          text,
          start,
          end,
          line,
          lineStart,
          lineEnd: lineEnd(lineOf(end)),
        }),
        // As in ESLint: where only the text's shape decided its kind, a `context` term's fix may be wrong.
        autofix:
          finding.fix?.kind === "autofix" &&
          finding.fix.replace !== finding.text &&
          text.slice(start, end) === finding.text &&
          !(block.guessed && caseModeOf(finding.term) === "context"),
      });
    }
  }
  // A prop's findings can fall between two findings of the prose around it.
  return placed.sort((a, b) => a.finding.start - b.finding.start);
}

/** Checks one file's text. Markdown is masked first, so code and link targets are never reported. */
export function checkFileText(
  matcher: Matcher,
  text: string,
  file: string,
  options: { markdown?: boolean; mdx?: boolean } = {},
): CliFinding[] {
  return scan(matcher, text, file, options).map((placed) => placed.finding);
}

/** As ESLint does, a fix can make another, so fixing repeats until nothing changes, at most this often. */
const FIX_PASSES = 10;

/**
 * Applies every autofix `checkFileText` would report, never two that overlap, and repeats on the
 * result so a second run changes nothing. Suggestions, such as an avoid word's, are left for a person.
 */
export function fixFileText(
  matcher: Matcher,
  text: string,
  file: string,
  options: { markdown?: boolean; mdx?: boolean } = {},
): { text: string; fixed: number; findings: CliFinding[] } {
  let fixed = 0;
  for (let pass = 0; pass < FIX_PASSES; pass++) {
    const placed = scan(matcher, text, file, options);
    const edits: CliFinding[] = [];
    for (const { finding, autofix } of placed)
      if (autofix && finding.start >= (edits.at(-1)?.end ?? 0)) edits.push(finding);
    if (edits.length === 0) return { text, fixed, findings: placed.map(({ finding }) => finding) };
    let out = "";
    let at = 0;
    for (const edit of edits) {
      out += text.slice(at, edit.start) + edit.fix!.replace;
      at = edit.end;
    }
    text = out + text.slice(at);
    fixed += edits.length;
  }
  return { text, fixed, findings: checkFileText(matcher, text, file, options) };
}

/** How much of the line `fix.result` keeps on each side: a minified line repeated per finding runs out of memory. */
const FRAGMENT_SIDE = 80;

/** The line as it reads once fixed, cut between words to what is around the fix, with `…` at each cut. */
function fixedFragment(
  replace: string,
  at: { text: string; start: number; end: number; lineStart: number; lineEnd: number },
): string {
  const from = Math.max(at.lineStart, at.start - FRAGMENT_SIDE);
  const to = Math.min(at.lineEnd, at.end + FRAGMENT_SIDE);
  let before = at.text.slice(from, at.start);
  let after = at.text.slice(at.end, to);
  // With no space to cut at, the cut may still not split a surrogate pair.
  if (from > at.lineStart) before = `…${before.replace(/^\S*\s+|^[\uDC00-\uDFFF]/, "")}`;
  if (to < at.lineEnd) after = `${after.replace(/\s+\S*$|[\uD800-\uDBFF]$/, "")}…`;
  return (before + replace + after).replace(/\s+/g, " ").trim();
}

function toCliFinding(
  finding: Finding,
  at: {
    file: string;
    text: string;
    start: number;
    end: number;
    line: number;
    lineStart: number;
    lineEnd: number;
  },
): CliFinding {
  const { fix, term, start: _start, end: _end, ...rest } = finding;
  const result = fix ? fixedFragment(fix.replace, at) : undefined;
  return {
    code: rest.code,
    file: at.file,
    line: at.line + 1,
    column: at.start - at.lineStart + 1,
    start: at.start,
    end: at.end,
    text: at.text.slice(at.start, at.end),
    message: rest.message,
    ...(rest.why ? { why: rest.why } : {}),
    ...(fix && result !== undefined ? { fix: { ...fix, result } } : {}),
    term: summarize(term),
    ...(rest.see ? { see: rest.see } : {}),
  };
}
