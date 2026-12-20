import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { defineNuxtModule, tryResolveModule, useLogger } from "@nuxt/kit";
import { type GlosslintNuxtOptions, setupGlosslint } from "./nuxt/setup.ts";

export type { GlosslintNuxtOptions as ModuleOptions } from "./nuxt/setup.ts";

async function resolveParser(name: string, roots: readonly string[]): Promise<string | undefined> {
  const from = [
    ...roots.map((root) => pathToFileURL(join(root, "package.json"))),
    new URL(import.meta.url),
  ];
  const file = await tryResolveModule(name, from);
  return file ? pathToFileURL(file).href : undefined;
}

/**
 * The `glosslint/nuxt` module: checks the glossary when Nuxt starts and adds glosslint to the ESLint
 * config `@nuxt/eslint` generates, with the `@nuxtjs/i18n` source locale's files. Dev only: it adds no
 * runtime code.
 */
export default defineNuxtModule<GlosslintNuxtOptions>({
  meta: { name: "glosslint", configKey: "glosslint", compatibility: { nuxt: ">=4.0.0" } },
  moduleDependencies: {
    "@nuxt/eslint": { optional: true },
    "@nuxtjs/i18n": { optional: true },
  },
  async setup(options, nuxt) {
    const roots = [...new Set([nuxt.options.rootDir, nuxt.options.workspaceDir])];
    setupGlosslint(
      options,
      nuxt,
      {
        // dist/nuxt.mjs sits next to dist/eslint.mjs, the `glosslint/eslint` entry.
        eslint: new URL("./eslint.mjs", import.meta.url).href,
        jsoncParser: await resolveParser("jsonc-eslint-parser", roots),
        yamlParser: await resolveParser("yaml-eslint-parser", roots),
      },
      useLogger("glosslint"),
    );
  },
});
