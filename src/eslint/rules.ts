import { existsSync, realpathSync } from "node:fs";
import { relative, resolve } from "node:path";
import type { Rule } from "eslint";
import { quoteList } from "../corpus.ts";
import { caseModeOf } from "../kind.ts";
import { createMatcher } from "../matcher.ts";
import { isInside, toPosix } from "../posix.ts";
import type { Corpus, Finding, FindingCode, KindOf, Matcher, Term } from "../types.ts";
import { matchKey, splitWords } from "../words.ts";
import { newlineMap } from "./offsets.ts";
import {
  isNode,
  type Node,
  nodeAt,
  nodesAt,
  place,
  resolveSiteMap,
  type Site,
  stringAt,
  stringListener,
} from "./sites.ts";

/** What the rules need besides the corpus. */
interface RuleSettings {
  /** Callees whose first argument is skipped, besides `t`, `$t`, `te` and `tm`. */
  ignoreCallees: readonly string[];
  /** Whether `identifier` reports avoid words too. */
  identifierAvoid: boolean;
  /** Decides a string's kind before glosslint's own `kindOf`. */
  kindOf?: KindOf;
}

export type RuleName = "term" | "avoid" | "comment" | "identifier" | "only-in";

/** The corpus and settings a rule uses on one file. */
export interface Binding {
  corpus: Corpus;
  settings: RuleSettings;
}

/**
 * Gives the rules their corpus and settings when they start on a file. ESLint binds them once, when the
 * config is built; Oxlint has no config hook, so its binding reads the glossary from the first file's context.
 */
export type Bind = (context: Rule.RuleContext) => Binding;

const matchers = new WeakMap<Corpus, Matcher>();
const identifierMatchers = new WeakMap<Corpus, Matcher>();

/** One matcher per corpus, and a second one per corpus for identifiers when avoid words count there. */
function matcherFor(corpus: Corpus, identifierAvoid = false): Matcher {
  const cache = identifierAvoid ? identifierMatchers : matchers;
  let matcher = cache.get(corpus);
  if (!matcher) {
    matcher = createMatcher(corpus, { identifierAvoid });
    cache.set(corpus, matcher);
  }
  return matcher;
}

const messages: Record<FindingCode | "suggest", string> = {
  GLOSSLINT_TERM: "{{message}}",
  GLOSSLINT_AVOID: "{{message}}",
  GLOSSLINT_CASE: "{{message}}",
  suggest: 'Change to "{{replace}}".',
};

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

function docs(description: string): Rule.RuleMetaData["docs"] {
  return { description, url: "https://glosslint.wordswithagents.com/integrations/eslint" };
}

/**
 * Reports findings of a site, with an autofix for TERM and CASE and a suggestion for AVOID. Where only the
 * text's shape decided its kind, a `context` term's fix is a suggestion too, since the guess may be wrong.
 */
function report(
  context: Rule.RuleContext,
  site: Site,
  findings: readonly Finding[],
  codes: ReadonlySet<FindingCode>,
): void {
  const wanted = findings.filter((finding) => codes.has(finding.code));
  if (wanted.length === 0) return;
  const { sourceCode } = context;
  const placed = place(site, sourceCode.text, wanted);
  for (const [index, finding] of wanted.entries()) {
    const { range, fixable } = placed[index]!;
    const loc = {
      start: sourceCode.getLocFromIndex(range[0]),
      end: sourceCode.getLocFromIndex(range[1]),
    };
    const replace = finding.fix?.replace;
    const fix =
      fixable && replace !== undefined
        ? (fixer: Rule.RuleFixer) => fixer.replaceTextRange(range, replace)
        : undefined;
    const base = { loc, messageId: finding.code, data: { message: oneLine(finding.message) } };
    const auto =
      finding.fix?.kind === "autofix" && !(site.guessed && caseModeOf(finding.term) === "context");
    if (auto) context.report({ ...base, fix: fix ?? null });
    else
      context.report({
        ...base,
        suggest: fix ? [{ messageId: "suggest", data: { replace: replace! }, fix }] : [],
      });
  }
}

