import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { acceptInviteInput, inviteTokenInput } from './acceptInvite';
import { addAccountInput } from './accounts';
import { addBillInput, updateBillInput } from './billsPage';
import { createCategoryInput, renameCategoryInput } from './categories';
import { saveDividendWeekInput } from './dividends';
import { addHoldingInput, recordShareTradeInput } from './holdings';
import { invitePartnerInput } from './invite';
import { addOtherIncomeInput } from './otherIncome';
import { addPayScheduleInput } from './paychecks';
import { addRecurringBillInput, updateRecurringBillInput } from './recurringBills';
import { signUpInput } from './signUp';
import {
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH,
  NOTE_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  TICKER_MAX_LENGTH,
  TIME_ZONE_MAX_LENGTH,
  TOKEN_MAX_LENGTH,
  tooLongMessage,
} from './textLimits';

const ID = '00000000-0000-4000-8000-000000000001';
const login = { name: 'Sam', email: 'sam@example.com', password: 'longenough' };
const solo = { mode: 'solo', ...login, timeZone: 'America/Chicago' };

/** An email address of exactly `length` characters. */
function emailOf(length: number): string {
  const domain = '@example.com';
  return `${'a'.repeat(length - domain.length)}${domain}`;
}

interface Case {
  schema: z.ZodType;
  valid: Record<string, unknown>;
  field: string;
  limit: number;
  /** A value of the given length that is otherwise valid. */
  text?: (length: number) => string;
}

