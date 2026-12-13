import type { Component } from "vue";
import type { TermReport } from "../src/vitehub/operations.ts";
import Console from "./Console.vue";

const viewer: Component<{ items: TermReport[]; query: string }> = Console;
export default viewer;
