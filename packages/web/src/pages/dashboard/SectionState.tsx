/** Spec §6.14 (c): one section with nothing yet, on a page that otherwise has data. */
export function SectionState({
  mark,
  title,
  text,
  action,
}: {
  /** The character in the badge. */
  mark: string;
  title: string;
  text: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="section-state">
      <span className="section-state-mark" aria-hidden="true">
        {mark}
      </span>
      <div>
        <h3>{title}</h3>
        <p>{text}</p>
        {action && (
          <button type="button" className="link-button" onClick={action.onClick}>
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}