const CASES: Record<string, Case> = {
  'account name': {
    schema: addAccountInput,
    valid: { name: 'Checking', type: 'checking', balanceCents: 0 },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  'bill name': {
    schema: addBillInput,
    valid: { name: 'Rent', amountCents: 100, dueDate: '2026-11-20', categoryId: ID, paid: false },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  'edited bill name': {
    schema: updateBillInput,
    valid: { id: ID, name: 'Rent', amountCents: 100, dueDate: '2026-11-20', categoryId: ID },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  'new category name': {
    schema: createCategoryInput,
    valid: { name: 'Home', colorIndex: 0 },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  'renamed category': {
    schema: renameCategoryInput,
    valid: { id: ID, name: 'Home' },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  'pay schedule name': {
    schema: addPayScheduleInput,
    valid: { name: 'Sam', frequency: 'biweekly', anchorDate: '2026-11-20', usualCents: 100 },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  'recurring bill name': {
    schema: addRecurringBillInput,
    valid: { name: 'Rent', estimateCents: 100, dueDay: 1, categoryId: ID, autopay: false },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  'edited recurring bill name': {
    schema: updateRecurringBillInput,
    valid: { id: ID, name: 'Rent', estimateCents: 100, dueDay: 1, categoryId: ID, autopay: false },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  'other income source': {
    schema: addOtherIncomeInput,
    valid: { date: '2026-11-18', source: 'Gift', type: 'gift', amountCents: 100 },
    field: 'source',
    limit: NAME_MAX_LENGTH,
  },
  'other income note': {
    schema: addOtherIncomeInput,
    valid: { date: '2026-11-18', source: 'Gift', type: 'gift', amountCents: 100 },
    field: 'note',
    limit: NOTE_MAX_LENGTH,
  },
  'sign-up first name': { schema: signUpInput, valid: solo, field: 'name', limit: NAME_MAX_LENGTH },
  'sign-up email': {
    schema: signUpInput,
    valid: solo,
    field: 'email',
    limit: EMAIL_MAX_LENGTH,
    text: emailOf,
  },
  'sign-up password': {
    schema: signUpInput,
    valid: solo,
    field: 'password',
    limit: PASSWORD_MAX_LENGTH,
  },
  'sign-up time zone': {
    schema: signUpInput,
    valid: solo,
    field: 'timeZone',
    limit: TIME_ZONE_MAX_LENGTH,
    text: (n) => `Etc/${'x'.repeat(n - 4)}`,
  },
  'household name': {
    schema: signUpInput,
    valid: { ...solo, mode: 'partner', householdName: 'Home' },
    field: 'householdName',
    limit: NAME_MAX_LENGTH,
  },
  'invite token': {
    schema: acceptInviteInput,
    valid: { token: 'abc', ...login },
    field: 'token',
    limit: TOKEN_MAX_LENGTH,
  },
  'looked-up invite token': {
    schema: inviteTokenInput,
    valid: { token: 'abc' },
    field: 'token',
    limit: TOKEN_MAX_LENGTH,
  },
  'accepting partner name': {
    schema: acceptInviteInput,
    valid: { token: 'abc', ...login },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  'accepting partner email': {
    schema: acceptInviteInput,
    valid: { token: 'abc', ...login },
    field: 'email',
    limit: EMAIL_MAX_LENGTH,
    text: emailOf,
  },
  "partner's name": {
    schema: invitePartnerInput,
    valid: { name: 'Alex', email: 'alex@example.com', role: 'full' },
    field: 'name',
    limit: NAME_MAX_LENGTH,
  },
  "partner's email": {
    schema: invitePartnerInput,
    valid: { name: 'Alex', email: 'alex@example.com', role: 'full' },
    field: 'email',
    limit: EMAIL_MAX_LENGTH,
    text: emailOf,
  },
  'holding ticker': {
    schema: addHoldingInput,
    valid: { ticker: 'SCHD', payFrequency: 'monthly', sharesMicro: 1, priceCents: 1 },
    field: 'ticker',
    limit: TICKER_MAX_LENGTH,
    text: (n) => `${' '.repeat(n - 4)}SCHD`,
  },
  'trade ticker': {
    schema: recordShareTradeInput,
    valid: { ticker: 'SCHD', side: 'buy', date: '2026-11-18', sharesMicro: 1, priceCents: 1 },
    field: 'ticker',
    limit: TICKER_MAX_LENGTH,
    text: (n) => `${' '.repeat(n - 4)}SCHD`,
  },
  'dividend ticker': {
    schema: saveDividendWeekInput,
    valid: { ticker: 'SCHD', weekOf: '2026-11-16', amounts: [null, null, null, null, null] },
    field: 'ticker',
    limit: TICKER_MAX_LENGTH,
    text: (n) => `${' '.repeat(n - 4)}SCHD`,
  },
};

describe('H-04: text inputs have a maximum length', () => {
  it.each(Object.entries(CASES))('H-04: the %s allows its limit and refuses one more', (_, c) => {
    expect(c.schema.safeParse(c.valid).success).toBe(true);
    const text = c.text ?? ((n: number) => 'a'.repeat(n));
    const atLimit = c.schema.safeParse({ ...c.valid, [c.field]: text(c.limit) });
    expect(atLimit.error?.issues ?? []).not.toContainEqual(
      expect.objectContaining({ message: tooLongMessage(c.limit) }),
    );

    const result = c.schema.safeParse({ ...c.valid, [c.field]: text(c.limit + 1) });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: [c.field], message: tooLongMessage(c.limit) }),
    );
  });

  it('H-04: says how many characters are allowed', () => {
    expect(tooLongMessage(60)).toBe('Use 60 characters or fewer.');
  });

  it('H-04: the limits', () => {
    expect({
      NAME_MAX_LENGTH,
      NOTE_MAX_LENGTH,
      EMAIL_MAX_LENGTH,
      PASSWORD_MAX_LENGTH,
      TOKEN_MAX_LENGTH,
      TICKER_MAX_LENGTH,
      TIME_ZONE_MAX_LENGTH,
    }).toEqual({
      NAME_MAX_LENGTH: 60,
      NOTE_MAX_LENGTH: 500,
      EMAIL_MAX_LENGTH: 254,
      PASSWORD_MAX_LENGTH: 256,
      TOKEN_MAX_LENGTH: 200,
      TICKER_MAX_LENGTH: 12,
      TIME_ZONE_MAX_LENGTH: 64,
    });
  });
});
