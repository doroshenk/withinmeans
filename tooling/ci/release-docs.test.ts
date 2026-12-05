import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

function read(path: string): string {
  const full = `${root}/${path}`;
  expect(existsSync(full), `${path} must exist`).toBe(true);
  return readFileSync(full, 'utf8');
}

describe('P2-12: docs/runbooks/release.md', () => {
  const text = (): string => read('docs/runbooks/release.md');

  it.each([
    ['how to tag a release', /git tag v0\.\d+\.\d+/],
    ['reading the prod diff first', /cdk diff --context stage=prod/],
    ['the backup before the migrations', /scripts\/backup-now\.sh prod/],
    ['what to do when the backup fails', /## If the backup fails/],
    ['what to do when a migration fails', /## If a migration fails/],
    ['forward-only migrations', /forward-only/i],
    ['two releases for a breaking change', /add → backfill → switch → drop/],
    ['where to restore from', /restore\.md/],
    ['the comparison sheet', /side-by-side\.csv/],
    ['the console', /## Find it in the console/],
  ])('covers %s', (_, pattern) => {
    expect(text()).toMatch(pattern);
  });

  it('says to choose the partner mode at sign-up, the only time a partner can be invited', () => {
    const first = text().split('## First release with real data')[1]?.split('\n## ')[0] ?? '';
    const signUp = read('packages/web/src/pages/SignUp.tsx');
    for (const label of ['Me and a partner', 'Just me', 'Send invite & finish']) {
      expect(signUp.replaceAll('&amp;', '&')).toContain(label);
      expect(first).toContain(label);
    }
    expect(first).not.toMatch(/Invite your partner, if you are two/);
  });

  it('restores from the backup of the first attempt, not one a re-run took', () => {
    expect(text()).toMatch(/first run of the release/);
  });

  it('is what CLAUDE.md sends a session to before a release', () => {
    expect(read('CLAUDE.md')).toContain('docs/runbooks/release.md');
  });
});

describe('P2-16: docs/runbooks/release.md on an idle cluster', () => {
  const text = (): string => read('docs/runbooks/release.md');

  it('P2-16: says an idle cluster needs a connection before a backup, and how the pipeline handles it', () => {
    expect(text()).toMatch(/pnpm wake --stage prod/);
    expect(text()).toMatch(/idle/i);
    expect(text()).toMatch(/tries again/i);
  });

  it('P2-16: says the wake-up reads nothing', () => {
    expect(text()).toMatch(/reads nothing/i);
  });

  it('P2-16: says a workflow fix reaches prod with the next release, not the tag it was found on', () => {
    expect(text()).toMatch(/as it was at the tag/i);
  });
});

describe('P2-12: the side-by-side comparison sheet', () => {
  const rows = (): string[][] =>
    read('docs/runbooks/side-by-side.csv')
      .trim()
      .split('\n')
      .map((line) => line.split(','));

  it('has a column for the site, the Sheet, the difference and why', () => {
    expect(rows()[0]).toEqual([
      'Screen',
      'Figure',
      'Site',
      'Google Sheet',
      'Difference',
      'Explanation',
    ]);
  });

  it('is blank: the repo is public, so a filled-in copy is never committed', () => {
    for (const row of rows().slice(1)) {
      expect(row).toHaveLength(6);
      expect(row.slice(2)).toEqual(['', '', '', '']);
    }
  });

  it.each([
    ['Bills & cash flow', 'Paychecks & other income', 'pages/bills/BillTiles.tsx'],
    ['Bills & cash flow', 'Bills + cards this month', 'pages/bills/BillTiles.tsx'],
    ['Bills & cash flow', 'Paid so far', 'pages/bills/BillTiles.tsx'],
    ['Bills & cash flow', 'Left after bills', 'pages/bills/BillTiles.tsx'],
    ['Paychecks', 'Received so far', 'pages/paychecks/SummaryTiles.tsx'],
    ['Paychecks', 'Still expected', 'pages/paychecks/SummaryTiles.tsx'],
    ['Paychecks', 'Paychecks', 'pages/paychecks/SummaryTiles.tsx'],
    ['Paychecks', 'One-time income', 'pages/paychecks/SummaryTiles.tsx'],
  ])('compares %s: %s, under the name the screen uses', (screen, figure, file) => {
    expect(rows().some((r) => r[0] === screen && r[1] === figure)).toBe(true);
    // The tile's label in the source, with "&" possibly written as an HTML entity.
    const source = read(`packages/web/src/${file}`).replaceAll('&amp;', '&');
    expect(source).toContain(figure);
  });
});

describe('P3-12: releasing v0.3.0 and the side-by-side month for money moves', () => {
  const section = (): string =>
    read('docs/runbooks/release.md').split('## Releasing v0.3.0')[1]?.split('\n## ')[0] ?? '';

  it.each([
    ['the tag', /v0\.3\.0/],
    ['the first migration it applies', /0010_holdings\.sql/],
    ['the last migration it applies', /0015_carry_ins\.sql/],
    ['adding holdings and brokerage cash', /\*\*Investments\*\*/],
    ['choosing splits', /\*\*Where income goes\*\*/],
    ['starting the month before moving money', /Open \{month\}|\*\*Open /],
    ['that nothing is carried in or into the next month yet', /carr(y|ied|ies)[^.]*\$0/i],
  ])('covers %s', (_, pattern) => {
    expect(section()).toMatch(pattern);
  });

  it('enters the brokerage cash after the past moves, so that none is counted twice', () => {
    const text = section();
    const moves = text.indexOf('check off the moves');
    const cash = text.indexOf('brokerage cash as it stands');
    expect(moves).toBeGreaterThan(-1);
    expect(cash).toBeGreaterThan(moves);
  });

  it('says how splits are saved, and from when they can be changed', () => {
    expect(section()).toContain('Save & continue');
    expect(section()).toMatch(/this month or (from )?next month/);
  });

  it('names the wizard steps as the wizard does', () => {
    const wizard = read('packages/domain/src/setupWizard.ts');
    for (const title of ['Investments', 'Where income goes']) {
      expect(wizard).toContain(`title: '${title}'`);
      expect(section()).toContain(`**${title}**`);
    }
  });

  it.each([
    ['Investment income', 'Options premiums', 'pages/investing/SummaryTiles.tsx'],
    ['Investment income', 'Weekly & daily dividends', 'pages/investing/SummaryTiles.tsx'],
    ['Investment income', 'Monthly dividends', 'pages/investing/SummaryTiles.tsx'],
    ['Investment income', 'Total this month', 'pages/investing/SummaryTiles.tsx'],
    ['Investment income', 'Moved so far', 'pages/investing/MoneyMovesSection.tsx'],
    ['Investment income', 'Carries into', 'pages/investing/MoneyMovesSection.tsx'],
    ['Bills & cash flow', 'Investments moved to checking', 'pages/bills/SideCards.tsx'],
    ['Brokerage holdings', 'Holdings', 'pages/accounts/BrokerageHoldings.tsx'],
    ['Brokerage holdings', 'Cash', 'pages/accounts/BrokerageHoldings.tsx'],
    ['Brokerage holdings', 'Total', 'pages/accounts/BrokerageHoldings.tsx'],
  ])('compares %s: %s, under the name the screen uses', (screen, figure, file) => {
    const rows = read('docs/runbooks/side-by-side.csv')
      .trim()
      .split('\n')
      .map((line) => line.split(','));
    expect(rows.some((r) => r[0] === screen && r[1] === figure)).toBe(true);
    expect(read(`packages/web/src/${file}`).replaceAll('&amp;', '&')).toContain(figure);
  });

  it('no longer tells the reader to leave investment income out of the comparison', () => {
    expect(read('docs/runbooks/release.md')).not.toMatch(
      /has no investment income, so leave it out/,
    );
  });
});
