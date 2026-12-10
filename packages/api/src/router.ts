import { initTRPC, TRPCError } from '@trpc/server';
import {
  acceptInviteInput,
  inviteTokenInput,
  addAccountInput,
  addHoldingInput,
  updateBalanceInput,
  assignOptionTradeInput,
  logDividendInput,
  removeDividendInput,
  saveDividendWeekInput,
  saveSplitsInput,
  saveStartingSplitsInput,
  closeOptionTradeInput,
  expireOptionTradeInput,
  logOptionTradeInput,
  removeOptionTradeInput,
  rollOptionTradeInput,
  recordShareTradeInput,
  removeHoldingInput,
  saveBrokerageCashInput,
  updateHoldingInput,
  addRecurringBillInput,
  endRecurringBillInput,
  restartRecurringBillInput,
  updateRecurringBillInput,
  removeRecurringBillInput,
  removeAccountInput,
  setCushionInput,
  setStatementDayInput,
  createCategoryInput,
  deleteCategoryInput,
  invitePartnerInput,
  recolorCategoryInput,
  seedCategoriesInput,
  renameCategoryInput,
  saveSetupStepInput,
  signUpInput,
  startFirstMonthInput,
  addPayScheduleInput,
  markPaycheckReceivedInput,
  monthPaychecksInput,
  payScheduleIdInput,
  paycheckIdInput,
  paychecksPageInput,
  updatePayScheduleInput,
  addOtherIncomeInput,
  otherIncomeInput,
  removeOtherIncomeInput,
  applyMoveSuggestionInput,
  dashboardPageInput,
  incomePageInput,
  checkOffMoveInput,
  moveKeyInput,
  addBillInput,
  billsPageInput,
  startMonthInput,
  monthLockInput,
  removeBillInput,
  setBillPaidInput,
  updateBillInput,
  addCreditCardInput,
  markCardPaidInput,
  removeCreditCardInput,
  saveCardStatementInput,
  unmarkCardPaidInput,
} from '@withinmeans/domain';
import { setupProgress } from '@withinmeans/db';
import { z, ZodError } from 'zod';
import { acceptInvite, inviteDetails } from './acceptInvite.js';
import { accountsSummary, balancesPage, updateBalance } from './balances.js';
import {
  createCategory,
  deleteCategory,
  listCategories,
  recolorCategory,
  renameCategory,
  seedDefaultCategories,
} from './categories.js';
import { addBill, billsPage, removeBill, setBillPaid, updateBill } from './bills.js';
import { lockMonth, startMonthPage, startNextMonth, unlockMonth } from './startMonth.js';
import type { Context } from './context.js';
import {
  addHolding,
  holdingsPage,
  recordShareTrade,
  removeHolding,
  saveBrokerageCash,
  updateHolding,
} from './holdings.js';
import { dashboardPage } from './dashboard.js';
import { forecastPage } from './forecast.js';
import { weekPage } from './week.js';
import { yearReviewPage } from './yearReview.js';
import { incomePage } from './incomePage.js';
import { applyMoveSuggestion, checkOffMove, uncheckMove } from './moneyMoves.js';
import { allocationView, saveSplits, saveStartingSplits } from './splits.js';
import { dividendsView, logDividend, removeDividend, saveDividendWeek } from './dividends.js';
import {
  assignOptionTrade,
  closeOptionTrade,
  expireOptionTrade,
  logOptionTrade,
  optionTradesView,
  removeOptionTrade,
  rollOptionTrade,
} from './options.js';
import {
  addCreditCard,
  listCreditCards,
  markCardPaid,
  removeCreditCard,
  setCardStatementDay,
  saveCardStatement,
  unmarkCardPaid,
} from './creditCards.js';
import { exportData } from './exportData.js';
import { firstMonthOptions, startFirstMonth } from './firstMonth.js';
import { invitePartner, resendInvite } from './invitePartner.js';
import {
  addPaySchedule,
  listPaychecks,
  listPaySchedules,
  markPaycheckReceived,
  paychecksPage,
  restartPaySchedule,
  stopPaySchedule,
  unmarkPaycheckReceived,
  updatePaySchedule,
} from './paychecks.js';
import { addOtherIncome, listOtherIncome, removeOtherIncome } from './otherIncome.js';
import {
  addSetupAccount,
  requireAccounts,
  listSetupAccounts,
  setupBalanceDates,
  removeSetupAccount,
  saveCushion,
} from './setupAccounts.js';
import {
  endRecurringBill,
  listRecurringBills,
  restartRecurringBill,
  updateRecurringBill,
} from './recurringBills.js';
import { addSetupBill, listSetupBills, removeSetupBill } from './setupBills.js';
import { listSetupPaychecks, removePaySchedule } from './setupPaychecks.js';
import { signUp } from './signUp.js';

