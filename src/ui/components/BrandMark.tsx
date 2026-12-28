import { useId } from "react";

export interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Horizon Compass brand mark for Plot My Wealth.
 * Uses a unique SVG mask id per instance so the gold beacon cutout stays clean
 * on any theme background.
 */
export function BrandMark({ size = 24, className = "" }: BrandMarkProps) {
  const maskId = `pmw-beacon-${useId().replace(/:/g, "")}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <mask id={maskId}>
          <rect width="64" height="64" fill="#fff" />
          <circle cx="40.6" cy="23.4" r="8.2" fill="#000" />
        </mask>
      </defs>
      <path
        d="M13 36 A15 15 0 0 1 28 51"
        stroke="var(--ink)"
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity="0.45"
      />
      <path
        d="M13 24 A27 27 0 0 1 40 51"
        stroke="var(--ink)"
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      <path
        d="M13 12 A39 39 0 0 1 52 51"
        stroke="var(--series-forest)"
        strokeWidth="6.5"
        strokeLinecap="round"
        mask={`url(#${maskId})`}
      />
      <circle cx="40.6" cy="23.4" r="5.2" fill="var(--brand-gold, #F2A900)" />
      <circle cx="13" cy="51" r="5.5" fill="var(--ink)" />
    </svg>
  );
}
