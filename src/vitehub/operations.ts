import { defineOperation } from "@vite-hub/runtime/operations";
import * as v from "valibot";

import type { badExamples, casingOf } from "../glossary-entry.ts";
import type { Term } from "../types.ts";
import script from "../../vue/console.ts?raw";

export interface TermReport {
  id: string;
  term: Term;
  bad: ReturnType<typeof badExamples>;
  casing: ReturnType<typeof casingOf>;
  count: number;
  findings: string;
}

export default function operations(terms: TermReport[]) {
  return [
    defineOperation({
      name: "glosslint.list",
      kind: "read",
      description: "List terms with findings in the last glosslint check.",
      input: v.strictObject({}),
      run: () => terms,
    }),
    defineOperation({
      name: "glosslint.component",
      kind: "read",
      description: "Load the glossary viewer for this report.",
      input: v.strictObject({}),
      run: () => script,
    }),
  ];
}
