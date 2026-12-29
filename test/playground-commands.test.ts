import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vite-plus/test";

// Nuxt adds `server` to `import.meta`, and the docs app's types aren't part of this project.
declare global {
  interface ImportMeta {
    server?: boolean;
  }
}

const readGlossary = vi.hoisted(() => vi.fn());
vi.mock("../src/glossary-text.ts", async (original) => {
  const module = await original<typeof import("../src/glossary-text.ts")>();
  readGlossary.mockImplementation(module.readGlossary);
  return { ...module, readGlossary };
});

const GLOSSARY = ".agents/glossary.md";
const sample = Object.fromEntries(
  [GLOSSARY, "docs/riding.md", "locales/en.json", "src/components/CheckoutCard.vue"].map((path) => [
    path,
    readFileSync(new URL(`../docs/playground/bike-share/${path}`, import.meta.url), "utf8"),
  ]),
);

/** What a playground that has read nothing yet reports. */
async function fresh(files: Record<string, string>) {
  vi.resetModules();
  const { findAll } = await import("../docs/app/playground/commands.ts");
  return findAll(files);
}

beforeEach(() => vi.resetModules());

it("reads an unchanged glossary once, and reports what a new page reports", async () => {
  const { findAll } = await import("../docs/app/playground/commands.ts");
  readGlossary.mockClear();
  await findAll(sample);
  const edited = {
    ...sample,
    "docs/riding.md": `${sample["docs/riding.md"]}\nAsk the customer to use the rack.\n`,
  };
  const again = await findAll(edited);
  expect(readGlossary).toHaveBeenCalledTimes(1);
  expect(again.findings.length).toBeGreaterThan((await fresh(sample)).findings.length);
  expect(again).toEqual(await fresh(edited));
});

it("follows each edit of the glossary, into an error and back", async () => {
  const { findAll } = await import("../docs/app/playground/commands.ts");
  const broken = { ...sample, [GLOSSARY]: `${sample[GLOSSARY]}\nColour: blue\n` };
  const before = await findAll(sample);
  const errors = await findAll(broken);
  expect(errors.findings.map((finding) => finding.source)).toContain("glosslint doctor");
  expect(errors).toEqual(await fresh(broken));
  expect(await findAll(broken)).toEqual(errors);
  expect(await findAll(sample)).toEqual(before);
});
