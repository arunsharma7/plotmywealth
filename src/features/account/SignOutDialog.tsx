import { Button } from "../../ui/components";

/** Asked before a sign-out that would lose a change. */
export function SignOutDialog({ onRetry, onDownload, onLeave, onStay }: {
  onRetry: () => void;
  onDownload: () => void;
  onLeave: () => void;
  onStay: () => void;
}) {
  return (
    <div
      className="pmw-palette-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="sign-out-title"
      aria-describedby="sign-out-text"
      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onStay(); } }}
    >
      <div className="pmw-palette pmw-ask">
        <h2 id="sign-out-title" className="pmw-h2">Your last change isn't saved yet</h2>
        <p id="sign-out-text">
          It is only on this device, and signing out takes it off. A downloaded file can be opened again under Your plans.
        </p>
        <Button variant="primary" block autoFocus onClick={onRetry}>Save it and sign out</Button>
        <Button block onClick={onDownload}>Download it and sign out</Button>
        <Button block onClick={onStay}>Stay signed in</Button>
        <Button variant="danger" block onClick={onLeave}>Sign out without it</Button>
      </div>
    </div>
  );
}
