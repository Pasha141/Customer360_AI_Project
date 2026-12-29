export type PageId =
  | 'dashboard'
  | 'data-management'
  | 'rfm-analysis'
  | 'segmentation'
  | 'customer-analytics'
  | 'predictive-analytics'
  | 'retention-marketing'
  | 'reports-settings'
  | 'account-admin';

export type ScoringMethod = 'percentile' | 'quantile';

export type RetentionPriority = 'Critical' | 'High' | 'Growth' | 'Nurture' | 'Monitor';

export interface SegmentDefinition {
  priority: number;
  key: string;
  name: string;
  rule: string;
  retentionPriority?: RetentionPriority;
  businessMeaning?: string;
  customers: number;
  sharePct: number;
  avgRecency: number;
  avgFrequency: number;
  avgMonetary: number;
  totalRevenue: number;
  revenueSharePct: number;
  avgRScore: number;
  avgFScore: number;
  avgMScore: number;
  color: string;
  characteristics: string;
  recommendedAction: string;
}

export interface SampleCustomer {
  customerId: string;
  country: string;
  city?: string;
  state?: string;
  recency: number;
  frequency: number;
  monetary: number;
  aov?: number;
  estimatedHistoricalClv?: number;
  rScore: number;
  fScore: number;
  mScore: number;
  rfmScore: number;
  rfmCode: string;
  segmentKey: string;
  segmentName: string;
  firstPurchase?: string;
  lastPurchase: string;
  avgGapDays: number | null;
  estimatedFutureClv12m?: number;
  topCategory?: string;
  preferredPayment?: string;
  churnRisk: 'Low Risk' | 'Medium Risk' | 'High Risk' | 'Churned / Lost';
  recommendedAction?: string;
  cluster: number;
  topProducts: { code: string; description: string; units: number; spend: number }[];
  recentOrders: { invoiceNo: string; date: string; items: number; total: number }[];
}

export interface MonthlyRevenuePoint {
  month: string;
  netRevenue: number;
  orders: number;
  activeCustomers?: number;
  newCustomers?: number;
  momGrowthPct: number | null;
  countrySplit: Record<string, number>;
}

export interface ProductRecord {
  code: string;
  description: string;
  category?: string;
  netRevenue: number;
  grossRevenue: number;
  refundValue: number;
  returnRatePct: number;
  netUnits: number;
  invoices: number;
  country: string;
}

export interface CountryRecord {
  country: string;
  netRevenue: number;
  orders: number;
  customers: number;
  sharePct: number;
}

export interface StateGeoRecord {
  state: string;
  netRevenue: number;
  orders: number;
  customers: number;
  sharePct: number;
  topCity?: string;
}

export interface CityGeoRecord {
  city: string;
  state: string;
  netRevenue: number;
  orders: number;
  customers: number;
  sharePct: number;
}

export interface PeriodComparisonSummary {
  available: boolean;
  currentLabel: string;
  previousLabel: string;
  currentRevenue: number;
  previousRevenue: number;
  revenueDeltaPct: number | null;
  currentOrders: number;
  previousOrders: number;
  ordersDeltaPct: number | null;
  currentAov: number;
  previousAov: number;
  aovDeltaPct: number | null;
  currentCustomers: number | null;
  previousCustomers: number | null;
  customersDeltaPct: number | null;
  note: string;
}

export interface BusinessActionSignal {
  id: string;
  topic:
    | 'Revenue Decline'
    | 'High-Performing Product'
    | 'Low-Performing Product'
    | 'High-Value Customers'
    | 'Customers at Risk'
    | 'Repeat Purchase Opportunity'
    | 'Regional Growth Opportunity'
    | 'Marketing Opportunity';
  tone: 'positive' | 'warning' | 'opportunity';
  headline: string;
  metricLabel: string;
  metricValue: string;
  detail: string;
  recommendedAction: string;
  targetPage: PageId;
}

export interface ChartExplanation {
  whatItShows: string;
  observation: string;
  whyItMatters: string;
  action: string;
}

export interface CategoryRecord {
  category: string;
  netRevenue: number;
  orders: number;
  customers: number;
  units: number;
  sharePct: number;
}

export interface PaymentMethodRecord {
  paymentMethod: string;
  netRevenue: number;
  orders: number;
  customers: number;
  aov: number;
  sharePct: number;
}

export interface InactivityBucket {
  bucket: string;
  customers: number;
  sharePct: number;
  revenueAtRisk: number;
}

