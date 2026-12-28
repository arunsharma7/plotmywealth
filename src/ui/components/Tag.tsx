import type { ReactNode } from "react";

export type TagTone = "neutral" | "positive" | "warning" | "danger" | "highlight" | "cobalt";

export interface TagProps {
  tone?: TagTone;
  children: ReactNode;
  className?: string;
}

export function Tag({ tone = "neutral", children, className = "" }: TagProps) {
  return (
    <span className={`pmw-tag pmw-tag-${tone} ${className}`.trim()}>
      {children}
    </span>
  );
}
