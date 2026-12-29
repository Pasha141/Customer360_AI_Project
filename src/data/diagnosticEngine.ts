import { PredictiveAnalyticsResult } from './sampleData';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  FIELD_LABELS,
  OPTIONAL_FIELDS,
  REQUIRED_FIELDS,
  formatMoney,
} from './universalEngine';

export interface OutlierSummary {
  metric: string;
  method: string;
  lowerFence: number;
  upperFence: number;
  outlierCount: number;
  maxObserved: number;
  note: string;
}

export interface DiagnosedProblem {
  id: string;
  severity: 'High' | 'Medium' | 'Low';
  title: string;
  evidenceMetric: string;
  impactSummary: string;
}

export interface DiagnosticActionBucket {
  horizon: 'Immediate (0–7 Days)' | '30-Day Plan' | '60-Day Plan' | '90-Day Plan';
  actions: string[];
}

export interface DatasetDiagnosticReport {
  datasetId: string;
  filename: string;
  generatedAt: string;
  overallHealthScore: number;
  healthGrade: 'Strong' | 'Moderate' | 'Needs Attention';
  sectionAHealth: {
    sourceRows: number;
    cleanRows: number;
    retentionPct: number;
    columnCount: number;
    missingCustomerRows: number;
    missingInvoiceRows: number;
    invalidDateRows: number;
    invalidNumericRows: number;
    zeroQtyOrBadPriceRows: number;
    duplicatesRemoved: number;
    returnRows: number;
    cancelledInvoiceRows: number;
    dateMin: string;
    dateMax: string;
    spanDays: number;
    mappedRequiredFields: string[];
    missingRequiredFields: string[];
    mappedOptionalFields: string[];
    unmappedOptionalFields: string[];
    outliers: OutlierSummary[];
    warnings: string[];
  };
  sectionBPerformance: {
    netRevenueFormatted: string;
    grossSalesFormatted: string;
    refundAmountFormatted: string;
    discountsFormatted: string;
    completedOrders: number;
    activeBuyers: number;
    aovFormatted: string;
    repeatRatePct: number;
    avgCustomerSpendFormatted: string;
    paretoTop20Pct: number;
    topProductSummary: string;
    topRegionSummary: string;
    topCategorySummary: string;
  };
  sectionCProblems: DiagnosedProblem[];
  sectionDRootCause: {
    verifiedFacts: string[];
    aiHypotheses: string[];
  };
  sectionESolutions: {
    title: string;
    targetProblem: string;
    recommendation: string;
    expectedImpact: string;
  }[];
  sectionFPredictive: {
    churnStatus: string;
    revenueForecastStatus: string;
    skuDemandStatus: string;
    repeatCadenceSummary: string;
    estimated12mClvLeader: string;
  };
  sectionGActionPlan: DiagnosticActionBucket[];
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function computeIqrOutliers(values: number[], metric: string): OutlierSummary {
  const clean = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (clean.length < 8) {
    return {
      metric,
      method: 'Tukey IQR (1.5x)',
      lowerFence: 0,
      upperFence: clean[clean.length - 1] ?? 0,
      outlierCount: 0,
      maxObserved: clean[clean.length - 1] ?? 0,
      note: 'Too few positive observations for statistical fence estimation.',
    };
  }
  const q1 = quantileSorted(clean, 0.25);
  const q3 = quantileSorted(clean, 0.75);
  const iqr = Math.max(0.01, q3 - q1);
  const lowerFence = Math.max(0, Math.round((q1 - 1.5 * iqr) * 100) / 100);
  const upperFence = Math.round((q3 + 1.5 * iqr) * 100) / 100;
  const outlierCount = clean.filter((v) => v > upperFence || v < lowerFence).length;
  const maxObserved = Math.round(clean[clean.length - 1] * 100) / 100;
  return {
    metric,
    method: 'Tukey IQR (1.5x)',
    lowerFence,
    upperFence,
    outlierCount,
    maxObserved,
    note:
      outlierCount > 0
        ? `${outlierCount.toLocaleString()} records exceed upper Tukey fence (${upperFence.toLocaleString('en-IN')}); retained as valid bulk/VIP volume unless flagged otherwise.`
        : 'All values lie within standard 1.5x IQR bounds.',
  };
}

export function buildDatasetDiagnosticReport(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult
): DatasetDiagnosticReport {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const qs = dataset.qualitySummary;

  const minMs = Date.parse(analytics.minDate || qs.dateMin || '');
  const maxMs = Date.parse(analytics.maxDate || qs.dateMax || '');
  const spanDays =
    Number.isFinite(minMs) && Number.isFinite(maxMs) && maxMs >= minMs
      ? Math.max(1, Math.round((maxMs - minMs) / 86400000) + 1)
      : 0;

  const mappedRequiredFields = REQUIRED_FIELDS.filter((f) => Boolean(dataset.columnMapping[f])).map(
    (f) => FIELD_LABELS[f]
  );
  const missingRequiredFields = REQUIRED_FIELDS.filter(
    (f) => !dataset.columnMapping[f] && !(f === 'UnitPrice' && dataset.columnMapping.TotalAmount)
  ).map((f) => FIELD_LABELS[f]);
  const mappedOptionalFields = OPTIONAL_FIELDS.filter((f) => Boolean(dataset.columnMapping[f])).map(
    (f) => FIELD_LABELS[f]
  );
  const unmappedOptionalFields = OPTIONAL_FIELDS.filter((f) => !dataset.columnMapping[f]).map(
    (f) => FIELD_LABELS[f]
  );

  const lineValues = dataset.cleanedRows
    .filter((r) => !r.isCancelled && !r.isReturn && r.lineTotal > 0)
    .map((r) => r.lineTotal);
  const qtyValues = dataset.cleanedRows
    .filter((r) => !r.isCancelled && !r.isReturn && r.quantity > 0)
    .map((r) => r.quantity);
  const customerSpendValues = analytics.customers.map((c) => c.monetary).filter((v) => v > 0);

  const outliers: OutlierSummary[] = [
    computeIqrOutliers(lineValues, `Line Revenue (${code ?? 'Units'})`),
    computeIqrOutliers(qtyValues, 'Order Line Quantity'),
    computeIqrOutliers(customerSpendValues, `Customer Cumulative Spend (${code ?? 'Units'})`),
  ];

  // Overall Data Health Score (0-100)
  let score = 100;
  if (qs.retentionPct < 90) score -= Math.min(25, Math.round((90 - qs.retentionPct) * 0.7));
  if (qs.duplicatesRemoved > 0) score -= Math.min(10, Math.ceil((qs.duplicatesRemoved / Math.max(1, qs.sourceRows)) * 100));
  if (missingRequiredFields.length > 0) score -= 25;
  if (!dataset.currencyCode) score -= 10;
  if (unmappedOptionalFields.length > 6) score -= 6;
  const overallHealthScore = Math.max(20, Math.min(100, Math.round(score)));
  const healthGrade: 'Strong' | 'Moderate' | 'Needs Attention' =
    overallHealthScore >= 82 ? 'Strong' : overallHealthScore >= 62 ? 'Moderate' : 'Needs Attention';

  // Section B Performance
  const topProd = analytics.products[0];
  const topLoc = analytics.locations[0];
  const topCat = analytics.categories[0];

  // Section C Problem Diagnosis (strictly quantified from real dataset calculations)
  const problems: DiagnosedProblem[] = [];

  const refundRatePct =
    analytics.kpis.grossSalesRevenue > 0
      ? (analytics.kpis.refundAmount / analytics.kpis.grossSalesRevenue) * 100
      : 0;
  const highRiskSegments = analytics.segments.filter(
    (s) => s.key === 'at_risk' || s.key === 'cannot_lose_them'
  );
  const highRiskBuyers = highRiskSegments.reduce((s, seg) => s + seg.customers, 0);
  const highRiskRev = highRiskSegments.reduce((s, seg) => s + seg.totalRevenue, 0);
  const dormantBuckets = analytics.inactivityBuckets.filter(
    (b) => b.bucket.startsWith('91') || b.bucket.startsWith('181')
  );
  const dormantBuyers = dormantBuckets.reduce((s, b) => s + b.customers, 0);
  const dormantSharePct =
    analytics.kpis.completedOrderCustomers > 0
      ? (dormantBuyers / analytics.kpis.completedOrderCustomers) * 100
      : 0;

  if (highRiskBuyers > 0) {
    problems.push({
      id: 'prob-at-risk',
      severity: highRiskRev / Math.max(1, analytics.kpis.totalNetRevenue) > 0.15 ? 'High' : 'Medium',
      title: 'High-Value Customer Drift & Retention Exposure',
      evidenceMetric: `${highRiskBuyers.toLocaleString()} buyers (${formatMoney(highRiskRev, sym, 0, code)} historical spend)`,
      impactSummary: `Cannot Lose Them & At Risk cohorts previously transacted steadily but have drifted past expected reorder windows.`,
    });
  }

  if (analytics.kpis.repeatRatePct < 55) {
    problems.push({
      id: 'prob-one-time',
      severity: analytics.kpis.repeatRatePct < 35 ? 'High' : 'Medium',
      title: 'Single-Order Drop-Off Ceiling',
      evidenceMetric: `${analytics.repeatStats.oneTimeBuyers.toLocaleString()} one-time buyers (${(100 - analytics.kpis.repeatRatePct).toFixed(1)}% of base)`,
      impactSummary: `Repeat purchase rate sits at ${analytics.kpis.repeatRatePct.toFixed(1)}%, indicating untapped second-order conversion headroom.`,
    });
  }

  if (analytics.paretoTop20Pct >= 55) {
    problems.push({
      id: 'prob-pareto',
      severity: analytics.paretoTop20Pct >= 70 ? 'High' : 'Medium',
      title: 'Top-Decile Revenue Concentration Risk',
      evidenceMetric: `Top 20% generate ${analytics.paretoTop20Pct.toFixed(1)}% of net revenue`,
      impactSummary: `Only ${analytics.customersFor80Pct.toLocaleString()} customers account for 80% of cumulative sales, increasing sensitivity to VIP churn.`,
    });
  }

  if (refundRatePct >= 2.5 || qs.returnRows > 0) {
    const worstSku = [...analytics.products].sort((a, b) => b.returnRatePct - a.returnRatePct)[0];
    problems.push({
      id: 'prob-returns',
      severity: refundRatePct >= 6 ? 'High' : 'Medium',
      title: 'Returns & Refund Margin Erosion',
      evidenceMetric: `${formatMoney(analytics.kpis.refundAmount, sym, 0, code)} refunded (${refundRatePct.toFixed(2)}% of gross)`,
      impactSummary: worstSku
        ? `${worstSku.description} carries a ${worstSku.returnRatePct.toFixed(2)}% return rate across ${qs.returnRows.toLocaleString()} return rows.`
        : `${qs.returnRows.toLocaleString()} return credit lines deducted from gross revenue.`,
    });
  }

  if (dormantSharePct >= 20) {
    problems.push({
      id: 'prob-dormancy',
      severity: 'Medium',
      title: '91+ Day Customer Inactivity Backlog',
      evidenceMetric: `${dormantBuyers.toLocaleString()} accounts (${dormantSharePct.toFixed(1)}% of active base)`,
      impactSummary: `Significant share of historical buyers have not completed a purchase in over 90 days.`,
    });
  }

  const latestMo = analytics.monthlyRevenue[analytics.monthlyRevenue.length - 1];
  if (latestMo && latestMo.momGrowthPct !== null && latestMo.momGrowthPct < -5) {
    problems.push({
      id: 'prob-mom-dip',
      severity: latestMo.momGrowthPct < -15 ? 'High' : 'Medium',
      title: 'Recent Month-over-Month Revenue Contraction',
      evidenceMetric: `${latestMo.momGrowthPct.toFixed(1)}% MoM in ${latestMo.month}`,
      impactSummary: `Latest full/partial period (${formatMoney(latestMo.netRevenue, sym, 0, code)}) trails the prior period.`,
    });
  }

  if (qs.retentionPct < 85 || unmappedOptionalFields.length >= 5) {
    problems.push({
      id: 'prob-data-hygiene',
      severity: qs.retentionPct < 70 ? 'High' : 'Low',
      title: 'Source Data Completeness & Schema Gaps',
      evidenceMetric: `${qs.retentionPct}% row retention · ${unmappedOptionalFields.length} unmapped optional fields`,
      impactSummary: `${qs.missingCustomerRows.toLocaleString()} rows lacked CustomerID and ${qs.duplicatesRemoved.toLocaleString()} exact duplicates were stripped during cleaning.`,
    });
  }

  if (problems.length === 0) {
    problems.push({
      id: 'prob-growth-headroom',
      severity: 'Low',
      title: 'Cross-Category & Geographic Expansion Opportunity',
      evidenceMetric: `${analytics.kpis.completedOrderCustomers.toLocaleString()} active buyers · ${analytics.kpis.repeatRatePct.toFixed(1)}% repeat rate`,
      impactSummary: 'Core retention and return metrics are healthy; primary lever is lifting average basket size and secondary region penetration.',
    });
  }

  // Section D: Root Cause Analysis strictly separating Verified Data Evidence vs AI Hypotheses
  const verifiedFacts: string[] = [
    `Cleaned ${qs.cleanRows.toLocaleString()} valid transaction lines out of ${qs.sourceRows.toLocaleString()} source rows (${qs.retentionPct}% retained) spanning ${analytics.minDate || qs.dateMin} to ${analytics.maxDate || qs.dateMax} (${spanDays} days).`,
    `Top 20% of customers account for ${analytics.paretoTop20Pct.toFixed(1)}% of ${formatMoney(analytics.kpis.totalNetRevenue, sym, 0, code)} net revenue; repeat purchase rate is ${analytics.kpis.repeatRatePct.toFixed(1)}%.`,
    `${highRiskBuyers.toLocaleString()} high-value/repeat customers sit in At Risk or Cannot Lose Them segments (${formatMoney(highRiskRev, sym, 0, code)} historical spend).`,
    `Refunds/cancellations offset gross sales by ${formatMoney(analytics.kpis.refundAmount, sym, 0, code)} (${refundRatePct.toFixed(2)}% rate) alongside ${formatMoney(analytics.kpis.totalDiscounts, sym, 0, code)} in promotional discounts.`,
    ...(outliers[0].outlierCount > 0
      ? [`Tukey IQR audit flagged ${outliers[0].outlierCount.toLocaleString()} high-value line transactions above ${formatMoney(outliers[0].upperFence, sym, 0, code)} (up to ${formatMoney(outliers[0].maxObserved, sym, 0, code)}).`]
      : []),
  ];

  const aiHypotheses: string[] = [
    'One-time buyer attrition typically reflects missing automated post-purchase onboarding around the median inter-order interval rather than product dissatisfaction alone.',
    'Elevated inactivity among formerly frequent buyers ("Cannot Lose Them") commonly coincides with seasonal category rotation or unaddressed competitor discounting.',
    'Refund concentration in specific SKUs frequently traces back to sizing expectations, product description mismatch, or fragile fulfillment packaging.',
    unmappedOptionalFields.length > 3
      ? 'Absent optional dimensions (such as Category, PaymentMethod, or State) limit automated attribution of margin leakage across checkout rails and regional warehouses.'
      : 'Regional revenue concentration suggests uneven promotional intensity and logistics speed between Tier-1 metro hubs and emerging markets.',
  ];

  // Section E: AI Recommendations / Solutions
  const medianGap = analytics.repeatStats.medianGapDays
    ? Math.round(analytics.repeatStats.medianGapDays)
    : 30;
  const sectionESolutions = [
    {
      title: 'Targeted VIP Win-Back Automation',
      targetProblem: 'At Risk & Cannot Lose Them Retention Exposure',
      recommendation: `Trigger personalized 10–15% threshold incentives for the ${highRiskBuyers.toLocaleString()} slipping repeat accounts while reserving non-discounted VIP previews for Champions.`,
      expectedImpact: `Protects up to ${formatMoney(highRiskRev * 0.25, sym, 0, code)} in annualized recurring spend without margin-eroding sitewide discounts.`,
    },
    {
      title: 'Second-Order Cadence Trigger',
      targetProblem: 'Single-Order Drop-Off Ceiling',
      recommendation: `Automate email/WhatsApp nudges at Day ${Math.max(7, medianGap - 5)} and Day ${medianGap + 7} after first purchase featuring co-purchased hero SKUs.`,
      expectedImpact: `Converts a slice of ${analytics.repeatStats.oneTimeBuyers.toLocaleString()} one-time shoppers into Potential Loyalists.`,
    },
    {
      title: 'SKU Quality & Bundle Margin Guardrail',
      targetProblem: 'Returns & Refund Margin Erosion',
      recommendation: 'Audit packaging, size guides, and fulfillment handling on the highest return-rate SKUs while bundling high-margin accessories to lift AOV.',
      expectedImpact: `Reduces ${formatMoney(analytics.kpis.refundAmount, sym, 0, code)} refund drag and protects net contribution margin.`,
    },
    {
      title: 'Regional & Category Merchandising Mix',
      targetProblem: 'Revenue Concentration & Regional Imbalance',
      recommendation: topLoc
        ? `Double down on replenishment around ${topLoc.location} (${topLoc.sharePct}% share) while running localized bundle tests in high-AOV secondary markets.`
        : 'Enrich future exports with City/State and Category columns to unlock regional demand forecasting.',
      expectedImpact: 'Diversifies revenue away from single-region and top-decile concentration.',
    },
  ];

  // Section F: Predictive Summary
  const highChurnPredCount = predictive.scoredCustomers.filter((c) => c.riskBand === 'High').length;
  const overdueCount = predictive.nextPurchaseRows.filter((r) => r.status === 'Overdue').length;
  const primaryModel = predictive.models[0];
  const lastForecast = predictive.revenueForecast[predictive.revenueForecast.length - 1];
  const topClvSeg = [...analytics.customers].sort(
    (a, b) => (b.estimatedFutureClv12m ?? 0) - (a.estimatedFutureClv12m ?? 0)
  )[0];

  const sectionFPredictive = {
    churnStatus: predictive.ready && primaryModel
      ? `${predictive.primaryModelName} (ROC-AUC ${primaryModel.rocAuc.toFixed(3)}, cutoff ${predictive.cutoffDate}): ${highChurnPredCount.toLocaleString()} High-probability churners (>=65%).`
      : `Unavailable: ${predictive.reason ?? 'Requires >= 120 days of transaction history.'}`,
    revenueForecastStatus:
      predictive.forecastReady && lastForecast?.forecastRevenue != null
        ? `Projects ${formatMoney(lastForecast.forecastRevenue, sym, 0, code)} in ${lastForecast.month} (90% band: ${formatMoney(lastForecast.lowerBound ?? 0, sym, 0, code)} – ${formatMoney(lastForecast.upperBound ?? 0, sym, 0, code)}).`
        : `Unavailable: ${predictive.forecastReason ?? 'Requires >= 4 monthly periods.'}`,
    skuDemandStatus: predictive.productDemandForecast?.ready && predictive.productDemandForecast.rows[0]
      ? `${predictive.productDemandForecast.rows.filter((r) => r.trendDirection === 'Growing').length} of ${predictive.productDemandForecast.rows.length} top SKUs Growing; #1 "${predictive.productDemandForecast.rows[0].description}" projects ${predictive.productDemandForecast.rows[0].projected3MUnits.toLocaleString()} units over 3M.`
      : `Unavailable: ${predictive.productDemandForecast?.reason ?? 'Requires >= 4 monthly periods and SKU mapping.'}`,
    repeatCadenceSummary:
      predictive.nextPurchaseRows.length > 0
        ? `${overdueCount.toLocaleString()} tracked repeat buyers are currently Overdue relative to their personal reorder interval (median gap ${medianGap} days).`
        : 'Insufficient multi-order customer pairs for cadence modeling.',
    estimated12mClvLeader: topClvSeg
      ? `Highest estimated 12M CLV account sits in ${topClvSeg.segmentName} at ${formatMoney(topClvSeg.estimatedFutureClv12m ?? 0, sym, 0, code)}.`
      : 'Computed across customer RFM cohorts.',
  };

  // Section G: 0 / 30 / 60 / 90-Day Action Plan
  const sectionGActionPlan: DiagnosticActionBucket[] = [
    {
      horizon: 'Immediate (0–7 Days)',
      actions: [
        `Export and contact the ${highRiskBuyers.toLocaleString()} At Risk & Cannot Lose Them customers (prioritize highest 12M CLV first).`,
        unmappedOptionalFields.length > 0 && qs.missingCustomerRows > 0
          ? `Fix POS/CRM CustomerID capture gap (${qs.missingCustomerRows.toLocaleString()} anonymous rows dropped) and map key optional columns.`
          : `Validate outlier invoices above ${formatMoney(outliers[0].upperFence, sym, 0, code)} to confirm B2B wholesale vs retail accounts.`,
        'Activate automated Smart Alerts threshold monitoring for anomalous revenue dips or SKU refund spikes.',
      ],
    },
    {
      horizon: '30-Day Plan',
      actions: [
        `Launch a Day-${medianGap} automated second-order workflow targeting ${analytics.repeatStats.oneTimeBuyers.toLocaleString()} one-time buyers.`,
        'Deploy Market Basket top-lift cross-sell bundles on product pages and post-checkout thank-you flows.',
        'Inspect the top 3 highest-return SKUs for packaging, sizing copy, or vendor defect issues.',
      ],
    },
    {
      horizon: '60-Day Plan',
      actions: [
        'Run What-If Simulator A/B tests comparing modest 10% loyalty perks vs 15% conditional basket thresholds on Potential Loyalists.',
        'Rebalance warehouse inventory toward Growing SKUs identified by the 3-month demand forecast.',
        'Segment Champion VIP tiers separately from wholesale bulk buyers so loyalty perks stay cost-effective.',
      ],
    },
    {
      horizon: '90-Day Plan',
      actions: [
        'Re-score RFM & chronological holdout churn models on fresh transactions to measure churn-rate lift and cohort retention.',
        'Expand geo-targeted merchandising across underserved Tier-2 cities showing strong AOV and repeat rate.',
        'Institutionalize monthly 12-section AI Intelligence PDF reviews across commercial and operations leads.',
      ],
    },
  ];

  return {
    datasetId: dataset.id,
    filename: dataset.filename,
    generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    overallHealthScore,
    healthGrade,
    sectionAHealth: {
      sourceRows: qs.sourceRows,
      cleanRows: qs.cleanRows,
      retentionPct: qs.retentionPct,
      columnCount: dataset.rawHeaders.length || mappedRequiredFields.length + mappedOptionalFields.length,
      missingCustomerRows: qs.missingCustomerRows,
      missingInvoiceRows: qs.missingInvoiceRows,
      invalidDateRows: qs.invalidDateRows,
      invalidNumericRows: qs.invalidNumericRows,
      zeroQtyOrBadPriceRows: qs.zeroQtyOrBadPriceRows,
      duplicatesRemoved: qs.duplicatesRemoved,
      returnRows: qs.returnRows,
      cancelledInvoiceRows: qs.cancelledInvoiceRows,
      dateMin: analytics.minDate || qs.dateMin,
      dateMax: analytics.maxDate || qs.dateMax,
      spanDays,
      mappedRequiredFields,
      missingRequiredFields,
      mappedOptionalFields,
      unmappedOptionalFields,
      outliers,
      warnings: qs.warnings,
    },
    sectionBPerformance: {
      netRevenueFormatted: formatMoney(analytics.kpis.totalNetRevenue, sym, 0, code),
      grossSalesFormatted: formatMoney(analytics.kpis.grossSalesRevenue, sym, 0, code),
      refundAmountFormatted: formatMoney(analytics.kpis.refundAmount, sym, 0, code),
      discountsFormatted: formatMoney(analytics.kpis.totalDiscounts, sym, 0, code),
      completedOrders: analytics.kpis.totalCompletedOrders,
      activeBuyers: analytics.kpis.completedOrderCustomers,
      aovFormatted: formatMoney(analytics.kpis.aov, sym, 2, code),
      repeatRatePct: analytics.kpis.repeatRatePct,
      avgCustomerSpendFormatted: formatMoney(analytics.kpis.avgCustomerSpend, sym, 0, code),
      paretoTop20Pct: analytics.paretoTop20Pct,
      topProductSummary: topProd
        ? `${topProd.description} (${formatMoney(topProd.netRevenue, sym, 0, code)}, ${topProd.returnRatePct.toFixed(2)}% returns)`
        : 'Product SKU column unmapped',
      topRegionSummary: topLoc
        ? `${topLoc.location} (${formatMoney(topLoc.netRevenue, sym, 0, code)}, ${topLoc.sharePct}% share)`
        : 'Region/City column unmapped',
      topCategorySummary: topCat
        ? `${topCat.category} (${formatMoney(topCat.netRevenue, sym, 0, code)}, ${topCat.sharePct}% share)`
        : 'Category column unmapped',
    },
    sectionCProblems: problems,
    sectionDRootCause: {
      verifiedFacts,
      aiHypotheses,
    },
    sectionESolutions,
    sectionFPredictive,
    sectionGActionPlan,
  };
}