const STRING_CODES = new Set<FindingCode>(["GLOSSLINT_TERM", "GLOSSLINT_CASE"]);
const AVOID_CODES = new Set<FindingCode>(["GLOSSLINT_AVOID"]);
const ALL_CODES = new Set<FindingCode>(["GLOSSLINT_TERM", "GLOSSLINT_AVOID", "GLOSSLINT_CASE"]);

interface CheckedSite {
  site: Site;
  findings: readonly Finding[];
}

interface FileCheckCache {
  corpus: Corpus;
  settings: RuleSettings;
  nodes: Map<Node, readonly CheckedSite[]>;
}

const EMPTY_CHECKS: readonly CheckedSite[] = [];

// Oxlint normalizes settings separately for each rule. Only these options affect string sites.
function sameStringSettings(a: RuleSettings, b: RuleSettings): boolean {
  return (
    a.kindOf === b.kindOf &&
    (a.ignoreCallees === b.ignoreCallees ||
      (a.ignoreCallees.length === b.ignoreCallees.length &&
        a.ignoreCallees.every((name, index) => name === b.ignoreCallees[index])))
  );
}

function stringRule(
  bind: Bind,
  codes: ReadonlySet<FindingCode>,
  meta: Rule.RuleMetaData,
  fileCaches: WeakMap<object, FileCheckCache>,
): Rule.RuleModule {
  return {
    meta: { schema: [], messages, ...meta },
    create(context) {
      const { corpus, settings } = bind(context);
      const matcher = matcherFor(corpus);
      let entry = fileCaches.get(context.sourceCode);
      if (!entry || entry.corpus !== corpus || !sameStringSettings(entry.settings, settings)) {
        entry = { corpus, settings, nodes: new Map() };
        fileCaches.set(context.sourceCode, entry);
      }
      const cache = entry.nodes;
      return stringListener(
        context,
        settings.ignoreCallees,
        settings.kindOf,
        () => {},
        undefined,
        (node, build) => {
          let checked = cache.get(node);
          if (checked === undefined) {
            const built = build();
            let hits: CheckedSite[] | undefined;
            if (built) {
              if (Array.isArray(built)) {
                for (const site of built) {
                  const findings = matcher.check(site.text, site.kind);
                  if (findings.length > 0) (hits ??= []).push({ site, findings });
                }
              } else {
                const findings = matcher.check(built.text, built.kind);
                if (findings.length > 0) hits = [{ site: built, findings }];
              }
            }
            checked = hits ?? EMPTY_CHECKS;
            cache.set(node, checked);
          }
          for (const item of checked) report(context, item.site, item.findings, codes);
        },
      );
    },
  };
}

