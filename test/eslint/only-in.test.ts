import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { Linter } from "eslint";
import tseslint from "typescript-eslint";
import vueParser from "vue-eslint-parser";
import * as yamlParser from "yaml-eslint-parser";
import { describe, expect, it } from "vite-plus/test";
import { defineCorpus } from "../../src/corpus.ts";
import glosslint from "../../src/eslint.ts";

const root = resolve("/repo");
const at = (path: string) => resolve(root, path);

const corpus = defineCorpus({
  terms: [
    {
      term: "Low Battery",
      onlyIn: [{ path: at("shared/battery.ts"), why: "Render `BatteryBadge`." }],
    },
    { term: "Charged", onlyIn: [{ path: at("shared/battery.ts") }, { path: at("i18n") }] },
    { term: "In Repair" },
  ],
});

const config: Linter.Config[] = [
  { files: ["**/*.ts", "**/*.tsx"], languageOptions: { parser: tseslint.parser } },
  {
    files: ["**/*.vue"],
    languageOptions: { parser: vueParser, parserOptions: { parser: tseslint.parser } },
  },
  { files: ["**/*.yml"], languageOptions: { parser: yamlParser } },
  ...glosslint({ corpus }),
  { rules: { "glosslint/term": "off", "glosslint/avoid": "off", "glosslint/comment": "off" } },
];

/** The `only-in` messages for `code` in `file`, a path under the root. */
function lint(code: string, file: string, cwd = root): string[] {
  const linter = new Linter({ configType: "flat", cwd });
  return linter.verify(code, config, at(file)).map((message) => {
    expect(message.ruleId).toBe("glosslint/only-in");
    return message.message;
  });
}

