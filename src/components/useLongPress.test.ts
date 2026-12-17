import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LONG_PRESS_MS, LONG_PRESS_SLOP, createLongPress } from "./useLongPress";

describe("createLongPress", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function track() {
    const fired: [number, number][] = [];
    return { fired, press: createLongPress((x, y) => fired.push([x, y])) };
  }

  it("fires once, at the point pressed, when the finger is held", () => {
    const { fired, press } = track();
    press.start(40, 300);
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(fired).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(fired).toEqual([[40, 300]]);
    vi.advanceTimersByTime(5000);
    expect(fired).toEqual([[40, 300]]);
  });

  it("treats a release before the hold time as a tap", () => {
    const { fired, press } = track();
    press.start(40, 300);
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(press.end()).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(fired).toEqual([]);
  });

  it("reports the release that ends a long press, and only that one", () => {
    const { press } = track();
    press.start(40, 300);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(press.end()).toBe(true);
    // The next touch is an ordinary tap again.
    press.start(40, 300);
    expect(press.end()).toBe(false);
  });

  it("gives up when the finger travels, as it does to scroll", () => {
    const { fired, press } = track();
    press.start(40, 300);
    press.move(40, 300 - LONG_PRESS_SLOP - 1);
    vi.advanceTimersByTime(5000);
    expect(fired).toEqual([]);
    expect(press.end()).toBe(false);
  });

  it("tolerates a finger that wobbles in place", () => {
    const { fired, press } = track();
    press.start(40, 300);
    press.move(40 + LONG_PRESS_SLOP - 1, 300);
    press.move(40, 300 + LONG_PRESS_SLOP - 1);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fired).toEqual([[40, 300]]);
  });

  it("stops when the touch is cancelled", () => {
    const { fired, press } = track();
    press.start(40, 300);
    press.cancel();
    vi.advanceTimersByTime(5000);
    expect(fired).toEqual([]);
    expect(press.end()).toBe(false);
  });

  it("times each touch from its own start", () => {
    const { fired, press } = track();
    press.start(40, 300);
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    press.end();
    press.start(90, 120);
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(fired).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(fired).toEqual([[90, 120]]);
  });
});
