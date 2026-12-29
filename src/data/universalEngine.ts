import {
  COHORT_MATRIX as DEMO_COHORT_MATRIX,
  COUNTRY_REVENUE as DEMO_COUNTRY_REVENUE,
  DATA_QUALITY_SUMMARY as DEMO_QUALITY,
  KMEANS_ELBOW_DATA as DEMO_ELBOW_DATA,
  MONTHLY_REVENUE as DEMO_MONTHLY_REVENUE,
  RFM_SCORE_HISTOGRAM as DEMO_RFM_HISTOGRAM,
  SAMPLE_CUSTOMERS as DEMO_CUSTOMERS,
  SEGMENT_DEFINITIONS as DEMO_SEGMENTS,
  TOP_PRODUCTS as DEMO_TOP_PRODUCTS,
  BusinessActionSignal,
  CampaignScenarioRow,
  CampaignSimulationResult,
  CategoryRecord,
  CityGeoRecord,
  CohortRow,
  InactivityBucket,
  MonthlyRevenuePoint,
  PaymentMethodRecord,
  PeriodComparisonSummary,
  PredictiveAnalyticsResult,
  PredictiveCustomerScore,
  PredictiveModelMetrics,
  ProductDemandForecastRow,
  ProductRecord,
  RevenueForecastPoint,
  SampleCustomer,
  ScoringMethod,
  SegmentDefinition,
  StateGeoRecord,
} from './sampleData';
import {
  CurrencyProvenance,
  convertMonetaryAmount,
  describeCurrencyProvenance,
  getFxRate,
} from './currencyEngine';

export type CanonicalField =
  | 'CustomerID'
  | 'InvoiceNo'
  | 'InvoiceDate'
  | 'Quantity'
  | 'UnitPrice'
  | 'StockCode'
  | 'Description'
  | 'Category'
  | 'City'
  | 'State'
  | 'Country'
  | 'PaymentMethod'
  | 'Discount'
  | 'TotalAmount'
  | 'Currency';

export const REQUIRED_FIELDS: CanonicalField[] = [
  'CustomerID',
  'InvoiceNo',
  'InvoiceDate',
  'Quantity',
  'UnitPrice',
];

export const OPTIONAL_FIELDS: CanonicalField[] = [
  'StockCode',
  'Description',
  'Category',
  'City',
  'State',
  'Country',
  'PaymentMethod',
  'Discount',
  'TotalAmount',
  'Currency',
];

export const FIELD_LABELS: Record<CanonicalField, string> = {
  CustomerID: 'Customer ID',
  InvoiceNo: 'Invoice / Order ID',
  InvoiceDate: 'Transaction Date',
  Quantity: 'Quantity',
  UnitPrice: 'Unit / Selling Price',
  StockCode: 'Product ID / SKU',
  Description: 'Product Name / Description',
  Category: 'Product Category',
  City: 'City / Store City',
  State: 'State / Province',
  Country: 'Country / Region',
  PaymentMethod: 'Payment Method',
  Discount: 'Discount Amount',
  TotalAmount: 'Line Total Amount',
  Currency: 'Currency Column',
};

export const COLUMN_ALIASES: Record<CanonicalField, string[]> = {
  CustomerID: [
    'CustomerID', 'Customer_ID', 'Customer Id', 'customer_id', 'customer id',
    'customer', 'cust_id', 'cust id', 'client_id', 'buyer_id', 'user_id',
    'member_id', 'account_id',
  ],
  InvoiceNo: [
    'InvoiceNo', 'Invoice_No', 'Invoice No', 'OrderID', 'Order_ID', 'Order Id',
    'order_no', 'order_number', 'invoice_no', 'invoice', 'invoice_number',
    'transaction_id', 'txn_id', 'bill_no', 'receipt_no',
  ],
  InvoiceDate: [
    'InvoiceDate', 'Invoice_Date', 'Invoice Date', 'OrderDate', 'Order_Date',
    'Order Date', 'TransactionDate', 'Transaction_Date', 'Transaction Date',
    'invoice_date', 'order_date', 'transaction_date', 'purchase_date',
    'bill_date', 'date', 'timestamp',
  ],
  Quantity: [
    'Quantity', 'quantity', 'Qty', 'qty', 'item_qty', 'units', 'units_sold', 'order_qty',
  ],
  UnitPrice: [
    'UnitPrice', 'Unit_Price', 'Unit Price', 'SellingPrice', 'Selling_Price',
    'Selling Price', 'Price', 'price', 'unit_price', 'item_price', 'rate', 'mrp', 'unit_cost',
  ],
  StockCode: [
    'StockCode', 'Stock_Code', 'Stock Code', 'ProductID', 'Product_ID',
    'Product Id', 'SKU', 'sku', 'sku_id', 'item_code', 'item_id', 'asin', 'barcode',
  ],
  Description: [
    'Description', 'description', 'ProductName', 'Product_Name', 'Product Name',
    'Item', 'item', 'ItemName', 'Item_Name', 'Item Name', 'product', 'title', 'sku_name',
  ],
  Category: [
    'Category', 'category', 'ProductCategory', 'Product_Category', 'Department',
    'department', 'SubCategory', 'sub_category', 'segment_category',
  ],
  City: [
    'City', 'city', 'StoreCity', 'store_city', 'Town', 'town', 'Metro',
  ],
  State: [
    'State', 'state', 'Province', 'province', 'StoreState', 'store_state',
  ],
  Country: [
    'Country', 'country', 'Location', 'location', 'StoreLocation', 'Store_Location',
    'market', 'region', 'zone', 'territory',
  ],
  PaymentMethod: [
    'PaymentMethod', 'Payment_Method', 'Payment Method', 'PaymentMode', 'payment_mode',
    'Payment', 'payment_type', 'PayMode',
  ],
  Discount: [
    'Discount', 'discount', 'DiscountAmount', 'discount_amount', 'PromoDiscount', 'discount_inr',
    'DiscountPct', 'discount_pct', 'DiscountPercent', 'discount_percent', 'Discount%',
  ],
  TotalAmount: [
    'TotalAmount', 'Total_Amount', 'Total Amount', 'LineTotal', 'line_total', 'NetAmount', 'net_amount', 'Revenue', 'Amount',
  ],
  Currency: [
    'Currency', 'currency', 'CurrencyCode', 'Currency_Code', 'Currency Code', 'curr', 'iso_currency',
  ],
};

export interface CurrencyOption {
  code: string;
  symbol: string;
  label: string;
}