/** Comments that configure a tool rather than say something. */
const DIRECTIVE =
  /^\s*(?:eslint|global|globals|exported|jshint|istanbul|c8|v8|prettier-ignore|oxlint|biome|@ts-|ts-|#?(?:end)?region\b|\/\s*<reference)/;

function commentRule(bind: Bind): Rule.RuleModule {
  return {
    meta: {
      type: "suggestion",
      docs: docs("Check comments against the corpus: spellings, avoid words and exact casing."),
      fixable: "code",
      hasSuggestions: true,
      schema: [],
      messages,
    },
    create(context) {
      const matcher = matcherFor(bind(context).corpus);
      const { sourceCode } = context;
      const source = sourceCode.text;
      const check = (comment: {
        value: string;
        range?: [number, number] | undefined;
        type: string;
      }) => {
        if (!comment.range || DIRECTIVE.test(comment.value)) return;
        const text = comment.value;
        const findings = matcher.check(text, "comment");
        if (findings.length === 0) return;
        const raw = source.slice(...comment.range);
        const exact = raw.includes(text);
        // vue-eslint-parser gives a comment's line breaks as LF, whatever the file has.
        const cooked = exact ? raw : raw.replace(/\r\n?/g, "\n");
        const start = cooked.indexOf(text);
        if (start === -1) return;
        const site: Site = {
          text,
          kind: "comment",
          guessed: false,
          base: comment.range[0] + (exact ? start : 0),
          map: exact ? "identity" : () => newlineMap(raw, cooked)?.slice(start),
          within: comment.range,
          safe: (replace) =>
            comment.type === "Line" || comment.type === "YAMLComment"
              ? !/[\r\n]/.test(replace)
              : !replace.includes("*/") && !replace.includes("-->"),
        };
        report(context, site, findings, ALL_CODES);
      };
      return {
        Program() {
          for (const comment of sourceCode.getAllComments()) check(comment);
          // vue-eslint-parser puts the template's comments on `templateBody`, which ESTree's Program lacks.
          const { ast } = sourceCode;
          const template =
            "templateBody" in ast && isNode(ast.templateBody) ? ast.templateBody : undefined;
          for (const comment of template ? nodesAt(template, "comments") : []) {
            const value = stringAt(comment, "value");
            if (value !== undefined) check({ value, range: comment.range, type: comment.type });
          }
        },
      };
    },
  };
}

/** The identifiers a declaration introduces: variables, functions, params, classes and properties. */
function declaredNames(node: Node): Node[] {
  const names: Node[] = [];
  const binding = (target: Node | undefined) => {
    if (!target) return;
    if (target.type === "Identifier") names.push(target);
    else if (target.type === "AssignmentPattern") binding(nodeAt(target, "left"));
    else if (target.type === "RestElement") binding(nodeAt(target, "argument"));
    else if (target.type === "TSParameterProperty") binding(nodeAt(target, "parameter"));
    else if (target.type === "ArrayPattern")
      for (const element of nodesAt(target, "elements")) binding(element);
    else if (target.type === "ObjectPattern")
      for (const property of nodesAt(target, "properties")) {
        if (property.type === "RestElement") binding(property);
        // `{ apiField }` keeps a name it was given; only an alias is the writer's own name.
        else if (!property.shorthand) binding(nodeAt(property, "value"));
      }
  };
  const key = nodeAt(node, "key");
  switch (node.type) {
    case "VariableDeclarator":
      binding(nodeAt(node, "id"));
      break;
    case "FunctionDeclaration":
    case "FunctionExpression":
    case "ArrowFunctionExpression":
      binding(nodeAt(node, "id"));
      for (const param of nodesAt(node, "params")) binding(param);
      break;
    case "ClassDeclaration":
    case "ClassExpression":
      binding(nodeAt(node, "id"));
      break;
    case "Property":
      if (node.parent?.type === "ObjectExpression" && !node.computed && !node.shorthand)
        if (key?.type === "Identifier") names.push(key);
      break;
    case "PropertyDefinition":
    case "MethodDefinition":
    case "AccessorProperty":
      if (!node.computed && node.kind !== "constructor")
        if (key?.type === "Identifier" || key?.type === "PrivateIdentifier") names.push(key);
      break;
  }
  return names;
}

function identifierRule(bind: Bind): Rule.RuleModule {
  return {
    meta: {
      type: "suggestion",
      docs: docs("Check how declared names split into words. Suggests a rename, never fixes."),
      schema: [],
      messages,
    },
    create(context) {
      const { corpus, settings } = bind(context);
      const matcher = matcherFor(corpus, settings.identifierAvoid);
      const { sourceCode } = context;
      const seen = new Set<Node>();
      const check = (node: unknown) => {
        if (!isNode(node)) return;
        for (const id of declaredNames(node)) {
          const name = stringAt(id, "name");
          if (seen.has(id) || name === undefined) continue;
          seen.add(id);
          // A name written with escapes, such as `re\u0043hargePoint`, has no offsets to report at.
          const start = id.range[0] + (id.type === "PrivateIdentifier" ? 1 : 0);
          if (!sourceCode.text.startsWith(name, start)) continue;
          // A one-word term says nothing about how a name splits: `allowList` is fine for "allowlist".
          const findings = matcher
            .check(name, "identifier")
            .filter(
              (finding) =>
                finding.code !== "GLOSSLINT_TERM" || splitWords(finding.term.term).length > 1,
            );
          for (const finding of findings)
            context.report({
              loc: {
                start: sourceCode.getLocFromIndex(start + finding.start),
                end: sourceCode.getLocFromIndex(start + finding.end),
              },
              messageId: finding.code,
              data: { message: oneLine(finding.message) },
            });
        }
      };
      return {
        VariableDeclarator: check,
        FunctionDeclaration: check,
        FunctionExpression: check,
        ArrowFunctionExpression: check,
        ClassDeclaration: check,
        ClassExpression: check,
        Property: check,
        PropertyDefinition: check,
        MethodDefinition: check,
        AccessorProperty: check,
      };
    },
  };
}

const owned = new WeakMap<Corpus, Map<string, Term>>();

/** The terms with `onlyIn`, indexed for whole-string comparison. */
function ownedTerms(corpus: Corpus): Map<string, Term> {
  let terms = owned.get(corpus);
  if (!terms) {
    terms = new Map(
      corpus.terms.filter((term) => term.onlyIn?.length).map((term) => [matchKey(term.term), term]),
    );
    owned.set(corpus, terms);
  }
  return terms;
}

function onlyInRule(bind: Bind): Rule.RuleModule {
  return {
    meta: {
      type: "suggestion",
      docs: docs("Report a term written as a whole string outside the files its `Only in` lists."),
      schema: [],
      messages: { GLOSSLINT_ONLY_IN: "{{message}}" },
    },
    create(context) {
      const { corpus, settings } = bind(context);
      const terms = ownedTerms(corpus);
      const { sourceCode, cwd, physicalFilename } = context;
      // Text from stdin has a name such as `<input>`, which is in no folder.
      if (terms.size === 0 || /^<.*>$/.test(physicalFilename)) return {};
      const file = resolve(cwd, physicalFilename);
      // Editors can lint a named buffer before the file has been saved.
      const allowed = (path: string) =>
        isInside(path, file) ||
        (existsSync(file) && existsSync(path) && isInside(realpathSync(path), realpathSync(file)));
      const shown = (path: string) => toPosix(relative(cwd, path) || ".");
      return stringListener(
        context,
        settings.ignoreCallees,
        settings.kindOf,
        (site) => {
          if (site.fragment) return;
          const term = terms.get(matchKey(site.text));
          const places = term?.onlyIn;
          if (!term || !places || places.some((place) => allowed(place.path))) return;
          const map = resolveSiteMap(site);
          const range =
            map === "identity"
              ? [site.base, site.base + site.text.length]
              : map
                ? [site.base + map[0]!, site.base + map[site.text.length]!]
                : site.within;
          const reasons = places.flatMap((place) => place.why ?? []);
          const fix = reasons.length
            ? reasons.join(" ")
            : "Read it from there, or add this file to the term's Only in.";
          context.report({
            loc: {
              start: sourceCode.getLocFromIndex(range[0]!),
              end: sourceCode.getLocFromIndex(range[1]!),
            },
            messageId: "GLOSSLINT_ONLY_IN",
            data: {
              message: `"${term.term}" is only written in ${quoteList(places.map((place) => shown(place.path)))}. ${oneLine(fix)}`,
            },
          });
        },
        (text) => {
          const key = matchKey(text);
          const term = terms.get(key);
          return term !== undefined && term.term.toLowerCase() !== key;
        },
      );
    },
  };
}

/** The five rules, with the corpus and settings `bind` gives them on each file. */
export function createRules(bind: Bind): Record<RuleName, Rule.RuleModule> {
  const fileCaches = new WeakMap<object, FileCheckCache>();
  return {
    term: stringRule(
      bind,
      STRING_CODES,
      {
        type: "suggestion",
        docs: docs("Spell terms as the corpus does, with the casing it asks for."),
        fixable: "code",
        hasSuggestions: true,
      },
      fileCaches,
    ),
    avoid: stringRule(
      bind,
      AVOID_CODES,
      {
        type: "suggestion",
        docs: docs("Report words the corpus says to avoid, and suggest the term."),
        hasSuggestions: true,
      },
      fileCaches,
    ),
    comment: commentRule(bind),
    identifier: identifierRule(bind),
    "only-in": onlyInRule(bind),
  };
}
