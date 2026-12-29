export interface FxRateInfo {
  code: string;
  symbol: string;
  label: string;
  unitsPerUsd: number;
}

export const FX_REFERENCE_DATE = '2026-12-01';
export const FX_SOURCE_NOTE =
  'Documented reference FX rates (ECB / RBI indicative mid-market rates as of 2026-12-01). Original transaction amounts and source currencies remain untouched.';

export const DOCUMENTED_FX_TABLE: Record<string, FxRateInfo> = {
  USD: { code: 'USD', symbol: '$', label: 'USD ($) — US Dollar', unitsPerUsd: 1.0 },
  INR: { code: 'INR', symbol: '₹', label: 'INR (₹) — Indian Rupee', unitsPerUsd: 84.5 },
  GBP: { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound', unitsPerUsd: 0.79 },
  EUR: { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro', unitsPerUsd: 0.95 },
  AED: { code: 'AED', symbol: 'AED ', label: 'AED — UAE Dirham', unitsPerUsd: 3.6725 },
  AUD: { code: 'AUD', symbol: 'A$', label: 'AUD (A$) — Australian Dollar', unitsPerUsd: 1.54 },
  CAD: { code: 'CAD', symbol: 'C$', label: 'CAD (C$) — Canadian Dollar', unitsPerUsd: 1.41 },
  SGD: { code: 'SGD', symbol: 'S$', label: 'SGD (S$) — Singapore Dollar', unitsPerUsd: 1.34 },
  JPY: { code: 'JPY', symbol: '¥', label: 'JPY (¥) — Japanese Yen', unitsPerUsd: 151.0 },
  CHF: { code: 'CHF', symbol: 'CHF ', label: 'CHF — Swiss Franc', unitsPerUsd: 0.88 },
};

export function getFxRate(
  fromCode: string | null | undefined,
  toCode: string | null | undefined,
  customRates?: Record<string, number>
): { rate: number; documented: boolean; note: string } {
  const from = (fromCode ?? '').trim().toUpperCase();
  const to = (toCode ?? '').trim().toUpperCase();
  if (!from || !to || from === to) {
    return {
      rate: 1,
      documented: true,
      note: from && to ? `1 ${from} = 1.0000 ${to} (Native currency)` : 'No conversion applied',
    };
  }

  const pairKey = `${from}->${to}`;
  if (customRates && Number.isFinite(customRates[pairKey]) && customRates[pairKey] > 0) {
    const r = customRates[pairKey];
    return {
      rate: r,
      documented: true,
      note: `1 ${from} = ${r.toFixed(4)} ${to} (Custom FX rate)`,
    };
  }

  const fromEntry = DOCUMENTED_FX_TABLE[from];
  const toEntry = DOCUMENTED_FX_TABLE[to];
  if (!fromEntry || !toEntry) {
    return {
      rate: 1,
      documented: false,
      note: `No documented FX rate for ${from} -> ${to}; preserving native amounts (1:1).`,
    };
  }

  const rate = toEntry.unitsPerUsd / fromEntry.unitsPerUsd;
  return {
    rate,
    documented: true,
    note: `1 ${from} = ${rate.toFixed(4)} ${to} (Ref ${FX_REFERENCE_DATE})`,
  };
}

export function convertMonetaryAmount(
  amount: number,
  fromCode: string | null | undefined,
  toCode: string | null | undefined,
  customRates?: Record<string, number>
): number {
  const { rate } = getFxRate(fromCode, toCode, customRates);
  return Math.round(amount * rate * 10000) / 10000;
}

export interface CurrencyProvenance {
  originalSummary: string;
  displayCode: string | null;
  displaySymbol: string;
  isConverted: boolean;
  isMixedSource: boolean;
  conversionNote: string;
  fxReferenceDate: string;
}

export function describeCurrencyProvenance(params: {
  sourceCurrencyCode: string | null;
  displayCurrencyCode: string | null;
  displayCurrencySymbol: string;
  currencyStatus: string;
  currencyCounts: Record<string, number>;
  customRates?: Record<string, number>;
}): CurrencyProvenance {
  const {
    sourceCurrencyCode,
    displayCurrencyCode,
    displayCurrencySymbol,
    currencyStatus,
    currencyCounts,
    customRates,
  } = params;

  const mixedKeys = Object.keys(currencyCounts);
  const isMixedSource = currencyStatus === 'mixed_currency' && mixedKeys.length > 1;
  const originalSummary = isMixedSource
    ? mixedKeys.map((k) => `${k} (${currencyCounts[k].toLocaleString()})`).join(', ')
    : sourceCurrencyCode ?? (currencyStatus === 'unset' ? 'Unspecified in source' : 'Single currency');

  if (!displayCurrencyCode) {
    return {
      originalSummary,
      displayCode: null,
      displaySymbol: '',
      isConverted: false,
      isMixedSource,
      conversionNote: 'Select a display currency before viewing monetary KPIs.',
      fxReferenceDate: FX_REFERENCE_DATE,
    };
  }

  if (isMixedSource) {
    const rateSummaries = mixedKeys
      .filter((k) => k !== displayCurrencyCode)
      .map((k) => getFxRate(k, displayCurrencyCode, customRates).note);
    return {
      originalSummary,
      displayCode: displayCurrencyCode,
      displaySymbol: displayCurrencySymbol,
      isConverted: true,
      isMixedSource: true,
      conversionNote: `Mixed-currency source normalized into ${displayCurrencyCode} (${rateSummaries.join('; ')}). ${FX_SOURCE_NOTE}`,
      fxReferenceDate: FX_REFERENCE_DATE,
    };
  }

  const baseSource = sourceCurrencyCode ?? displayCurrencyCode;
  if (baseSource && baseSource !== displayCurrencyCode) {
    const fx = getFxRate(baseSource, displayCurrencyCode, customRates);
    return {
      originalSummary: baseSource,
      displayCode: displayCurrencyCode,
      displaySymbol: displayCurrencySymbol,
      isConverted: fx.documented,
      isMixedSource: false,
      conversionNote: fx.documented
        ? `Displayed in ${displayCurrencyCode} converted from original ${baseSource} (${fx.note}).`
        : fx.note,
      fxReferenceDate: FX_REFERENCE_DATE,
    };
  }

  return {
    originalSummary: baseSource,
    displayCode: displayCurrencyCode,
    displaySymbol: displayCurrencySymbol,
    isConverted: false,
    isMixedSource: false,
    conversionNote: `Native ${displayCurrencyCode} amounts (no FX conversion applied).`,
    fxReferenceDate: FX_REFERENCE_DATE,
  };
}
