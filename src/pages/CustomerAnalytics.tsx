import React, { useMemo, useState } from 'react';
import { SampleCustomer, downloadCsv } from '../data/sampleData';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  formatMoney,
} from '../data/universalEngine';
import { ChartStoryBox } from '../components/BusinessStory';
import { CurrencyGate } from '../components/CurrencyGate';
import { HorizontalBarList } from '../components/OliveCharts';
import { KpiCard, PreviewCard } from '../components/PreviewCard';

type ChurnFilter = 'All' | SampleCustomer['churnRisk'];

interface CustomerAnalyticsProps {
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  initialCustomerId?: string | null;
  onConfirmCurrency: (datasetId: string, code: string, symbol: string) => void;
}

function getCohortCellStyle(rate: number | null): string {
  if (rate === null) return 'bg-[#E9DFC9]/30 text-[#827968]';
  if (rate >= 80) return 'bg-[#343B27] text-[#F8F4E9] font-semibold';
  if (rate >= 28) return 'bg-[#5C684D] text-[#F8F4E9] font-medium';
  if (rate >= 22) return 'bg-[#78836A] text-[#F8F4E9]';
  if (rate >= 18) return 'bg-[#D5C8AF] text-[#343126]';
  return 'bg-[#E9DFC9] text-[#343126]';
}

