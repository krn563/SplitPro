import type { CurrencyCode } from '@/types';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  decimals: number;
  locale: string;
}

export const SUPPORTED_CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2, locale: 'en-IN' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2, locale: 'en-US' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2, locale: 'de-DE' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2, locale: 'en-GB' },
  CAD: { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar', decimals: 2, locale: 'en-CA' },
  AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2, locale: 'en-AU' },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0, locale: 'ja-JP' },
  SGD: { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2, locale: 'en-SG' },
  AED: { code: 'AED', symbol: 'AED', name: 'UAE Dirham', decimals: 2, locale: 'en-AE' },
};

// Base reference rates relative to USD (used as fallback when no external rate API is configured)
const FALLBACK_RATES_TO_USD: Record<CurrencyCode, number> = {
  USD: 1,
  INR: 85.5,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.38,
  AUD: 1.54,
  JPY: 152.0,
  SGD: 1.34,
  AED: 3.6725,
};

export function getCurrencyMeta(code: string): CurrencyMeta {
  const upper = code.toUpperCase() as CurrencyCode;
  return SUPPORTED_CURRENCIES[upper] ?? SUPPORTED_CURRENCIES.INR;
}

export function toMinorUnits(majorAmount: number, currency: CurrencyCode): number {
  const meta = getCurrencyMeta(currency);
  const factor = Math.pow(10, meta.decimals);
  return Math.round(majorAmount * factor);
}

export function toMajorUnits(minorAmount: number, currency: CurrencyCode): number {
  const meta = getCurrencyMeta(currency);
  const factor = Math.pow(10, meta.decimals);
  return minorAmount / factor;
}

export function formatMoney(
  minorAmount: number,
  currency: CurrencyCode = 'INR',
  options?: { showSign?: boolean }
): string {
  const meta = getCurrencyMeta(currency);
  const major = toMajorUnits(minorAmount, meta.code);
  const formatted = new Intl.NumberFormat(meta.locale, {
    style: 'currency',
    currency: meta.code,
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(Math.abs(major));

  if (minorAmount < 0) {
    return `-${formatted}`;
  }
  if (options?.showSign && minorAmount > 0) {
    return `+${formatted}`;
  }
  return formatted;
}

export function getExchangeRate(
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  customRates?: Partial<Record<CurrencyCode, number>>
): number {
  if (fromCurrency === toCurrency) return 1;
  const fromRate = customRates?.[fromCurrency] ?? FALLBACK_RATES_TO_USD[fromCurrency];
  const toRate = customRates?.[toCurrency] ?? FALLBACK_RATES_TO_USD[toCurrency];
  if (!fromRate || !toRate) {
    throw new Error(`Unsupported currency conversion: ${fromCurrency} -> ${toCurrency}`);
  }
  return toRate / fromRate;
}

export function convertMinorAmount(
  amountMinor: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rateOverride?: number
): { convertedMinor: number; rateUsed: number } {
  if (fromCurrency === toCurrency) {
    return { convertedMinor: amountMinor, rateUsed: 1 };
  }
  const rate = rateOverride ?? getExchangeRate(fromCurrency, toCurrency);
  const fromMajor = toMajorUnits(amountMinor, fromCurrency);
  const toMajor = fromMajor * rate;
  return {
    convertedMinor: toMinorUnits(toMajor, toCurrency),
    rateUsed: Number(rate.toFixed(6)),
  };
}
