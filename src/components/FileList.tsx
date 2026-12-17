import {
  useCallback,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type {
  DiffSummary,
  FileReviewState,
  FileStatus,
  FileSummary,
} from "../types";
import {
  baseName,
  buildFileTree,
  dirName,
  dirsInDir,
  dirTotals,
  filesInDir,
  toggleCollapsed,
  type FileTreeDir,
} from "../diff/fileTree";
import type { ResolvedGuideSection } from "../diff/guideOrder";
import { splitInlineCode } from "../diff/inlineCode";
import { Chevron } from "./Chevron";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { useCopyPath } from "./useCopyPath";
import { useLongPress } from "./useLongPress";
import { Toast } from "./useToast";

const STATUS_LABELS: Record<FileStatus, string> = {
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
};

interface FileListProps {
  summary: DiffSummary;
  /** Repo root, for building the absolute path an ⌥ double-click copies. */
  repoPath: string;
  /** Open (unresolved) comment count per file path; absent means zero. */
  openCounts: ReadonlyMap<string, number>;
  /** Per-file reviewed state; reviewed rows dim, "changed" rows get a dot. */
  reviewStates: ReadonlyMap<string, FileReviewState>;
  onSelect: (path: string) => void;
  /** The guide resolved against the displayed files (useGuide's shared
   * ordering source of truth); null when no guide exists. Enables the
   * grouped view. */
  sections: ResolvedGuideSection[] | null;
  /** Group by guide section (true) vs the folder tree. */
  grouped: boolean;
  onToggleGrouped: () => void;
  /** Batch mark/unmark backing a section's Reviewed checkbox and a
   * folder's right-click menu. */
  onSetFilesReviewed: (paths: readonly string[], reviewed: boolean) => void;
}

/** Guide prose with `backticked` identifiers rendered as <code> spans.
 * Text nodes only — model output never reaches an HTML parser. */
function InlineCode({ text }: { text: string }) {
  return (
    <>
      {splitInlineCode(text).map((segment, index) =>
        segment.code ? (
          <code key={index}>{segment.text}</code>
        ) : (
          segment.text
        ),
      )}
    </>
  );
}

/** A tree row's indentation: `--depth` also sizes its guide lines. */
const treeIndent = (depth: number) =>
  ({
    "--depth": depth,
    paddingLeft: `calc(var(--tree-pad) + ${depth} * var(--tree-step))`,
  }) as CSSProperties;

/** A renamed file's previous name, as a tree row shows it: just the name
 * unless the rename also moved it to another folder. */
function oldNameInTree(file: FileSummary): string | null {
  if (file.oldPath === null) {
    return null;
  }
  return dirName(file.oldPath) === dirName(file.path)
    ? baseName(file.oldPath)
    : file.oldPath;
}

function FileRow({
  file,
  depth,
  openCount,
  selected,
  reviewState,
  onSelect,
  onCopyPath,
}: {
  file: FileSummary;
  /** Nesting in the folder tree, where the row shows the file's name only;
   * undefined for a guide section's row, which shows the whole path. */
  depth?: number;
  openCount: number;
  selected: boolean;
  reviewState: FileReviewState | undefined;
  onSelect: (path: string) => void;
  onCopyPath: (absolute: boolean) => void;
}) {
  const oldName = oldNameInTree(file);
  return (
    <li>
      <button
        type="button"
        className={
          "file-row" +
          (depth !== undefined ? " tree-row" : "") +
          (selected ? " selected" : "") +
          (reviewState === "reviewed" ? " reviewed" : "")
        }
        style={depth !== undefined ? treeIndent(depth) : undefined}
        onClick={() => onSelect(file.path)}
      >
        <span
          className={`status-badge status-${file.status}`}
          title={file.status}
          aria-label={file.status}
        >
          {STATUS_LABELS[file.status]}
        </span>
        {depth !== undefined ? (
          // The folders above already say where the file is: its name
          // alone, truncated at the end.
          <span
            className="file-path file-name"
            title={`${file.path}\nDouble-click to copy the path (⌥ for absolute)`}
            onDoubleClick={(event) => onCopyPath(event.altKey)}
          >
            {baseName(file.path)}
            {oldName !== null && (
              <span className="file-old-path"> ← {oldName}</span>
            )}
          </span>
        ) : (
          // Paths truncate from the LEFT: rtl direction + <bdi> keeps the
          // filename end visible without reordering the text itself.
          <span
            className="file-path"
            title={`${file.path}\nDouble-click to copy the path (⌥ for absolute)`}
            onDoubleClick={(event) => onCopyPath(event.altKey)}
          >
            <bdi>
              {file.oldPath !== null && (
                <>
                  <span className="file-old-path">{file.oldPath}</span>
                  <span className="file-rename-arrow" aria-hidden="true">
                    {" → "}
                  </span>
                </>
              )}
              {file.path}
            </bdi>
          </span>
        )}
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
}

/** A folder of the tree. Collapsed, it carries what its hidden rows would
 * show: open comments, the changed mark, and the line counts. */
function FolderRow({
  dir,
  depth,
  collapsed,
  menuOpen,
  openCounts,
  reviewStates,
  onToggle,
  onOpenMenu,
}: {
  dir: FileTreeDir;
  depth: number;
  collapsed: boolean;
  /** Its right-click menu is showing: the row stays highlighted. */
  menuOpen: boolean;
  openCounts: ReadonlyMap<string, number>;
  reviewStates: ReadonlyMap<string, FileReviewState>;
  /** `deep`: ⌥-click, which also toggles every folder inside. */
  onToggle: (deep: boolean) => void;
  /** Right-click or, on a touch screen, long press, at these viewport
   * coordinates. */
  onOpenMenu: (x: number, y: number) => void;
}) {
  const totals = dirTotals(dir, openCounts, reviewStates);
  const longPress = useLongPress(onOpenMenu);
  return (
    <li>
      <button
        type="button"
        className={
          "file-row tree-row folder-row" +
          (totals.allReviewed ? " reviewed" : "") +
          (menuOpen ? " menu-open" : "")
        }
        style={treeIndent(depth)}
        aria-expanded={!collapsed}
        aria-haspopup="menu"
        title={`${dir.path}/ (${totals.files} ${totals.files === 1 ? "file" : "files"})\n⌥-click to ${collapsed ? "expand" : "collapse"} every folder inside too\nRight-click to mark every file inside viewed`}
        onClick={(event) => onToggle(event.altKey)}
        {...longPress}
        onContextMenu={(event) => {
          event.preventDefault();
          // The keyboard's menu key reports no pointer position: open
          // under the row instead.
          const keyboard = event.clientX === 0 && event.clientY === 0;
          const row = event.currentTarget.getBoundingClientRect();
          onOpenMenu(
            keyboard ? row.left + 24 : event.clientX,
            keyboard ? row.bottom : event.clientY,
          );
        }}
      >
        <span className="folder-toggle">
          <Chevron expanded={!collapsed} />
        </span>
        <span className="file-path file-name folder-name">{dir.name}</span>
        {totals.allReviewed && (
          <span
            className="reviewed-check"
            title="Every file inside is reviewed"
            aria-label="Reviewed"
          >
            ✓
          </span>
        )}
        {collapsed && totals.anyChanged && (
          <span
            className="changed-dot"
            title="A file inside changed since you reviewed it"
            aria-label="Changed since review"
          />
        )}
        {collapsed && totals.openComments > 0 && (
          <span
            className="comment-count"
            title={`${totals.openComments} open ${totals.openComments === 1 ? "comment" : "comments"} inside`}
          >
            {totals.openComments}
          </span>
        )}
        {collapsed && (
          <span className="file-counts">
            <span className="count-added">+{totals.additions}</span>
            <span className="count-deleted">−{totals.deletions}</span>
          </span>
        )}
      </button>
    </li>
  );
}

export function FileList({
  summary,
  repoPath,
  openCounts,
  reviewStates,
  onSelect,
  sections,
  grouped,
  onToggleGrouped,
  onSetFilesReviewed,
}: FileListProps) {
  // Purely visual: the ribbon bookmark on the row last clicked.
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const { toast, copyPath } = useCopyPath(repoPath);
  const reviewedCount = summary.files.filter(
    (f) => reviewStates.get(f.path) === "reviewed",
  ).length;

  // The folder tree's collapsed folders, by path. Kept while the review
  // screen is open; not stored.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const tree = useMemo(() => buildFileTree(summary.files), [summary.files]);
  const folders = useMemo(() => dirsInDir(tree), [tree]);
  const anyOpen = folders.some((dir) => !collapsed.has(dir.path));
  // The folder whose right-click menu is open, and where.
  const [menu, setMenu] = useState<{ path: string; x: number; y: number } | null>(
    null,
  );
  const closeMenu = useCallback(() => setMenu(null), []);
  // Looked up afresh, so the menu's choices follow marks made while it is
  // open and it closes if a refresh removes the folder.
  const menuDir =
    menu === null ? undefined : folders.find((dir) => dir.path === menu.path);

  const renderRow = (file: FileSummary, depth?: number) => (
    <FileRow
      key={file.path}
      file={file}
      depth={depth}
      openCount={openCounts.get(file.path) ?? 0}
      selected={selectedPath === file.path}
      reviewState={reviewStates.get(file.path)}
      onSelect={(path) => {
        setSelectedPath(path);
        onSelect(path);
      }}
      onCopyPath={(absolute) => copyPath(file.path, absolute)}
    />
  );

  /** A folder's rows: its folders, then its files; nothing under a
   * collapsed folder. */
  const renderTree = (dir: FileTreeDir, depth: number): ReactNode[] => [
    ...dir.dirs.flatMap((child) => {
      const isCollapsed = collapsed.has(child.path);
      return [
        <FolderRow
          key={`${child.path}/`}
          dir={child}
          depth={depth}
          collapsed={isCollapsed}
          menuOpen={menu?.path === child.path}
          openCounts={openCounts}
          reviewStates={reviewStates}
          onToggle={(deep) =>
            setCollapsed((prev) => toggleCollapsed(prev, child, deep))
          }
          onOpenMenu={(x, y) => setMenu({ path: child.path, x, y })}
        />,
        ...(isCollapsed ? [] : renderTree(child, depth + 1)),
      ];
    }),
    ...dir.files.map((file) => renderRow(file, depth)),
  ];

  /** A folder's menu: mark while a file inside is not viewed, unmark while
   * one carries a mark. Both write the per-file marks, nothing else. */
  const folderMenuItems = (dir: FileTreeDir): ContextMenuItem[] => {
    const totals = dirTotals(dir, openCounts, reviewStates);
    const paths = filesInDir(dir).map((f) => f.path);
    return [
      ...(totals.allReviewed
        ? []
        : [
            {
              label: "Mark folder as viewed",
              onSelect: () => onSetFilesReviewed(paths, true),
            },
          ]),
      ...(totals.anyMarked
        ? [
            {
              label: "Unmark folder as viewed",
              onSelect: () => onSetFilesReviewed(paths, false),
            },
          ]
        : []),
    ];
  };

  return (
    <div className="file-list">
      <div className="file-list-header">
        <span>
          {summary.files.length}{" "}
          {summary.files.length === 1 ? "file" : "files"} changed
          {reviewedCount > 0 && (
            <span className="reviewed-progress">
              {" · "}
              {reviewedCount}/{summary.files.length} viewed
            </span>
          )}
        </span>
        <span className="file-counts">
          <span className="count-added">+{summary.totalAdditions}</span>
          <span className="count-deleted">−{summary.totalDeletions}</span>
        </span>
      </div>
      {sections !== null && (
        <div
          className="mode-toggle guide-view-toggle"
          role="radiogroup"
          aria-label="Sidebar view"
        >
          <button
            type="button"
            role="radio"
            aria-checked={grouped}
            className={grouped ? "mode-option selected" : "mode-option"}
            onClick={() => !grouped && onToggleGrouped()}
          >
            Guide
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!grouped}
            className={grouped ? "mode-option" : "mode-option selected"}
            onClick={() => grouped && onToggleGrouped()}
          >
            Files
          </button>
        </div>
      )}
      {sections !== null && grouped ? (
        <ol className="guide-sections">
          {sections.map((section, index) => {
            const paths = section.files.map((f) => f.path);
            const allViewed = section.files.every(
              (f) => reviewStates.get(f.path) === "reviewed",
            );
            // Index keys are safe: sections only ever swap wholesale with
            // their guide, and model-written titles may collide.
            return (
              <li key={index} className="guide-section">
                <div className="guide-section-header">
                  {section.ordinal !== null && (
                    <span className="guide-section-ordinal">
                      {section.ordinal}
                    </span>
                  )}
                  <h3 className="guide-section-title">
                    <InlineCode text={section.title} />
                  </h3>
                  {/* Reviewed is DERIVED: checked iff every file is Viewed;
                      toggling writes the per-file marks, nothing else. */}
                  <input
                    type="checkbox"
                    className="guide-section-check"
                    checked={allViewed}
                    title={
                      allViewed
                        ? "Reviewed — uncheck to clear this section's Viewed marks"
                        : "Mark all files in this section viewed"
                    }
                    aria-label={`Mark section “${section.title}” reviewed`}
                    onChange={() => onSetFilesReviewed(paths, !allViewed)}
                  />
                </div>
                {section.summary !== null && (
                  <p className="guide-section-summary">
                    <InlineCode text={section.summary} />
                  </p>
                )}
                <ul>{section.files.map((file) => renderRow(file))}</ul>
              </li>
            );
          })}
        </ol>
      ) : (
        <>
          {folders.length > 0 && (
            <div className="file-list-actions">
              <button
                type="button"
                className="file-list-action"
                onClick={() =>
                  setCollapsed(new Set(anyOpen ? folders.map((d) => d.path) : []))
                }
              >
                {anyOpen ? "Collapse all" : "Expand all"}
              </button>
            </div>
          )}
          <ul>{renderTree(tree, 0)}</ul>
        </>
      )}
      {menu !== null && menuDir !== undefined && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={`${menuDir.path}/`}
          items={folderMenuItems(menuDir)}
          onClose={closeMenu}
        />
      )}
      {toast !== null && <Toast {...toast} />}
    </div>
  );
}
