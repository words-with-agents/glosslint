import { defineOperation } from "@vite-hub/runtime/operations";
import * as v from "valibot";

import type { TermReport } from "./report.ts";

export type { TermReport } from "./report.ts";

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
