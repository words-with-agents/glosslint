import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, isFileLoadingAllowed, normalizePath, resolveConfig } from "vite";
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
  it.each([{ deny: undefined }, { deny: ["**/private/**"] }])(
    "keeps the generated report outside Vite's client file serving (deny: %j)",
    async ({ deny }) => {
      const root = project();
      const plugin = glosslintConsole({ root, files: ["docs"] });
      const base = { root, configFile: false as const, server: { fs: { allow: [root], deny } } };
      const original = await resolveConfig(base, "serve");
      const config = await resolveConfig({ ...base, plugins: [plugin] }, "serve");
      const [entry] = await plugin.vitehub.operations();
      expect(config.server.fs.deny).toEqual([
        ...original.server.fs.deny,
        "**/.vitehub/glosslint/**",
      ]);
      expect(isFileLoadingAllowed(config, normalizePath(entry!.module))).toBe(false);
      expect(isFileLoadingAllowed(config, normalizePath(join(root, "index.ts")))).toBe(true);
      expect(await entry!.load!()).toMatchObject([
        { name: "glosslint.list", section: "glosslint" },
        { name: "glosslint.component", section: "glosslint" },
      ]);
    },
  );

  it("loads the generated module in the server environment only", async () => {
    const root = project();
    const plugin = glosslintConsole({ root, files: ["docs"] });
    const [entry] = await plugin.vitehub.operations();
    const id = normalizePath(entry!.module);
    const server = await createServer({
      root,
      configFile: false,
      plugins: [plugin],
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true },
    });
    try {
      expect(await server.environments.ssr.pluginContainer.load(id)).toBe(readFileSync(id, "utf8"));
      expect(await server.environments.client.pluginContainer.load(id)).toBeNull();
      expect(isFileLoadingAllowed(server.config, id)).toBe(false);
    } finally {
      await server.close();
    }
  });

  it("rejects Vite configurations that could publish the report", async () => {
    const root = project();
    const plugin = glosslintConsole({ root, files: ["docs"] });
    const base = { root, configFile: false as const, plugins: [plugin] };
    await expect(
      resolveConfig({ ...base, server: { fs: { strict: false } } }, "serve"),
    ).rejects.toThrow("strict filesystem protection");
    await expect(resolveConfig({ ...base, publicDir: ".vitehub" }, "build")).rejects.toThrow(
      "outside Vite's public directory",
    );
  });

  it("reports the CLI findings by term and leaves source lines out of the server module", async () => {
    const root = project();
    const plugin = glosslintConsole({ root, files: ["docs", ".agents/glossary.md"] });
    const section = plugin.vitehub.consoleSections[0]!;
    expect(section.id).toBe("glosslint");
    expect(section.view).toMatchObject({
      kind: "component",
      component: "glosslint.component",
      operation: "glosslint.list",
    });
    expect(section.view).not.toHaveProperty("detail");
    const [entry] = await plugin.vitehub.operations();
    const reads = await entry!.load!();
    expect(reads).toMatchObject([
      { name: section.view.operation, kind: "read", section: "glosslint" },
      { name: section.view.component, kind: "read", section: "glosslint" },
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

  it("counts every occurrence, limits each entry and refreshes on the next build", async () => {
    const root = project();
    const file = join(root, "guide.md");
    const text = "Use a rack.\n\n".repeat(51);
    writeFileSync(file, text);
    const plugin = glosslintConsole({ root, files: ["guide.md"] });
    const [entry] = await plugin.vitehub.operations();
    const source = readFileSync(entry!.module, "utf8");
    expect(source).toContain('"count":51');
    expect(source).toContain("1 more in the CLI");
    expect(source.match(/guide\.md:/g)).toHaveLength(50);
    expect(readFileSync(file, "utf8")).toBe(text);
    writeFileSync(file, "Use a dock.");
    await plugin.vitehub.operations();
    expect(readFileSync(entry!.module, "utf8")).not.toContain("guide.md:");
  });

  it("shows header casing that matches the table header autofix", async () => {
    const root = project();
    writeFileSync(
      join(root, "glossary.md"),
      "# Glossary\n\nCasing: header upper\n\n## Ride history\nCasing: label as-written\n",
    );
    writeFileSync(join(root, "guide.md"), "| Ride history |\n| --- |\n| Recent trips |\n");
    const plugin = glosslintConsole({ root, files: ["guide.md"], glossary: "glossary.md" });
    const [entry] = await plugin.vitehub.operations();
    const source = readFileSync(entry!.module, "utf8");
    const [rideHistory] = JSON.parse(
      source.split("export default operations(")[1]!.trim().slice(0, -1),
    );
    expect(rideHistory.findings).toContain("Ride history → RIDE HISTORY · Autofix");
    expect(rideHistory.casing).toEqual([
      { form: "Ride history", places: ["labels"] },
      { form: "RIDE HISTORY", places: ["headers"] },
      { form: "ride history", places: ["sentences"] },
    ]);
  });

  it("bounds the entry size without repeating the glossary for every finding", async () => {
    const root = project();
    writeFileSync(join(root, "guide.md"), "Use a rack.\n\n".repeat(51));
    writeFileSync(
      join(root, "glossary.md"),
      `## Dock\nWhat: A powered stand.\nAvoid:\n- rack: ${"🚲".repeat(66000)}\n`,
    );
    const plugin = glosslintConsole({ root, files: ["guide.md"], glossary: "glossary.md" });
    const [entry] = await plugin.vitehub.operations();
    const source = readFileSync(entry!.module, "utf8");
    const terms = JSON.parse(source.split("export default operations(")[1]!.trim().slice(0, -1));
    const [dock] = terms;
    expect(dock.count).toBe(51);
    expect(dock.findings.match(/guide\.md:/g)).toHaveLength(50);
    expect(dock.findings).toContain("1 more in the CLI");
    expect(Buffer.byteLength(JSON.stringify(dock))).toBeLessThanOrEqual(256 * 1024);
  });
});
