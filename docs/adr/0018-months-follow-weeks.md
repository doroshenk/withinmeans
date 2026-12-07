# 0018. Months follow weeks

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

A week that crossed a month boundary was split between two months. The owner works in weeks and wants the whole week in the month that starts in it.

## Decision

- A week runs Monday to Sunday. From December 2026, a month is the weeks from the one containing its 1st up to the week containing the next month's 1st.
- Dated money belongs to the month and week of its date. Recurring bills and card statements stay in their calendar month, so none is doubled or skipped.
- The rule starts with December 2026 for every household: one constant in `domain`, with no setting or column. Earlier months are left as they were.

## Consequences

- Dec 28–31, 2026 count in January 2027, and so in 2027's year totals.
- Some months have five weeks of money moves; migration 0018 allows week 5.
- A monthly payday near month end can fall in the next month. This was accepted.
- Page titles say "January" from Dec 28.
- Every "which month is this date in?" question goes through `monthOf` / `monthOfDate` in `domain`. Taking the first seven characters of a date is only right for recurring bills and card statements.
