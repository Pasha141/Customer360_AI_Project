import React, { useEffect, useMemo, useState } from 'react';
import { FileDown, RotateCcw } from 'lucide-react';
import { PageId, PredictiveAnalyticsResult } from '../data/sampleData';
import { buildDatasetDiagnosticReport } from '../data/diagnosticEngine';
import {
  buildAutomatedActionMatrix,
  computeProductRecommendationsAndBasket,
  computeSeasonalSalesForecast,
} from '../data/advancedAnalyticsEngine';
import {
  exportExecutiveSummaryPdf,
  exportIntelligenceReportPdf,
} from '../data/reportExportEngine';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  SUPPORTED_CURRENCIES,
  SYNTHETIC_DEMO_NOTICE,
  formatMoney,
  getCurrencySymbolForCode,
  resolveIndianStateFromRow,
} from '../data/universalEngine';
import { AiInsightsPanel } from '../components/AiInsightsPanel';
import { BusinessActionCenter } from '../components/BusinessActionCenter';
import { ChartStoryBox, ExecutiveNarrativeBanner } from '../components/BusinessStory';
import { CurrencyGate } from '../components/CurrencyGate';
import { IndiaGeoMap } from '../components/IndiaGeoMap';
import { HorizontalBarList, RevenueTrendChart, SegmentDonutChart } from '../components/OliveCharts';
import { KpiCard, PreviewCard } from '../components/PreviewCard';
import { SalesAnalytics } from './SalesAnalytics';

interface ExecutiveDashboardProps {
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  predictive: PredictiveAnalyticsResult;
  onNavigate: (page: PageId) => void;
  onConfirmCurrency: (
    datasetId: string,
    code: string,
    symbol: string,
    customFxRates?: Record<string, number>
  ) => void;
  onOpenGlossary?: () => void;
  isAuthenticated?: boolean;
}

