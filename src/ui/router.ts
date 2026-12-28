import { useCallback, useSyncExternalStore } from "react";

/** The page is kept in the address after a `#`, so back, reload and bookmarks work on any host. */
export function pathFromHash(hash: string): string {
  return hash.replace(/^#\/?/, "").split("?")[0].replace(/\/+$/, "");
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

const read = (): string => pathFromHash(window.location.hash);

export function useRoute(): [path: string, go: (path: string) => void] {
  const path = useSyncExternalStore(subscribe, read, () => "");
  const go = useCallback((next: string) => {
    if (next !== read()) window.location.hash = `/${next}`;
  }, []);
  return [path, go];
}
