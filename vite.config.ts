import vue from "@vitejs/plugin-vue";
import { build } from "vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  // ESM only, with types, and publint fails the build on a broken package.json.
  pack: {
    plugins: [
      {
        name: "glosslint-console",
        async load(id) {
          if (!id.endsWith("/vue/console.ts?raw")) return;
          const result = await build({
            configFile: false,
            plugins: [vue({ features: { customElement: true } })],
            define: { "process.env.NODE_ENV": JSON.stringify("production") },
            build: {
              write: false,
              lib: { entry: "vue/console.ts", formats: ["es"] },
              rolldownOptions: { output: { codeSplitting: false, minify: true } },
            },
          });
          const chunk = Array.isArray(result) ? result[0] : result;
          const output = chunk && "output" in chunk ? chunk.output : undefined;
          if (output?.length !== 1 || output[0]?.type !== "chunk")
            throw new Error("Expected one Console module.");
          return `export default ${JSON.stringify(output[0].code)}`;
        },
      },
    ],
    entry: {
      index: "src/index.ts",
      eslint: "src/eslint.ts",
      oxlint: "src/oxlint.ts",
      x18n: "src/x18n.ts",
      nuxt: "src/nuxt.ts",
      vitehub: "src/vitehub.ts",
      "vitehub/operations": "src/vitehub/operations.ts",
      "presets/tech": "src/presets/tech.ts",
      "presets/inclusive": "src/presets/inclusive.ts",
      cli: "src/cli.ts",
    },
    format: ["esm"],
    platform: "node",
    // The peers come from the user's project, as do Node's built-ins.
    deps: {
      neverBundle: [
        /^node:/,
        /^eslint(\/|$)/,
        /^oxlint(\/|$)/,
        /^@x18n\/core(\/|$)/,
        /^@nuxt\/(kit|schema|eslint)(\/|$)/,
      ],
    },
    fixedExtension: true,
    dts: true,
    clean: true,
    publint: true,
  },
  test: {
    include: ["test/**/*.test.ts"],
    exclude: ["test/dist.test.ts", "test/nuxt/e2e.test.ts"],
  },
  staged: {
    "*": "vp check --fix",
  },
  // docs/ is a Nuxt app with its own style, checked by its build.
  // Glossary files put a field right after a list, which a Markdown formatter indents into the list.
  fmt: {
    ignorePatterns: [
      "**/dist/**",
      "**/.cache/**",
      "**/.nuxt/**",
      "docs/**",
      "**/.agents/glossary.md",
      "test/fixtures/glossary/**",
      "test/fixtures/cli/doctor/**",
      "test/fixtures/cli/glossary/glossaries/**",
      "test/fixtures/oxlint/glossary/**",
    ],
  },
  lint: {
    ignorePatterns: ["**/dist/**", "**/.cache/**", "**/.nuxt/**", "docs/**"],
    options: { typeAware: true, typeCheck: false },
    rules: {
      "typescript/no-explicit-any": "error",
      "typescript/no-unnecessary-type-assertion": "error",
    },
    overrides: [{ files: ["src/**"], rules: { "typescript/no-unnecessary-condition": "error" } }],
  },
});
