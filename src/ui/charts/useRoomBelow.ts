import { useCallback, useEffect, useRef, useState } from "react";

/**
 * How tall a chart can be so that it and `after` more pixels still fit in the window. Null on small screens,
 * where people scroll anyway, and until the page has been measured.
 */
export function useRoomBelow(after: number, least: number): [(node: HTMLElement | null) => void, number | undefined] {
  const [room, setRoom] = useState<number | undefined>(undefined);
  const nodeRef = useRef<HTMLElement | null>(null);
  const measure = useCallback(() => {
    const node = nodeRef.current;
    if (!node) return;
    if (window.innerWidth < 1024) {
      setRoom(undefined);
      return;
    }
    // Where the chart starts when nothing is scrolled.
    const top = node.getBoundingClientRect().top + (node.closest(".pmw-main")?.scrollTop ?? 0);
    setRoom(Math.max(least, Math.round(window.innerHeight - top - after)));
  }, [after, least]);
  const ref = useCallback((node: HTMLElement | null) => {
    nodeRef.current = node;
    measure();
  }, [measure]);
  useEffect(() => {
    window.addEventListener("resize", measure);
    // The heading above takes another line once the answer is in, or in a narrower window.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    const page = nodeRef.current?.parentElement;
    if (page) observer?.observe(page);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [measure]);
  return [ref, room];
}
