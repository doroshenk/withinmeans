export interface ConfirmEmailProps {
  email?: string | undefined;
  sendCode: () => Promise<void>;
  confirm: (code: string) => Promise<void>;
  onConfirmed: () => void;
  onSignOut?: (() => void) | undefined;
}

/** H-01: enter the code that confirms the login's email. Not implemented yet. */
export function ConfirmEmail(_props: ConfirmEmailProps): never {
  throw new Error('not implemented');
}
