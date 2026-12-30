import { readdirSync, readFileSync } from "node:fs";

const dictDir = new URL("../node_modules/case-police/dict/", import.meta.url);
export const dicts = Object.fromEntries(
  readdirSync(dictDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => [
      file.replace(/\.json$/, ""),
      JSON.parse(readFileSync(new URL(file, dictDir), "utf8")) as Record<string, string>,
    ]),
);

export const { version } = JSON.parse(
  readFileSync(new URL("../package.json", dictDir), "utf8"),
) as {
  version: string;
};
