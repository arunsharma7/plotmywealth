import type { RuleSource } from "../../engine";

export function SourceList({ sources }: { sources: readonly RuleSource[] }) {
  return (
    <ul className="pmw-source-list">
      {sources.map((source) => (
        <li key={source.url}>
          <strong>{source.topic}</strong>
          <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
          <span>Read on {source.readOn}</span>
        </li>
      ))}
    </ul>
  );
}