export interface PredictiveModelMetrics {
  name: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
  confusionMatrix: [[number, number], [number, number]];
}

export interface PredictiveCustomerScore {
  customerId: string;
  segmentName: string;
  recency: number;
  frequency: number;
  monetary: number;
  churnProbabilityPct: number;
  riskBand: 'High' | 'Medium' | 'Low';
  expectedNextDays: number | null;
  overdueDays: number | null;
}

export interface RevenueForecastPoint {
  month: string;
  actualRevenue: number | null;
  forecastRevenue: number | null;
  lowerBound: number | null;
  upperBound: number | null;
}

export interface ProductDemandForecastRow {
  code: string;
  description: string;
  category: string;
  observedMonths: number;
  recentMonthlyUnits: number;
  projectedNextMonthUnits: number;
  projected3MUnits: number;
  projected3MRevenue: number;
  lower3MRevenue: number;
  upper3MRevenue: number;
  trendDirection: 'Growing' | 'Stable' | 'Softening';
}

export interface PredictiveAnalyticsResult {
  ready: boolean;
  reason?: string;
  windowDays: number;
  cutoffDate: string;
  observationCustomers: number;
  churnRatePct: number;
  primaryModelName: string;
  models: PredictiveModelMetrics[];
  featureImportance: { feature: string; weight: number }[];
  scoredCustomers: PredictiveCustomerScore[];
  nextPurchaseRows: {
    customerId: string;
    segmentName: string;
    avgGapDays: number;
    daysSinceLast: number;
    expectedWindow: string;
    status: string;
  }[];
  forecastReady: boolean;
  forecastReason?: string;
  revenueForecast: RevenueForecastPoint[];
  productDemandForecast?: {
    ready: boolean;
    reason?: string;
    rows: ProductDemandForecastRow[];
  };
}

export interface CampaignScenarioRow {
  scenario: 'Conservative' | 'Expected' | 'Optimistic';
  responseRatePct: number;
  expectedResponders: number;
  projectedRevenue: number;
  totalCost: number;
  netProfit: number;
  roiPct: number;
}

export interface CampaignSimulationResult {
  segmentName: string;
  targetedCustomers: number;
  avgSpendPerCustomer: number;
  expectedResponders: number;
  incrementalOrders: number;
  grossIncrementalRevenue: number;
  discountCost: number;
  campaignFixedCost: number;
  totalCost?: number;
  budgetCap?: number;
  budgetRemaining?: number;
  netIncrementalProfit: number;
  roiPct: number;
  scenarios?: CampaignScenarioRow[];
  disclaimer: string;
}

export interface CohortRow {
  cohort: string;
  size: number;
  rates: (number | null)[];
}