export const CustomerAnalytics: React.FC<CustomerAnalyticsProps> = ({
  dataset,
  analytics,
  initialCustomerId,
  onConfirmCurrency,
}) => {
  const topCustomers = useMemo(
    () => [...analytics.customers].sort((a, b) => b.monetary - a.monetary).slice(0, 6),
    [analytics.customers]
  );

  const [lookupInput, setLookupInput] = useState<string>(
    () => initialCustomerId || topCustomers[0]?.customerId || ''
  );
  const [churnFilter, setChurnFilter] = useState<ChurnFilter>('All');

  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;

  const selectedCustomer = useMemo(() => {
    const normalized = lookupInput.trim().toLowerCase();
    if (!normalized) return null;
    return (
      analytics.customers.find((c) => c.customerId.toLowerCase() === normalized) ??
      analytics.customers.find((c) => c.customerId.toLowerCase().startsWith(normalized)) ??
      null
    );
  }, [analytics.customers, lookupInput]);

  const filteredChurnCustomers = useMemo(() => {
    if (churnFilter === 'All') return analytics.customers;
    return analytics.customers.filter((c) => c.churnRisk === churnFilter);
  }, [analytics.customers, churnFilter]);

  const historicalClv = useMemo(() => {
    if (!selectedCustomer) return 0;
    return selectedCustomer.estimatedHistoricalClv ?? Math.round(selectedCustomer.monetary);
  }, [selectedCustomer]);

  const futureClv12m = useMemo(() => {
    if (!selectedCustomer) return 0;
    if (selectedCustomer.estimatedFutureClv12m !== undefined) {
      return selectedCustomer.estimatedFutureClv12m;
    }
    const avgOrderVal = selectedCustomer.monetary / Math.max(selectedCustomer.frequency, 1);
    const repeatMultiplier = selectedCustomer.frequency > 1 ? 1.35 : 1.05;
    return Math.round(avgOrderVal * repeatMultiplier);
  }, [selectedCustomer]);

  const selectedAov = useMemo(() => {
    if (!selectedCustomer) return 0;
    return (
      selectedCustomer.aov ??
      selectedCustomer.monetary / Math.max(selectedCustomer.frequency, 1)
    );
  }, [selectedCustomer]);

  const highChurnedCount = useMemo(() => {
    if (dataset.isDemo && !dataset.isSyntheticDemo && dataset.cleanedRows.length === 0) {
      return analytics.segments
        .filter((s) => s.key === 'at_risk' || s.key === 'cannot_lose_them' || s.key === 'lost_customers')
        .reduce((sum, s) => sum + s.customers, 0);
    }
    return analytics.customers.filter(
      (c) => c.churnRisk === 'High Risk' || c.churnRisk === 'Churned / Lost'
    ).length;
  }, [dataset.isDemo, dataset.isSyntheticDemo, dataset.cleanedRows.length, analytics.segments, analytics.customers]);

  const topM1Cohort = useMemo(() => {
    const candidates = analytics.cohorts
      .map((row) => ({ cohort: row.cohort, rate: row.rates[1] ?? null }))
      .filter((item): item is { cohort: string; rate: number } => item.rate !== null);
    if (candidates.length === 0) return null;
    return candidates.sort((a, b) => b.rate - a.rate)[0];
  }, [analytics.cohorts]);

  const handleExportCustomers = () => {
    const spendHeader = code ? `Net Spend (${code})` : 'Net Spend';
    downloadCsv(
      `${dataset.filename.replace(/\.[^.]+$/, '')}_customer360.csv`,
      ['Customer ID', 'Location', 'Segment', 'Recency (Days)', 'Orders', spendHeader, 'AOV', 'Est. 12M Future CLV', 'Avg Gap (Days)', 'Churn Risk'],
      filteredChurnCustomers.map((c) => [
        c.customerId,
        c.country,
        c.segmentName,
        c.recency,
        c.frequency,
        c.monetary,
        c.aov ?? (c.frequency > 0 ? Math.round(c.monetary / c.frequency) : 0),
        c.estimatedFutureClv12m ?? 0,
        c.avgGapDays ?? 'Single Order',
        c.churnRisk,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold text-[#343126]">Customer 360°</h1>
          <p className="text-sm text-[#827968] mt-1">
            {dataset.isSyntheticDemo
              ? SYNTHETIC_DEMO_NOTICE
              : dataset.isDemo
              ? 'DEMO DATA'
              : 'USER-UPLOADED DATA'}{' '}
            · {dataset.filename} · Complete customer story: purchase timeline, AOV, historical vs future CLV, favourite products, and next action.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCustomers}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap self-start"
        >
          Export Customer 360° CSV
        </button>
      </div>

      <CurrencyGate dataset={dataset} onConfirmCurrency={onConfirmCurrency}>
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Repeat Purchase Rate"
              value={`${analytics.kpis.repeatRatePct.toFixed(1)}%`}
              detail={`${analytics.repeatStats.repeatBuyers.toLocaleString()} buyers with 2+ orders`}
              helpText="Share of customers returning for multiple purchases."
            />
            <KpiCard
              label="Mean Inter-Order Gap"
              value={
                analytics.repeatStats.avgGapDays !== null
                  ? `${analytics.repeatStats.avgGapDays.toFixed(1)} days`
                  : 'Single-order'
              }
              detail={
                analytics.repeatStats.medianGapDays !== null
                  ? `Median ${analytics.repeatStats.medianGapDays.toFixed(1)} days`
                  : 'No repeat order pairs'
              }
              helpText="Typical days between consecutive orders among repeat buyers."
            />
            <KpiCard
              label="High / Churned Risk"
              value={highChurnedCount.toLocaleString()}
              detail="High-recency retention targets"
              helpText="Accounts showing overdue reorder pauses or dormant status."
            />
            <KpiCard
              label="Top Cohort Retention (M+1)"
              value={topM1Cohort ? `${topM1Cohort.rate.toFixed(1)}%` : 'N/A'}
              detail={topM1Cohort ? `${topM1Cohort.cohort} buyer cohort` : 'Requires 2+ months of orders'}
              helpText="Percentage of first-time buyers from a cohort month who returned the very next month."
            />
          </div>

          {/* Customer 360 Lookup */}
          <PreviewCard
            title="Customer 360° Visual Profile"
            subtitle="Search any Customer ID or click a top account to inspect lifecycle metrics, purchase timeline, historical vs estimated future CLV, and next best action."
            helpText="Separates money already earned (Historical CLV) from projected 12-month spend (Estimated Future CLV) so teams never confuse past revenue with future expectations."
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#D5C8AF]/70">
              <div className="flex items-center gap-2">
                <label htmlFor="customer-lookup-input" className="text-xs font-medium text-[#827968] whitespace-nowrap">
                  Search Customer ID:
                </label>
                <input
                  id="customer-lookup-input"
                  type="text"
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  placeholder={topCustomers[0]?.customerId ?? 'Enter Customer ID'}
                  className="w-48 bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-1.5 text-sm text-[#343126] tabular-nums"
                />
              </div>

              {topCustomers.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[#827968] mr-1">Top Accounts:</span>
                  {topCustomers.map((cust) => (
                    <button
                      key={cust.customerId}
                      type="button"
                      onClick={() => setLookupInput(cust.customerId)}
                      className={`px-2.5 py-1 rounded border transition-colors tabular-nums ${
                        selectedCustomer?.customerId === cust.customerId
                          ? 'bg-[#343B27] text-[#F8F4E9] border-[#343B27]'
                          : 'bg-[#E9DFC9]/40 text-[#343126] border-[#D5C8AF] hover:bg-[#E9DFC9]'
                      }`}
                    >
                      {cust.customerId}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedCustomer ? (
              <div className="pt-4 space-y-5">
                {/* Identity + Segment + Churn + RFM visual meter */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-xl p-4">
                  <div>
                    <div className="font-heading text-2xl font-bold text-[#343126] tabular-nums">
                      Customer #{selectedCustomer.customerId}
                    </div>
                    <div className="text-xs text-[#343126] mt-1">
                      Location:{' '}
                      <span className="font-medium">
                        {selectedCustomer.city && selectedCustomer.state
                          ? `${selectedCustomer.city}, ${selectedCustomer.state}`
                          : selectedCustomer.country}
                      </span>{' '}
                      · Segment:{' '}
                      <span className="font-semibold text-[#343B27]">{selectedCustomer.segmentName}</span> · Churn Status:{' '}
                      <span className="font-semibold text-[#76543B]">{selectedCustomer.churnRisk}</span>
                    </div>
                    <div className="text-[11px] text-[#827968] mt-1 tabular-nums">
                      First Order: {selectedCustomer.firstPurchase ?? '—'} · Last Order: {selectedCustomer.lastPurchase} · Preferred Payment:{' '}
                      {selectedCustomer.preferredPayment ?? 'Not mapped'} · Top Category:{' '}
                      {selectedCustomer.topCategory ?? 'Not mapped'}
                    </div>
                  </div>

                  {/* R / F / M Visual Score Bars */}
                  <div className="flex items-center gap-4 text-xs shrink-0">
                    {[
                      { label: 'Recency (R)', score: selectedCustomer.rScore },
                      { label: 'Frequency (F)', score: selectedCustomer.fScore },
                      { label: 'Monetary (M)', score: selectedCustomer.mScore },
                    ].map((dim) => (
                      <div key={dim.label} className="w-20">
                        <div className="flex justify-between text-[11px] text-[#827968] tabular-nums">
                          <span>{dim.label.split(' ')[0]}</span>
                          <span className="font-bold text-[#343126]">{dim.score}/5</span>
                        </div>
                        <div className="h-2 rounded-sm bg-[#D5C8AF] mt-1 overflow-hidden">
                          <div
                            className="h-full bg-[#343B27]"
                            style={{ width: `${(dim.score / 5) * 100}%` }}
                          />
                        </div>
                      </div>
                    ))}
                    <div className="pl-2 border-l border-[#D5C8AF] text-right">
                      <div className="text-[11px] text-[#827968]">RFM Code</div>
                      <div className="font-heading text-xl font-bold text-[#76543B] tabular-nums">
                        {selectedCustomer.rfmCode}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Core Financial & Lifecycle Metrics (Historical vs Future CLV clearly separated) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-3">
                    <div className="text-[#827968]">Total Spending</div>
                    <div className="font-heading text-lg font-bold text-[#343126] tabular-nums mt-0.5">
                      {formatMoney(selectedCustomer.monetary, sym, 0, code)}
                    </div>
                    <div className="text-[11px] text-[#827968]">Actual net revenue</div>
                  </div>
                  <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-3">
                    <div className="text-[#827968]">Number of Orders</div>
                    <div className="font-heading text-lg font-bold text-[#343126] tabular-nums mt-0.5">
                      {selectedCustomer.frequency}
                    </div>
                    <div className="text-[11px] text-[#827968]">Completed checkouts</div>
                  </div>
                  <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-3">
                    <div className="text-[#827968]">Average Order Value</div>
                    <div className="font-heading text-lg font-bold text-[#343126] tabular-nums mt-0.5">
                      {formatMoney(selectedAov, sym, 0, code)}
                    </div>
                    <div className="text-[11px] text-[#827968]">Spend per order</div>
                  </div>
                  <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-3">
                    <div className="text-[#827968]">Recency &amp; Cadence</div>
                    <div className="font-heading text-lg font-bold text-[#343126] tabular-nums mt-0.5">
                      {selectedCustomer.recency}d
                    </div>
                    <div className="text-[11px] text-[#827968]">
                      {selectedCustomer.avgGapDays !== null
                        ? `Avg gap ${selectedCustomer.avgGapDays}d`
                        : 'Single-order buyer'}
                    </div>
                  </div>
                  <div className="bg-[#E9DFC9]/55 border border-[#D5C8AF] rounded-lg p-3">
                    <div className="text-[#343B27] font-medium">Historical CLV</div>
                    <div className="font-heading text-lg font-bold text-[#343126] tabular-nums mt-0.5">
                      {formatMoney(historicalClv, sym, 0, code)}
                    </div>
                    <div className="text-[11px] text-[#827968]">Earned to date</div>
                  </div>
                  <div className="bg-[#E9DFC9]/55 border border-[#D5C8AF] rounded-lg p-3">
                    <div className="text-[#76543B] font-medium">Est. Future CLV (12M)</div>
                    <div className="font-heading text-lg font-bold text-[#76543B] tabular-nums mt-0.5">
                      {formatMoney(futureClv12m, sym, 0, code)}
                    </div>
                    <div className="text-[11px] text-[#827968]">Projected next year</div>
                  </div>
                </div>

                {/* Recommended Next Action */}
                <div className="bg-[#343B27] text-[#F8F4E9] rounded-lg px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[#A58A5A]">Recommended Next Action: </span>
                    <span>
                      {selectedCustomer.recommendedAction ??
                        'Maintain regular engagement aligned with customer order cadence.'}
                    </span>
                  </div>
                  <span className="text-[#D5C8AF] whitespace-nowrap shrink-0 tabular-nums">
                    Churn Tier: {selectedCustomer.churnRisk}
                  </span>
                </div>

                {/* Purchase Timeline Visual */}
                <div className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-lg p-4">
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="font-semibold text-[#343B27]">
                      Purchase Timeline (Recent Chronological Orders)
                    </span>
                    <span className="text-[#827968] tabular-nums">
                      Showing {selectedCustomer.recentOrders.length} recent invoices
                    </span>
                  </div>
                  {selectedCustomer.recentOrders.length > 0 ? (
                    (() => {
                      const chronological = [...selectedCustomer.recentOrders].reverse();
                      const maxOrd = Math.max(...chronological.map((o) => o.total), 1);
                      return (
                        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 items-end pt-2">
                          {chronological.map((ord) => {
                            const hPct = Math.max(18, Math.round((ord.total / maxOrd) * 100));
                            return (
                              <div key={ord.invoiceNo} className="flex flex-col items-center gap-1 text-[10px]">
                                <span className="font-semibold text-[#343126] tabular-nums">
                                  {formatMoney(ord.total, sym, 0, code, true)}
                                </span>
                                <div className="w-full h-16 flex items-end bg-[#E9DFC9]/60 rounded px-1.5 pt-1">
                                  <div
                                    className="w-full rounded-t bg-[#78836A]"
                                    style={{ height: `${hPct}%` }}
                                    title={`Order ${ord.invoiceNo} on ${ord.date}: ${formatMoney(ord.total, sym, 2, code)} (${ord.items} items)`}
                                  />
                                </div>
                                <span className="text-[#827968] tabular-nums truncate w-full text-center">
                                  {ord.date.slice(2)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()
                  ) : (
                    <p className="text-xs text-[#827968]">No order timeline available.</p>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div>
                    <h3 className="text-xs font-semibold text-[#343B27] mb-2">
                      Favourite Purchased Products
                    </h3>
                    {selectedCustomer.topProducts.length > 0 ? (
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[#D5C8AF] text-[#827968]">
                            <th className="text-left py-1.5 pr-2 font-semibold">SKU</th>
                            <th className="text-left py-1.5 pr-2 font-semibold">Product</th>
                            <th className="text-right py-1.5 px-2 font-semibold">Units</th>
                            <th className="text-right py-1.5 pl-2 font-semibold">Spend</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D5C8AF]/60">
                          {selectedCustomer.topProducts.map((p, idx) => (
                            <tr key={`${p.code}-${idx}`}>
                              <td className="py-1.5 pr-2 tabular-nums font-medium">{p.code}</td>
                              <td className="py-1.5 pr-2 truncate max-w-[180px]">{p.description}</td>
                              <td className="py-1.5 px-2 text-right tabular-nums">{p.units.toLocaleString()}</td>
                              <td className="py-1.5 pl-2 text-right tabular-nums font-medium">
                                {formatMoney(p.spend, sym, 2, code)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <p className="text-xs text-[#827968] py-4">No product-level items available.</p>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-[#343B27] mb-2">
                      Recent Invoices
                    </h3>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#D5C8AF] text-[#827968]">
                          <th className="text-left py-1.5 pr-2 font-semibold">Invoice</th>
                          <th className="text-left py-1.5 pr-2 font-semibold">Date</th>
                          <th className="text-right py-1.5 px-2 font-semibold">Items</th>
                          <th className="text-right py-1.5 pl-2 font-semibold">Invoice Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5C8AF]/60">
                        {selectedCustomer.recentOrders.map((o) => (
                          <tr key={o.invoiceNo}>
                            <td className="py-1.5 pr-2 tabular-nums font-medium">{o.invoiceNo}</td>
                            <td className="py-1.5 pr-2 tabular-nums text-[#827968]">{o.date}</td>
                            <td className="py-1.5 px-2 text-right tabular-nums">{o.items.toLocaleString()}</td>
                            <td className="py-1.5 pl-2 text-right tabular-nums font-medium">
                              {formatMoney(o.total, sym, 2, code)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#827968] py-6 text-center">
                No customer matched ID &ldquo;{lookupInput}&rdquo; in {dataset.filename}. Try one of the Top Accounts above.
              </p>
            )}
          </PreviewCard>

          {/* Top Customers & Churn Risk Monitoring */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <PreviewCard title="Top Customers by Net Spend" subtitle="Top accounts in the active dataset.">
              <HorizontalBarList
                items={topCustomers.map((c) => ({
                  label: `ID ${c.customerId} · ${c.country} (${c.frequency} orders)`,
                  value: Math.max(0, c.monetary),
                  formatted: formatMoney(c.monetary, sym, 0, code),
                  color: '#343B27',
                }))}
              />
              {topCustomers[0] && (
                <ChartStoryBox
                  story={{
                    whatItShows: 'The highest-spending individual accounts ranked by historical net revenue.',
                    observation: `Account #${topCustomers[0].customerId} leads with ${formatMoney(
                      topCustomers[0].monetary,
                      sym,
                      0,
                      code
                    )} across ${topCustomers[0].frequency} completed orders (${topCustomers[0].segmentName}).`,
                    whyItMatters:
                      'Losing even one top account noticeably lowers monthly revenue and profitability.',
                    action:
                      'Click any row in the Watchlist or top buttons above to tailor concierge perks to your top buyers.',
                  }}
                />
              )}
            </PreviewCard>

            <PreviewCard
              title="Churn Risk Watchlist"
              subtitle="Click any customer row to load their Customer 360° profile above."
              action={
                <select
                  aria-label="Filter by churn risk"
                  value={churnFilter}
                  onChange={(e) => setChurnFilter(e.target.value as ChurnFilter)}
                  className="bg-[#F8F4E9] text-[#343126] rounded px-2.5 py-1 text-xs font-medium focus:outline-none"
                >
                  <option value="All">All Risks</option>
                  <option value="High Risk">High Risk</option>
                  <option value="Medium Risk">Medium Risk</option>
                  <option value="Churned / Lost">Churned / Lost</option>
                  <option value="Low Risk">Low Risk</option>
                </select>
              }
            >
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#D5C8AF] text-[#827968]">
                      <th className="text-left py-2 pr-2 font-semibold">ID</th>
                      <th className="text-left py-2 pr-2 font-semibold">Segment</th>
                      <th className="text-right py-2 px-2 font-semibold">Recency</th>
                      <th className="text-right py-2 px-2 font-semibold">Monetary</th>
                      <th className="text-left py-2 pl-2 font-semibold">Risk Tier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5C8AF]/60">
                    {filteredChurnCustomers.slice(0, 50).map((c) => (
                      <tr
                        key={c.customerId}
                        onClick={() => setLookupInput(c.customerId)}
                        className="cursor-pointer hover:bg-[#E9DFC9]/50"
                      >
                        <td className="py-2 pr-2 font-medium tabular-nums">{c.customerId}</td>
                        <td className="py-2 pr-2">{c.segmentName}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{c.recency}d</td>
                        <td className="py-2 px-2 text-right tabular-nums">
                          {formatMoney(c.monetary, sym, 0, code)}
                        </td>
                        <td className="py-2 pl-2 text-[#76543B] font-medium">{c.churnRisk}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredChurnCustomers.length === 0 && (
                  <p className="text-xs text-[#827968] py-4 text-center">
                    No customers match the selected risk tier.
                  </p>
                )}
              </div>
            </PreviewCard>
          </div>

          {/* Cohort Retention Heatmap */}
          <PreviewCard
            title="Monthly Cohort Retention Heatmap"
            subtitle="Percentage of first-month cohort buyers returning in subsequent months (M+0 through M+6)."
            helpText="Each row tracks buyers who first ordered in that month; columns show how many returned 1, 2, or more months later."
          >
            {analytics.cohorts.length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-separate border-spacing-1">
                    <thead>
                      <tr className="text-[#827968]">
                        <th className="text-left py-1.5 px-2 font-semibold">Cohort</th>
                        <th className="text-right py-1.5 px-2 font-semibold">Buyers</th>
                        {['M+0', 'M+1', 'M+2', 'M+3', 'M+4', 'M+5', 'M+6'].map((m) => (
                          <th key={m} className="text-center py-1.5 px-2 font-semibold">
                            {m}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.cohorts.map((row) => (
                        <tr key={row.cohort}>
                          <td className="py-1.5 px-2 font-medium tabular-nums text-[#343126]">{row.cohort}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums text-[#827968]">{row.size}</td>
                          {row.rates.map((rate, idx) => (
                            <td
                              key={`${row.cohort}-${idx}`}
                              className={`py-2 px-2 text-center rounded tabular-nums ${getCohortCellStyle(rate)}`}
                            >
                              {rate !== null ? `${rate.toFixed(1)}%` : '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ChartStoryBox
                  story={{
                    whatItShows:
                      'Month-over-month repeat retention for each batch of newly acquired customers.',
                    observation: topM1Cohort
                      ? `The strongest Month+1 repeat retention belongs to the ${topM1Cohort.cohort} cohort at ${topM1Cohort.rate.toFixed(
                          1
                        )}%.`
                      : 'Displays repeat activity starting from each customer cohort’s acquisition month.',
                    whyItMatters:
                      'Steep drop-offs between M+0 and M+1 highlight the critical window right after a first purchase.',
                    action:
                      'Send welcome + replenishment follow-ups within the first 30 days after a customer’s first order.',
                  }}
                />
              </>
            ) : (
              <p className="text-xs text-[#827968] py-6 text-center">
                No completed-order cohort data available in the active dataset.
              </p>
            )}
          </PreviewCard>
        </div>
      </CurrencyGate>
    </div>
  );
};
