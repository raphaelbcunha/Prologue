// PROTOTYPE (throwaway): see variant.ts. The floating bar that flips between
// variants; ← and → do the same. Deliberately not in Prologue's style, so it
// never reads as part of the design being judged.
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { setVariant, useVariant, VARIANTS } from "./variant";
import "./prototype.css";

export function PrototypeSwitcher() {
  const variant = useVariant();
  const index = VARIANTS.findIndex((v) => v.key === variant);
  const step = (by: number) =>
    setVariant(VARIANTS[(index + by + VARIANTS.length) % VARIANTS.length].key);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        target?.closest("input, textarea, select, [contenteditable]")
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        step(-1);
      } else if (e.key === "ArrowRight") {
        step(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return createPortal(
    <div className="proto-switcher" role="group" aria-label="Prototype variant">
      <button type="button" aria-label="Previous variant" onClick={() => step(-1)}>
        ←
      </button>
      <span className="proto-switcher-label">
        <span className="proto-switcher-tag">Prototype</span>
        {index + 1}/{VARIANTS.length} · {VARIANTS[index].name}
      </span>
      <button type="button" aria-label="Next variant" onClick={() => step(1)}>
        →
      </button>
    </div>,
    document.body,
  );
}