export const SEGMENT_DEFINITIONS: SegmentDefinition[] = [
  {
    priority: 1,
    key: 'champions',
    name: 'Champions',
    rule: 'R >= 4, F >= 4, M >= 4',
    retentionPriority: 'Critical',
    businessMeaning: 'Your best all-around VIP customers who buy often, spend the most, and shopped recently.',
    customers: 912,
    sharePct: 21.0,
    avgRecency: 11.4,
    avgFrequency: 11.2,
    avgMonetary: 4310.5,
    totalRevenue: 3931176,
    revenueSharePct: 47.4,
    avgRScore: 4.7,
    avgFScore: 4.6,
    avgMScore: 4.7,
    color: '#343B27',
    characteristics: 'Bought recently, purchase often, and spend the most.',
    recommendedAction: 'Reward with VIP early access, referral incentives, and loyalty tiers.',
  },
  {
    priority: 2,
    key: 'loyal_customers',
    name: 'Loyal Customers',
    rule: 'R >= 3, F >= 4 (not Champions)',
    retentionPriority: 'High',
    businessMeaning: 'Reliable repeat buyers who trust your brand and keep coming back steadily.',
    customers: 362,
    sharePct: 8.3,
    avgRecency: 24.8,
    avgFrequency: 5.9,
    avgMonetary: 1620.4,
    totalRevenue: 586585,
    revenueSharePct: 7.1,
    avgRScore: 3.9,
    avgFScore: 4.3,
    avgMScore: 3.5,
    color: '#5C684D',
    characteristics: 'Consistent repeat buyers who respond well to ongoing engagement.',
    recommendedAction: 'Upsell higher-margin categories and enroll in personalized bundles.',
  },
  {
    priority: 3,
    key: 'cannot_lose_them',
    name: 'Cannot Lose Them',
    rule: 'R <= 2, F >= 4, M >= 4',
    retentionPriority: 'Critical',
    businessMeaning: 'Former top-spending VIPs who have not bought recently—losing them hits revenue hard.',
    customers: 396,
    sharePct: 9.1,
    avgRecency: 132.5,
    avgFrequency: 6.4,
    avgMonetary: 2495.2,
    totalRevenue: 988099,
    revenueSharePct: 11.9,
    avgRScore: 1.7,
    avgFScore: 4.4,
    avgMScore: 4.5,
    color: '#76543B',
    characteristics: 'Historically high-spending frequent buyers who have gone quiet.',
    recommendedAction: 'Launch urgent outreach, tailored win-back offers, and feedback surveys.',
  },
  {
    priority: 4,
    key: 'at_risk',
    name: 'At Risk',
    rule: 'R <= 2, F >= 3 (not Cannot Lose Them)',
    retentionPriority: 'Critical',
    businessMeaning: 'Regular customers whose visits slowed down recently and need an urgent nudge to return.',
    customers: 571,
    sharePct: 13.2,
    avgRecency: 121.0,
    avgFrequency: 3.7,
    avgMonetary: 1118.4,
    totalRevenue: 638606,
    revenueSharePct: 7.7,
    avgRScore: 1.6,
    avgFScore: 3.4,
    avgMScore: 3.1,
    color: '#8C6D53',
    characteristics: 'Frequent past buyers whose recent engagement has dropped sharply.',
    recommendedAction: 'Send personalized reactivation reminders and time-limited incentives.',
  },
  {
    priority: 5,
    key: 'potential_loyalists',
    name: 'Potential Loyalists',
    rule: 'R >= 4, 2 <= F <= 3',
    retentionPriority: 'Growth',
    businessMeaning: 'Recent shoppers with 2–3 orders who are building a habit and can become Loyalists.',
    customers: 318,
    sharePct: 7.3,
    avgRecency: 18.2,
    avgFrequency: 2.5,
    avgMonetary: 985.6,
    totalRevenue: 313421,
    revenueSharePct: 3.8,
    avgRScore: 4.4,
    avgFScore: 2.5,
    avgMScore: 2.9,
    color: '#78836A',
    characteristics: 'Recent customers with repeat purchases who can become loyalists.',
    recommendedAction: 'Offer membership perks and cross-sell complementary products.',
  },
  {
    priority: 6,
    key: 'new_customers',
    name: 'New Customers',
    rule: 'R == 5, F == 1',
    retentionPriority: 'Growth',
    businessMeaning: 'Brand-new first-time buyers from the latest period—prime candidates for a second order.',
    customers: 57,
    sharePct: 1.3,
    avgRecency: 6.1,
    avgFrequency: 1.0,
    avgMonetary: 412.8,
    totalRevenue: 23530,
    revenueSharePct: 0.3,
    avgRScore: 5.0,
    avgFScore: 1.0,
    avgMScore: 2.1,
    color: '#A58A5A',
    characteristics: 'Very recent first-time buyers.',
    recommendedAction: 'Deliver structured onboarding, thank-you follow-ups, and second-order offers.',
  },
  {
    priority: 7,
    key: 'promising_customers',
    name: 'Promising Customers',
    rule: 'R == 4, F == 1',
    retentionPriority: 'Growth',
    businessMeaning: 'Recent one-time buyers who liked the store once and need a timely reason to shop again.',
    customers: 35,
    sharePct: 0.8,
    avgRecency: 21.7,
    avgFrequency: 1.0,
    avgMonetary: 448.1,
    totalRevenue: 15684,
    revenueSharePct: 0.2,
    avgRScore: 4.0,
    avgFScore: 1.0,
    avgMScore: 2.2,
    color: '#B89F72',
    characteristics: 'Recent first-time buyers who need a reason to return soon.',
    recommendedAction: 'Share curated recommendations and free-shipping thresholds.',
  },
  {
    priority: 8,
    key: 'about_to_sleep',
    name: 'About to Sleep',
    rule: 'R == 3, F == 1',
    retentionPriority: 'Nurture',
    businessMeaning: 'One-time buyers starting to drift away—win their second purchase before they forget you.',
    customers: 130,
    sharePct: 3.0,
    avgRecency: 51.0,
    avgFrequency: 1.0,
    avgMonetary: 430.0,
    totalRevenue: 55900,
    revenueSharePct: 0.7,
    avgRScore: 3.0,
    avgFScore: 1.0,
    avgMScore: 2.0,
    color: '#B49B74',
    characteristics: 'Single-purchase buyers whose recency is slipping toward dormancy.',
    recommendedAction: 'Trigger timely second-purchase coupons and personalized reminder messages.',
  },
  {
    priority: 9,
    key: 'customers_needing_attention',
    name: 'Customers Needing Attention',
    rule: 'R == 3, 2 <= F <= 3',
    retentionPriority: 'Nurture',
    businessMeaning: 'Past repeat shoppers whose gap between orders is widening and may churn soon.',
    customers: 270,
    sharePct: 6.2,
    avgRecency: 54.8,
    avgFrequency: 2.5,
    avgMonetary: 1040.8,
    totalRevenue: 281020,
    revenueSharePct: 3.4,
    avgRScore: 3.0,
    avgFScore: 2.5,
    avgMScore: 2.8,
    color: '#9C8060',
    characteristics: 'Average recency with moderate repeat frequency needing proactive nudges.',
    recommendedAction: 'Re-engage with seasonal promotions before they slide into At Risk.',
  },
  {
    priority: 10,
    key: 'hibernating',
    name: 'Hibernating',
    rule: 'R == 2, F <= 2',
    retentionPriority: 'Monitor',
    businessMeaning: 'Infrequent shoppers who have been inactive for months and only respond to strong value.',
    customers: 950,
    sharePct: 21.9,
    avgRecency: 148.4,
    avgFrequency: 1.5,
    avgMonetary: 598.7,
    totalRevenue: 568765,
    revenueSharePct: 6.9,
    avgRScore: 2.0,
    avgFScore: 1.5,
    avgMScore: 2.0,
    color: '#827968',
    characteristics: 'Low-frequency buyers who have not purchased for a long time.',
    recommendedAction: 'Test low-cost automated re-engagement campaigns and value bundles.',
  },
  {
    priority: 11,
    key: 'lost_customers',
    name: 'Lost Customers',
    rule: 'R == 1, F <= 2',
    retentionPriority: 'Monitor',
    businessMeaning: 'Long-inactive low-frequency accounts—keep marketing spend minimal here.',
    customers: 338,
    sharePct: 7.8,
    avgRecency: 274.2,
    avgFrequency: 1.2,
    avgMonetary: 425.9,
    totalRevenue: 143954,
    revenueSharePct: 1.7,
    avgRScore: 1.0,
    avgFScore: 1.2,
    avgMScore: 1.6,
    color: '#5A4636',
    characteristics: 'Lowest recency and low historical purchase frequency.',
    recommendedAction: 'Keep acquisition cost minimal; run occasional clearance outreach.',
  },
];

