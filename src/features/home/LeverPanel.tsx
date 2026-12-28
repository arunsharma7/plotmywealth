import type { Lever } from "../../engine";
import { Button } from "../../ui/components";

const DETAILS: Record<Lever["id"], string> = {
  work: "Your retirement age moves by two years. Pay that ends when you retire carries on until then.",
  spend: "The cut comes out of flexible spending first, then out of essentials, in every year from now on.",
  claim: "Each year you wait after 67 adds 8% to the benefit, for life. Until then your savings pay the bills.",
  "work-less": "Your retirement age moves forward. Pay that ends when you retire stops then too.",
  "spend-more": "The extra goes to flexible spending, in every year from now on.",
};

export function LeverPanel({ lever, onApply, onVersion }: { lever: Lever; onApply: () => void; onVersion: () => void }) {
  return (
    <div className="pmw-explain">
      <p>{DETAILS[lever.id]}</p>
      <p>Putting it in the plan changes your numbers right away. Undo takes it back.</p>
      <Button variant="primary" block onClick={onApply}>Put this in my plan</Button>
      <Button block onClick={onVersion}>Save it as a version to compare</Button>
    </div>
  );
}
