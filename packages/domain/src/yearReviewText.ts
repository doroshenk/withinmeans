import { monthOfDate } from './dates';
import { formatMoney, subCents, type Cents } from './money';
import type { YearReview } from './yearReview';

export interface HighlightCard {
  key: 'best' | 'toughest' | 'investment' | 'category';
  title: string;
  value: string;
  text: string;
  tone: 'good' | 'warning' | 'plain';
}

export interface NextYearStep {
  key: 'splits' | 'estimates' | 'one-time' | 'start';
  title: string;
  text: string;
}

const whole = (cents: Cents) => formatMoney(cents, { whole: true });

const keptSentence = (keptCents: Cents) =>
  keptCents < 0
    ? `Spent ${whole(subCents(0, keptCents))} more than came in.`
    : `Kept ${whole(keptCents)}.`;

function investmentCard(review: YearReview): HighlightCard {
  const { growthPct, cents, previousCents, comparedCents, coversPct } =
    review.highlights.investment;
  // With no year before, the change is from the year's first month to its last.
  const { first } = review.covered;
  const since = growthPct === null || first === null ? '' : ` The change is since ${first.name}.`;
  const compared =
    previousCents === null || comparedCents === null
      ? `${whole(cents)} this year.${since}`
      : `${whole(comparedCents)} vs ${whole(previousCents)} in ${review.comparedWith}.`;
  const covers = coversPct === null ? '' : ` It covers ${coversPct}% of monthly bills.`;
  return {
    key: 'investment',
    title: 'Investment income',
    value:
      growthPct === null
        ? whole(cents)
        : `${growthPct < 0 ? 'Down' : 'Up'} ${Math.abs(growthPct)}%`,
    text: `${compared}${covers}`,
    tone: growthPct !== null && growthPct >= 0 ? 'good' : 'plain',
  };
}

/** Spec §5.12 "Highlights": the best and toughest months, investment income and a category. */
export function highlightCards(review: YearReview): HighlightCard[] {
  const { best, toughest, category } = review.highlights;
  const cards: HighlightCard[] = [];
  if (best !== null) {
    cards.push({
      key: 'best',
      title: 'Best month',
      value: best.name,
      text: keptSentence(best.keptCents),
      tone: 'good',
    });
  }
  if (toughest !== null) {
    const bill = toughest.bill === null ? '' : ` ${toughest.bill}.`;
    cards.push({
      key: 'toughest',
      title: toughest.label,
      value: toughest.name,
      text: `${keptSentence(toughest.keptCents)}${bill}`,
      tone: 'warning',
    });
  }
  cards.push(investmentCard(review));
  if (category !== null) {
    cards.push({
      key: 'category',
      title: 'Biggest category jump',
      value: category.name,
      text: `↑ ${whole(category.increaseCents)} vs ${review.comparedWith}.`,
      tone: 'plain',
    });
  }
  return cards;
}

/** Under the coverage trend: where it started and where it is now. */
export function coverageText(review: YearReview): string | null {
  const { first, latest } = review.covered;
  if (first === null || latest === null || first.pct === null || latest.pct === null) return null;
  if (first.ym === latest.ym) return `Investment income covers ${latest.pct}% of recurring bills.`;
  const moved =
    latest.pct === first.pct
      ? `held at ${latest.pct}%`
      : `${latest.pct > first.pct ? 'grew' : 'fell'} from ${first.pct}% to ${latest.pct}%`;
  const more = latest.fullCount - first.fullCount;
  const count = Math.abs(more);
  const bills =
    more === 0
      ? `As many bills are fully covered as in ${first.name}.`
      : `${count} ${more > 0 ? 'more' : 'fewer'} ${count === 1 ? 'bill is' : 'bills are'} fully covered than in ${first.name}.`;
  return `Coverage ${moved}. ${bills}`;
}

function splitsStep(review: YearReview): NextYearStep {
  const { growthPct } = review.highlights.investment;
  const { nextBill } = review.nextYear;
  const sentences = [
    ...(growthPct !== null && growthPct > 0 ? [`Investment income is up ${growthPct}%.`] : []),
    ...(nextBill === null
      ? []
      : [
          `About ${formatMoney(nextBill.neededCents)} more a month to checking would fully cover the next bill, ${nextBill.name}.`,
        ]),
  ];
  return {
    key: 'splits',
    title: `Set your ${review.year + 1} splits`,
    text: sentences.join(' ') || 'Check that your splits still suit you.',
  };
}

/**
 * Spec §5.12 "Getting ready for next year". Shown while the year runs and through the January
 * after it; after that the next year is already under way. In that January the start step goes
 * once there is nothing left to start (`canStart`).
 */
export function nextYearSteps(review: YearReview, today: string, canStart = true): NextYearStep[] {
  if (!review.preview && monthOfDate(today) !== `${review.year + 1}-01`) return [];
  const { overEstimate, oneTime } = review.nextYear;
  const steps = [splitsStep(review)];
  if (overEstimate.length > 0) {
    const one = overEstimate.length === 1;
    steps.push({
      key: 'estimates',
      title: 'Update bill estimates',
      text: `${overEstimate.length} recurring ${one ? 'bill' : 'bills'} ran over ${one ? 'its' : 'their'} estimate most months: ${overEstimate.join(', ')}.`,
    });
  }
  if (oneTime.totalCents > 0) {
    const { toughest } = review.highlights;
    const why =
      toughest?.label === 'Toughest month'
        ? `keeps a month like ${toughest.name} from going over`
        : 'would be ready for the next ones';
    steps.push({
      key: 'one-time',
      title: 'Plan for big one-time bills',
      text: `One-time bills were ${whole(oneTime.totalCents)} this year. Setting aside about ${whole(oneTime.monthlyCents)} a month ${why}.`,
    });
  }
  if (review.preview || canStart) {
    steps.push({
      key: 'start',
      title: `Start January ${review.year + 1}`,
      text: 'Carries over unmoved balances, unpaid card balances and your splits.',
    });
  }
  return steps;
}
