import {
  CampaignSimulationResult,
  PredictiveAnalyticsResult,
  SegmentDefinition,
} from './sampleData';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  formatMoney,
} from './universalEngine';

export interface ActiveDashboardFilters {
  selectedLocation: string;
  monthWindow: 'all' | 'recent6' | 'recent3';
}

export interface AiAnalystFinding {
  id: string;
  areaNumber: number;
  areaTitle: string;
  whatHappened: string;
  verifiedDataFacts: string[];
  aiInterpretation: string;
  affectedEntities: string[];
  recommendedActions: string[];
}

export interface ChatTurnMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: 'gemini' | 'fallback' | 'local-pii-safe';
  periodLabel: string;
  filterLabel: string;
}

export interface MarketingStrategyRecommendation {
  segmentName: string;
  eligibilityCheck: {
    eligibleBuyers: number;
    returnOnlyExcluded: number;
    avgRecencyDays: number;
    avgOrders: number;
    budgetHeadroomLabel: string;
    marginGuardrailNote: string;
    readyStatus: 'Eligible' | 'Caution';
  };
  channelMix: string;
  offerDesign: string;
  timingCadence: string;
  rationale: string;
  actionPlan: string[];
}

export function describeFilterScope(
  analytics: ComputedDatasetAnalytics,
  filters?: ActiveDashboardFilters
): { periodLabel: string; filterLabel: string; filteredMonthsCount: number } {
  const allMonths = analytics.monthlyRevenue;
  const monthWindow = filters?.monthWindow ?? 'all';
  const loc = filters?.selectedLocation ?? 'All Locations';
  const visible =
    monthWindow === 'recent6'
      ? allMonths.slice(-6)
      : monthWindow === 'recent3'
      ? allMonths.slice(-3)
      : allMonths;

  const startM = visible[0]?.month ?? analytics.minDate;
  const endM = visible[visible.length - 1]?.month ?? analytics.maxDate;
  const periodLabel =
    visible.length > 0
      ? `${startM} to ${endM} (${visible.length} mo)`
      : `${analytics.minDate || 'N/A'} to ${analytics.maxDate || 'N/A'}`;
  const filterLabel = `Location: ${loc} · Window: ${
    monthWindow === 'all' ? 'All Months' : monthWindow === 'recent6' ? 'Last 6M' : 'Last 3M'
  }`;
  return { periodLabel, filterLabel, filteredMonthsCount: visible.length };
}

