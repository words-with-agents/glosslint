import { defineOperation } from "@vite-hub/runtime/operations";
import * as v from "valibot";

interface TermReport {
  id: string;
  description?: string;
  nuance?: string;
  count: number;
  findings: {
    location: string;
    label: string;
    change: string;
    why?: string;
    start: number;
    end: number;
  }[];
}

export default function operations(terms: TermReport[]) {
  const rows = terms.map(({ id, count }) => ({ id, term: id, count }));
  const detail = new Map(terms.map((term) => [term.id, term]));
  return [
    defineOperation({
      name: "glosslint.list",
      kind: "read",
      description: "List terms with findings in the last glosslint check.",
      input: v.strictObject({}),
      run: () => rows,
    }),
    defineOperation({
      name: "glosslint.get",
      kind: "read",
      description: "Show a term and the places where glosslint flagged it.",
      input: v.strictObject({ id: v.string() }),
      run: ({ id }) => detail.get(id) ?? null,
    }),
  ];
}
