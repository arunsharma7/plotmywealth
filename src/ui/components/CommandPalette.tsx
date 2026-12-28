import { useEffect, useMemo, useRef, useState } from "react";

export interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords?: string;
  run: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  commands: readonly CommandItem[];
  onClose: () => void;
}

export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => clearTimeout(timer);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((cmd) => {
      const hay = `${cmd.group} ${cmd.label} ${cmd.keywords ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [commands, query]);

  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  if (!open) return null;

  const handleClose = () => {
    setQuery("");
    setActiveIndex(0);
    onClose();
  };

  const execute = (item: CommandItem) => {
    setQuery("");
    setActiveIndex(0);
    onClose();
    item.run();
    // The search field is gone, so the keyboard goes on from the page that opened.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.querySelector<HTMLElement>("main")?.focus();
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((safeIndex + 1) % filtered.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((safeIndex - 1 + filtered.length) % filtered.length);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filtered[safeIndex];
      if (target) execute(target);
    } else if (event.key === "Escape") {
      event.preventDefault();
      handleClose();
    }
  };

  return (
    <div className="pmw-palette-backdrop" onClick={handleClose} role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="pmw-palette" onClick={(event) => event.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className="pmw-palette-input-wrap">
          <input
            ref={inputRef}
            type="text"
            className="pmw-palette-input"
            placeholder="Jump to view, add item, switch theme, export..."
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
          />
          <kbd className="pmw-kbd">Esc</kbd>
        </div>
        <div className="pmw-palette-list" role="listbox">
          {filtered.length === 0 ? (
            <div className="pmw-palette-empty">No matching commands.</div>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === safeIndex}
                className={`pmw-palette-item ${index === safeIndex ? "active" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => execute(item)}
              >
                <span className="pmw-palette-item-left">
                  <span className="pmw-palette-group">{item.group}</span>
                  <span className="pmw-palette-label">{item.label}</span>
                </span>
                {item.hint && <kbd className="pmw-kbd">{item.hint}</kbd>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
