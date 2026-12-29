import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { describe, expect, it, vi } from "vite-plus/test";
import { loadCorpus } from "../../src/cli-corpus.ts";
import { bikeDir, glossaryDir, namedCorpusDir, run } from "./run.ts";

vi.mock(import("node:fs"), async (original) => {
  const fs = await original();
  return { ...fs, existsSync: vi.fn(fs.existsSync) };
});

const terms = async (cwd: string, options?: { corpus?: string; glossary?: string }) =>
  (await loadCorpus(cwd, options)).corpus.terms.map((term) => term.term);

describe("loading the corpus", () => {
  it("reads .agents/glossary.md by default", async () => {
    expect(await terms(glossaryDir)).toEqual(["Dock", "Station"]);
    const { code, stdout } = await run(["docs"], glossaryDir);
    expect(code).toBe(1);
    expect(stdout).toContain('[GLOSSLINT_AVOID] "rack" in docs/riding.md:3:22');
  });

  it("reads --glossary instead of the default, and --corpus instead of any glossary", async () => {
    expect(await terms(glossaryDir, { glossary: "glossaries/kiosk.md" })).toEqual(["Kiosk"]);
    const corpus = join(bikeDir, "corpus.ts");
    expect(await terms(glossaryDir, { corpus })).toContain("eBike");
    expect(await terms(namedCorpusDir, { corpus: "glosslint.config.mjs" })).toEqual(["Kiosk"]);
  });

  it("keeps Only in paths and reasons in print and explain", async () => {
    const dir = mkdtempSync(join(tmpdir(), "glosslint-print-"));
    try {
      const file = join(dir, "glossary.md");
      const args = ["--glossary", "glossary.md"];
      writeFileSync(file, "# Glossary\n\n## Dock\nOnly in: labels.ts: Use labels.\n");
      expect((await run(["print", ...args], dir)).stderr).toContain("GLOSSLINT_C013");
      writeFileSync(join(dir, "labels.ts"), "");
      const json = await run(["print", "--format", "json", ...args], dir);
      expect(JSON.parse(json.stdout).terms[0].onlyIn).toEqual([
        { path: join(dir, "labels.ts"), why: "Use labels." },
      ]);
      for (const command of [["print"], ["explain", "Dock"]])
        expect((await run([...command, ...args], dir)).stdout).toContain(
          "Only in: labels.ts: Use labels.",
        );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("resolves a package specifier given to --corpus from the folder's node_modules", async () => {
    const dir = mkdtempSync(join(tmpdir(), "glosslint-specifier-"));
    try {
      const pkg = join(dir, "node_modules", "acme-glossary");
      mkdirSync(pkg, { recursive: true });
      writeFileSync(
        join(pkg, "package.json"),
        JSON.stringify({
          name: "acme-glossary",
          type: "module",
          exports: { "./corpus": "./corpus.mjs" },
        }),
      );
      writeFileSync(
        join(pkg, "corpus.mjs"),
        'export default { kind: "glosslint.corpus", terms: [{ term: "Kiosk" }], allow: [] };\n',
      );
      const loaded = await loadCorpus(dir, { corpus: "acme-glossary/corpus" });
      expect(loaded.corpus.terms.map((term) => term.term)).toEqual(["Kiosk"]);
      expect(loaded.file).toBe(join(pkg, "corpus.mjs"));
      expect(await run(["--corpus", "acme-glossary/missing"], dir)).toEqual({
        code: 2,
        stdout: "",
        stderr: `[GLOSSLINT_C009] The corpus module "acme-glossary/missing" does not exist.
╰▶ fix: Check the path given to --corpus, or install the package that exports it.
`,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("takes --glossary in test, print and explain", async () => {
    const args = ["--glossary", "glossaries/kiosk.md"];
    expect(await run(["test", ...args], glossaryDir)).toMatchObject({
      code: 0,
      stdout: "No term has examples.\n",
    });
    expect((await run(["print", ...args], glossaryDir)).stdout).toContain("## Kiosk");
    expect((await run(["explain", "terminal", ...args], glossaryDir)).code).toBe(0);
  });

  it("exits 2 with GLOSSLINT_USAGE when given both --corpus and --glossary", async () => {
    expect(await run(["--corpus", "a.ts", "--glossary", "b.md"], glossaryDir)).toEqual({
      code: 2,
      stdout: "",
      stderr: `[GLOSSLINT_USAGE] --corpus and --glossary both name the corpus.
╰▶ fix: Pass one of them: --glossary for a glossary file, --corpus for a module that exports a corpus.
`,
    });
  });

  it.each([
    ["pnpm-workspace.yaml", "packages: [docs, bikes]\n"],
    ["package.json", JSON.stringify({ workspaces: ["docs", "bikes"] })],
    ["package.json", "{}"],
    [".git", "gitdir: .worktree"],
  ])("keeps Covers relative to the project marked by %s", async (marker, content) => {
    const dir = mkdtempSync(join(tmpdir(), "glosslint-covers-"));
    const { existsSync: exists } = await vi.importActual<typeof import("node:fs")>("node:fs");
    // The test runner's temporary directory can itself be a Git checkout.
    vi.mocked(existsSync).mockImplementation(
      (path) =>
        (path === dir || (typeof path === "string" && path.startsWith(dir + sep))) && exists(path),
    );
    try {
      writeFileSync(join(dir, marker), content);
      const docs = join(dir, "docs");
      mkdirSync(join(docs, ".agents"), { recursive: true });
      if (content !== "{}") writeFileSync(join(docs, "package.json"), "{}");
      writeFileSync(join(docs, ".agents", "glossary.md"), "# Glossary\n\n## Station\n");
      mkdirSync(join(dir, "bikes", ".agents"), { recursive: true });
      writeFileSync(
        join(dir, "bikes", ".agents", "glossary.md"),
        "# Glossary\nCovers: docs\n\n## Rider\nAvoid: customer\n",
      );
      writeFileSync(join(docs, "README.md"), "Help a customer");
      for (const cwd of [dir, docs]) {
        const result = await run([], cwd);
        expect(result.code, result.stderr).toBe(1);
        expect(result.stdout).toContain("Rider");
      }
    } finally {
      vi.mocked(existsSync).mockReset();
      rmSync(dir, { force: true, recursive: true });
    }
  });

  it("uses each workspace package's glossary on a bare check, including from a subfolder", async () => {
    const dir = mkdtempSync(join(tmpdir(), "glosslint-workspace-"));
    try {
      writeFileSync(join(dir, "package.json"), JSON.stringify({ workspaces: ["packages/*"] }));
      for (const [name, term] of [
        ["bikes", "Rider"],
        ["trains", "Passenger"],
      ]) {
        const pkg = join(dir, "packages", name!);
        mkdirSync(join(pkg, ".agents"), { recursive: true });
        mkdirSync(join(pkg, "docs"));
        writeFileSync(
          join(pkg, ".agents", "glossary.md"),
          `# Glossary\n\n## ${term}\nAvoid: customer\n`,
        );
        writeFileSync(join(pkg, "docs", "README.md"), "# Help a customer");
      }
      const root = await run([], dir);
      expect(root.code, root.stderr).toBe(1);
      expect(root.stdout).toContain("packages/bikes/docs/README.md");
      expect(root.stdout).toContain("packages/trains/docs/README.md");
      expect(root.stdout).toContain("Rider");
      expect(root.stdout).toContain("Passenger");

      const nested = await run([], join(dir, "packages", "bikes", "docs"));
      expect(nested.code, nested.stderr).toBe(1);
      expect(nested.stdout).toContain("Rider");
      expect(nested.stdout).toContain("1 file");
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });

  it("exits 2 with GLOSSLINT_C009 when there is no glossary", async () => {
    for (const args of [["check"], ["test"], ["print"], ["explain", "dock"]]) {
      expect(await run(args, join(glossaryDir, "docs"))).toEqual({
        code: 2,
        stdout: "",
        stderr: `[GLOSSLINT_C009] No glossary at .agents/glossary.md.
╰▶ fix: Create .agents/glossary.md with \`# Glossary\` and a \`## Term\` section per term, or pass --glossary <path> or --corpus <module>.
`,
      });
    }
    const missing = await run(["--glossary", "nowhere.md"], glossaryDir);
    expect(missing.code).toBe(2);
    expect(missing.stderr).toMatch(
      /^\[GLOSSLINT_C009\] The glossary "nowhere\.md" does not exist\./,
    );
  });

  it("prints a glossary problem that blocks loading as a tree with path:line, and exits 2", async () => {
    expect(await run(["--glossary", "glossaries/broken.md", "docs"], glossaryDir)).toEqual({
      code: 2,
      stdout: "",
      stderr: `[GLOSSLINT_G004] glossaries/broken.md:4: "Parents" is not a field.
├▶ term: Dock
╰▶ fix: Use "What", "How", "Why", "Avoid", "Only in", "Good", "Bad", "Links", "Case", "Casing", "Translations", "Forms" or "Hints", or reword the line so it does not start with "Parents:". 1 more problem: run \`glosslint doctor --glossary glossaries/broken.md\` to list them.
`,
    });
  });
});
