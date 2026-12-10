import { z } from 'zod';
import { loginFields } from './signUp';

/** Spec §3: looking up an invite by its secret token. */
export const inviteTokenInput = z.object({ token: z.string().min(1) });

/** Spec §3, the partner accepting an invite: the secret token plus the partner's own login. */
export const acceptInviteInput = z.object({ token: z.string().min(1), ...loginFields });

export type AcceptInviteInput = z.infer<typeof acceptInviteInput>;
