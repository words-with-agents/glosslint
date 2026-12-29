import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { GlosslintConfigError } from "../../src/errors.ts";
import { fromGlossary, readGlossary } from "../../src/glossary.ts";
import { doctorGlossaries, fromGlossaries } from "../../src/glossary-tree.ts";
import { createMatcher } from "../../src/matcher.ts";
import tech from "../../src/presets/tech.ts";

const projects: string[] = [];
afterEach(() => {
  for (const project of projects.splice(0)) rmSync(project, { recursive: true, force: true });
});

/** A temporary project with a glossary at each folder, `""` for the root, holding `# Glossary` and `body`. */
function project(glossaries: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "glosslint-tree-"));
  projects.push(root);
  for (const [folder, body] of Object.entries(glossaries)) {
    const file = join(root, folder, ".agents/glossary.md");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `# Glossary\n\n${body}`);
  }
  return root;
}

const at = (root: string, ...folders: string[]) =>
  folders.map((folder) => join(root, folder, ".agents/glossary.md"));
const names = (root: string, file: string) =>
  fromGlossaries({ root })
    .corpusFor(join(root, file))
    .terms.map((term) => term.term);
const messages = (root: string, file: string, text: string) =>
  createMatcher(fromGlossaries({ root }).corpusFor(join(root, file)))
    .check(text)
    .map((finding) => finding.message);