export function buildNineAreaAnalystFindings(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult,
  filters?: ActiveDashboardFilters
): AiAnalystFinding[] {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const loc = filters?.selectedLocation ?? 'All Locations';
  const monthWindow = filters?.monthWindow ?? 'all';
  const allMonths = analytics.monthlyRevenue;
  const visibleMonths =
    monthWindow === 'recent6'
      ? allMonths.slice(-6)
      : monthWindow === 'recent3'
      ? allMonths.slice(-3)
      : allMonths;

  const scopeRevenue = visibleMonths.reduce((acc, m) => {
    const val = loc === 'All Locations' ? m.netRevenue : (m.countrySplit[loc] ?? 0);
    return acc + val;
  }, 0);
  const effectiveRevenue =
    visibleMonths.length > 0 ? scopeRevenue : analytics.kpis.totalNetRevenue;

  const firstMonth = visibleMonths[0];
  const latestMonth = visibleMonths[visibleMonths.length - 1];
  const peakMonth = visibleMonths.reduce(
    (best, m) => {
      const v = loc === 'All Locations' ? m.netRevenue : (m.countrySplit[loc] ?? 0);
      return v > best.val ? { month: m.month, val: v } : best;
    },
    { month: 'N/A', val: 0 }
  );

  const pc = analytics.periodComparison;
  const topSeg = [...analytics.segments]
    .filter((s) => s.customers > 0)
    .sort((a, b) => b.totalRevenue - a.totalRevenue)[0];
  const secondSeg = [...analytics.segments]
    .filter((s) => s.customers > 0 && s.key !== topSeg?.key)
    .sort((a, b) => b.totalRevenue - a.totalRevenue)[0];

  const riskCustomers = analytics.customers.filter(
    (c) => c.segmentKey === 'at_risk' || c.segmentKey === 'cannot_lose_them'
  );
  const riskRevenue = riskCustomers.reduce((s, c) => s + c.monetary, 0);
  const topWhaleCustomers = [...analytics.customers]
    .filter((c) => loc === 'All Locations' || c.country === loc)
    .sort((a, b) => b.monetary - a.monetary);
  const decliningHighValue = topWhaleCustomers.filter(
    (c) =>
      c.monetary >= (analytics.kpis.avgCustomerSpend || 0) &&
      (c.segmentKey === 'cannot_lose_them' || c.segmentKey === 'at_risk' || c.recency >= 60)
  );

  const visibleProducts = (
    loc === 'All Locations'
      ? analytics.products
      : analytics.products.filter((p) => p.country === loc)
  );
  const activeProducts = visibleProducts.length > 0 ? visibleProducts : analytics.products;
  const topProd = activeProducts[0];
  const highReturnProd = [...activeProducts]
    .filter((p) => p.grossRevenue > 0)
    .sort((a, b) => b.returnRatePct - a.returnRatePct)[0];

  const topLoc = analytics.locations[0];
  const topState = analytics.indianStates[0];
  const topCity = analytics.indianCities[0];
  const topCat = analytics.categories[0];

  const highChurnScored = predictive.scoredCustomers.filter((c) => c.riskBand === 'High');
  const overdueRows = predictive.nextPurchaseRows.filter((r) => r.status === 'Overdue');
  const firstCohort = analytics.cohorts[0];
  const m1Rates = analytics.cohorts
    .map((c) => c.rates[1])
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const avgM1Retention =
    m1Rates.length > 0 ? m1Rates.reduce((a, b) => a + b, 0) / m1Rates.length : null;

  const originTag = dataset.isSyntheticDemo
    ? SYNTHETIC_DEMO_NOTICE
    : dataset.isDemo
    ? 'Demo Dataset'
    : 'Uploaded Dataset';

  return [
    {
      id: 'area-1-revenue-growth',
      areaNumber: 1,
      areaTitle: '1. Revenue & Growth Momentum',
      whatHappened: pc.available
        ? `Net revenue shifted ${
            pc.revenueDeltaPct !== null ? `${pc.revenueDeltaPct >= 0 ? '+' : ''}${pc.revenueDeltaPct.toFixed(1)}%` : 'steadily'
          } in ${pc.currentLabel} vs ${pc.previousLabel} across ${loc}.`
        : `${originTag} generated ${formatMoney(effectiveRevenue, sym, 0, code)} across the selected window (${loc}).`,
      verifiedDataFacts: [
        `Net Revenue in active scope (${loc}): ${formatMoney(effectiveRevenue, sym, 0, code)} (Dataset total: ${formatMoney(analytics.kpis.totalNetRevenue, sym, 0, code)}).`,
        `Peak monthly revenue: ${peakMonth.month} (${formatMoney(peakMonth.val, sym, 0, code)}); Latest month: ${latestMonth ? `${latestMonth.month} (${formatMoney(loc === 'All Locations' ? latestMonth.netRevenue : latestMonth.countrySplit[loc] ?? 0, sym, 0, code)})` : 'N/A'}.`,
        pc.available
          ? `Latest vs prior period (${pc.currentLabel} vs ${pc.previousLabel}): Revenue ${pc.revenueDeltaPct !== null ? `${pc.revenueDeltaPct >= 0 ? '+' : ''}${pc.revenueDeltaPct.toFixed(1)}%` : 'N/A'}, Orders ${pc.ordersDeltaPct !== null ? `${pc.ordersDeltaPct >= 0 ? '+' : ''}${pc.ordersDeltaPct.toFixed(1)}%` : 'N/A'}, AOV ${formatMoney(pc.currentAov, sym, 2, code)}.`
          : `Average Order Value stands at ${formatMoney(analytics.kpis.aov, sym, 2, code)} across ${analytics.kpis.totalCompletedOrders.toLocaleString()} completed orders.`,
      ],
      aiInterpretation:
        pc.available && pc.revenueDeltaPct !== null && pc.revenueDeltaPct < 0
          ? 'Recent sales momentum cooled compared to the prior period, creating an immediate revenue gap unless repeat order cadence or average basket value recovers.'
          : 'Revenue demand remains resilient across active months, with clear seasonal waves that can guide inventory stocking and promotional timing.',
      affectedEntities: [
        `Scope: ${loc} (${firstMonth?.month ?? analytics.minDate} to ${latestMonth?.month ?? analytics.maxDate})`,
        `Gross sales ${formatMoney(analytics.kpis.grossSalesRevenue, sym, 0, code)} · Refunds ${formatMoney(analytics.kpis.refundAmount, sym, 0, code)}`,
      ],
      recommendedActions: [
        'Align promotional spend ahead of historically strong months and add basket thresholds (free shipping or bundle savings) to protect AOV.',
        'Investigate negative month-over-month dips by splitting order volume changes from average order value changes.',
      ],
    },
    {
      id: 'area-2-acquisition-retention',
      areaNumber: 2,
      areaTitle: '2. Customer Acquisition & Repeat Retention',
      whatHappened: `${analytics.repeatStats.repeatBuyers.toLocaleString()} repeat buyers (${analytics.kpis.repeatRatePct.toFixed(1)}%) anchor the base alongside ${analytics.repeatStats.oneTimeBuyers.toLocaleString()} one-time purchasers.`,
      verifiedDataFacts: [
        `Completed-order buyers: ${analytics.kpis.completedOrderCustomers.toLocaleString()} (${analytics.kpis.returnOnlyCustomers.toLocaleString()} return-only accounts excluded from active buyers).`,
        `Repeat purchase rate: ${analytics.kpis.repeatRatePct.toFixed(1)}% · One-time buyers awaiting 2nd order: ${analytics.repeatStats.oneTimeBuyers.toLocaleString()}.`,
        `Median inter-order interval: ${analytics.repeatStats.medianGapDays !== null ? `${analytics.repeatStats.medianGapDays.toFixed(1)} days` : 'Single-order only'}${avgM1Retention !== null ? ` · Avg Cohort Month+1 retention: ${avgM1Retention.toFixed(1)}%` : ''}.`,
      ],
      aiInterpretation:
        analytics.kpis.repeatRatePct >= 45
          ? 'Strong repeat habit lowers customer acquisition pressure, making timely second-order conversion on recent single-order buyers the highest-leverage growth lever.'
          : 'A large share of one-time shoppers have not yet formed a repeat buying habit, causing acquisition spend to leak after the first checkout.',
      affectedEntities: [
        `One-time buyers: ${analytics.repeatStats.oneTimeBuyers.toLocaleString()}`,
        firstCohort ? `Earliest cohort (${firstCohort.cohort}): ${firstCohort.size.toLocaleString()} initial buyers` : 'Single-period cohort',
      ],
      recommendedActions: [
        `Trigger an automated second-order replenishment campaign within ${analytics.repeatStats.medianGapDays ? `${Math.round(analytics.repeatStats.medianGapDays)} days` : '30 days'} of first purchase.`,
        'Enroll New Customers and Promising Customers into structured onboarding touchpoints.',
      ],
    },
    {
      id: 'area-3-segment-performance',
      areaNumber: 3,
      areaTitle: '3. 11-Segment Lifecycle Performance',
      whatHappened: topSeg
        ? `${topSeg.name} leads revenue contribution at ${topSeg.revenueSharePct.toFixed(1)}% (${formatMoney(topSeg.totalRevenue, sym, 0, code)}), followed by ${secondSeg?.name ?? 'secondary tiers'}.`
        : '11 priority-ordered RFM segments computed across active buyers.',
      verifiedDataFacts: [
        topSeg
          ? `Top segment: ${topSeg.name} — ${topSeg.customers.toLocaleString()} customers (${topSeg.sharePct.toFixed(1)}% of base) contributing ${formatMoney(topSeg.totalRevenue, sym, 0, code)} (${topSeg.revenueSharePct.toFixed(1)}% revenue share).`
          : 'No active segment records.',
        secondSeg
          ? `Runner-up segment: ${secondSeg.name} — ${secondSeg.customers.toLocaleString()} buyers (${secondSeg.revenueSharePct.toFixed(1)}% revenue share).`
          : 'Single active segment populated.',
        `Priority win-back segments (At Risk + Cannot Lose Them): ${riskCustomers.length.toLocaleString()} customers with ${formatMoney(riskRevenue, sym, 0, code)} in historical spend.`,
      ],
      aiInterpretation:
        'Value concentration across RFM tiers confirms that blanket storewide discounting over-subsidizes Champions while failing to rescue high-spend lapsed accounts.',
      affectedEntities: [
        topSeg ? `${topSeg.name} (${topSeg.customers.toLocaleString()})` : 'Top Tier',
        `At Risk + Cannot Lose Them (${riskCustomers.length.toLocaleString()})`,
      ],
      recommendedActions: [
        'Reserve margin-safe loyalty perks (early access, VIP support) for Champions and Loyal Customers instead of steep price cuts.',
        'Route targeted win-back offers specifically to Cannot Lose Them and At Risk buyers.',
      ],
    },
    {
      id: 'area-4-high-value-declining',
      areaNumber: 4,
      areaTitle: '4. High-Value & Declining Accounts',
      whatHappened: `${decliningHighValue.length.toLocaleString()} above-average spenders in scope (${loc}) show elevated recency (>=60 days) or lapsed segment signals.`,
      verifiedDataFacts: [
        `Average customer net spend: ${formatMoney(analytics.kpis.avgCustomerSpend, sym, 0, code)}; top buyer in scope spent ${topWhaleCustomers[0] ? formatMoney(topWhaleCustomers[0].monetary, sym, 0, code) : 'N/A'}.`,
        `Declining high-value accounts (monetary >= average & recency >= 60d or At Risk / Cannot Lose): ${decliningHighValue.length.toLocaleString()}.`,
        `Historical spend tied to declining high-value buyers: ${formatMoney(decliningHighValue.reduce((s, c) => s + c.monetary, 0), sym, 0, code)}.`,
      ],
      aiInterpretation:
        'High-spending repeat customers rarely churn overnight; rising inter-order gaps signal an active risk of competitor switching before full dormancy sets in.',
      affectedEntities: [
        `Cannot Lose Them tier (${analytics.segments.find((s) => s.key === 'cannot_lose_them')?.customers ?? 0} buyers)`,
        `Top-decile spenders in ${loc}`,
      ],
      recommendedActions: [
        'Inspect declining VIP accounts locally in Customer 360° (kept on-device) to tailor category-specific outreach.',
        'Prioritize personal concierge or tiered basket-bonus vouchers for Cannot Lose Them accounts.',
      ],
    },
    {
      id: 'area-5-product-returns',
      areaNumber: 5,
      areaTitle: '5. Product Performance & Returns Impact',
      whatHappened: analytics.hasProductCode && topProd
        ? `${topProd.description} leads SKU net revenue (${formatMoney(topProd.netRevenue, sym, 0, code)}), while total refunds reduced gross revenue by ${formatMoney(analytics.kpis.refundAmount, sym, 0, code)}.`
        : `Refunds totaled ${formatMoney(analytics.kpis.refundAmount, sym, 0, code)}; product SKU columns were not mapped for item-level ranking.`,
      verifiedDataFacts: [
        analytics.hasProductCode && topProd
          ? `Top SKU: ${topProd.description} (${topProd.code}) — ${formatMoney(topProd.netRevenue, sym, 0, code)} net across ${topProd.netUnits.toLocaleString()} net units (return rate ${topProd.returnRatePct.toFixed(2)}%).`
          : 'StockCode / Description columns not available or unmapped in active dataset.',
        highReturnProd && highReturnProd.returnRatePct > 0
          ? `Highest return-rate product: ${highReturnProd.description} at ${highReturnProd.returnRatePct.toFixed(2)}% (${formatMoney(highReturnProd.refundValue, sym, 0, code)} refunded).`
          : `Overall dataset refunds/returns: ${formatMoney(analytics.kpis.refundAmount, sym, 0, code)}.`,
        topCat
          ? `Leading Category: ${topCat.category} (${formatMoney(topCat.netRevenue, sym, 0, code)}, ${topCat.sharePct}% share).`
          : 'Category column unmapped — category mix unavailable.',
      ],
      aiInterpretation:
        'Separating gross sales from refund deductions ensures high-return items do not appear artificially profitable and highlights catalog quality or sizing friction.',
      affectedEntities: [
        topProd ? `${topProd.description} (${topProd.code})` : 'Dataset SKUs',
        highReturnProd && highReturnProd.returnRatePct > 0 ? `Return Watch: ${highReturnProd.description}` : 'Catalog Returns',
      ],
      recommendedActions: [
        'Bundle top hero SKUs with complementary mid-tier items to grow order value without hurting gross margin.',
        'Audit high-return products for sizing descriptions, packaging damage, or fulfillment delays.',
      ],
    },
    {
      id: 'area-6-regional-performance',
      areaNumber: 6,
      areaTitle: '6. Regional, State & City Footprint',
      whatHappened: analytics.hasLocation && topLoc
        ? `${topLoc.location} leads geographic performance with ${formatMoney(topLoc.netRevenue, sym, 0, code)} (${topLoc.sharePct}% share).`
        : 'Geographic location columns are not populated in the active dataset.',
      verifiedDataFacts: [
        topLoc
          ? `Top Market/Location: ${topLoc.location} — ${formatMoney(topLoc.netRevenue, sym, 0, code)} (${topLoc.sharePct}% share, ${topLoc.customers.toLocaleString()} customers).`
          : 'No Country/Location column mapped.',
        analytics.indiaMapAvailable && topState
          ? `Leading Indian State: ${topState.state} (${formatMoney(topState.netRevenue, sym, 0, code)}, ${topState.sharePct}% share)${topCity ? ` · Top City: ${topCity.city}` : ''}.`
          : `India State/City geo map: ${analytics.indiaMapReason || 'Unavailable for non-India or unmapped datasets.'}`,
        `Total distinct markets tracked: ${analytics.locations.length.toLocaleString()}.`,
      ],
      aiInterpretation:
        'Regional revenue concentration reveals where fulfillment density and local demand are proven versus markets with small customer bases ready for expansion.',
      affectedEntities: [
        topLoc ? `${topLoc.location} (${topLoc.sharePct}%)` : 'Primary Market',
        topState ? `${topState.state}${topCity ? ` / ${topCity.city}` : ''}` : 'Regional Markets',
      ],
      recommendedActions: [
        'Protect inventory availability and fast dispatch SLAs in top-share cities/states.',
        'Run localized delivery-perk tests in mid-tier markets with strong AOV but fewer active buyers.',
      ],
    },
    {
      id: 'area-7-pareto-concentration',
      areaNumber: 7,
      areaTitle: '7. Pareto 80/20 Revenue Concentration',
      whatHappened: `The top 20% of customers contribute ${analytics.paretoTop20Pct.toFixed(1)}% of net revenue, with ${analytics.customersFor80Pct.toLocaleString()} buyers (${analytics.customersFor80SharePct.toFixed(1)}%) accounting for 80% of sales.`,
      verifiedDataFacts: [
        `Top 20% buyer revenue share: ${analytics.paretoTop20Pct.toFixed(1)}%.`,
        `Customers required to reach 80% of net revenue: ${analytics.customersFor80Pct.toLocaleString()} (${analytics.customersFor80SharePct.toFixed(1)}% of active buyer base).`,
        `Dataset buyer average spend: ${formatMoney(analytics.kpis.avgCustomerSpend, sym, 0, code)}.`,
      ],
      aiInterpretation:
        analytics.paretoTop20Pct >= 55
          ? 'High revenue concentration increases vulnerability if even a modest cohort of top-decile buyers slows down or switches brands.'
          : 'Revenue is distributed fairly evenly across the base, offering room to cultivate a higher-margin VIP loyalty tier.',
      affectedEntities: [
        `Top ${analytics.customersFor80Pct.toLocaleString()} revenue-driving accounts`,
        'Potential Loyalists ready to graduate upward',
      ],
      recommendedActions: [
        'Assign dedicated retention monitoring to the top 20% customer tier so recency drift triggers proactive outreach.',
        'Upgrade Potential Loyalists through multi-buy incentives to broaden the core VIP base.',
      ],
    },
    {
      id: 'area-8-churn-reorder-cadence',
      areaNumber: 8,
      areaTitle: '8. Churn Risk & Reorder Cadence Alerts',
      whatHappened: predictive.ready
        ? `Chronological holdout (${predictive.primaryModelName}, ROC-AUC ${predictive.models[0]?.rocAuc.toFixed(3) ?? 'N/A'}) flags ${highChurnScored.length.toLocaleString()} High-probability churn accounts and ${overdueRows.length.toLocaleString()} overdue repeat buyers.`
        : `Chronological churn ML model is currently unavailable (${predictive.reason ?? 'insufficient history'}); inactivity rules show ${analytics.inactivityBuckets.filter((b) => b.bucket.startsWith('91') || b.bucket.startsWith('181')).reduce((s, b) => s + b.customers, 0).toLocaleString()} accounts inactive 91+ days.`,
      verifiedDataFacts: [
        predictive.ready
          ? `Holdout cutoff ${predictive.cutoffDate} (${predictive.windowDays}-day split): observed non-return rate ${predictive.churnRatePct.toFixed(1)}%, High risk (>=65%) accounts: ${highChurnScored.length.toLocaleString()}.`
          : `Predictive ML Status: ${predictive.reason ?? 'Insufficient history span/class balance.'}`,
        `Overdue repeat buyers (past personal reorder gap): ${overdueRows.length.toLocaleString()}.`,
        `91+ day inactive buyers across dataset: ${analytics.inactivityBuckets.filter((b) => b.bucket.startsWith('91') || b.bucket.startsWith('181')).reduce((s, b) => s + b.customers, 0).toLocaleString()} accounts.`,
      ],
      aiInterpretation:
        'Combining validated holdout churn probability with each buyer’s personal inter-order interval surfaces quiet defection weeks earlier than fixed calendar cutoffs.',
      affectedEntities: [
        `High-risk ML cohort (${highChurnScored.length.toLocaleString()})`,
        `Overdue repeat buyers (${overdueRows.length.toLocaleString()})`,
      ],
      recommendedActions: [
        'Target Overdue and High-probability churn accounts first in Retention & Marketing with time-bound win-back offers.',
        'Avoid broad discounts for Low-risk (<35%) active accounts.',
      ],
    },
    {
      id: 'area-9-cross-sell-opportunities',
      areaNumber: 9,
      areaTitle: '9. Revenue Expansion & Cross-Sell Opportunities',
      whatHappened: `${analytics.segments.find((s) => s.key === 'potential_loyalists')?.customers.toLocaleString() ?? '0'} Potential Loyalists and ${analytics.repeatStats.oneTimeBuyers.toLocaleString()} one-time buyers offer the largest incremental growth pool.`,
      verifiedDataFacts: [
        `Potential Loyalists + Loyal Customers count: ${(
          (analytics.segments.find((s) => s.key === 'potential_loyalists')?.customers ?? 0) +
          (analytics.segments.find((s) => s.key === 'loyal_customers')?.customers ?? 0)
        ).toLocaleString()} buyers.`,
        predictive.productDemandForecast?.ready
          ? `Product Demand Forecast active for top ${predictive.productDemandForecast.rows.length} SKUs (Growing SKUs: ${predictive.productDemandForecast.rows.filter((r) => r.trendDirection === 'Growing').length}).`
          : `Product Demand Forecast: ${predictive.productDemandForecast?.reason ?? 'Requires >= 4 monthly periods + SKU column.'}`,
        analytics.hasPaymentMethod && analytics.paymentMethods[0]
          ? `Leading payment tender: ${analytics.paymentMethods[0].paymentMethod} (${analytics.paymentMethods[0].sharePct}% share, AOV ${formatMoney(analytics.paymentMethods[0].aov, sym, 0, code)}).`
          : 'Payment method column unmapped — tender-level offer optimization unavailable.',
      ],
      aiInterpretation:
        'Lifting second-order conversion and cross-category basket attachment among active buyers produces faster, cheaper incremental revenue than cold acquisition.',
      affectedEntities: [
        `Potential Loyalists (${analytics.segments.find((s) => s.key === 'potential_loyalists')?.customers ?? 0})`,
        analytics.paymentMethods[0] ? `${analytics.paymentMethods[0].paymentMethod} shoppers` : 'Multi-order cohorts',
      ],
      recommendedActions: [
        'Cross-sell complementary categories to Potential Loyalists and pair growing SKUs in curated bundle promotions.',
        'Simulate discount depth vs budget cap in Retention & Marketing before launching campaigns.',
      ],
    },
  ];
}

