import { z } from 'zod';
import { loginFields } from './signUp';
import { TOKEN_MAX_LENGTH, tooLongMessage } from './textLimits';

/** Spec §3: looking up an invite by its secret token. */
export const inviteTokenInput = z.object({
  token: z.string().min(1).max(TOKEN_MAX_LENGTH, tooLongMessage(TOKEN_MAX_LENGTH)),
});

/** Spec §3, the partner accepting an invite: the secret token plus the partner's own login. */
export const acceptInviteInput = z.object({
  token: z.string().min(1).max(TOKEN_MAX_LENGTH, tooLongMessage(TOKEN_MAX_LENGTH)),
  ...loginFields,
});

export type AcceptInviteInput = z.infer<typeof acceptInviteInput>;
