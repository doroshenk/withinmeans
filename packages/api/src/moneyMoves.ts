import { moneyMoves } from '@withinmeans/db';
import type {
  applyMoveSuggestionInput,
  checkOffMoveInput,
  MoneyMoveItem,
  moveKeyInput,
  Week,
} from '@withinmeans/domain';
import type { z } from 'zod';
import { translated } from './errors.js';
import type { MemberContext } from './invitePartner.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface RecordedMove {
  movedCents: number;
}

const now = (ctx: Ctx) => new Date(ctx.clock.now().epochMilliseconds);

/** A month's checked-off moves, as the domain rules take them. */
export async function monthMoveItems(ctx: Ctx, ym: string): Promise<MoneyMoveItem[]> {
  return (await moneyMoves.list(ctx.db, ctx.household))
    .filter((m) => m.ym === ym)
    .map((m) => ({ week: m.week as Week, bucket: m.bucket, movedCents: Number(m.moved_cents) }));
}

/** Spec §5.4: checks off a move, for everything available or for a different amount. */
export const checkOffMove = (ctx: Ctx, input: z.infer<typeof checkOffMoveInput>) =>
  translated(async (): Promise<RecordedMove> => {
    const { movedCents, ...key } = input;
    const row = await moneyMoves.checkOff(ctx.db, ctx.household, {
      ...key,
      ...(movedCents !== undefined && { movedCents }),
      at: now(ctx),
    });
    return { movedCents: Number(row.moved_cents) };
  });

/** Spec §5.5 "Use": the suggestion's total becomes the move. Holdings stay as they are. */
export const applyMoveSuggestion = (ctx: Ctx, input: z.infer<typeof applyMoveSuggestionInput>) =>
  translated(async (): Promise<RecordedMove> => {
    const row = await moneyMoves.applySuggestion(ctx.db, ctx.household, { ...input, at: now(ctx) });
    return { movedCents: Number(row.moved_cents) };
  });

/** Spec §5.4: unchecking deletes the moved amount. */
export const uncheckMove = (ctx: Ctx, input: z.infer<typeof moveKeyInput>) =>
  translated(() => moneyMoves.uncheck(ctx.db, ctx.household, input));
