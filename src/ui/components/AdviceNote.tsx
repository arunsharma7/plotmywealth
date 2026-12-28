import type { ReactNode } from "react";
import { SOURCE_URL } from "../../brand";

/** Behind the sentence or title that the footnote belongs to. */
export function AdviceStar() {
  return <span className="pmw-advice-star"><span aria-hidden="true">*</span><span className="pmw-hidden"> (see the note at the end of the page)</span></span>;
}

/** The one text about advice, for every page and report that suggests something. */
export function AdviceNote({ children }: { children?: ReactNode }) {
  return (
    <p className="pmw-advice">
      * Plot My Wealth is a planning tool for education. It isn't financial, tax or legal advice. Check with a CPA, a financial adviser or a lawyer before you act.{children}
    </p>
  );
}

export function SourceLink() {
  return <>Free software under the GNU AGPL. <a href={SOURCE_URL} target="_blank" rel="noreferrer">Get the source code</a></>;
}
