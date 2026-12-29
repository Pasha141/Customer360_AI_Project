import React, { useMemo, useState } from 'react';
import { downloadCsv } from '../data/sampleData';
import { computeProductRecommendationsAndBasket } from '../data/advancedAnalyticsEngine';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  formatMoney,
} from '../data/universalEngine';
import { ChartStoryBox } from '../components/BusinessStory';
import { CurrencyGate } from '../components/CurrencyGate';
import { HorizontalBarList, RevenueTrendChart } from '../components/OliveCharts';
import { KpiCard, PreviewCard } from '../components/PreviewCard';

interface SalesAnalyticsProps {
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  onConfirmCurrency: (datasetId: string, code: string, symbol: string) => void;
  embedded?: boolean;
}

export const SalesAnalytics: React.FC<SalesAnalyticsProps> = ({
  dataset,
  analytics,
  onConfirmCurrency,
  embedded = false,
}) => {
  const [selectedLocation, setSelectedLocation] = useState<string>('All Locations');
  const [startIdx, setStartIdx] = useState<number>(0);
  const [endIdx, setEndIdx] = useState<number>(() =>
    Math.max(0, analytics.monthlyRevenue.length - 1)
  );
  const [selectedRecSku, setSelectedRecSku] = useState<string>('ALL');

  const basketAndRecs = useMemo(
    () => computeProductRecommendationsAndBasket(dataset),
    [dataset]
  );

  const uniqueSourceProducts = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of basketAndRecs.recommendations) {
      if (!map.has(r.sourceSku)) map.set(r.sourceSku, r.sourceName);
    }
    return Array.from(map.entries());
  }, [basketAndRecs.recommendations]);

  const visibleRecommendations = useMemo(() => {
    if (selectedRecSku === 'ALL') return basketAndRecs.recommendations.slice(0, 14);
    return basketAndRecs.recommendations
      .filter((r) => r.sourceSku === selectedRecSku)
      .slice(0, 12);
  }, [basketAndRecs.recommendations, selectedRecSku]);

  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const maxMonthIdx = Math.max(0, analytics.monthlyRevenue.length - 1);
  const clampedStart = Math.min(startIdx, maxMonthIdx);
  const clampedEnd = Math.min(endIdx, maxMonthIdx);

  const visibleMonths = useMemo(() => {
    if (analytics.monthlyRevenue.length === 0) return [];
    const low = Math.min(clampedStart, clampedEnd);
    const high = Math.max(clampedStart, clampedEnd);
    return analytics.monthlyRevenue.slice(low, high + 1);
  }, [analytics.monthlyRevenue, clampedStart, clampedEnd]);

  const metrics = useMemo(() => {
    const isFullAll =
      selectedLocation === 'All Locations' &&
      visibleMonths.length === analytics.monthlyRevenue.length;

    if (isFullAll) {
      return {
        netRevenue: analytics.kpis.totalNetRevenue,
        orders: analytics.kpis.totalCompletedOrders,
        aov: analytics.kpis.aov,
        refunds: analytics.kpis.refundAmount,
      };
    }

    const locMatch = analytics.locations.find((l) => l.location === selectedLocation);
    const ratio =
      selectedLocation === 'All Locations'
        ? 1
        : Math.max(0.01, (locMatch?.sharePct ?? 5) / 100);

    const netRevenue = visibleMonths.reduce((sum, m) => {
      const part =
        selectedLocation === 'All Locations'
          ? m.netRevenue
          : (m.countrySplit[selectedLocation] ?? 0);
      return sum + part;
    }, 0);

    const orders =
      selectedLocation === 'All Locations'
        ? visibleMonths.reduce((sum, m) => sum + m.orders, 0)
        : Math.max(
            0,
            Math.round(visibleMonths.reduce((sum, m) => sum + m.orders, 0) * ratio)
          );
    const aov = orders > 0 ? netRevenue / orders : 0;
    const windowRatio =
      analytics.kpis.totalNetRevenue > 0
        ? Math.max(0, netRevenue / analytics.kpis.totalNetRevenue)
        : 0;
    const refunds = Math.round(analytics.kpis.refundAmount * windowRatio * 100) / 100;
    return { netRevenue, orders, aov, refunds };
  }, [analytics, visibleMonths, selectedLocation]);

  const visibleProducts = useMemo(() => {
    const matches =
      selectedLocation === 'All Locations'
        ? analytics.products
        : analytics.products.filter((p) => p.country === selectedLocation);
    return matches.length > 0 ? matches : analytics.products;
  }, [analytics.products, selectedLocation]);

  const peakVisibleMonth = useMemo(() => {
    if (visibleMonths.length === 0) return null;
    return [...visibleMonths].sort((a, b) => {
      const va = selectedLocation === 'All Locations' ? a.netRevenue : (a.countrySplit[selectedLocation] ?? 0);
      const vb = selectedLocation === 'All Locations' ? b.netRevenue : (b.countrySplit[selectedLocation] ?? 0);
      return vb - va;
    })[0];
  }, [visibleMonths, selectedLocation]);

  const topCategory = analytics.categories[0] ?? null;
  const secondCategory = analytics.categories[1] ?? null;
  const topPayment = analytics.paymentMethods[0] ?? null;
  const highestAovPayment = [...analytics.paymentMethods].sort((a, b) => b.aov - a.aov)[0] ?? null;

  const handleExportSales = () => {
    const revHeader = code ? `Net Revenue (${code})` : 'Net Revenue';
    downloadCsv(
      `${dataset.filename.replace(/\.[^.]+$/, '')}_sales_analytics.csv`,
      ['Month', 'Location Filter', revHeader, 'Orders', 'MoM Growth (%)'],
      visibleMonths.map((m) => [
        m.month,
        selectedLocation,
        selectedLocation === 'All Locations'
          ? m.netRevenue
          : (m.countrySplit[selectedLocation] ?? 0),
        m.orders,
        m.momGrowthPct ?? 'Baseline',
      ])
    );
  };

  const content = (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        {!embedded && (
          <div>
            <h1 className="font-heading text-3xl font-bold text-[#343126]">Sales &amp; Category Drilldown</h1>
            <p className="text-sm text-[#827968] mt-1">
              {dataset.isSyntheticDemo
                ? SYNTHETIC_DEMO_NOTICE
                : dataset.isDemo
                ? 'DEMO DATA'
                : 'USER-UPLOADED DATA'}{' '}
              · {dataset.filename} · Revenue velocity, 80/20 Pareto, categories, payment modes, and regional split.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {analytics.monthlyRevenue.length > 1 && (
            <>
              <select
                aria-label="Start month"
                value={clampedStart}
                onChange={(e) => setStartIdx(Number(e.target.value))}
                className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs text-[#343126]"
              >
                {analytics.monthlyRevenue.map((m, idx) => (
                  <option key={m.month} value={idx}>
                    From {m.month}
                  </option>
                ))}
              </select>

              <select
                aria-label="End month"
                value={clampedEnd}
                onChange={(e) => setEndIdx(Number(e.target.value))}
                className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs text-[#343126]"
              >
                {analytics.monthlyRevenue.map((m, idx) => (
                  <option key={m.month} value={idx}>
                    To {m.month}
                  </option>
                ))}
              </select>
            </>
          )}

          {analytics.hasLocation && analytics.locations.length > 0 && (
            <select
              aria-label="Filter by location"
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
              className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs text-[#343126]"
            >
              <option value="All Locations">All Locations</option>
              {analytics.locations.slice(0, 25).map((loc) => (
                <option key={loc.location} value={loc.location}>
                  {loc.location}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleExportSales}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap"
          >
            Export Sales CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Filtered Net Revenue"
          value={formatMoney(metrics.netRevenue, sym, 0, code)}
          detail={`${visibleMonths.length} month window · ${selectedLocation}`}
          helpText="Net completed revenue (returns subtracted) inside the date range and location selected above."
        />
        <KpiCard
          label="Completed Orders"
          value={metrics.orders.toLocaleString()}
          detail="Excludes return/cancelled lines"
          helpText="Unique fulfilled invoices during the selected window."
        />
        <KpiCard
          label="Average Order Value"
          value={formatMoney(metrics.aov, sym, 2, code)}
          detail="Net revenue / completed invoices"
          helpText="Average basket value spent per completed order."
        />
        <KpiCard
          label="Discounts & Returns Offset"
          value={formatMoney(metrics.refunds + analytics.kpis.totalDiscounts, sym, 0, code)}
          detail={`${formatMoney(metrics.refunds, sym, 0, code)} returns · ${formatMoney(analytics.kpis.totalDiscounts, sym, 0, code)} discounts`}
          helpText="Combined value of customer returns and promotional discounts reducing gross sales."
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <PreviewCard
          title="Filtered Revenue Trend"
          subtitle="Interactive monthly trajectory for selected dates and location."
          helpText="Tracks month-by-month sales momentum so seasonal peaks and slowdowns stand out immediately."
        >
          {visibleMonths.length > 0 ? (
            <>
              <RevenueTrendChart
                data={visibleMonths}
                selectedCountry={selectedLocation}
                currencySymbol={sym}
                currencyCode={code}
              />
              {peakVisibleMonth && (
                <ChartStoryBox
                  story={{
                    whatItShows: `Tracks monthly net revenue across ${visibleMonths.length} month(s) for ${selectedLocation}.`,
                    observation: `Peak demand occurred in ${peakVisibleMonth.month} (${formatMoney(
                      selectedLocation === 'All Locations'
                        ? peakVisibleMonth.netRevenue
                        : (peakVisibleMonth.countrySplit[selectedLocation] ?? 0),
                      sym,
                      0,
                      code
                    )}), with total window sales of ${formatMoney(metrics.netRevenue, sym, 0, code)}.`,
                    whyItMatters:
                      'Reveals whether revenue depends on short seasonal spikes or steady month-to-month repeat demand.',
                    action:
                      'Replicate peak-month promotions ahead of slower months to smooth cash flow.',
                  }}
                />
              )}
            </>
          ) : (
            <p className="text-xs text-[#827968] py-8 text-center">No monthly revenue records in selection.</p>
          )}
        </PreviewCard>

        <PreviewCard
          title="80/20 Pareto Revenue Concentration"
          subtitle={`Top 20% of customers generate ${analytics.paretoTop20Pct.toFixed(1)}% of cumulative net revenue (${analytics.customersFor80Pct.toLocaleString()} buyers reach 80%).`}
          helpText="Tests how heavily your business relies on its highest-spending customers."
        >
          <div className="space-y-3">
            <div className="flex items-end gap-2 h-40 pt-2">
              {analytics.paretoDeciles.map((pt, idx) => (
                <div key={pt.decile} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
                  <span className="text-[10px] text-[#827968] tabular-nums">{pt.cumRevenuePct.toFixed(0)}%</span>
                  <div
                    className={`w-full rounded-t ${idx <= 1 ? 'bg-[#76543B]' : 'bg-[#78836A]'}`}
                    style={{ height: `${Math.max(4, Math.round(pt.cumRevenuePct * 0.78))}%` }}
                    title={`${pt.decile} of customers -> ${pt.cumRevenuePct}% cumulative revenue`}
                  />
                  <span className="text-[10px] text-[#343126] tabular-nums whitespace-nowrap">{pt.decile}</span>
                </div>
              ))}
            </div>
            <ChartStoryBox
              story={{
                whatItShows:
                  'Measures cumulative revenue earned as you add customers ranked from highest spenders (top 10%) to lowest.',
                observation: `The top 20% of buyers generate ${analytics.paretoTop20Pct.toFixed(
                  1
                )}% of revenue, and ${analytics.customersFor80Pct.toLocaleString()} customers account for 80% of all sales.`,
                whyItMatters:
                  'Losing even a small fraction of your top deciles causes disproportionate revenue drops.',
                action:
                  'Protect high-spend Champions and Loyalists with dedicated VIP retention before discounting broadly.',
              }}
            />
          </div>
        </PreviewCard>
      </div>

      {/* Category & Payment Method Drilldown */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <PreviewCard
          title="Category Performance"
          subtitle="Revenue and order volume across product categories."
          helpText="Shows which product departments drive the largest share of revenue and units sold."
        >
          {analytics.hasCategory && analytics.categories.length > 0 ? (
            <>
              <HorizontalBarList
                items={analytics.categories.slice(0, 8).map((cat) => ({
                  label: `${cat.category} (${cat.orders.toLocaleString()} orders · ${cat.units.toLocaleString()} units)`,
                  value: Math.max(0, cat.netRevenue),
                  formatted: `${formatMoney(cat.netRevenue, sym, 0, code)} · ${cat.sharePct}%`,
                  color: '#343B27',
                }))}
              />
              {topCategory && (
                <ChartStoryBox
                  story={{
                    whatItShows: 'Ranks active product categories by net completed revenue and share.',
                    observation: `"${topCategory.category}" leads with ${formatMoney(
                      topCategory.netRevenue,
                      sym,
                      0,
                      code
                    )} (${topCategory.sharePct}% share)${
                      secondCategory ? `, followed by "${secondCategory.category}" (${secondCategory.sharePct}%)` : ''
                    }.`,
                    whyItMatters:
                      'Identifies hero departments for inventory prioritization and lagging categories suited for bundles.',
                    action: `Cross-sell complementary items from "${
                      secondCategory?.category ?? 'secondary categories'
                    }" to "${topCategory.category}" buyers.`,
                  }}
                />
              )}
            </>
          ) : (
            <p className="text-xs text-[#827968] py-6 text-center">
              Map a Category / Department column in Data Management to view category revenue breakdowns.
            </p>
          )}
        </PreviewCard>

        <PreviewCard
          title="Payment Method Revenue & AOV"
          subtitle="Share of revenue and average ticket size per payment mode."
          helpText="Compares checkout preferences and average basket size across UPI, cards, cash, or bank transfers."
        >
          {analytics.hasPaymentMethod && analytics.paymentMethods.length > 0 ? (
            <>
              <HorizontalBarList
                items={analytics.paymentMethods.map((pm) => ({
                  label: `${pm.paymentMethod} (AOV ${formatMoney(pm.aov, sym, 0, code)})`,
                  value: Math.max(0, pm.netRevenue),
                  formatted: `${formatMoney(pm.netRevenue, sym, 0, code)} · ${pm.sharePct}%`,
                  color: '#A58A5A',
                }))}
              />
              {topPayment && (
                <ChartStoryBox
                  story={{
                    whatItShows: 'Breaks down total net revenue and average basket size by checkout payment mode.',
                    observation: `${topPayment.paymentMethod} drives the highest share (${
                      topPayment.sharePct
                    }%), while ${highestAovPayment?.paymentMethod ?? topPayment.paymentMethod} records the largest AOV (${formatMoney(
                      highestAovPayment?.aov ?? topPayment.aov,
                      sym,
                      0,
                      code
                    )}).`,
                    whyItMatters:
                      'Friction at popular payment rails hurts conversion; high-AOV modes signal higher-ticket buyer comfort.',
                    action: `Keep ${topPayment.paymentMethod} prominent at checkout and promote EMI or rewards on ${
                      highestAovPayment?.paymentMethod ?? topPayment.paymentMethod
                    } baskets.`,
                  }}
                />
              )}
            </>
          ) : (
            <p className="text-xs text-[#827968] py-6 text-center">
              Map a PaymentMethod column in Data Management to analyze UPI, Card, Cash, and NetBanking mix.
            </p>
          )}
        </PreviewCard>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <PreviewCard title="Monthly Performance & MoM Growth" subtitle="Exact net revenue, active buyers, and invoice volume by month.">
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#D5C8AF] text-[#827968]">
                  <th className="text-left py-2 pr-2 font-semibold">Month</th>
                  <th className="text-right py-2 px-2 font-semibold">Net Revenue</th>
                  <th className="text-right py-2 px-2 font-semibold">Orders</th>
                  <th className="text-right py-2 px-2 font-semibold">Active Buyers</th>
                  <th className="text-right py-2 pl-2 font-semibold">MoM Growth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5C8AF]/60">
                {visibleMonths.map((m) => {
                  const val =
                    selectedLocation === 'All Locations'
                      ? m.netRevenue
                      : (m.countrySplit[selectedLocation] ?? 0);
                  return (
                    <tr key={m.month} className="hover:bg-[#E9DFC9]/40">
                      <td className="py-2 pr-2 font-medium tabular-nums">{m.month}</td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {formatMoney(val, sym, 2, code)}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{m.orders.toLocaleString()}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{(m.activeCustomers ?? 0).toLocaleString()}</td>
                      <td
                        className={`py-2 pl-2 text-right tabular-nums font-medium ${
                          m.momGrowthPct === null
                            ? 'text-[#827968]'
                            : m.momGrowthPct >= 0
                            ? 'text-[#343B27]'
                            : 'text-[#76543B]'
                        }`}
                      >
                        {m.momGrowthPct === null
                          ? 'Baseline'
                          : `${m.momGrowthPct >= 0 ? '+' : ''}${m.momGrowthPct.toFixed(1)}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </PreviewCard>

        <PreviewCard title="Product Performance & Return Rates" subtitle="Net revenue after accounting for return credit memos.">
          {analytics.hasProductCode && visibleProducts.length > 0 ? (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#D5C8AF] text-[#827968]">
                    <th className="text-left py-2 pr-2 font-semibold">SKU</th>
                    <th className="text-left py-2 pr-2 font-semibold">Description</th>
                    <th className="text-right py-2 px-2 font-semibold">Net Units</th>
                    <th className="text-right py-2 px-2 font-semibold">Net Revenue</th>
                    <th className="text-right py-2 pl-2 font-semibold">Return %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5C8AF]/60">
                  {visibleProducts.map((p, idx) => (
                    <tr key={`${p.code}-${idx}`} className="hover:bg-[#E9DFC9]/40">
                      <td className="py-2 pr-2 font-medium tabular-nums">{p.code}</td>
                      <td className="py-2 pr-2 truncate max-w-[170px]">{p.description}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{p.netUnits.toLocaleString()}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-medium">
                        {formatMoney(p.netRevenue, sym, 2, code)}
                      </td>
                      <td className="py-2 pl-2 text-right tabular-nums text-[#76543B]">
                        {p.returnRatePct.toFixed(2)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-[#827968] py-8 text-center">
              Map StockCode / ProductID or Description in Data Management to view SKU-level revenue and return rates.
            </p>
          )}
        </PreviewCard>
      </div>

      <PreviewCard title="Geographic Market Distribution" subtitle="Revenue share and buyer footprint across active locations.">
        {analytics.hasLocation && analytics.locations.length > 0 ? (
          <HorizontalBarList
            items={analytics.locations.slice(0, 12).map((loc) => ({
              label: `${loc.location} (${loc.orders.toLocaleString()} orders · ${loc.customers.toLocaleString()} buyers)`,
              value: Math.max(0, loc.netRevenue),
              formatted: `${formatMoney(loc.netRevenue, sym, 0, code)} · ${loc.sharePct}%`,
              color: loc.location === selectedLocation ? '#76543B' : '#78836A',
            }))}
          />
        ) : (
          <p className="text-xs text-[#827968] py-6 text-center">
            No Location column (City / State / Country) was mapped for this dataset.
          </p>
        )}
      </PreviewCard>

      {/* Market Basket Analysis & AI Product Recommendation Engine */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <PreviewCard
          title="Market Basket Analysis (Support, Confidence & Lift)"
          subtitle="Association rules mined directly from co-occurring SKU invoices (Lift > 1.05 indicates non-random bundling affinity)."
        >
          {basketAndRecs.available && basketAndRecs.basketRules.length > 0 ? (
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#D5C8AF] text-[#827968]">
                    <th className="text-left py-2 pr-2 font-semibold">If Buyer Purchases</th>
                    <th className="text-left py-2 pr-2 font-semibold">Likely Co-Purchase</th>
                    <th className="text-right py-2 px-2 font-semibold">Pair Orders</th>
                    <th className="text-right py-2 px-2 font-semibold">Support</th>
                    <th className="text-right py-2 px-2 font-semibold">Confidence</th>
                    <th className="text-right py-2 pl-2 font-semibold">Lift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5C8AF]/60">
                  {basketAndRecs.basketRules.map((rule) => (
                    <tr key={rule.id} className="hover:bg-[#E9DFC9]/40">
                      <td className="py-2 pr-2 text-[#343126] font-medium max-w-[160px] truncate">
                        {rule.antecedent}
                      </td>
                      <td className="py-2 pr-2 text-[#343B27] max-w-[160px] truncate">
                        {rule.consequent}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{rule.pairOrders}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{rule.supportPct.toFixed(1)}%</td>
                      <td className="py-2 px-2 text-right tabular-nums">{rule.confidencePct.toFixed(1)}%</td>
                      <td className="py-2 pl-2 text-right tabular-nums font-semibold text-[#76543B]">
                        {rule.lift.toFixed(2)}x
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-[#827968] py-6 text-center">
              {basketAndRecs.reason ?? 'Requires multi-item invoices to compute Market Basket association rules.'}
            </p>
          )}
        </PreviewCard>

        <PreviewCard
          title="AI Product Recommendation Engine (Cosine Similarity)"
          subtitle="Item-to-item collaborative filtering ranking cross-sell candidates by basket vector similarity."
          action={
            uniqueSourceProducts.length > 0 ? (
              <select
                aria-label="Filter anchor product"
                value={selectedRecSku}
                onChange={(e) => setSelectedRecSku(e.target.value)}
                className="bg-[#F8F4E9] text-[#343126] rounded px-2.5 py-1 text-xs font-medium max-w-[200px]"
              >
                <option value="ALL">All Anchor Products</option>
                {uniqueSourceProducts.map(([sku, name]) => (
                  <option key={sku} value={sku}>
                    {name}
                  </option>
                ))}
              </select>
            ) : undefined
          }
        >
          {basketAndRecs.available && visibleRecommendations.length > 0 ? (
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#D5C8AF] text-[#827968]">
                    <th className="text-left py-2 pr-2 font-semibold">Anchor Product</th>
                    <th className="text-left py-2 pr-2 font-semibold">Recommended Pair</th>
                    <th className="text-right py-2 px-2 font-semibold">Avg Price</th>
                    <th className="text-right py-2 px-2 font-semibold">Shared Orders</th>
                    <th className="text-right py-2 pl-2 font-semibold">Cosine Sim.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5C8AF]/60">
                  {visibleRecommendations.map((rec, idx) => (
                    <tr key={`${rec.sourceSku}-${rec.recommendedSku}-${idx}`} className="hover:bg-[#E9DFC9]/40">
                      <td className="py-2 pr-2 text-[#343126] max-w-[155px] truncate">{rec.sourceName}</td>
                      <td className="py-2 pr-2 font-medium text-[#343B27] max-w-[155px] truncate">
                        {rec.recommendedName}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums text-[#827968]">
                        {rec.recommendedPriceFormatted}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{rec.coPurchaseOrders}</td>
                      <td className="py-2 pl-2 text-right tabular-nums font-semibold text-[#76543B]">
                        {rec.cosineSimilarity.toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-[#827968] py-6 text-center">
              {basketAndRecs.reason ?? 'Requires multi-SKU invoices to compute item-to-item cosine similarity.'}
            </p>
          )}
        </PreviewCard>
      </div>
    </div>
  );

  if (embedded) return content;
  return <CurrencyGate dataset={dataset} onConfirmCurrency={onConfirmCurrency}>{content}</CurrencyGate>;
};
