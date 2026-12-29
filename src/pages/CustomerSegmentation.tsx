import React, { useMemo, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { SEGMENT_DEFINITIONS, downloadCsv } from '../data/sampleData';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  formatMoney,
} from '../data/universalEngine';
import { ChartStoryBox } from '../components/BusinessStory';
import { CurrencyGate } from '../components/CurrencyGate';
import { HorizontalBarList, SegmentDonutChart } from '../components/OliveCharts';
import { PreviewCard } from '../components/PreviewCard';

interface CustomerSegmentationProps {
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  onConfirmCurrency: (datasetId: string, code: string, symbol: string) => void;
  onInspectCustomer?: (customerId: string) => void;
}

const DEFAULT_SEG_META = new Map(SEGMENT_DEFINITIONS.map((s) => [s.key, s]));

export const CustomerSegmentation: React.FC<CustomerSegmentationProps> = ({
  dataset,
  analytics,
  onConfirmCurrency,
  onInspectCustomer,
}) => {
  const [selectedSegmentKey, setSelectedSegmentKey] = useState<string | null>(null);
  const [minRScore, setMinRScore] = useState<number>(1);
  const [searchId, setSearchId] = useState<string>('');
  const explorerRef = useRef<HTMLDivElement | null>(null);

  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;

  const selectSegmentAndScroll = (key: string | null) => {
    setSelectedSegmentKey(key);
    if (key && explorerRef.current) {
      explorerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const filteredCustomers = useMemo(() => {
    return analytics.customers.filter((c) => {
      if (selectedSegmentKey && c.segmentKey !== selectedSegmentKey) return false;
      if (c.rScore < minRScore) return false;
      if (searchId && !c.customerId.toLowerCase().includes(searchId.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [analytics.customers, selectedSegmentKey, minRScore, searchId]);

  const topRevSeg = useMemo(
    () =>
      [...analytics.segments]
        .filter((s) => s.customers > 0)
        .sort((a, b) => b.totalRevenue - a.totalRevenue)[0],
    [analytics.segments]
  );

  const largestHeadcountSeg = useMemo(
    () =>
      [...analytics.segments]
        .filter((s) => s.customers > 0)
        .sort((a, b) => b.customers - a.customers)[0],
    [analytics.segments]
  );

  const handleExport = () => {
    const revHeader = code ? `Revenue (${code})` : 'Revenue';
    downloadCsv(
      `${dataset.filename.replace(/\.[^.]+$/, '')}_segments.csv`,
      ['Priority', 'Segment', 'Rule', 'Customers', 'Customer Share (%)', revHeader, 'Revenue Share (%)'],
      analytics.segments.map((s) => [
        s.priority,
        s.name,
        s.rule,
        s.customers,
        s.sharePct,
        s.totalRevenue,
        s.revenueSharePct,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold text-[#343126]">Customer Segmentation</h1>
          <p className="text-sm text-[#827968] mt-1">
            {dataset.isSyntheticDemo
              ? SYNTHETIC_DEMO_NOTICE
              : dataset.isDemo
              ? 'DEMO DATA'
              : 'USER-UPLOADED DATA'}{' '}
            · {dataset.filename} · Click any segment card below to inspect its filtered customer list.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap self-start"
        >
          Export 11-Segment Summary CSV
        </button>
      </div>

      <CurrencyGate dataset={dataset} onConfirmCurrency={onConfirmCurrency}>
        <div className="space-y-6">
          {/* Visual Customer Segment Cards */}
          <PreviewCard
            title="Visual Customer Segment Cards"
            subtitle="Each card explains what the group means for your business, how much they spend, their retention priority, and what to do next. Click a card to filter customers below."
            helpText="Priority-ordered segmentation ensures each customer belongs to exactly one clear group with zero overlap."
            action={
              selectedSegmentKey ? (
                <button
                  type="button"
                  onClick={() => setSelectedSegmentKey(null)}
                  className="text-xs font-medium text-[#F8F4E9] underline whitespace-nowrap"
                >
                  Clear Filter
                </button>
              ) : undefined
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {analytics.segments.map((seg) => {
                const meta = DEFAULT_SEG_META.get(seg.key);
                const priority = seg.retentionPriority ?? meta?.retentionPriority ?? 'Monitor';
                const meaning = seg.businessMeaning ?? meta?.businessMeaning ?? seg.characteristics;
                const isSelected = selectedSegmentKey === seg.key;

                return (
                  <button
                    key={seg.key}
                    type="button"
                    onClick={() => selectSegmentAndScroll(isSelected ? null : seg.key)}
                    className={`text-left rounded-xl border transition-all overflow-hidden flex flex-col justify-between ${
                      isSelected
                        ? 'bg-[#E9DFC9] border-[#343B27] ring-2 ring-[#343B27]/35'
                        : 'bg-[#F8F4E9] border-[#D5C8AF] hover:bg-[#E9DFC9]/55'
                    }`}
                  >
                    <div>
                      <div className="h-1.5 w-full" style={{ backgroundColor: seg.color }} />
                      <div className="p-4 space-y-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="font-heading text-lg font-bold text-[#343126]">
                            {seg.name}
                          </h3>
                          <span className="text-[11px] font-semibold text-[#76543B] whitespace-nowrap">
                            Priority: {priority}
                          </span>
                        </div>

                        <p className="text-xs text-[#827968] leading-relaxed">{meaning}</p>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#D5C8AF]/70 text-xs">
                          <div>
                            <div className="text-[#827968]">Customers</div>
                            <div className="font-bold text-[#343126] tabular-nums">
                              {seg.customers.toLocaleString()} ({seg.sharePct.toFixed(1)}%)
                            </div>
                          </div>
                          <div>
                            <div className="text-[#827968]">Revenue Contribution</div>
                            <div className="font-bold text-[#343126] tabular-nums">
                              {formatMoney(seg.totalRevenue, sym, 0, code)} ({seg.revenueSharePct.toFixed(1)}%)
                            </div>
                          </div>
                          <div>
                            <div className="text-[#827968]">Avg Customer Spend</div>
                            <div className="font-semibold text-[#343126] tabular-nums">
                              {formatMoney(seg.avgMonetary, sym, 0, code)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#827968]">Avg Recency / Orders</div>
                            <div className="font-semibold text-[#343126] tabular-nums">
                              {seg.avgRecency.toFixed(0)}d · {seg.avgFrequency.toFixed(1)}x
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="px-4 py-2.5 bg-[#E9DFC9]/55 border-t border-[#D5C8AF]/80 text-[11px] text-[#343126] flex items-center justify-between gap-2">
                      <span className="line-clamp-2">
                        <strong className="text-[#343B27]">Action:</strong> {seg.recommendedAction}
                      </span>
                      <span className="text-[#76543B] font-semibold whitespace-nowrap shrink-0">
                        {isSelected ? 'Filtered' : 'View List'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </PreviewCard>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <PreviewCard
              title="Customer Share Across 11 Segments"
              subtitle="Click a slice or segment name to filter the customer explorer below."
              helpText="Compares headcount distribution across all customer lifecycle tiers."
            >
              <SegmentDonutChart
                segments={analytics.segments}
                selectedKey={selectedSegmentKey}
                onSelect={selectSegmentAndScroll}
              />
              {largestHeadcountSeg && (
                <ChartStoryBox
                  story={{
                    whatItShows: 'Proportion of total RFM-scored customers sitting inside each behavioral tier.',
                    observation: `The largest group by headcount is ${largestHeadcountSeg.name} with ${largestHeadcountSeg.customers.toLocaleString()} buyers (${largestHeadcountSeg.sharePct.toFixed(
                      1
                    )}% of the base).`,
                    whyItMatters:
                      'A large dormant or one-time slice means future growth depends on reactivation, while a strong Champion/Loyal core stabilizes recurring sales.',
                    action: `Click "${largestHeadcountSeg.name}" above to inspect individual buyers and launch tailored outreach.`,
                  }}
                />
              )}
            </PreviewCard>

            <PreviewCard
              title="Net Revenue Contribution by Segment"
              subtitle="Shows where actual sales dollars concentrate across RFM tiers."
              helpText="Often the highest-revenue segments are much smaller in headcount than dormant tiers."
            >
              <HorizontalBarList
                items={[...analytics.segments]
                  .filter((s) => s.customers > 0)
                  .sort((a, b) => b.totalRevenue - a.totalRevenue)
                  .slice(0, 8)
                  .map((s) => ({
                    label: s.name,
                    value: Math.max(0, s.totalRevenue),
                    formatted: `${formatMoney(s.totalRevenue, sym, 0, code)} · ${s.revenueSharePct}%`,
                    color: s.color,
                  }))}
              />
              {topRevSeg && (
                <ChartStoryBox
                  story={{
                    whatItShows: 'Total net spend generated by each active customer segment.',
                    observation: `${topRevSeg.name} contributes ${formatMoney(
                      topRevSeg.totalRevenue,
                      sym,
                      0,
                      code
                    )} (${topRevSeg.revenueSharePct.toFixed(1)}% of all RFM spend) from ${topRevSeg.customers.toLocaleString()} buyers.`,
                    whyItMatters:
                      'Focusing retention budgets on segments with the highest revenue-per-customer yields much stronger payback than blanket discounts.',
                    action:
                      'Protect high-revenue tiers with VIP recognition and prioritize win-back spend on Cannot Lose Them & At Risk.',
                  }}
                />
              )}
            </PreviewCard>
          </div>

          <div ref={explorerRef}>
            <PreviewCard
              title={
                selectedSegmentKey
                  ? `Filtered Customers — ${
                      analytics.segments.find((s) => s.key === selectedSegmentKey)?.name ?? selectedSegmentKey
                    }`
                  : 'Segment Customer Filter & Lookup'
              }
              subtitle="Filter active dataset customers by segment, minimum Recency score, or Customer ID. Click any customer to open Customer 360°."
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                <select
                  value={selectedSegmentKey ?? ''}
                  onChange={(e) => setSelectedSegmentKey(e.target.value || null)}
                  className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                >
                  <option value="">All 11 Segments</option>
                  {analytics.segments.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.name} ({s.customers.toLocaleString()})
                    </option>
                  ))}
                </select>

                <select
                  value={minRScore}
                  onChange={(e) => setMinRScore(Number(e.target.value))}
                  className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                >
                  {[1, 2, 3, 4, 5].map((r) => (
                    <option key={r} value={r}>
                      Minimum R Score: {r}+
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={searchId}
                  onChange={(e) => setSearchId(e.target.value)}
                  placeholder="Filter by Customer ID..."
                  className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                />
              </div>

              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#D5C8AF] text-[#827968]">
                      <th className="text-left py-2 pr-3 font-semibold">Customer ID</th>
                      <th className="text-left py-2 pr-3 font-semibold">Segment</th>
                      <th className="text-left py-2 pr-3 font-semibold">Location</th>
                      <th className="text-right py-2 px-2 font-semibold">Recency</th>
                      <th className="text-right py-2 px-2 font-semibold">Orders</th>
                      <th className="text-right py-2 px-2 font-semibold">Monetary</th>
                      <th className="text-right py-2 px-2 font-semibold">RFM Code</th>
                      {onInspectCustomer && <th className="text-right py-2 pl-2 font-semibold">Profile</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5C8AF]/60">
                    {filteredCustomers.slice(0, 80).map((c) => (
                      <tr
                        key={c.customerId}
                        onClick={() => onInspectCustomer?.(c.customerId)}
                        className={`hover:bg-[#E9DFC9]/50 ${onInspectCustomer ? 'cursor-pointer' : ''}`}
                      >
                        <td className="py-2 pr-3 font-medium tabular-nums">{c.customerId}</td>
                        <td className="py-2 pr-3">{c.segmentName}</td>
                        <td className="py-2 pr-3 text-[#827968]">
                          {c.city && c.state ? `${c.city}, ${c.state}` : c.country}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">{c.recency}d</td>
                        <td className="py-2 px-2 text-right tabular-nums">{c.frequency}</td>
                        <td className="py-2 px-2 text-right tabular-nums">
                          {formatMoney(c.monetary, sym, 2, code)}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#76543B]">
                          {c.rfmCode}
                        </td>
                        {onInspectCustomer && (
                          <td className="py-2 pl-2 text-right">
                            <span className="inline-flex items-center gap-0.5 text-[#343B27] font-semibold">
                              <span>360°</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </span>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredCustomers.length === 0 && (
                  <p className="text-xs text-[#827968] py-4 text-center">
                    No customers match the active filters.
                  </p>
                )}
              </div>
            </PreviewCard>
          </div>
        </div>
      </CurrencyGate>
    </div>
  );
};
