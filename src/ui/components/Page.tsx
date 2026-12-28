import type { ReactNode } from "react";
import { AdviceNote, AdviceStar } from "./AdviceNote";
import { Icon } from "./Icon";

/** The yellow highlighter. Use it once on a page, on the answer. */
export function Mark({ children }: { children: ReactNode }) {
  return <mark className="pmw-mark">{children}</mark>;
}

/** The title of a page is its answer. `aside` is the notes column on a wide screen. */
export function Page({ title, lead, tabs, aside, narrow = false, advice = false, children }: {
  title: ReactNode;
  lead?: ReactNode;
  tabs?: ReactNode;
  aside?: ReactNode;
  /** For settings and short lists, which are hard to read across a wide window. */
  narrow?: boolean;
  /** For a page that suggests what to do with money: an asterisk on the title, and the note about advice at the end. */
  advice?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`pmw-page ${narrow ? "pmw-page-narrow" : ""}`}>
      <div className="pmw-page-body">
        <div className="pmw-page-head">
          <h1 className="pmw-answer">{title}{advice && <AdviceStar />}</h1>
          {lead && <p className="pmw-lead">{lead}</p>}
        </div>
        {tabs}
        {children}
        {advice && <AdviceNote />}
      </div>
      {aside && <aside className="pmw-page-aside" aria-label="Notes">{aside}</aside>}
    </div>
  );
}

export function Section({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <section className="pmw-section">
      <div className="pmw-section-head">
        <h2 className="pmw-h2">{title}</h2>
        {meta && <span className="pmw-small">{meta}</span>}
      </div>
      {children}
    </section>
  );
}

export interface Fact {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}

export function Facts({ items }: { items: readonly Fact[] }) {
  return (
    <dl className="pmw-facts" data-count={items.length}>
      {items.map((item) => (
        <div key={item.label} className="pmw-fact">
          <dt>{item.label}</dt>
          <dd className="pmw-fact-value">{item.value}</dd>
          {item.note && <dd className="pmw-fact-note">{item.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** A figure that can explain itself. */
export function Explained({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="pmw-explained" onClick={onClick}>{children}</button>;
}

export interface NoteItem {
  id: string;
  title: string;
  body: string;
  action?: { label: string; run: () => void };
}

export function Notes({ title, items }: { title: string; items: readonly NoteItem[] }) {
  if (items.length === 0) return null;
  return (
    <section className="pmw-notes">
      <h2 className="pmw-h2">{title}</h2>
      {items.map((item) => (
        <div key={item.id} className="pmw-note">
          <h3>{item.title}</h3>
          <p>{item.body}</p>
          {item.action && <button type="button" className="pmw-link" onClick={item.action.run}>{item.action.label}</button>}
        </div>
      ))}
    </section>
  );
}

export interface TabItem<T extends string> {
  id: T;
  label: string;
  /** Used on a phone, where the full label doesn't fit. */
  short?: string;
}

export function Tabs<T extends string>({ items, active, onSelect, label }: {
  items: readonly TabItem<T>[];
  active: T;
  onSelect: (id: T) => void;
  label: string;
}) {
  return (
    <nav className="pmw-tabs" aria-label={label} style={{ "--tabs": items.length } as React.CSSProperties}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="pmw-tab"
          aria-current={item.id === active ? "page" : undefined}
          aria-label={item.label}
          onClick={() => onSelect(item.id)}
        >
          <span className="pmw-tab-full">{item.label}</span>
          <span className="pmw-tab-short">{item.short ?? item.label}</span>
        </button>
      ))}
    </nav>
  );
}

export interface LineItem {
  id: string;
  title: string;
  meta?: ReactNode;
  value?: ReactNode;
  onClick?: () => void;
}

/** Hairline rows, as in a paper ledger. */
export function Lines({ items, empty }: { items: readonly LineItem[]; empty?: string }) {
  if (items.length === 0) return empty ? <p className="pmw-small">{empty}</p> : null;
  return (
    <div className="pmw-lines">
      {items.map((item) => {
        const content = (
          <>
            <span className="pmw-line-text">
              <span className="pmw-line-title">{item.title}</span>
              {item.meta && <span className="pmw-line-meta">{item.meta}</span>}
            </span>
            <span className="pmw-line-value">
              {item.value}
              {item.onClick && <Icon name="right" size={16} />}
            </span>
          </>
        );
        return item.onClick
          ? <button key={item.id} type="button" className="pmw-line" onClick={item.onClick}>{content}</button>
          : <div key={item.id} className="pmw-line">{content}</div>;
      })}
    </div>
  );
}

export interface Column<T> {
  id: string;
  label: string;
  value: (row: T) => ReactNode;
  /** Numbers line up on the right. */
  number?: boolean;
  /** Left out on a phone, where the table must fit without scrolling sideways. */
  wide?: boolean;
}

export function DataTable<T>({ columns, rows, rowKey, selected, onSelect, caption }: {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string | number;
  selected?: string | number | null;
  onSelect?: (row: T) => void;
  caption: string;
}) {
  return (
    <table className="pmw-data">
      <caption className="pmw-hidden">{caption}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.id} scope="col" className={`${column.number ? "num" : ""} ${column.wide ? "wide" : ""}`}>
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const key = rowKey(row);
          return (
            <tr
              key={key}
              className={key === selected ? "selected" : undefined}
              onClick={onSelect ? () => onSelect(row) : undefined}
              data-clickable={onSelect ? "" : undefined}
            >
              {columns.map((column, index) => {
                const className = `${column.number ? "num" : ""} ${column.wide ? "wide" : ""}`;
                if (index > 0) return <td key={column.id} className={className}>{column.value(row)}</td>;
                return (
                  <th key={column.id} scope="row" className={className}>
                    {onSelect
                      ? <button type="button" className="pmw-cell-btn">{column.value(row)}</button>
                      : column.value(row)}
                  </th>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Sources({ children }: { children: ReactNode }) {
  return <p className="pmw-sources">{children}</p>;
}
