import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import glosslintConsole from "../src/vitehub.ts";
import { run } from "./cli/run.ts";

const roots: string[] = [];
function project() {
  const root = mkdtempSync(join(tmpdir(), "glosslint-console-"));
  roots.push(root);
  cpSync(new URL("../examples/basic/", import.meta.url), root, { recursive: true });
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("glosslint/vitehub", () => {
  it("reports the CLI findings by term and leaves source lines out of the server module", async () => {
    const root = project();
    const plugin = glosslintConsole({ root, files: ["docs", ".agents/glossary.md"] });
    const section = plugin.vitehub.consoleSections[0]!;
    expect(section.id).toBe("glosslint");
    expect(section.view.detail).toMatchObject({ kind: "spec", version: 1 });
    const [entry] = await plugin.vitehub.operations();
    const reads = await entry!.load!();
    expect(reads).toMatchObject([
      { name: section.view.operation, kind: "read", section: "glosslint" },
      { name: section.view.detail.operation, kind: "read", section: "glosslint" },
    ]);
    const result = await run(["check", "docs", "--format", "json"], root);
    const { findings } = JSON.parse(result.stdout);
    expect(findings).toHaveLength(6);
    const source = readFileSync(entry!.module, "utf8");
    expect(source).not.toContain("Unlock a bike");
    expect(source).not.toContain(root);
    for (const finding of findings) {
      expect(source).toContain(finding.text);
      expect(source).toContain(`${finding.file}:${finding.line}:${finding.column}`);
    }
  });

  it("counts every occurrence, limits the detail and refreshes on the next build", async () => {
    const root = project();
    const file = join(root, "guide.md");
    const text = "Use a rack.\n\n".repeat(51);
    writeFileSync(file, text);
    const plugin = glosslintConsole({ root, files: ["guide.md"] });
    const [entry] = await plugin.vitehub.operations();
    const source = readFileSync(entry!.module, "utf8");
    expect(source).toContain('"count":51');
    expect(source.match(/guide\.md:/g)).toHaveLength(50);
    expect(readFileSync(file, "utf8")).toBe(text);
    writeFileSync(file, "Use a dock.");
    await plugin.vitehub.operations();
    expect(readFileSync(entry!.module, "utf8")).not.toContain("guide.md:");
  });
});
