import { z } from 'zod';
import type { Cents } from './money';

export const HOLDING_PAY_FREQUENCIES = ['daily', 'weekly', 'monthly', 'none'] as const;
export type HoldingPayFrequency = (typeof HOLDING_PAY_FREQUENCIES)[number];
export const HOLDING_PAY_LABELS: Record<HoldingPayFrequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  none: 'None',
};

export const MAX_SHARES_MICRO = 1_000_000_000_000;
export const MAX_SHARE_PRICE_CENTS = 100_000_000;

export interface HoldingItem {
  id: string;
  ticker: string;
  payFrequency: HoldingPayFrequency;
  sharesMicro: number;
  priceCents: Cents;
  priceUpdatedOn: string | null;
}
export interface BrokerageRow extends HoldingItem {
  valueCents: Cents;
  shareTenths: number;
}
export interface BrokerageSummary {
  rows: BrokerageRow[];
  holdingsCents: Cents;
  cashCents: Cents;
  totalCents: Cents;
}
export interface TradePreviewInput {
  ticker: string;
  side: 'buy' | 'sell';
  sharesMicro: number;
  priceCents: Cents;
  ownedMicro: number;
  cashCents: Cents;
}
export interface TradePreview {
  totalCents: Cents;
  cashAfterCents: Cents;
  sharesAfterMicro: number;
  warning: string | null;
  error: string | null;
}
export interface TradeDraft {
  ticker: string;
  sharesText: string;
  priceText: string;
  date: string;
}
export interface QuotedPrice {
  priceCents: Cents;
  asOf: string;
}
export interface PriceSource {
  prices(tickers: readonly string[]): Promise<ReadonlyMap<string, QuotedPrice>>;
}

const todo = (name: string): never => {
  throw new Error(`not implemented: ${name}`);
};

export const normalizeTicker = (_text: string): string | undefined => todo('normalizeTicker');
export const tickerError = (_text: string): string | undefined => todo('tickerError');
export const parseShares = (_text: string): number | undefined => todo('parseShares');
export const sharesText = (_micro: number): string => todo('sharesText');
export const shareValueCents = (_micro: number, _price: Cents): Cents => todo('shareValueCents');
export const brokerageSummary = (_h: readonly HoldingItem[], _cash: Cents): BrokerageSummary =>
  todo('brokerageSummary');
export const shareTenthsText = (_tenths: number): string => todo('shareTenthsText');
export const brokerageCashCents = (_input: {
  snapshot: { balanceCents: Cents; date: string } | null;
  trades: readonly { date: string; side: 'buy' | 'sell'; totalCents: Cents }[];
}): Cents => todo('brokerageCashCents');
export const tradePreview = (_input: TradePreviewInput): TradePreview => todo('tradePreview');
export const tradePreviewText = (_input: TradePreviewInput, _preview: TradePreview): string =>
  todo('tradePreviewText');
export const tradeDraftError = (_draft: TradeDraft): string | undefined => todo('tradeDraftError');
export const manualPriceSource = (_holdings: readonly HoldingItem[]): PriceSource =>
  todo('manualPriceSource');
export const priceUpdatedText = (_updatedOn: string | null, _today: string): string =>
  todo('priceUpdatedText');

export const addHoldingInput = z.object({});
export const updateHoldingInput = z.object({});
export const removeHoldingInput = z.object({});
export const recordShareTradeInput = z.object({});
export const saveBrokerageCashInput = z.object({});
