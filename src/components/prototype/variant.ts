// PROTOTYPE (throwaway, never merge to main as is).
//
// Question: how should the sidebar let a reviewer collapse files by folder,
// the way an IDE's file tree does?
//
// Plan: three variants of the sidebar's file list, plus today's flat list,
// switchable with `?variant=` on the review screen itself, so each is judged
// against the real toolbar, diff pane, and data.
//
// Only active in dev or in a build made with VITE_PROTOTYPE=1.
import { useSyncExternalStore } from "react";

export const PROTOTYPE =
  import.meta.env.DEV || import.meta.env.VITE_PROTOTYPE === "1";

export const VARIANTS = [
  { key: "flat", name: "Today: flat list" },
  { key: "tree", name: "Tree" },
  { key: "compact", name: "Compact tree" },
  { key: "groups", name: "Folder groups" },
] as const;

export type VariantKey = (typeof VARIANTS)[number]["key"];

const listeners = new Set<() => void>();

function read(): VariantKey {
  if (!PROTOTYPE) {
    return "flat";
  }
  const value = new URLSearchParams(window.location.search).get("variant");
  return VARIANTS.find((v) => v.key === value)?.key ?? "flat";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

/** The variant in the URL, so a link or reload keeps it. */
export function useVariant(): VariantKey {
  return useSyncExternalStore(subscribe, read);
}

export function setVariant(key: VariantKey) {
  const url = new URL(window.location.href);
  url.searchParams.set("variant", key);
  window.history.replaceState(window.history.state, "", url);
  listeners.forEach((listener) => listener());
}