export const MONTHLY_REVENUE: MonthlyRevenuePoint[] = [
  { month: '2025-01', netRevenue: 482400, orders: 1085, momGrowthPct: null, countrySplit: { 'United Kingdom': 395500, Germany: 31200, France: 26800, EIRE: 16400, Netherlands: 12500 } },
  { month: '2025-02', netRevenue: 446920, orders: 1004, momGrowthPct: -7.4, countrySplit: { 'United Kingdom': 366400, Germany: 28900, France: 24500, EIRE: 15120, Netherlands: 12000 } },
  { month: '2025-03', netRevenue: 579850, orders: 1320, momGrowthPct: 29.7, countrySplit: { 'United Kingdom': 475500, Germany: 37600, France: 31900, EIRE: 19450, Netherlands: 15400 } },
  { month: '2025-04', netRevenue: 468110, orders: 1128, momGrowthPct: -19.3, countrySplit: { 'United Kingdom': 383800, Germany: 30400, France: 25700, EIRE: 15710, Netherlands: 12500 } },
  { month: '2025-05', netRevenue: 658420, orders: 1542, momGrowthPct: 40.7, countrySplit: { 'United Kingdom': 539900, Germany: 42800, France: 36200, EIRE: 22120, Netherlands: 17400 } },
  { month: '2025-06', netRevenue: 641780, orders: 1480, momGrowthPct: -2.5, countrySplit: { 'United Kingdom': 526200, Germany: 41700, France: 35300, EIRE: 21580, Netherlands: 17000 } },
  { month: '2025-07', netRevenue: 594310, orders: 1392, momGrowthPct: -7.4, countrySplit: { 'United Kingdom': 487300, Germany: 38600, France: 32700, EIRE: 19910, Netherlands: 15800 } },
  { month: '2025-08', netRevenue: 632190, orders: 1354, momGrowthPct: 6.4, countrySplit: { 'United Kingdom': 518400, Germany: 41100, France: 34800, EIRE: 21190, Netherlands: 16700 } },
  { month: '2025-09', netRevenue: 928640, orders: 1842, momGrowthPct: 46.9, countrySplit: { 'United Kingdom': 761500, Germany: 60400, France: 51100, EIRE: 31040, Netherlands: 24600 } },
  { month: '2025-10', netRevenue: 981530, orders: 2010, momGrowthPct: 5.7, countrySplit: { 'United Kingdom': 804800, Germany: 63800, France: 54000, EIRE: 32830, Netherlands: 26100 } },
  { month: '2025-11', netRevenue: 1152410, orders: 2658, momGrowthPct: 17.4, countrySplit: { 'United Kingdom': 944900, Germany: 74900, France: 63400, EIRE: 38610, Netherlands: 30600 } },
  { month: '2025-12', netRevenue: 711969, orders: 1721, momGrowthPct: -38.2, countrySplit: { 'United Kingdom': 583800, Germany: 46300, France: 39169, EIRE: 23800, Netherlands: 18900 } },
];