const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

const t = initTRPC.context<Context>().create({
  isDev: false,
  // Unhandled errors tell the browser nothing; the details go to the log (see handler.ts).
  errorFormatter({ shape, error }) {
    if (shape.data.code === 'INTERNAL_SERVER_ERROR') return { ...shape, message: GENERIC_MESSAGE };
    // H-04: input that breaks a rule (such as a length limit) says which rule, in words.
    if (error.cause instanceof ZodError) {
      const [first] = error.cause.issues;
      if (first !== undefined) return { ...shape, message: first.message };
    }
    return shape;
  },
});

const signedIn = t.middleware(({ ctx, next }) => {
  if (ctx.auth === undefined) throw new TRPCError({ code: 'UNAUTHORIZED' });
  return next({ ctx: { ...ctx, auth: ctx.auth } });
});

export const protectedProcedure = t.procedure.use(signedIn);

/** Signed in and in a household. The household context comes from the Membership, never input. */
const inHousehold = t.middleware(async ({ ctx, next }) => {
  const { household, identity } = ctx;
  if (household === undefined || identity?.membership === undefined) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Join or create a household first.' });
  }
  // H-01: nothing of the household until the login has confirmed its email.
  if (ctx.auth === undefined || !(await ctx.identityProvider.isEmailVerified(ctx.auth.sub))) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Confirm your email first.' });
  }
  const { membership } = identity;
  return next({ ctx: { ...ctx, household, identity: { ...identity, membership } } });
});

export const memberProcedure = protectedProcedure.use(inHousehold);

/**
 * Spec §3: view-only members cannot create, edit or delete. Every write procedure is built on
 * this, and the check runs before input is parsed. Add new write procedures to the T21 table in
 * permissions.test.ts.
 */
const canWrite = t.middleware(({ ctx, next }) => {
  if (ctx.household?.role === 'view') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'View-only members cannot make changes.' });
  }
  return next();
});

export const writeProcedure = memberProcedure.use(canWrite);

export const publicProcedure = t.procedure;

