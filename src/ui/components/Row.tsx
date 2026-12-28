import type { ReactNode } from "react";

export interface RowProps {
  title: string;
  meta?: string;
  value?: ReactNode;
  valueTone?: "default" | "positive" | "danger" | "muted";
  leading?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

export function Row({
  title,
  meta,
  value,
  valueTone = "default",
  leading,
  selected = false,
  onClick,
  className = "",
}: RowProps) {
  const interactive = typeof onClick === "function";
  const classes = [
    "pmw-row",
    interactive ? "pmw-row-interactive" : "",
    selected ? "pmw-row-selected" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      <div className="pmw-row-main">
        {leading && <span>{leading}</span>}
        <span className="pmw-row-text">
          <span className="pmw-row-title">{title}</span>
          {meta && <span className="pmw-row-meta">{meta}</span>}
        </span>
      </div>
      {value !== undefined && (
        <span className={`pmw-row-value pmw-tone-${valueTone}`}>{value}</span>
      )}
    </>
  );

  if (interactive) {
    return (
      <button type="button" className={classes} onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div className={classes}>{content}</div>;
}
