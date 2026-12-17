import { useEffect, useMemo, useRef } from "react";
import type { TouchEvent as ReactTouchEvent } from "react";

/** How long a finger must rest on something to count as a long press. */
export const LONG_PRESS_MS = 500;

/** How far, in px, the finger may drift while it rests. Farther is a
 * scroll, not a press. */
export const LONG_PRESS_SLOP = 10;

export interface LongPress {
  start: (x: number, y: number) => void;
  move: (x: number, y: number) => void;
  /** The finger lifted. True when that ends a long press. */
  end: () => boolean;
  cancel: () => void;
}

/**
 * Tells a long press from a tap and from a scroll: `onLongPress` runs, with
 * the point first touched, once the finger has rested there for
 * LONG_PRESS_MS.
 */
export function createLongPress(
  onLongPress: (x: number, y: number) => void,
): LongPress {
  let pending: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | null =
    null;
  let fired = false;
  const cancel = () => {
    if (pending !== null) {
      clearTimeout(pending.timer);
      pending = null;
    }
  };
  return {
    start: (x, y) => {
      cancel();
      fired = false;
      const timer = setTimeout(() => {
        pending = null;
        fired = true;
        onLongPress(x, y);
      }, LONG_PRESS_MS);
      pending = { x, y, timer };
    },
    move: (x, y) => {
      if (
        pending !== null &&
        Math.hypot(x - pending.x, y - pending.y) > LONG_PRESS_SLOP
      ) {
        cancel();
      }
    },
    end: () => {
      cancel();
      const wasLongPress = fired;
      fired = false;
      return wasLongPress;
    },
    cancel,
  };
}

/**
 * Touch handlers that call `onLongPress` when a finger rests on the
 * element: the touch counterpart of a right-click, for browsers that send
 * no `contextmenu` event for it (iOS Safari). Lifting the finger afterwards
 * does not click the element.
 */
export function useLongPress(onLongPress: (x: number, y: number) => void) {
  const latest = useRef(onLongPress);
  useEffect(() => {
    latest.current = onLongPress;
  });
  const press = useMemo(
    () => createLongPress((x, y) => latest.current(x, y)),
    [],
  );
  useEffect(() => press.cancel, [press]);
  return useMemo(
    () => ({
      onTouchStart: (event: ReactTouchEvent) => {
        const touch = event.touches[0];
        // A second finger makes it a gesture, not a press.
        if (event.touches.length === 1 && touch !== undefined) {
          press.start(touch.clientX, touch.clientY);
        } else {
          press.cancel();
        }
      },
      onTouchMove: (event: ReactTouchEvent) => {
        const touch = event.touches[0];
        if (touch !== undefined) {
          press.move(touch.clientX, touch.clientY);
        }
      },
      onTouchEnd: (event: ReactTouchEvent) => {
        // Without this the release would also click, and the mouse events
        // browsers send after a touch would count as a press elsewhere.
        if (press.end() && event.cancelable) {
          event.preventDefault();
        }
      },
      onTouchCancel: press.cancel,
    }),
    [press],
  );
}
