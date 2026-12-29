import { describe, expect, it } from "vite-plus/test";
import { suggested, tester } from "./setup.ts";

describe("comment in TS", () => {
  const { valid, invalid } = tester("comment", "ts");

  it("passes comments that follow the corpus", async () => {
    await valid(`// Return the eBike to any dock.`);
  });

  it("fixes spellings in line and block comments", async () => {
    await invalid(`// Set the re-charge point`, {
      output: `// Set the recharge point`,
      errors: ["GLOSSLINT_TERM"],
    });
    await invalid(`/* Start the check-out */`, { output: `/* Start the checkout */`, errors: 1 });
  });

  it("checks casing for exact terms only", async () => {
    await invalid(`// Rent an Ebike`, { output: `// Rent an eBike`, errors: ["GLOSSLINT_CASE"] });
    await valid(`// Buy a DAY PASS or a day pass`);
  });

  it("suggests the term for an avoid word", async () => {
    const code = `// Find a rack`;
    const { result } = await invalid(code, { output: null, errors: ["GLOSSLINT_AVOID"] });
    expect(suggested(code, result.messages[0]!)).toBe(`// Find a dock`);
  });

  it("skips tool directives", async () => {
    await valid(`/* global rack */\nconst a = 1;`);
    await valid(`// @ts-expect-error rack`);
  });
});

describe("comment in Vue and YAML", () => {
  it("checks template comments and script comments", async () => {
    const { invalid } = tester("comment", "vue");
    await invalid(`<template><!-- the re-charge point --><p /></template>`, {
      output: `<template><!-- the recharge point --><p /></template>`,
      errors: 1,
    });
    await invalid(`<script setup>\n// the check-out\n</script>`, {
      output: `<script setup>\n// the checkout\n</script>`,
      errors: 1,
    });
  });

  it.each([
    ["CRLF", "\r\n"],
    ["CR", "\r"],
  ])("fixes and places findings in multi-line template comments with %s", async (_, eol) => {
    const { invalid } = tester("comment", "vue");
    const lines = (...text: string[]) => text.join(eol);
    const code = lines(
      "<template>",
      "  <!-- A bike",
      "  the re-charge point",
      "  a rack",
      "  -->",
      "  <p>{{ /* the",
      "  check-out */ x }}</p>",
      "</template>",
    );
    const { result } = await invalid(code, {
      verifyAfterFix: false,
      output: code.replace("re-charge", "recharge").replace("check-out", "checkout"),
      errors: [
        { messageId: "GLOSSLINT_TERM", line: 3, column: 7, endLine: 3, endColumn: 22 },
        { messageId: "GLOSSLINT_AVOID", line: 4, column: 5, endLine: 4, endColumn: 9 },
        { messageId: "GLOSSLINT_TERM", line: 7, column: 3, endLine: 7, endColumn: 12 },
      ],
    });
    expect(suggested(code, result.messages[1]!)).toBe(code.replace("a rack", "a dock"));
  });

  it("checks YAML comments", async () => {
    const { invalid } = tester("comment", "yaml");
    await invalid(`# the check-out\na: 1`, { output: `# the checkout\na: 1`, errors: 1 });
  });
});
