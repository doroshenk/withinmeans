import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>(['./**/*.tsx', '!./**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Input types that bring their own keyboard, or none. */
const OWN_KEYBOARD = ['checkbox', 'radio', 'date', 'email', 'password', 'range'];

/**
 * Every input that is not money, as "file: what it is". Words (names, tickers, notes) take the text
 * keyboard; whole numbers (days, contracts, percents, codes) take the digits-only one.
 */
const NOT_MONEY = [
  './pages/Accept.tsx: name',
  './pages/AccountsStep.tsx: name',
  './pages/CategoriesStep.tsx: `Name of ${row.name}`',
  './pages/CategoriesStep.tsx: newName',
  './pages/ConfirmEmail.tsx: code',
  './pages/ForgotPassword.tsx: code',
  './pages/PaychecksStep.tsx: firstDay',
  './pages/PaychecksStep.tsx: name',
  './pages/PaychecksStep.tsx: secondDay',
  './pages/RecurringBillsStep.tsx: dueDay',
  './pages/RecurringBillsStep.tsx: name',
  './pages/SignIn.tsx: code',
  './pages/SignUp.tsx: householdName',
  './pages/SignUp.tsx: name',
  './pages/SignUp.tsx: partnerName',
  './pages/TwoFactor.tsx: code',
  './pages/accounts/HoldingForm.tsx: ticker',
  './pages/accounts/YourAccounts.tsx: Name',
  './pages/allocation/SplitCard.tsx: `${BUCKET_LABELS[bucket]} percent`',
  './pages/bills/CardsCard.tsx: draft',
  './pages/bills/OneTimeBillForm.tsx: name',
  './pages/cards/CardForm.tsx: dueDay',
  './pages/cards/CardForm.tsx: nickname',
  './pages/cards/CardForm.tsx: statementDay',
  './pages/income/OtherIncomeForm.tsx: note',
  './pages/income/OtherIncomeForm.tsx: source',
  './pages/investing/PhoneLogIncome.tsx: Contracts',
  './pages/investing/PhoneLogIncome.tsx: Ticker',
  './pages/investing/TradeActions.tsx: Contracts',
  './pages/investing/TradeLogForm.tsx: Contracts',
  './pages/investing/TradeLogForm.tsx: Ticker',
  './pages/paychecks/ScheduleForm.tsx: firstDay',
  './pages/paychecks/ScheduleForm.tsx: name',
  './pages/paychecks/ScheduleForm.tsx: secondDay',
  './pages/recurring/BillForm.tsx: dueDay',
  './pages/recurring/BillForm.tsx: name',
  './pages/recurring/CategoryManager.tsx: draftName',
  './pages/recurring/CategoryManager.tsx: newName',
];

interface Box {
  name: string;
  inputMode: string | undefined;
}

/** The typed boxes of a source file: `<input>`s and the labelled `<Field>`s built on them. */
function boxes(file: string, text: string): Box[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: Box[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      ['input', 'Field'].includes(node.tagName.getText())
    ) {
      const attributes = new Map(
        node.attributes.properties.filter(ts.isJsxAttribute).map((attribute) => {
          const value = attribute.initializer?.getText() ?? '';
          return [attribute.name.getText(), value.replace(/^["{]|["}]$/g, '')];
        }),
      );
      const what =
        attributes.get('label') ??
        attributes.get('aria-label') ??
        attributes.get('name') ??
        attributes.get('value');
      // `Field` itself passes on what its callers give it.
      if (what !== undefined && !OWN_KEYBOARD.includes(attributes.get('type') ?? 'text')) {
        found.push({ name: `${file}: ${what}`, inputMode: attributes.get('inputMode') });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const all = Object.entries(sources).flatMap(([file, text]) => boxes(file, text));

describe('P6-05 numeric keyboards (spec §6.15)', () => {
  it('Every money input has inputmode="decimal"', () => {
    // A new box is money unless it is listed above.
    const wrong = all.filter((b) => !NOT_MONEY.includes(b.name) && b.inputMode !== 'decimal');

    expect(all.length).toBeGreaterThan(60);
    expect(wrong).toEqual([]);
  });

  it('lists no box that is gone', () => {
    const names = all.map((b) => b.name);

    expect(NOT_MONEY.filter((name) => !names.includes(name))).toEqual([]);
  });
});
