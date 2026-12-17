// PROTOTYPE (throwaway): see variant.ts.
import type { FileSummary } from "../../types";
import type { VariantKey } from "./variant";

export interface DirNode {
  /** What the row shows: one path segment, several joined by "/" once
   * compacted, or the whole directory path in the folder-groups variant. */
  name: string;
  /** Full directory path; unique, so it keys the collapsed set. */
  path: string;
  dirs: DirNode[];
  /** Files directly in this directory. */
  files: FileSummary[];
}

const byName = (a: string, b: string) =>
  a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const dirName = (path: string) =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

function sortTree(dir: DirNode): DirNode {
  dir.dirs.sort((a, b) => byName(a.name, b.name));
  dir.files.sort((a, b) => byName(baseName(a.path), baseName(b.path)));
  dir.dirs.forEach(sortTree);
  return dir;
}

/** One node per folder, folders before files, as an IDE lists them. */
function nestedTree(files: readonly FileSummary[]): DirNode {
  const root: DirNode = { name: "", path: "", dirs: [], files: [] };
  for (const file of files) {
    let dir = root;
    const segments = file.path.split("/").slice(0, -1);
    for (const segment of segments) {
      const path = dir.path === "" ? segment : `${dir.path}/${segment}`;
      let child = dir.dirs.find((d) => d.path === path);
      if (child === undefined) {
        child = { name: segment, path, dirs: [], files: [] };
        dir.dirs.push(child);
      }
      dir = child;
    }
    dir.files.push(file);
  }
  return sortTree(root);
}

/** Folders whose only content is one folder merge into it:
 * `src-tauri` > `prologue-core` > `src` becomes `src-tauri/prologue-core/src`
 * when nothing else changed along the way. */
function compact(dir: DirNode): DirNode {
  let node = dir;
  while (node.path !== "" && node.files.length === 0 && node.dirs.length === 1) {
    const only = node.dirs[0];
    node = { ...only, name: `${node.name}/${only.name}` };
  }
  return { ...node, dirs: node.dirs.map(compact) };
}

/** One level only: a header per directory that holds changed files. */
function groupedTree(files: readonly FileSummary[]): DirNode {
  const root: DirNode = { name: "", path: "", dirs: [], files: [] };
  for (const file of files) {
    const path = dirName(file.path);
    if (path === "") {
      root.files.push(file);
      continue;
    }
    let group = root.dirs.find((d) => d.path === path);
    if (group === undefined) {
      group = { name: path, path, dirs: [], files: [] };
      root.dirs.push(group);
    }
    group.files.push(file);
  }
  return sortTree(root);
}

export function treeFor(
  files: readonly FileSummary[],
  variant: Exclude<VariantKey, "flat">,
): DirNode {
  switch (variant) {
    case "tree":
      return nestedTree(files);
    case "compact":
      return compact(nestedTree(files));
    case "groups":
      return groupedTree(files);
  }
}

/** Every file under `dir`, in the order the sidebar lists them. */
export function filesUnder(dir: DirNode): FileSummary[] {
  return [...dir.dirs.flatMap(filesUnder), ...dir.files];
}

export function dirsUnder(dir: DirNode): DirNode[] {
  return dir.dirs.flatMap((d) => [d, ...dirsUnder(d)]);
}

/** The diff pane lists files in the sidebar's order, so the two never
 * disagree (as the guide view already does with its sections). */
export function orderedFiles(
  files: FileSummary[],
  variant: VariantKey,
): FileSummary[] {
  return variant === "flat" ? files : filesUnder(treeFor(files, variant));
}
