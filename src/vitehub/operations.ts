import { defineOperation } from "@vite-hub/runtime/operations";
import * as v from "valibot";

interface TermReport {
  id: string;
  term: string;
  description?: string;
  nuance?: string;
  why?: string;
  avoid: string;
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
  ];
}
