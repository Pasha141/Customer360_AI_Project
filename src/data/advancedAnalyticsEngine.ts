import { PredictiveAnalyticsResult } from './sampleData';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  formatMoney,
} from './universalEngine';

export interface ProductRecommendationPair {
  sourceSku: string;
  sourceName: string;
  recommendedSku: string;
  recommendedName: string;
  cosineSimilarity: number;
  coPurchaseOrders: number;
  recommendedPriceFormatted: string;
}

export interface MarketBasketRule {
  id: string;
  antecedent: string;
  consequent: string;
  pairOrders: number;
  supportPct: number;
  confidencePct: number;
  lift: number;
}

export interface DetectedAnomaly {
  id: string;
  period: string;
  metric: 'Monthly Revenue' | 'Monthly Orders' | 'Return Rate';
  observedValue: number;
  observedFormatted: string;
  medianBaselineFormatted: string;
  modifiedZScore: number;
  direction: 'Spike' | 'Drop';
  severity: 'High' | 'Medium';
  explanation: string;
}

export interface SeasonalForecastPoint {
  month: string;
  actualRevenue: number | null;
  forecastRevenue: number | null;
  lower80: number | null;
  upper80: number | null;
  lower95: number | null;
  upper95: number | null;
  seasonalIndex: number;
}

export interface SeasonalForecastResult {
  ready: boolean;
  method: string;
  mapePct: number | null;
  points: SeasonalForecastPoint[];
  note: string;
}

export interface SmartChurnQueueItem {
  customerId: string;
  segmentName: string;
  recency: number;
  frequency: number;
  historicalSpend: number;
  estimatedClv12m: number;
  churnProbabilityPct: number;
  expectedRevenueAtRisk: number;
  recommendedSaveOffer: string;
}

export interface JourneyStageMetric {
  stage: string;
  customers: number;
  conversionFromPrevPct: number;
  medianGapDays: number | null;
  avgSpend: number;
}

export interface SmartAlertItem {
  id: string;
  severity: 'critical' | 'high' | 'medium';
  category: string;
  title: string;
  detail: string;
  metricValue: string;
  status: 'open' | 'acknowledged' | 'resolved';
}

export interface ActionMatrixItem {
  id: string;
  title: string;
  owner: 'CRM / Retention' | 'Merchandising' | 'Operations' | 'Growth Marketing';
  impactScore: number;
  urgencyScore: number;
  priorityScore: number;
  evidence: string;
  recommendedStep: string;
}

export interface WhatIfParams {
  repeatRateLiftPct: number;
  aovLiftPct: number;
  churnReductionPct: number;
  discountPct: number;
  grossMarginPct: number;
  fixedProgramCost: number;
}

export interface WhatIfResult {
  baselineRevenue: number;
  baselineGrossProfit: number;
  projectedRevenue: number;
  projectedNetProfitDelta: number;
  incrementalRevenue: number;
  discountCost: number;
  breakEvenLiftPct: number;
  summary: string;
}

export interface AskYourDataResult {
  query: string;
  matchedIntent: string;
  answer: string;
  headers: string[];
  rows: (string | number)[][];
}

