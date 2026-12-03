import type {
  ApplyFrom,
  IncomeByType,
  SplitPresetId,
  SplitSet,
  SplitSettingItem,
} from '@withinmeans/domain';

export interface AllocationData {
  /** The month it is now in the household's time zone, "YYYY-MM". */
  currentYm: string;
  /** The first month the very first splits apply to. */
  startYm: string;
  settings: SplitSettingItem[];
  /** This month's investment income, for the preview. */
  income: IncomeByType;
}

/** The split calls: the Allocation settings page and setup step 8 make them. */
export interface AllocationClient {
  allocationPage: { query: () => Promise<AllocationData> };
  saveSplits: { mutate: (input: { applyFrom: ApplyFrom; splits: SplitSet }) => Promise<unknown> };
  saveStartingSplits: { mutate: (input: { preset: SplitPresetId }) => Promise<unknown> };
}