describe("fromGlossaries", () => {
  it("finds every glossary under the root, skipping node_modules, and chains them root first", () => {
    const root = project({
      "": "## Queue\n",
      "packages/queue": "## Job\n",
      "packages/queue/src/workers": "## Worker\n",
      "node_modules/dep": "## Dep\n",
    });
    const tree = fromGlossaries({ root });
    expect(tree.files).toEqual(at(root, "", "packages/queue", "packages/queue/src/workers").sort());
    expect(tree.chainFor(join(root, "packages/queue/src/workers/run.ts"))).toEqual(
      at(root, "", "packages/queue", "packages/queue/src/workers"),
    );
    expect(tree.chainFor(join(root, "packages/queue/README.md"))).toEqual(
      at(root, "", "packages/queue"),
    );
    expect(tree.chainFor(join(root, "packages/cron/index.ts"))).toEqual(at(root, ""));
    expect(tree.chainFor("packages/queue/README.md")).toEqual(at(root, "", "packages/queue"));
  });

  it("checks Only in paths from each glossary's own folder", () => {
    const root = project({
      "": "## Dock\nOnly in: labels.ts\n",
      app: "## Station\nOnly in: labels.ts\n",
    });
    writeFileSync(join(root, "labels.ts"), "");
    expect(
      doctorGlossaries({ root }).reports.map((report) => report.problems.map((p) => p.code)),
    ).toEqual([[], ["GLOSSLINT_C013"]]);
    writeFileSync(join(root, "app/labels.ts"), "");
    const terms = fromGlossaries({ root }).corpusFor("app/ui.ts").terms;
    expect(terms.map((term) => term.onlyIn?.[0]?.path)).toEqual([
      join(root, "labels.ts"),
      join(root, "app/labels.ts"),
    ]);
  });

  it("applies a glossary to the folders it Covers, at the covered folder's depth", () => {
    const root = project({
      "": "## Queue\n",
      "packages/queue": "Covers: docs/content/queue\n\n## Job\n",
      docs: "## Page\n",
    });
    const tree = fromGlossaries({ root });
    expect(tree.chainFor(join(root, "docs/content/queue/intro.md"))).toEqual(
      at(root, "", "docs", "packages/queue"),
    );
    expect(tree.chainFor(join(root, "docs/content/cron/intro.md"))).toEqual(at(root, "", "docs"));
  });

  it("applies a Covers path to everything under it, but not to uncovered siblings", () => {
    const root = project({ bikes: "Covers: docs/rides, docs/index.md\n\n## Dock\n" });
    const tree = fromGlossaries({ root });
    expect(tree.chainFor("docs/rides/a.md")).toEqual(at(root, "bikes"));
    expect(tree.chainFor("docs/other.md")).toEqual([]);
    expect(tree.corpusFor("docs/rides/deep/b.md").terms[0]?.term).toBe("Dock");
    expect(tree.chainFor("docs/other/c.md")).toEqual([]);
    expect(tree.chainFor("docs/index.md")).toEqual(at(root, "bikes"));
  });

  it("starts a fresh chain at Parent: none", () => {
    const root = project({
      "": "## Queue\n",
      "examples/basic": "Parent: none\n\n## Dock\n",
      "examples/basic/docs": "## Station\n",
    });
    expect(fromGlossaries({ root }).chainFor(join(root, "examples/basic/docs/a.md"))).toEqual(
      at(root, "examples/basic", "examples/basic/docs"),
    );
    expect(names(root, "examples/basic/docs/a.md")).toEqual(["Dock", "Station"]);
  });

  it("gives one corpus object per chain", () => {
    const root = project({ "": "## Queue\n", "packages/queue": "## Job\n" });
    const tree = fromGlossaries({ root });
    const a = tree.corpusFor(join(root, "packages/queue/a.ts"));
    expect(tree.corpusFor(join(root, "packages/queue/src/b.ts"))).toBe(a);
    expect(tree.corpusFor(join(root, "c.ts"))).not.toBe(a);
  });

  it("reads one glossary into the corpus fromGlossary gives", () => {
    const body =
      "Presets: tech\nAllow: roof rack\nCasing: label sentence\n\n## Dock\nAvoid: rack\n\n## Day Pass (DP)\nCase: context\n";
    const root = project({ "": body });
    const corpus = fromGlossaries({ root }).corpusFor(join(root, "docs/a.md"));
    expect(corpus).toEqual(fromGlossary(join(root, ".agents/glossary.md")));
    expect(corpus).toEqual(readGlossary(`# Glossary\n\n${body}`).corpus);
  });

  it("lets the nearest glossary replace a term whole", () => {
    const root = project({
      "": "## Queue\nWhat: A list of jobs.\nAvoid: line\n",
      "packages/queue": "## Queue\nWhat: The queue primitive.\n",
    });
    const terms = fromGlossaries({ root }).corpusFor(join(root, "packages/queue/a.ts")).terms;
    expect(terms).toEqual([{ term: "Queue", description: "The queue primitive." }]);
    expect(messages(root, "packages/queue/a.ts", "Wait in line")).toEqual([]);
    expect(messages(root, "a.ts", "Wait in line")).toEqual([
      'Use "queue" instead of "line". Queue: A list of jobs.',
    ]);
  });

  it("joins Allow and lets the nearest Casing win per kind", () => {
    const root = project({
      "": "Allow: roof rack\nCasing: label sentence, header upper\n",
      "packages/queue": "Allow: bike rack\nCasing: label title\n",
    });
    const corpus = fromGlossaries({ root }).corpusFor(join(root, "packages/queue/a.ts"));
    expect(corpus.allow).toEqual(["roof rack", "bike rack"]);
    expect(corpus.casing).toEqual({ label: "title", header: "upper" });
  });

  it("keeps a term when an avoid phrase differs by an ampersand", () => {
    const root = project({ "": "## Bike Gear\n", app: "## Shop\nAvoid: Bike & Gear\n" });
    expect(names(root, "app/a.md")).toEqual(["Bike Gear", "Shop"]);
    expect(doctorGlossaries({ root }).overrides).toEqual([]);
    expect(messages(root, "app/a.md", "Bike & Gear")).toEqual([
      'Use "Shop" instead of "Bike & Gear".',
    ]);
  });

  it("lifts an inherited avoid phrase only when the nearer term has the same ampersand", () => {
    const root = project({
      "": "## Shop\nAvoid: Bike & Gear\n",
      plain: "## Bike Gear\n",
      exact: "## Bike & Gear\n",
    });
    expect(messages(root, "exact/a.md", "Bike & Gear")).toEqual([]);
    expect(messages(root, "plain/a.md", "Bike & Gear")).toEqual([
      'Use "Shop" instead of "Bike & Gear".',
    ]);
    expect(doctorGlossaries({ root }).overrides.map((override) => override.term)).toEqual([
      "Bike & Gear",
    ]);
  });

  it("lifts an avoid word of the glossary above when a term below has its words", () => {
    const root = project({
      "": "## Dock\nAvoid: station\n",
      "packages/stations": "## Station\nWhat: A group of docks.\n",
    });
    expect(messages(root, "a.md", "Find a station")).toEqual(['Use "dock" instead of "station".']);
    expect(messages(root, "packages/stations/a.md", "Find a station")).toEqual([]);
  });

  it("drops a term of the glossary above when a term below avoids its words", () => {
    const root = project({
      "": "## Worker\nWhat: A process that runs jobs.\n",
      "packages/queue": "## Consumer\nAvoid: worker\n",
    });
    expect(names(root, "a.md")).toEqual(["Worker"]);
    expect(names(root, "packages/queue/a.md")).toEqual(["Consumer"]);
    expect(messages(root, "packages/queue/a.md", "Start a worker")).toEqual([
      'Use "consumer" instead of "worker".',
    ]);
  });

  it("drops a term above even when the glossary's own preset has it", () => {
    const root = project({
      "": "## Bitbucket\nWhat: Where the code lives.\n",
      "packages/forge": "Presets: tech\n\n## Forge\nAvoid: bitbucket\n",
    });
    expect(names(root, "packages/forge/a.md")).not.toContain("Bitbucket");
    expect(messages(root, "packages/forge/a.md", "Push to Bitbucket")).toEqual([
      'Use "Forge" instead of "Bitbucket".',
    ]);
  });

  it("keeps a dropped term out below, even when a deeper glossary loads a preset that has it", () => {
    const root = project({
      "": "## Bitbucket\nWhat: Where the code lives.\n",
      "packages/forge": "## Forge\nAvoid: bitbucket\n",
      "packages/forge/docs": "Presets: tech\n\n## Page\n",
      "packages/forge/docs/api": "## Bitbucket\nWhat: The service the API calls.\n",
    });
    expect(names(root, "packages/forge/docs/a.md")).not.toContain("Bitbucket");
    expect(messages(root, "packages/forge/docs/a.md", "Push to Bitbucket")).toEqual([
      'Use "Forge" instead of "Bitbucket".',
    ]);
    expect(names(root, "packages/forge/docs/api/a.md")).toContain("Bitbucket");
    expect(
      doctorGlossaries({ root }).overrides.map((entry) => `${entry.kind} ${entry.term}`),
    ).toEqual(["drop Forge", "unavoid Bitbucket"]);
  });

  it("loads a preset once, so a term the root writes over it stays", () => {
    const root = project({
      "": "Presets: tech\n\n## GitHub\nWhat: Where the code lives.\n",
      "packages/queue": "Presets: tech\n\n## Job\n",
    });
    const terms = fromGlossaries({ root }).corpusFor(join(root, "packages/queue/a.ts")).terms;
    expect(terms.find((term) => term.term === "GitHub")).toEqual({
      term: "GitHub",
      description: "Where the code lives.",
      case: "exact",
    });
    expect(terms).toHaveLength(tech.terms.length + 1);
  });

  it.each([
    [
      "new terms beside inherited ones",
      "## Dock\nAvoid: rack\n",
      "## Station\nAvoid: hub\n",
      "The hub has a rack",
      ['Use "station" instead of "hub".', 'Use "dock" instead of "rack".'],
    ],
    [
      "an abbreviation above taken by a nearer term",
      "## Human Help (HR.)\n\n## Dock\nCase: context\n",
      "## Hire Room (HR)\n",
      "Ask HR. Dock the bike",
      [],
    ],
    [
      "an avoid word above that a nearer term avoids too",
      "## Dock\nAvoid: rack\n",
      "## Stand\nAvoid: rack\n",
      "The rack",
      ['Use "stand" instead of "rack".'],
    ],
    [
      "an avoid word above that is a form of a nearer term",
      "## Static Page\nAvoid: pre-rendered\n",
      "## Prerendering\n",
      "It is pre-rendered",
      ['"pre-rendered" is spelled "prerendered".'],
    ],
    [
      "a nearer avoid word that is a form of a term above",
      "## Prerendering\n",
      "## Static Page\nAvoid: pre-rendered\n",
      "It is pre-rendered",
      ['"pre-rendered" is spelled "prerendered".'],
    ],
    [
      "a period above that a nearer avoid word leaves out",
      "## Hour\nAvoid: hrs.\n\n## Dock\nCase: context\n",
      "## Time\nAvoid: hrs\n",
      "It takes hrs. Dock the bike",
      ['Use "time" instead of "hrs".'],
    ],
    [
      "a period above that ends no sentence",
      "## Hour\nAvoid: hrs.\n\n## Dock\nCase: context\n",
      "## Day\n",
      "It takes hrs. Dock the bike",
      ['Use "hour" instead of "hrs.".', '"Dock" is written "dock" in sentences.'],
    ],
    [
      "a nearer Allow over an avoid word above",
      "## Dock\nAvoid: rack\n",
      "Allow: roof rack\n\n## Day\n",
      "A roof rack, a rack",
      ['Use "dock" instead of "rack".'],
    ],
    [
      "a nearer camel-case name",
      "## Dock\n",
      "## bikeShare\nCase: exact\n",
      "Use BikeShare",
      ['"BikeShare" is written "bikeShare".'],
    ],
    [
      "a nearer avoid phrase longer than any above",
      "## Dock\n",
      "## Station\nAvoid: big bike hub\n",
      "Find a big bike hub",
      ['Use "station" instead of "big bike hub".'],
    ],
    [
      "a preset only the nearer glossary loads",
      "## Dock\n",
      "Presets: tech\n\n## Day\n",
      "On Github",
      ['"Github" is written "GitHub".'],
    ],
  ])("matches %s as one corpus does", (_, above, nearer, text, expected) => {
    // The same glossary one level deeper reads its chain through two merged levels.
    const root = project({ "": above, app: nearer, lib: "## Zorb\n", "lib/app": nearer });
    const tree = fromGlossaries({ root });
    for (const folder of ["app", "lib/app"]) {
      const corpus = tree.corpusFor(join(root, folder, "a.md"));
      const found = createMatcher(corpus).check(text, "sentence");
      expect(found.map((finding) => finding.message)).toEqual(expected);
      expect(found).toEqual(createMatcher({ ...corpus }).check(text, "sentence"));
    }
  });

  it("keeps a dropped term that a nearer glossary defines again when a deeper one loads its preset", () => {
    const root = project({
      "": "## Bitbucket\n",
      forge: "## Forge\nAvoid: bitbucket\n",
      "forge/api": "## Bitbucket\n",
      "forge/api/docs": "Presets: tech\n\n## Page\n",
    });
    expect(names(root, "forge/api/docs/a.md")).toContain("Bitbucket");
  });

  it("keeps the terms and avoid words of sibling folders apart", () => {
    const root = project({
      "": "## Dock\n",
      a: "## Job\nAvoid: task\n",
      b: "## Step\nAvoid: task\n",
      c: "## Page\n",
    });
    expect(messages(root, "a/a.md", "A task")).toEqual(['Use "job" instead of "task".']);
    expect(messages(root, "b/a.md", "A task")).toEqual(['Use "step" instead of "task".']);
    expect(messages(root, "c/a.md", "A task")).toEqual([]);
    expect(names(root, "c/a.md")).toEqual(["Dock", "Page"]);
  });

  it("throws GLOSSLINT_C009 for the root glossary when there is none", () => {
    const root = mkdtempSync(join(tmpdir(), "glosslint-tree-"));
    projects.push(root);
    expect(() => fromGlossaries({ root })).toThrow(GlosslintConfigError);
    expect(() => fromGlossaries({ root })).toThrow(/GLOSSLINT_C009|No glossary/);
  });

  it("does not follow a symlinked .agents folder at the root", () => {
    const root = project({});
    const elsewhere = project({ "": "## Job\n" });
    symlinkSync(join(elsewhere, ".agents"), join(root, ".agents"));
    expect(() => fromGlossaries({ root })).toThrow(
      expect.objectContaining({ code: "GLOSSLINT_C009" }),
    );
  });
});

