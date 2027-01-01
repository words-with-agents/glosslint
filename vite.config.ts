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
          if (!id.endsWith("/vue/Console.vue")) return;
          const compiler = vue();
          const result = await build({
            configFile: false,
            plugins: [
              compiler,
              {
                name: "glosslint-viewer-production",
                buildStart() {
                  // vp pack can run in development. Keep the build machine's filenames out of the viewer.
                  compiler.api!.options.isProduction = true;
                  compiler.api!.options.devToolsEnabled = false;
                },
              },
            ],
            define: { "process.env.NODE_ENV": JSON.stringify("production") },
            build: {
              write: false,
              lib: { entry: id, formats: ["es"] },
              rolldownOptions: {
                external: ["vue"],
                output: { codeSplitting: false, minify: true },
              },
            },
          });
          const chunk = Array.isArray(result) ? result[0] : result;
          const output = chunk && "output" in chunk ? chunk.output : undefined;
          const script = output?.find((file) => file.type === "chunk");
          const styles = output?.find(
            (file) => file.type === "asset" && file.fileName.endsWith(".css"),
          );
          if (!script || styles?.type !== "asset")
            throw new Error("Missing Console component or styles.");
          this.emitFile({ type: "asset", fileName: "console.css", source: styles.source });
          return `import "./console.css";\n${script.code}`;
        },
        resolveId(id) {
          if (id === "./console.css") return { id, external: true };
        },
      },
    ],
    entry: {
      index: "src/index.ts",
      eslint: "src/eslint.ts",
      oxlint: "src/oxlint.ts",
      x18n: "src/x18n.ts",
      nuxt: "src/nuxt.ts",
      console: "vue/console.ts",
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
      onlyBundle: ["cac", "fdir", "picomatch", "scule", "tinyglobby", "yaml"],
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
