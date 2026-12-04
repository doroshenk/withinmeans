import { useState } from 'react';

/** A delete button that asks first. */
export function ConfirmDelete({
  label,
  question,
  disabled,
  onDelete,
}: {
  label: string;
  question: string;
  disabled: boolean;
  onDelete: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        className="icon-button"
        aria-label={label}
        onClick={() => setAsking(true)}
      >
        <span aria-hidden="true">✕</span>
      </button>
    );
  }
  return (
    <div className="bill-confirm">
      <span>{question}</span>
      <button type="button" className="button button-quiet" onClick={() => setAsking(false)}>
        Keep it
      </button>
      <button
        type="button"
        className="button"
        disabled={disabled}
        onClick={() => {
          setAsking(false);
          onDelete();
        }}
      >
        Yes, delete
      </button>
    </div>
  );
}
