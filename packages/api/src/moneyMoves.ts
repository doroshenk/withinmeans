import type {
  applyMoveSuggestionInput,
  checkOffMoveInput,
  moveKeyInput,
} from '@withinmeans/domain';
import type { z } from 'zod';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export async function checkOffMove(
  _ctx: Ctx,
  _input: z.infer<typeof checkOffMoveInput>,
): Promise<{ movedCents: number }> {
  throw new Error('not implemented');
}

export async function applyMoveSuggestion(
  _ctx: Ctx,
  _input: z.infer<typeof applyMoveSuggestionInput>,
): Promise<{ movedCents: number }> {
  throw new Error('not implemented');
}

export async function uncheckMove(_ctx: Ctx, _input: z.infer<typeof moveKeyInput>): Promise<void> {
  throw new Error('not implemented');
}
