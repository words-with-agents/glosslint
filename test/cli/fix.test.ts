import { linkSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { fixFileText } from "../../src/check-text.ts";
import { createMatcher } from "../../src/matcher.ts";
import type { CliReport } from "../../src/types.ts";
import { bike } from "../core/bike.ts";
import { run } from "./run.ts";

const tech = fileURLToPath(new URL("../../src/presets/tech.ts", import.meta.url));

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "glosslint-fix-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const write = (name: string, text: string) => writeFileSync(join(dir, name), text);
const read = (name: string) => readFileSync(join(dir, name), "utf8");
const fix = (...args: string[]) => run([...args, "--fix", "--corpus", tech], dir);

describe("glosslint check --fix", () => {
  it("checks each version of a paragraph once and keeps the remaining suggestions", () => {
    const matcher = createMatcher(bike);
    const check = vi.spyOn(matcher, "check");
    const result = fixFileText(matcher, "An e-bike near the rack.", "a.txt");
    expect(check.mock.calls.map(([text]) => text)).toEqual([
      "An e-bike near the rack.",
      "An eBike near the rack.",
    ]);
    expect(result.findings.map((finding) => finding.text)).toEqual(["rack"]);
  });

  it("writes every autofix into the file and exits 0 when nothing is left", async () => {
    write("a.md", "We use Github and Typescript here.\n");
    expect(await fix("a.md")).toEqual({
      code: 0,
      stdout: "Fixed 2 findings in 1 of 1 file.\n",
      stderr: "",
    });
    expect(read("a.md")).toBe("We use GitHub and TypeScript here.\n");
  });

  it("applies fixes in order across hard links with different extensions", async () => {
    write("a.md", "Github and <!-- Typescript -->");
    linkSync(join(dir, "a.md"), join(dir, "b.txt"));
    expect(await fix("a.md", "b.txt")).toEqual({
      code: 0,
      stdout: "Fixed 2 findings in 2 of 2 files.\n",
      stderr: "",
    });
    expect(read("a.md")).toBe("GitHub and <!-- TypeScript -->");
  });

  it("changes nothing on a second run", async () => {
    write("a.md", "Github, Typescript and Javascript.\n\n# Using Github\n");
    await fix("a.md");
    const once = read("a.md");
    expect(once).toBe("GitHub, TypeScript and JavaScript.\n\n# Using GitHub\n");
    expect(await fix("a.md")).toEqual({ code: 0, stdout: "No findings in 1 file.\n", stderr: "" });
    expect(read("a.md")).toBe(once);
  });

  it("leaves code, front matter and glosslint-ignore lines alone", async () => {
    const text = [
      "---",
      "title: Github",
      "---",
      "",
      "Run `Github` in Github.",
      "",
      "```sh",
      "Github",
      "```",
      "",
      "<!-- glosslint-ignore -->",
      "Github stays.",
      "",
    ].join("\n");
    write("a.md", text);
    expect((await fix("a.md")).code).toBe(0);
    expect(read("a.md")).toBe(text.replace("in Github.", "in GitHub."));
  });

  it("prints the findings it cannot fix and exits 1", async () => {
    const corpus = join(dir, "corpus.mjs");
    writeFileSync(
      corpus,
      `export default { kind: "glosslint.corpus", allow: [], terms: [
        { term: "GitHub", case: "exact" },
        { term: "dock", avoid: [{ word: "rack" }] },
      ] };\n`,
    );
    write("a.md", "Leave the Github bike at the rack.\n");
    const result = await run(["a.md", "--fix", "--corpus", corpus], dir);
    expect(result.code).toBe(1);
    expect(result.stdout).toBe(`[GLOSSLINT_AVOID] "rack" in a.md:1:30
├▶ fix: Use "dock": "Leave the GitHub bike at the dock."
╰▶ term: dock

Fixed 1 finding in 1 of 1 file. 1 finding left.
`);
    expect(read("a.md")).toBe("Leave the GitHub bike at the rack.\n");
  });

  it("reports how many it fixed in JSON", async () => {
    write("a.md", "We use Github and Typescript here.\n");
    write("b.md", "Nothing to fix.\n");
    const result = await fix(".", "--format", "json");
    expect(result.code).toBe(0);
    const report = JSON.parse(result.stdout) as CliReport;
    expect(report).toEqual({
      findings: [],
      summary: {
        files: 2,
        findings: 0,
        fixed: 2,
        GLOSSLINT_TERM: 0,
        GLOSSLINT_AVOID: 0,
        GLOSSLINT_CASE: 0,
      },
    });
  });

  it("leaves files without findings untouched", async () => {
    write("a.md", "Nothing to fix.\r\n");
    expect(await fix("a.md")).toEqual({ code: 0, stdout: "No findings in 1 file.\n", stderr: "" });
    expect(read("a.md")).toBe("Nothing to fix.\r\n");
  });

  it("keeps findings ordered and writes only changed files across concurrent batches", async () => {
    const names = Array.from({ length: 24 }, (_, i) => `doc-${String(i).padStart(2, "0")}.md`);
    for (const [i, name] of names.entries()) {
      if (i % 3 === 0) write(name, `File ${i} uses Github.\n`);
      else if (i % 3 === 1) write(name, `File ${i} is clean.\r\n`);
      else write(name, `File ${i} uses Typescript.\n`);
    }
    const before = await run([".", "--format", "json", "--corpus", tech], dir);
    expect(before.code).toBe(1);
    const report = JSON.parse(before.stdout) as CliReport;
    expect(report.findings.map((finding) => finding.file)).toEqual(
      names.filter((_, i) => i % 3 !== 1),
    );

    const fixed = await fix(".", "--format", "json");
    expect(fixed.code).toBe(0);
    const fixedReport = JSON.parse(fixed.stdout) as CliReport;
    expect(fixedReport.summary).toMatchObject({ files: 24, findings: 0, fixed: 16 });
    for (const [i, name] of names.entries()) {
      if (i % 3 === 0) expect(read(name)).toBe(`File ${i} uses GitHub.\n`);
      else if (i % 3 === 1) expect(read(name)).toBe(`File ${i} is clean.\r\n`);
      else expect(read(name)).toBe(`File ${i} uses TypeScript.\n`);
    }
  });
});
