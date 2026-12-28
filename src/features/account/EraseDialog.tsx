import { Button } from "../../ui/components";

/** Asked before the plan of someone without an account is erased. */
export function EraseDialog({ name, onDownload, onErase, onKeep }: {
  name: string;
  onDownload: () => void;
  onErase: () => void;
  onKeep: () => void;
}) {
  return (
    <div
      className="pmw-palette-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="erase-title"
      aria-describedby="erase-text"
      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onKeep(); } }}
    >
      <div className="pmw-palette pmw-ask">
        <h2 id="erase-title" className="pmw-h2">Erase "{name}"?</h2>
        <p id="erase-text">Nothing of it stays here, and this can't be undone. A downloaded file can be opened again under Your plans.</p>
        <Button variant="primary" block autoFocus onClick={onKeep}>Keep it</Button>
        <Button block onClick={onDownload}>Download it first</Button>
        <Button variant="danger" block onClick={onErase}>Erase it for good</Button>
      </div>
    </div>
  );
}