type DashboardTab = 'overview' | 'sales-drilldown' | 'ai-bi';

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  dataset,
  analytics,
  predictive,
  onNavigate,
  onConfirmCurrency,
  onOpenGlossary,
  isAuthenticated = false,
}) => {
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [selectedLocation, setSelectedLocation] = useState<string>('All Locations');
  const [selectedState, setSelectedState] = useState<string | null>(null);
  const [monthWindow, setMonthWindow] = useState<'all' | 'recent6' | 'recent3'>('all');
  const [selectedSegmentKey, setSelectedSegmentKey] = useState<string | null>(null);
  const [pdfExportNotice, setPdfExportNotice] = useState<string | null>(null);

  useEffect(() => {
    setSelectedState(null);
    setSelectedLocation('All Locations');
    setSelectedSegmentKey(null);
  }, [dataset.id]);

  const baseVisibleMonths = useMemo(() => {
    const all = analytics.monthlyRevenue;
    if (monthWindow === 'recent6') return all.slice(-6);
    if (monthWindow === 'recent3') return all.slice(-3);
    return all;
  }, [analytics.monthlyRevenue, monthWindow]);

  const stateFilteredRows = useMemo(() => {
    if (!selectedState) return null;
    const monthKeys = new Set(baseVisibleMonths.map((m) => m.month));
    return dataset.cleanedRows.filter((r) => {
      if (resolveIndianStateFromRow(r.state, r.city) !== selectedState) return false;
      const monthKey = r.invoiceDate.slice(0, 7);
      return monthKeys.size === 0 || monthKeys.has(monthKey);
    });
  }, [dataset.cleanedRows, selectedState, baseVisibleMonths]);

  const visibleMonths = useMemo(() => {
    if (!selectedState || !stateFilteredRows) return baseVisibleMonths;
    const monthBucket = new Map<string, { rev: number; inv: Set<string> }>();
    for (const r of stateFilteredRows) {
      const m = r.invoiceDate.slice(0, 7);
      let cur = monthBucket.get(m);
      if (!cur) {
        cur = { rev: 0, inv: new Set() };
        monthBucket.set(m, cur);
      }
      cur.rev += r.lineTotal;
      if (!r.isCancelled && !r.isReturn) cur.inv.add(r.invoiceNo);
    }
    return baseVisibleMonths.map((m, idx, arr) => {
      const entry = monthBucket.get(m.month);
      const rev = Math.round((entry?.rev ?? 0) * 100) / 100;
      const prevEntry = idx > 0 ? monthBucket.get(arr[idx - 1].month) : null;
      const prevRev = prevEntry ? prevEntry.rev : 0;
      const momGrowthPct =
        idx > 0 && prevRev > 0 ? Math.round(((rev - prevRev) / prevRev) * 1000) / 10 : null;
      return {
        ...m,
        netRevenue: rev,
        orders: entry?.inv.size ?? 0,
        momGrowthPct,
      };
    });
  }, [baseVisibleMonths, selectedState, stateFilteredRows]);

  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;

  const kpis = useMemo(() => {
    if (selectedState && stateFilteredRows && stateFilteredRows.length > 0) {
      let rev = 0;
      const orderSet = new Set<string>();
      const custOrders = new Map<string, Set<string>>();
      for (const r of stateFilteredRows) {
        rev += r.lineTotal;
        if (!r.isCancelled && !r.isReturn) {
          orderSet.add(r.invoiceNo);
          let set = custOrders.get(r.customerId);
          if (!set) {
            set = new Set();
            custOrders.set(r.customerId, set);
          }
          set.add(r.invoiceNo);
        }
      }
      const totalCustomers = custOrders.size;
      const orders = orderSet.size;
      const repeatCount = Array.from(custOrders.values()).filter((s) => s.size >= 2).length;
      return {
        rev: Math.round(rev * 100) / 100,
        totalCustomers,
        orders,
        aov: orders > 0 ? rev / orders : 0,
        repeatRate: totalCustomers > 0 ? (repeatCount / totalCustomers) * 100 : 0,
      };
    }

    if (
      monthWindow === 'all' &&
      (selectedLocation === 'All Locations' || selectedLocation === 'All Countries') &&
      !selectedState
    ) {
      return {
        rev: analytics.kpis.totalNetRevenue,
        totalCustomers: analytics.kpis.completedOrderCustomers,
        orders: analytics.kpis.totalCompletedOrders,
        aov: analytics.kpis.aov,
        repeatRate: analytics.kpis.repeatRatePct,
      };
    }

    const rev = visibleMonths.reduce((acc, m) => {
      const part =
        selectedLocation === 'All Locations' || selectedState
          ? m.netRevenue
          : (m.countrySplit[selectedLocation] ?? 0);
      return acc + part;
    }, 0);

    const locMatch = analytics.locations.find((l) => l.location === selectedLocation);
    const ratio =
      selectedLocation === 'All Locations'
        ? 1
        : Math.max(0.01, (locMatch?.sharePct ?? 10) / 100);

    const orders = Math.max(
      1,
      Math.round(visibleMonths.reduce((acc, m) => acc + m.orders, 0) * ratio)
    );
    const totalCustomers =
      selectedLocation === 'All Locations'
        ? analytics.kpis.completedOrderCustomers
        : locMatch?.customers ?? Math.max(1, Math.round(analytics.kpis.completedOrderCustomers * ratio));
    const aov = orders > 0 ? rev / orders : 0;
    return {
      rev,
      totalCustomers,
      orders,
      aov,
      repeatRate: analytics.kpis.repeatRatePct,
    };
  }, [analytics, visibleMonths, monthWindow, selectedLocation, selectedState, stateFilteredRows]);

  const visibleProducts = useMemo(() => {
    if (selectedState && stateFilteredRows && stateFilteredRows.length > 0) {
      const prodMap = new Map<
        string,
        { code: string; description: string; gross: number; returns: number; net: number; units: number }
      >();
      for (const r of stateFilteredRows) {
        const key = `${r.stockCode}||${r.description}`;
        let entry = prodMap.get(key);
        if (!entry) {
          entry = { code: r.stockCode, description: r.description, gross: 0, returns: 0, net: 0, units: 0 };
          prodMap.set(key, entry);
        }
        if (r.isReturn || r.isCancelled || r.lineTotal < 0) {
          entry.returns += Math.abs(r.lineTotal);
        } else {
          entry.gross += r.lineTotal;
          entry.units += r.quantity;
        }
        entry.net += r.lineTotal;
      }
      return Array.from(prodMap.values())
        .map((p) => ({
          code: p.code,
          description: p.description,
          unitsSold: Math.round(p.units),
          netRevenue: Math.round(p.net * 100) / 100,
          returnRatePct: p.gross > 0 ? Math.round((p.returns / p.gross) * 1000) / 10 : 0,
          country: selectedState,
        }))
        .sort((a, b) => b.netRevenue - a.netRevenue)
        .slice(0, 6);
    }

    const filtered =
      selectedLocation === 'All Locations'
        ? analytics.products
        : analytics.products.filter((p) => p.country === selectedLocation);
    return filtered.length > 0 ? filtered : analytics.products.slice(0, 6);
  }, [analytics.products, selectedLocation, selectedState, stateFilteredRows]);

  const activeSegment = analytics.segments.find((s) => s.key === selectedSegmentKey);
  const maxHistCount = Math.max(...analytics.rfmHistogram.map((b) => b.customers), 1);

  const pc = analytics.periodComparison;
  const showPeriodDelta =
    pc.available &&
    monthWindow === 'all' &&
    selectedLocation === 'All Locations' &&
    !selectedState;
  const deltaSuffix = pc.available ? `vs ${pc.previousLabel}` : undefined;

  // Dynamic chart stories computed from real visible numbers
  const peakMonth = visibleMonths.reduce(
    (best, m) => {
      const v =
        selectedLocation === 'All Locations' || selectedState
          ? m.netRevenue
          : (m.countrySplit[selectedLocation] ?? 0);
      return v > best.val ? { month: m.month, val: v } : best;
    },
    { month: '', val: -Infinity }
  );
  const latestMonth = visibleMonths[visibleMonths.length - 1];

  const topRevenueSeg = [...analytics.segments]
    .filter((s) => s.customers > 0)
    .sort((a, b) => b.totalRevenue - a.totalRevenue)[0];
  const riskGroupCount = analytics.segments
    .filter((s) => s.key === 'at_risk' || s.key === 'cannot_lose_them')
    .reduce((sum, s) => sum + s.customers, 0);

  const topScoreBin = analytics.rfmHistogram.reduce(
    (best, b) => (b.customers > best.customers ? b : best),
    { score: 3, customers: 0 }
  );
  const highScoreCount = analytics.rfmHistogram
    .filter((b) => b.score >= 12)
    .reduce((s, b) => s + b.customers, 0);

  const topLoc = analytics.locations[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold text-[#343126]">Executive Dashboard</h1>
          <p className="text-sm text-[#827968] mt-1">
            {dataset.isSyntheticDemo
              ? SYNTHETIC_DEMO_NOTICE
              : dataset.isDemo
              ? 'DEMO DATA'
              : 'USER-UPLOADED DATA'}{' '}
            · {dataset.filename} · {dataset.qualitySummary.cleanRows.toLocaleString()} cleaned records ·{' '}
            {analytics.kpis.completedOrderCustomers.toLocaleString()} active buyers
          </p>
        </div>

        <div className="flex flex-wrap max-w-full bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-1 self-start gap-1">
          {[
            { id: 'overview', label: 'Executive Overview' },
            { id: 'sales-drilldown', label: 'Sales, Category & Regional' },
            { id: 'ai-bi', label: 'AI Business Intelligence' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as DashboardTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#343B27] text-[#F8F4E9]'
                  : 'text-[#343126] hover:bg-[#E9DFC9]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <CurrencyGate dataset={dataset} onConfirmCurrency={onConfirmCurrency}>
        {activeTab === 'sales-drilldown' ? (
          <SalesAnalytics
            dataset={dataset}
            analytics={analytics}
            onConfirmCurrency={onConfirmCurrency}
            embedded
          />
        ) : activeTab === 'ai-bi' ? (
          <AiInsightsPanel
            dataset={dataset}
            analytics={analytics}
            predictive={predictive}
            activeFilters={{ selectedLocation, monthWindow }}
            isAuthenticated={isAuthenticated}
          />
        ) : (
          <div className="space-y-6">
            {/* Display Currency & FX Provenance Strip */}
            <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 min-w-0">
                <div className="text-[#343126] font-semibold">
                  Original Currency: <span className="text-[#76543B]">{analytics.currencyProvenance.originalSummary}</span>
                  {' · '}
                  Display Currency: <span className="text-[#343B27]">{analytics.currencyProvenance.displayCode ?? 'Unset'}</span>
                </div>
                <p className="text-[#827968] leading-relaxed">
                  {analytics.currencyProvenance.conversionNote}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="dash-display-currency" className="text-[#827968] font-medium whitespace-nowrap">
                  Display Currency
                </label>
                <select
                  id="dash-display-currency"
                  value={dataset.currencyCode ?? 'INR'}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    onConfirmCurrency(
                      dataset.id,
                      nextCode,
                      getCurrencySymbolForCode(nextCode)
                    );
                  }}
                  className="bg-[#E9DFC9]/50 border border-[#D5C8AF] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#343126] focus:outline-none focus:ring-2 focus:ring-[#A58A5A]"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol.trim()})
                    </option>
                  ))}
                  {dataset.currencyCode &&
                    !SUPPORTED_CURRENCIES.some((c) => c.code === dataset.currencyCode) && (
                      <option value={dataset.currencyCode}>
                        {dataset.currencyCode} ({dataset.currencySymbol.trim()})
                      </option>
                    )}
                </select>
              </div>
            </div>

            {/* Executive 5-Question Plain-English Story */}
            <ExecutiveNarrativeBanner
              dataset={dataset}
              analytics={analytics}
              predictive={predictive}
              onNavigate={onNavigate}
            />

            {/* Filters + Period Note */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-1">
                  {[
                    { id: 'all', label: 'All Months' },
                    { id: 'recent6', label: 'Last 6M' },
                    { id: 'recent3', label: 'Last 3M' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMonthWindow(opt.id as 'all' | 'recent6' | 'recent3')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        monthWindow === opt.id
                          ? 'bg-[#343B27] text-[#F8F4E9]'
                          : 'text-[#343126] hover:bg-[#E9DFC9]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {pc.available && (
                  <span className="text-xs text-[#827968]">{pc.note}</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onOpenGlossary && (
                  <button
                    type="button"
                    onClick={onOpenGlossary}
                    className="text-xs text-[#76543B] hover:text-[#343126] underline whitespace-nowrap"
                  >
                    What do KPI terms mean?
                  </button>
                )}
                {selectedState && (
                  <button
                    type="button"
                    onClick={() => setSelectedState(null)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#76543B] hover:bg-[#5E422E] text-[#F8F4E9] text-xs font-medium transition-colors"
                  >
                    <span>State: {selectedState}</span>
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
                {analytics.hasLocation && analytics.locations.length > 0 && (
                  <select
                    aria-label="Filter by location"
                    value={selectedLocation}
                    onChange={(e) => {
                      setSelectedLocation(e.target.value);
                      setSelectedState(null);
                    }}
                    className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs font-medium text-[#343126] focus:outline-none focus:ring-2 focus:ring-[#A58A5A]"
                  >
                    <option value="All Locations">All Locations</option>
                    {analytics.locations.slice(0, 20).map((loc) => (
                      <option key={loc.location} value={loc.location}>
                        {loc.location}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const res = exportExecutiveSummaryPdf(dataset, analytics, predictive, {
                      locationFilter: selectedState ? `${selectedState} (State)` : selectedLocation,
                    });
                    setPdfExportNotice(
                      `Exported ${res.filename} (${(res.byteLength / 1024).toFixed(1)} KB).`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9] transition-colors whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Export Summary PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const diag = buildDatasetDiagnosticReport(dataset, analytics, predictive);
                    const seasonalForecast = computeSeasonalSalesForecast(analytics, 3);
                    const basket = computeProductRecommendationsAndBasket(dataset);
                    const actionMatrix = buildAutomatedActionMatrix(dataset, analytics, predictive);
                    const res = exportIntelligenceReportPdf(dataset, analytics, predictive, diag, {
                      seasonalForecast,
                      basketRules: basket.basketRules,
                      actionMatrix,
                    });
                    setPdfExportNotice(
                      `Exported 12-Section AI Intelligence Report (${res.filename}, ${(res.byteLength / 1024).toFixed(1)} KB).`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  AI Intelligence PDF
                </button>
              </div>
            </div>

            {pdfExportNotice && (
              <div className="text-xs text-[#343B27] bg-[#E9DFC9]/70 border border-[#D5C8AF] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                <span>{pdfExportNotice}</span>
                <button
                  type="button"
                  onClick={() => setPdfExportNotice(null)}
                  className="text-[#76543B] hover:text-[#343126] underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* 5 Smart Executive KPI Cards with Comparison & Plain-English Tooltips */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <KpiCard
                label="Total Net Revenue"
                value={formatMoney(kpis.rev, sym, 0, code)}
                detail={`${selectedState ?? selectedLocation} · ${code}`}
                deltaPct={showPeriodDelta ? pc.revenueDeltaPct : null}
                deltaLabel={deltaSuffix}
                helpText="Total money earned after deducting returns and order discounts. Rising revenue with steady orders signals healthy demand."
              />
              <KpiCard
                label="Active Customers"
                value={kpis.totalCustomers.toLocaleString()}
                detail="Completed-order buyers"
                deltaPct={showPeriodDelta ? pc.customersDeltaPct : null}
                deltaLabel={showPeriodDelta && pc.customersDeltaPct !== null ? deltaSuffix : undefined}
                helpText="Unique buyers who completed at least one purchase. Growing active buyer counts mean broader market reach."
              />
              <KpiCard
                label="Total Orders"
                value={kpis.orders.toLocaleString()}
                detail="Completed invoices"
                deltaPct={showPeriodDelta ? pc.ordersDeltaPct : null}
                deltaLabel={deltaSuffix}
                helpText="Count of completed checkout invoices (excluding returned/cancelled orders)."
              />
              <KpiCard
                label="Average Order Value"
                value={formatMoney(kpis.aov, sym, 2, code)}
                detail="Revenue per completed order"
                deltaPct={showPeriodDelta ? pc.aovDeltaPct : null}
                deltaLabel={deltaSuffix}
                helpText="Average basket size per order (AOV = Sales / Orders). Product bundles and minimum-spend perks lift AOV."
              />
              <KpiCard
                label="Repeat Purchase Rate"
                value={`${kpis.repeatRate.toFixed(1)}%`}
                detail={`${analytics.repeatStats.repeatBuyers.toLocaleString()} repeat buyers`}
                helpText="Percentage of buyers who ordered 2 or more times. Above 50% shows strong customer satisfaction and habit."
              />
            </div>

            {/* Revenue Trend + Customer Segmentation with Chart Explanations */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <PreviewCard
                title="Monthly Net Revenue Trend"
                subtitle="Hover data points to inspect monthly net revenue and order counts."
                helpText="Tracks whether total revenue is accelerating, holding steady, or slowing down month by month."
              >
                {visibleMonths.length > 0 ? (
                  <>
                    <RevenueTrendChart
                      data={visibleMonths}
                      selectedCountry={selectedState ? 'All Locations' : selectedLocation}
                      currencySymbol={sym}
                      currencyCode={code}
                    />
                    <ChartStoryBox
                      story={{
                        whatItShows: `Month-by-month net revenue across ${visibleMonths.length} active months (${visibleMonths[0].month} to ${latestMonth.month}).`,
                        observation: `Peak revenue occurred in ${peakMonth.month} (${formatMoney(
                          peakMonth.val,
                          sym,
                          0,
                          code
                        )}). Latest month (${latestMonth.month}) recorded ${formatMoney(
                          selectedLocation === 'All Locations' || selectedState
                            ? latestMonth.netRevenue
                            : latestMonth.countrySplit[selectedLocation] ?? 0,
                          sym,
                          0,
                          code
                        )}${
                          latestMonth.momGrowthPct !== null
                            ? ` (${latestMonth.momGrowthPct >= 0 ? '+' : ''}${latestMonth.momGrowthPct.toFixed(1)}% vs prior month)`
                            : ''
                        }.`,
                        whyItMatters:
                          'Spotting peak vs slow months lets inventory, staffing, and promotions match real buying cycles rather than reacting late.',
                        action:
                          latestMonth.momGrowthPct !== null && latestMonth.momGrowthPct < 0
                            ? 'Latest month cooled down—review high-return SKUs and send win-back campaigns to overdue buyers.'
                            : 'Reinforce top-selling products ahead of the next seasonal wave and target 1-time buyers for repeat baskets.',
                      }}
                    />
                  </>
                ) : (
                  <p className="text-xs text-[#827968] py-8 text-center">
                    No monthly revenue records in selection.
                  </p>
                )}
              </PreviewCard>

              <PreviewCard
                title="11-Segment Customer Distribution"
                subtitle={
                  activeSegment
                    ? `${activeSegment.name}: ${activeSegment.customers.toLocaleString()} customers (${activeSegment.sharePct}%) · Avg Spend ${formatMoney(activeSegment.avgMonetary, sym, 0, code)}`
                    : 'Click any segment slice or legend row to inspect segment metrics.'
                }
                helpText="Groups every customer into 11 practical behavioral tiers based on how recently, how often, and how much they buy."
                action={
                  <button
                    type="button"
                    onClick={() => onNavigate('segmentation')}
                    className="text-xs font-medium text-[#F8F4E9] underline whitespace-nowrap"
                  >
                    Explore All 11 Cards
                  </button>
                }
              >
                <SegmentDonutChart
                  segments={analytics.segments}
                  selectedKey={selectedSegmentKey}
                  onSelect={setSelectedSegmentKey}
                />
                {topRevenueSeg && (
                  <ChartStoryBox
                    story={{
                      whatItShows:
                        'Share of your customer base across 11 mutually exclusive loyalty and risk tiers.',
                      observation: `${topRevenueSeg.name} (${topRevenueSeg.customers.toLocaleString()} buyers, ${topRevenueSeg.sharePct.toFixed(
                        1
                      )}%) drives ${topRevenueSeg.revenueSharePct.toFixed(
                        1
                      )}% of revenue, while ${riskGroupCount.toLocaleString()} buyers sit in At Risk or Cannot Lose Them.`,
                      whyItMatters:
                        'Treating VIPs and slipping buyers with the same discount wastes margin and misses urgent retention saves.',
                      action:
                        'Click "Explore All 11 Cards" to inspect plain-English playbooks and filter each segment customer list.',
                    }}
                  />
                )}
              </PreviewCard>
            </div>

            {/* Business Action Center (8 Dedicated Signals) */}
            <BusinessActionCenter signals={analytics.actionCenter} onNavigate={onNavigate} />

            {/* Interactive India Map */}
            <IndiaGeoMap
              dataset={dataset}
              analytics={analytics}
              onNavigate={onNavigate}
              selectedState={selectedState}
              onSelectState={(nextState) => {
                setSelectedState(nextState);
                if (nextState) setSelectedLocation('All Locations');
              }}
            />

            {/* RFM Overview + Top Products */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <PreviewCard
                title="RFM Score Distribution (3–15 Combined Scale)"
                subtitle="Sum of Recency (1–5), Frequency (1–5), and Monetary (1–5) across all scored customers."
                helpText="Customers scoring 12–15 are your healthiest repeat buyers; scores 3–6 indicate inactive or one-time shoppers."
                action={
                  <button
                    type="button"
                    onClick={() => onNavigate('rfm-analysis')}
                    className="text-xs font-medium text-[#F8F4E9] underline whitespace-nowrap"
                  >
                    Open RFM Engine
                  </button>
                }
              >
                <div className="flex items-end gap-1.5 h-44 pt-4">
                  {analytics.rfmHistogram.map((bin) => {
                    const pct = Math.round((bin.customers / maxHistCount) * 100);
                    return (
                      <div key={bin.score} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                        <span className="text-[10px] text-[#827968] tabular-nums">{bin.customers}</span>
                        <div
                          className="w-full rounded-t bg-[#A58A5A] hover:bg-[#76543B] transition-colors"
                          style={{ height: `${bin.customers > 0 ? Math.max(8, pct * 0.78) : 2}%` }}
                          title={`RFM Score ${bin.score}: ${bin.customers} customers`}
                        />
                        <span className="text-[11px] font-medium text-[#343126] tabular-nums">
                          {bin.score}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <ChartStoryBox
                  story={{
                    whatItShows:
                      'How many customers fall at each combined RFM health score from 3 (lowest) to 15 (highest).',
                    observation: `The most common RFM score is ${topScoreBin.score} (${topScoreBin.customers.toLocaleString()} buyers), and ${highScoreCount.toLocaleString()} customers score 12 or higher.`,
                    whyItMatters:
                      'A healthy right-shifted curve means loyal repeat habits; a left-heavy bulge signals many one-time or cooling buyers.',
                    action:
                      'Nudge mid-score buyers (scores 7–10) with second-order incentives before they slide downward.',
                  }}
                />
              </PreviewCard>

              <PreviewCard
                title="Top Products & Market Footprint"
                subtitle="Computed from active dataset product SKUs and regional revenue split."
                helpText="Shows which hero items bring in net revenue and whether refunds are eating into any product line."
              >
                <div className="space-y-5">
                  {analytics.hasProductCode && visibleProducts.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[#D5C8AF] text-[#827968]">
                            <th className="text-left py-2 pr-2 font-semibold">SKU / Code</th>
                            <th className="text-left py-2 pr-2 font-semibold">Product</th>
                            <th className="text-right py-2 px-2 font-semibold">Net Revenue</th>
                            <th className="text-right py-2 pl-2 font-semibold">Return %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D5C8AF]/60">
                          {visibleProducts.slice(0, 5).map((prod) => (
                            <tr key={`${prod.code}-${prod.description}`} className="hover:bg-[#E9DFC9]/40">
                              <td className="py-2 pr-2 font-medium tabular-nums text-[#343126]">{prod.code}</td>
                              <td className="py-2 pr-2 text-[#343126] truncate max-w-[200px]">{prod.description}</td>
                              <td className="py-2 px-2 text-right tabular-nums font-medium text-[#343126]">
                                {formatMoney(prod.netRevenue, sym, 0, code)}
                              </td>
                              <td className="py-2 pl-2 text-right tabular-nums text-[#827968]">
                                {prod.returnRatePct.toFixed(2)}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-[#827968] py-4">
                      Map StockCode / ProductID or Description in Data Management to view product rankings.
                    </p>
                  )}

                  {analytics.hasLocation && analytics.locations.length > 0 && (
                    <div className="pt-3 border-t border-[#D5C8AF]/80">
                      <div className="text-xs font-semibold text-[#343B27] mb-2">
                        Top Markets by Net Revenue
                      </div>
                      <HorizontalBarList
                        items={analytics.locations.slice(0, 4).map((c) => ({
                          label: `${c.location} (${c.customers.toLocaleString()} buyers)`,
                          value: c.netRevenue,
                          formatted: `${formatMoney(c.netRevenue, sym, 0, code)} · ${c.sharePct}%`,
                          color: c.location === selectedLocation ? '#76543B' : '#78836A',
                        }))}
                      />
                    </div>
                  )}

                  {topLoc && (
                    <ChartStoryBox
                      story={{
                        whatItShows:
                          'Leading SKUs alongside the top geographic markets driving net revenue.',
                        observation: `${
                          visibleProducts[0]
                            ? `${visibleProducts[0].description} is the #1 product (${formatMoney(
                                visibleProducts[0].netRevenue,
                                sym,
                                0,
                                code
                              )})`
                            : 'Product leaders computed'
                        } while ${topLoc.location} generates ${topLoc.sharePct}% of revenue.`,
                        whyItMatters:
                          'Aligning hero product stock with top regional demand prevents stockouts in key cities.',
                        action:
                          'Pair top SKUs in bundle campaigns within your highest-converting markets.',
                      }}
                    />
                  )}
                </div>
              </PreviewCard>
            </div>

            {/* Key Business Developments */}
            <PreviewCard
              title="Key Business Developments"
              subtitle="Important factual shifts computed deterministically from your active dataset."
              action={
                <button
                  type="button"
                  onClick={() => setActiveTab('ai-bi')}
                  className="text-xs font-medium text-[#F8F4E9] underline whitespace-nowrap"
                >
                  Ask AI Assistant
                </button>
              }
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {analytics.insights.map((item) => (
                  <div
                    key={item.title}
                    className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg p-3.5"
                  >
                    <div className="text-sm font-semibold text-[#343126]">{item.title}</div>
                    <p className="text-xs text-[#827968] mt-1 leading-relaxed">{item.body}</p>
                  </div>
                ))}
              </div>
            </PreviewCard>
          </div>
        )}
      </CurrencyGate>
    </div>
  );
};
