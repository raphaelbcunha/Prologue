import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface ContextMenuItem {
  label: string;
  onSelect: () => void;
}

/** Keeps the menu this far inside the window's edges. */
const EDGE = 6;

/**
 * A menu opened by right-clicking or long-pressing something, at the
 * pointer (`x`, `y` in viewport coordinates), moved as needed to stay
 * inside the window. It closes
 * on a choice, Escape, Tab, a press anywhere else, or when the page under it
 * scrolls or resizes. ↑/↓ move between items; the first has focus on open.
 */
export function ContextMenu({
  x,
  y,
  label,
  items,
  onClose,
}: {
  x: number;
  y: number;
  /** What the menu is for, for screen readers. */
  label: string;
  items: readonly ContextMenuItem[];
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  // What had focus (the right-clicked row), to return it on Escape or a
  // choice. Not on a press elsewhere: focus then belongs to what was pressed.
  const openerRef = useRef<HTMLElement | null>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (menu === null) {
      return;
    }
    const { width, height } = menu.getBoundingClientRect();
    setPosition({
      left: Math.max(EDGE, Math.min(x, window.innerWidth - width - EDGE)),
      top: Math.max(EDGE, Math.min(y, window.innerHeight - height - EDGE)),
    });
    if (!menu.contains(document.activeElement)) {
      openerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    menu.querySelector("button")?.focus();
  }, [x, y]);

  useEffect(() => {
    const closeOnOutsidePress = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", closeOnOutsidePress);
    document.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsidePress);
      document.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  const closeAndRefocus = () => {
    onClose();
    openerRef.current?.focus();
  };

  const moveFocus = (by: number) => {
    const buttons = [...(menuRef.current?.querySelectorAll("button") ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(index + by + buttons.length) % buttons.length]?.focus();
  };

  return createPortal(
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label={label}
      style={position}
      // The menu's keys are its own: the review's shortcuts (j, k, v, …)
      // must not also act on them.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          closeAndRefocus();
        } else if (event.key === "Tab") {
          event.preventDefault();
          closeAndRefocus();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          moveFocus(event.key === "ArrowDown" ? 1 : -1);
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className="context-menu-item"
          onClick={() => {
            closeAndRefocus();
            item.onSelect();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}