describe("Covers and Parent", () => {
  it.each(["+(drafts|guides)", "@(drafts|guides)", "!(drafts|guides)"])(
    "rejects %s as a Covers folder",
    (pattern) => {
      expect(readGlossary(`# Glossary\n\nCovers: docs/${pattern}\n`).problems).toMatchObject([
        { code: "GLOSSLINT_G006", line: 3 },
      ]);
    },
  );

  it("reads both as corpus fields and checks their values", () => {
    const fields = "Covers: docs/queue, ./docs/jobs/\nParent: none\n";
    expect(readGlossary(`# Glossary\n\n${fields}`).problems).toEqual([]);
    expect(
      readGlossary("# Glossary\n\nCovers: ../other, docs/*\nParent: root\n").problems.map(
        (problem) => `${problem.code} ${problem.line} ${problem.why}`,
      ),
    ).toEqual([
      'GLOSSLINT_G006 3 "../other" in Covers is not a folder under the root.',
      'GLOSSLINT_G006 3 "docs/*" in Covers is not a folder under the root.',
      'GLOSSLINT_G006 4 Parent is "root".',
    ]);
    expect(
      readGlossary("# Glossary\n\nCovers: C:/docs, C:\\docs, ..\\outside, .\n").problems.map(
        (problem) => problem.why,
      ),
    ).toEqual([
      '"C:/docs" in Covers is not a folder under the root.',
      '"C:\\docs" in Covers is not a folder under the root.',
      '"..\\outside" in Covers is not a folder under the root.',
    ]);
  });
});

