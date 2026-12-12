/**
 * H-09: how a password sign-in ended. `code-needed`: the login has two-step sign-in on, so it
 * finishes with `confirmSignInCode`. Undefined (older fakes) reads as signed in.
 */
export type SignInResult = 'signed-in' | 'code-needed';

/** H-09: a member's own two-step sign-in with an authenticator app (Cognito software token). */
export interface TwoFactorClient {
  /** Is it on for the signed-in login? */
  status(): Promise<boolean>;
  /** Starts setting it up: the secret to put in the authenticator app (as a QR code or typed). */
  start(): Promise<string>;
  /** Checks a code from the app, then turns it on. A wrong code turns nothing on. */
  finish(code: string): Promise<void>;
  turnOff(): Promise<void>;
}

/** What the screens need from the identity provider. The real one wraps Cognito (cognito.ts). */
export interface AuthClient {
  // `void`: fakes from before H-09 resolve with nothing, which reads as signed in.
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type
  signIn(email: string, password: string, keepSignedIn: boolean): Promise<SignInResult | void>;
  /** H-09: finishes a sign-in that answered `code-needed`, with a code from the app. */
  confirmSignInCode?(code: string): Promise<void>;
  /** H-09: gives up on a sign-in waiting for a code, forgetting its password. */
  cancelSignInCode?(): void;
  /** H-09: turning two-step sign-in on and off. */
  twoFactor?: TwoFactorClient;
  /** Cognito emails a reset code. Resolves the same whether or not the address has an account. */
  forgotPassword(email: string): Promise<void>;
  /** Sets a new password using the emailed code. */
  resetPassword(email: string, code: string, newPassword: string): Promise<void>;
  signOut(): void;
  getAccessToken(): Promise<string | undefined>;
  /** The email of the signed-in session. Only for showing who is signed in. */
  getEmail?(): Promise<string | undefined>;
  /** H-01: has the signed-in login confirmed its email? Undefined means it isn't asked. */
  isEmailVerified?(): Promise<boolean>;
  /** H-01: emails the signed-in login a code that confirms its email. */
  sendEmailCode?(): Promise<void>;
  /** H-01: confirms the email with that code. */
  confirmEmail?(code: string): Promise<void>;
}