export const TOP_PRODUCTS: ProductRecord[] = [
  { code: '22423', description: 'REGENCY CAKESTAND 3 TIER', netRevenue: 132870.4, grossRevenue: 137210.0, refundValue: 4339.6, returnRatePct: 3.16, netUnits: 11555, invoices: 1704, country: 'United Kingdom' },
  { code: '85123A', description: 'WHITE HANGING HEART T-LIGHT HOLDER', netRevenue: 93979.2, grossRevenue: 96440.0, refundValue: 2460.8, returnRatePct: 2.55, netUnits: 34204, invoices: 1971, country: 'United Kingdom' },
  { code: '85099B', description: 'JUMBO BAG RED RETROSPOT', netRevenue: 83236.76, grossRevenue: 84810.5, refundValue: 1573.74, returnRatePct: 1.86, netUnits: 45066, invoices: 1618, country: 'United Kingdom' },
  { code: '47566', description: 'PARTY BUNTING', netRevenue: 67687.53, grossRevenue: 68912.0, refundValue: 1224.47, returnRatePct: 1.78, netUnits: 15027, invoices: 1380, country: 'United Kingdom' },
  { code: '84879', description: 'ASSORTED COLOUR BIRD ORNAMENT', netRevenue: 56499.22, grossRevenue: 57180.0, refundValue: 680.78, returnRatePct: 1.19, netUnits: 35314, invoices: 1375, country: 'United Kingdom' },
  { code: '23084', description: 'RABBIT NIGHT LIGHT', netRevenue: 51137.8, grossRevenue: 52340.0, refundValue: 1202.2, returnRatePct: 2.3, netUnits: 27094, invoices: 801, country: 'France' },
  { code: '22086', description: "PAPER CHAIN KIT 50'S CHRISTMAS", netRevenue: 41500.48, grossRevenue: 42910.0, refundValue: 1409.52, returnRatePct: 3.28, netUnits: 15164, invoices: 980, country: 'United Kingdom' },
  { code: '22502', description: 'PICNIC BASKET WICKER 60 PIECES', netRevenue: 39619.5, grossRevenue: 41100.0, refundValue: 1480.5, returnRatePct: 3.6, netUnits: 61, invoices: 42, country: 'Germany' },
];

export const COUNTRY_REVENUE: CountryRecord[] = [
  { country: 'United Kingdom', netRevenue: 6767873.39, orders: 16649, customers: 3950, sharePct: 81.8 },
  { country: 'Netherlands', netRevenue: 284661.54, orders: 95, customers: 9, sharePct: 3.4 },
  { country: 'EIRE', netRevenue: 250285.22, orders: 260, customers: 3, sharePct: 3.0 },
  { country: 'Germany', netRevenue: 221698.21, orders: 457, customers: 95, sharePct: 2.7 },
  { country: 'France', netRevenue: 196712.84, orders: 389, customers: 87, sharePct: 2.4 },
  { country: 'Australia', netRevenue: 137077.27, orders: 57, customers: 9, sharePct: 1.7 },
  { country: 'Switzerland', netRevenue: 55739.4, orders: 51, customers: 21, sharePct: 0.7 },
  { country: 'Spain', netRevenue: 54774.58, orders: 90, customers: 31, sharePct: 0.7 },
];