export const SUPPORTED_CURRENCIES: CurrencyOption[] = [
  { code: 'INR', symbol: '₹', label: 'INR (₹) — Indian Rupee' },
  { code: 'USD', symbol: '$', label: 'USD ($) — US Dollar' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro' },
  { code: 'AED', symbol: 'AED ', label: 'AED — UAE Dirham' },
  { code: 'AUD', symbol: 'A$', label: 'AUD (A$) — Australian Dollar' },
  { code: 'CAD', symbol: 'C$', label: 'CAD (C$) — Canadian Dollar' },
  { code: 'SGD', symbol: 'S$', label: 'SGD (S$) — Singapore Dollar' },
  { code: 'JPY', symbol: '¥', label: 'JPY (¥) — Japanese Yen' },
];

const CURRENCY_ALIASES: Record<string, string> = {
  INR: 'INR', RS: 'INR', 'RS.': 'INR', RUPEE: 'INR', RUPEES: 'INR', '₹': 'INR',
  USD: 'USD', US$: 'USD', $: 'USD', DOLLAR: 'USD', DOLLARS: 'USD',
  GBP: 'GBP', '£': 'GBP', POUND: 'GBP', POUNDS: 'GBP',
  EUR: 'EUR', '€': 'EUR', EURO: 'EUR',
  AED: 'AED', AUD: 'AUD', A$: 'AUD', CAD: 'CAD', C$: 'CAD',
  SGD: 'SGD', S$: 'SGD', JPY: 'JPY', '¥': 'JPY',
};

export const SYNTHETIC_DEMO_NOTICE = 'Synthetic Demo Data – Not Actual DMart Company Data';

export type CurrencyStatus = 'detected_single' | 'mixed_currency' | 'user_selected' | 'unset';
export type ProcessingStatus = 'needs_mapping' | 'cleaned' | 'rfm_computed' | 'clustered';

export interface CleanTransaction {
  customerId: string;
  invoiceNo: string;
  invoiceDate: string;
  timestampMs: number;
  quantity: number;
  unitPrice: number;
  discount: number;
  lineTotal: number;
  originalUnitPrice?: number;
  originalLineTotal?: number;
  originalCurrency?: string | null;
  stockCode: string;
  description: string;
  category: string;
  city: string;
  state: string;
  location: string;
  paymentMethod: string;
  currency: string | null;
  isCancelled: boolean;
  isReturn: boolean;
}

export interface QualitySummary {
  sourceRows: number;
  cleanRows: number;
  retentionPct: number;
  missingCustomerRows: number;
  missingInvoiceRows: number;
  invalidDateRows: number;
  invalidNumericRows: number;
  zeroQtyOrBadPriceRows: number;
  duplicatesRemoved: number;
  returnRows: number;
  cancelledInvoiceRows: number;
  uniqueCustomers: number;
  uniqueCompletedInvoices: number;
  dateMin: string;
  dateMax: string;
  warnings: string[];
  breakdown: { label: string; count: number }[];
}

export interface DatasetRecord {
  id: string;
  filename: string;
  uploadedAt: string;
  isDemo: boolean;
  isSyntheticDemo?: boolean;
  rawHeaders: string[];
  rawRows: Record<string, string>[];
  columnMapping: Record<CanonicalField, string | null>;
  sourceCurrencyCode?: string | null;
  currencyCode: string | null;
  currencySymbol: string;
  currencyStatus: CurrencyStatus;
  currencyCounts: Record<string, number>;
  customFxRates?: Record<string, number>;
  processingStatus: ProcessingStatus;
  cleanedRows: CleanTransaction[];
  qualitySummary: QualitySummary;
}

export interface LocationRevenueRecord {
  location: string;
  netRevenue: number;
  orders: number;
  customers: number;
  sharePct: number;
}

export interface ClusterProfile {
  cluster: number;
  profile: string;
  customers: number;
  avgRecency: number;
  avgFrequency: number;
  avgMonetary: number;
}

export interface ElbowPoint {
  k: number;
  inertia: number;
  silhouette: number;
  calinski: number;
}

export interface ComputedDatasetAnalytics {
  kpis: {
    totalNetRevenue: number;
    grossSalesRevenue: number;
    refundAmount: number;
    totalDiscounts: number;
    totalCompletedOrders: number;
    completedOrderCustomers: number;
    totalCustomers: number;
    returnOnlyCustomers: number;
    aov: number;
    repeatRatePct: number;
    avgCustomerSpend: number;
  };
  monthlyRevenue: MonthlyRevenuePoint[];
  periodComparison: PeriodComparisonSummary;
  locations: LocationRevenueRecord[];
  indianStates: StateGeoRecord[];
  indianCities: CityGeoRecord[];
  indiaMapAvailable: boolean;
  indiaMapReason: string;
  categories: CategoryRecord[];
  paymentMethods: PaymentMethodRecord[];
  products: ProductRecord[];
  hasProductCode: boolean;
  hasLocation: boolean;
  hasCategory: boolean;
  hasPaymentMethod: boolean;
  paretoDeciles: { decile: string; cumRevenuePct: number }[];
  paretoTop20Pct: number;
  customersFor80Pct: number;
  customersFor80SharePct: number;
  customers: SampleCustomer[];
  segments: SegmentDefinition[];
  rfmHistogram: { score: number; customers: number }[];
  inactivityBuckets: InactivityBucket[];
  repeatStats: {
    oneTimeBuyers: number;
    repeatBuyers: number;
    avgGapDays: number | null;
    medianGapDays: number | null;
  };
  cohorts: CohortRow[];
  insights: { title: string; body: string }[];
  actionCenter: BusinessActionSignal[];
  currencyProvenance: CurrencyProvenance;
  minDate: string;
  maxDate: string;
}

const INDIAN_CITY_TO_STATE: Record<string, string> = {
  mumbai: 'Maharashtra',
  pune: 'Maharashtra',
  nagpur: 'Maharashtra',
  thane: 'Maharashtra',
  nashik: 'Maharashtra',
  bengaluru: 'Karnataka',
  bangalore: 'Karnataka',
  mysuru: 'Karnataka',
  mysore: 'Karnataka',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  'delhi ncr': 'Delhi',
  noida: 'Uttar Pradesh',
  lucknow: 'Uttar Pradesh',
  kanpur: 'Uttar Pradesh',
  varanasi: 'Uttar Pradesh',
  agra: 'Uttar Pradesh',
  gurugram: 'Haryana',
  gurgaon: 'Haryana',
  faridabad: 'Haryana',
  hyderabad: 'Telangana',
  warangal: 'Telangana',
  chennai: 'Tamil Nadu',
  coimbatore: 'Tamil Nadu',
  madurai: 'Tamil Nadu',
  ahmedabad: 'Gujarat',
  surat: 'Gujarat',
  vadodara: 'Gujarat',
  rajkot: 'Gujarat',
  kolkata: 'West Bengal',
  howrah: 'West Bengal',
  jaipur: 'Rajasthan',
  udaipur: 'Rajasthan',
  jodhpur: 'Rajasthan',
  kochi: 'Kerala',
  thiruvananthapuram: 'Kerala',
  kozhikode: 'Kerala',
  indore: 'Madhya Pradesh',
  bhopal: 'Madhya Pradesh',
  chandigarh: 'Punjab',
  ludhiana: 'Punjab',
  amritsar: 'Punjab',
  patna: 'Bihar',
  bhubaneswar: 'Odisha',
  guwahati: 'Assam',
  visakhapatnam: 'Andhra Pradesh',
  vijayawada: 'Andhra Pradesh',
  ranchi: 'Jharkhand',
  raipur: 'Chhattisgarh',
  dehradun: 'Uttarakhand',
  srinagar: 'Jammu & Kashmir',
  jammu: 'Jammu & Kashmir',
  panaji: 'Goa',
};

const KNOWN_INDIAN_STATES: Record<string, string> = {
  maharashtra: 'Maharashtra',
  karnataka: 'Karnataka',
  delhi: 'Delhi',
  'delhi ncr': 'Delhi',
  'nct of delhi': 'Delhi',
  telangana: 'Telangana',
  'tamil nadu': 'Tamil Nadu',
  gujarat: 'Gujarat',
  'west bengal': 'West Bengal',
  rajasthan: 'Rajasthan',
  kerala: 'Kerala',
  'uttar pradesh': 'Uttar Pradesh',
  'madhya pradesh': 'Madhya Pradesh',
  haryana: 'Haryana',
  punjab: 'Punjab',
  bihar: 'Bihar',
  odisha: 'Odisha',
  assam: 'Assam',
  'andhra pradesh': 'Andhra Pradesh',
  jharkhand: 'Jharkhand',
  chhattisgarh: 'Chhattisgarh',
  uttarakhand: 'Uttarakhand',
  'himachal pradesh': 'Himachal Pradesh',
  'jammu & kashmir': 'Jammu & Kashmir',
  'jammu and kashmir': 'Jammu & Kashmir',
  goa: 'Goa',
  sikkim: 'Sikkim',
  tripura: 'Tripura',
  meghalaya: 'Meghalaya',
  manipur: 'Manipur',
  mizoram: 'Mizoram',
  nagaland: 'Nagaland',
  'arunachal pradesh': 'Arunachal Pradesh',
  chandigarh: 'Chandigarh',
  puducherry: 'Puducherry',
  pondicherry: 'Puducherry',
  ladakh: 'Ladakh',
  lakshadweep: 'Lakshadweep',
  'andaman & nicobar': 'Andaman & Nicobar',
  'andaman and nicobar': 'Andaman & Nicobar',
  'andaman and nicobar islands': 'Andaman & Nicobar',
  'dadra and nagar haveli and daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  orissa: 'Odisha',
  uttaranchal: 'Uttarakhand',
};

export function resolveIndianStateFromRow(rawState?: string | null, rawCity?: string | null): string {
  const s = (rawState || '').trim().toLowerCase();
  const c = (rawCity || '').trim().toLowerCase();
  return KNOWN_INDIAN_STATES[s] ?? INDIAN_CITY_TO_STATE[c] ?? '';
}

function computePeriodComparisonFromMonths(months: MonthlyRevenuePoint[]): PeriodComparisonSummary {
  if (months.length < 2) {
    return {
      available: false,
      currentLabel: months[0]?.month ?? 'Current Period',
      previousLabel: 'Prior Period',
      currentRevenue: months[0]?.netRevenue ?? 0,
      previousRevenue: 0,
      revenueDeltaPct: null,
      currentOrders: months[0]?.orders ?? 0,
      previousOrders: 0,
      ordersDeltaPct: null,
      currentAov: months[0] && months[0].orders > 0 ? months[0].netRevenue / months[0].orders : 0,
      previousAov: 0,
      aovDeltaPct: null,
      currentCustomers: months[0]?.activeCustomers ?? null,
      previousCustomers: null,
      customersDeltaPct: null,
      note: 'At least 2 monthly periods are needed to calculate period-over-period changes.',
    };
  }

  const useQuarterly = months.length >= 6;
  const curSlice = useQuarterly ? months.slice(-3) : [months[months.length - 1]];
  const prevSlice = useQuarterly ? months.slice(-6, -3) : [months[months.length - 2]];

  const curLabel = useQuarterly
    ? `${curSlice[0].month} to ${curSlice[curSlice.length - 1].month}`
    : curSlice[0].month;
  const prevLabel = useQuarterly
    ? `${prevSlice[0].month} to ${prevSlice[prevSlice.length - 1].month}`
    : prevSlice[0].month;

  const curRev = curSlice.reduce((s, m) => s + m.netRevenue, 0);
  const prevRev = prevSlice.reduce((s, m) => s + m.netRevenue, 0);
  const curOrders = curSlice.reduce((s, m) => s + m.orders, 0);
  const prevOrders = prevSlice.reduce((s, m) => s + m.orders, 0);
  const curAov = curOrders > 0 ? curRev / curOrders : 0;
  const prevAov = prevOrders > 0 ? prevRev / prevOrders : 0;

  const hasActiveCust = curSlice.every((m) => typeof m.activeCustomers === 'number') &&
    prevSlice.every((m) => typeof m.activeCustomers === 'number');
  const curCust = hasActiveCust
    ? Math.round(curSlice.reduce((s, m) => s + (m.activeCustomers ?? 0), 0) / curSlice.length)
    : null;
  const prevCust = hasActiveCust
    ? Math.round(prevSlice.reduce((s, m) => s + (m.activeCustomers ?? 0), 0) / prevSlice.length)
    : null;

  const pct = (c: number, p: number): number | null =>
    p !== 0 ? Math.round(((c - p) / Math.abs(p)) * 1000) / 10 : null;

  return {
    available: true,
    currentLabel: curLabel,
    previousLabel: prevLabel,
    currentRevenue: Math.round(curRev * 100) / 100,
    previousRevenue: Math.round(prevRev * 100) / 100,
    revenueDeltaPct: pct(curRev, prevRev),
    currentOrders: curOrders,
    previousOrders: prevOrders,
    ordersDeltaPct: pct(curOrders, prevOrders),
    currentAov: Math.round(curAov * 100) / 100,
    previousAov: Math.round(prevAov * 100) / 100,
    aovDeltaPct: pct(curAov, prevAov),
    currentCustomers: curCust,
    previousCustomers: prevCust,
    customersDeltaPct: curCust !== null && prevCust !== null ? pct(curCust, prevCust) : null,
    note: useQuarterly
      ? `Comparing latest 3 months (${curLabel}) vs prior 3 months (${prevLabel}).`
      : `Comparing latest month (${curLabel}) vs previous month (${prevLabel}).`,
  };
}

function buildActionCenterSignals(params: {
  datasetName: string;
  sym: string;
  code: string | null;
  periodComparison: PeriodComparisonSummary;
  products: ProductRecord[];
  segments: SegmentDefinition[];
  locations: LocationRevenueRecord[];
  categories: CategoryRecord[];
  paymentMethods: PaymentMethodRecord[];
  repeatRatePct: number;
  oneTimeBuyers: number;
  medianGapDays: number | null;
}): BusinessActionSignal[] {
  const {
    datasetName,
    sym,
    code,
    periodComparison,
    products,
    segments,
    locations,
    categories,
    paymentMethods,
    repeatRatePct,
    oneTimeBuyers,
    medianGapDays,
  } = params;
  const signals: BusinessActionSignal[] = [];

  // 1. Revenue Decline / Trajectory
  if (periodComparison.available && periodComparison.revenueDeltaPct !== null) {
    const delta = periodComparison.revenueDeltaPct;
    const isDrop = delta < 0;
    signals.push({
      id: 'sig-revenue',
      topic: 'Revenue Decline',
      tone: isDrop ? 'warning' : 'positive',
      headline: isDrop
        ? `Revenue slipped ${Math.abs(delta).toFixed(1)}% in the latest window`
        : `Revenue grew +${delta.toFixed(1)}% in the latest window`,
      metricLabel: `${periodComparison.currentLabel} vs ${periodComparison.previousLabel}`,
      metricValue: `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%`,
      detail: `${formatMoney(periodComparison.currentRevenue, sym, 0, code)} vs ${formatMoney(periodComparison.previousRevenue, sym, 0, code)} in the prior period across ${periodComparison.currentOrders.toLocaleString()} orders.`,
      recommendedAction: isDrop
        ? 'Audit top categories and launch targeted win-back offers to overdue buyers immediately.'
        : 'Sustain momentum by cross-selling top categories to Recent & Potential Loyalist shoppers.',
      targetPage: 'dashboard',
    });
  }

  // 2. High-Performing Product
  if (products.length > 0) {
    const topProd = products[0];
    signals.push({
      id: 'sig-top-product',
      topic: 'High-Performing Product',
      tone: 'positive',
      headline: `${topProd.description} leads revenue`,
      metricLabel: 'Net Product Revenue',
      metricValue: formatMoney(topProd.netRevenue, sym, 0, code),
      detail: `${topProd.netUnits.toLocaleString()} net units across ${topProd.invoices.toLocaleString()} orders (${topProd.returnRatePct.toFixed(1)}% return rate).`,
      recommendedAction: 'Feature this hero SKU in homepage bundles and use it as an anchor for repeat-purchase promotions.',
      targetPage: 'dashboard',
    });
  }

  // 3. Low-Performing / High-Return Product
  if (products.length > 1) {
    const highReturn = [...products].sort((a, b) => b.returnRatePct - a.returnRatePct)[0];
    const lowRev = products[products.length - 1];
    const useReturn = highReturn && highReturn.returnRatePct >= 2.0;
    const chosen = useReturn ? highReturn : lowRev;
    signals.push({
      id: 'sig-low-product',
      topic: 'Low-Performing Product',
      tone: 'warning',
      headline: useReturn
        ? `High return drag on ${chosen.description}`
        : `Slowest traction on ${chosen.description}`,
      metricLabel: useReturn ? 'Return Rate' : 'Net Product Revenue',
      metricValue: useReturn
        ? `${chosen.returnRatePct.toFixed(2)}%`
        : formatMoney(chosen.netRevenue, sym, 0, code),
      detail: useReturn
        ? `${formatMoney(chosen.refundValue, sym, 0, code)} refunded against ${formatMoney(chosen.grossRevenue, sym, 0, code)} gross sales.`
        : `Only ${chosen.netUnits.toLocaleString()} net units moved across ${chosen.invoices.toLocaleString()} invoices.`,
      recommendedAction: useReturn
        ? 'Review product quality notes, sizing/packaging expectations, and supplier defects to curb refunds.'
        : 'Bundle slow-moving stock with hero SKUs or test limited-time clearance pricing.',
      targetPage: 'dashboard',
    });
  }

  // 4. High-Value Customers
  const champs = segments.find((s) => s.key === 'champions');
  if (champs && champs.customers > 0) {
    signals.push({
      id: 'sig-vip',
      topic: 'High-Value Customers',
      tone: 'positive',
      headline: `${champs.customers.toLocaleString()} Champions anchor revenue`,
      metricLabel: 'Segment Revenue Share',
      metricValue: `${champs.revenueSharePct.toFixed(1)}%`,
      detail: `Champions represent ${champs.sharePct.toFixed(1)}% of buyers but generate ${formatMoney(champs.totalRevenue, sym, 0, code)} (avg ${formatMoney(champs.avgMonetary, sym, 0, code)}/customer).`,
      recommendedAction: 'Protect VIP loyalty with early-access previews, priority service, and referral rewards instead of broad discounting.',
      targetPage: 'segmentation',
    });
  }

  // 5. Customers at Risk
  const riskSegs = segments.filter((s) => s.key === 'at_risk' || s.key === 'cannot_lose_them');
  const riskCount = riskSegs.reduce((s, x) => s + x.customers, 0);
  const riskRev = riskSegs.reduce((s, x) => s + x.totalRevenue, 0);
  if (riskCount > 0) {
    signals.push({
      id: 'sig-risk',
      topic: 'Customers at Risk',
      tone: 'warning',
      headline: `${riskCount.toLocaleString()} frequent buyers are slipping away`,
      metricLabel: 'Historical Spend at Risk',
      metricValue: formatMoney(riskRev, sym, 0, code),
      detail: `Combined At Risk and Cannot Lose Them tiers need proactive win-back outreach before churning permanently.`,
      recommendedAction: 'Launch a targeted win-back campaign in Retention & Marketing and inspect top overdue accounts in Predictive Analytics.',
      targetPage: 'predictive-analytics',
    });
  }

  // 6. Repeat Purchase Opportunity
  signals.push({
    id: 'sig-repeat',
    topic: 'Repeat Purchase Opportunity',
    tone: 'opportunity',
    headline: `${oneTimeBuyers.toLocaleString()} one-time buyers ready for 2nd order`,
    metricLabel: 'Repeat Purchase Rate',
    metricValue: `${repeatRatePct.toFixed(1)}%`,
    detail:
      medianGapDays !== null
        ? `Repeat buyers reorder every ~${medianGapDays.toFixed(0)} days (median). Triggering follow-ups near day ${Math.max(14, Math.round(medianGapDays * 0.85))} boosts conversion.`
        : `Converting one-time buyers in ${datasetName} into repeat customers is the fastest lever to lift lifetime value.`,
    recommendedAction: 'Send an automated second-order replenishment offer to New, Promising, and About to Sleep segments.',
    targetPage: 'retention-marketing',
  });

  // 7. Regional Growth Opportunity
  if (locations.length >= 2) {
    const leader = locations[0];
    const runnerUp = locations[1];
    signals.push({
      id: 'sig-region',
      topic: 'Regional Growth Opportunity',
      tone: 'opportunity',
      headline: `${leader.location} leads; ${runnerUp.location} is top expansion market`,
      metricLabel: `${leader.location} Share`,
      metricValue: `${leader.sharePct.toFixed(1)}%`,
      detail: `${leader.location} contributes ${formatMoney(leader.netRevenue, sym, 0, code)} (${leader.customers.toLocaleString()} buyers), followed by ${runnerUp.location} at ${formatMoney(runnerUp.netRevenue, sym, 0, code)}.`,
      recommendedAction: `Replicate ${leader.location}'s top product assortments in ${runnerUp.location} and emerging tier-2 cities.`,
      targetPage: 'dashboard',
    });
  }

  // 8. Marketing Opportunity
  const topCat = categories[0];
  const topPay = paymentMethods[0];
  if (topCat || topPay) {
    signals.push({
      id: 'sig-marketing',
      topic: 'Marketing Opportunity',
      tone: 'opportunity',
      headline: topCat
        ? `${topCat.category} + ${topPay ? topPay.paymentMethod : 'repeat bundles'} drive conversion`
        : `${topPay!.paymentMethod} leads checkout share`,
      metricLabel: topCat ? 'Top Category Share' : 'Top Payment Share',
      metricValue: topCat ? `${topCat.sharePct.toFixed(1)}%` : `${topPay!.sharePct.toFixed(1)}%`,
      detail: topCat
        ? `${topCat.category} generated ${formatMoney(topCat.netRevenue, sym, 0, code)} across ${topCat.orders.toLocaleString()} orders${topPay ? `; ${topPay.paymentMethod} accounts for ${topPay.sharePct.toFixed(1)}% of spend` : ''}.`
        : `${topPay!.paymentMethod} drives ${formatMoney(topPay!.netRevenue, sym, 0, code)} with an AOV of ${formatMoney(topPay!.aov, sym, 0, code)}.`,
      recommendedAction: topPay
        ? `Co-promote ${topPay.paymentMethod} instant cashback with curated category bundles in the Campaign Simulator.`
        : 'Promote high-margin category cross-sell bundles to Potential Loyalists.',
      targetPage: 'retention-marketing',
    });
  }

  return signals;
}

export function formatIndianNumber(value: number, decimals = 0): string {
  const num = Number.isFinite(value) ? value : 0;
  const sign = num < 0 ? '-' : '';
  const absFormatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${absFormatted}`;
}

export function formatMoney(
  amount: number,
  currencySymbol: string,
  decimals = 0,
  currencyCode?: string | null,
  compact = false
): string {
  const sym = currencySymbol ?? '';
  const isInr =
    (currencyCode ?? '').toUpperCase() === 'INR' || sym.includes('₹');
  const sign = amount < 0 ? '-' : '';
  const absVal = Math.abs(Number.isFinite(amount) ? amount : 0);

  if (compact && isInr) {
    if (absVal >= 1e7) {
      return `${sign}${sym}${(absVal / 1e7).toFixed(2)} crore`;
    }
    if (absVal >= 1e5) {
      return `${sign}${sym}${(absVal / 1e5).toFixed(2)} lakh`;
    }
  } else if (compact) {
    if (absVal >= 1e6) {
      return `${sign}${sym}${(absVal / 1e6).toFixed(2)}M`;
    }
    if (absVal >= 1e3) {
      return `${sign}${sym}${(absVal / 1e3).toFixed(1)}K`;
    }
  }

  const formatted = isInr
    ? Math.abs(amount).toLocaleString('en-IN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    : Math.abs(amount).toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
  return `${sign}${sym}${formatted}`;
}

export function getCurrencySymbolForCode(code: string | null, customSymbol?: string): string {
  if (!code) return '';
  if (customSymbol) return customSymbol;
  const found = SUPPORTED_CURRENCIES.find((c) => c.code === code.toUpperCase());
  return found ? found.symbol : `${code.toUpperCase()} `;
}

function normalizeColName(name: string): string {
  return name.trim().toLowerCase().replace(/[\s_\-]+/g, '');
}

export function detectColumns(headers: string[]): Record<CanonicalField, string | null> {
  const normalizedMap = new Map<string, string>();
  for (const h of headers) {
    const key = normalizeColName(h);
    if (!normalizedMap.has(key)) {
      normalizedMap.set(key, h);
    }
  }
  const used = new Set<string>();
  const result = {} as Record<CanonicalField, string | null>;
  (Object.keys(COLUMN_ALIASES) as CanonicalField[]).forEach((canonical) => {
    let found: string | null = null;
    for (const alias of COLUMN_ALIASES[canonical]) {
      const candidate = normalizedMap.get(normalizeColName(alias));
      if (candidate && !used.has(candidate)) {
        found = candidate;
        used.add(candidate);
        break;
      }
    }
    result[canonical] = found;
  });
  return result;
}

export function parseCsvFull(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const cleanText = text.replace(/^\uFEFF/, '');
  const firstNewline = cleanText.search(/\r?\n/);
  const sampleLine = firstNewline >= 0 ? cleanText.slice(0, firstNewline) : cleanText.slice(0, 2000);

  const delimiters = [',', ';', '\t', '|'];
  let bestDelim = ',';
  let bestScore = 0;
  for (const d of delimiters) {
    const count = sampleLine.split(d).length - 1;
    if (count > bestScore) {
      bestScore = count;
      bestDelim = d;
    }
  }

  const parsedRows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === bestDelim) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) parsedRows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) parsedRows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }
  if (currentCell !== '' || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c !== '')) parsedRows.push(currentRow);
  }

  if (parsedRows.length === 0) return { headers: [], rows: [] };
  const headers = parsedRows[0].map((h, idx) => h || `Column_${idx + 1}`);
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < parsedRows.length; r++) {
    const raw = parsedRows[r];
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = raw[c] ?? '';
    }
    rows.push(obj);
  }
  return { headers, rows };
}

function detectDayFirstColumn(rawRows: Record<string, string>[], dateCol: string): boolean {
  let dayFirstEvidence = false;
  let monthFirstEvidence = false;
  const limit = Math.min(rawRows.length, 300);
  for (let i = 0; i < limit; i++) {
    const val = (rawRows[i][dateCol] ?? '').trim();
    const m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:\s|$)/.exec(val);
    if (!m) continue;
    const first = Number(m[1]);
    const second = Number(m[2]);
    if (first > 12 && second <= 12) dayFirstEvidence = true;
    if (second > 12 && first <= 12) monthFirstEvidence = true;
  }
  return dayFirstEvidence && !monthFirstEvidence;
}

function parseFlexibleDate(raw: string, preferDayFirst = false): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY/MM/DD (with optional time)
  const isoLike = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[T\s].*)?$/.exec(trimmed);
  if (isoLike) {
    const y = Number(isoLike[1]);
    const m = Number(isoLike[2]);
    const d = Number(isoLike[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (!Number.isNaN(dt.getTime()) && dt.getUTCMonth() === m - 1) return dt;
    }
  }

  // DD/MM/YYYY, DD-MM-YYYY, or MM/DD/YYYY
  const slashMatch = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:\s+.*)?$/.exec(trimmed);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    let y = Number(slashMatch[3]);
    if (y < 100) y += 2000;
    const useDayFirst = a > 12 || (preferDayFirst && b <= 12);
    const day = useDayFirst ? a : b;
    const month = useDayFirst ? b : a;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const dt = new Date(Date.UTC(y, month - 1, day));
      if (!Number.isNaN(dt.getTime()) && dt.getUTCMonth() === month - 1) return dt;
    }
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseNumericPrice(raw: string): number {
  const cleaned = raw.replace(/[₹$£€%,\s]/g, '').trim();
  if (!cleaned) return Number.NaN;
  return Number(cleaned);
}

function normalizeCustomerId(raw: string): string {
  const trimmed = raw.trim().replace(/\.0+$/, '');
  const lower = trimmed.toLowerCase();
  if (!trimmed || ['nan', 'none', 'null', 'na', '<na>'].includes(lower)) return '';
  return trimmed;
}

export function inspectCurrency(
  rawRows: Record<string, string>[],
  currencyCol: string | null
): {
  status: CurrencyStatus;
  code: string | null;
  symbol: string;
  counts: Record<string, number>;
} {
  if (!currencyCol) {
    return { status: 'unset', code: null, symbol: '', counts: {} };
  }
  const counts: Record<string, number> = {};
  for (const row of rawRows) {
    const raw = (row[currencyCol] ?? '').trim();
    if (!raw || ['nan', 'none', 'null', 'na'].includes(raw.toLowerCase())) continue;
    const code = CURRENCY_ALIASES[raw.toUpperCase()] ?? raw.toUpperCase();
    counts[code] = (counts[code] ?? 0) + 1;
  }
  const distinct = Object.keys(counts);
  if (distinct.length === 0) {
    return { status: 'unset', code: null, symbol: '', counts: {} };
  }
  if (distinct.length === 1) {
    const code = distinct[0];
    return {
      status: 'detected_single',
      code,
      symbol: getCurrencySymbolForCode(code),
      counts,
    };
  }
  return { status: 'mixed_currency', code: null, symbol: '', counts };
}

export function cleanDatasetRows(
  rawRows: Record<string, string>[],
  mapping: Record<CanonicalField, string | null>
): { cleanedRows: CleanTransaction[]; qualitySummary: QualitySummary } {
  const missingReq = REQUIRED_FIELDS.filter(
    (f) => !mapping[f] && !(f === 'UnitPrice' && mapping.TotalAmount)
  );
  if (missingReq.length > 0) {
    throw new Error(`Missing required columns: ${missingReq.join(', ')}`);
  }

  let missingCustomerRows = 0;
  let missingInvoiceRows = 0;
  let invalidDateRows = 0;
  let invalidNumericRows = 0;
  let zeroQtyOrBadPriceRows = 0;
  let duplicatesRemoved = 0;

  const seenExact = new Set<string>();
  const cleanedRows: CleanTransaction[] = [];
  const preferDayFirst = detectDayFirstColumn(rawRows, mapping.InvoiceDate!);

  for (const row of rawRows) {
    const cust = normalizeCustomerId(row[mapping.CustomerID!] ?? '');
    const inv = (row[mapping.InvoiceNo!] ?? '').trim();
    if (!cust) {
      missingCustomerRows++;
      continue;
    }
    if (!inv || ['nan', 'none', 'null', 'na'].includes(inv.toLowerCase())) {
      missingInvoiceRows++;
      continue;
    }
    const dt = parseFlexibleDate(row[mapping.InvoiceDate!] ?? '', preferDayFirst);
    if (!dt) {
      invalidDateRows++;
      continue;
    }
    const qty = Number((row[mapping.Quantity!] ?? '').replace(/,/g, '').trim());
    let price = mapping.UnitPrice ? parseNumericPrice(row[mapping.UnitPrice] ?? '') : Number.NaN;
    const totalAmtRaw = mapping.TotalAmount ? parseNumericPrice(row[mapping.TotalAmount] ?? '') : Number.NaN;
    if (!Number.isFinite(price) && Number.isFinite(totalAmtRaw) && qty !== 0) {
      price = Math.abs(totalAmtRaw / qty);
    }
    if (!Number.isFinite(qty) || !Number.isFinite(price)) {
      invalidNumericRows++;
      continue;
    }
    if (qty === 0 || price <= 0) {
      zeroQtyOrBadPriceRows++;
      continue;
    }

    const rawDiscCell = mapping.Discount ? (row[mapping.Discount] ?? '').trim() : '';
    const discountRaw = mapping.Discount ? parseNumericPrice(rawDiscCell) : 0;
    const discColName = (mapping.Discount ?? '').toLowerCase();
    const isPercentDiscount =
      rawDiscCell.includes('%') ||
      ((discColName.includes('pct') || discColName.includes('percent') || discColName.includes('%')) &&
        Number.isFinite(discountRaw) &&
        discountRaw > 0 &&
        discountRaw <= 100);
    const discount =
      Number.isFinite(discountRaw) && discountRaw > 0
        ? isPercentDiscount
          ? Math.round(Math.abs(qty * price) * (discountRaw / 100) * 10000) / 10000
          : discountRaw
        : 0;
    const stockCode = mapping.StockCode ? (row[mapping.StockCode] ?? '').trim() || 'UNSPECIFIED' : 'UNSPECIFIED';
    const description = mapping.Description ? (row[mapping.Description] ?? '').trim() || 'Item' : 'Item';
    const category = mapping.Category ? (row[mapping.Category] ?? '').trim() || 'Uncategorized' : 'Uncategorized';
    const city = mapping.City ? (row[mapping.City] ?? '').trim() : '';
    const state = mapping.State ? (row[mapping.State] ?? '').trim() : '';
    const country = mapping.Country ? (row[mapping.Country] ?? '').trim() : '';
    const location = city || country || state || 'Unspecified';
    const paymentMethod = mapping.PaymentMethod ? (row[mapping.PaymentMethod] ?? '').trim() || 'Unspecified' : 'Unspecified';
    const rawCur = mapping.Currency ? (row[mapping.Currency] ?? '').trim() : '';
    const currency = rawCur ? (CURRENCY_ALIASES[rawCur.toUpperCase()] ?? rawCur.toUpperCase()) : null;

    let computedNet = Number.isFinite(totalAmtRaw)
      ? totalAmtRaw
      : Math.round((qty * price - (qty > 0 ? discount : 0)) * 10000) / 10000;
    if (qty < 0 && computedNet > 0) {
      computedNet = -Math.abs(computedNet);
    }

    const dateIso = dt.toISOString().slice(0, 10);
    const dedupKey = `${cust}|${inv}|${dateIso}|${qty}|${price}|${stockCode}|${location}`;
    if (seenExact.has(dedupKey)) {
      duplicatesRemoved++;
      continue;
    }
    seenExact.add(dedupKey);

    const isCancelled = /^C(?:\d+|[-_])/.test(inv.toUpperCase());
    const isReturn = qty < 0;

    cleanedRows.push({
      customerId: cust,
      invoiceNo: inv,
      invoiceDate: dateIso,
      timestampMs: new Date(`${dateIso}T00:00:00Z`).getTime(),
      quantity: qty,
      unitPrice: price,
      discount,
      lineTotal: computedNet,
      originalUnitPrice: price,
      originalLineTotal: computedNet,
      originalCurrency: currency,
      stockCode,
      description,
      category,
      city,
      state,
      location,
      paymentMethod,
      currency,
      isCancelled,
      isReturn,
    });
  }

  if (cleanedRows.length === 0) {
    throw new Error(
      'No valid rows remain after removing missing Customer IDs, invalid dates, or non-positive prices.'
    );
  }

  const returnRows = cleanedRows.filter((r) => r.isReturn).length;
  const cancelledInvoiceRows = cleanedRows.filter((r) => r.isCancelled).length;
  const uniqueCustomers = new Set(cleanedRows.map((r) => r.customerId)).size;
  const uniqueCompletedInvoices = new Set(
    cleanedRows.filter((r) => !r.isCancelled && !r.isReturn).map((r) => r.invoiceNo)
  ).size;
  const sortedDates = cleanedRows.map((r) => r.invoiceDate).sort();

  const warnings: string[] = [];
  if (missingCustomerRows > 0) {
    warnings.push(`${missingCustomerRows.toLocaleString()} rows lacked a Customer ID and were excluded.`);
  }
  if (duplicatesRemoved > 0) {
    warnings.push(`${duplicatesRemoved.toLocaleString()} exact duplicate rows were removed.`);
  }
  if (returnRows > 0 || cancelledInvoiceRows > 0) {
    warnings.push(
      `Retained ${returnRows.toLocaleString()} return rows and ${cancelledInvoiceRows.toLocaleString()} cancellation rows as net revenue adjustments.`
    );
  }

  const sourceRows = rawRows.length;
  const cleanRowsCount = cleanedRows.length;
  return {
    cleanedRows,
    qualitySummary: {
      sourceRows,
      cleanRows: cleanRowsCount,
      retentionPct: sourceRows > 0 ? Math.round((cleanRowsCount / sourceRows) * 1000) / 10 : 0,
      missingCustomerRows,
      missingInvoiceRows,
      invalidDateRows,
      invalidNumericRows,
      zeroQtyOrBadPriceRows,
      duplicatesRemoved,
      returnRows,
      cancelledInvoiceRows,
      uniqueCustomers,
      uniqueCompletedInvoices,
      dateMin: sortedDates[0] ?? '',
      dateMax: sortedDates[sortedDates.length - 1] ?? '',
      warnings,
      breakdown: [
        { label: 'Clean Retained Rows', count: cleanRowsCount },
        { label: 'Missing Customer ID', count: missingCustomerRows },
        { label: 'Missing Invoice / Order ID', count: missingInvoiceRows },
        { label: 'Invalid Dates / Numerics', count: invalidDateRows + invalidNumericRows },
        { label: 'Zero Qty / Price <= 0', count: zeroQtyOrBadPriceRows },
        { label: 'Exact Duplicates Removed', count: duplicatesRemoved },
      ].filter((item) => item.count > 0),
    },
  };
}

export function assignSegmentKey(r: number, f: number, m: number): string {
  if (r >= 4 && f >= 4 && m >= 4) return 'champions';
  if (r >= 3 && f >= 4) return 'loyal_customers';
  if (r <= 2 && f >= 4 && m >= 4) return 'cannot_lose_them';
  if (r <= 2 && f >= 3) return 'at_risk';
  if (r >= 4 && f >= 2 && f <= 3) return 'potential_loyalists';
  if (r === 5 && f === 1) return 'new_customers';
  if (r === 4 && f === 1) return 'promising_customers';
  if (r === 3 && f === 1) return 'about_to_sleep';
  if (r === 3 && f >= 2 && f <= 3) return 'customers_needing_attention';
  if (r === 2 && f <= 2) return 'hibernating';
  return 'lost_customers';
}

function scoreSeries1To5(
  values: number[],
  higherIsBetter: boolean,
  method: ScoringMethod
): number[] {
  const n = values.length;
  if (n === 0) return [];
  const distinct = new Set(values).size;
  if (distinct <= 1) return values.map(() => 3);

  const indexed = values.map((v, i) => ({ v, i }));
  indexed.sort((a, b) => (higherIsBetter ? a.v - b.v : b.v - a.v));

  const scores = new Array<number>(n).fill(3);
  if (method === 'quantile') {
    for (let pos = 0; pos < n; pos++) {
      const score = Math.min(5, Math.max(1, Math.floor((pos / n) * 5) + 1));
      scores[indexed[pos].i] = score;
    }
    return scores;
  }

  let idx = 0;
  while (idx < n) {
    let end = idx;
    while (end + 1 < n && indexed[end + 1].v === indexed[idx].v) {
      end++;
    }
    const avgRank1Based = (idx + 1 + (end + 1)) / 2;
    const pct = avgRank1Based / n;
    const score = Math.min(5, Math.max(1, Math.ceil(pct * 5)));
    for (let k = idx; k <= end; k++) {
      scores[indexed[k].i] = score;
    }
    idx = end + 1;
  }
  return scores;
}

export function computeKMeansAnalysis(
  customers: SampleCustomer[],
  kClusters: number
): { profiles: ClusterProfile[]; elbow: ElbowPoint[] } {
  if (customers.length < 3) {
    return { profiles: [], elbow: [] };
  }
  const signedLog = (v: number) => Math.sign(v) * Math.log1p(Math.abs(v));
  const rawVecs = customers.map((c) => [
    signedLog(c.recency),
    signedLog(c.frequency),
    signedLog(c.monetary),
  ]);

  const means = [0, 1, 2].map((d) => rawVecs.reduce((s, v) => s + v[d], 0) / rawVecs.length);
  const stds = [0, 1, 2].map((d) => {
    const variance = rawVecs.reduce((s, v) => s + (v[d] - means[d]) ** 2, 0) / rawVecs.length;
    return Math.sqrt(variance) || 1;
  });
  const scaled = rawVecs.map((v) => v.map((x, d) => (x - means[d]) / stds[d]));

  const runForK = (k: number) => {
    const effK = Math.min(k, customers.length - 1);
    if (effK < 2) return null;
    const step = Math.max(1, Math.floor(scaled.length / effK));
    const centroids = Array.from({ length: effK }, (_, idx) => [...scaled[(idx * step) % scaled.length]]);
    const assignments = new Array<number>(scaled.length).fill(0);

    for (let iter = 0; iter < 14; iter++) {
      let changed = false;
      for (let i = 0; i < scaled.length; i++) {
        let bestC = 0;
        let bestDist = Infinity;
        for (let c = 0; c < effK; c++) {
          const dist =
            (scaled[i][0] - centroids[c][0]) ** 2 +
            (scaled[i][1] - centroids[c][1]) ** 2 +
            (scaled[i][2] - centroids[c][2]) ** 2;
          if (dist < bestDist) {
            bestDist = dist;
            bestC = c;
          }
        }
        if (assignments[i] !== bestC) {
          assignments[i] = bestC;
          changed = true;
        }
      }
      const sums = Array.from({ length: effK }, () => [0, 0, 0]);
      const counts = new Array<number>(effK).fill(0);
      for (let i = 0; i < scaled.length; i++) {
        const c = assignments[i];
        counts[c]++;
        sums[c][0] += scaled[i][0];
        sums[c][1] += scaled[i][1];
        sums[c][2] += scaled[i][2];
      }
      for (let c = 0; c < effK; c++) {
        if (counts[c] > 0) {
          centroids[c] = [sums[c][0] / counts[c], sums[c][1] / counts[c], sums[c][2] / counts[c]];
        }
      }
      if (!changed) break;
    }

    let inertia = 0;
    for (let i = 0; i < scaled.length; i++) {
      const c = assignments[i];
      inertia +=
        (scaled[i][0] - centroids[c][0]) ** 2 +
        (scaled[i][1] - centroids[c][1]) ** 2 +
        (scaled[i][2] - centroids[c][2]) ** 2;
    }

    const sampleSize = Math.min(scaled.length, 120);
    let silSum = 0;
    for (let i = 0; i < sampleSize; i++) {
      const myC = assignments[i];
      let aSum = 0;
      let aCnt = 0;
      const bSums = new Map<number, { sum: number; cnt: number }>();
      for (let j = 0; j < sampleSize; j++) {
        if (i === j) continue;
        const d = Math.sqrt(
          (scaled[i][0] - scaled[j][0]) ** 2 +
            (scaled[i][1] - scaled[j][1]) ** 2 +
            (scaled[i][2] - scaled[j][2]) ** 2
        );
        const cj = assignments[j];
        if (cj === myC) {
          aSum += d;
          aCnt++;
        } else {
          const prev = bSums.get(cj) ?? { sum: 0, cnt: 0 };
          prev.sum += d;
          prev.cnt++;
          bSums.set(cj, prev);
        }
      }
      const a = aCnt > 0 ? aSum / aCnt : 0;
      let b = Infinity;
      for (const v of bSums.values()) {
        b = Math.min(b, v.sum / v.cnt);
      }
      const denom = Math.max(a, b);
      silSum += Number.isFinite(b) && denom > 0 ? (b - a) / denom : 0;
    }

    const silhouette = Math.round((silSum / sampleSize) * 1000) / 1000;
    const calinski =
      inertia > 0
        ? Math.round((((scaled.length - effK) / (effK - 1)) * (scaled.length * 3)) / inertia * 100) / 100
        : 0;
    return { effK, assignments, inertia: Math.round(inertia * 100) / 100, silhouette, calinski };
  };

  const maxK = Math.min(8, customers.length - 1);
  const elbow: ElbowPoint[] = [];
  let chosenRun = null as ReturnType<typeof runForK>;
  for (let k = 2; k <= maxK; k++) {
    const res = runForK(k);
    if (!res) continue;
    elbow.push({ k, inertia: res.inertia, silhouette: res.silhouette, calinski: res.calinski });
    if (k === Math.min(kClusters, maxK)) {
      chosenRun = res;
    }
  }
  if (!chosenRun && elbow.length > 0) {
    chosenRun = runForK(elbow[0].k);
  }

  const profiles: ClusterProfile[] = [];
  if (chosenRun) {
    const medRec = [...customers].sort((a, b) => a.recency - b.recency)[Math.floor(customers.length / 2)].recency;
    const medFreq = [...customers].sort((a, b) => a.frequency - b.frequency)[Math.floor(customers.length / 2)].frequency;
    const medMon = [...customers].sort((a, b) => a.monetary - b.monetary)[Math.floor(customers.length / 2)].monetary;

    for (let c = 0; c < chosenRun.effK; c++) {
      const members = customers.filter((_, idx) => chosenRun!.assignments[idx] === c);
      if (members.length === 0) continue;
      const avgRecency = Math.round((members.reduce((s, m) => s + m.recency, 0) / members.length) * 10) / 10;
      const avgFrequency = Math.round((members.reduce((s, m) => s + m.frequency, 0) / members.length) * 10) / 10;
      const avgMonetary = Math.round(members.reduce((s, m) => s + m.monetary, 0) / members.length);
      const profile = `${avgRecency <= medRec ? 'Recent' : 'Lapsed'} · ${
        avgFrequency >= medFreq ? 'Frequent' : 'Infrequent'
      } · ${avgMonetary >= medMon ? 'High-Spend' : 'Low-Spend'}`;
      profiles.push({
        cluster: c,
        profile,
        customers: members.length,
        avgRecency,
        avgFrequency,
        avgMonetary,
      });
    }
    profiles.sort((a, b) => b.avgMonetary - a.avgMonetary);
  }
  return { profiles, elbow };
}

function seededRand(seedState: { s: number }): number {
  seedState.s = (seedState.s * 1664525 + 1013904223) >>> 0;
  return seedState.s / 4294967296;
}

export function createIndianDemoDataset(): DatasetRecord {
  const rng = { s: 20260360 };
  const cities: [string, string][] = [
    ['Mumbai', 'Maharashtra'],
    ['Bengaluru', 'Karnataka'],
    ['Delhi', 'Delhi NCR'],
    ['Hyderabad', 'Telangana'],
    ['Pune', 'Maharashtra'],
    ['Chennai', 'Tamil Nadu'],
    ['Ahmedabad', 'Gujarat'],
    ['Kolkata', 'West Bengal'],
    ['Jaipur', 'Rajasthan'],
    ['Surat', 'Gujarat'],
  ];
  const catalog: { code: string; name: string; category: string; price: number }[] = [
    { code: 'IN-GRO-101', name: 'Basmati Rice Premium 5kg', category: 'Groceries & Staples', price: 625 },
    { code: 'IN-GRO-102', name: 'Whole Wheat Atta 10kg', category: 'Groceries & Staples', price: 465 },
    { code: 'IN-GRO-103', name: 'Cold Pressed Groundnut Oil 2L', category: 'Groceries & Staples', price: 540 },
    { code: 'IN-PKG-201', name: 'Artisan Masala & Spice Combo', category: 'Packaged Foods', price: 320 },
    { code: 'IN-PKG-202', name: 'Roasted Dry Fruits Tin 500g', category: 'Packaged Foods', price: 780 },
    { code: 'IN-BEV-301', name: 'Darjeeling First Flush Tea 250g', category: 'Beverages', price: 390 },
    { code: 'IN-BEV-302', name: 'Filter Coffee Roast 500g', category: 'Beverages', price: 420 },
    { code: 'IN-PER-401', name: 'Ayurvedic Herbal Hair & Skin Kit', category: 'Personal Care', price: 690 },
    { code: 'IN-PER-402', name: 'Organic Aloe Hydration Gel', category: 'Personal Care', price: 280 },
    { code: 'IN-HOM-501', name: 'Stainless Steel Masala Dabba', category: 'Home & Kitchen', price: 890 },
    { code: 'IN-HOM-502', name: 'Tri-Ply Frypan 24cm', category: 'Home & Kitchen', price: 1450 },
    { code: 'IN-APP-601', name: 'Handloom Cotton Kurta Set', category: 'Apparel', price: 1650 },
    { code: 'IN-ELC-701', name: 'Fast USB-C Braided Charger Kit', category: 'Electronics Accessories', price: 990 },
    { code: 'IN-ELC-702', name: 'Smart LED Desk Lamp', category: 'Electronics Accessories', price: 1320 },
  ];
  const payments = ['UPI', 'UPI', 'Credit Card', 'Debit Card', 'Cash', 'NetBanking'];

  const startMs = new Date('2025-01-05T00:00:00Z').getTime();
  const endMs = new Date('2026-02-26T00:00:00Z').getTime();
  const totalDays = Math.round((endMs - startMs) / 86400000);

  const cleanedRows: CleanTransaction[] = [];
  let invoiceSeq = 900100;

  for (let cIdx = 1; cIdx <= 180; cIdx++) {
    const custId = `IND${String(1000 + cIdx)}`;
    const [city, state] = cities[Math.floor(seededRand(rng) * cities.length)];
    const preferredPay = payments[Math.floor(seededRand(rng) * payments.length)];

    const archetypeRoll = seededRand(rng);
    let orderCount = 1;
    let firstDayOffset = Math.floor(seededRand(rng) * 90);
    let maxActiveDay = totalDays;

    if (archetypeRoll < 0.22) {
      // Champions / frequent loyal
      orderCount = 8 + Math.floor(seededRand(rng) * 8);
      firstDayOffset = Math.floor(seededRand(rng) * 45);
    } else if (archetypeRoll < 0.42) {
      // Loyal / steady repeaters
      orderCount = 4 + Math.floor(seededRand(rng) * 5);
      firstDayOffset = Math.floor(seededRand(rng) * 100);
    } else if (archetypeRoll < 0.62) {
      // At risk / cannot lose (active earlier, stopped 110-210 days ago)
      orderCount = 3 + Math.floor(seededRand(rng) * 5);
      firstDayOffset = Math.floor(seededRand(rng) * 45);
      maxActiveDay = totalDays - (110 + Math.floor(seededRand(rng) * 100));
    } else if (archetypeRoll < 0.80) {
      // Hibernating / lost (early 1-2 orders)
      orderCount = 1 + Math.floor(seededRand(rng) * 2);
      firstDayOffset = 20 + Math.floor(seededRand(rng) * 120);
      maxActiveDay = Math.min(totalDays - 135, firstDayOffset + 60);
    } else {
      // Recent / promising / about to sleep
      orderCount = 1 + Math.floor(seededRand(rng) * 3);
      firstDayOffset = totalDays - (5 + Math.floor(seededRand(rng) * 75));
    }

    const span = Math.max(10, maxActiveDay - firstDayOffset);
    for (let o = 0; o < orderCount; o++) {
      invoiceSeq++;
      const invNo = `INV-${invoiceSeq}`;
      const dayOffset =
        orderCount === 1
          ? Math.min(totalDays, Math.max(0, firstDayOffset))
          : Math.min(
              totalDays,
              Math.max(
                0,
                Math.round(firstDayOffset + (o / (orderCount - 1)) * span + (seededRand(rng) - 0.5) * 10)
              )
            );
      const tsMs = startMs + dayOffset * 86400000;
      const dateStr = new Date(tsMs).toISOString().slice(0, 10);
      const lineItems = 1 + Math.floor(seededRand(rng) * 3);
      const usedSku = new Set<string>();

      for (let li = 0; li < lineItems; li++) {
        const sku = catalog[Math.floor(seededRand(rng) * catalog.length)];
        if (usedSku.has(sku.code)) continue;
        usedSku.add(sku.code);
        const qty = 1 + Math.floor(seededRand(rng) * (archetypeRoll < 0.22 ? 5 : 3));
        const discount = seededRand(rng) < 0.35 ? Math.round(sku.price * qty * 0.08) : 0;
        const lineTotal = Math.round((qty * sku.price - discount) * 100) / 100;

        cleanedRows.push({
          customerId: custId,
          invoiceNo: invNo,
          invoiceDate: dateStr,
          timestampMs: tsMs,
          quantity: qty,
          unitPrice: sku.price,
          discount,
          lineTotal,
          originalUnitPrice: sku.price,
          originalLineTotal: lineTotal,
          originalCurrency: 'INR',
          stockCode: sku.code,
          description: sku.name,
          category: sku.category,
          city,
          state,
          location: city,
          paymentMethod: preferredPay,
          currency: 'INR',
          isCancelled: false,
          isReturn: false,
        });

        // 2.5% return adjustment line
        if (seededRand(rng) < 0.025) {
          const retDate = new Date(Math.min(endMs, tsMs + 4 * 86400000)).toISOString().slice(0, 10);
          cleanedRows.push({
            customerId: custId,
            invoiceNo: `C-${invoiceSeq}`,
            invoiceDate: retDate,
            timestampMs: new Date(`${retDate}T00:00:00Z`).getTime(),
            quantity: -1,
            unitPrice: sku.price,
            discount: 0,
            lineTotal: -sku.price,
            originalUnitPrice: sku.price,
            originalLineTotal: -sku.price,
            originalCurrency: 'INR',
            stockCode: sku.code,
            description: sku.name,
            category: sku.category,
            city,
            state,
            location: city,
            paymentMethod: preferredPay,
            currency: 'INR',
            isCancelled: true,
            isReturn: true,
          });
        }
      }
    }
  }

  cleanedRows.sort((a, b) => a.timestampMs - b.timestampMs);
  const dates = cleanedRows.map((r) => r.invoiceDate);
  const uniqueCustomers = new Set(cleanedRows.map((r) => r.customerId)).size;
  const uniqueCompletedInvoices = new Set(
    cleanedRows.filter((r) => !r.isCancelled && !r.isReturn).map((r) => r.invoiceNo)
  ).size;
  const returnRows = cleanedRows.filter((r) => r.isReturn).length;
  const cancelledRows = cleanedRows.filter((r) => r.isCancelled).length;

  const mapping: Record<CanonicalField, string | null> = {
    CustomerID: 'CustomerID',
    InvoiceNo: 'InvoiceNo',
    InvoiceDate: 'InvoiceDate',
    Quantity: 'Quantity',
    UnitPrice: 'UnitPrice',
    StockCode: 'StockCode',
    Description: 'Description',
    Category: 'Category',
    City: 'City',
    State: 'State',
    Country: null,
    PaymentMethod: 'PaymentMethod',
    Discount: 'Discount',
    TotalAmount: null,
    Currency: 'Currency',
  };

  return {
    id: 'indian-demo-dataset',
    filename: 'Indian Retail Synthetic Demo (INR)',
    uploadedAt: 'Built-in Synthetic Demo',
    isDemo: true,
    isSyntheticDemo: true,
    rawHeaders: Object.values(mapping).filter(Boolean) as string[],
    rawRows: [],
    columnMapping: mapping,
    sourceCurrencyCode: 'INR',
    currencyCode: 'INR',
    currencySymbol: '₹',
    currencyStatus: 'detected_single',
    currencyCounts: { INR: cleanedRows.length },
    processingStatus: 'clustered',
    cleanedRows,
    qualitySummary: {
      sourceRows: cleanedRows.length,
      cleanRows: cleanedRows.length,
      retentionPct: 100.0,
      missingCustomerRows: 0,
      missingInvoiceRows: 0,
      invalidDateRows: 0,
      invalidNumericRows: 0,
      zeroQtyOrBadPriceRows: 0,
      duplicatesRemoved: 0,
      returnRows,
      cancelledInvoiceRows: cancelledRows,
      uniqueCustomers,
      uniqueCompletedInvoices,
      dateMin: dates[0] ?? '2025-01-05',
      dateMax: dates[dates.length - 1] ?? '2026-02-26',
      warnings: [
        `${SYNTHETIC_DEMO_NOTICE}. Generated deterministically in INR across 180 synthetic customers and 14 months so RFM, Predictive ML, Cohorts, and AI BI run on real transactions.`,
      ],
      breakdown: [
        { label: 'Clean Retained Rows', count: cleanedRows.length },
        { label: 'Returns / C-Invoices (Retained Net)', count: returnRows },
      ],
    },
  };
}

export function createDemoDataset(): DatasetRecord {
  const mapping: Record<CanonicalField, string | null> = {
    CustomerID: 'CustomerID',
    InvoiceNo: 'InvoiceNo',
    InvoiceDate: 'InvoiceDate',
    Quantity: 'Quantity',
    UnitPrice: 'UnitPrice',
    StockCode: 'StockCode',
    Description: 'Description',
    Category: null,
    City: null,
    State: null,
    Country: 'Country',
    PaymentMethod: null,
    Discount: null,
    TotalAmount: null,
    Currency: null,
  };
  return {
    id: 'demo-dataset',
    filename: 'Legacy UK Retail Sample (Summary Demo)',
    uploadedAt: 'Built-in Demo',
    isDemo: true,
    isSyntheticDemo: false,
    rawHeaders: Object.values(mapping).filter(Boolean) as string[],
    rawRows: [],
    columnMapping: mapping,
    sourceCurrencyCode: 'GBP',
    currencyCode: 'GBP',
    currencySymbol: '£',
    currencyStatus: 'user_selected',
    currencyCounts: {},
    processingStatus: 'clustered',
    cleanedRows: [],
    qualitySummary: {
      sourceRows: DEMO_QUALITY.sourceRows,
      cleanRows: DEMO_QUALITY.cleanRows,
      retentionPct: DEMO_QUALITY.retentionPct,
      missingCustomerRows: DEMO_QUALITY.missingCustomerRows,
      missingInvoiceRows: 0,
      invalidDateRows: 0,
      invalidNumericRows: 0,
      zeroQtyOrBadPriceRows: 0,
      duplicatesRemoved: DEMO_QUALITY.duplicatesRemoved,
      returnRows: DEMO_QUALITY.returnRows,
      cancelledInvoiceRows: DEMO_QUALITY.cancelledInvoiceRows,
      uniqueCustomers: 4372,
      uniqueCompletedInvoices: 18532,
      dateMin: '2025-01-01',
      dateMax: '2025-12-09',
      warnings: [
        'DEMO DATA: Summary-only UK demonstration figures. Use the Synthetic Indian Retail Demo or upload your own CSV for live row-level ML churn & category drilldowns.',
      ],
      breakdown: DEMO_QUALITY.breakdown,
    },
  };
}

export function computeDatasetAnalytics(
  dataset: DatasetRecord,
  options?: { referenceDate?: string; scoringMethod?: ScoringMethod }
): ComputedDatasetAnalytics {
  const currencyProvenance = describeCurrencyProvenance({
    sourceCurrencyCode: dataset.sourceCurrencyCode ?? null,
    displayCurrencyCode: dataset.currencyCode,
    displayCurrencySymbol: dataset.currencySymbol,
    currencyStatus: dataset.currencyStatus,
    currencyCounts: dataset.currencyCounts,
    customRates: dataset.customFxRates,
  });

  if (dataset.isDemo && !dataset.isSyntheticDemo && dataset.cleanedRows.length === 0) {
    const fx = getFxRate(
      dataset.sourceCurrencyCode ?? 'GBP',
      dataset.currencyCode ?? 'GBP',
      dataset.customFxRates
    );
    const scale = fx.rate;
    const sc = (val: number) => Math.round(val * scale * 100) / 100;
    const scaledMonths = DEMO_MONTHLY_REVENUE.map((m) => ({
      ...m,
      netRevenue: sc(m.netRevenue),
      countrySplit: Object.fromEntries(
        Object.entries(m.countrySplit).map(([k, v]) => [k, sc(v)])
      ),
    }));
    const scaledProducts = DEMO_TOP_PRODUCTS.map((p) => ({
      ...p,
      netRevenue: sc(p.netRevenue),
      grossRevenue: sc(p.grossRevenue),
      refundValue: sc(p.refundValue),
    }));
    const scaledLocations = DEMO_COUNTRY_REVENUE.map((c) => ({
      location: c.country,
      netRevenue: sc(c.netRevenue),
      orders: c.orders,
      customers: c.customers,
      sharePct: c.sharePct,
    }));
    const scaledSegments = DEMO_SEGMENTS.map((s) => ({
      ...s,
      avgMonetary: sc(s.avgMonetary),
      totalRevenue: sc(s.totalRevenue),
    }));
    const totalRev = scaledMonths.reduce((s, m) => s + m.netRevenue, 0);
    const totalOrders = scaledMonths.reduce((s, m) => s + m.orders, 0);
    return {
      kpis: {
        totalNetRevenue: totalRev,
        grossSalesRevenue: Math.round(totalRev * 1.024),
        refundAmount: Math.round(totalRev * 0.024),
        totalDiscounts: 0,
        totalCompletedOrders: totalOrders,
        completedOrderCustomers: 4339,
        totalCustomers: 4372,
        returnOnlyCustomers: 33,
        aov: totalOrders > 0 ? totalRev / totalOrders : 0,
        repeatRatePct: 65.6,
        avgCustomerSpend: totalRev / 4372,
      },
      monthlyRevenue: scaledMonths,
      periodComparison: computePeriodComparisonFromMonths(scaledMonths),
      locations: scaledLocations,
      indianStates: [],
      indianCities: [],
      indiaMapAvailable: false,
      indiaMapReason:
        'This Legacy UK Retail Sample contains country-level European markets (United Kingdom, Germany, France, EIRE) without Indian state or city columns. Switch to the Indian Retail Synthetic Demo or upload a dataset with Indian State/City fields to view the Interactive India Map.',
      categories: [],
      paymentMethods: [],
      products: scaledProducts,
      hasProductCode: true,
      hasLocation: true,
      hasCategory: false,
      hasPaymentMethod: false,
      paretoDeciles: [
        { decile: 'Top 10%', cumRevenuePct: 58.2 },
        { decile: '20%', cumRevenuePct: 74.6 },
        { decile: '30%', cumRevenuePct: 83.4 },
        { decile: '40%', cumRevenuePct: 89.2 },
        { decile: '50%', cumRevenuePct: 93.1 },
        { decile: '60%', cumRevenuePct: 95.8 },
        { decile: '70%', cumRevenuePct: 97.6 },
        { decile: '80%', cumRevenuePct: 98.8 },
        { decile: '90%', cumRevenuePct: 99.6 },
        { decile: '100%', cumRevenuePct: 100.0 },
      ],
      paretoTop20Pct: 74.6,
      customersFor80Pct: 1134,
      customersFor80SharePct: 26.1,
      customers: DEMO_CUSTOMERS.map((c) => {
        const mon = sc(c.monetary);
        return {
          ...c,
          monetary: mon,
          aov: c.frequency > 0 ? Math.round((mon / c.frequency) * 100) / 100 : 0,
          estimatedHistoricalClv: Math.round(mon),
          estimatedFutureClv12m: sc(c.estimatedFutureClv12m ?? Math.round((c.monetary / Math.max(1, c.frequency)) * 1.4)),
          topProducts: c.topProducts.map((tp) => ({ ...tp, spend: sc(tp.spend) })),
          recentOrders: c.recentOrders.map((ro) => ({ ...ro, total: sc(ro.total) })),
        };
      }),
      segments: scaledSegments,
      rfmHistogram: DEMO_RFM_HISTOGRAM,
      inactivityBuckets: [
        { bucket: '0–30 days', customers: 1320, sharePct: 30.4, revenueAtRisk: 0 },
        { bucket: '31–60 days', customers: 690, sharePct: 15.9, revenueAtRisk: sc(380000) },
        { bucket: '61–90 days', customers: 510, sharePct: 11.8, revenueAtRisk: sc(495000) },
        { bucket: '91–180 days', customers: 1120, sharePct: 25.8, revenueAtRisk: sc(1410000) },
        { bucket: '181+ days', customers: 699, sharePct: 16.1, revenueAtRisk: sc(895000) },
      ],
      repeatStats: {
        oneTimeBuyers: 1494,
        repeatBuyers: 2845,
        avgGapDays: 44.2,
        medianGapDays: 31.0,
      },
      cohorts: DEMO_COHORT_MATRIX,
      insights: [
        {
          title: 'Champions Drive 47.4% of Net RFM Revenue (Demo)',
          body: `912 Champions (21.0% of scored buyers) generated ${formatMoney(sc(3931176), dataset.currencySymbol || '£', 0, dataset.currencyCode)} with an average order frequency of 11.2.`,
        },
        {
          title: '967 High-Priority Customers Require Retention Outreach (Demo)',
          body: '396 Cannot Lose Them and 571 At-Risk customers represent significant historical spend.',
        },
        {
          title: 'Pareto Concentration: Top 20% Generate 74.6% of Revenue (Demo)',
          body: 'Focusing loyalty perks on top deciles safeguards core gross cash flow.',
        },
      ],
      actionCenter: buildActionCenterSignals({
        datasetName: dataset.filename,
        sym: dataset.currencySymbol || '£',
        code: dataset.currencyCode ?? 'GBP',
        periodComparison: computePeriodComparisonFromMonths(scaledMonths),
        products: scaledProducts,
        segments: scaledSegments,
        locations: scaledLocations,
        categories: [],
        paymentMethods: [],
        repeatRatePct: 65.6,
        oneTimeBuyers: 1494,
        medianGapDays: 31.0,
      }),
      currencyProvenance,
      minDate: '2025-01-01',
      maxDate: '2025-12-09',
    };
  }

  const displayCode = dataset.currencyCode;
  const rows = dataset.cleanedRows.map((r) => {
    const origCur = r.originalCurrency ?? r.currency ?? dataset.sourceCurrencyCode ?? displayCode;
    const origLine = r.originalLineTotal ?? r.lineTotal;
    const origUnit = r.originalUnitPrice ?? r.unitPrice;
    return {
      ...r,
      lineTotal: convertMonetaryAmount(origLine, origCur, displayCode, dataset.customFxRates),
      unitPrice: convertMonetaryAmount(origUnit, origCur, displayCode, dataset.customFxRates),
      discount: convertMonetaryAmount(r.discount, origCur, displayCode, dataset.customFxRates),
    };
  });
  const scoringMethod = options?.scoringMethod ?? 'percentile';
  const eligible = rows.filter((r) => !r.isCancelled && !r.isReturn);
  const allCustomersSet = new Set(rows.map((r) => r.customerId));
  const completedCustSet = new Set(eligible.map((r) => r.customerId));
  const totalNetRevenue = rows.reduce((s, r) => s + r.lineTotal, 0);
  const grossSalesRevenue = eligible.reduce((s, r) => s + r.lineTotal, 0);
  const refundAmount = rows
    .filter((r) => r.isReturn)
    .reduce((s, r) => s + Math.abs(r.lineTotal), 0);
  const totalDiscounts = eligible.reduce((s, r) => s + r.discount, 0);
  const totalCompletedOrders = new Set(eligible.map((r) => r.invoiceNo)).size;
  const aov = totalCompletedOrders > 0 ? grossSalesRevenue / totalCompletedOrders : 0;

  // Monthly revenue + active & new customers
  const firstMonthByCust = new Map<string, string>();
  for (const r of eligible) {
    const ym = r.invoiceDate.slice(0, 7);
    const prev = firstMonthByCust.get(r.customerId);
    if (!prev || ym < prev) firstMonthByCust.set(r.customerId, ym);
  }

  const monthMap = new Map<
    string,
    {
      netRevenue: number;
      invoices: Set<string>;
      customers: Set<string>;
      locSplit: Record<string, number>;
    }
  >();
  for (const r of rows) {
    const ym = r.invoiceDate.slice(0, 7);
    let entry = monthMap.get(ym);
    if (!entry) {
      entry = { netRevenue: 0, invoices: new Set(), customers: new Set(), locSplit: {} };
      monthMap.set(ym, entry);
    }
    entry.netRevenue += r.lineTotal;
    if (!r.isCancelled && !r.isReturn) {
      entry.invoices.add(r.invoiceNo);
      entry.customers.add(r.customerId);
    }
    entry.locSplit[r.location] = (entry.locSplit[r.location] ?? 0) + r.lineTotal;
  }

  const sortedMonths = Array.from(monthMap.keys()).sort();
  const monthlyRevenue: MonthlyRevenuePoint[] = sortedMonths.map((ym, idx) => {
    const entry = monthMap.get(ym)!;
    const rev = Math.round(entry.netRevenue * 100) / 100;
    const prevRev = idx > 0 ? monthMap.get(sortedMonths[idx - 1])!.netRevenue : 0;
    const momGrowthPct =
      idx > 0 && prevRev !== 0
        ? Math.round(((rev - prevRev) / Math.abs(prevRev)) * 1000) / 10
        : null;
    let newCusts = 0;
    for (const cid of entry.customers) {
      if (firstMonthByCust.get(cid) === ym) newCusts++;
    }
    return {
      month: ym,
      netRevenue: rev,
      orders: entry.invoices.size,
      activeCustomers: entry.customers.size,
      newCustomers: newCusts,
      momGrowthPct,
      countrySplit: entry.locSplit,
    };
  });

  // Locations
  const hasLocation = Boolean(
    dataset.columnMapping.Country || dataset.columnMapping.City || dataset.columnMapping.State
  );
  const locMap = new Map<string, { netRevenue: number; invoices: Set<string>; customers: Set<string> }>();
  for (const r of rows) {
    let entry = locMap.get(r.location);
    if (!entry) {
      entry = { netRevenue: 0, invoices: new Set(), customers: new Set() };
      locMap.set(r.location, entry);
    }
    entry.netRevenue += r.lineTotal;
    entry.customers.add(r.customerId);
    if (!r.isCancelled && !r.isReturn) entry.invoices.add(r.invoiceNo);
  }
  const locations: LocationRevenueRecord[] = Array.from(locMap.entries())
    .map(([location, v]) => ({
      location,
      netRevenue: Math.round(v.netRevenue * 100) / 100,
      orders: v.invoices.size,
      customers: v.customers.size,
      sharePct: totalNetRevenue !== 0 ? Math.round((v.netRevenue / totalNetRevenue) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.netRevenue - a.netRevenue);

  // Indian State & City Geo Rollup (strictly from mapped State/City columns)
  const stateMap = new Map<
    string,
    { netRevenue: number; invoices: Set<string>; customers: Set<string>; cityRev: Map<string, number> }
  >();
  const cityMap = new Map<
    string,
    { state: string; netRevenue: number; invoices: Set<string>; customers: Set<string> }
  >();

  for (const r of rows) {
    const rawState = (r.state || '').trim();
    const rawCity = (r.city || '').trim();
    const normState = resolveIndianStateFromRow(rawState, rawCity);

    if (normState) {
      let sEntry = stateMap.get(normState);
      if (!sEntry) {
        sEntry = { netRevenue: 0, invoices: new Set(), customers: new Set(), cityRev: new Map() };
        stateMap.set(normState, sEntry);
      }
      sEntry.netRevenue += r.lineTotal;
      sEntry.customers.add(r.customerId);
      if (!r.isCancelled && !r.isReturn) sEntry.invoices.add(r.invoiceNo);
      if (rawCity) {
        sEntry.cityRev.set(rawCity, (sEntry.cityRev.get(rawCity) ?? 0) + r.lineTotal);
      }
    }

    if (rawCity && normState) {
      let cEntry = cityMap.get(rawCity);
      if (!cEntry) {
        cEntry = { state: normState, netRevenue: 0, invoices: new Set(), customers: new Set() };
        cityMap.set(rawCity, cEntry);
      }
      cEntry.netRevenue += r.lineTotal;
      cEntry.customers.add(r.customerId);
      if (!r.isCancelled && !r.isReturn) cEntry.invoices.add(r.invoiceNo);
    }
  }

  const indianStates: StateGeoRecord[] = Array.from(stateMap.entries())
    .map(([state, v]) => {
      const topCity = Array.from(v.cityRev.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
      return {
        state,
        netRevenue: Math.round(v.netRevenue * 100) / 100,
        orders: v.invoices.size,
        customers: v.customers.size,
        sharePct: totalNetRevenue !== 0 ? Math.round((v.netRevenue / totalNetRevenue) * 1000) / 10 : 0,
        topCity,
      };
    })
    .sort((a, b) => b.netRevenue - a.netRevenue);

  const indianCities: CityGeoRecord[] = Array.from(cityMap.entries())
    .map(([city, v]) => ({
      city,
      state: v.state,
      netRevenue: Math.round(v.netRevenue * 100) / 100,
      orders: v.invoices.size,
      customers: v.customers.size,
      sharePct: totalNetRevenue !== 0 ? Math.round((v.netRevenue / totalNetRevenue) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.netRevenue - a.netRevenue);

  const indiaMapAvailable = indianStates.length > 0;
  const indiaMapReason = indiaMapAvailable
    ? `Mapped ${indianStates.length} Indian states and ${indianCities.length} cities directly from the active dataset.`
    : hasLocation
    ? 'Active dataset contains regional values, but no recognizable Indian state or city names were detected. Map an Indian State or City column in Data Management to activate the India Map.'
    : 'No State or City geographic column was mapped in this dataset. Upload a dataset containing Indian State/City columns to explore state-wise revenue and city-level customer distribution.';

  // Categories
  const hasCategory = Boolean(dataset.columnMapping.Category);
  const catMap = new Map<string, { netRevenue: number; invoices: Set<string>; customers: Set<string>; units: number }>();
  if (hasCategory) {
    for (const r of rows) {
      let entry = catMap.get(r.category);
      if (!entry) {
        entry = { netRevenue: 0, invoices: new Set(), customers: new Set(), units: 0 };
        catMap.set(r.category, entry);
      }
      entry.netRevenue += r.lineTotal;
      entry.units += r.quantity;
      entry.customers.add(r.customerId);
      if (!r.isCancelled && !r.isReturn) entry.invoices.add(r.invoiceNo);
    }
  }
  const categories: CategoryRecord[] = Array.from(catMap.entries())
    .map(([category, v]) => ({
      category,
      netRevenue: Math.round(v.netRevenue * 100) / 100,
      orders: v.invoices.size,
      customers: v.customers.size,
      units: Math.round(v.units),
      sharePct: totalNetRevenue !== 0 ? Math.round((v.netRevenue / totalNetRevenue) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.netRevenue - a.netRevenue);

  // Payment methods
  const hasPaymentMethod = Boolean(dataset.columnMapping.PaymentMethod);
  const payMap = new Map<string, { netRevenue: number; invoices: Set<string>; customers: Set<string> }>();
  if (hasPaymentMethod) {
    for (const r of rows) {
      let entry = payMap.get(r.paymentMethod);
      if (!entry) {
        entry = { netRevenue: 0, invoices: new Set(), customers: new Set() };
        payMap.set(r.paymentMethod, entry);
      }
      entry.netRevenue += r.lineTotal;
      entry.customers.add(r.customerId);
      if (!r.isCancelled && !r.isReturn) entry.invoices.add(r.invoiceNo);
    }
  }
  const paymentMethods: PaymentMethodRecord[] = Array.from(payMap.entries())
    .map(([paymentMethod, v]) => ({
      paymentMethod,
      netRevenue: Math.round(v.netRevenue * 100) / 100,
      orders: v.invoices.size,
      customers: v.customers.size,
      aov: v.invoices.size > 0 ? Math.round((v.netRevenue / v.invoices.size) * 100) / 100 : 0,
      sharePct: totalNetRevenue !== 0 ? Math.round((v.netRevenue / totalNetRevenue) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.netRevenue - a.netRevenue);

  // Products
  const hasProductCode = Boolean(dataset.columnMapping.StockCode || dataset.columnMapping.Description);
  const prodKeyCol = dataset.columnMapping.StockCode ? 'stockCode' : 'description';
  const prodMap = new Map<
    string,
    {
      code: string;
      description: string;
      category: string;
      netRevenue: number;
      grossRevenue: number;
      refundValue: number;
      netUnits: number;
      invoices: Set<string>;
      location: string;
    }
  >();
  for (const r of rows) {
    const key = r[prodKeyCol] || 'Item';
    let entry = prodMap.get(key);
    if (!entry) {
      entry = {
        code: r.stockCode !== 'UNSPECIFIED' ? r.stockCode : key,
        description: r.description,
        category: r.category,
        netRevenue: 0,
        grossRevenue: 0,
        refundValue: 0,
        netUnits: 0,
        invoices: new Set(),
        location: r.location,
      };
      prodMap.set(key, entry);
    }
    entry.netRevenue += r.lineTotal;
    if (r.quantity > 0) entry.grossRevenue += r.lineTotal;
    if (r.quantity < 0) entry.refundValue += Math.abs(r.lineTotal);
    entry.netUnits += r.quantity;
    entry.invoices.add(r.invoiceNo);
  }
  const products: ProductRecord[] = Array.from(prodMap.values())
    .map((p) => ({
      code: p.code,
      description: p.description,
      category: p.category,
      netRevenue: Math.round(p.netRevenue * 100) / 100,
      grossRevenue: Math.round(p.grossRevenue * 100) / 100,
      refundValue: Math.round(p.refundValue * 100) / 100,
      returnRatePct: p.grossRevenue > 0 ? Math.round((p.refundValue / p.grossRevenue) * 10000) / 100 : 0,
      netUnits: Math.round(p.netUnits * 100) / 100,
      invoices: p.invoices.size,
      country: p.location,
    }))
    .sort((a, b) => b.netRevenue - a.netRevenue)
    .slice(0, 30);

  // Per-customer RFM calculation
  const maxDateMs = eligible.reduce((m, r) => Math.max(m, r.timestampMs), 0);
  const minDateMs = eligible.reduce((m, r) => (m === 0 ? r.timestampMs : Math.min(m, r.timestampMs)), 0);
  const maxDateStr = maxDateMs ? new Date(maxDateMs).toISOString().slice(0, 10) : dataset.qualitySummary.dateMax;
  const refDateMs = options?.referenceDate
    ? new Date(`${options.referenceDate}T00:00:00Z`).getTime()
    : maxDateMs;
  const spanDays = Math.max(30, Math.round((maxDateMs - minDateMs) / 86400000));

  const custEligible = new Map<
    string,
    {
      firstMs: number;
      lastMs: number;
      invoices: Map<string, { date: string; items: number; total: number }>;
      country: string;
      city: string;
      state: string;
      catSpend: Map<string, number>;
      payCount: Map<string, number>;
      prods: Map<string, { code: string; description: string; units: number; spend: number }>;
    }
  >();
  const custNetMonetary = new Map<string, number>();

  for (const r of rows) {
    custNetMonetary.set(r.customerId, (custNetMonetary.get(r.customerId) ?? 0) + r.lineTotal);
  }

  for (const r of eligible) {
    let c = custEligible.get(r.customerId);
    if (!c) {
      c = {
        firstMs: r.timestampMs,
        lastMs: r.timestampMs,
        invoices: new Map(),
        country: r.location,
        city: r.city,
        state: r.state,
        catSpend: new Map(),
        payCount: new Map(),
        prods: new Map(),
      };
      custEligible.set(r.customerId, c);
    }
    if (r.timestampMs < c.firstMs) c.firstMs = r.timestampMs;
    if (r.timestampMs > c.lastMs) c.lastMs = r.timestampMs;

    const inv = c.invoices.get(r.invoiceNo) ?? { date: r.invoiceDate, items: 0, total: 0 };
    inv.items += r.quantity;
    inv.total += r.lineTotal;
    c.invoices.set(r.invoiceNo, inv);

    if (r.category !== 'Uncategorized') {
      c.catSpend.set(r.category, (c.catSpend.get(r.category) ?? 0) + r.lineTotal);
    }
    if (r.paymentMethod !== 'Unspecified') {
      c.payCount.set(r.paymentMethod, (c.payCount.get(r.paymentMethod) ?? 0) + 1);
    }

    const pKey = r.stockCode !== 'UNSPECIFIED' ? r.stockCode : r.description;
    const prod = c.prods.get(pKey) ?? {
      code: r.stockCode,
      description: r.description,
      units: 0,
      spend: 0,
    };
    prod.units += r.quantity;
    prod.spend += r.lineTotal;
    c.prods.set(pKey, prod);
  }

  const custIds = Array.from(custEligible.keys());
  const recencyArr = custIds.map((id) =>
    Math.max(0, Math.round((refDateMs - custEligible.get(id)!.lastMs) / 86400000))
  );
  const freqArr = custIds.map((id) => custEligible.get(id)!.invoices.size);
  const monArr = custIds.map((id) => Math.round((custNetMonetary.get(id) ?? 0) * 100) / 100);

  const rScores = scoreSeries1To5(recencyArr, false, scoringMethod);
  const fScores = scoreSeries1To5(freqArr, true, scoringMethod);
  const mScores = scoreSeries1To5(monArr, true, scoringMethod);

  const segMetaByKey = new Map(DEMO_SEGMENTS.map((s) => [s.key, s]));
  const gapValues: number[] = [];
  let oneTimeBuyers = 0;
  let repeatBuyers = 0;

  const customers: SampleCustomer[] = custIds.map((id, i) => {
    const info = custEligible.get(id)!;
    const rScore = rScores[i];
    const fScore = fScores[i];
    const mScore = mScores[i];
    const segKey = assignSegmentKey(rScore, fScore, mScore);
    const segDef = segMetaByKey.get(segKey);
    const segName = segDef?.name ?? segKey;

    const orderList = Array.from(info.invoices.entries())
      .map(([invoiceNo, v]) => ({
        invoiceNo,
        date: v.date,
        items: Math.round(v.items),
        total: Math.round(v.total * 100) / 100,
      }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    const uniqueDays = Array.from(new Set(orderList.map((o) => o.date))).sort();
    let avgGapDays: number | null = null;
    if (orderList.length >= 2) {
      repeatBuyers++;
      if (uniqueDays.length >= 2) {
        const gaps: number[] = [];
        for (let g = 1; g < uniqueDays.length; g++) {
          const d = Math.round(
            (new Date(`${uniqueDays[g]}T00:00:00Z`).getTime() -
              new Date(`${uniqueDays[g - 1]}T00:00:00Z`).getTime()) /
              86400000
          );
          if (d >= 0) {
            gaps.push(d);
            gapValues.push(d);
          }
        }
        if (gaps.length > 0) {
          avgGapDays = Math.round((gaps.reduce((a, b) => a + b, 0) / gaps.length) * 10) / 10;
        }
      }
    } else {
      oneTimeBuyers++;
    }

    const cadenceRatio = avgGapDays && avgGapDays > 0 ? recencyArr[i] / avgGapDays : null;
    let churnRisk: SampleCustomer['churnRisk'] = 'Low Risk';
    if (segKey === 'cannot_lose_them' || segKey === 'at_risk' || (cadenceRatio !== null && cadenceRatio >= 2.5 && rScore <= 2)) {
      churnRisk = 'High Risk';
    } else if (
      segKey === 'about_to_sleep' ||
      segKey === 'customers_needing_attention' ||
      segKey === 'hibernating' ||
      (cadenceRatio !== null && cadenceRatio >= 1.5)
    ) {
      churnRisk = 'Medium Risk';
    } else if (segKey === 'lost_customers') {
      churnRisk = 'Churned / Lost';
    }

    const custAov = freqArr[i] > 0 ? Math.max(0, monArr[i]) / freqArr[i] : 0;
    const annualOrders = (freqArr[i] / Math.max(spanDays / 365, 0.25)) * (rScore >= 3 ? 1.0 : 0.45);
    const estimatedFutureClv12m = Math.round(custAov * Math.max(0.5, annualOrders));

    const topCategory = Array.from(info.catSpend.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    const preferredPayment = Array.from(info.payCount.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];

    return {
      customerId: id,
      country: info.country,
      city: info.city || undefined,
      state: info.state || undefined,
      recency: recencyArr[i],
      frequency: freqArr[i],
      monetary: monArr[i],
      aov: Math.round(custAov * 100) / 100,
      estimatedHistoricalClv: Math.round(Math.max(0, monArr[i])),
      rScore,
      fScore,
      mScore,
      rfmScore: rScore + fScore + mScore,
      rfmCode: `${rScore}${fScore}${mScore}`,
      segmentKey: segKey,
      segmentName: segName,
      firstPurchase: new Date(info.firstMs).toISOString().slice(0, 10),
      lastPurchase: new Date(info.lastMs).toISOString().slice(0, 10),
      avgGapDays,
      estimatedFutureClv12m,
      topCategory,
      preferredPayment,
      churnRisk,
      recommendedAction: segDef?.recommendedAction,
      cluster: 0,
      topProducts: Array.from(info.prods.values())
        .sort((a, b) => b.spend - a.spend)
        .slice(0, 8)
        .map((p) => ({ ...p, spend: Math.round(p.spend * 100) / 100 })),
      recentOrders: orderList.slice(0, 10),
    };
  });

  // Segment aggregation across all 11 defined segments
  const totalRfmCustomers = customers.length;
  const totalRfmRevenue = customers.reduce((s, c) => s + c.monetary, 0);
  const segments: SegmentDefinition[] = DEMO_SEGMENTS.map((def) => {
    const members = customers.filter((c) => c.segmentKey === def.key);
    const count = members.length;
    const rev = members.reduce((s, c) => s + c.monetary, 0);
    return {
      ...def,
      customers: count,
      sharePct: totalRfmCustomers > 0 ? Math.round((count / totalRfmCustomers) * 1000) / 10 : 0,
      avgRecency: count > 0 ? Math.round((members.reduce((s, m) => s + m.recency, 0) / count) * 10) / 10 : 0,
      avgFrequency: count > 0 ? Math.round((members.reduce((s, m) => s + m.frequency, 0) / count) * 10) / 10 : 0,
      avgMonetary: count > 0 ? Math.round((rev / count) * 100) / 100 : 0,
      totalRevenue: Math.round(rev * 100) / 100,
      revenueSharePct: totalRfmRevenue !== 0 ? Math.round((rev / totalRfmRevenue) * 1000) / 10 : 0,
      avgRScore: count > 0 ? Math.round((members.reduce((s, m) => s + m.rScore, 0) / count) * 10) / 10 : 0,
      avgFScore: count > 0 ? Math.round((members.reduce((s, m) => s + m.fScore, 0) / count) * 10) / 10 : 0,
      avgMScore: count > 0 ? Math.round((members.reduce((s, m) => s + m.mScore, 0) / count) * 10) / 10 : 0,
    };
  });

  // Inactivity buckets
  const bucketRanges: [string, number, number][] = [
    ['0–30 days', 0, 30],
    ['31–60 days', 31, 60],
    ['61–90 days', 61, 90],
    ['91–180 days', 91, 180],
    ['181+ days', 181, Infinity],
  ];
  const inactivityBuckets: InactivityBucket[] = bucketRanges.map(([label, minD, maxD]) => {
    const matched = customers.filter((c) => c.recency >= minD && c.recency <= maxD);
    return {
      bucket: label,
      customers: matched.length,
      sharePct: totalRfmCustomers > 0 ? Math.round((matched.length / totalRfmCustomers) * 1000) / 10 : 0,
      revenueAtRisk: Math.round(matched.reduce((s, c) => s + Math.max(0, c.monetary), 0)),
    };
  });

  // RFM histogram (3..15)
  const histCounts = new Map<number, number>();
  for (let s = 3; s <= 15; s++) histCounts.set(s, 0);
  for (const c of customers) {
    histCounts.set(c.rfmScore, (histCounts.get(c.rfmScore) ?? 0) + 1);
  }
  const rfmHistogram = Array.from(histCounts.entries()).map(([score, count]) => ({
    score,
    customers: count,
  }));

  // Pareto 80/20 curve
  const sortedSpend = [...customers].sort((a, b) => b.monetary - a.monetary);
  const positiveRev = sortedSpend.reduce((s, c) => s + Math.max(0, c.monetary), 0);
  let cum = 0;
  let customersFor80Pct = sortedSpend.length;
  let found80 = false;
  const cumAtRank = sortedSpend.map((c, idx) => {
    cum += Math.max(0, c.monetary);
    const pct = positiveRev > 0 ? (cum / positiveRev) * 100 : 0;
    if (!found80 && pct >= 80) {
      customersFor80Pct = idx + 1;
      found80 = true;
    }
    return pct;
  });
  const top20Idx = Math.max(0, Math.ceil(sortedSpend.length * 0.2) - 1);
  const paretoTop20Pct = sortedSpend.length > 0 ? Math.round(cumAtRank[top20Idx] * 10) / 10 : 0;
  const paretoDeciles = Array.from({ length: 10 }, (_, d) => {
    const pctFrac = (d + 1) * 0.1;
    const idx = Math.min(sortedSpend.length - 1, Math.max(0, Math.ceil(sortedSpend.length * pctFrac) - 1));
    return {
      decile: d === 0 ? 'Top 10%' : `${(d + 1) * 10}%`,
      cumRevenuePct: sortedSpend.length > 0 ? Math.round(cumAtRank[idx] * 10) / 10 : 0,
    };
  });

  // Cohort retention matrix
  const cohortActive = new Map<string, Map<number, Set<string>>>();
  const latestYm = sortedMonths[sortedMonths.length - 1] ?? '2026-02';
  const monthDiff = (ymStart: string, ymEnd: string) => {
    const [sy, sm] = ymStart.split('-').map(Number);
    const [ey, em] = ymEnd.split('-').map(Number);
    return (ey - sy) * 12 + (em - sm);
  };
  for (const r of eligible) {
    const cohort = firstMonthByCust.get(r.customerId)!;
    const offset = monthDiff(cohort, r.invoiceDate.slice(0, 7));
    if (offset < 0 || offset > 6) continue;
    let map = cohortActive.get(cohort);
    if (!map) {
      map = new Map();
      cohortActive.set(cohort, map);
    }
    let set = map.get(offset);
    if (!set) {
      set = new Set();
      map.set(offset, set);
    }
    set.add(r.customerId);
  }
  const cohorts: CohortRow[] = Array.from(cohortActive.keys())
    .sort()
    .slice(0, 8)
    .map((cohort) => {
      const m = cohortActive.get(cohort)!;
      const size = m.get(0)?.size ?? 0;
      const maxReachable = Math.min(6, Math.max(0, monthDiff(cohort, latestYm)));
      const rates: (number | null)[] = Array.from({ length: 7 }, (_, offset) => {
        if (offset > maxReachable || size === 0) return null;
        const active = m.get(offset)?.size ?? 0;
        return Math.round((active / size) * 1000) / 10;
      });
      return { cohort, size, rates };
    });

  const sortedGaps = [...gapValues].sort((a, b) => a - b);
  const repeatRatePct =
    completedCustSet.size > 0
      ? Math.round((repeatBuyers / completedCustSet.size) * 1000) / 10
      : 0;

  const sym = dataset.currencySymbol || '';
  const code = dataset.currencyCode;
  const insights: { title: string; body: string }[] = [];
  insights.push({
    title: `Repeat Purchase Rate: ${repeatRatePct.toFixed(1)}%`,
    body: `${repeatBuyers.toLocaleString()} of ${completedCustSet.size.toLocaleString()} purchasing customers placed 2 or more completed orders in ${dataset.filename}.`,
  });
  if (paretoTop20Pct > 0) {
    insights.push({
      title: `Top 20% of Customers Generate ${paretoTop20Pct.toFixed(1)}% of Net Revenue`,
      body: `${customersFor80Pct.toLocaleString()} buyers (${
        sortedSpend.length > 0 ? Math.round((customersFor80Pct / sortedSpend.length) * 1000) / 10 : 0
      }% of scored accounts) account for 80% of cumulative revenue.`,
    });
  }
  const topSeg = [...segments].filter((s) => s.customers > 0).sort((a, b) => b.totalRevenue - a.totalRevenue)[0];
  if (topSeg) {
    insights.push({
      title: `Top Revenue Segment: ${topSeg.name}`,
      body: `${topSeg.customers.toLocaleString()} customers (${topSeg.sharePct}%) generated ${formatMoney(topSeg.totalRevenue, sym, 0, code)} (${topSeg.revenueSharePct}% of RFM spend).`,
    });
  }
  const riskCount = segments
    .filter((s) => s.key === 'at_risk' || s.key === 'cannot_lose_them')
    .reduce((s, seg) => s + seg.customers, 0);
  if (riskCount > 0) {
    insights.push({
      title: `${riskCount.toLocaleString()} At-Risk & Cannot-Lose Customers Identified`,
      body: 'Targeted win-back outreach should prioritize lapsed frequent buyers in this dataset.',
    });
  }

  const periodComparison = computePeriodComparisonFromMonths(monthlyRevenue);
  const medianGapDaysVal =
    sortedGaps.length > 0 ? sortedGaps[Math.floor(sortedGaps.length / 2)] : null;
  const actionCenter = buildActionCenterSignals({
    datasetName: dataset.filename,
    sym,
    code,
    periodComparison,
    products,
    segments,
    locations,
    categories,
    paymentMethods,
    repeatRatePct,
    oneTimeBuyers,
    medianGapDays: medianGapDaysVal,
  });

  return {
    kpis: {
      totalNetRevenue: Math.round(totalNetRevenue * 100) / 100,
      grossSalesRevenue: Math.round(grossSalesRevenue * 100) / 100,
      refundAmount: Math.round(refundAmount * 100) / 100,
      totalDiscounts: Math.round(totalDiscounts * 100) / 100,
      totalCompletedOrders,
      completedOrderCustomers: completedCustSet.size,
      totalCustomers: allCustomersSet.size,
      returnOnlyCustomers: Math.max(0, allCustomersSet.size - completedCustSet.size),
      aov: Math.round(aov * 100) / 100,
      repeatRatePct,
      avgCustomerSpend:
        allCustomersSet.size > 0
          ? Math.round((totalNetRevenue / allCustomersSet.size) * 100) / 100
          : 0,
    },
    monthlyRevenue,
    periodComparison,
    locations,
    indianStates,
    indianCities,
    indiaMapAvailable,
    indiaMapReason,
    categories,
    paymentMethods,
    products,
    hasProductCode,
    hasLocation,
    hasCategory,
    hasPaymentMethod,
    paretoDeciles,
    paretoTop20Pct,
    customersFor80Pct,
    customersFor80SharePct:
      sortedSpend.length > 0 ? Math.round((customersFor80Pct / sortedSpend.length) * 1000) / 10 : 0,
    customers,
    segments,
    rfmHistogram,
    inactivityBuckets,
    repeatStats: {
      oneTimeBuyers,
      repeatBuyers,
      avgGapDays:
        gapValues.length > 0
          ? Math.round((gapValues.reduce((a, b) => a + b, 0) / gapValues.length) * 10) / 10
          : null,
      medianGapDays: medianGapDaysVal,
    },
    cohorts,
    insights,
    actionCenter,
    currencyProvenance,
    minDate: dataset.qualitySummary.dateMin,
    maxDate: maxDateStr,
  };
}

// =========================================================================
// Predictive Analytics (Leakage-free chronological split + ML + OLS Forecast)
// =========================================================================

function computeRocAuc(yTrue: number[], yProb: number[]): number {
  const pairs = yTrue.map((y, i) => ({ y, p: yProb[i] })).sort((a, b) => b.p - a.p);
  const pos = yTrue.filter((y) => y === 1).length;
  const neg = yTrue.length - pos;
  if (pos === 0 || neg === 0) return 0.5;
  let tp = 0;
  let fp = 0;
  let prevTp = 0;
  let prevFp = 0;
  let area = 0;
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].y === 1) tp++;
    else fp++;
    if (i === pairs.length - 1 || pairs[i + 1].p !== pairs[i].p) {
      area += ((fp - prevFp) / neg) * ((tp + prevTp) / (2 * pos));
      prevTp = tp;
      prevFp = fp;
    }
  }
  return Math.round(area * 1000) / 1000;
}

function evaluateBinaryClassifier(name: string, yTrue: number[], yProb: number[]): PredictiveModelMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (let i = 0; i < yTrue.length; i++) {
    const pred = yProb[i] >= 0.5 ? 1 : 0;
    if (yTrue[i] === 1 && pred === 1) tp++;
    else if (yTrue[i] === 0 && pred === 1) fp++;
    else if (yTrue[i] === 0 && pred === 0) tn++;
    else fn++;
  }
  const n = Math.max(1, yTrue.length);
  const accuracy = Math.round(((tp + tn) / n) * 1000) / 1000;
  const precision = tp + fp > 0 ? Math.round((tp / (tp + fp)) * 1000) / 1000 : 0;
  const recall = tp + fn > 0 ? Math.round((tp / (tp + fn)) * 1000) / 1000 : 0;
  const f1 = precision + recall > 0 ? Math.round(((2 * precision * recall) / (precision + recall)) * 1000) / 1000 : 0;
  return {
    name,
    accuracy,
    precision,
    recall,
    f1,
    rocAuc: computeRocAuc(yTrue, yProb),
    confusionMatrix: [
      [tn, fp],
      [fn, tp],
    ],
  };
}

function computeMonthlyRevenueForecast(monthlyRevenue: MonthlyRevenuePoint[]): {
  ready: boolean;
  reason?: string;
  points: RevenueForecastPoint[];
} {
  if (monthlyRevenue.length < 4) {
    return {
      ready: false,
      reason: `At least 4 monthly periods are required for trend forecasting (currently ${monthlyRevenue.length}).`,
      points: monthlyRevenue.map((m) => ({
        month: m.month,
        actualRevenue: m.netRevenue,
        forecastRevenue: null,
        lowerBound: null,
        upperBound: null,
      })),
    };
  }

  const n = monthlyRevenue.length;
  const xs = monthlyRevenue.map((_, i) => i);
  const ys = monthlyRevenue.map((m) => m.netRevenue);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;

  const residuals = ys.map((y, i) => y - (intercept + slope * i));
  const stdErr = Math.sqrt(residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, n - 2));
  const ci = 1.64 * stdErr;

  const points: RevenueForecastPoint[] = monthlyRevenue.map((m, i) => ({
    month: m.month,
    actualRevenue: Math.round(m.netRevenue),
    forecastRevenue: Math.round(Math.max(0, intercept + slope * i)),
    lowerBound: null,
    upperBound: null,
  }));

  const [lastYear, lastMonth] = monthlyRevenue[n - 1].month.split('-').map(Number);
  for (let h = 1; h <= 3; h++) {
    const idx = n - 1 + h;
    const d = new Date(Date.UTC(lastYear, lastMonth - 1 + h, 1));
    const ym = d.toISOString().slice(0, 7);
    const pred = Math.max(0, intercept + slope * idx);
    points.push({
      month: ym,
      actualRevenue: null,
      forecastRevenue: Math.round(pred),
      lowerBound: Math.round(Math.max(0, pred - ci)),
      upperBound: Math.round(pred + ci),
    });
  }

  return { ready: true, points };
}

export function computeProductDemandForecast(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics
): { ready: boolean; reason?: string; rows: ProductDemandForecastRow[] } {
  if (!analytics.hasProductCode || analytics.products.length === 0) {
    return {
      ready: false,
      reason: 'Map a Product ID / StockCode or Description column to generate SKU demand forecasts.',
      rows: [],
    };
  }
  const monthKeys = analytics.monthlyRevenue.map((m) => m.month);
  if (monthKeys.length < 4) {
    return {
      ready: false,
      reason: `At least 4 monthly periods are required for product demand trend forecasting (currently ${monthKeys.length}).`,
      rows: [],
    };
  }
  if (dataset.cleanedRows.length === 0) {
    return {
      ready: false,
      reason:
        'Product demand forecasting requires row-level timestamped transactions. Switch to the Synthetic Indian Retail Demo (INR) or upload a CSV dataset.',
      rows: [],
    };
  }

  const displayCode = dataset.currencyCode;
  const topProducts = analytics.products.slice(0, 10);
  const topKeySet = new Set(
    topProducts.map((p) => (dataset.columnMapping.StockCode ? p.code : p.description))
  );

  const skuMonthMap = new Map<string, Map<string, { units: number; revenue: number }>>();
  for (const r of dataset.cleanedRows) {
    const key = dataset.columnMapping.StockCode ? r.stockCode : r.description;
    if (!topKeySet.has(key)) continue;
    const ym = r.invoiceDate.slice(0, 7);
    let mMap = skuMonthMap.get(key);
    if (!mMap) {
      mMap = new Map();
      skuMonthMap.set(key, mMap);
    }
    const origCur = r.originalCurrency ?? r.currency ?? dataset.sourceCurrencyCode ?? displayCode;
    const origLine = r.originalLineTotal ?? r.lineTotal;
    const dispLine = convertMonetaryAmount(origLine, origCur, displayCode, dataset.customFxRates);
    const prev = mMap.get(ym) ?? { units: 0, revenue: 0 };
    prev.units += r.quantity;
    prev.revenue += dispLine;
    mMap.set(ym, prev);
  }

  const olsProject3M = (series: number[]) => {
    const n = series.length;
    const meanX = (n - 1) / 2;
    const meanY = series.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      num += (i - meanX) * (series[i] - meanY);
      den += (i - meanX) ** 2;
    }
    const slope = den > 0 ? num / den : 0;
    const intercept = meanY - slope * meanX;
    const residuals = series.map((y, i) => y - (intercept + slope * i));
    const stdErr = Math.sqrt(residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, n - 2));
    const next1 = Math.max(0, intercept + slope * n);
    const next3 = [1, 2, 3].reduce((s, h) => s + Math.max(0, intercept + slope * (n - 1 + h)), 0);
    const band3 = Math.sqrt(3) * 1.64 * stdErr;
    return { next1, next3, band3, slope, meanY };
  };

  const rows: ProductDemandForecastRow[] = [];
  for (const prod of topProducts) {
    const key = dataset.columnMapping.StockCode ? prod.code : prod.description;
    const mMap = skuMonthMap.get(key);
    if (!mMap) continue;
    const unitSeries = monthKeys.map((ym) => Math.max(0, mMap.get(ym)?.units ?? 0));
    const revSeries = monthKeys.map((ym) => Math.max(0, mMap.get(ym)?.revenue ?? 0));
    const activeMonths = monthKeys.filter((ym) => (mMap.get(ym)?.units ?? 0) > 0).length;
    if (activeMonths < 3) continue;

    const uFc = olsProject3M(unitSeries);
    const rFc = olsProject3M(revSeries);
    const recentAvg = unitSeries.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, unitSeries.length);
    const relSlope = uFc.meanY > 0 ? uFc.slope / uFc.meanY : 0;
    const trendDirection: ProductDemandForecastRow['trendDirection'] =
      relSlope > 0.03 ? 'Growing' : relSlope < -0.03 ? 'Softening' : 'Stable';

    rows.push({
      code: prod.code,
      description: prod.description,
      category: prod.category ?? 'Uncategorized',
      observedMonths: activeMonths,
      recentMonthlyUnits: Math.round(recentAvg * 10) / 10,
      projectedNextMonthUnits: Math.round(uFc.next1 * 10) / 10,
      projected3MUnits: Math.round(uFc.next3),
      projected3MRevenue: Math.round(rFc.next3),
      lower3MRevenue: Math.round(Math.max(0, rFc.next3 - rFc.band3)),
      upper3MRevenue: Math.round(rFc.next3 + rFc.band3),
      trendDirection,
    });
  }

  if (rows.length === 0) {
    return {
      ready: false,
      reason: 'No top SKUs had at least 3 active monthly periods for product demand trend forecasting.',
      rows: [],
    };
  }

  return { ready: true, rows };
}

export function computePredictiveAnalytics(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  windowDays = 90
): PredictiveAnalyticsResult {
  const forecastInfo = computeMonthlyRevenueForecast(analytics.monthlyRevenue);
  const productDemandForecast = computeProductDemandForecast(dataset, analytics);
  const displayCode = dataset.currencyCode;
  const rows = dataset.cleanedRows.map((r) => {
    const origCur = r.originalCurrency ?? r.currency ?? dataset.sourceCurrencyCode ?? displayCode;
    const origLine = r.originalLineTotal ?? r.lineTotal;
    return {
      ...r,
      lineTotal: convertMonetaryAmount(origLine, origCur, displayCode, dataset.customFxRates),
      discount: convertMonetaryAmount(r.discount, origCur, displayCode, dataset.customFxRates),
    };
  });

  if (rows.length === 0) {
    return {
      ready: false,
      reason:
        'Predictive churn ML requires row-level timestamped transactions. Switch to the Synthetic Indian Retail Demo (INR) or upload a CSV dataset in Data Management.',
      windowDays,
      cutoffDate: '',
      observationCustomers: 0,
      churnRatePct: 0,
      primaryModelName: 'None',
      models: [],
      featureImportance: [],
      scoredCustomers: [],
      nextPurchaseRows: [],
      forecastReady: forecastInfo.ready,
      forecastReason: forecastInfo.reason,
      revenueForecast: forecastInfo.points,
      productDemandForecast,
    };
  }

  const eligible = rows.filter(
    (r) => !r.isCancelled && !r.isReturn && Number.isFinite(r.timestampMs) && r.timestampMs > 0
  );
  if (eligible.length === 0) {
    return {
      ready: false,
      reason:
        'No valid completed purchase rows with Customer ID, Invoice ID, and Invoice Date were found for churn modeling.',
      windowDays,
      cutoffDate: '',
      observationCustomers: 0,
      churnRatePct: 0,
      primaryModelName: 'None',
      models: [],
      featureImportance: [],
      scoredCustomers: [],
      nextPurchaseRows: [],
      forecastReady: forecastInfo.ready,
      forecastReason: forecastInfo.reason,
      revenueForecast: forecastInfo.points,
      productDemandForecast,
    };
  }

  const minMs = eligible.reduce((m, r) => (m === 0 ? r.timestampMs : Math.min(m, r.timestampMs)), 0);
  const maxMs = eligible.reduce((m, r) => Math.max(m, r.timestampMs), 0);
  const spanDays = Math.round((maxMs - minMs) / 86400000);
  const minSpanDays = 60;

  if (spanDays < minSpanDays) {
    const minStr = new Date(minMs).toISOString().slice(0, 10);
    const maxStr = new Date(maxMs).toISOString().slice(0, 10);
    return {
      ready: false,
      reason: `Dataset spans ${spanDays} days (${minStr} to ${maxStr}); at least ${minSpanDays} days of completed purchases are required to separate an observation window and a future holdout window without data leakage.`,
      windowDays,
      cutoffDate: '',
      observationCustomers: 0,
      churnRatePct: 0,
      primaryModelName: 'None',
      models: [],
      featureImportance: [],
      scoredCustomers: [],
      nextPurchaseRows: [],
      forecastReady: forecastInfo.ready,
      forecastReason: forecastInfo.reason,
      revenueForecast: forecastInfo.points,
      productDemandForecast,
    };
  }

  let effectiveWindowDays = windowDays;
  if (spanDays - effectiveWindowDays < 30) {
    effectiveWindowDays = Math.max(21, Math.floor(spanDays / 3));
  }

  const cutoffMs = maxMs - effectiveWindowDays * 86400000;
  const cutoffDate = new Date(cutoffMs).toISOString().slice(0, 10);

  const obsMap = new Map<
    string,
    {
      firstMs: number;
      lastMs: number;
      invoices: Set<string>;
      spend: number;
      discount: number;
      cats: Set<string>;
      returns: number;
      lines: number;
      dates: Set<string>;
    }
  >();
  const futureBuyers = new Set<string>();

  for (const r of rows) {
    if (r.timestampMs <= cutoffMs) {
      let c = obsMap.get(r.customerId);
      if (!c) {
        c = {
          firstMs: r.timestampMs,
          lastMs: r.timestampMs,
          invoices: new Set(),
          spend: 0,
          discount: 0,
          cats: new Set(),
          returns: 0,
          lines: 0,
          dates: new Set(),
        };
        obsMap.set(r.customerId, c);
      }
      c.lines++;
      c.spend += r.lineTotal;
      if (r.isReturn) c.returns++;
      if (!r.isCancelled && !r.isReturn) {
        c.invoices.add(r.invoiceNo);
        c.discount += r.discount;
        c.dates.add(r.invoiceDate);
        if (r.category !== 'Uncategorized') c.cats.add(r.category);
        if (r.timestampMs < c.firstMs) c.firstMs = r.timestampMs;
        if (r.timestampMs > c.lastMs) c.lastMs = r.timestampMs;
      }
    } else if (!r.isCancelled && !r.isReturn) {
      futureBuyers.add(r.customerId);
    }
  }

  const featureNames = [
    'Observation Recency (Days)',
    'Observation Frequency',
    'Observation Spend',
    'Avg Order Value',
    'Tenure (Days)',
    'Return Ratio',
  ];

  const obsIds = Array.from(obsMap.keys()).filter((id) => obsMap.get(id)!.invoices.size > 0);
  const rawX: number[][] = [];
  const yAll: number[] = [];

  for (const id of obsIds) {
    const c = obsMap.get(id)!;
    const freq = c.invoices.size;
    const recency = Math.max(0, Math.round((cutoffMs - c.lastMs) / 86400000));
    const tenure = Math.max(0, Math.round((cutoffMs - c.firstMs) / 86400000));
    const aov = freq > 0 ? Math.max(0, c.spend) / freq : 0;
    const retRatio = c.lines > 0 ? c.returns / c.lines : 0;
    rawX.push([
      recency,
      Math.log1p(freq),
      Math.log1p(Math.max(0, c.spend)),
      Math.log1p(aov),
      tenure,
      retRatio,
    ]);
    yAll.push(futureBuyers.has(id) ? 0 : 1);
  }

  const posCount = yAll.filter((y) => y === 1).length;
  const negCount = yAll.length - posCount;
  if (obsIds.length < 25 || posCount < 5 || negCount < 5) {
    return {
      ready: false,
      reason: `Insufficient class diversity at cutoff ${cutoffDate} (${obsIds.length} observation customers, ${posCount} churned, ${negCount} retained). Minimum 25 customers and 5 examples per class required.`,
      windowDays: effectiveWindowDays,
      cutoffDate,
      observationCustomers: obsIds.length,
      churnRatePct: obsIds.length > 0 ? Math.round((posCount / obsIds.length) * 1000) / 10 : 0,
      primaryModelName: 'None',
      models: [],
      featureImportance: [],
      scoredCustomers: [],
      nextPurchaseRows: [],
      forecastReady: forecastInfo.ready,
      forecastReason: forecastInfo.reason,
      revenueForecast: forecastInfo.points,
      productDemandForecast,
    };
  }

  // Standardize features
  const dims = featureNames.length;
  const means = Array.from({ length: dims }, (_, d) => rawX.reduce((s, row) => s + row[d], 0) / rawX.length);
  const stds = Array.from({ length: dims }, (_, d) => {
    const v = rawX.reduce((s, row) => s + (row[d] - means[d]) ** 2, 0) / rawX.length;
    return Math.sqrt(v) || 1;
  });
  const normX = rawX.map((row) => row.map((v, d) => (v - means[d]) / stds[d]));

  // Deterministic stratified train/test split (75% / 25%)
  const trainIdx: number[] = [];
  const testIdx: number[] = [];
  let posSeen = 0;
  let negSeen = 0;
  for (let i = 0; i < normX.length; i++) {
    if (yAll[i] === 1) {
      if (posSeen % 4 === 3) testIdx.push(i);
      else trainIdx.push(i);
      posSeen++;
    } else {
      if (negSeen % 4 === 3) testIdx.push(i);
      else trainIdx.push(i);
      negSeen++;
    }
  }

  // 1. Logistic Regression (L2 SGD)
  const weights = new Array<number>(dims).fill(0);
  let bias = 0;
  const lr = 0.08;
  const l2 = 0.015;
  const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));

  for (let epoch = 0; epoch < 180; epoch++) {
    const gradW = new Array<number>(dims).fill(0);
    let gradB = 0;
    for (const idx of trainIdx) {
      const z = bias + normX[idx].reduce((s, x, d) => s + x * weights[d], 0);
      const err = sigmoid(z) - yAll[idx];
      gradB += err;
      for (let d = 0; d < dims; d++) {
        gradW[d] += err * normX[idx][d];
      }
    }
    const m = trainIdx.length;
    bias -= lr * (gradB / m);
    for (let d = 0; d < dims; d++) {
      weights[d] -= lr * (gradW[d] / m + l2 * weights[d]);
    }
  }
  const predictLogReg = (vec: number[]) => sigmoid(bias + vec.reduce((s, x, d) => s + x * weights[d], 0));

  // 2. Bagged Decision Stump Ensemble (Random-Subspace Forest of 15 Stumps)
  interface Stump {
    dim: number;
    threshold: number;
    leftProb: number;
    rightProb: number;
  }
  const stumps: Stump[] = [];
  const seed = { s: 77123 };
  for (let t = 0; t < 15; t++) {
    const bootIdx = Array.from({ length: trainIdx.length }, () => trainIdx[Math.floor(seededRand(seed) * trainIdx.length)]);
    let bestLoss = Infinity;
    let bestStump: Stump = { dim: 0, threshold: 0, leftProb: 0.5, rightProb: 0.5 };
    for (let d = 0; d < dims; d++) {
      const vals = bootIdx.map((idx) => normX[idx][d]).sort((a, b) => a - b);
      const candidateThresholds = [vals[Math.floor(vals.length * 0.25)], vals[Math.floor(vals.length * 0.5)], vals[Math.floor(vals.length * 0.75)]];
      for (const th of candidateThresholds) {
        let lPos = 0, lTot = 0, rPos = 0, rTot = 0;
        for (const idx of bootIdx) {
          if (normX[idx][d] <= th) {
            lTot++;
            if (yAll[idx] === 1) lPos++;
          } else {
            rTot++;
            if (yAll[idx] === 1) rPos++;
          }
        }
        const lp = lTot > 0 ? lPos / lTot : 0.5;
        const rp = rTot > 0 ? rPos / rTot : 0.5;
        const gini =
          (lTot / bootIdx.length) * (2 * lp * (1 - lp)) +
          (rTot / bootIdx.length) * (2 * rp * (1 - rp));
        if (gini < bestLoss) {
          bestLoss = gini;
          bestStump = { dim: d, threshold: th, leftProb: lp, rightProb: rp };
        }
      }
    }
    stumps.push(bestStump);
  }
  const predictEnsemble = (vec: number[]) => {
    const sum = stumps.reduce((s, st) => s + (vec[st.dim] <= st.threshold ? st.leftProb : st.rightProb), 0);
    return sum / stumps.length;
  };

  const yTest = testIdx.map((idx) => yAll[idx]);
  const logTestProb = testIdx.map((idx) => predictLogReg(normX[idx]));
  const ensTestProb = testIdx.map((idx) => predictEnsemble(normX[idx]));

  const logMetrics = evaluateBinaryClassifier('Logistic Regression (L2)', yTest, logTestProb);
  const ensMetrics = evaluateBinaryClassifier('Decision Stump Ensemble', yTest, ensTestProb);
  const models = [logMetrics, ensMetrics].sort((a, b) => b.rocAuc - a.rocAuc);
  const primaryModelName = models[0].name;
  const useEnsemble = primaryModelName === ensMetrics.name;

  // Score current customers from live RFM dataset using trained model
  const scoredCustomers: PredictiveCustomerScore[] = analytics.customers
    .map((cust) => {
      const vec = [
        cust.recency,
        Math.log1p(cust.frequency),
        Math.log1p(Math.max(0, cust.monetary)),
        Math.log1p(cust.frequency > 0 ? Math.max(0, cust.monetary) / cust.frequency : 0),
        cust.firstPurchase && cust.lastPurchase
          ? Math.max(
              0,
              Math.round(
                (new Date(`${cust.lastPurchase}T00:00:00Z`).getTime() -
                  new Date(`${cust.firstPurchase}T00:00:00Z`).getTime()) /
                  86400000
              )
            )
          : 0,
        0,
      ].map((v, d) => (v - means[d]) / stds[d]);
      const p = useEnsemble ? predictEnsemble(vec) : predictLogReg(vec);
      const churnProbPct = Math.round(p * 1000) / 10;
      const riskBand: PredictiveCustomerScore['riskBand'] =
        churnProbPct >= 65 ? 'High' : churnProbPct >= 35 ? 'Medium' : 'Low';
      const overdueDays =
        cust.avgGapDays !== null ? Math.round((cust.recency - cust.avgGapDays) * 10) / 10 : null;
      return {
        customerId: cust.customerId,
        segmentName: cust.segmentName,
        recency: cust.recency,
        frequency: cust.frequency,
        monetary: cust.monetary,
        churnProbabilityPct: churnProbPct,
        riskBand,
        expectedNextDays: cust.avgGapDays,
        overdueDays,
      };
    })
    .sort((a, b) => b.churnProbabilityPct - a.churnProbabilityPct);

  const featureImportance = featureNames
    .map((feature, d) => ({
      feature,
      weight: Math.round(Math.abs(weights[d]) * 1000) / 1000,
    }))
    .sort((a, b) => b.weight - a.weight);

  const nextPurchaseRows = analytics.customers
    .filter((c) => c.avgGapDays !== null && c.avgGapDays > 0)
    .map((c) => {
      const gap = c.avgGapDays!;
      const delta = Math.round(gap - c.recency);
      const status =
        delta < -Math.max(14, gap * 0.5)
          ? 'Overdue'
          : delta <= 14
          ? 'Due Soon'
          : 'On Track';
      const expectedWindow =
        delta < 0
          ? `${Math.abs(delta)}d overdue`
          : `Expected in ~${delta}d`;
      return {
        customerId: c.customerId,
        segmentName: c.segmentName,
        avgGapDays: gap,
        daysSinceLast: c.recency,
        expectedWindow,
        status,
      };
    })
    .sort((a, b) => b.daysSinceLast - a.daysSinceLast)
    .slice(0, 40);

  return {
    ready: true,
    windowDays: effectiveWindowDays,
    cutoffDate,
    observationCustomers: obsIds.length,
    churnRatePct: Math.round((posCount / obsIds.length) * 1000) / 10,
    primaryModelName,
    models,
    featureImportance,
    scoredCustomers,
    nextPurchaseRows,
    forecastReady: forecastInfo.ready,
    forecastReason: forecastInfo.reason,
    revenueForecast: forecastInfo.points,
    productDemandForecast,
  };
}

export function simulateCampaignRoi(
  segment: SegmentDefinition,
  params: {
    discountPct: number;
    expectedResponsePct: number;
    fixedCost: number;
    upliftMultiplier: number;
    budgetCap?: number;
  }
): CampaignSimulationResult {
  const targeted = segment.customers;
  const avgSpend = segment.avgMonetary > 0 ? segment.avgMonetary / Math.max(1, segment.avgFrequency) : 0;

  const evalScenario = (
    label: CampaignScenarioRow['scenario'],
    factor: number
  ): CampaignScenarioRow => {
    const rate = Math.min(80, Math.round(params.expectedResponsePct * factor * 10) / 10);
    const resp = Math.round(targeted * (rate / 100));
    const orders = Math.round(resp * params.upliftMultiplier);
    const rev = Math.round(orders * avgSpend);
    const disc = Math.round(rev * (params.discountPct / 100));
    const totCost = disc + params.fixedCost;
    const profit = Math.round(rev - totCost);
    const roi = totCost > 0 ? Math.round((profit / totCost) * 1000) / 10 : 0;
    return {
      scenario: label,
      responseRatePct: rate,
      expectedResponders: resp,
      projectedRevenue: rev,
      totalCost: totCost,
      netProfit: profit,
      roiPct: roi,
    };
  };

  const conservative = evalScenario('Conservative', 0.65);
  const expected = evalScenario('Expected', 1.0);
  const optimistic = evalScenario('Optimistic', 1.35);

  const responders = expected.expectedResponders;
  const incrementalOrders = Math.round(responders * params.upliftMultiplier);
  const grossIncrementalRevenue = expected.projectedRevenue;
  const discountCost = Math.round(grossIncrementalRevenue * (params.discountPct / 100));
  const totalCost = expected.totalCost;
  const budgetCap = params.budgetCap ?? Math.max(totalCost, params.fixedCost);
  const netIncrementalProfit = expected.netProfit;
  const roiPct = expected.roiPct;

  return {
    segmentName: segment.name,
    targetedCustomers: targeted,
    avgSpendPerCustomer: Math.round(avgSpend),
    expectedResponders: responders,
    incrementalOrders,
    grossIncrementalRevenue,
    discountCost,
    campaignFixedCost: params.fixedCost,
    totalCost,
    budgetCap,
    budgetRemaining: Math.round(budgetCap - totalCost),
    netIncrementalProfit,
    roiPct,
    scenarios: [conservative, expected, optimistic],
    disclaimer: 'Hypothetical Simulation – Not Actual Campaign Performance',
  };
}

export function generateDeterministicAiResponse(
  question: string,
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult
): string {
  const q = question.toLowerCase();
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const topSeg = [...analytics.segments].sort((a, b) => b.totalRevenue - a.totalRevenue)[0];
  const atRisk = analytics.segments.filter((s) => s.key === 'at_risk' || s.key === 'cannot_lose_them');
  const riskCusts = atRisk.reduce((s, seg) => s + seg.customers, 0);
  const riskRev = atRisk.reduce((s, seg) => s + seg.totalRevenue, 0);

  const lines: string[] = [
    `Deterministic Analytics Response for ${dataset.filename} (${dataset.isSyntheticDemo ? SYNTHETIC_DEMO_NOTICE : dataset.isDemo ? 'Demo Data' : 'Uploaded Dataset'}):`,
  ];

  if (q.includes('churn') || q.includes('risk') || q.includes('predict') || q.includes('lose')) {
    lines.push(
      `• High-priority retention pool: ${riskCusts.toLocaleString()} customers across At Risk & Cannot Lose Them representing ${formatMoney(riskRev, sym, 0, code)} in historical spend.`
    );
    if (predictive.ready) {
      const highBand = predictive.scoredCustomers.filter((c) => c.riskBand === 'High').length;
      lines.push(
        `• Chronological ${predictive.windowDays}-day ML model (${predictive.primaryModelName}, ROC-AUC ${predictive.models[0]?.rocAuc.toFixed(3)}) flags ${highBand.toLocaleString()} accounts in the High churn probability tier.`
      );
    } else {
      lines.push(`• Predictive churn ML note: ${predictive.reason}`);
    }
  } else if (q.includes('category') || q.includes('product') || q.includes('payment') || q.includes('city') || q.includes('location')) {
    if (analytics.categories.length > 0) {
      const topCat = analytics.categories[0];
      lines.push(
        `• Top Category: ${topCat.category} leads with ${formatMoney(topCat.netRevenue, sym, 0, code)} (${topCat.sharePct}% share across ${topCat.orders.toLocaleString()} orders).`
      );
    }
    if (analytics.paymentMethods.length > 0) {
      const topPay = analytics.paymentMethods[0];
      lines.push(
        `• Top Payment Mode: ${topPay.paymentMethod} accounts for ${topPay.sharePct}% of net revenue (${formatMoney(topPay.aov, sym, 0, code)} AOV).`
      );
    }
    if (analytics.locations.length > 0) {
      const topLoc = analytics.locations[0];
      lines.push(
        `• Top Market: ${topLoc.location} generated ${formatMoney(topLoc.netRevenue, sym, 0, code)} (${topLoc.sharePct}%).`
      );
    }
  } else {
    lines.push(
      `• Total Net Revenue: ${formatMoney(analytics.kpis.totalNetRevenue, sym, 0, code)} across ${analytics.kpis.totalCompletedOrders.toLocaleString()} orders and ${analytics.kpis.completedOrderCustomers.toLocaleString()} customers (AOV ${formatMoney(analytics.kpis.aov, sym, 2, code)}).`
    );
    if (topSeg) {
      lines.push(
        `• Leading Segment: ${topSeg.name} (${topSeg.customers.toLocaleString()} customers, ${topSeg.revenueSharePct}% revenue share).`
      );
    }
    lines.push(
      `• Repeat Rate & Pareto: ${analytics.kpis.repeatRatePct.toFixed(1)}% repeat buyers; top 20% generate ${analytics.paretoTop20Pct.toFixed(1)}% of net revenue.`
    );
    lines.push(
      `• Retention Opportunity: Prioritize ${riskCusts.toLocaleString()} At Risk & Cannot Lose Them buyers with targeted reactivation incentives.`
    );
  }

  return lines.join('\n');
}

export function buildPowerBiExportFiles(
  dataset: DatasetRecord,
  analytics: ComputedDatasetAnalytics,
  predictive: PredictiveAnalyticsResult
): { filename: string; content: string; mimeType: string; description: string }[] {
  const formulaPrefixes = ['=', '+', '-', '@', '\t', '\r'];
  const esc = (v: string | number | null | undefined) => {
    const raw = v === null || v === undefined ? '' : String(v);
    const safe = raw.length > 0 && formulaPrefixes.includes(raw[0]) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const toCsv = (headers: string[], rows: (string | number | null | undefined)[][]) =>
    [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');

  const probMap = new Map(predictive.scoredCustomers.map((s) => [s.customerId, s.churnProbabilityPct]));

  const factTransactions = toCsv(
    ['InvoiceNo', 'InvoiceDate', 'CustomerID', 'StockCode', 'Category', 'Location', 'PaymentMethod', 'Quantity', 'UnitPrice', 'Discount', 'LineTotal', 'IsReturn'],
    dataset.cleanedRows.map((r) => [
      r.invoiceNo,
      r.invoiceDate,
      r.customerId,
      r.stockCode,
      r.category,
      r.location,
      r.paymentMethod,
      r.quantity,
      r.unitPrice,
      r.discount,
      r.lineTotal,
      r.isReturn ? 1 : 0,
    ])
  );

  const dimCustomersRfm = toCsv(
    ['CustomerID', 'Location', 'Segment', 'RecencyDays', 'FrequencyOrders', 'MonetaryNet', 'RScore', 'FScore', 'MScore', 'RFMScore', 'RFMCode', 'EstimatedFutureCLV12M', 'ChurnRiskTier', 'PredictedChurnProbPct'],
    analytics.customers.map((c) => [
      c.customerId,
      c.country,
      c.segmentName,
      c.recency,
      c.frequency,
      c.monetary,
      c.rScore,
      c.fScore,
      c.mScore,
      c.rfmScore,
      c.rfmCode,
      c.estimatedFutureClv12m ?? 0,
      c.churnRisk,
      probMap.get(c.customerId) ?? '',
    ])
  );

  const fullProdMap = new Map<
    string,
    {
      code: string;
      description: string;
      category: string;
      netRevenue: number;
      grossRevenue: number;
      refundValue: number;
      netUnits: number;
      invoices: Set<string>;
    }
  >();
  for (const r of dataset.cleanedRows) {
    const key = r.stockCode !== 'UNSPECIFIED' ? r.stockCode : r.description;
    let entry = fullProdMap.get(key);
    if (!entry) {
      entry = {
        code: r.stockCode !== 'UNSPECIFIED' ? r.stockCode : key,
        description: r.description,
        category: r.category,
        netRevenue: 0,
        grossRevenue: 0,
        refundValue: 0,
        netUnits: 0,
        invoices: new Set(),
      };
      fullProdMap.set(key, entry);
    }
    const lineConverted = convertMonetaryAmount(
      r.lineTotal,
      r.originalCurrency ?? dataset.sourceCurrencyCode,
      dataset.currencyCode,
      dataset.customFxRates
    );
    entry.netRevenue += lineConverted;
    if (r.quantity > 0) entry.grossRevenue += lineConverted;
    if (r.quantity < 0) entry.refundValue += Math.abs(lineConverted);
    entry.netUnits += r.quantity;
    entry.invoices.add(r.invoiceNo);
  }
  const fullProducts = Array.from(fullProdMap.values())
    .map((p) => ({
      code: p.code,
      description: p.description,
      category: p.category,
      netUnits: Math.round(p.netUnits * 100) / 100,
      netRevenue: Math.round(p.netRevenue * 100) / 100,
      returnRatePct: p.grossRevenue > 0 ? Math.round((p.refundValue / p.grossRevenue) * 10000) / 100 : 0,
      invoices: p.invoices.size,
    }))
    .sort((a, b) => b.netRevenue - a.netRevenue);

  const dimProducts = toCsv(
    ['StockCode', 'Description', 'Category', 'NetUnits', 'NetRevenue', 'ReturnRatePct', 'Orders'],
    (fullProducts.length > 0 ? fullProducts : analytics.products).map((p) => [
      p.code,
      p.description,
      p.category ?? 'Uncategorized',
      p.netUnits,
      p.netRevenue,
      p.returnRatePct,
      p.invoices,
    ])
  );

  const uniqueDates = Array.from(new Set(dataset.cleanedRows.map((r) => r.invoiceDate))).sort();
  const dimCalendar = toCsv(
    ['Date', 'Year', 'MonthNumber', 'YearMonth', 'Quarter'],
    uniqueDates.map((d) => {
      const [y, m] = d.split('-');
      const q = Math.ceil(Number(m) / 3);
      return [d, y, Number(m), `${y}-${m}`, `Q${q}`];
    })
  );

  const dataDictionary = `# Customer360 AI — Power BI Star-Schema Data Dictionary
Dataset: ${dataset.filename}
Currency: ${dataset.currencyCode ?? 'Unset'} (${dataset.currencySymbol})
Note: This bundle provides clean Power BI-ready star-schema CSV tables, data dictionary, and DAX measures (no proprietary binary .pbix archive is generated).

## Tables & Relationships
- \`fact_transactions.csv\`: Line-level retail orders, quantities, discounts, and net revenue.
  - Many-to-One \`CustomerID\` -> \`dim_customers_rfm[CustomerID]\`
  - Many-to-One \`StockCode\` -> \`dim_products[StockCode]\`
  - Many-to-One \`InvoiceDate\` -> \`dim_calendar[Date]\`
- \`dim_customers_rfm.csv\`: 11-segment RFM classification, 12-month estimated future CLV, and ML churn probability.
- \`dim_products.csv\`: SKU performance, return rates, and categories.
- \`dim_calendar.csv\`: Date hierarchy table for time-intelligence DAX calculations.
`;

  const daxMeasures = `// Customer360 AI — Recommended Power BI DAX Measures
Total Net Revenue = SUM(fact_transactions[LineTotal])
Completed Orders = CALCULATE(DISTINCTCOUNT(fact_transactions[InvoiceNo]), fact_transactions[IsReturn] = 0)
Active Customers = DISTINCTCOUNT(fact_transactions[CustomerID])
Average Order Value = DIVIDE([Total Net Revenue], [Completed Orders], 0)
High Risk Customers = CALCULATE(COUNTROWS(dim_customers_rfm), dim_customers_rfm[ChurnRiskTier] IN {"High Risk", "Churned / Lost"})
Revenue at Risk = CALCULATE([Total Net Revenue], dim_customers_rfm[ChurnRiskTier] IN {"High Risk", "Churned / Lost"})
Estimated 12M Future CLV = SUM(dim_customers_rfm[EstimatedFutureCLV12M])
`;

  return [
    { filename: 'fact_transactions.csv', content: factTransactions, mimeType: 'text/csv;charset=utf-8;', description: 'Order line facts (1 row per SKU transaction)' },
    { filename: 'dim_customers_rfm.csv', content: dimCustomersRfm, mimeType: 'text/csv;charset=utf-8;', description: 'Customer dimension with 11-segment RFM & churn probabilities' },
    { filename: 'dim_products.csv', content: dimProducts, mimeType: 'text/csv;charset=utf-8;', description: 'SKU dimension with net units & return rates' },
    { filename: 'dim_calendar.csv', content: dimCalendar, mimeType: 'text/csv;charset=utf-8;', description: 'Calendar date dimension for DAX time intelligence' },
    { filename: 'DATA_DICTIONARY.md', content: dataDictionary, mimeType: 'text/markdown;charset=utf-8;', description: 'Star-schema keys and relationship guide' },
    { filename: 'POWERBI_MEASURES.dax', content: daxMeasures, mimeType: 'text/plain;charset=utf-8;', description: 'Copy-paste DAX measure definitions' },
  ];
}

export { DEMO_ELBOW_DATA };