export function answerAskBusinessAiQuestion(params: {
  question: string;
  history?: ChatTurnMessage[];
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  predictive: PredictiveAnalyticsResult;
  filters?: ActiveDashboardFilters;
}): { answer: string; isLocalCustomerLookup: boolean; missingColumns: string[] } {
  const { question, history = [], dataset, analytics, predictive, filters } = params;
  const qLower = question.toLowerCase();
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const { periodLabel, filterLabel } = describeFilterScope(analytics, filters);

  const missingColumns: string[] = [];
  if (!analytics.hasCategory && /categor|department/.test(qLower)) {
    missingColumns.push('Category');
  }
  if (!analytics.hasPaymentMethod && /payment|upi|card|cash|cod|tender/.test(qLower)) {
    missingColumns.push('PaymentMethod');
  }
  if (!analytics.hasProductCode && /product|sku|item|merchandise|demand/.test(qLower)) {
    missingColumns.push('StockCode / Description');
  }
  if (!analytics.hasLocation && /city|state|country|region|geo|location/.test(qLower)) {
    missingColumns.push('Location (Country / State / City)');
  } else if (!analytics.indiaMapAvailable && /state|city|india/.test(qLower)) {
    missingColumns.push('Indian State / City columns');
  }

  // Local on-device lookup if user mentions a specific CustomerID present in dataset
  const matchedCustomer = analytics.customers.find((c) => {
    const idLower = c.customerId.toLowerCase();
    return idLower.length >= 2 && qLower.includes(idLower);
  });

  if (matchedCustomer) {
    const mlMatch = predictive.scoredCustomers.find(
      (s) => s.customerId === matchedCustomer.customerId
    );
    const nextMatch = predictive.nextPurchaseRows.find(
      (n) => n.customerId === matchedCustomer.customerId
    );
    const lines = [
      `[Local On-Device Lookup — Customer ID never sent to external AI]`,
      `Data Period: ${periodLabel} · ${filterLabel}`,
      ``,
      `Verified Data Facts (${matchedCustomer.customerId}):`,
      `• Segment: ${matchedCustomer.segmentName} (RFM Code ${matchedCustomer.rfmCode}, Combined Score ${matchedCustomer.rfmScore}/15).`,
      `• Purchase History: ${matchedCustomer.frequency} completed orders totaling ${formatMoney(matchedCustomer.monetary, sym, 0, code)} net (Recency ${matchedCustomer.recency} days, last order ${matchedCustomer.lastPurchase}).`,
      `• Location & Preferences: ${matchedCustomer.city ? `${matchedCustomer.city}, ` : ''}${matchedCustomer.state ?? matchedCustomer.country}${matchedCustomer.topCategory ? ` · Top Category: ${matchedCustomer.topCategory}` : ''}${matchedCustomer.preferredPayment ? ` · Preferred Payment: ${matchedCustomer.preferredPayment}` : ''}.`,
      mlMatch
        ? `• Holdout Churn Model Score: ${mlMatch.churnProbabilityPct.toFixed(1)}% (${mlMatch.riskBand} band)${nextMatch ? ` · Reorder status: ${nextMatch.status} (${nextMatch.expectedWindow})` : ''}.`
        : `• Churn Risk Band: ${matchedCustomer.churnRisk}.`,
      ``,
      `Recommended Actions:`,
      `• ${matchedCustomer.recommendedAction ?? 'Engage with segment-aligned loyalty or reactivation outreach.'}`,
      `• Open Customer 360° and search "${matchedCustomer.customerId}" to inspect full order lines and SKU affinity.`,
    ];
    return {
      answer: lines.join('\n'),
      isLocalCustomerLookup: true,
      missingColumns,
    };
  }

  const findings = buildNineAreaAnalystFindings(dataset, analytics, predictive, filters);
  const scoredAreas = findings
    .map((f) => {
      let score = 0;
      if (/revenue|sales|growth|trend|month|aov/.test(qLower) && f.areaNumber === 1) score += 3;
      if (/repeat|new|acqui|cohort|retention|one-time/.test(qLower) && f.areaNumber === 2) score += 3;
      if (/segment|champion|loyal|rfm|tier/.test(qLower) && f.areaNumber === 3) score += 3;
      if (/high-value|vip|whale|declin|spend/.test(qLower) && f.areaNumber === 4) score += 3;
      if (/product|sku|return|refund|categor/.test(qLower) && f.areaNumber === 5) score += 3;
      if (/region|state|city|country|market|location|geo/.test(qLower) && f.areaNumber === 6) score += 3;
      if (/pareto|80\/20|concentrat/.test(qLower) && f.areaNumber === 7) score += 3;
      if (/churn|risk|inactive|dormant|overdue|reorder|predict/.test(qLower) && f.areaNumber === 8) score += 3;
      if (/opportunit|cross-sell|forecast|demand|recommend|next|action/.test(qLower) && f.areaNumber === 9) score += 3;
      return { f, score };
    })
    .sort((a, b) => b.score - a.score);

  const selected =
    scoredAreas[0].score > 0
      ? scoredAreas.filter((x) => x.score > 0).slice(0, 2).map((x) => x.f)
      : [findings[0], findings[2], findings[7]];

  const priorTopicNote =
    history.length > 0 && /more|next|why|detail|action|recommend|above|that/.test(qLower)
      ? `Following up on your previous question (${history[history.length - 1]?.content.slice(0, 60)}...):`
      : null;

  const lines: string[] = [
    `Data Period: ${periodLabel} · ${filterLabel}`,
  ];
  if (priorTopicNote) lines.push(priorTopicNote);

  if (missingColumns.length > 0) {
    lines.push(
      `Missing / Unmapped Columns Note: ${missingColumns.join(', ')} not present or unmapped in ${dataset.filename}; metrics below reflect available mapped fields only.`
    );
  }

  lines.push('', 'Verified Data Facts:');
  for (const area of selected) {
    for (const fact of area.verifiedDataFacts.slice(0, 2)) {
      lines.push(`• [${area.areaTitle}] ${fact}`);
    }
  }

  lines.push('', 'AI Interpretation & Recommended Actions:');
  for (const area of selected) {
    lines.push(`• Interpretation (${area.areaTitle}): ${area.aiInterpretation}`);
    lines.push(`• Action: ${area.recommendedActions[0]}`);
  }

  return {
    answer: lines.join('\n'),
    isLocalCustomerLookup: false,
    missingColumns,
  };
}

