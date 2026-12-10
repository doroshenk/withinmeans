import {
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  AdminSetUserPasswordCommand,
  UsernameExistsException,
  type CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';

/** What the API needs from the login provider (Cognito in production). */
export interface IdentityProvider {
  /** Creates a login; resolves 'exists' (never throws) when the email already has one. */
  createLogin(email: string, password: string): Promise<{ sub: string } | 'exists'>;
  /** Undoes createLogin when the database step fails. */
  deleteLogin(email: string): Promise<void>;
  /** H-01: has the login with this Cognito sub confirmed its email with a code? */
  isEmailVerified(sub: string): Promise<boolean>;
  /** H-01: when a login that has not confirmed its email was made; undefined otherwise. */
  unconfirmedSince(email: string): Promise<Date | undefined>;
}

/**
 * Sign-up goes through our API, not the pool's public SignUp, so the answer never reveals
 * whether an email has an account. The login can sign in with its password, but its email is
 * not verified until it enters the code Cognito emails (H-01). Console: Cognito → User pools → Users.
 */
export function createCognitoIdentityProvider(opts: {
  userPoolId: string;
  client: Pick<CognitoIdentityProviderClient, 'send'>;
}): IdentityProvider {
  const { userPoolId, client } = opts;
  /** Logins (by sub) already confirmed: asked once per Lambda instance. */
  const verified = new Set<string>();
  const deleteLogin = async (email: string) => {
    await client.send(new AdminDeleteUserCommand({ UserPoolId: userPoolId, Username: email }));
  };
  return {
    deleteLogin,
    async unconfirmedSince(email) {
      let user;
      try {
        user = await client.send(
          new AdminGetUserCommand({ UserPoolId: userPoolId, Username: email }),
        );
      } catch (err) {
        if (err instanceof Error && err.name === 'UserNotFoundException') return undefined;
        throw err;
      }
      const confirmed = user.UserAttributes?.some(
        (a) => a.Name === 'email_verified' && a.Value === 'true',
      );
      return confirmed === true ? undefined : user.UserCreateDate;
    },
    async isEmailVerified(sub) {
      if (verified.has(sub)) return true;
      // The token's sub is Cognito's username when email is the sign-in attribute.
      const user = await client.send(
        new AdminGetUserCommand({ UserPoolId: userPoolId, Username: sub }),
      );
      const yes = user.UserAttributes?.some(
        (a) => a.Name === 'email_verified' && a.Value === 'true',
      );
      // A confirmed email stays confirmed, so it is remembered for this Lambda's life.
      if (yes === true) verified.add(sub);
      return yes === true;
    },
    async createLogin(email, password) {
      let sub: string | undefined;
      try {
        const created = await client.send(
          new AdminCreateUserCommand({
            UserPoolId: userPoolId,
            Username: email,
            MessageAction: 'SUPPRESS',
            // H-01: not verified here. The login confirms it with an emailed code after sign-in.
            UserAttributes: [{ Name: 'email', Value: email }],
          }),
        );
        sub = created.User?.Attributes?.find((a) => a.Name === 'sub')?.Value;
      } catch (err) {
        if (err instanceof UsernameExistsException) return 'exists';
        throw err;
      }
      try {
        if (sub === undefined) throw new Error('Cognito returned no sub for the new user');
        await client.send(
          new AdminSetUserPasswordCommand({
            UserPoolId: userPoolId,
            Username: email,
            Password: password,
            Permanent: true,
          }),
        );
        return { sub };
      } catch (err) {
        await deleteLogin(email);
        throw err;
      }
    },
  };
}