function medianOf(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function computeProductRecommendationsAndBasket(
  dataset: DatasetRecord
): {
  recommendations: ProductRecommendationPair[];
  basketRules: MarketBasketRule[];
  available: boolean;
  reason?: string;
} {
  if (dataset.cleanedRows.length === 0) {
    return {
      recommendations: [],
      basketRules: [],
      available: false,
      reason: 'Switch to the Synthetic Indian Retail Demo (INR) or upload a CSV/Excel dataset with SKU/Product descriptions.',
    };
  }

  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;

  // Build invoice -> distinct products map (ignoring returns/cancellations)
  const invoiceItems = new Map<string, Set<string>>();
  const itemCounts = new Map<string, number>();
  const itemNames = new Map<string, string>();
  const itemAvgPrice = new Map<string, { sum: number; cnt: number }>();

  for (const row of dataset.cleanedRows) {
    if (row.isCancelled || row.isReturn || row.lineTotal <= 0) continue;
    const sku = row.stockCode !== 'UNSPECIFIED' ? row.stockCode : row.description;
    if (!sku || sku === 'Retail Item') continue;

    itemNames.set(sku, row.description || sku);
    let set = invoiceItems.get(row.invoiceNo);
    if (!set) {
      set = new Set();
      invoiceItems.set(row.invoiceNo, set);
    }
    set.add(sku);

    const pAcc = itemAvgPrice.get(sku) ?? { sum: 0, cnt: 0 };
    pAcc.sum += row.unitPrice > 0 ? row.unitPrice : row.lineTotal / Math.max(1, row.quantity);
    pAcc.cnt += 1;
    itemAvgPrice.set(sku, pAcc);
  }

  for (const set of invoiceItems.values()) {
    for (const sku of set) {
      itemCounts.set(sku, (itemCounts.get(sku) ?? 0) + 1);
    }
  }

  const totalInvoices = invoiceItems.size;
  if (totalInvoices < 5 || itemCounts.size < 2) {
    return {
      recommendations: [],
      basketRules: [],
      available: false,
      reason: 'Need at least 5 multi-item completed orders to compute Market Basket Lift and Cosine Similarity.',
    };
  }

  const pairCounts = new Map<string, number>();
  for (const set of invoiceItems.values()) {
    if (set.size < 2) continue;
    const arr = Array.from(set).sort();
    for (let i = 0; i < arr.length; i += 1) {
      for (let j = i + 1; j < arr.length; j += 1) {
        const key = `${arr[i]}||${arr[j]}`;
        pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
      }
    }
  }

  const minPairCount = Math.max(2, Math.floor(totalInvoices * 0.005));
  const basketRules: MarketBasketRule[] = [];
  const recommendations: ProductRecommendationPair[] = [];

  for (const [key, coCount] of pairCounts.entries()) {
    if (coCount < minPairCount) continue;
    const [skuA, skuB] = key.split('||');
    const countA = itemCounts.get(skuA) ?? 1;
    const countB = itemCounts.get(skuB) ?? 1;
    const support = coCount / totalInvoices;
    const cosine = coCount / Math.sqrt(countA * countB);

    const confAB = coCount / countA;
    const liftAB = confAB / (countB / totalInvoices);
    const confBA = coCount / countB;
    const liftBA = confBA / (countA / totalInvoices);

    const nameA = itemNames.get(skuA) ?? skuA;
    const nameB = itemNames.get(skuB) ?? skuB;

    if (liftAB >= 1.05) {
      basketRules.push({
        id: `${skuA}->${skuB}`,
        antecedent: nameA,
        consequent: nameB,
        pairOrders: coCount,
        supportPct: Math.round(support * 1000) / 10,
        confidencePct: Math.round(confAB * 1000) / 10,
        lift: Math.round(liftAB * 100) / 100,
      });
    }
    if (liftBA >= 1.05) {
      basketRules.push({
        id: `${skuB}->${skuA}`,
        antecedent: nameB,
        consequent: nameA,
        pairOrders: coCount,
        supportPct: Math.round(support * 1000) / 10,
        confidencePct: Math.round(confBA * 1000) / 10,
        lift: Math.round(liftBA * 100) / 100,
      });
    }

    const pB = itemAvgPrice.get(skuB);
    const pA = itemAvgPrice.get(skuA);
    recommendations.push({
      sourceSku: skuA,
      sourceName: nameA,
      recommendedSku: skuB,
      recommendedName: nameB,
      cosineSimilarity: Math.round(cosine * 1000) / 1000,
      coPurchaseOrders: coCount,
      recommendedPriceFormatted: pB ? formatMoney(pB.sum / pB.cnt, sym, 0, code) : 'N/A',
    });
    recommendations.push({
      sourceSku: skuB,
      sourceName: nameB,
      recommendedSku: skuA,
      recommendedName: nameA,
      cosineSimilarity: Math.round(cosine * 1000) / 1000,
      coPurchaseOrders: coCount,
      recommendedPriceFormatted: pA ? formatMoney(pA.sum / pA.cnt, sym, 0, code) : 'N/A',
    });
  }

  basketRules.sort((a, b) => b.lift - a.lift || b.confidencePct - a.confidencePct);
  recommendations.sort((a, b) => b.cosineSimilarity - a.cosineSimilarity || b.coPurchaseOrders - a.coPurchaseOrders);

  return {
    recommendations: recommendations.slice(0, 30),
    basketRules: basketRules.slice(0, 20),
    available: basketRules.length > 0 || recommendations.length > 0,
    reason:
      basketRules.length === 0
        ? 'Orders in this dataset are mostly single-item invoices; multi-SKU baskets needed for lift rules.'
        : undefined,
  };
}

export function detectStatisticalAnomalies(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics
): DetectedAnomaly[] {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const anomalies: DetectedAnomaly[] = [];
  const months = analytics.monthlyRevenue;
  if (months.length < 4) return anomalies;

  const revValues = months.map((m) => m.netRevenue);
  const revMed = medianOf(revValues);
  const revMad = medianOf(revValues.map((v) => Math.abs(v - revMed))) || 1;

  const ordValues = months.map((m) => m.orders);
  const ordMed = medianOf(ordValues);
  const ordMad = medianOf(ordValues.map((v) => Math.abs(v - ordMed))) || 1;

  for (const m of months) {
    const revZ = (0.6745 * (m.netRevenue - revMed)) / revMad;
    if (Math.abs(revZ) >= 2.2) {
      const dir: 'Spike' | 'Drop' = revZ > 0 ? 'Spike' : 'Drop';
      anomalies.push({
        id: `anom-rev-${m.month}`,
        period: m.month,
        metric: 'Monthly Revenue',
        observedValue: m.netRevenue,
        observedFormatted: formatMoney(m.netRevenue, sym, 0, code),
        medianBaselineFormatted: formatMoney(revMed, sym, 0, code),
        modifiedZScore: Math.round(revZ * 100) / 100,
        direction: dir,
        severity: Math.abs(revZ) >= 3.0 ? 'High' : 'Medium',
        explanation: `${m.month} revenue (${formatMoney(m.netRevenue, sym, 0, code)}) deviated by ${Math.abs(revZ).toFixed(2)} MAD z-scores ${dir === 'Spike' ? 'above' : 'below'} the monthly median (${formatMoney(revMed, sym, 0, code)}).`,
      });
    }

    const ordZ = (0.6745 * (m.orders - ordMed)) / ordMad;
    if (Math.abs(ordZ) >= 2.3) {
      const dir: 'Spike' | 'Drop' = ordZ > 0 ? 'Spike' : 'Drop';
      anomalies.push({
        id: `anom-ord-${m.month}`,
        period: m.month,
        metric: 'Monthly Orders',
        observedValue: m.orders,
        observedFormatted: `${m.orders.toLocaleString()} orders`,
        medianBaselineFormatted: `${Math.round(ordMed).toLocaleString()} orders`,
        modifiedZScore: Math.round(ordZ * 100) / 100,
        direction: dir,
        severity: Math.abs(ordZ) >= 3.2 ? 'High' : 'Medium',
        explanation: `${m.month} order volume (${m.orders.toLocaleString()}) shifted significantly ${dir === 'Spike' ? 'upward' : 'downward'} vs historical median (${Math.round(ordMed).toLocaleString()}).`,
      });
    }
  }

  return anomalies.sort((a, b) => Math.abs(b.modifiedZScore) - Math.abs(a.modifiedZScore));
}

export function computeSeasonalSalesForecast(
  analytics: ComputedDatasetAnalytics,
  horizonMonths = 3
): SeasonalForecastResult {
  const months = analytics.monthlyRevenue;
  if (months.length < 4) {
    return {
      ready: false,
      method: 'Unavailable',
      mapePct: null,
      points: [],
      note: `Need at least 4 monthly periods to fit seasonal/trend forecasting (active dataset spans ${months.length} months).`,
    };
  }

  const y = months.map((m) => m.netRevenue);
  const n = y.length;
  const xMean = (n - 1) / 2;
  const yMean = y.reduce((s, v) => s + v, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    num += (i - xMean) * (y[i] - yMean);
    den += (i - xMean) * (i - xMean);
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = yMean - slope * xMean;

  const useSeasonal = n >= 8;
  const seasonalFactors = new Array<number>(12).fill(1);
  if (useSeasonal) {
    const monthRatios = new Map<number, number[]>();
    for (let i = 0; i < n; i += 1) {
      const mIdx = Math.max(0, Math.min(11, Number(months[i].month.slice(5, 7)) - 1));
      const trendVal = Math.max(1, intercept + slope * i);
      const list = monthRatios.get(mIdx) ?? [];
      list.push(y[i] / trendVal);
      monthRatios.set(mIdx, list);
    }
    for (const [mIdx, ratios] of monthRatios.entries()) {
      const avgRatio = ratios.reduce((s, v) => s + v, 0) / ratios.length;
      seasonalFactors[mIdx] = Math.min(1.65, Math.max(0.55, avgRatio));
    }
  }

  const fitted = y.map((actual, i) => {
    const mIdx = Math.max(0, Math.min(11, Number(months[i].month.slice(5, 7)) - 1));
    const idxFactor = useSeasonal ? seasonalFactors[mIdx] : 1;
    return {
      val: Math.max(0, (intercept + slope * i) * idxFactor),
      idxFactor,
      actual,
    };
  });

  const absPctErrors = fitted
    .filter((f) => f.actual > 0)
    .map((f) => Math.abs(f.actual - f.val) / f.actual);
  const mapePct =
    absPctErrors.length > 0
      ? Math.round((absPctErrors.reduce((s, v) => s + v, 0) / absPctErrors.length) * 1000) / 10
      : null;

  const residuals = fitted.map((f) => f.actual - f.val);
  const sse = residuals.reduce((s, r) => s + r * r, 0);
  const stdErr = Math.sqrt(sse / Math.max(1, n - 2));

  const points: SeasonalForecastPoint[] = months.map((m, i) => ({
    month: m.month,
    actualRevenue: Math.round(m.netRevenue * 100) / 100,
    forecastRevenue: Math.round(fitted[i].val * 100) / 100,
    lower80: null,
    upper80: null,
    lower95: null,
    upper95: null,
    seasonalIndex: Math.round(fitted[i].idxFactor * 100) / 100,
  }));

  const lastYm = months[n - 1].month;
  const [startYear, startMonth] = lastYm.split('-').map(Number);

  for (let h = 1; h <= horizonMonths; h += 1) {
    const zeroBased = startMonth - 1 + h;
    const yr = startYear + Math.floor(zeroBased / 12);
    const mo = (zeroBased % 12) + 1;
    const label = `${yr}-${String(mo).padStart(2, '0')}`;
    const idxFactor = useSeasonal ? seasonalFactors[mo - 1] : 1;
    // Damped trend factor (0.88^h) prevents runaway extrapolation
    const dampedStep = (n - 1) + h * Math.pow(0.88, h - 1);
    const pt = Math.max(0, (intercept + slope * dampedStep) * idxFactor);
    const spread = stdErr * Math.sqrt(1 + h * 0.25);

    points.push({
      month: label,
      actualRevenue: null,
      forecastRevenue: Math.round(pt * 100) / 100,
      lower80: Math.max(0, Math.round((pt - 1.28 * spread) * 100) / 100),
      upper80: Math.round((pt + 1.28 * spread) * 100) / 100,
      lower95: Math.max(0, Math.round((pt - 1.96 * spread) * 100) / 100),
      upper95: Math.round((pt + 1.96 * spread) * 100) / 100,
      seasonalIndex: Math.round(idxFactor * 100) / 100,
    });
  }

  return {
    ready: true,
    method: useSeasonal
      ? 'Seasonal Index Decomposition + Damped Trend'
      : 'Damped Linear Trend (Seasonal fallback: <8 months)',
    mapePct,
    points,
    note: useSeasonal
      ? `Calibrated across ${n} months with seasonal calendar indices and 80%/95% prediction bands (in-sample MAPE ${mapePct ?? 0}%).`
      : `Fitted damped trend across ${n} months with 80%/95% confidence bounds (add >= 8 monthly periods for seasonal indices).`,
  };
}

export function buildSmartChurnPreventionQueue(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult
): SmartChurnQueueItem[] {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const custMap = new Map(analytics.customers.map((c) => [c.customerId, c]));

  const sourceList = predictive.ready && predictive.scoredCustomers.length > 0
    ? predictive.scoredCustomers.map((sc) => {
        const cust = custMap.get(sc.customerId);
        const clv12m = cust?.estimatedFutureClv12m ?? sc.monetary;
        const expectedRevenueAtRisk = Math.round(((sc.churnProbabilityPct / 100) * clv12m) * 100) / 100;
        return {
          customerId: sc.customerId,
          segmentName: sc.segmentName,
          recency: sc.recency,
          frequency: sc.frequency,
          historicalSpend: sc.monetary,
          estimatedClv12m: clv12m,
          churnProbabilityPct: sc.churnProbabilityPct,
          expectedRevenueAtRisk,
        };
      })
    : analytics.customers
        .filter((c) => c.churnRisk === 'High Risk' || c.churnRisk === 'Medium Risk')
        .map((c) => {
          const prob = c.churnRisk === 'High Risk' ? 72 : 48;
          const clv12m = c.estimatedFutureClv12m ?? c.monetary * 0.6;
          return {
            customerId: c.customerId,
            segmentName: c.segmentName,
            recency: c.recency,
            frequency: c.frequency,
            historicalSpend: c.monetary,
            estimatedClv12m: clv12m,
            churnProbabilityPct: prob,
            expectedRevenueAtRisk: Math.round((prob / 100) * clv12m * 100) / 100,
          };
        });

  return sourceList
    .sort((a, b) => b.expectedRevenueAtRisk - a.expectedRevenueAtRisk)
    .slice(0, 25)
    .map((item) => {
      const offerCap = Math.max(50, Math.round(item.estimatedClv12m * 0.08));
      const recommendedSaveOffer =
        item.churnProbabilityPct >= 70
          ? `Personal VIP check-in + ${formatMoney(offerCap, sym, 0, code)} win-back credit on next order`
          : item.frequency >= 3
          ? `Early-access restock alert + 10% loyalty bundle perk`
          : `Curated second-order product reminder + free shipping`;
      return {
        ...item,
        recommendedSaveOffer,
      };
    });
}

export function computeCustomerJourneyIntelligence(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics
): JourneyStageMetric[] {
  const custOrders = new Map<string, { dateMs: number; spend: number; invoice: string }[]>();
  const seenInvoices = new Map<string, { customerId: string; dateMs: number; spend: number }>();

  for (const row of dataset.cleanedRows) {
    if (row.isCancelled || row.isReturn || row.lineTotal <= 0) continue;
    const key = `${row.customerId}||${row.invoiceNo}`;
    const existing = seenInvoices.get(key);
    if (existing) {
      existing.spend += row.lineTotal;
    } else {
      seenInvoices.set(key, {
        customerId: row.customerId,
        dateMs: row.timestampMs,
        spend: row.lineTotal,
      });
    }
  }

  for (const [key, info] of seenInvoices.entries()) {
    const invoice = key.split('||')[1];
    const list = custOrders.get(info.customerId) ?? [];
    list.push({ dateMs: info.dateMs, spend: info.spend, invoice });
    custOrders.set(info.customerId, list);
  }

  if (custOrders.size === 0) {
    // Fallback to customer summary counts
    const total = analytics.customers.length || 1;
    const s2 = analytics.customers.filter((c) => c.frequency >= 2).length;
    const s3 = analytics.customers.filter((c) => c.frequency >= 3).length;
    const s4 = analytics.customers.filter((c) => c.frequency >= 4).length;
    return [
      { stage: '1st Completed Order', customers: total, conversionFromPrevPct: 100, medianGapDays: null, avgSpend: analytics.kpis.aov },
      { stage: '2nd Order (Repeat)', customers: s2, conversionFromPrevPct: Math.round((s2 / total) * 1000) / 10, medianGapDays: analytics.repeatStats.medianGapDays, avgSpend: analytics.kpis.avgCustomerSpend },
      { stage: '3rd Order (Habit)', customers: s3, conversionFromPrevPct: s2 > 0 ? Math.round((s3 / s2) * 1000) / 10 : 0, medianGapDays: null, avgSpend: analytics.kpis.avgCustomerSpend * 1.4 },
      { stage: '4+ Orders (Loyal)', customers: s4, conversionFromPrevPct: s3 > 0 ? Math.round((s4 / s3) * 1000) / 10 : 0, medianGapDays: null, avgSpend: analytics.kpis.avgCustomerSpend * 2.1 },
    ];
  }

  const stageCounts = [0, 0, 0, 0];
  const stageSpends = [0, 0, 0, 0];
  const gaps12: number[] = [];
  const gaps23: number[] = [];
  const gaps34: number[] = [];

  for (const orders of custOrders.values()) {
    orders.sort((a, b) => a.dateMs - b.dateMs);
    const totalCustSpend = orders.reduce((s, o) => s + o.spend, 0);
    if (orders.length >= 1) {
      stageCounts[0] += 1;
      stageSpends[0] += orders[0].spend;
    }
    if (orders.length >= 2) {
      stageCounts[1] += 1;
      stageSpends[1] += totalCustSpend;
      const gap = Math.max(0, (orders[1].dateMs - orders[0].dateMs) / 86400000);
      if (gap > 0) gaps12.push(gap);
    }
    if (orders.length >= 3) {
      stageCounts[2] += 1;
      stageSpends[2] += totalCustSpend;
      const gap = Math.max(0, (orders[2].dateMs - orders[1].dateMs) / 86400000);
      if (gap > 0) gaps23.push(gap);
    }
    if (orders.length >= 4) {
      stageCounts[3] += 1;
      stageSpends[3] += totalCustSpend;
      const gap = Math.max(0, (orders[3].dateMs - orders[2].dateMs) / 86400000);
      if (gap > 0) gaps34.push(gap);
    }
  }

  return [
    {
      stage: '1st Completed Order',
      customers: stageCounts[0],
      conversionFromPrevPct: 100,
      medianGapDays: null,
      avgSpend: stageCounts[0] > 0 ? Math.round((stageSpends[0] / stageCounts[0]) * 100) / 100 : 0,
    },
    {
      stage: '2nd Order (Repeat)',
      customers: stageCounts[1],
      conversionFromPrevPct: stageCounts[0] > 0 ? Math.round((stageCounts[1] / stageCounts[0]) * 1000) / 10 : 0,
      medianGapDays: gaps12.length > 0 ? Math.round(medianOf(gaps12) * 10) / 10 : null,
      avgSpend: stageCounts[1] > 0 ? Math.round((stageSpends[1] / stageCounts[1]) * 100) / 100 : 0,
    },
    {
      stage: '3rd Order (Habit)',
      customers: stageCounts[2],
      conversionFromPrevPct: stageCounts[1] > 0 ? Math.round((stageCounts[2] / stageCounts[1]) * 1000) / 10 : 0,
      medianGapDays: gaps23.length > 0 ? Math.round(medianOf(gaps23) * 10) / 10 : null,
      avgSpend: stageCounts[2] > 0 ? Math.round((stageSpends[2] / stageCounts[2]) * 100) / 100 : 0,
    },
    {
      stage: '4+ Orders (Loyal)',
      customers: stageCounts[3],
      conversionFromPrevPct: stageCounts[2] > 0 ? Math.round((stageCounts[3] / stageCounts[2]) * 1000) / 10 : 0,
      medianGapDays: gaps34.length > 0 ? Math.round(medianOf(gaps34) * 10) / 10 : null,
      avgSpend: stageCounts[3] > 0 ? Math.round((stageSpends[3] / stageCounts[3]) * 100) / 100 : 0,
    },
  ];
}

export function generateSmartAlerts(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult
): SmartAlertItem[] {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const alerts: SmartAlertItem[] = [];

  const anomalies = detectStatisticalAnomalies(dataset, analytics);
  for (const a of anomalies.slice(0, 2)) {
    alerts.push({
      id: `alt-${a.id}`,
      severity: a.severity === 'High' ? 'critical' : 'high',
      category: 'Anomaly Detection',
      title: `${a.metric} ${a.direction} in ${a.period}`,
      detail: a.explanation,
      metricValue: `Z = ${a.modifiedZScore.toFixed(2)}`,
      status: 'open',
    });
  }

  const highRisk = predictive.scoredCustomers.filter((c) => c.riskBand === 'High');
  if (highRisk.length > 0) {
    const revRisk = highRisk.reduce((s, c) => s + c.monetary, 0);
    alerts.push({
      id: `alt-churn-${dataset.id}`,
      severity: highRisk.length >= 20 ? 'critical' : 'high',
      category: 'Churn Risk',
      title: `${highRisk.length.toLocaleString()} High-Risk Churn Accounts Flagged`,
      detail: `Model predicts >= 65% non-return probability across accounts representing ${formatMoney(revRisk, sym, 0, code)} historical spend.`,
      metricValue: `${highRisk.length} buyers`,
      status: 'open',
    });
  }

  const highReturnProduct = [...analytics.products]
    .filter((p) => p.grossRevenue > 0)
    .sort((a, b) => b.returnRatePct - a.returnRatePct)[0];
  if (highReturnProduct && highReturnProduct.returnRatePct >= 4.0) {
    alerts.push({
      id: `alt-ret-${highReturnProduct.code}`,
      severity: highReturnProduct.returnRatePct >= 8 ? 'critical' : 'medium',
      category: 'Refund Spike',
      title: `Elevated Return Rate on ${highReturnProduct.description}`,
      detail: `Return rate reached ${highReturnProduct.returnRatePct.toFixed(2)}% (${formatMoney(highReturnProduct.refundValue, sym, 0, code)} refunded).`,
      metricValue: `${highReturnProduct.returnRatePct.toFixed(1)}%`,
      status: 'open',
    });
  }

  if (analytics.paretoTop20Pct >= 65) {
    alerts.push({
      id: `alt-pareto-${dataset.id}`,
      severity: 'medium',
      category: 'Revenue Concentration',
      title: `Top 20% Pareto Share at ${analytics.paretoTop20Pct.toFixed(1)}%`,
      detail: `${analytics.customersFor80Pct.toLocaleString()} customers generate 80% of cumulative net revenue — ensure VIP retention guardrails.`,
      metricValue: `${analytics.paretoTop20Pct.toFixed(1)}%`,
      status: 'open',
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      id: `alt-ok-${dataset.id}`,
      severity: 'medium',
      category: 'Baseline Monitor',
      title: 'Revenue & Return Metrics Within Normal Variance',
      detail: `No extreme MAD anomalies (> 2.2 z-score) or critical return spikes triggered for ${dataset.filename}.`,
      metricValue: 'Nominal',
      status: 'open',
    });
  }

  return alerts;
}

export function buildAutomatedActionMatrix(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult
): ActionMatrixItem[] {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const items: ActionMatrixItem[] = [];

  const atRiskSeg = analytics.segments.filter(
    (s) => s.key === 'cannot_lose_them' || s.key === 'at_risk'
  );
  const riskCount = atRiskSeg.reduce((s, x) => s + x.customers, 0);
  const riskRev = atRiskSeg.reduce((s, x) => s + x.totalRevenue, 0);
  if (riskCount > 0) {
    items.push({
      id: 'act-vip-save',
      title: 'Deploy Tiered Win-Back Sequence for Slipping Repeaters',
      owner: 'CRM / Retention',
      impactScore: 9,
      urgencyScore: 9,
      priorityScore: 81,
      evidence: `${riskCount.toLocaleString()} At Risk / Cannot Lose accounts (${formatMoney(riskRev, sym, 0, code)} historical spend).`,
      recommendedStep: 'Trigger Top-CLV concierge outreach first; cap broad discounts for single-order buyers.',
    });
  }

  const growingSkus = predictive.productDemandForecast?.rows.filter((r) => r.trendDirection === 'Growing') ?? [];
  if (growingSkus.length > 0) {
    items.push({
      id: 'act-sku-stock',
      title: `Increase Safety Stock on ${growingSkus.length} Accelerating SKUs`,
      owner: 'Operations',
      impactScore: 8,
      urgencyScore: 8,
      priorityScore: 64,
      evidence: `Top growing SKU "${growingSkus[0].description}" projects ${growingSkus[0].projected3MUnits.toLocaleString()} units over next 90 days.`,
      recommendedStep: 'Pre-allocate regional warehouse buffer in top 3 revenue cities before peak cycle.',
    });
  }

  if (analytics.repeatStats.oneTimeBuyers > 0) {
    const gap = analytics.repeatStats.medianGapDays ? Math.round(analytics.repeatStats.medianGapDays) : 30;
    items.push({
      id: 'act-repeat-nudge',
      title: `Launch Day-${gap} Second-Order Onboarding Trigger`,
      owner: 'Growth Marketing',
      impactScore: 8,
      urgencyScore: 7,
      priorityScore: 56,
      evidence: `${analytics.repeatStats.oneTimeBuyers.toLocaleString()} one-time buyers (${(100 - analytics.kpis.repeatRatePct).toFixed(1)}% of active customers).`,
      recommendedStep: 'Embed top Market Basket co-purchase recommendations in post-delivery follow-ups.',
    });
  }

  const worstReturn = [...analytics.products].sort((a, b) => b.returnRatePct - a.returnRatePct)[0];
  if (worstReturn) {
    items.push({
      id: 'act-return-qa',
      title: `Audit Returns & Packaging on ${worstReturn.description}`,
      owner: 'Merchandising',
      impactScore: 7,
      urgencyScore: worstReturn.returnRatePct >= 5 ? 8 : 5,
      priorityScore: worstReturn.returnRatePct >= 5 ? 56 : 35,
      evidence: `${worstReturn.returnRatePct.toFixed(2)}% return rate (${formatMoney(worstReturn.refundValue, sym, 0, code)}).`,
      recommendedStep: 'Inspect transit damage logs and refine product sizing/care descriptions.',
    });
  }

  return items.sort((a, b) => b.priorityScore - a.priorityScore);
}

export function runWhatIfSimulation(
  analytics: ComputedDatasetAnalytics,
  params: WhatIfParams
): WhatIfResult {
  const baseRev = analytics.kpis.totalNetRevenue;
  const marginRatio = Math.max(0.05, Math.min(0.95, params.grossMarginPct / 100));
  const baselineGrossProfit = Math.round(baseRev * marginRatio * 100) / 100;

  const repeatImpactFactor = 1 + (params.repeatRateLiftPct / 100) * 0.65;
  const aovFactor = 1 + params.aovLiftPct / 100;
  const churnSaveFactor = 1 + (params.churnReductionPct / 100) * 0.25;

  const projectedRevenue = Math.round(baseRev * repeatImpactFactor * aovFactor * churnSaveFactor * 100) / 100;
  const incrementalRevenue = Math.round((projectedRevenue - baseRev) * 100) / 100;
  const discountCost = Math.round(projectedRevenue * (params.discountPct / 100) * 0.35 * 100) / 100;
  const projectedGrossProfit = projectedRevenue * marginRatio;
  const projectedNetProfitDelta =
    Math.round((projectedGrossProfit - baselineGrossProfit - discountCost - params.fixedProgramCost) * 100) / 100;

  const denominator = Math.max(1, baseRev * marginRatio);
  const breakEvenLiftPct = Math.round(((discountCost + params.fixedProgramCost) / denominator) * 1000) / 10;

  return {
    baselineRevenue: baseRev,
    baselineGrossProfit,
    projectedRevenue,
    projectedNetProfitDelta,
    incrementalRevenue,
    discountCost,
    breakEvenLiftPct,
    summary: `Combined ${params.repeatRateLiftPct}% repeat lift, ${params.aovLiftPct}% AOV lift, and ${params.churnReductionPct}% churn reduction yields ${projectedNetProfitDelta >= 0 ? 'net positive' : 'negative'} profit impact (${breakEvenLiftPct}% minimum lift required to break even).`,
  };
}

export function executeAskYourDataQuery(
  query: string,
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult
): AskYourDataResult {
  const q = query.trim().toLowerCase();
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;

  if (q.includes('return') || q.includes('refund')) {
    const rows = [...analytics.products]
      .sort((a, b) => b.returnRatePct - a.returnRatePct)
      .slice(0, 10)
      .map((p) => [p.code, p.description, `${p.returnRatePct.toFixed(2)}%`, formatMoney(p.refundValue, sym, 0, code), formatMoney(p.netRevenue, sym, 0, code)]);
    return {
      query,
      matchedIntent: 'Product Return & Refund Audit',
      answer: `Total refunds across ${dataset.filename} equal ${formatMoney(analytics.kpis.refundAmount, sym, 0, code)}. Top returned SKUs are ranked below.`,
      headers: ['SKU', 'Product', 'Return Rate', 'Refund Value', 'Net Revenue'],
      rows,
    };
  }

  if (q.includes('churn') || q.includes('risk') || q.includes('overdue')) {
    const queue = buildSmartChurnPreventionQueue(dataset, analytics, predictive).slice(0, 10);
    return {
      query,
      matchedIntent: 'High Churn Risk & Revenue-at-Risk Accounts',
      answer: `${queue.length} priority accounts ranked by Churn Probability x 12M Estimated CLV.`,
      headers: ['Customer ID', 'Segment', 'Churn Prob %', `Est. 12M CLV`, `Rev at Risk`],
      rows: queue.map((item) => [
        item.customerId,
        item.segmentName,
        `${item.churnProbabilityPct.toFixed(1)}%`,
        formatMoney(item.estimatedClv12m, sym, 0, code),
        formatMoney(item.expectedRevenueAtRisk, sym, 0, code),
      ]),
    };
  }

  if (q.includes('state') || q.includes('city') || q.includes('region') || q.includes('location') || q.includes('geo')) {
    const rows = analytics.locations.slice(0, 12).map((l) => [
      l.location,
      l.orders.toLocaleString(),
      l.customers.toLocaleString(),
      formatMoney(l.netRevenue, sym, 0, code),
      `${l.sharePct}%`,
    ]);
    return {
      query,
      matchedIntent: 'Geographic / Regional Revenue Breakdown',
      answer: analytics.locations[0]
        ? `${analytics.locations[0].location} leads all markets with ${formatMoney(analytics.locations[0].netRevenue, sym, 0, code)} (${analytics.locations[0].sharePct}% share).`
        : 'No location columns mapped.',
      headers: ['Location', 'Orders', 'Customers', 'Net Revenue', 'Share %'],
      rows,
    };
  }

  if (q.includes('category') || q.includes('department')) {
    const rows = analytics.categories.map((c) => [
      c.category,
      c.orders.toLocaleString(),
      c.units.toLocaleString(),
      formatMoney(c.netRevenue, sym, 0, code),
      `${c.sharePct}%`,
    ]);
    return {
      query,
      matchedIntent: 'Product Category Performance',
      answer: analytics.categories[0]
        ? `Category "${analytics.categories[0].category}" contributes ${analytics.categories[0].sharePct}% of net sales.`
        : 'Category column is not mapped in this dataset.',
      headers: ['Category', 'Orders', 'Units', 'Net Revenue', 'Share %'],
      rows,
    };
  }

  if (q.includes('payment') || q.includes('upi') || q.includes('card') || q.includes('cash')) {
    const rows = analytics.paymentMethods.map((p) => [
      p.paymentMethod,
      p.orders.toLocaleString(),
      formatMoney(p.aov, sym, 0, code),
      formatMoney(p.netRevenue, sym, 0, code),
      `${p.sharePct}%`,
    ]);
    return {
      query,
      matchedIntent: 'Payment Mode Mix & AOV',
      answer: analytics.paymentMethods[0]
        ? `${analytics.paymentMethods[0].paymentMethod} handles ${analytics.paymentMethods[0].sharePct}% of net revenue.`
        : 'PaymentMethod column is not mapped in this dataset.',
      headers: ['Payment Method', 'Orders', 'AOV', 'Net Revenue', 'Share %'],
      rows,
    };
  }

  if (q.includes('month') || q.includes('trend') || q.includes('forecast') || q.includes('growth')) {
    const rows = analytics.monthlyRevenue.map((m) => [
      m.month,
      m.orders.toLocaleString(),
      (m.activeCustomers ?? 0).toLocaleString(),
      formatMoney(m.netRevenue, sym, 0, code),
      m.momGrowthPct === null ? 'Baseline' : `${m.momGrowthPct >= 0 ? '+' : ''}${m.momGrowthPct.toFixed(1)}%`,
    ]);
    return {
      query,
      matchedIntent: 'Monthly Revenue & MoM Growth Series',
      answer: `Tracked ${analytics.monthlyRevenue.length} months from ${analytics.minDate} to ${analytics.maxDate}.`,
      headers: ['Month', 'Orders', 'Active Buyers', 'Net Revenue', 'MoM Growth'],
      rows,
    };
  }

  if (q.includes('segment') || q.includes('rfm') || q.includes('champion')) {
    const rows = analytics.segments
      .filter((s) => s.customers > 0)
      .map((s) => [
        s.name,
        s.customers.toLocaleString(),
        `${s.sharePct.toFixed(1)}%`,
        formatMoney(s.totalRevenue, sym, 0, code),
        `${s.revenueSharePct.toFixed(1)}%`,
      ]);
    return {
      query,
      matchedIntent: '11-Segment RFM Cohort Breakdown',
      answer: `Showing all ${rows.length} populated RFM segments ranked by priority.`,
      headers: ['Segment', 'Customers', 'Buyer Share', 'Total Revenue', 'Revenue Share'],
      rows,
    };
  }

  // Default: Top 10 Customers / Products summary
  const rows = [...analytics.customers]
    .sort((a, b) => b.monetary - a.monetary)
    .slice(0, 10)
    .map((c) => [
      c.customerId,
      c.segmentName,
      c.country,
      c.frequency,
      formatMoney(c.monetary, sym, 0, code),
      c.churnRisk,
    ]);
  return {
    query,
    matchedIntent: 'Top Revenue Customers',
    answer: `Dataset "${dataset.filename}" generated ${formatMoney(analytics.kpis.totalNetRevenue, sym, 0, code)} net revenue across ${analytics.kpis.completedOrderCustomers.toLocaleString()} buyers. Top 10 customers shown below.`,
    headers: ['Customer ID', 'Segment', 'Location', 'Orders', 'Total Spend', 'Churn Risk'],
    rows,
  };
}