export const appRouter = t.router({
  /** Creates a login, a household and the owner's membership. Open to anyone; see signUp.ts. */
  signUp: publicProcedure.input(signUpInput).mutation(({ ctx, input }) => signUp(ctx, input)),

  /** Spec §3, accepting an invite: what the accept screen shows. The token is the credential. */
  inviteDetails: publicProcedure
    .input(inviteTokenInput)
    .query(({ ctx, input }) => inviteDetails(ctx, input.token)),

  /** Spec §3, accepting an invite: the partner's own login and Membership. */
  acceptInvite: publicProcedure
    .input(acceptInviteInput)
    .mutation(({ ctx, input }) => acceptInvite(ctx, input)),

  /** Spec §3 step 3: stores the invite and emails the accept link. */
  invitePartner: writeProcedure
    .input(invitePartnerInput)
    .mutation(({ ctx, input }) => invitePartner(ctx, input)),

  /** Resend: a new link and a fresh 7 days; the old link stops working. */
  resendInvite: writeProcedure
    .input(z.object({ inviteId: z.uuid() }))
    .mutation(({ ctx, input }) => resendInvite(ctx, input.inviteId)),

  /** Spec §3 wizard: which steps are done or skipped. */
  setupProgress: memberProcedure.query(async ({ ctx }) => {
    const rows = await setupProgress.list(ctx.db, ctx.household);
    return rows.map((r) => ({ step: r.step, status: r.status }));
  }),

  /** Spec §3 wizard: saved when the user continues or skips. */
  saveSetupStep: writeProcedure.input(saveSetupStepInput).mutation(async ({ ctx, input }) => {
    if (input.step === 2 && input.status === 'done') await requireAccounts(ctx);
    const row = await setupProgress.save(ctx.db, ctx.household, input.step, input.status);
    return { step: row.step, status: row.status };
  }),

  /** Spec §3 step 2: accounts with their balance today, and the checking cushion. */
  setupAccounts: memberProcedure.query(({ ctx }) => listSetupAccounts(ctx)),

  /** F-01: the days a setup balance may be dated: the first month's first day through today. */
  setupBalanceDates: memberProcedure.query(({ ctx }) => setupBalanceDates(ctx)),

  addAccount: writeProcedure
    .input(addAccountInput)
    .mutation(({ ctx, input }) => addSetupAccount(ctx, input)),

  removeAccount: writeProcedure
    .input(removeAccountInput)
    .mutation(({ ctx, input }) => removeSetupAccount(ctx, input)),

  setCushion: writeProcedure
    .input(setCushionInput)
    .mutation(({ ctx, input }) => saveCushion(ctx, input)),

  /** Spec §3 step 1: this month and next month, and whether the first month is already open. */
  firstMonthOptions: memberProcedure.query(({ ctx }) => firstMonthOptions(ctx)),

  /** Spec §3 step 1: choose this month or next; calls openMonth. */
  startFirstMonth: writeProcedure
    .input(startFirstMonthInput)
    .mutation(({ ctx, input }) => startFirstMonth(ctx, input)),

  /** Spec §3 step 4: categories with how many recurring bills use each. */
  categories: memberProcedure.query(({ ctx }) => listCategories(ctx)),

  /** Spec §3 step 4: the 7 starting categories, only when the household has none yet. */
  seedDefaultCategories: writeProcedure
    .input(seedCategoriesInput)
    .mutation(({ ctx }) => seedDefaultCategories(ctx)),

  createCategory: writeProcedure
    .input(createCategoryInput)
    .mutation(({ ctx, input }) => createCategory(ctx, input)),

  renameCategory: writeProcedure
    .input(renameCategoryInput)
    .mutation(({ ctx, input }) => renameCategory(ctx, input)),

  recolorCategory: writeProcedure
    .input(recolorCategoryInput)
    .mutation(({ ctx, input }) => recolorCategory(ctx, input)),

  /** Spec §4: bills move to the chosen category; without one, to the first (§3 step 4, T18). */
  deleteCategory: writeProcedure
    .input(deleteCategoryInput)
    .mutation(({ ctx, input }) => deleteCategory(ctx, input)),

  /** Spec §3 step 5: recurring bills, the monthly total and take-home (null until paychecks exist). */
  setupBills: memberProcedure.query(({ ctx }) => listSetupBills(ctx)),

  addRecurringBill: writeProcedure
    .input(addRecurringBillInput)
    .mutation(({ ctx, input }) => addSetupBill(ctx, input)),

  removeRecurringBill: writeProcedure
    .input(removeRecurringBillInput)
    .mutation(({ ctx, input }) => removeSetupBill(ctx, input)),

  /** Spec §6.3: all recurring bills, ended ones too, and today. */
  recurringBills: memberProcedure.query(({ ctx }) => listRecurringBills(ctx)),

  updateRecurringBill: writeProcedure
    .input(updateRecurringBillInput)
    .mutation(({ ctx, input }) => updateRecurringBill(ctx, input)),

  endRecurringBill: writeProcedure
    .input(endRecurringBillInput)
    .mutation(({ ctx, input }) => endRecurringBill(ctx, input)),

  restartRecurringBill: writeProcedure
    .input(restartRecurringBillInput)
    .mutation(({ ctx, input }) => restartRecurringBill(ctx, input)),

  /** Spec §5.9: pay schedules, running and stopped. */
  paySchedules: memberProcedure.query(({ ctx }) => listPaySchedules(ctx)),

  /** Spec §5.9: the paychecks expected in a month, received or not. */
  paychecks: memberProcedure
    .input(monthPaychecksInput)
    .query(({ ctx, input }) => listPaychecks(ctx, input.ym)),

  addPaySchedule: writeProcedure
    .input(addPayScheduleInput)
    .mutation(({ ctx, input }) => addPaySchedule(ctx, input)),

  /** Spec §3 step 3: today and the pay schedules. */
  setupPaychecks: memberProcedure.query(({ ctx }) => listSetupPaychecks(ctx)),

  /** Spec §3 step 3: takes back a paycheck added by mistake; one with history can only be stopped. */
  removePaySchedule: writeProcedure
    .input(payScheduleIdInput)
    .mutation(({ ctx, input }) => removePaySchedule(ctx, input)),

  /** Spec §5.9 "Stop this paycheck": ends it today. */
  stopPaySchedule: writeProcedure
    .input(payScheduleIdInput)
    .mutation(({ ctx, input }) => stopPaySchedule(ctx, input)),

  restartPaySchedule: writeProcedure
    .input(payScheduleIdInput)
    .mutation(({ ctx, input }) => restartPaySchedule(ctx, input)),

  /** Spec §5.9: the actual amount and date; replaces the expected amount. */
  markPaycheckReceived: writeProcedure
    .input(markPaycheckReceivedInput)
    .mutation(({ ctx, input }) => markPaycheckReceived(ctx, input)),

  /** Spec §6.4: a month's paychecks (this month when none is given) and the schedules. */
  paychecksPage: memberProcedure
    .input(paychecksPageInput)
    .query(({ ctx, input }) => paychecksPage(ctx, input.ym)),

  updatePaySchedule: writeProcedure
    .input(updatePayScheduleInput)
    .mutation(({ ctx, input }) => updatePaySchedule(ctx, input)),

  /** "Undo" on a received paycheck: back to the expected amount. */
  unmarkPaycheckReceived: writeProcedure
    .input(paycheckIdInput)
    .mutation(({ ctx, input }) => unmarkPaycheckReceived(ctx, input)),

  /** Spec §6.4: one-time income in a month (this month when none is given), and the form's lists. */
  otherIncome: memberProcedure
    .input(otherIncomeInput)
    .query(({ ctx, input }) => listOtherIncome(ctx, input.ym)),

  addOtherIncome: writeProcedure
    .input(addOtherIncomeInput)
    .mutation(({ ctx, input }) => addOtherIncome(ctx, input)),

  removeOtherIncome: writeProcedure
    .input(removeOtherIncomeInput)
    .mutation(({ ctx, input }) => removeOtherIncome(ctx, input)),

  /** Spec §6.2: a month's bills (this month when none is given), paychecks and income. */
  billsPage: memberProcedure
    .input(billsPageInput)
    .query(({ ctx, input }) => billsPage(ctx, input.ym)),

  /** Spec §5.11, §6.8: the month ready to be wrapped up, if any. */
  startMonthPage: memberProcedure.query(({ ctx }) => startMonthPage(ctx)),

  /** Spec §5.11: applies the wrap-up choices, closes the month and opens the next. */
  startMonth: writeProcedure
    .input(startMonthInput)
    .mutation(({ ctx, input }) => startNextMonth(ctx, input)),

  /** Spec §5.11: reopens one closed month for edits. */
  unlockMonth: writeProcedure
    .input(monthLockInput)
    .mutation(({ ctx, input }) => unlockMonth(ctx, input)),

  /** Spec §5.11: closes it again and recalculates what carries forward. */
  lockMonth: writeProcedure
    .input(monthLockInput)
    .mutation(({ ctx, input }) => lockMonth(ctx, input)),

  /** Spec §6.2: a one-time bill, paid or still owed. */
  addBill: writeProcedure.input(addBillInput).mutation(({ ctx, input }) => addBill(ctx, input)),

  /** Changes one month's bill; the recurring bill stays as it is. */
  updateBill: writeProcedure
    .input(updateBillInput)
    .mutation(({ ctx, input }) => updateBill(ctx, input)),

  setBillPaid: writeProcedure
    .input(setBillPaidInput)
    .mutation(({ ctx, input }) => setBillPaid(ctx, input)),

  removeBill: writeProcedure
    .input(removeBillInput)
    .mutation(({ ctx, input }) => removeBill(ctx, input)),

  /** Spec §5.8, §6.5: the brokerage holdings and cash. */
  holdingsPage: memberProcedure.query(({ ctx }) => holdingsPage(ctx)),

  addHolding: writeProcedure
    .input(addHoldingInput)
    .mutation(({ ctx, input }) => addHolding(ctx, input)),

  /** Fixes a share count or a price directly. */
  updateHolding: writeProcedure
    .input(updateHoldingInput)
    .mutation(({ ctx, input }) => updateHolding(ctx, input)),

  removeHolding: writeProcedure
    .input(removeHoldingInput)
    .mutation(({ ctx, input }) => removeHolding(ctx, input)),

  /** Spec §5.8: a buy or sell. Shares, cash and the trade change together. */
  recordShareTrade: writeProcedure
    .input(recordShareTradeInput)
    .mutation(({ ctx, input }) => recordShareTrade(ctx, input)),

  /** Spec §3 step 7: the brokerage cash as of today. */
  saveBrokerageCash: writeProcedure
    .input(saveBrokerageCashInput)
    .mutation(({ ctx, input }) => saveBrokerageCash(ctx, input)),

  /** Spec §5.8: the bank accounts and their latest balances. */
  balancesPage: memberProcedure.query(({ ctx }) => balancesPage(ctx)),

  /** Spec §6.5: the account tiles. */
  accountsSummary: memberProcedure.query(({ ctx }) => accountsSummary(ctx)),

  /** Spec §5.8: what the checking forecast works from. */
  forecastPage: memberProcedure.query(({ ctx }) => forecastPage(ctx)),

  /** Spec §5.13: what This week works from. */
  weekPage: memberProcedure.query(({ ctx }) => weekPage(ctx)),

  setCardStatementDay: writeProcedure
    .input(setStatementDayInput)
    .mutation(({ ctx, input }) => setCardStatementDay(ctx, input)),

  /** Spec §5.8 "Update balance": a new BalanceSnapshot, and the gap logged if asked. */
  updateBalance: writeProcedure
    .input(updateBalanceInput)
    .mutation(({ ctx, input }) => updateBalance(ctx, input)),

  /** Spec §5.3, §6.6: the options trades. */
  optionTrades: memberProcedure.query(({ ctx }) => optionTradesView(ctx)),

  logOptionTrade: writeProcedure
    .input(logOptionTradeInput)
    .mutation(({ ctx, input }) => logOptionTrade(ctx, input)),

  expireOptionTrade: writeProcedure
    .input(expireOptionTradeInput)
    .mutation(({ ctx, input }) => expireOptionTrade(ctx, input)),

  closeOptionTrade: writeProcedure
    .input(closeOptionTradeInput)
    .mutation(({ ctx, input }) => closeOptionTrade(ctx, input)),

  /** Buys one trade back and opens the next, together. */
  rollOptionTrade: writeProcedure
    .input(rollOptionTradeInput)
    .mutation(({ ctx, input }) => rollOptionTrade(ctx, input)),

  /** Holdings stay as they are; the answer says which share trade to record. */
  assignOptionTrade: writeProcedure
    .input(assignOptionTradeInput)
    .mutation(({ ctx, input }) => assignOptionTrade(ctx, input)),

  removeOptionTrade: writeProcedure
    .input(removeOptionTradeInput)
    .mutation(({ ctx, input }) => removeOptionTrade(ctx, input)),

  /** Spec §5.3, §6.6: the dividend payments. */
  dividendPayments: memberProcedure.query(({ ctx }) => dividendsView(ctx)),

  logDividend: writeProcedure
    .input(logDividendInput)
    .mutation(({ ctx, input }) => logDividend(ctx, input)),

  /** A daily payer's Mon–Fri week: replaces what is on those days. */
  saveDividendWeek: writeProcedure
    .input(saveDividendWeekInput)
    .mutation(({ ctx, input }) => saveDividendWeek(ctx, input)),

  removeDividend: writeProcedure
    .input(removeDividendInput)
    .mutation(({ ctx, input }) => removeDividend(ctx, input)),

  /** Spec §5.2, §6.7: the splits, with this month's income to preview them. */
  allocationPage: memberProcedure.query(({ ctx }) => allocationView(ctx)),

  saveSplits: writeProcedure
    .input(saveSplitsInput)
    .mutation(({ ctx, input }) => saveSplits(ctx, input)),

  /** Spec §3 step 8: the first splits, from a preset. */
  saveStartingSplits: writeProcedure
    .input(saveStartingSplitsInput)
    .mutation(({ ctx, input }) => saveStartingSplits(ctx, input)),

  /** Spec §6.1: a year's months, income and splits for the Dashboard (this year when none is given). */
  dashboardPage: memberProcedure
    .input(dashboardPageInput)
    .query(({ ctx, input }) => dashboardPage(ctx, input.year)),
  /** Spec §5.12: one year's records and balances for the Year in review. */
  yearReviewPage: memberProcedure
    .input(dashboardPageInput)
    .query(({ ctx, input }) => yearReviewPage(ctx, input.year)),

  /** Spec §6.6: a month's investment income and money moves (this month when none is given). */
  incomePage: memberProcedure
    .input(incomePageInput)
    .query(({ ctx, input }) => incomePage(ctx, input.ym)),

  checkOffMove: writeProcedure
    .input(checkOffMoveInput)
    .mutation(({ ctx, input }) => checkOffMove(ctx, input)),

  applyMoveSuggestion: writeProcedure
    .input(applyMoveSuggestionInput)
    .mutation(({ ctx, input }) => applyMoveSuggestion(ctx, input)),

  uncheckMove: writeProcedure
    .input(moveKeyInput)
    .mutation(({ ctx, input }) => uncheckMove(ctx, input)),

  /** Spec §3 step 6: the cards still in use. */
  creditCards: memberProcedure.query(({ ctx }) => listCreditCards(ctx)),

  addCreditCard: writeProcedure
    .input(addCreditCardInput)
    .mutation(({ ctx, input }) => addCreditCard(ctx, input)),

  /** A card with statements is archived, so its months keep them. */
  removeCreditCard: writeProcedure
    .input(removeCreditCardInput)
    .mutation(({ ctx, input }) => removeCreditCard(ctx, input)),

  /** Spec §5.10: a card's balance, minimum and planned payment for a month. */
  saveCardStatement: writeProcedure
    .input(saveCardStatementInput)
    .mutation(({ ctx, input }) => saveCardStatement(ctx, input)),

  markCardPaid: writeProcedure
    .input(markCardPaidInput)
    .mutation(({ ctx, input }) => markCardPaid(ctx, input)),

  unmarkCardPaid: writeProcedure
    .input(unmarkCardPaidInput)
    .mutation(({ ctx, input }) => unmarkCardPaid(ctx, input)),

  /** Spec §8: the household's full JSON export. A read, so view-only members may call it. */
  exportData: memberProcedure.query(({ ctx }) => exportData(ctx)),

  /** Who am I? A signed-in user may have no profile or no household yet. */
  me: protectedProcedure.query(({ ctx }) => ({
    user:
      ctx.identity === undefined
        ? null
        : { name: ctx.identity.user.name, email: ctx.identity.user.email },
    household:
      ctx.identity?.membership === undefined
        ? null
        : { name: ctx.identity.membership.householdName, role: ctx.identity.membership.role },
  })),
});

export type AppRouter = typeof appRouter;