describe("doctorGlossaries", () => {
  it("attributes a drop to the glossary effective at the same depth", () => {
    const root = project({
      "": "## Worker\n",
      "docs/tasks": "## Worker\nWhat: A docs worker.\n",
      "packages/tasks": "Covers: docs/tasks\n\n## Task\nAvoid: worker\n",
    });
    const [base, docs, pkg] = at(root, "", "docs/tasks", "packages/tasks");
    expect(names(root, "docs/tasks/index.md")).toEqual(["Task"]);
    expect(doctorGlossaries({ root }).overrides).toEqual([
      {
        kind: "term",
        file: docs,
        line: 3,
        term: "Worker",
        over: { file: base, line: 3, term: "Worker" },
      },
      {
        kind: "drop",
        file: pkg,
        line: 5,
        term: "Task",
        over: { file: base, line: 3, term: "Worker" },
      },
      {
        kind: "drop",
        file: pkg,
        line: 5,
        term: "Task",
        over: { file: docs, line: 3, term: "Worker" },
      },
    ]);
  });

  it("reports a replacement but not a drop for a key defined in the same glossary", () => {
    const root = project({
      "": "## Checkout\n",
      pkg: "## Checkout\nWhat: The child definition.\nAvoid: check-out\n",
    });
    const [base, pkg] = at(root, "", "pkg");
    expect(fromGlossaries({ root }).corpusFor("pkg/index.md").terms).toMatchObject([
      { term: "Checkout", description: "The child definition." },
    ]);
    expect(doctorGlossaries({ root }).overrides).toEqual([
      {
        kind: "term",
        file: pkg,
        line: 3,
        term: "Checkout",
        over: { file: base, line: 3, term: "Checkout" },
      },
    ]);
  });

  it("reports G010 when two glossaries reach one folder at the same depth with the same term", () => {
    const root = project({
      "": "## Queue\n",
      "docs/queue": "## Job\nWhat: A docs job.\n",
      "packages/queue": "Covers: docs/queue\n\n## Job\nWhat: A queued job.\n",
    });
    const { reports } = doctorGlossaries({ root });
    expect(
      reports.map((report) => [
        report.file,
        report.problems.map((problem) => `${problem.code} ${problem.line} ${problem.why}`),
      ]),
    ).toEqual([
      [join(root, ".agents/glossary.md"), []],
      [join(root, "docs/queue/.agents/glossary.md"), []],
      [
        join(root, "packages/queue/.agents/glossary.md"),
        [
          'GLOSSLINT_G010 5 "Job" is also a term of docs/queue/.agents/glossary.md, and both glossaries reach docs/queue at the same depth, so neither is nearer.',
        ],
      ],
    ]);
  });

  it("reports a same-depth conflict even when an Only in path is missing", () => {
    const root = project({
      a: "Covers: b\n\n## Dock\nOnly in: missing.ts\n",
      b: "## Dock\n",
    });
    const { reports } = doctorGlossaries({ root });
    expect(reports.flatMap(({ problems }) => problems.map(({ code }) => code))).toEqual([
      "GLOSSLINT_C013",
      "GLOSSLINT_G010",
    ]);
    expect(() => fromGlossaries({ root })).toThrow(
      expect.objectContaining({ code: "GLOSSLINT_C013" }),
    );
  });

  it("lists a dropped term once, at the glossary that drops it", () => {
    const root = project({
      "": "## Job\n",
      pkg: "## Task\nAvoid: job\n",
      "pkg/docs": "## Step\nAvoid: job\n",
    });
    expect(
      doctorGlossaries({ root }).overrides.map((override) => `${override.kind} ${override.term}`),
    ).toEqual(["drop Task"]);
  });

  it("lists every term above that avoids a term's words, from the root to the nearest", () => {
    const root = project({
      "": "## Dock\nAvoid: station, Station\n",
      pkg: "## Hub\nAvoid: station\n",
      "pkg/a": "## Station\n",
      "pkg/b": "## Station\n",
    });
    expect(
      doctorGlossaries({ root }).overrides.map(({ kind, file, over }) => [kind, file, over.term]),
    ).toEqual(
      at(root, "pkg/a", "pkg/b").flatMap((file) => [
        ["unavoid", file, "Dock"],
        ["unavoid", file, "Hub"],
      ]),
    );
  });

  it("lists each override of a glossary above", () => {
    const root = project({
      "": "## Queue\n\n## Worker\n\n## Dock\nAvoid: station\n",
      "packages/queue":
        "## Queue\nWhat: The primitive.\n\n## Consumer\nAvoid: worker\n\n## Station\n",
    });
    const above = join(root, ".agents/glossary.md");
    const file = join(root, "packages/queue/.agents/glossary.md");
    expect(doctorGlossaries({ root }).overrides).toEqual([
      { kind: "term", file, line: 3, term: "Queue", over: { file: above, line: 3, term: "Queue" } },
      {
        kind: "drop",
        file,
        line: 6,
        term: "Consumer",
        over: { file: above, line: 5, term: "Worker" },
      },
      {
        kind: "unavoid",
        file,
        line: 9,
        term: "Station",
        over: { file: above, line: 7, term: "Dock" },
      },
    ]);
  });
});
