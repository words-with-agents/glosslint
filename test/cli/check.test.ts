import {
  chmodSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { fixFileText } from "../../src/check-text.ts";
import { checkFileText, main, maskMarkdown } from "../../src/cli.ts";
import { createMatcher } from "../../src/matcher.ts";
import type { CliReport } from "../../src/types.ts";
import { defineCorpus } from "../../src/corpus.ts";
import { bike, bikeTerms } from "../core/bike.ts";
import { bikeDir, glossaryDir, run } from "./run.ts";

describe("glosslint check", () => {
  it("does not open a fence on a code span at the start of a line", () => {
    const text = "```a``` is inline.\n\nBad term here.\n";
    expect(maskMarkdown(text)).toContain("Bad term here.");
  });

  it("prints the findings as a tree with a summary, and exits 1", async () => {
    const { code, stdout, stderr } = await run([]);
    expect(stderr).toBe("");
    expect(code).toBe(1);
    expect(stdout).toBe(`[GLOSSLINT_TERM] "re-charge point" in docs/notes.txt:2:24
├▶ fix: Change to "recharge point": "Old receipts still say recharge point."
╰▶ term: Recharge point

[GLOSSLINT_AVOID] "rack" in docs/riding.md:7:51
├▶ why: Racks are unpowered.
├▶ fix: Use "dock": "Unlock a bike at any station. Return it to a free dock when you"
├▶ term: Dock, a powered stand where one bike is locked.
╰▶ see: https://example.com/docs/docks

[GLOSSLINT_TERM] "e-bike" in docs/riding.md:8:27
├▶ fix: Change to "eBike": "finish, and check out our eBike fleet."
╰▶ term: eBike, a bike with an electric motor.

[GLOSSLINT_CASE] "Day Pass" in docs/riding.md:19:9
├▶ fix: Change to "day pass": "- Buy a day pass at the kiosk."
╰▶ term: Day Pass, unlimited rides for one calendar day.

[GLOSSLINT_AVOID] "hub" in docs/stations.mdx:3:14
├▶ why: Riders confuse it with the depot.
├▶ fix: Use "station": "## Finding a station"
╰▶ term: Station, a group of docks at one address.

5 findings in 3 of 4 files.
`);
  });

  it("never fixes a second path to the glossary", async () => {
    const dir = mkdtempSync(join(tmpdir(), "glosslint-alias-"));
    try {
      const file = join(dir, "terms.md");
      const text = "# Glossary\n\n## Checkout\nBad:\n- Check-out\n";
      writeFileSync(file, text);
      linkSync(file, join(dir, "alias.md"));
      const result = await run(["check", "--fix", "--glossary", "terms.md", "alias.md"], dir);
      expect(readFileSync(file, "utf8")).toBe(text);
      expect(result.stdout).toBe("No findings in 0 files.\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not autofix a plain avoid phrase to an ampersand term", async () => {
    const dir = mkdtempSync(join(tmpdir(), "glosslint-ampersand-"));
    try {
      writeFileSync(
        join(dir, "terms.md"),
        "# Glossary\n\n## Bike & Gear\n\n## Shop\nAvoid: Bike Gear\n",
      );
      const file = join(dir, "labels.md");
      writeFileSync(file, "Bike Gear\n");
      const result = await run(["check", "--fix", "--glossary", "terms.md", "labels.md"], dir);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain('[GLOSSLINT_AVOID] "Bike Gear"');
      expect(result.stdout).toContain('Use "Shop"');
      expect(readFileSync(file, "utf8")).toBe("Bike Gear\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("takes the check command name, folders and files", async () => {
    const all = await run([]);
    expect(await run(["check"])).toEqual(all);
    expect(await run(["check", "docs"])).toEqual(all);
    const clean = await run(["check", "docs/clean.md"]);
    expect(clean).toEqual({ code: 0, stdout: "No findings in 1 file.\n", stderr: "" });
  });

  it("reads only the extensions given with --ext", async () => {
    const { code, stdout } = await run(["docs", "--ext", ".txt"]);
    expect(code).toBe(1);
    expect(stdout).toContain("docs/notes.txt:2:24");
    expect(stdout).toContain("1 finding in 1 of 1 file.");
  });

  it("fixes only the named file when its brackets also match another path", async () => {
    const dir = mkdtempSync(join(tmpdir(), "glosslint-brackets-"));
    try {
      writeFileSync(join(dir, "terms.md"), "# Glossary\n\n## Checkout\nBad:\n- Check-out\n");
      writeFileSync(join(dir, "[slug].md"), "Check-out\n");
      writeFileSync(join(dir, "s.md"), "Check-out\n");
      const result = await run(["check", "--fix", "--glossary", "terms.md", "[slug].md"], dir);
      expect(result.code).toBe(0);
      expect(readFileSync(join(dir, "[slug].md"), "utf8")).toBe("Checkout\n");
      expect(readFileSync(join(dir, "s.md"), "utf8")).toBe("Check-out\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reads glob patterns as they are", async () => {
    const { stdout } = await run(["docs/*.mdx"]);
    expect(stdout).toContain("1 finding in 1 of 1 file.");
  });

  it("prints the report as JSON, with the fixed line", async () => {
    const { code, stdout } = await run(["--format", "json"]);
    expect(code).toBe(1);
    const report = JSON.parse(stdout) as CliReport;
    expect(report.summary).toEqual({
      files: 4,
      findings: 5,
      GLOSSLINT_TERM: 2,
      GLOSSLINT_AVOID: 2,
      GLOSSLINT_CASE: 1,
    });
    expect(report.findings[1]).toEqual({
      code: "GLOSSLINT_AVOID",
      file: "docs/riding.md",
      line: 7,
      column: 51,
      start: 101,
      end: 105,
      text: "rack",
      message:
        'Use "dock" instead of "rack". Racks are unpowered. Dock: A powered stand where one bike is locked. A station is a group of docks. See https://example.com/docs/docks',
      why: "Racks are unpowered.",
      fix: {
        kind: "suggestion",
        replace: "dock",
        result: "Unlock a bike at any station. Return it to a free dock when you",
      },
      term: {
        term: "Dock",
        description: "A powered stand where one bike is locked.",
        nuance: "A station is a group of docks.",
      },
      see: "https://example.com/docs/docks",
    });
    expect(report.findings.map((finding) => [finding.file, finding.line, finding.text])).toEqual([
      ["docs/notes.txt", 2, "re-charge point"],
      ["docs/riding.md", 7, "rack"],
      ["docs/riding.md", 8, "e-bike"],
      ["docs/riding.md", 19, "Day Pass"],
      ["docs/stations.mdx", 3, "hub"],
    ]);
  });

  it("shows only the text around a fix on a long line", () => {
    const words = "one two three four five six seven eight nine ten ".repeat(20);
    const [finding] = checkFileText(createMatcher(bike), `${words}e-bike ${words}\n`, "a.txt");
    expect(finding!.fix!.result).toBe(
      "…five six seven eight nine ten one two three four five six seven eight nine ten eBike one two three four five six seven eight nine ten one two three four five six…",
    );
    const [emoji] = checkFileText(createMatcher(bike), `x${"😀".repeat(99)} e-bike\n`, "a.txt");
    expect(emoji!.fix!.result.isWellFormed()).toBe(true);
  });

  it("keeps the parent glossary on output-only reruns of a bare check", async () => {
    const cwd = join(glossaryDir, "docs");
    expect(await run(["--format=text"], cwd)).toEqual(await run([], cwd));
    const json = await run(["--format", "json"], cwd);
    expect(await run(["--format", "json", "--color"], cwd)).toEqual(json);
    expect(await run(["--format", "json", "--no-color"], cwd)).toEqual(json);
    expect(json.code).toBe(1);
    expect(JSON.parse(json.stdout).summary.findings).toBeGreaterThan(0);
    expect((await run(["check", "--format", "json"], cwd)).code).toBe(2);
  });

  it("reports a 200 KB line with thousands of findings", async () => {
    const dir = mkdtempSync(join(tmpdir(), "glosslint-long-line-"));
    try {
      writeFileSync(join(dir, "terms.md"), "# Glossary\n\n## Checkout\n");
      writeFileSync(join(dir, "a.md"), `${"Open the check-out page now. ".repeat(7200)}\n`);
      const args = ["check", "a.md", "--glossary", "terms.md"];
      const json = await run([...args, "--format", "json"], dir);
      expect((JSON.parse(json.stdout) as CliReport).summary.findings).toBe(7200);
      expect((await run(args, dir)).stdout).toContain("7200 findings in 1 of 1 file.");
      const agent = await run([...args, "--format", "agent"], dir);
      expect(agent.stdout.length).toBeLessThanOrEqual(8000);
      expect(agent.stdout).toMatch(
        /^glosslint: failed\. 7200 errors in 1 of 1 file\.\n[^]*\nhidden: \d+ error\. rerun: glosslint check a\.md --glossary terms\.md --full, or /,
      );
      const many = await run(
        [...args, ...Array<string>(1000).fill("a.md"), "--format", "agent"],
        dir,
      );
      expect(many.stdout.length).toBeLessThanOrEqual(8000);
      expect(many.stdout).toContain("Repeat the original command with --full.");
      const full = await run([...args, "--format", "agent", "--full"], dir);
      expect(full.stdout.trimEnd().split("\n")).toHaveLength(7201);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prints for an agent when one reads the output and no format is given", async () => {
    let stdout = "";
    const io = {
      cwd: bikeDir,
      stdout: (text: string) => (stdout += text),
      stderr: () => {},
      agent: async () => true,
    };
    const args = ["check", "docs/notes.txt", "--corpus", "corpus.ts"];
    expect(await main(args, io)).toBe(1);
    expect(stdout).toBe(
      `glosslint: failed. 1 error in 1 of 1 file.
error GLOSSLINT_TERM docs/notes.txt:2:24 "re-charge point" is spelled "recharge point". fix: Change to "recharge point": "Old receipts still say recharge point."
`,
    );
    stdout = "";
    await main([...args, "--format", "text"], io);
    expect(stdout).toMatch(/^\[GLOSSLINT_TERM\]/);
    stdout = "";
    expect(await main(["check", "docs/clean.md", "--corpus", "corpus.ts"], io)).toBe(0);
    expect(stdout).toBe("glosslint: ok. no problems in 1 file.\n");
  });

  it("colors the tree with --color", async () => {
    const { stdout } = await run(["docs/notes.txt", "--color"]);
    expect(stdout).toContain("\u001B[31m[GLOSSLINT_TERM]\u001B[39m");
    const plain = await run(["docs/notes.txt", "--no-color"]);
    expect(plain.stdout).not.toContain("\u001B[");
  });

  it("exits 0 with nothing to read", async () => {
    expect(await run(["docs", "--ext", "rst"])).toEqual({
      code: 0,
      stdout: "No findings in 0 files.\n",
      stderr: "",
    });
  });

  it("exits 2 on a bad format, a missing path or an unknown option", async () => {
    expect(await run(["--format", "xml"])).toEqual({
      code: 2,
      stdout: "",
      stderr:
        '[GLOSSLINT_USAGE] --format is "xml".\n╰▶ fix: Use --format text, --format agent or --format json.\n',
    });
    const missing = await run(["nowhere"]);
    expect(missing.code).toBe(2);
    expect(missing.stderr).toContain('"nowhere" does not exist.');
    const unknown = await run(["--bogus"]);
    expect(unknown.code).toBe(2);
    expect(unknown.stderr).toContain("Unknown option `--bogus`.");
  });

  it("never checks the glossary it loaded, even when named or in a checked folder", async () => {
    const none = { code: 0, stdout: "No findings in 0 files.\n", stderr: "" };
    expect(await run([".agents"], glossaryDir)).toEqual(none);
    expect(await run([".agents/glossary.md"], glossaryDir)).toEqual(none);
    const kiosk = ["--glossary", "glossaries/kiosk.md"];
    expect(await run(["glossaries/kiosk.md", ...kiosk], glossaryDir)).toEqual(none);
    const { stdout } = await run(["glossaries", ...kiosk], glossaryDir);
    expect(stdout).toBe("No findings in 1 file.\n");
    // Another glossary is a file like any other.
    expect((await run([".agents", ...kiosk], glossaryDir)).stdout).toBe("No findings in 1 file.\n");
  });

  it("checks files in a linked folder and leaves out a pattern that starts with !", async () => {
    const dir = mkdtempSync(join(tmpdir(), "glosslint-linked-"));
    try {
      for (const folder of ["shared", "docs"]) mkdirSync(join(dir, folder));
      writeFileSync(join(dir, "shared", "guide.md"), "Ride an e-bike.\n");
      writeFileSync(join(dir, "docs", "draft.md"), "Ride an e-bike.\n");
      symlinkSync(join(dir, "shared"), join(dir, "docs", "linked"), "junction");
      const corpus = ["--corpus", join(bikeDir, "corpus.ts")];
      const all = await run(["docs/**/*.md", ...corpus], dir);
      expect(all.stdout).toContain("docs/linked/guide.md");
      expect(all.stdout).toContain("docs/draft.md");
      const some = await run(["docs/**/*.md", "!docs/draft.md", ...corpus], dir);
      expect(some.stdout).toContain("docs/linked/guide.md");
      expect(some.stdout).not.toContain("docs/draft.md");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.skipIf(process.getuid?.() === 0)(
    "prints a file it may not read as one line and exits 2",
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "glosslint-eacces-"));
      try {
        const file = join(dir, "locked.md");
        writeFileSync(file, "Find a charger.\n");
        chmodSync(file, 0);
        const result = await run([file, "--corpus", join(bikeDir, "corpus.ts")], dir);
        expect(result).toMatchObject({ code: 2, stdout: "" });
        expect(result.stderr).toMatch(
          /^\[GLOSSLINT_ERROR\] EACCES: permission denied, open .*locked\.md'\n$/,
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
});

describe("Markdown masking", () => {
  const matcher = createMatcher(bike);
  const check = (text: string, file = "doc.md") =>
    checkFileText(matcher, text, file, { markdown: true, mdx: file.endsWith(".mdx") });

  it("keeps every offset and line break", () => {
    const text =
      "---\ntitle: rack\n---\n\n```\nrack\n```\n\nA `rack` and [docs](https://x.y/rack).\n";
    const masked = maskMarkdown(text);
    expect(masked).toHaveLength(text.length);
    expect(masked.split("\n")).toHaveLength(text.split("\n").length);
    expect(masked).not.toContain("rack");
    expect(masked).toContain("A");
    expect(masked).toContain("docs");
  });

  it("never reports a term inside a code fence, inline code, a link target, a comment or frontmatter", () => {
    const text = [
      "---",
      "title: Racks",
      "---",
      "",
      "~~~~",
      "Put it in the rack.",
      "```",
      "still code: rack",
      "~~~~",
      "",
      "Use ``a ` rack`` here, see [docks](./rack.md 'rack') or [docks][rack].",
      "",
      "[rack]: https://example.com/rack",
      "",
      "<!--",
      "The rack screen.",
      "-->",
      '<img alt="x" src="rack.png">',
      "<https://example.com/rack>",
    ].join("\n");
    expect(check(text)).toEqual([]);
  });

  it("skips the line after a glosslint-ignore comment, or the line it sits on", () => {
    const text = [
      "<!-- glosslint-ignore: the #racks anchor -->",
      "",
      "## Racks",
      "A rack. <!-- glosslint-ignore -->",
      "Another rack.",
      "",
      "```md",
      "<!-- glosslint-ignore -->",
      "```",
      "A rack after a fence.",
    ].join("\n");
    expect(check(text).map((finding) => [finding.line, finding.text])).toEqual([
      [5, "rack"],
      [10, "rack"],
    ]);
  });

  it("masks fences in list items and blockquotes", () => {
    expect(check("- ```\n  rack\n  ```\n\n> ~~~\n> rack\n> ~~~\n")).toEqual([]);
  });

  it("checks prose after leaving the quote that opened a fence", () => {
    const findings = check("> > ~~~\r\n> > rack\r\n> A rack.\r\n\r\nA rack.");
    expect(findings.map(({ line, column, text }) => [line, column, text])).toEqual([
      [3, 5, "rack"],
      [5, 3, "rack"],
    ]);
  });

  it("can open a new fence on the first line outside a quote", () => {
    const findings = check("> ~~~\n> rack\n~~~\nrack\n~~~\nA rack.");
    expect(findings.map(({ line, text }) => [line, text])).toEqual([[6, "rack"]]);
  });

  it("leaves quoted code inside a list alone when the previous quote ends", () => {
    const findings = check("> ~~~\n> ebike\n- > ~~~\n  > ebike\n  > ~~~\nA ebike.");
    expect(findings.map(({ line, column, fix }) => [line, column, fix?.replace])).toEqual([
      [6, 3, "eBike"],
    ]);
  });

  it("protects a new quote after leaving a list at the same quote depth", () => {
    const findings = check("- > ~~~\n  > code\n> ~~~\n> ebike\n> ~~~\nA ebike.");
    expect(findings.map(({ line, column, fix }) => [line, column, fix?.replace])).toEqual([
      [6, 3, "eBike"],
    ]);
  });

  it("tracks ordered list indentation within an outer quote", () => {
    const findings = check(
      "> 10. > ~~~\n>     > ebike\n>   > ~~~\n>   > ebike\n>   > ~~~\nA ebike.",
    );
    expect(findings.map(({ line }) => line)).toEqual([6]);
  });

  it.each([
    "- > - ~~~\n  >   code\n  > ~~~\n  > ebike\n  > ~~~\nA ebike.",
    "- - ~~~\n    code\n~~~\nebike\n~~~\nA ebike.",
    "> - ~~~\n>\n>   ebike\n>   ~~~\n\nA ebike.",
    "- ~~~\n\n  ebike\n  ~~~\n\nA ebike.",
  ])("tracks the list around a fence across blank lines and new blocks in %j", (text) => {
    expect(check(text).map(({ line, column, fix }) => [line, column, fix?.replace])).toEqual([
      [6, 3, "eBike"],
    ]);
  });

  it.each([
    "    ~~~\n    code\n    ~~~\nA ebike.",
    "Paragraph\n# Heading\n    ebike\nA ebike.",
    "    ebike\n    ~~~\n    ebike\nA ebike.",
    "\t```\n\tebike\n\t```\nA ebike.",
  ])("checks prose after standalone indented code in %j", (text) => {
    expect(check(text).map(({ line, column }) => [line, column])).toEqual([[4, 3]]);
    expect(fixFileText(matcher, text, "doc.md", { markdown: true }).text).toBe(
      text.replace("A ebike.", "A eBike."),
    );
  });

  it.each([
    "Use \\` before an ebike and `ebike`.",
    "Use \\`ebike\\` in prose.",
    "Use an ebike and \\\\`ebike`.",
    "Use an ebike and `ebike\\`.",
  ])("fixes only prose around escaped backticks in %j", (text) => {
    expect(fixFileText(matcher, text, "doc.md", { markdown: true }).text).toBe(
      text.replace("ebike", "eBike"),
    );
  });

  it("checks an indented continuation after a code span", () => {
    const text = "```a``` is inline.\n    A ebike.";
    expect(fixFileText(matcher, text, "doc.md", { markdown: true }).text).toBe(
      text.replace("ebike", "eBike"),
    );
  });

  it.each(["***", "  _ _ _", "- - -", "---"])(
    "protects code after the thematic break %j",
    (rule) => {
      const text = [rule, "    ~~~", "    A ebike."].join("\n");
      expect(fixFileText(matcher, text, "doc.md", { markdown: true }).text).toBe(text);
    },
  );

  it("recognizes a spaced thematic break inside a list item", () => {
    const text = "1. - - -\n       A ebike.";
    expect(fixFileText(matcher, text, "doc.md", { markdown: true }).text).toBe(text);
  });

  it("keeps indented continuations of a top-level paragraph", () => {
    expect(check("Paragraph\n    A ebike.").map(({ line, column }) => [line, column])).toEqual([
      [2, 7],
    ]);
  });

  it.each([
    "-    ~~~\n    ebike\n    ~~~\n\nA ebike.",
    "> 100. ~~~\n>     ebike\n>     ~~~\n\nA ebike.",
    "- -    ~~~\n      ~~~\n      ebike\n\nA ebike.",
  ])("leaves indented code after a list fence alone in %j", (text) => {
    expect(check(text).map(({ line, column, fix }) => [line, column, fix?.replace])).toEqual([
      [5, 3, "eBike"],
    ]);
  });

  it.each([
    "-    ~~~\n         ~~~\n         ebike\n\nA ebike.",
    "-     ~~~\n      ~~~\n      ebike\n\nA ebike.",
    "- -    ~~~\n    ~~~\n    ebike\n\nA ebike.",
  ])("respects the list around a second indented marker in %j", (text) => {
    expect(check(text).map(({ line, column }) => [line, column])).toEqual([[5, 3]]);
  });

  it("keeps the outer list when a nested fence leaves a quote", () => {
    const findings = check("- > ~~~\n   - ~~~\n    A ebike.");
    expect(findings.map(({ line, column, fix }) => [line, column, fix?.replace])).toEqual([
      [3, 7, "eBike"],
    ]);
  });

  it.each([
    "- item\n  -    ~~~\n    A ebike.",
    "- item\n  -    ~~~\n      ebike\n\n    A ebike.",
    "- item\n  ~~~\n  ~~~\n  -    ~~~\n    A ebike.",
  ])("retains list columns from earlier lines in %j", (text) => {
    expect(check(text).map(({ line, column, fix }) => [line, column, fix?.replace])).toEqual([
      [text.split("\n").length, 7, "eBike"],
    ]);
  });

  it.each([
    "- > ~~~\n  ~~~\n> ~~~\n    A ebike.",
    "- > ~~~\n  ~~~\n  ~~~\n      A ebike.",
    "> ~~~\n~~~\n    ~~~\nA ebike.",
    "- item\n  ~~~\n>     A ebike.",
    "- item\n  - \n      A ebike.",
  ])("leaves code untouched when a quote ends in %j", (text) => {
    expect(check(text)).toEqual([]);
    expect(fixFileText(matcher, text, "doc.md", { markdown: true }).text).toBe(text);
  });

  it.each([
    "- > ~~~\n      ~~~\n      ~~~\n  A ebike.",
    "- > ~~~\n\n      ~~~\n  A ebike.",
    "> - > ~~~\n\n>     ~~~\n> A ebike.",
  ])("checks prose after indented markers outside a quote in %j", (text) => {
    expect(check(text).map(({ line, column }) => [line, column])).toEqual([[4, 5]]);
    expect(fixFileText(matcher, text, "doc.md", { markdown: true }).text).toBe(
      text.replace("ebike", "eBike"),
    );
  });

  it.each([
    ["- item\n> - item\n    A ebike.", 7],
    ["> - item\nitem\n>     A ebike.", 9],
    ["- - item\n  - \n      A ebike.", 9],
  ] as const)("keeps checking list prose in %j", (text, column) => {
    expect(check(text).map((finding) => [finding.line, finding.column])).toEqual([[3, column]]);
    expect(fixFileText(matcher, text, "doc.md", { markdown: true }).text).toBe(
      text.replace("ebike", "eBike"),
    );
  });

  it("measures indentation from the list that still contains the prose", () => {
    const findings = check("- -    ~~~\n    A ebike.");
    expect(findings.map(({ line, column }) => [line, column])).toEqual([[2, 7]]);
  });

  it("does not close a fence on a list item inside it", () => {
    const findings = check("```md\n- ```\nrack\n```\n\nA rack.\n");
    expect(findings.map((finding) => [finding.line, finding.text])).toEqual([[6, "rack"]]);
  });

  it("still reports the prose around masked parts, at the right line and column", () => {
    const findings = check("```\nrack\n```\n\nNo `rack` here, but a rack there.\n");
    expect(findings.map((finding) => [finding.line, finding.column, finding.text])).toEqual([
      [5, 23, "rack"],
    ]);
  });

  it("reads headings as labels and paragraphs as sentences", () => {
    const findings = check("# Buy a day pass\n\nYou can buy a Day Pass.\n");
    expect(findings.map((finding) => [finding.line, finding.fix?.replace])).toEqual([
      [1, "Day Pass"],
      [3, "day pass"],
    ]);
  });

  it("checks a paragraph across its lines, so a sentence start is only a real one", () => {
    const findings = check("Rides are cheaper with a\nDay Pass.\n");
    expect(findings.map((finding) => [finding.line, finding.column, finding.fix?.replace])).toEqual(
      [[2, 1, "day pass"]],
    );
  });

  it("checks table cells one at a time", () => {
    const findings = check("| Plan | Notes |\n| --- | --- |\n| `rack` | Find a hub. |\n");
    expect(findings.map((finding) => [finding.line, finding.column, finding.text])).toEqual([
      [3, 19, "hub"],
    ]);
  });

  it("skips import and export lines in MDX only", () => {
    expect(check('import { Rack } from "./rack"\n', "doc.mdx")).toEqual([]);
    expect(check("export const hub = 1\n", "doc.mdx")).toEqual([]);
    expect(check("export the hub list\n", "doc.md")).toHaveLength(1);
  });

  it("masks CRLF files as it masks LF ones", () => {
    const lf = [
      "---",
      "title: rack",
      "---",
      "## A rack ##",
      "",
      "Use the `code",
      "",
      "New para with a rack and an ebike.",
      "More `x` text.",
      "- [ ] check the hub",
      "#",
      "",
    ].join("\n");
    const crlf = lf.replace(/\n/g, "\r\n");
    expect(maskMarkdown(crlf)).toBe(maskMarkdown(lf).replace(/\n/g, "\r\n"));
    const where = (text: string) =>
      check(text).map((finding) => [finding.line, finding.column, finding.text]);
    expect(where(crlf)).toEqual(where(lf));
    expect(where(crlf)).toEqual([
      [4, 6, "rack"],
      [8, 17, "rack"],
      [8, 29, "ebike"],
      [10, 17, "hub"],
    ]);
  });

  it("reads a table's first row as headers", () => {
    const shout = createMatcher(defineCorpus({ terms: bikeTerms, casing: { header: "upper" } }));
    const text = "| Day Pass | Price |\n| --- | :-: |\n| Day Pass | 5 |\n";
    const findings = checkFileText(shout, text, "doc.md", { markdown: true });
    expect(findings.map((finding) => [finding.line, finding.fix?.replace])).toEqual([
      [1, "DAY PASS"],
    ]);
  });

  it("tells a delimiter row from a line that only looks like one", () => {
    const shout = createMatcher(defineCorpus({ terms: bikeTerms, casing: { header: "upper" } }));
    const isHeader = (next: string) =>
      checkFileText(shout, `| Day Pass |\n${next}\n`, "doc.md", { markdown: true }).some(
        (finding) => finding.fix?.replace === "DAY PASS",
      );
    for (const next of ["---", " | --- | ", "|:-:|-:", "\t:-- | --:\t|\t", "| --- |\r"])
      expect(isHeader(next), JSON.stringify(next)).toBe(true);
    for (const next of ["", "   ", "|", "| |", "|| --- |", "| --- ||", "| - - |", "| --- | x"])
      expect(isHeader(next), JSON.stringify(next)).toBe(false);
  });

  // With quadratic backtracking this takes far longer than the test timeout.
  it("checks a table row right above a very long HTML line", () => {
    const image = `<img src="data:image/png;base64,${"A".repeat(100_000)}">`;
    expect(check(`| a rack |\n${image}\n`).map((finding) => finding.text)).toEqual(["rack"]);
  });

  it("reads plain text without masking Markdown", () => {
    const findings = checkFileText(matcher, "# the rack\n", "notes.txt");
    expect(findings.map((finding) => finding.text)).toEqual(["rack"]);
  });
});

describe("Comark components", () => {
  const matcher = createMatcher(bike);
  const where = (text: string, file = "doc.md") =>
    checkFileText(matcher, text, file, { markdown: true, mdx: file.endsWith(".mdx") }).map(
      (finding) => [finding.line, finding.column, finding.text, finding.fix?.replace],
    );

  it("never reads component names, config props, slots or YAML props as words", () => {
    const text = [
      '::hub{to="/docs/rack" color="bay" .crate #rack}',
      "#bay",
      '#crate{unwrap="p" color="rack"}',
      ":::hub{icon=i-lucide-rack}",
      "---",
      "icon: rack",
      "color: bay",
      "---",
      ':hub{to="/rack"}',
      ":hub",
      ":::",
      "::",
    ].join("\n");
    expect(where(text)).toEqual([]);
    expect(where("::card[Read [map](rack).]\n::\n")).toEqual([]);
  });

  it("checks text props and the body, at their place in the source", () => {
    const text = [
      '::card{title="Rack guide" icon="i-lucide-rack"}',
      "Every rack is a dock.",
      "::",
      "",
      ':read-more{title="Find a hub" to="/hub"}',
      "",
      "::card",
      "---",
      'title: "The rack"',
      "description: Racks are gone",
      "---",
      "#title",
      "A hub.",
      "::",
      "",
      ':badge[A rack]{color="hub"}',
    ].join("\n");
    expect(where(text)).toEqual([
      [1, 15, "Rack", "Dock"],
      [2, 7, "rack", "dock"],
      [5, 26, "hub", "station"],
      [9, 13, "rack", "dock"],
      [10, 14, "Racks", "Docks"],
      [13, 3, "hub", "station"],
      [16, 10, "rack", "dock"],
    ]);
  });

  it("starts a sentence at the component's first line, also after YAML props", () => {
    const sentence = "Day Pass rides are cheaper.";
    const plain = where(`${sentence}\n`);
    expect(where(`::note\n${sentence}\n::\n`)).toEqual(plain.map(([, ...rest]) => [2, ...rest]));
    expect(where(`::card\n---\nicon: x\n---\n${sentence}\n::\n`)).toEqual(
      plain.map(([, ...rest]) => [5, ...rest]),
    );
  });

  it("reads a title prop as a label", () => {
    expect(where('::card{title="Buy a day pass"}\n::\n')).toEqual([
      [1, 21, "day pass", "Day Pass"],
    ]);
  });

  it("leaves code fences, MDX and ordinary colons alone", () => {
    expect(where("::hub\n```md\n::\n```\nA rack.\n::\n")).toEqual([[5, 3, "rack", "dock"]]);
    expect(where("::hub\n", "doc.mdx")).toEqual([[1, 3, "hub", "station"]]);
    expect(where("Note: the rack opens at 10:30.\n").map(([, column]) => column)).toEqual([11]);
    expect(where('::hub{to="x\n').map(([, , text]) => text)).toEqual(["hub"]);
  });

  it("reads inline components inside a line: the text in brackets and text props, not the markup", () => {
    expect(where('See :badge[status]{title="Rack guide"} beside a hub.\n')).toEqual([
      [1, 27, "Rack", "Dock"],
      [1, 49, "hub", "station"],
    ]);
    expect(where('## Racks :badge[New hub]{color="hub" title="A rack"}\n')).toEqual([
      [1, 4, "Racks", "Docks"],
      [1, 21, "hub", "station"],
      [1, 47, "rack", "dock"],
    ]);
    expect(where('| Rack | :badge[hub]{color="rack"} | :hub{to="/rack"} |\n')).toEqual([
      [1, 3, "Rack", "Dock"],
      [1, 17, "hub", "station"],
    ]);
  });

  it("reads a link's text and text attributes, not its other attributes", () => {
    expect(where('See the [rack map](/map){target="hub" title="Hub list"}.\n')).toEqual([
      [1, 10, "rack", "dock"],
      [1, 46, "Hub", "Station"],
    ]);
  });

  it("leaves code spans and colons that start no component as prose", () => {
    expect(where('Use `:hub[rack]{to="hub"}` here.\n')).toEqual([]);
    expect(
      where("Note: hub :smile: at 10:30, std::hub{x} and a:hub{x}.\n").map(([, column, text]) => [
        column,
        text,
      ]),
    ).toEqual([
      [7, "hub"],
      [34, "hub"],
      [47, "hub"],
    ]);
  });

  it("rescans a component's bracket text, also when the component fills the line", () => {
    expect(where(':card[:hub[hub]{to="#rack"}]\n')).toEqual([[1, 12, "hub", "station"]]);
    expect(where(':badge[:icon{color="hub"}]\n')).toEqual([]);
    expect(where('::card[See :icon{color="hub"}]\n::\n')).toEqual([]);
  });

  it("checks an opener's bracket text apart from the body", () => {
    const sentence = "Day Pass rides are cheaper.";
    const plain = where(`${sentence}\n`);
    expect(where(`::card[Intro]\n${sentence}\n::\n`)).toEqual(
      plain.map(([, ...rest]) => [2, ...rest]),
    );
  });

  it("reads `{attrs}` only after a `]` or a link, and skips link targets", () => {
    expect(where("Adjust the (optional){rack guide}.\n")).toEqual([[1, 23, "rack", "dock"]]);
    expect(where("Call map(){return the rack}.\n")).toEqual([[1, 23, "rack", "dock"]]);
    expect(where("[map](/q?mode=:badge[hub]{color=red})\n")).toEqual([]);
    expect(where(`[map](/map "Try :badge[hub]{title='Rack guide'}")\n`)).toEqual([]);
    expect(where(`[Map](/map){title="Use :badge[Status]{title='Rack guide'} now"}\n`)).toHaveLength(
      1,
    );
  });

  it("reads a quoted YAML value without its comment, and skips `className`", () => {
    expect(where('::card\n---\ntitle: "Buy a day pass." # annual\n---\n::\n')).toEqual([]);
    expect(where('::div{className="Rack Box"}\n::\n')).toEqual([]);
  });

  it("keeps offsets in CRLF files", () => {
    const lf =
      '::card{title="Rack guide"}\n---\ntitle: A hub\n---\nA rack :badge[hub]{title="Hub"}.\n::\n';
    const crlf = lf.replace(/\n/g, "\r\n");
    expect(maskMarkdown(lf)).toHaveLength(lf.length);
    expect(maskMarkdown(crlf)).toBe(maskMarkdown(lf).replace(/\n/g, "\r\n"));
    expect(where(crlf)).toEqual(where(lf));
  });
});
