import type { badExamples, casingOf } from "../glossary-entry.ts";
import type { Term } from "../types.ts";

export interface TermReport {
  id: string;
  term: Term;
  bad: ReturnType<typeof badExamples>;
  casing: ReturnType<typeof casingOf>;
  count: number;
  findings: string;
}
