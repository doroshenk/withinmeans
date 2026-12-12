import type { TwoFactorClient } from '../auth/types';

export interface TwoFactorProps {
  twoFactor: TwoFactorClient;
  /** The signed-in login's email: the name the authenticator app shows. */
  email?: string | undefined;
  onBack: () => void;
}

export function TwoFactor(_props: TwoFactorProps): never {
  throw new Error('not implemented');
}
