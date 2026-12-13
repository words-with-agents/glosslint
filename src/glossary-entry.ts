import type { Avoid, Term } from "./types.ts";

export const entryFields = [
  { key: "description", label: "What" },
  { key: "nuance", label: "How" },
  { key: "why", label: "Why" },
] as const;

export const avoidsOf = (term: Term): Avoid[] =>
  (term.avoid ?? []).map((avoid) => (typeof avoid === "string" ? { word: avoid } : avoid));