describe("only-in", () => {
  it("reports a term written as a whole string outside its files, with the entry's reason", () => {
    expect(lint(`const label = "Low Battery";`, "app/chart.ts")).toEqual([
      '"Low Battery" is only written in "shared/battery.ts". Render `BatteryBadge`.',
    ]);
  });

  it("names every listed path and a default fix when no entry gives a reason", () => {
    expect(lint(`const label = "Charged";`, "app/chart.ts")).toEqual([
      '"Charged" is only written in "shared/battery.ts" or "i18n". Read it from there, or add this file to the term\'s Only in.',
    ]);
  });

  it("shows paths relative to the linter's working directory even for a sibling folder", () => {
    expect(lint(`const label = "Low Battery";`, "app/chart.ts", at("app"))).toEqual([
      '"Low Battery" is only written in "../shared/battery.ts". Render `BatteryBadge`.',
    ]);
  });

  it("passes in a listed file and under a listed folder, but not in a file that shares its prefix", () => {
    expect(lint(`const label = "Low Battery";`, "shared/battery.ts")).toEqual([]);
    expect(lint("status: Charged\n", "i18n/lang/en.yml")).toEqual([]);
    expect(lint(`const label = "Low Battery";`, "shared/battery.tsx")).toHaveLength(1);
  });

  it("compares the whole string, ignoring case, spaces and hyphens but not other punctuation", () => {
    expect(lint(`const label = " low battery ";`, "app/chart.ts")).toHaveLength(1);
    expect(lint(`const label = "Low-Battery";`, "app/chart.ts")).toHaveLength(1);
    expect(lint(`const label = "low-battery";`, "app/chart.ts")).toHaveLength(1);
    expect(lint(`const label = "lowBattery";`, "app/chart.ts")).toHaveLength(1);
    expect(lint(`const label = "LowBattery";`, "app/chart.ts")).toHaveLength(1);
    expect(lint(`const label = "Low.Battery";`, "app/chart.ts")).toEqual([]);
    expect(lint(`const text = "3 bikes at Low Battery";`, "app/chart.ts")).toEqual([]);
    expect(lint(`const key = "LOW_BATTERY";`, "app/chart.ts")).toEqual([]);
    expect(lint(`const label = "In Repair";`, "app/chart.ts")).toEqual([]);
  });

  it("skips the places term skips: comparisons, keys, translation keys and code-shaped strings", () => {
    const code = `
      if (label === "Low Battery") {}
      if (label === "low-battery") {}
      t("Low Battery");
      const map = { Charged: 1, "low-battery": 2 };
      const key = "charged";
    `;
    expect(lint(code, "app/chart.ts")).toEqual([]);
  });

  it("skips only the first argument of a translation call", () => {
    expect(lint(`t("Low Battery", "Low Battery", "Charged");`, "app/chart.ts")).toHaveLength(2);
    expect(lint(`t(...keys, "Low Battery");`, "app/chart.ts")).toHaveLength(1);
  });

  it("checks a plain template literal but not a fragment of an interpolated template", () => {
    expect(lint("const label = `Low Battery`;", "app/chart.ts")).toHaveLength(1);
    expect(lint("const label = `low-battery`;", "app/chart.ts")).toHaveLength(1);
    expect(lint("const label = `Low Battery ${unit}`;", "app/chart.ts")).toEqual([]);
  });

  it("reports Vue template text and YAML values", () => {
    expect(lint("<template><p>Low Battery</p></template>", "app/Card.vue")).toHaveLength(1);
    expect(lint("status: Low Battery\n", "i18n/lang/en.yml")).toHaveLength(1);
  });

  it("checks lowercase label variants in Vue attributes but skips code attributes", () => {
    const code = '<template><p title="low-battery" class="low-battery" /></template>';
    expect(lint(code, "app/Card.vue")).toHaveLength(1);
  });

  it.each([
    "Low Battery {{ units }}",
    "Low Battery <strong>detected</strong>",
    'Low Battery <img alt="detected" />',
    'Low Battery <img :alt="status" />',
    "{{ units }} Low Battery",
  ])("skips a Vue text fragment in %s without skipping a standalone sibling label", (text) => {
    const code = `<template><p>${text}</p>\n<p>Low Battery</p></template>`;
    expect(lint(code, "app/Card.vue")).toHaveLength(1);
  });

  it.each(['<svg aria-hidden="true"><title>Icon</title></svg>', '<img alt="" />'])(
    "reports a complete Vue label beside %s",
    (decoration) => {
      expect(lint(`<template><p>${decoration}Low Battery</p></template>`, "app/Card.vue")).toEqual([
        '"Low Battery" is only written in "shared/battery.ts". Render `BatteryBadge`.',
      ]);
    },
  );

  it("skips every text of a Vue element that holds several", () => {
    const code =
      "<template><p>Low Battery<br>Charged</p><p>Low Battery<!-- a -->Charged</p></template>";
    expect(lint(code, "app/Card.vue")).toEqual([]);
  });

  it("reports a complete Vue label beside blank text, a comment and an empty interpolation", () => {
    const code = "<template><p> <!-- a -->Low Battery{{ }}<!-- b --> </p></template>";
    expect(lint(code, "app/Card.vue")).toHaveLength(1);
  });

  it("covers the string's text", () => {
    const code = `const label = "Low Battery";`;
    const linter = new Linter({ configType: "flat", cwd: root });
    const [message] = linter.verify(code, config, at("app/chart.ts"));
    expect(code.slice(message!.column - 1, message!.endColumn! - 1)).toBe("Low Battery");
  });

  it("recognizes a listed folder through a symlink", () => {
    const dir = mkdtempSync(resolve(tmpdir(), "glosslint-symlink-"));
    try {
      const folder = resolve(dir, "labels");
      mkdirSync(folder);
      const file = resolve(folder, "labels.js");
      const code = 'const label = "Low Battery";';
      writeFileSync(file, code);
      symlinkSync(folder, resolve(dir, "alias"), "junction");
      const glossary = resolve(dir, "glossary.md");
      writeFileSync(glossary, "# Glossary\n\n## Low Battery\nOnly in: alias/labels.js\n");
      const linter = new Linter({ configType: "flat", cwd: dir });
      expect(linter.verify(code, glosslint({ glossary }), file)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("checks a filename relative to the linter's working directory", () => {
    const linter = new Linter({ configType: "flat", cwd: root });
    expect(linter.verify('const label = "Low Battery";', config, "copy.ts")).toMatchObject([
      { ruleId: "glosslint/only-in" },
    ]);
  });

  it("skips text with no file, such as stdin", () => {
    const linter = new Linter({ configType: "flat", cwd: root });
    expect(linter.verify(`const label = "Low Battery";`, [...glosslint({ corpus })])).toEqual([]);
  });
});
