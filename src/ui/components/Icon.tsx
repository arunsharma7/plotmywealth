const PATHS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  plan: "M6 3h9l4 4v14H6zM9 11h7M9 15h7",
  cash: "M4 7h14l-3-3M20 17H6l3 3",
  test: "M3 17c3 0 4-10 8-10s5 6 10 4M3 21h18",
  tax: "M5 19L19 5M7.5 9a2 2 0 100-4 2 2 0 000 4zM16.5 19a2 2 0 100-4 2 2 0 000 4z",
  draw: "M12 3v12M7 10l5 5 5-5M4 20h16",
  estate: "M12 21V9M12 13c-5 0-7-3-7-7 4 0 7 2 7 7zM12 11c0-4 3-6 7-6 0 4-2 6-7 6z",
  compare: "M7 4v16M17 4v16M3 9h8M13 14h8",
  report: "M12 3v11M8 10l4 4 4-4M5 17v4h14v-4",
  whatif: "M4 8h10M18 8h2M4 16h2M10 16h10M16 10.2a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4zM8 18.2a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4z",
  help: "M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 113.5 2.3c-.7.4-1 .9-1 1.7M12 17v.1",
  more: "M4 7h16M4 12h16M4 17h16",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5",
  undo: "M9 7L4 12l5 5M4 12h10a5 5 0 010 10",
  redo: "M15 7l5 5-5 5M20 12H10a5 5 0 000 10",
  down: "M8 10l4 4 4-4",
  right: "M10 7l5 5-5 5",
  back: "M14 7l-5 5 5 5",
  check: "M5 13l4 4L19 7",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  warn: "M12 4l9 16H3zM12 10v4M12 17v.1",
  person: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6",
  signOut: "M14 4H5v16h9M10 12h11M17 8l4 4-4 4",
  sync: "M4 12a8 8 0 0114-5l2 2M20 5v4h-4M20 12a8 8 0 01-14 5l-2-2M4 19v-4h4",
  windfall: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18",
  medical: "M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10zM9.5 11.5h5M12 9v5",
  globe: "M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18",
  flag: "M5 21V4h11l-2 4.5L16 13H5",
  once: "M6 5h12a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2zM8 3v4M16 3v4M4 10h16M12 14h.1",
  couple: "M9 12a3 3 0 100-6 3 3 0 000 6zM3 20c0-3 2.7-5 6-5s6 2 6 5M16.5 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM16.5 15c2.5 0 4.5 1.7 4.5 4.5",
} as const;

export type IconName = keyof typeof PATHS;

const CARD = "M7 3h10a4 4 0 014 4v10a4 4 0 01-4 4H7a4 4 0 01-4-4V7a4 4 0 014-4z";

/** Solid versions for the open tab of the phone's menu. Inner shapes are cut out. */
const FILLED: Partial<Record<IconName, { d: string; rim?: boolean }>> = {
  home: { d: PATHS.home, rim: true },
  plan: { d: "M7 2.5h8.3L20 7.2V20a1.5 1.5 0 01-1.5 1.5H7A1.5 1.5 0 015.5 20V4A1.5 1.5 0 017 2.5zM9 10.1h7v1.8H9zM9 14.1h7v1.8H9z" },
  cash: { d: `${CARD}M6.2 7.7h7.6V5.5l4 3.1-4 3.1V9.5H6.2zM17.8 14.5h-7.6v-2.2l-4 3.1 4 3.1v-2.2h7.6z` },
  test: { d: "M3 17c3 0 4-10 8-10s5 6 10 4v10H3z", rim: true },
  more: { d: `${CARD}M7 7.3h10v1.8H7zM7 11.1h10v1.8H7zM7 14.9h10v1.8H7z` },
};

/** `filled` is for the few icons that have a solid version. The others stay outlines. */
export function Icon({ name, size = 18, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  const solid = filled ? FILLED[name] : undefined;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={solid ? "currentColor" : "none"}
      fillRule="evenodd"
      stroke={solid && !solid.rim ? "none" : "currentColor"}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="pmw-icon"
      data-filled={solid ? "" : undefined}
    >
      <path d={solid?.d ?? PATHS[name]} />
    </svg>
  );
}