export const SAMPLE_CUSTOMERS: SampleCustomer[] = [
  {
    customerId: '14646',
    country: 'Netherlands',
    recency: 1,
    frequency: 74,
    monetary: 279489.02,
    rScore: 5,
    fScore: 5,
    mScore: 5,
    rfmScore: 15,
    rfmCode: '555',
    segmentKey: 'champions',
    segmentName: 'Champions',
    firstPurchase: '2025-01-12',
    lastPurchase: '2025-12-08',
    avgGapDays: 4.9,
    churnRisk: 'Low Risk',
    cluster: 0,
    topProducts: [
      { code: '23084', description: 'RABBIT NIGHT LIGHT', units: 4800, spend: 9240.0 },
      { code: '85099B', description: 'JUMBO BAG RED RETROSPOT', units: 3200, spend: 5984.0 },
    ],
    recentOrders: [
      { invoiceNo: '581175', date: '2025-12-08', items: 1420, total: 14820.5 },
      { invoiceNo: '580520', date: '2025-12-03', items: 980, total: 11240.0 },
    ],
  },
  {
    customerId: '18102',
    country: 'United Kingdom',
    recency: 0,
    frequency: 60,
    monetary: 256438.49,
    rScore: 5,
    fScore: 5,
    mScore: 5,
    rfmScore: 15,
    rfmCode: '555',
    segmentKey: 'champions',
    segmentName: 'Champions',
    firstPurchase: '2025-01-09',
    lastPurchase: '2025-12-09',
    avgGapDays: 6.1,
    churnRisk: 'Low Risk',
    cluster: 0,
    topProducts: [
      { code: '22502', description: 'PICNIC BASKET WICKER 60 PIECES', units: 42, spend: 27180.0 },
      { code: '22423', description: 'REGENCY CAKESTAND 3 TIER', units: 840, spend: 9240.0 },
    ],
    recentOrders: [
      { invoiceNo: '581457', date: '2025-12-09', items: 510, total: 9640.2 },
      { invoiceNo: '579410', date: '2025-11-28', items: 640, total: 12180.0 },
    ],
  },
  {
    customerId: '17850',
    country: 'United Kingdom',
    recency: 302,
    frequency: 34,
    monetary: 5288.63,
    rScore: 1,
    fScore: 5,
    mScore: 5,
    rfmScore: 11,
    rfmCode: '155',
    segmentKey: 'cannot_lose_them',
    segmentName: 'Cannot Lose Them',
    firstPurchase: '2025-01-03',
    lastPurchase: '2025-02-10',
    avgGapDays: 2.1,
    churnRisk: 'High Risk',
    cluster: 2,
    topProducts: [
      { code: '85123A', description: 'WHITE HANGING HEART T-LIGHT HOLDER', units: 312, spend: 842.4 },
      { code: '84879', description: 'ASSORTED COLOUR BIRD ORNAMENT', units: 240, spend: 405.6 },
    ],
    recentOrders: [
      { invoiceNo: '543611', date: '2025-02-10', items: 48, total: 218.4 },
      { invoiceNo: '542901', date: '2025-02-01', items: 96, total: 462.0 },
    ],
  },
  {
    customerId: '13047',
    country: 'United Kingdom',
    recency: 31,
    frequency: 10,
    monetary: 3079.1,
    rScore: 4,
    fScore: 4,
    mScore: 4,
    rfmScore: 12,
    rfmCode: '444',
    segmentKey: 'champions',
    segmentName: 'Champions',
    firstPurchase: '2025-02-15',
    lastPurchase: '2025-11-08',
    avgGapDays: 34.0,
    churnRisk: 'Low Risk',
    cluster: 1,
    topProducts: [
      { code: '22423', description: 'REGENCY CAKESTAND 3 TIER', units: 36, spend: 459.0 },
      { code: '47566', description: 'PARTY BUNTING', units: 80, spend: 396.0 },
    ],
    recentOrders: [
      { invoiceNo: '575112', date: '2025-11-08', items: 64, total: 412.5 },
      { invoiceNo: '568210', date: '2025-09-25', items: 52, total: 339.8 },
    ],
  },
  {
    customerId: '12583',
    country: 'France',
    recency: 2,
    frequency: 15,
    monetary: 7187.34,
    rScore: 5,
    fScore: 5,
    mScore: 5,
    rfmScore: 15,
    rfmCode: '555',
    segmentKey: 'champions',
    segmentName: 'Champions',
    firstPurchase: '2025-01-18',
    lastPurchase: '2025-12-07',
    avgGapDays: 24.5,
    churnRisk: 'Low Risk',
    cluster: 1,
    topProducts: [
      { code: '23084', description: 'RABBIT NIGHT LIGHT', units: 192, spend: 399.36 },
      { code: '85099B', description: 'JUMBO BAG RED RETROSPOT', units: 160, spend: 332.8 },
    ],
    recentOrders: [
      { invoiceNo: '581002', date: '2025-12-07', items: 118, total: 642.1 },
      { invoiceNo: '576304', date: '2025-11-14', items: 94, total: 518.4 },
    ],
  },
  {
    customerId: '15311',
    country: 'United Kingdom',
    recency: 110,
    frequency: 4,
    monetary: 1142.8,
    rScore: 2,
    fScore: 3,
    mScore: 3,
    rfmScore: 8,
    rfmCode: '233',
    segmentKey: 'at_risk',
    segmentName: 'At Risk',
    firstPurchase: '2025-04-02',
    lastPurchase: '2025-08-21',
    avgGapDays: 42.0,
    churnRisk: 'High Risk',
    cluster: 3,
    topProducts: [
      { code: '84879', description: 'ASSORTED COLOUR BIRD ORNAMENT', units: 120, spend: 202.8 },
    ],
    recentOrders: [
      { invoiceNo: '564220', date: '2025-08-21', items: 85, total: 295.4 },
    ],
  },
  {
    customerId: '16029',
    country: 'United Kingdom',
    recency: 38,
    frequency: 5,
    monetary: 1592.3,
    rScore: 3,
    fScore: 4,
    mScore: 3,
    rfmScore: 10,
    rfmCode: '343',
    segmentKey: 'loyal_customers',
    segmentName: 'Loyal Customers',
    firstPurchase: '2025-03-11',
    lastPurchase: '2025-11-01',
    avgGapDays: 58.2,
    churnRisk: 'Low Risk',
    cluster: 1,
    topProducts: [
      { code: '22423', description: 'REGENCY CAKESTAND 3 TIER', units: 24, spend: 306.0 },
    ],
    recentOrders: [
      { invoiceNo: '574105', date: '2025-11-01', items: 64, total: 418.2 },
    ],
  },
  {
    customerId: '13777',
    country: 'Germany',
    recency: 19,
    frequency: 2,
    monetary: 740.5,
    rScore: 4,
    fScore: 2,
    mScore: 3,
    rfmScore: 9,
    rfmCode: '423',
    segmentKey: 'potential_loyalists',
    segmentName: 'Potential Loyalists',
    firstPurchase: '2025-10-03',
    lastPurchase: '2025-11-20',
    avgGapDays: 48.0,
    churnRisk: 'Low Risk',
    cluster: 2,
    topProducts: [
      { code: '85099B', description: 'JUMBO BAG RED RETROSPOT', units: 90, spend: 187.2 },
    ],
    recentOrders: [
      { invoiceNo: '577802', date: '2025-11-20', items: 54, total: 380.5 },
    ],
  },
  {
    customerId: '17243',
    country: 'United Kingdom',
    recency: 7,
    frequency: 1,
    monetary: 392.4,
    rScore: 5,
    fScore: 1,
    mScore: 2,
    rfmScore: 8,
    rfmCode: '512',
    segmentKey: 'new_customers',
    segmentName: 'New Customers',
    firstPurchase: '2025-12-02',
    lastPurchase: '2025-12-02',
    avgGapDays: null,
    churnRisk: 'Low Risk',
    cluster: 4,
    topProducts: [
      { code: '85123A', description: 'WHITE HANGING HEART T-LIGHT HOLDER', units: 48, spend: 141.6 },
    ],
    recentOrders: [
      { invoiceNo: '580118', date: '2025-12-02', items: 72, total: 392.4 },
    ],
  },
  {
    customerId: '14156',
    country: 'United Kingdom',
    recency: 162,
    frequency: 1,
    monetary: 245.1,
    rScore: 2,
    fScore: 1,
    mScore: 2,
    rfmScore: 5,
    rfmCode: '212',
    segmentKey: 'hibernating',
    segmentName: 'Hibernating',
    firstPurchase: '2025-06-30',
    lastPurchase: '2025-06-30',
    avgGapDays: null,
    churnRisk: 'Medium Risk',
    cluster: 3,
    topProducts: [
      { code: '47566', description: 'PARTY BUNTING', units: 20, spend: 99.0 },
    ],
    recentOrders: [
      { invoiceNo: '558210', date: '2025-06-30', items: 30, total: 245.1 },
    ],
  },
  {
    customerId: '16904',
    country: 'Germany',
    recency: 288,
    frequency: 1,
    monetary: 184.0,
    rScore: 1,
    fScore: 1,
    mScore: 1,
    rfmScore: 3,
    rfmCode: '111',
    segmentKey: 'lost_customers',
    segmentName: 'Lost Customers',
    firstPurchase: '2025-02-24',
    lastPurchase: '2025-02-24',
    avgGapDays: null,
    churnRisk: 'Churned / Lost',
    cluster: 4,
    topProducts: [
      { code: '22086', description: "PAPER CHAIN KIT 50'S CHRISTMAS", units: 24, spend: 70.8 },
    ],
    recentOrders: [
      { invoiceNo: '544812', date: '2025-02-24', items: 24, total: 184.0 },
    ],
  },
];

