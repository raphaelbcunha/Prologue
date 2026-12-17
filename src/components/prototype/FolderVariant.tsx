// PROTOTYPE (throwaway): see variant.ts. The three folder variants share this
// renderer and differ only in the tree they are given (folderTree.ts).
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { FileReviewState, FileStatus, FileSummary } from "../../types";
import { Chevron } from "../Chevron";
import {
  baseName,
  dirName,
  dirsUnder,
  filesUnder,
  treeFor,
  type DirNode,
} from "./folderTree";
import type { VariantKey } from "./variant";
import "./prototype.css";

const STATUS_LABELS: Record<FileStatus, string> = {
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
};

interface FolderVariantProps {
  variant: Exclude<VariantKey, "flat">;
  files: readonly FileSummary[];
  openCounts: ReadonlyMap<string, number>;
  reviewStates: ReadonlyMap<string, FileReviewState>;
  selectedPath: string | null;
  onSelect: (path: string) => void;
  onCopyPath: (path: string, absolute: boolean) => void;
}

const indent = (depth: number) =>
  ({
    "--depth": depth,
    paddingLeft: `calc(var(--proto-pad) + ${depth} * var(--proto-step))`,
  }) as CSSProperties;

export function FolderVariant({
  variant,
  files,
  openCounts,
  reviewStates,
  selectedPath,
  onSelect,
  onCopyPath,
}: FolderVariantProps) {
  // In memory only: which folders are collapsed, by directory path.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const root = useMemo(() => treeFor(files, variant), [files, variant]);
  const allDirs = useMemo(() => dirsUnder(root).map((d) => d.path), [root]);
  const anyOpen = allDirs.some((path) => !collapsed.has(path));

  /** ⌥-click also applies the new state to every folder inside. */
  const toggle = (dir: DirNode, deep: boolean) => {
    const paths = deep
      ? [dir.path, ...dirsUnder(dir).map((d) => d.path)]
      : [dir.path];
    setCollapsed((prev) => {
      const next = new Set(prev);
      const collapse = !prev.has(dir.path);
      for (const path of paths) {
        if (collapse) {
          next.add(path);
        } else {
          next.delete(path);
        }
      }
      return next;
    });
  };

  const fileRow = (file: FileSummary, depth: number) => {
    const reviewState = reviewStates.get(file.path);
    const openCount = openCounts.get(file.path) ?? 0;
    const name = baseName(file.path);
    const oldName =
      file.oldPath === null
        ? null
        : dirName(file.oldPath) === dirName(file.path)
          ? baseName(file.oldPath)
          : file.oldPath;
    return (
      <li key={file.path}>
        <button
          type="button"
          className={
            "file-row proto-row" +
            (selectedPath === file.path ? " selected" : "") +
            (reviewState === "reviewed" ? " reviewed" : "")
          }
          style={indent(depth)}
          onClick={() => onSelect(file.path)}
        >
          <span
            className={`status-badge status-${file.status}`}
            title={file.status}
            aria-label={file.status}
          >
            {STATUS_LABELS[file.status]}
          </span>
          <span
            className="file-path proto-name"
            title={`${file.path}\nDouble-click to copy the path (⌥ for absolute)`}
            onDoubleClick={(event) => onCopyPath(file.path, event.altKey)}
          >
            {name}
            {oldName !== null && (
              <span className="file-old-path"> ← {oldName}</span>
            )}
          </span>
          {reviewState === "reviewed" && (
            <span className="reviewed-check" title="Reviewed" aria-label="Reviewed">
              ✓
            </span>
          )}
          {reviewState === "changed" && (
            <span
              className="changed-dot"
              title="Changed since you reviewed it"
              aria-label="Changed since review"
            />
          )}
          {openCount > 0 && (
            <span
              className="comment-count"
              title={`${openCount} open ${openCount === 1 ? "comment" : "comments"}`}
            >
              {openCount}
            </span>
          )}
          {file.binary ? (
            <span className="file-counts file-binary">BIN</span>
          ) : (
            <span className="file-counts">
              <span className="count-added">+{file.additions}</span>
              <span className="count-deleted">−{file.deletions}</span>
            </span>
          )}
        </button>
      </li>
    );
  };

  const dirRows = (dir: DirNode, depth: number): ReactNode[] => {
    const isCollapsed = collapsed.has(dir.path);
    const inside = filesUnder(dir);
    const allReviewed = inside.every(
      (f) => reviewStates.get(f.path) === "reviewed",
    );
    const anyChanged = inside.some((f) => reviewStates.get(f.path) === "changed");
    const openCount = inside.reduce(
      (sum, f) => sum + (openCounts.get(f.path) ?? 0),
      0,
    );
    const additions = inside.reduce((sum, f) => sum + f.additions, 0);
    const deletions = inside.reduce((sum, f) => sum + f.deletions, 0);
    const header = (
      <li key={`dir:${dir.path}`}>
        <button
          type="button"
          className={"file-row proto-row proto-dir" + (allReviewed ? " reviewed" : "")}
          style={indent(depth)}
          aria-expanded={!isCollapsed}
          title={`${dir.path}/ (${inside.length} ${inside.length === 1 ? "file" : "files"})\n⌥-click to ${isCollapsed ? "expand" : "collapse"} everything inside`}
          onClick={(event) => toggle(dir, event.altKey)}
        >
          <span className="proto-toggle">
            <Chevron expanded={!isCollapsed} />
          </span>
          {variant === "groups" ? (
            // The whole directory path: truncated from the left, like
            // today's rows, so the nearest folder stays readable.
            <span className="file-path proto-dir-name">
              <bdi>{dir.name}</bdi>
            </span>
          ) : (
            <span className="file-path proto-name proto-dir-name">{dir.name}</span>
          )}
          {allReviewed && (
            <span
              className="reviewed-check"
              title="Every file inside is reviewed"
              aria-label="Reviewed"
            >
              ✓
            </span>
          )}
          {/* A collapsed folder carries what its hidden rows would show. */}
          {isCollapsed && anyChanged && (
            <span
              className="changed-dot"
              title="A file inside changed since you reviewed it"
              aria-label="Changed since review"
            />
          )}
          {isCollapsed && openCount > 0 && (
            <span
              className="comment-count"
              title={`${openCount} open ${openCount === 1 ? "comment" : "comments"} inside`}
            >
              {openCount}
            </span>
          )}
          {isCollapsed && (
            <span className="file-counts">
              <span className="count-added">+{additions}</span>
              <span className="count-deleted">−{deletions}</span>
            </span>
          )}
        </button>
      </li>
    );
    return isCollapsed ? [header] : [header, ...childRows(dir, depth + 1)];
  };

  const childRows = (dir: DirNode, depth: number): ReactNode[] => [
    ...dir.dirs.flatMap((d) => dirRows(d, depth)),
    ...dir.files.map((f) => fileRow(f, depth)),
  ];

  return (
    <>
      {allDirs.length > 0 && (
        <div className="proto-actions">
          <button
            type="button"
            className="proto-link"
            onClick={() => setCollapsed(new Set(anyOpen ? allDirs : []))}
          >
            {anyOpen ? "Collapse all" : "Expand all"}
          </button>
        </div>
      )}
      <ul>{childRows(root, 0)}</ul>
    </>
  );
}
