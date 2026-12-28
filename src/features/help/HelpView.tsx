import { useState } from "react";
import { FIXED_RULES, RULES_2027, TRUST_FUND, WASHINGTON_ESTATE } from "../../engine";
import { Button, Lines, Page, Section, SourceLink } from "../../ui/components";
import { SourceList } from "../explain/SourceList";
import { PAGES, type PageId } from "../pages";
import { guideOf, searchGuides } from "./guides";

export interface HelpViewProps {
  /** The guide in the address, or an empty string for the list. */
  guideId: string;
  onOpenGuide: (id: string) => void;
  onGo: (page: PageId) => void;
  onExplain: () => void;
  onReport: () => void;
}

export function HelpView({ guideId, onOpenGuide, onGo, onExplain, onReport }: HelpViewProps) {
  const [query, setQuery] = useState("");
  const guide = guideOf(guideId);

  if (guide) {
    return (
      <Page narrow advice title={guide.title} lead={guide.summary}>
        <article className="pmw-guide">
          {guide.parts.map((part) => <section key={part.title}><h2 className="pmw-h2">{part.title}</h2><p>{part.text}</p></section>)}
        </article>
        <div className="pmw-actions">
          {guide.next.map((item, index) => <Button key={item.page} variant={index === 0 ? "primary" : "secondary"} onClick={() => onGo(item.page)}>{item.label}</Button>)}
          <Button onClick={() => onOpenGuide("")}>All guides</Button>
        </div>
        <p className="pmw-small">General information for people in the US, with the rules for 2027.</p>
      </Page>
    );
  }

  const found = searchGuides(query);
  const pages = query.trim() === "" ? [] : Object.values(PAGES).filter((page) => page.id !== "more" && page.title.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Page title="What would you like to know?">
      <input
        className="pmw-input pmw-help-search" type="search" placeholder="Try “Roth” or “penalty”" aria-label="Search the guides"
        value={query} onChange={(event) => setQuery(event.target.value)}
      />
      <Section title="Short guides">
        <Lines
          empty="No guide has these words. Try one word, such as “tax” or “health”."
          items={found.map((item) => ({ id: item.id, title: item.title, meta: item.summary, onClick: () => onOpenGuide(item.id) }))}
        />
      </Section>
      {pages.length > 0 && (
        <Section title="Pages"><Lines items={pages.map((page) => ({ id: page.id, title: page.title, onClick: () => onGo(page.id) }))} /></Section>
      )}
      {query.trim() === "" && (
        <>
          <div className="pmw-help-cards">
            <section className="pmw-callout pmw-try">
              <h2 className="pmw-h2">How a figure is made</h2>
              <p>Tap any figure with a dotted line under it, and you see what went into it and the rule behind it.</p>
              <div className="pmw-actions"><Button onClick={onExplain}>See an example</Button></div>
            </section>
            <section className="pmw-callout pmw-try">
              <h2 className="pmw-h2">Something looks wrong?</h2>
              <p>Save a report file and attach it when you tell whoever runs this app. It says which app and browser you use, which kinds of things are in your plan, and the last errors. It holds no names, emails, ages or amounts.</p>
              <div className="pmw-actions"><Button onClick={onReport}>Save report file</Button></div>
            </section>
          </div>
          <Section title="The rules we use" meta="Your plan is never sent to these sites">
            <SourceList sources={[...RULES_2027.sources, ...FIXED_RULES.sources, TRUST_FUND.source, WASHINGTON_ESTATE.source]} />
          </Section>
          <p className="pmw-small"><SourceLink /></p>
        </>
      )}
    </Page>
  );
}
