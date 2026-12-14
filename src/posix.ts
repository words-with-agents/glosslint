import { isAbsolute, relative, sep } from "node:path";

/** A file path with `/` separators, so output and globs read the same on every platform. */
export const toPosix = (path: string): string => path.split(sep).join("/");

/** Whether `path` is `folder` or under it; a file holds only itself. */
export function isInside(folder: string, path: string): boolean {
  const rest = relative(folder, path);
  return rest === "" || (rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest));
}
