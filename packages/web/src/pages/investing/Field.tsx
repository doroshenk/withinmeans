import { useId, type InputHTMLAttributes } from 'react';

/** A labelled input. */
export function Field({
  label,
  onValue,
  ...input
}: { label: string; onValue: (value: string) => void } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        {...input}
        onChange={(e) => onValue(e.target.value)}
      />
    </div>
  );
}
