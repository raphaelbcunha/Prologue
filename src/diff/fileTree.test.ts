import { describe, expect, it } from "vitest";
import type { FileReviewState, FileSummary } from "../types";
import {
  buildFileTree,
  dirTotals,
  toggleCollapsed,
  treeOrderedFiles,
  type FileTreeDir,
} from "./fileTree";

function file(path: string, over: Partial<FileSummary> = {}): FileSummary {
  return {
    path,
    oldPath: null,
    status: "modified",
    additions: 10,
    deletions: 2,
    binary: false,
    fingerprint: "fp",
    ...over,
  };
}

const paths = (files: FileSummary[]) => files.map((f) => f.path);

function dir(root: FileTreeDir, path: string): FileTreeDir {
  let node = root;
  let walked = "";
  for (const segment of path.split("/")) {
    walked = walked === "" ? segment : `${walked}/${segment}`;
    const next = node.dirs.find((d) => d.path === walked);
    if (next === undefined) {
      throw new Error(`no folder ${walked}`);
    }
    node = next;
  }
  return node;
}

// The summary's own order: by whole path, bytewise, as git sorts it.
const SUMMARY = [
  "README.md",
  "src-tauri/Cargo.toml",
  "src-tauri/core/src/diff.rs",
  "src/App.css",
  "src/b.ts",
  "src/diff/rows.ts",
  "src/file10.ts",
  "src/file2.ts",
].map((path) => file(path));

describe("buildFileTree", () => {
  it("nests each file under one node per folder of its path", () => {
    const root = buildFileTree(SUMMARY);
    expect(root.dirs.map((d) => d.name)).toEqual(["src", "src-tauri"]);
    expect(paths(root.files)).toEqual(["README.md"]);
    // `src` and `src-tauri` share a prefix but not a folder.
    expect(dir(root, "src").dirs.map((d) => d.path)).toEqual(["src/diff"]);
    const core = dir(root, "src-tauri/core");
    expect(core.name).toBe("core");
    expect(core.files).toEqual([]);
    expect(paths(dir(root, "src-tauri/core/src").files)).toEqual([
      "src-tauri/core/src/diff.rs",
    ]);
  });

  it("lists folders before files, by name without regard to case, numbers in order", () => {
    expect(paths(treeOrderedFiles(SUMMARY))).toEqual([
      "src/diff/rows.ts",
      "src/App.css",
      "src/b.ts",
      "src/file2.ts",
      "src/file10.ts",
      "src-tauri/core/src/diff.rs",
      "src-tauri/Cargo.toml",
      "README.md",
    ]);
  });

  it("keeps every file exactly once, and the summary untouched", () => {
    const before = paths(SUMMARY);
    const ordered = treeOrderedFiles(SUMMARY);
    expect(paths(ordered).sort()).toEqual([...before].sort());
    expect(paths(SUMMARY)).toEqual(before);
  });
});

describe("dirTotals", () => {
  const files = [
    file("src/a.ts", { additions: 3, deletions: 1 }),
    file("src/diff/rows.ts", { additions: 20, deletions: 4 }),
    file("src/diff/logo.png", { additions: 0, deletions: 0, binary: true }),
    file("docs/x.md", { additions: 100, deletions: 50 }),
  ];
  const root = buildFileTree(files);
  const openCounts = new Map([
    ["src/diff/rows.ts", 2],
    ["src/a.ts", 1],
    ["docs/x.md", 7],
  ]);

  it("adds up everything inside a folder, however deep, and nothing outside", () => {
    const states = new Map<string, FileReviewState>();
    expect(dirTotals(dir(root, "src"), openCounts, states)).toEqual({
      files: 3,
      additions: 23,
      deletions: 5,
      openComments: 3,
      allReviewed: false,
      anyChanged: false,
      anyMarked: false,
    });
    expect(dirTotals(dir(root, "src/diff"), openCounts, states).openComments).toBe(2);
  });

  it("is reviewed only once every file inside is", () => {
    const states = new Map<string, FileReviewState>([
      ["src/a.ts", "reviewed"],
      ["src/diff/rows.ts", "reviewed"],
      ["src/diff/logo.png", "changed"],
    ]);
    const src = dirTotals(dir(root, "src"), openCounts, states);
    expect(src.allReviewed).toBe(false);
    expect(src.anyChanged).toBe(true);
    states.set("src/diff/logo.png", "reviewed");
    const done = dirTotals(dir(root, "src"), openCounts, states);
    expect(done.allReviewed).toBe(true);
    expect(done.anyChanged).toBe(false);
  });

  // What a folder's menu offers: marking while a file is not reviewed,
  // unmarking while a file carries a mark, current or outdated.
  it("says whether any file inside carries a mark, outdated ones included", () => {
    const marked = (path: string, states: [string, FileReviewState][]) =>
      dirTotals(dir(root, path), openCounts, new Map(states)).anyMarked;
    expect(marked("src", [["docs/x.md", "reviewed"]])).toBe(false);
    expect(marked("src", [["src/diff/rows.ts", "reviewed"]])).toBe(true);
    expect(marked("src", [["src/diff/logo.png", "changed"]])).toBe(true);
    expect(marked("src/diff", [["src/a.ts", "reviewed"]])).toBe(false);
  });
});

describe("toggleCollapsed", () => {
  const root = buildFileTree(
    ["src/a.ts", "src/diff/rows.ts", "src/diff/deep/x.ts", "docs/x.md"].map((p) =>
      file(p),
    ),
  );

  it("collapses an open folder and reopens a collapsed one, leaving the rest", () => {
    const src = dir(root, "src");
    const start = new Set(["docs"]);
    const collapsed = toggleCollapsed(start, src, false);
    expect([...collapsed].sort()).toEqual(["docs", "src"]);
    expect([...toggleCollapsed(collapsed, src, false)]).toEqual(["docs"]);
    expect([...start]).toEqual(["docs"]);
  });

  it("applies the new state to every folder inside when deep", () => {
    const src = dir(root, "src");
    const collapsed = toggleCollapsed(new Set(["docs"]), src, true);
    expect([...collapsed].sort()).toEqual([
      "docs",
      "src",
      "src/diff",
      "src/diff/deep",
    ]);
    // Reopening deep also reopens folders collapsed one by one earlier.
    const reopened = toggleCollapsed(new Set(["docs", "src", "src/diff/deep"]), src, true);
    expect([...reopened]).toEqual(["docs"]);
  });
});