export const RFM_SCORE_HISTOGRAM = [
  { score: 3, customers: 212 },
  { score: 4, customers: 265 },
  { score: 5, customers: 318 },
  { score: 6, customers: 374 },
  { score: 7, customers: 389 },
  { score: 8, customers: 405 },
  { score: 9, customers: 398 },
  { score: 10, customers: 376 },
  { score: 11, customers: 342 },
  { score: 12, customers: 328 },
  { score: 13, customers: 315 },
  { score: 14, customers: 304 },
  { score: 15, customers: 313 },
];

export const KMEANS_ELBOW_DATA = [
  { k: 2, inertia: 6820, silhouette: 0.412, calinski: 3120 },
  { k: 3, inertia: 4890, silhouette: 0.394, calinski: 3290 },
  { k: 4, inertia: 3760, silhouette: 0.382, calinski: 3380 },
  { k: 5, inertia: 2980, silhouette: 0.376, calinski: 3431 },
  { k: 6, inertia: 2510, silhouette: 0.351, calinski: 3190 },
  { k: 7, inertia: 2190, silhouette: 0.334, calinski: 2980 },
  { k: 8, inertia: 1940, silhouette: 0.318, calinski: 2740 },
];

export const COHORT_MATRIX: CohortRow[] = [
  { cohort: '2025-01', size: 421, rates: [100, 24.0, 26.8, 22.8, 32.8, 29.9, 25.9] },
  { cohort: '2025-02', size: 380, rates: [100, 19.2, 18.7, 27.9, 27.1, 24.5, null] },
  { cohort: '2025-03', size: 452, rates: [100, 15.0, 25.2, 19.9, 22.3, null, null] },
  { cohort: '2025-04', size: 300, rates: [100, 21.3, 20.3, 21.0, null, null, null] },
  { cohort: '2025-05', size: 284, rates: [100, 19.4, 17.3, null, null, null, null] },
  { cohort: '2025-06', size: 242, rates: [100, 17.4, null, null, null, null, null] },
];

export const DATA_QUALITY_SUMMARY = {
  sourceRows: 541909,
  cleanRows: 401604,
  retentionPct: 74.1,
  missingCustomerRows: 135080,
  duplicatesRemoved: 5268,
  returnRows: 8905,
  cancelledInvoiceRows: 8905,
  breakdown: [
    { label: 'Clean Retained Rows', count: 401604 },
    { label: 'Missing CustomerID', count: 135080 },
    { label: 'Exact Duplicates Removed', count: 5268 },
    { label: 'Returns / C-Invoices (Retained Net)', count: 8905 },
  ],
};

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8;'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | null)[][]): void {
  const escapeCell = (val: string | number | null): string => {
    const str = val === null || val === undefined ? '' : String(val);
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  downloadTextFile(filename, csvContent, 'text/csv;charset=utf-8;');
}

export function parseCsvPreview(text: string): { headers: string[]; rows: string[][] } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [] };
  const splitLine = (line: string) =>
    line.split(',').map((cell) => cell.replace(/^"|"$/g, '').trim());
  return {
    headers: splitLine(lines[0]),
    rows: lines.slice(1, 11).map(splitLine),
  };
}
