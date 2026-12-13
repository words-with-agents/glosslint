import type { Avoid, Corpus, Finding, Matcher, Term } from "./types.ts";

import { applyStyle, caseStyle } from "./matcher/forms.ts";
import { check } from "./matcher.ts";

export const entryFields = [
  { key: "description", label: "What" },
  { key: "nuance", label: "How" },
  { key: "why", label: "Why" },
] as const;

export const avoidsOf = (term: Term): Avoid[] =>
  (term.avoid ?? []).map((avoid) => (typeof avoid === "string" ? { word: avoid } : avoid));

/** Resolve examples against the whole glossary before passing a single term to the viewer. */
export function badExamples(term: Term, matcher?: Matcher) {
  return (term.examples?.bad ?? []).map((text) => {
    const findings = matcher
      ? check(matcher, text, "sentence").filter((finding) => finding.term.term === term.term)
      : [];
    return splitAt(text, findings);
  });
}

/** `text` cut at the findings, so a template can underline the reported parts. */
function splitAt(text: string, findings: Finding[]): { text: string; fix?: string }[] {
  const parts: { text: string; fix?: string }[] = [];
  let at = 0;
  for (const finding of [...findings].sort((a, b) => a.start - b.start)) {
    if (finding.start < at) continue;
    if (finding.start > at) parts.push({ text: text.slice(at, finding.start) });
    parts.push({ text: text.slice(finding.start, finding.end), fix: finding.fix?.replace ?? "" });
    at = finding.end;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

/**
 * How a term that changes by place is written in labels, headers and sentences, from its own and the file's Casing.
 * Places with the same form share a part: `[{ form: "Ride history", places: ["labels", "headers"] }, …]`.
 */
export function casingOf(
  term: Term,
  corpus: Pick<Corpus, "casing"> | undefined,
): { form: string; places: string[] }[] {
  if ((term.case ?? (term.casing ? "context" : undefined)) !== "context") return [];
  const forms = new Map<string, string[]>();
  for (const kind of ["label", "header", "sentence"] as const) {
    const form = applyStyle(caseStyle(term, corpus?.casing, kind), term.term, kind !== "sentence");
    forms.set(form, [...(forms.get(form) ?? []), `${kind}s`]);
  }
  return [...forms].map(([form, places]) => ({ form, places }));
}
