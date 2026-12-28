import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

export interface InspectorDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}

export function InspectorDrawer({
  open,
  title,
  subtitle,
  onClose,
  footer,
  children,
}: InspectorDrawerProps) {
  const panelRef = useRef<HTMLElement>(null);

  // Keyboard and screen reader users land in the panel, and go back to where they were when it closes.
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => before?.focus?.();
  }, [open]);

  if (!open) return null;

  return (
    <>
      <div className="pmw-inspector-backdrop" onClick={onClose} aria-hidden="true" />
      <aside ref={panelRef} className="pmw-inspector" role="dialog" aria-label={title} tabIndex={-1}>
        <div className="pmw-inspector-header">
          <div className="pmw-inspector-titles">
            <h2 className="pmw-inspector-title">{title}</h2>
            {subtitle && <div className="pmw-inspector-subtitle">{subtitle}</div>}
          </div>
          <button type="button" className="pmw-icon-btn" onClick={onClose} aria-label="Close" title="Close (Esc)">
            <Icon name="close" />
          </button>
        </div>
        <div className="pmw-inspector-body">{children}</div>
        {footer && <div className="pmw-inspector-footer">{footer}</div>}
      </aside>
    </>
  );
}