export function buildMarketingStrategyRecommendation(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  targetSegment: SegmentDefinition,
  simulation: CampaignSimulationResult,
  params: { discountPct: number; budgetCap: number }
): MarketingStrategyRecommendation {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const segCustomers = analytics.customers.filter((c) => c.segmentKey === targetSegment.key);
  const eligibleBuyers = segCustomers.length || targetSegment.customers;
  const expectedCost = simulation.totalCost ?? simulation.discountCost + simulation.campaignFixedCost;
  const headroom = params.budgetCap - expectedCost;

  let channelMix = 'WhatsApp + Email Lifecycle Sequence';
  let offerDesign = `${params.discountPct}% targeted incentive with minimum basket guardrail`;
  let timingCadence = 'Launch within 7 days; 1 follow-up reminder at +5 days';

  if (targetSegment.key === 'champions' || targetSegment.key === 'loyal_customers') {
    channelMix = 'VIP App / Email Early Access + Referral Concierge';
    offerDesign =
      params.discountPct > 10
        ? `Consider shifting from ${params.discountPct}% price cut to early-access perks or bonus points to protect VIP margin`
        : 'Priority stock access + complimentary express shipping above median AOV';
    timingCadence = 'Monthly VIP drop timed before historical peak buying weeks';
  } else if (targetSegment.key === 'cannot_lose_them' || targetSegment.key === 'at_risk') {
    channelMix = 'Direct Personal Outreach + Time-Limited SMS/WhatsApp Voucher';
    offerDesign = `${params.discountPct}% win-back voucher valid 10 days on top affinity category`;
    timingCadence = 'Immediate outreach (48h) with single midpoint reminder at Day 5';
  } else if (targetSegment.key === 'new_customers' || targetSegment.key === 'promising_customers') {
    channelMix = 'Automated Post-Purchase Email + SMS Onboarding';
    offerDesign = `Second-order milestone perk (${params.discountPct}% off baskets above ${formatMoney(analytics.kpis.aov, sym, 0, code)})`;
    timingCadence = `Trigger around ${analytics.repeatStats.medianGapDays ? Math.round(analytics.repeatStats.medianGapDays) : 21} days post first purchase`;
  }

  const marginGuardrailNote =
    params.discountPct > 20
      ? `Caution: ${params.discountPct}% discount erodes unit margin; enforce a minimum order threshold near ${formatMoney(analytics.kpis.aov * 1.1, sym, 0, code)}.`
      : `Margin guardrail healthy: ${params.discountPct}% discount keeps expected net profit positive (${formatMoney(simulation.netIncrementalProfit, sym, 0, code)}).`;

  const readyStatus: 'Eligible' | 'Caution' =
    eligibleBuyers > 0 && headroom >= 0 && params.discountPct <= 25 ? 'Eligible' : 'Caution';

  return {
    segmentName: targetSegment.name,
    eligibilityCheck: {
      eligibleBuyers,
      returnOnlyExcluded: analytics.kpis.returnOnlyCustomers,
      avgRecencyDays: targetSegment.avgRecency,
      avgOrders: targetSegment.avgFrequency,
      budgetHeadroomLabel:
        headroom >= 0
          ? `Within budget (+${formatMoney(headroom, sym, 0, code)} headroom)`
          : `Over budget (${formatMoney(headroom, sym, 0, code)})`,
      marginGuardrailNote,
      readyStatus,
    },
    channelMix,
    offerDesign,
    timingCadence,
    rationale: `${targetSegment.name} includes ${eligibleBuyers.toLocaleString()} verified active buyers averaging ${targetSegment.avgFrequency.toFixed(1)} orders and ${targetSegment.avgRecency.toFixed(0)} days recency (${formatMoney(targetSegment.totalRevenue, sym, 0, code)} historical spend).`,
    actionPlan: [
      `Confirm ${eligibleBuyers.toLocaleString()} active ${targetSegment.name} buyers (excluding ${analytics.kpis.returnOnlyCustomers.toLocaleString()} return-only accounts).`,
      `Deploy ${channelMix} featuring ${offerDesign}.`,
      `Track actual redemption rate against the simulated Expected ${(
        simulation.scenarios?.find((s) => s.scenario === 'Expected')?.responseRatePct ??
        (simulation.targetedCustomers > 0
          ? (simulation.expectedResponders / simulation.targetedCustomers) * 100
          : 0)
      ).toFixed(1)}% baseline before scaling spend.`,
    ],
  };
}
