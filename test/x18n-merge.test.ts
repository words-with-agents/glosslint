import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";
import { mergeX18nGlossary, stringifyX18nGlossary } from "../src/x18n-merge.ts";

// The shape of nuxt/translations' glossary.yml: a header comment, then entries with translations.
const shared = `# Terminology shared by every locale, in x18n's \`glossary\` shape.
# Locale-specific decisions live in \`<locale>/glossary.yml\`.
- term: Nuxt
  doNotTranslate: true
- term: SSR
  note: server-side rendering
  doNotTranslate: true
# Concepts
- term: prerendering
  translations:
    fr: prérendu
    de: Prerendering
- term: route middleware
  translations:
    fr: middleware de route
    de: Routen-Middleware
  reviewed: 2026-11-01
`;

describe("mergeX18nGlossary", () => {
  it("matches by term in any case and with hyphens ignored, keeps translations and other fields, and adds new terms at the end", () => {
    const result = mergeX18nGlossary(shared, [
      { term: "Route-Middleware", note: "Runs before navigation." },
      { term: "Prerendering", note: "Rendering a route at build time." },
      { term: "Server route", note: "Answers HTTP requests at a path." },
    ]);
    expect(result.text).toBe(`# Terminology shared by every locale, in x18n's \`glossary\` shape.
# Locale-specific decisions live in \`<locale>/glossary.yml\`.
- term: Nuxt
  doNotTranslate: true
- term: SSR
  note: server-side rendering
  doNotTranslate: true
# Concepts
- term: prerendering
  note: Rendering a route at build time.
  translations:
    fr: prérendu
    de: Prerendering
- term: route middleware
  note: Runs before navigation.
  translations:
    fr: middleware de route
    de: Routen-Middleware
  reviewed: 2026-11-01
- term: Server route
  note: Answers HTTP requests at a path.
`);
    expect(result).toMatchObject({
      added: ["Server route"],
      updated: [
        { term: "route middleware", from: "Route-Middleware", fields: ["note"] },
        { term: "prerendering", from: "Prerendering", fields: ["note"] },
      ],
      unchanged: [],
      conflicts: [],
    });
  });

  it("matches by a source-locale form of the glossary's term or of the file's entry", () => {
    const ours = mergeX18nGlossary(shared, [
      { term: "Prerender", forms: { en: ["prerendering", "prerendered"] } },
    ]);
    expect(ours.added).toEqual([]);
    expect(parse(ours.text)[2]).toEqual({
      term: "prerendering",
      translations: { fr: "prérendu", de: "Prerendering" },
      forms: { en: ["prerendering", "prerendered"] },
    });
    const theirs = mergeX18nGlossary("- term: prerendering\n  forms:\n    en: [Prerender]\n", [
      { term: "prerender", note: "Render at build time." },
    ]);
    expect(theirs.added).toEqual([]);
    expect(theirs.updated).toEqual([{ term: "prerendering", from: "prerender", fields: ["note"] }]);
    // A form in another locale is not the term.
    const fr = mergeX18nGlossary(shared, [{ term: "prérendu", forms: { fr: ["prerendering"] } }]);
    expect(fr.added).toEqual(["prérendu"]);
    expect(
      mergeX18nGlossary(shared, [{ term: "Prerender", forms: { de: ["prerendering"] } }], {
        sourceLocale: "de",
      }).added,
    ).toEqual([]);
  });

  it("adds missing locales and forms, and keeps a translation the file has over the glossary's", () => {
    const result = mergeX18nGlossary(shared, [
      {
        term: "Prerendering",
        translations: { fr: "pré-rendu", es: "prerenderizado" },
        forms: { de: ["Prerenderings"] },
      },
    ]);
    expect(parse(result.text)[2]).toEqual({
      term: "prerendering",
      translations: { fr: "prérendu", de: "Prerendering", es: "prerenderizado" },
      forms: { de: ["Prerenderings"] },
    });
    expect(result.updated).toEqual([
      { term: "prerendering", from: "Prerendering", fields: ["translations", "forms"] },
    ]);
    expect(result.conflicts).toEqual([
      { term: "prerendering", locale: "fr", kept: "prérendu", dropped: "pré-rendu" },
    ]);
  });

  it("keeps translation aliases and reports conflicts with their resolved values", () => {
    const source = `- term: Jetty
  translations:
    fr: &quay quai
- term: Dock
  translations:
    fr: *quay
    fr-CA: *quay
`;
    const result = mergeX18nGlossary(source, [
      { term: "Dock", translations: { fr: "ponton", "fr-CA": "quai" } },
    ]);
    expect(result.text).toBe(source);
    expect(result.unchanged).toEqual(["Dock"]);
    expect(result.conflicts).toEqual([
      { term: "Dock", locale: "fr", kept: "quai", dropped: "ponton" },
    ]);
  });

  it("resolves an alias to the nearest anchor of its name before it", () => {
    const source = `- term: Jetty
  translations:
    fr: &word quai
- term: Dock
  translations:
    fr: *word
- term: Pier
  translations:
    fr: &word ponton
- term: Wharf
  translations:
    fr: *word
`;
    const result = mergeX18nGlossary(source, [
      { term: "Dock", translations: { fr: "bassin" } },
      { term: "Wharf", translations: { fr: "bassin" } },
    ]);
    expect(result.text).toBe(source);
    expect(result.conflicts).toEqual([
      { term: "Dock", locale: "fr", kept: "quai", dropped: "bassin" },
      { term: "Wharf", locale: "fr", kept: "ponton", dropped: "bassin" },
    ]);
  });

  // Each field holds the anchor `word`, and the merge writes over it after an alias has been resolved.
  it.each([
    ["a list", "note: &word [quay]", { note: "At sea." }],
    ["an anchor inside a map", "note: { fr: &word quay }", { note: "At sea." }],
    ["a scalar replaced by a list", "forms:\n    fr: &word quay", { forms: { fr: ["quais"] } }],
  ])("resolves an alias again after the merge replaces its anchor: %s", (_, field, change) => {
    const source = `- term: Jetty
  translations:
    fr: &word quai
- term: Dock
  translations:
    fr: *word
- term: Pier
  ${field}
- term: Wharf
  translations:
    fr: *word
`;
    const result = mergeX18nGlossary(source, [
      { term: "Dock", translations: { fr: "quai" } },
      { term: "Pier", ...change },
      { term: "Wharf", translations: { fr: "bassin" } },
    ]);
    expect(result.conflicts).toEqual([
      { term: "Wharf", locale: "fr", kept: "quai", dropped: "bassin" },
    ]);
  });

  it("reads the new value of an anchored scalar the merge edits", () => {
    const source = `- term: Jetty
  note: &word quai
- term: Dock
  translations:
    fr: *word
- term: Wharf
  translations:
    fr: *word
`;
    const result = mergeX18nGlossary(source, [
      { term: "Dock", translations: { fr: "quai" } },
      { term: "Jetty", note: "ponton" },
      { term: "Wharf", translations: { fr: "quai" } },
    ]);
    expect(result.text).toBe(source.replace("&word quai", "&word ponton"));
    expect(result.conflicts).toEqual([
      { term: "Wharf", locale: "fr", kept: "ponton", dropped: "quai" },
    ]);
  });

  it("does not mark an entry the file translates as doNotTranslate, and changes nothing a second time", () => {
    const entries = [
      { term: "Nuxt", doNotTranslate: true },
      { term: "route middleware", doNotTranslate: true },
      { term: "NuxtApp", note: "The runtime app.", doNotTranslate: true },
    ];
    const first = mergeX18nGlossary(shared, entries);
    expect(first.unchanged).toEqual(["Nuxt", "route middleware"]);
    expect(first.added).toEqual(["NuxtApp"]);
    const second = mergeX18nGlossary(first.text, entries);
    expect(second.text).toBe(first.text);
    expect(second.unchanged).toEqual(["Nuxt", "route middleware", "NuxtApp"]);
  });

  it("keeps punctuation other than hyphens and spaces in the match, so C# does not match C++", () => {
    const result = mergeX18nGlossary('- term: C++\n  doNotTranslate: true\n- term: "C#"\n', [
      { term: "C#", note: "A language." },
    ]);
    expect(result.updated).toEqual([{ term: "C#", from: "C#", fields: ["note"] }]);
    expect(parse(result.text)).toEqual([
      { term: "C++", doNotTranslate: true },
      { term: "C#", note: "A language." },
    ]);
  });

  it("throws, naming the entries, when one glossary term matches more than one entry", () => {
    expect(() =>
      mergeX18nGlossary("- term: prerender\n- term: prerendering\n", [
        { term: "Prerendered", forms: { en: ["prerender", "prerendering"] } },
      ]),
    ).toThrow('"Prerendered" matches 2 entries: "prerender" and "prerendering".');
    expect(() =>
      mergeX18nGlossary("- term: Nuxt app\n- term: nuxt-app\n", [{ term: "NuxtApp" }]),
    ).toThrow('"NuxtApp" matches 2 entries: "Nuxt app" and "nuxt-app".');
    // A term still wins over a form of another entry.
    expect(
      mergeX18nGlossary(
        "- term: prerendering\n- term: render\n  forms:\n    en: [prerendering]\n",
        [{ term: "Prerendering", note: "At build time." }],
      ).updated,
    ).toEqual([{ term: "prerendering", from: "Prerendering", fields: ["note"] }]);
  });

  it("matches the entry with the glossary's term before one its forms match, so a second merge changes nothing", () => {
    const entries = [
      { term: "Render", note: "Turn components into HTML.", forms: { en: ["Rendering"] } },
      { term: "Rendering", note: "The act of rendering." },
    ];
    const first = mergeX18nGlossary("", entries);
    expect(first.added).toEqual(["Render", "Rendering"]);
    const second = mergeX18nGlossary(first.text, entries);
    expect(second).toMatchObject({
      text: first.text,
      added: [],
      updated: [],
      unchanged: ["Render", "Rendering"],
    });
    expect(
      mergeX18nGlossary("- term: prerender\n- term: prerendering\n", [
        { term: "Prerender", forms: { en: ["prerendering"] } },
      ]).updated,
    ).toEqual([{ term: "prerender", from: "Prerender", fields: ["forms"] }]);
  });

  it("throws, naming both, when two glossary terms match the same entry", () => {
    expect(() =>
      mergeX18nGlossary("- term: rendering\n", [
        { term: "Render", note: "Turn components into HTML.", forms: { en: ["Rendering"] } },
        { term: "Rendering", note: "The act of rendering." },
      ]),
    ).toThrow('"Render" and "Rendering" both match the entry "rendering".');
  });

  it("throws, naming the entry and the flag, when it would translate an entry marked doNotTranslate, but not for a locale that keeps the term", () => {
    expect(() =>
      mergeX18nGlossary(shared, [
        { term: "Prerendering", note: "At build time." },
        { term: "nuxt", translations: { fr: "Nuxt", de: "Nuxt-Framework" } },
      ]),
    ).toThrow(
      '"Nuxt" has doNotTranslate: true, and the glossary\'s "nuxt" gives it translations (de).',
    );
    // A locale that keeps the term, written as the term itself, agrees with the flag and is not written.
    const keeps = mergeX18nGlossary(shared, [{ term: "nuxt", translations: { fr: "Nuxt" } }]);
    expect(keeps.text).toBe(shared);
    expect(keeps.unchanged).toEqual(["nuxt"]);
    // An alias resolves to its anchor's value.
    const aliased =
      "- term: Nuxt\n  doNotTranslate: &locked true\n- term: eBike\n  doNotTranslate: *locked\n";
    expect(() =>
      mergeX18nGlossary(aliased, [
        { term: "eBike", note: "An electric bike.", translations: { fr: "vélo électrique" } },
      ]),
    ).toThrow('"eBike" has doNotTranslate: true');
    const kept = mergeX18nGlossary(aliased, [{ term: "eBike", doNotTranslate: true }]);
    expect(kept.text).toBe(aliased);
    expect(kept.unchanged).toEqual(["eBike"]);
  });

  it("starts an empty file and throws on YAML that is not a list of entries", () => {
    expect(mergeX18nGlossary("", [{ term: "Dock" }]).text).toBe("- term: Dock\n");
    expect(() => mergeX18nGlossary("term: Dock\n", [])).toThrow("not a list of glossary entries");
    expect(() => mergeX18nGlossary("- term: [\n", [])).toThrow("Not valid YAML");
    expect(() =>
      mergeX18nGlossary("- term: Dock\n  translations: Dock\n", [
        { term: "Dock", translations: { de: "Dock" } },
      ]),
    ).toThrow('"translations" of "Dock" is not a map of locales.');
  });
});

describe("stringifyX18nGlossary", () => {
  it("writes term, note, translations, forms and doNotTranslate in that order", () => {
    expect(
      stringifyX18nGlossary([
        { doNotTranslate: true, term: "NuxtApp", note: "The runtime app." },
        { forms: { fr: ["routes serveur"] }, translations: { fr: "route serveur" }, term: "Route" },
      ]),
    ).toBe(`- term: NuxtApp
  note: The runtime app.
  doNotTranslate: true
- term: Route
  translations:
    fr: route serveur
  forms:
    fr:
      - routes serveur
`);
  });
});
