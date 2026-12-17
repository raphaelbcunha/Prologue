import type { FileReviewState, FileSummary } from "../types";

/** A folder of the sidebar's file tree. The root has an empty name and path. */
export interface FileTreeDir {
  /** The folder's own name: one path segment. */
  name: string;
  /** Its path from the repository root; unique, so it identifies the folder. */
  path: string;
  dirs: FileTreeDir[];
  /** The changed files directly in this folder. */
  files: FileSummary[];
}

const byName = (a: string, b: string) =>
  a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** The folder part of a path; empty for a file at the repository root. */
export const dirName = (path: string) =>
  path.slice(0, Math.max(path.lastIndexOf("/"), 0));

function sortDir(dir: FileTreeDir) {
  dir.dirs.sort((a, b) => byName(a.name, b.name));
  dir.files.sort((a, b) => byName(baseName(a.path), baseName(b.path)));
  dir.dirs.forEach(sortDir);
}

/**
 * The changed files as the tree an IDE shows: one node per folder, folders
 * before files, each sorted by name without regard to case and with numbers
 * in numeric order.
 */
export function buildFileTree(files: readonly FileSummary[]): FileTreeDir {
  const root: FileTreeDir = { name: "", path: "", dirs: [], files: [] };
  for (const file of files) {
    let dir = root;
    for (const name of file.path.split("/").slice(0, -1)) {
      const path = dir.path === "" ? name : `${dir.path}/${name}`;
      let child = dir.dirs.find((d) => d.path === path);
      if (child === undefined) {
        child = { name, path, dirs: [], files: [] };
        dir.dirs.push(child);
      }
      dir = child;
    }
    dir.files.push(file);
  }
  sortDir(root);
  return root;
}

/** Every file in `dir`, however deep, in the order the tree lists them. */
export function filesInDir(dir: FileTreeDir): FileSummary[] {
  return [...dir.dirs.flatMap(filesInDir), ...dir.files];
}

/** Every folder in `dir`, however deep. */
export function dirsInDir(dir: FileTreeDir): FileTreeDir[] {
  return dir.dirs.flatMap((d) => [d, ...dirsInDir(d)]);
}

/**
 * The summary's files in the tree's order. The sidebar renders the tree and
 * the diff pane renders this flattening, so the two can never disagree (as
 * with the guide's sections, see guideOrder.ts).
 */
export function treeOrderedFiles(files: readonly FileSummary[]): FileSummary[] {
  return filesInDir(buildFileTree(files));
}

/** What a folder's row says about the files inside it. */
export interface DirTotals {
  files: number;
  additions: number;
  deletions: number;
  openComments: number;
  /** Every file inside is marked reviewed. */
  allReviewed: boolean;
  /** A file inside changed after it was marked reviewed. */
  anyChanged: boolean;
  /** A file inside carries a reviewed mark, current or outdated: there is
   * something to unmark. */
  anyMarked: boolean;
}

export function dirTotals(
  dir: FileTreeDir,
  openCounts: ReadonlyMap<string, number>,
  reviewStates: ReadonlyMap<string, FileReviewState>,
): DirTotals {
  const files = filesInDir(dir);
  const sum = (of: (file: FileSummary) => number) =>
    files.reduce((total, file) => total + of(file), 0);
  return {
    files: files.length,
    additions: sum((f) => f.additions),
    deletions: sum((f) => f.deletions),
    openComments: sum((f) => openCounts.get(f.path) ?? 0),
    allReviewed: files.every((f) => reviewStates.get(f.path) === "reviewed"),
    anyChanged: files.some((f) => reviewStates.get(f.path) === "changed"),
    anyMarked: files.some((f) => reviewStates.has(f.path)),
  };
}

/**
 * The collapsed folders (by path) after toggling `dir`: collapsed if it was
 * open, open if it was collapsed. `deep` gives every folder inside it the
 * same new state.
 */
export function toggleCollapsed(
  collapsed: ReadonlySet<string>,
  dir: FileTreeDir,
  deep: boolean,
): ReadonlySet<string> {
  const next = new Set(collapsed);
  const collapse = !collapsed.has(dir.path);
  const targets = deep ? [dir, ...dirsInDir(dir)] : [dir];
  for (const { path } of targets) {
    if (collapse) {
      next.add(path);
    } else {
      next.delete(path);
    }
  }
  return next;
}
