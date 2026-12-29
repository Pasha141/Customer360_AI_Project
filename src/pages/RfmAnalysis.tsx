import React, { useMemo, useState } from 'react';
import { ScoringMethod, downloadCsv } from '../data/sampleData';
import {
  DEMO_ELBOW_DATA,
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  computeDatasetAnalytics,
  computeKMeansAnalysis,
  formatMoney,
} from '../data/universalEngine';
import { ChartStoryBox } from '../components/BusinessStory';
import { CurrencyGate } from '../components/CurrencyGate';
import { KpiCard, PreviewCard } from '../components/PreviewCard';

interface RfmAnalysisProps {
  dataset: DatasetRecord;
  onConfirmCurrency: (datasetId: string, code: string, symbol: string) => void;
}

export const RfmAnalysis: React.FC<RfmAnalysisProps> = ({
  dataset,
  onConfirmCurrency,
}) => {
  const [referenceDate, setReferenceDate] = useState<string>(dataset.qualitySummary.dateMax || '2026-02-26');
  const [scoringMethod, setScoringMethod] = useState<ScoringMethod>('percentile');
  const [kClusters, setKClusters] = useState<number>(4);

  const rfmView = useMemo(
    () =>
      computeDatasetAnalytics(dataset, {
        referenceDate,
        scoringMethod,
      }),
    [dataset, referenceDate, scoringMethod]
  );

  const customers = rfmView.customers;
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;

  const kmeansResult = useMemo(() => {
    if (dataset.isDemo && !dataset.isSyntheticDemo && dataset.cleanedRows.length === 0) {
      return {
        elbow: DEMO_ELBOW_DATA,
        profiles: Array.from({ length: Math.min(kClusters, 6) }, (_, idx) => {
          const names = [
            'Recent · Frequent · High-Spend',
            'Recent · Loyal · Mid-High Spend',
            'Lapsed · High-Spend · Win-Back',
            'Lapsed · Low-Frequency',
            'Recent · Emerging Buyers',
            'Dormant Low-Value',
          ];
          return {
            cluster: idx,
            profile: names[idx % names.length],
            customers: 520 + idx * 140,
            avgRecency: Math.round(14 + idx * 38),
            avgFrequency: Math.max(1.2, Math.round((9.4 - idx * 1.4) * 10) / 10),
            avgMonetary: Math.max(220, 4100 - idx * 640),
          };
        }),
      };
    }
    return computeKMeansAnalysis(customers, kClusters);
  }, [dataset.isDemo, dataset.isSyntheticDemo, dataset.cleanedRows.length, customers, kClusters]);

  const maxK = Math.max(2, Math.min(8, customers.length - 1));
  const clampedK = Math.min(kClusters, maxK);
  const activeElbow =
    kmeansResult.elbow.find((pt) => pt.k === clampedK) ??
    kmeansResult.elbow[0] ?? { k: clampedK, inertia: 0, silhouette: 0, calinski: 0 };

  const meanRecency =
    customers.length > 0
      ? customers.reduce((s, c) => s + c.recency, 0) / customers.length
      : 0;
  const meanFreq =
    customers.length > 0
      ? customers.reduce((s, c) => s + c.frequency, 0) / customers.length
      : 0;
  const maxBin = Math.max(...rfmView.rfmHistogram.map((b) => b.customers), 1);
  const maxInertia = Math.max(...kmeansResult.elbow.map((e) => e.inertia), 1);

  const peakScoreBin = [...rfmView.rfmHistogram].sort((a, b) => b.customers - a.customers)[0];
  const highScoreCount = rfmView.rfmHistogram
    .filter((b) => b.score >= 12)
    .reduce((s, b) => s + b.customers, 0);
  const bestSilPoint = [...kmeansResult.elbow].sort((a, b) => b.silhouette - a.silhouette)[0];
  const topCluster = [...kmeansResult.profiles].sort((a, b) => b.customers - a.customers)[0];

  const handleExportRfmCsv = () => {
    const label = code ? `Monetary (${code})` : 'Monetary';
    downloadCsv(
      `${dataset.filename.replace(/\.[^.]+$/, '')}_rfm.csv`,
      ['Customer ID', 'Segment', 'Recency (Days)', 'Frequency', label, 'R', 'F', 'M', 'RFM Score'],
      customers.map((c) => [
        c.customerId,
        c.segmentName,
        c.recency,
        c.frequency,
        c.monetary,
        c.rScore,
        c.fScore,
        c.mScore,
        c.rfmScore,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold text-[#343126]">RFM Analytics &amp; K-Means</h1>
        <p className="text-sm text-[#827968] mt-1">
          {dataset.isSyntheticDemo
            ? SYNTHETIC_DEMO_NOTICE
            : dataset.isDemo
            ? 'DEMO DATA'
            : 'USER-UPLOADED DATA'}{' '}
          · {dataset.filename} · Dynamic 11-segment RFM scoring &amp; dataset-scoped K-Means clusters.
        </p>
      </div>

      <CurrencyGate dataset={dataset} onConfirmCurrency={onConfirmCurrency}>
        <div className="space-y-6">
          <PreviewCard title="RFM Scoring Parameters" subtitle="Higher R, F, and M scores (1–5) always represent stronger customer activity.">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-medium text-[#827968] mb-1">Reference Analysis Date</label>
                <input
                  type="date"
                  value={referenceDate}
                  onChange={(e) => setReferenceDate(e.target.value)}
                  className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-sm text-[#343126]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#827968] mb-1">Scoring Method</label>
                <select
                  value={scoringMethod}
                  onChange={(e) => setScoringMethod(e.target.value as ScoringMethod)}
                  className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-sm text-[#343126]"
                >
                  <option value="percentile">Tie-safe percentile ranks</option>
                  <option value="quantile">Equal-frequency quintiles</option>
                </select>
              </div>
              <div className="flex justify-start md:justify-end">
                <button
                  type="button"
                  onClick={handleExportRfmCsv}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap"
                >
                  Download RFM CSV
                </button>
              </div>
            </div>
          </PreviewCard>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Eligible RFM Customers"
              value={rfmView.kpis.completedOrderCustomers.toLocaleString()}
              detail={`${rfmView.kpis.returnOnlyCustomers.toLocaleString()} return-only excluded`}
              helpText="Buyers with at least one completed purchase scored on Recency, Frequency, and Monetary value."
            />
            <KpiCard
              label="Mean Recency"
              value={`${meanRecency.toFixed(1)} days`}
              detail={`Relative to ${referenceDate}`}
              helpText="Average number of days elapsed since customers made their most recent purchase (lower = fresher)."
            />
            <KpiCard
              label="Mean Frequency"
              value={`${meanFreq.toFixed(2)} orders`}
              detail="Completed invoices only"
              helpText="Average number of completed orders placed per customer during the dataset timeframe."
            />
            <KpiCard
              label="Silhouette Score"
              value={activeElbow.silhouette.toFixed(3)}
              detail={`At k = ${clampedK} K-Means clusters`}
              helpText="Measures how cleanly K-Means separates customer groups (-1 to +1). Higher means more distinct groupings."
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <PreviewCard
              title="Combined RFM Score Distribution"
              subtitle="Score sum spans 3 (1+1+1) to 15 (5+5+5)."
              helpText="Adds R + F + M scores (each 1–5). Customers scoring 12–15 are your most engaged buyers."
            >
              <div className="flex items-end gap-1.5 h-44 pt-4">
                {rfmView.rfmHistogram.map((bin) => (
                  <div key={bin.score} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    <span className="text-[10px] text-[#827968] tabular-nums">{bin.customers}</span>
                    <div
                      className="w-full rounded-t bg-[#78836A]"
                      style={{ height: `${bin.customers > 0 ? Math.max(8, Math.round((bin.customers / maxBin) * 82)) : 2}%` }}
                    />
                    <span className="text-[11px] font-medium text-[#343126] tabular-nums">{bin.score}</span>
                  </div>
                ))}
              </div>
              {peakScoreBin && (
                <ChartStoryBox
                  story={{
                    whatItShows:
                      'Shows how many customers fall at each combined RFM health score from 3 (lowest) to 15 (highest).',
                    observation: `Most customers peak around score ${peakScoreBin.score} (${peakScoreBin.customers.toLocaleString()} buyers), while ${highScoreCount.toLocaleString()} top accounts score 12–15.`,
                    whyItMatters:
                      'A bottom-heavy curve signals many one-time or fading buyers; a balanced or top-heavy curve shows strong retention.',
                    action:
                      'Move buyers scoring 8–11 into the 12+ tier using targeted second-order or cross-category offers.',
                  }}
                />
              )}
            </PreviewCard>

            <PreviewCard
              title="Exploratory K-Means Evaluation (Elbow & Silhouette)"
              subtitle="Adjust cluster count k to inspect inertia, silhouette, and cluster profiles."
              helpText="Machine learning groups shoppers with similar buying habits automatically so you can validate rule-based segments."
              action={
                maxK >= 2 ? (
                  <div className="flex items-center gap-2 text-xs text-[#F8F4E9]">
                    <span className="whitespace-nowrap">k = {clampedK}</span>
                    <input
                      type="range"
                      min={2}
                      max={maxK}
                      value={clampedK}
                      onChange={(e) => setKClusters(Number(e.target.value))}
                      className="w-24 accent-[#A58A5A]"
                    />
                  </div>
                ) : null
              }
            >
              {kmeansResult.elbow.length > 0 ? (
                <>
                  <div className="grid grid-cols-7 gap-2 items-end h-36 pt-2">
                    {kmeansResult.elbow.map((pt) => {
                      const selected = pt.k === clampedK;
                      return (
                        <button
                          key={pt.k}
                          type="button"
                          onClick={() => setKClusters(pt.k)}
                          className="flex flex-col items-center justify-end h-full gap-1 group"
                        >
                          <span className="text-[10px] text-[#827968] tabular-nums">{pt.silhouette.toFixed(2)}</span>
                          <div
                            className={`w-full rounded-t transition-colors ${
                              selected ? 'bg-[#76543B]' : 'bg-[#A58A5A]/70 group-hover:bg-[#A58A5A]'
                            }`}
                            style={{ height: `${Math.max(10, Math.round((pt.inertia / maxInertia) * 80))}%` }}
                          />
                          <span className={`text-xs tabular-nums ${selected ? 'font-bold text-[#76543B]' : 'text-[#343126]'}`}>
                            k={pt.k}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-[#827968] mt-2 tabular-nums">
                    Selected k={clampedK}: Inertia {activeElbow.inertia.toLocaleString()} · Calinski-Harabasz{' '}
                    {activeElbow.calinski.toLocaleString()}
                  </p>
                  {bestSilPoint && (
                    <ChartStoryBox
                      story={{
                        whatItShows:
                          'Compares cluster counts (k) by compactness (bar height = inertia) and separation quality (top number = silhouette).',
                        observation: `Peak cluster separation occurs at k=${bestSilPoint.k} (silhouette ${bestSilPoint.silhouette.toFixed(
                          2
                        )}).${
                          topCluster
                            ? ` At k=${clampedK}, "${topCluster.profile}" holds ${topCluster.customers.toLocaleString()} buyers.`
                            : ''
                        }`,
                        whyItMatters:
                          'Confirms natural buying personas directly from spend and order gaps rather than arbitrary guesses.',
                        action: `Try k=${bestSilPoint.k} in the slider above to inspect the cleanest natural customer groupings.`,
                      }}
                    />
                  )}
                </>
              ) : (
                <p className="text-xs text-[#827968] py-8 text-center">
                  At least 3 eligible customers are required for K-Means clustering.
                </p>
              )}
            </PreviewCard>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <PreviewCard title={`Cluster Profiles (k = ${clampedK})`} subtitle="Independent ML grouping alongside rule-based RFM.">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#D5C8AF] text-[#827968]">
                      <th className="text-left py-2 pr-2 font-semibold">Cluster</th>
                      <th className="text-left py-2 pr-2 font-semibold">Profile</th>
                      <th className="text-right py-2 px-2 font-semibold">Customers</th>
                      <th className="text-right py-2 px-2 font-semibold">Avg Recency</th>
                      <th className="text-right py-2 px-2 font-semibold">Avg Freq</th>
                      <th className="text-right py-2 pl-2 font-semibold">Avg Monetary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5C8AF]/60">
                    {kmeansResult.profiles.map((cp) => (
                      <tr key={cp.cluster} className="hover:bg-[#E9DFC9]/40">
                        <td className="py-2 pr-2 font-semibold tabular-nums">C{cp.cluster}</td>
                        <td className="py-2 pr-2 text-[#343126]">{cp.profile}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{cp.customers.toLocaleString()}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{cp.avgRecency}d</td>
                        <td className="py-2 px-2 text-right tabular-nums">{cp.avgFrequency}</td>
                        <td className="py-2 pl-2 text-right tabular-nums">
                          {formatMoney(cp.avgMonetary, sym, 0, code)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PreviewCard>

            <PreviewCard title="Customer-Level RFM Results" subtitle="Live scores computed from the active dataset.">
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#D5C8AF] text-[#827968]">
                      <th className="text-left py-2 pr-2 font-semibold">Customer ID</th>
                      <th className="text-left py-2 pr-2 font-semibold">Segment</th>
                      <th className="text-right py-2 px-2 font-semibold">Recency</th>
                      <th className="text-right py-2 px-2 font-semibold">Freq</th>
                      <th className="text-right py-2 px-2 font-semibold">Monetary</th>
                      <th className="text-right py-2 pl-2 font-semibold">RFM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5C8AF]/60">
                    {customers.slice(0, 50).map((c) => (
                      <tr key={c.customerId} className="hover:bg-[#E9DFC9]/40">
                        <td className="py-2 pr-2 font-medium tabular-nums">{c.customerId}</td>
                        <td className="py-2 pr-2 text-[#343126]">{c.segmentName}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{c.recency}d</td>
                        <td className="py-2 px-2 text-right tabular-nums">{c.frequency}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatMoney(c.monetary, sym, 2, code)}</td>
                        <td className="py-2 pl-2 text-right tabular-nums font-semibold text-[#76543B]">{c.rfmCode}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PreviewCard>
          </div>
        </div>
      </CurrencyGate>
    </div>
  );
};
