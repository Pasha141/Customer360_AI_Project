import React, { useMemo, useState } from 'react';
import { downloadCsv } from '../data/sampleData';
import {
  buildSmartChurnPreventionQueue,
  computeCustomerJourneyIntelligence,
  computeSeasonalSalesForecast,
  detectStatisticalAnomalies,
} from '../data/advancedAnalyticsEngine';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  computePredictiveAnalytics,
  formatMoney,
} from '../data/universalEngine';
import { ChartStoryBox } from '../components/BusinessStory';
import { CurrencyGate } from '../components/CurrencyGate';
import { HorizontalBarList } from '../components/OliveCharts';
import { KpiCard, PreviewCard } from '../components/PreviewCard';

interface PredictiveAnalyticsProps {
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  onConfirmCurrency: (datasetId: string, code: string, symbol: string) => void;
  onInspectCustomer?: (customerId: string) => void;
  onSelectDataset?: (datasetId: string) => void;
}

export const PredictiveAnalytics: React.FC<PredictiveAnalyticsProps> = ({
  dataset,
  analytics,
  onConfirmCurrency,
  onInspectCustomer,
  onSelectDataset,
}) => {
  const [windowDays, setWindowDays] = useState<number>(90);
  const [riskBandFilter, setRiskBandFilter] = useState<'All' | 'High' | 'Medium' | 'Low'>('All');

  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;

  const predictive = useMemo(
    () => computePredictiveAnalytics(dataset, analytics, windowDays),
    [dataset, analytics, windowDays]
  );

  const churnSaveQueue = useMemo(
    () => buildSmartChurnPreventionQueue(dataset, analytics, predictive),
    [dataset, analytics, predictive]
  );
  const seasonalForecast = useMemo(
    () => computeSeasonalSalesForecast(analytics, 3),
    [analytics]
  );
  const anomalies = useMemo(
    () => detectStatisticalAnomalies(dataset, analytics),
    [dataset, analytics]
  );
  const journeyStages = useMemo(
    () => computeCustomerJourneyIntelligence(dataset, analytics),
    [dataset, analytics]
  );

  const primaryModel = predictive.models[0] ?? null;

  const filteredScored = useMemo(() => {
    if (riskBandFilter === 'All') return predictive.scoredCustomers;
    return predictive.scoredCustomers.filter((c) => c.riskBand === riskBandFilter);
  }, [predictive.scoredCustomers, riskBandFilter]);

  const highProbCount = predictive.scoredCustomers.filter((c) => c.riskBand === 'High').length;
  const topDriver = predictive.featureImportance[0] ?? null;
  const overdueCount = predictive.nextPurchaseRows.filter((r) => r.status === 'Overdue').length;

  const forecastOnlyPoints = predictive.revenueForecast.filter((pt) => pt.actualRevenue === null);
  const lastActualPt = [...predictive.revenueForecast]
    .reverse()
    .find((pt) => pt.actualRevenue !== null);
  const lastForecastPt = forecastOnlyPoints[forecastOnlyPoints.length - 1];

  const handleExportPredictions = () => {
    downloadCsv(
      `${dataset.filename.replace(/\.[^.]+$/, '')}_predictive_churn.csv`,
      ['Customer ID', 'Segment', 'Recency (d)', 'Orders', `Monetary (${code ?? ''})`, 'Churn Prob (%)', 'Risk Band', 'Avg Gap (d)'],
      filteredScored.map((c) => [
        c.customerId,
        c.segmentName,
        c.recency,
        c.frequency,
        c.monetary,
        c.churnProbabilityPct,
        c.riskBand,
        c.expectedNextDays ?? 'Single Order',
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold text-[#343126]">Predictive Analytics</h1>
          <p className="text-sm text-[#827968] mt-1">
            {dataset.isSyntheticDemo
              ? SYNTHETIC_DEMO_NOTICE
              : dataset.isDemo
              ? 'DEMO DATA'
              : 'USER-UPLOADED DATA'}{' '}
            · {dataset.filename} · Forward-looking churn probability, reorder timing alerts, and revenue trend forecast.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-1">
            {[30, 60, 90, 120].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setWindowDays(d)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  windowDays === d
                    ? 'bg-[#343B27] text-[#F8F4E9]'
                    : 'text-[#343126] hover:bg-[#E9DFC9]'
                }`}
              >
                {d}-Day Split
              </button>
            ))}
          </div>

          {predictive.ready && (
            <button
              type="button"
              onClick={handleExportPredictions}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap"
            >
              Export Churn Scores CSV
            </button>
          )}
        </div>
      </div>

      <CurrencyGate dataset={dataset} onConfirmCurrency={onConfirmCurrency}>
        <div className="space-y-6">
          {!predictive.ready ? (
            <PreviewCard
              title="Predictive Churn Modeling Unavailable for Active Dataset"
              subtitle="Customer360 AI never fabricates holdout probabilities or accuracy metrics when transaction history is insufficient."
            >
              <div className="text-xs text-[#76543B] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded-lg p-4 leading-relaxed space-y-3">
                <p>{predictive.reason}</p>
                {dataset.id === 'demo-dataset' && onSelectDataset && (
                  <button
                    type="button"
                    onClick={() => onSelectDataset('indian-demo-dataset')}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9] transition-colors"
                  >
                    Switch to Indian Retail Synthetic Demo (INR)
                  </button>
                )}
              </div>
            </PreviewCard>
          ) : (
            <>
              <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-xl px-4 py-2.5 text-xs text-[#343126] flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-semibold text-[#343B27]">Methodology Boundary:</span>{' '}
                  Observation Cohort &amp; Churn Rate reflect <span className="font-semibold">Historical Calculations</span>; Holdout ROC-AUC, Churn Probabilities, Revenue Trend, and SKU Demand Projections are <span className="font-semibold">Model Predictions</span>.
                  {predictive.windowDays !== windowDays && (
                    <span className="text-[#76543B] font-medium">
                      {' '}
                      (Adjusted holdout horizon to {predictive.windowDays} days to preserve at least 30 days of observation history.)
                    </span>
                  )}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard
                  label="Chronological Cutoff"
                  value={predictive.cutoffDate}
                  detail={`${predictive.windowDays}-day future prediction holdout`}
                  helpText="Past orders before this date train the model; orders after this date verify whether buyers actually returned."
                />
                <KpiCard
                  label="Observation Cohort (Historical)"
                  value={predictive.observationCustomers.toLocaleString()}
                  detail={`${predictive.churnRatePct.toFixed(1)}% non-returning in window`}
                  helpText="Customers active before the cutoff date whose repeat behavior was tested during the holdout window."
                />
                <KpiCard
                  label="Primary Model ROC-AUC (Prediction)"
                  value={primaryModel ? primaryModel.rocAuc.toFixed(3) : 'N/A'}
                  detail={predictive.primaryModelName}
                  helpText="Model quality score from 0.50 (coin flip) to 1.00 (perfect). Above 0.70 indicates reliable churn ranking."
                />
                <KpiCard
                  label="High Churn-Prob Accounts (Prediction)"
                  value={highProbCount.toLocaleString()}
                  detail="Churn probability >= 65%"
                  helpText="Active customers currently scored at 65% or higher probability of not buying again soon."
                />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <PreviewCard
                  title="Holdout Model Comparison"
                  subtitle={`Strict chronological split at ${predictive.cutoffDate}: observation-only features predict future non-return.`}
                  helpText="Tests multiple forecasting models fairly on unseen future orders so accuracy is honest and leakage-free."
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#D5C8AF] text-[#827968]">
                          <th className="text-left py-2 pr-2 font-semibold">Model</th>
                          <th className="text-right py-2 px-2 font-semibold">Accuracy</th>
                          <th className="text-right py-2 px-2 font-semibold">Precision</th>
                          <th className="text-right py-2 px-2 font-semibold">Recall</th>
                          <th className="text-right py-2 px-2 font-semibold">F1</th>
                          <th className="text-right py-2 pl-2 font-semibold">ROC-AUC</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5C8AF]/60">
                        {predictive.models.map((m) => (
                          <tr
                            key={m.name}
                            className={m.name === predictive.primaryModelName ? 'bg-[#E9DFC9]/60 font-medium' : ''}
                          >
                            <td className="py-2 pr-2 text-[#343126]">{m.name}</td>
                            <td className="py-2 px-2 text-right tabular-nums">{(m.accuracy * 100).toFixed(1)}%</td>
                            <td className="py-2 px-2 text-right tabular-nums">{(m.precision * 100).toFixed(1)}%</td>
                            <td className="py-2 px-2 text-right tabular-nums">{(m.recall * 100).toFixed(1)}%</td>
                            <td className="py-2 px-2 text-right tabular-nums">{m.f1.toFixed(3)}</td>
                            <td className="py-2 pl-2 text-right tabular-nums font-semibold text-[#76543B]">
                              {m.rocAuc.toFixed(3)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {primaryModel && (
                    <div className="mt-4 pt-3 border-t border-[#D5C8AF]/70">
                      <div className="text-xs font-semibold text-[#343126] mb-2">
                        Holdout Confusion Matrix ({primaryModel.name})
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs max-w-sm">
                        <div className="bg-[#E9DFC9]/50 border border-[#D5C8AF] rounded p-2.5">
                          <div className="text-[#827968]">True Retained (TN)</div>
                          <div className="font-heading text-lg font-bold tabular-nums">{primaryModel.confusionMatrix[0][0]}</div>
                        </div>
                        <div className="bg-[#E9DFC9]/30 border border-[#D5C8AF] rounded p-2.5">
                          <div className="text-[#827968]">False Alarm (FP)</div>
                          <div className="font-heading text-lg font-bold tabular-nums">{primaryModel.confusionMatrix[0][1]}</div>
                        </div>
                        <div className="bg-[#E9DFC9]/30 border border-[#D5C8AF] rounded p-2.5">
                          <div className="text-[#827968]">Missed Churn (FN)</div>
                          <div className="font-heading text-lg font-bold tabular-nums">{primaryModel.confusionMatrix[1][0]}</div>
                        </div>
                        <div className="bg-[#E9DFC9]/50 border border-[#D5C8AF] rounded p-2.5">
                          <div className="text-[#827968]">True Churn (TP)</div>
                          <div className="font-heading text-lg font-bold tabular-nums text-[#76543B]">
                            {primaryModel.confusionMatrix[1][1]}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {primaryModel && (
                    <ChartStoryBox
                      story={{
                        whatItShows: `Evaluates predictive accuracy on real unseen orders occurring after ${predictive.cutoffDate}.`,
                        observation: `${primaryModel.name} achieves ${(primaryModel.accuracy * 100).toFixed(
                          1
                        )}% accuracy and ROC-AUC ${primaryModel.rocAuc.toFixed(
                          3
                        )}, correctly catching ${primaryModel.confusionMatrix[1][1]} churners on holdout.`,
                        whyItMatters:
                          'Validated accuracy confirms the churn list can guide marketing spend without guessing.',
                        action: `Target the ${highProbCount.toLocaleString()} High-band accounts first in Retention & Marketing.`,
                      }}
                    />
                  )}
                </PreviewCard>

                <PreviewCard
                  title="Standardized Feature Weights (Logistic Model)"
                  subtitle="Relative magnitude of standardized observation features driving predicted churn probability."
                  helpText="Shows which shopping habits (like long gaps since last order or low repeat count) most strongly signal churn."
                >
                  <HorizontalBarList
                    items={predictive.featureImportance.map((fi) => ({
                      label: fi.feature,
                      value: fi.weight,
                      formatted: fi.weight.toFixed(3),
                      color: '#76543B',
                    }))}
                  />
                  {topDriver && (
                    <ChartStoryBox
                      story={{
                        whatItShows:
                          'Ranks which customer behavior signals carry the strongest weight when predicting non-return.',
                        observation: `"${topDriver.feature}" is the single strongest driver (standardized weight ${topDriver.weight.toFixed(
                          3
                        )}).`,
                        whyItMatters:
                          'Pinpoints the earliest behavioral shift to monitor before a buyer quietly stops shopping.',
                        action:
                          'Configure automated lifecycle reminders triggered by changes in the top-ranked signal.',
                      }}
                    />
                  )}
                </PreviewCard>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <PreviewCard
                  title="Customer Churn Probability Scores"
                  subtitle="Active dataset accounts ranked by predicted churn probability. Click a row to open Customer 360°."
                  action={
                    <select
                      aria-label="Filter churn probability risk band"
                      value={riskBandFilter}
                      onChange={(e) => setRiskBandFilter(e.target.value as 'All' | 'High' | 'Medium' | 'Low')}
                      className="bg-[#F8F4E9] text-[#343126] rounded px-2.5 py-1 text-xs font-medium"
                    >
                      <option value="All">All Risk Bands</option>
                      <option value="High">High (&gt;= 65%)</option>
                      <option value="Medium">Medium (35–64%)</option>
                      <option value="Low">Low (&lt; 35%)</option>
                    </select>
                  }
                >
                  <div className="overflow-x-auto max-h-72 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#D5C8AF] text-[#827968]">
                          <th className="text-left py-2 pr-2 font-semibold">Customer ID</th>
                          <th className="text-left py-2 pr-2 font-semibold">Segment</th>
                          <th className="text-right py-2 px-2 font-semibold">Recency</th>
                          <th className="text-right py-2 px-2 font-semibold">Monetary</th>
                          <th className="text-right py-2 px-2 font-semibold">Churn Prob</th>
                          <th className="text-left py-2 pl-2 font-semibold">Band</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5C8AF]/60">
                        {filteredScored.slice(0, 60).map((c) => (
                          <tr
                            key={c.customerId}
                            onClick={() => onInspectCustomer?.(c.customerId)}
                            className={`hover:bg-[#E9DFC9]/55 ${
                              onInspectCustomer ? 'cursor-pointer' : ''
                            }`}
                          >
                            <td className="py-2 pr-2 font-medium tabular-nums text-[#343B27] underline-offset-2 hover:underline">
                              {c.customerId}
                            </td>
                            <td className="py-2 pr-2">{c.segmentName}</td>
                            <td className="py-2 px-2 text-right tabular-nums">{c.recency}d</td>
                            <td className="py-2 px-2 text-right tabular-nums">{formatMoney(c.monetary, sym, 0, code)}</td>
                            <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#76543B]">
                              {c.churnProbabilityPct.toFixed(1)}%
                            </td>
                            <td className="py-2 pl-2 font-medium">{c.riskBand}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </PreviewCard>

                <PreviewCard
                  title="Next-Purchase Timing Windows"
                  subtitle="Repeat customers compared against their historical mean inter-order interval."
                >
                  {predictive.nextPurchaseRows.length > 0 ? (
                    <>
                      <div className="overflow-x-auto max-h-72 overflow-y-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-[#D5C8AF] text-[#827968]">
                              <th className="text-left py-2 pr-2 font-semibold">Customer ID</th>
                              <th className="text-right py-2 px-2 font-semibold">Avg Gap</th>
                              <th className="text-right py-2 px-2 font-semibold">Days Since</th>
                              <th className="text-left py-2 px-2 font-semibold">Expected Window</th>
                              <th className="text-left py-2 pl-2 font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#D5C8AF]/60">
                            {predictive.nextPurchaseRows.map((row) => (
                              <tr
                                key={row.customerId}
                                onClick={() => onInspectCustomer?.(row.customerId)}
                                className={`hover:bg-[#E9DFC9]/55 ${
                                  onInspectCustomer ? 'cursor-pointer' : ''
                                }`}
                              >
                                <td className="py-2 pr-2 font-medium tabular-nums text-[#343B27] hover:underline">
                                  {row.customerId}
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums">{row.avgGapDays.toFixed(1)}d</td>
                                <td className="py-2 px-2 text-right tabular-nums">{row.daysSinceLast}d</td>
                                <td className="py-2 px-2 text-[#343126]">{row.expectedWindow}</td>
                                <td
                                  className={`py-2 pl-2 font-semibold ${
                                    row.status === 'Overdue'
                                      ? 'text-[#76543B]'
                                      : row.status === 'Due Soon'
                                      ? 'text-[#A58A5A]'
                                      : 'text-[#343B27]'
                                  }`}
                                >
                                  {row.status}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="text-[11px] text-[#827968] mt-2">
                        {overdueCount.toLocaleString()} shown repeat buyers are currently overdue vs their personal reorder rhythm.
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-[#827968] py-6 text-center">
                      Insufficient repeat-purchase pairs to compute inter-order cadence windows.
                    </p>
                  )}
                </PreviewCard>
              </div>
            </>
          )}

          {/* Monthly OLS Revenue Forecast */}
          <PreviewCard
            title="Statistical Monthly Revenue Forecast (OLS Trend + 90% Interval)"
            subtitle="Statistical linear trend projection across the next 3 months (not guaranteed sales)."
            helpText="Fits a straight-line trend through historical months and estimates a realistic 90% confidence range."
          >
            {predictive.forecastReady ? (
              <>
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#D5C8AF] text-[#827968]">
                        <th className="text-left py-2 pr-3 font-semibold">Month</th>
                        <th className="text-right py-2 px-2 font-semibold">Actual Net Revenue</th>
                        <th className="text-right py-2 px-2 font-semibold">Trend / Forecast</th>
                        <th className="text-right py-2 px-2 font-semibold">Lower 90% Band</th>
                        <th className="text-right py-2 pl-2 font-semibold">Upper 90% Band</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5C8AF]/60">
                      {predictive.revenueForecast.map((pt) => (
                        <tr
                          key={pt.month}
                          className={pt.actualRevenue === null ? 'bg-[#E9DFC9]/65 font-semibold' : 'hover:bg-[#E9DFC9]/40'}
                        >
                          <td className="py-2 pr-3 tabular-nums">
                            {pt.month} {pt.actualRevenue === null ? '(Forecast)' : ''}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums">
                            {pt.actualRevenue !== null ? formatMoney(pt.actualRevenue, sym, 0, code) : '—'}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums text-[#76543B]">
                            {pt.forecastRevenue !== null ? formatMoney(pt.forecastRevenue, sym, 0, code) : '—'}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums text-[#827968]">
                            {pt.lowerBound !== null ? formatMoney(pt.lowerBound, sym, 0, code) : '—'}
                          </td>
                          <td className="py-2 pl-2 text-right tabular-nums text-[#827968]">
                            {pt.upperBound !== null ? formatMoney(pt.upperBound, sym, 0, code) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {lastActualPt && lastForecastPt && lastForecastPt.forecastRevenue !== null && (
                  <ChartStoryBox
                    story={{
                      whatItShows:
                        'Projects the next 3 months of revenue using a linear statistical trend and a 90% confidence band.',
                      observation: `Latest actual month (${lastActualPt.month}: ${formatMoney(
                        lastActualPt.actualRevenue ?? 0,
                        sym,
                        0,
                        code
                      )}) projects to ${formatMoney(
                        lastForecastPt.forecastRevenue,
                        sym,
                        0,
                        code
                      )} by ${lastForecastPt.month}.`,
                      whyItMatters:
                        'Establishes an expected baseline so inventory and campaign budgets match realistic demand.',
                      action:
                        'If the projected trend is below target, schedule a targeted promotion on Potential Loyalists or At Risk buyers.',
                    }}
                  />
                )}
              </>
            ) : (
              <p className="text-xs text-[#827968] py-4">{predictive.forecastReason}</p>
            )}
          </PreviewCard>

          {/* Product Demand Forecasting (Model Prediction) */}
          <PreviewCard
            title="Model Predictions — Product Demand Forecasting (Top SKUs, Next 3 Months)"
            subtitle="OLS linear trend unit projections and 90% revenue confidence bounds across top SKUs."
            helpText="Estimates upcoming 3-month SKU unit demand and revenue bands from historical monthly velocity (not guaranteed sales)."
          >
            {predictive.productDemandForecast?.ready &&
            predictive.productDemandForecast.rows.length > 0 ? (
              <>
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#D5C8AF] text-[#827968]">
                        <th className="text-left py-2 pr-2 font-semibold">SKU</th>
                        <th className="text-left py-2 pr-2 font-semibold">Product</th>
                        <th className="text-right py-2 px-2 font-semibold">Recent Mo Units</th>
                        <th className="text-right py-2 px-2 font-semibold">Next Mo Units</th>
                        <th className="text-right py-2 px-2 font-semibold">3M Units</th>
                        <th className="text-right py-2 px-2 font-semibold">3M Proj. Rev</th>
                        <th className="text-right py-2 px-2 font-semibold">90% Rev Band</th>
                        <th className="text-left py-2 pl-2 font-semibold">Trend</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5C8AF]/60">
                      {predictive.productDemandForecast.rows.map((row) => (
                        <tr key={row.code} className="hover:bg-[#E9DFC9]/40">
                          <td className="py-2 pr-2 font-medium tabular-nums text-[#343126]">{row.code}</td>
                          <td className="py-2 pr-2 text-[#343126] max-w-[200px] truncate">{row.description}</td>
                          <td className="py-2 px-2 text-right tabular-nums">{row.recentMonthlyUnits.toLocaleString()}</td>
                          <td className="py-2 px-2 text-right tabular-nums font-medium">{row.projectedNextMonthUnits.toLocaleString()}</td>
                          <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#343B27]">
                            {row.projected3MUnits.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#76543B]">
                            {formatMoney(row.projected3MRevenue, sym, 0, code)}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums text-[#827968] whitespace-nowrap">
                            {formatMoney(row.lower3MRevenue, sym, 0, code)} – {formatMoney(row.upper3MRevenue, sym, 0, code)}
                          </td>
                          <td
                            className={`py-2 pl-2 font-semibold ${
                              row.trendDirection === 'Growing'
                                ? 'text-[#343B27]'
                                : row.trendDirection === 'Softening'
                                ? 'text-[#76543B]'
                                : 'text-[#A58A5A]'
                            }`}
                          >
                            {row.trendDirection}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ChartStoryBox
                  story={{
                    whatItShows:
                      'Projects next-month and 3-month SKU demand with a 90% revenue range based on monthly OLS trends.',
                    observation: `Top SKU "${predictive.productDemandForecast.rows[0].description}" projects ${predictive.productDemandForecast.rows[0].projected3MUnits.toLocaleString()} units (${formatMoney(
                      predictive.productDemandForecast.rows[0].projected3MRevenue,
                      sym,
                      0,
                      code
                    )}) over 3 months; ${
                      predictive.productDemandForecast.rows.filter((r) => r.trendDirection === 'Growing').length
                    } of ${predictive.productDemandForecast.rows.length} top SKUs show Growing momentum.`,
                    whyItMatters:
                      'Aligns purchasing and replenishment with SKU-level acceleration or cooling before stockouts or excess inventory occur.',
                    action:
                      'Increase safety stock on Growing SKUs and pair Softening SKUs with promotional bundles.',
                  }}
                />
              </>
            ) : (
              <p className="text-xs text-[#827968] py-4">
                {predictive.productDemandForecast?.reason ??
                  'At least 4 monthly periods and mapped StockCode / Description columns are required for Product Demand Forecasting.'}
              </p>
            )}
          </PreviewCard>

          {/* Smart Churn Prevention Queue (Churn Prob × 12M Estimated CLV) */}
          <PreviewCard
            title="Smart Churn Prevention — Priority Win-Back Save Queue"
            subtitle="Accounts prioritized by Expected Revenue at Risk (Churn Probability × 12M Estimated CLV) with tailored save offers."
          >
            {churnSaveQueue.length > 0 ? (
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#D5C8AF] text-[#827968]">
                      <th className="text-left py-2 pr-2 font-semibold">Customer ID</th>
                      <th className="text-left py-2 pr-2 font-semibold">Segment</th>
                      <th className="text-right py-2 px-2 font-semibold">Churn Prob</th>
                      <th className="text-right py-2 px-2 font-semibold">Est. 12M CLV</th>
                      <th className="text-right py-2 px-2 font-semibold">Rev at Risk</th>
                      <th className="text-left py-2 pl-3 font-semibold">Recommended Save Offer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5C8AF]/60">
                    {churnSaveQueue.map((item) => (
                      <tr
                        key={item.customerId}
                        onClick={() => onInspectCustomer?.(item.customerId)}
                        className={`hover:bg-[#E9DFC9]/55 ${onInspectCustomer ? 'cursor-pointer' : ''}`}
                      >
                        <td className="py-2 pr-2 font-medium tabular-nums text-[#343B27] hover:underline">
                          {item.customerId}
                        </td>
                        <td className="py-2 pr-2">{item.segmentName}</td>
                        <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#76543B]">
                          {item.churnProbabilityPct.toFixed(1)}%
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">
                          {formatMoney(item.estimatedClv12m, sym, 0, code)}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#343126]">
                          {formatMoney(item.expectedRevenueAtRisk, sym, 0, code)}
                        </td>
                        <td className="py-2 pl-3 text-[#343126]">{item.recommendedSaveOffer}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-[#827968] py-4">
                No elevated-risk accounts identified in active dataset.
              </p>
            )}
          </PreviewCard>

          {/* Advanced Seasonal Sales Forecasting + MAD Anomaly Detection + Customer Journey */}
          <PreviewCard
            title={`Seasonal Sales Forecasting (${seasonalForecast.method})`}
            subtitle={seasonalForecast.note}
          >
            {seasonalForecast.ready ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-4 text-xs bg-[#E9DFC9]/50 border border-[#D5C8AF] rounded-lg px-3.5 py-2">
                  <span>
                    <span className="font-semibold text-[#343B27]">In-Sample MAPE:</span>{' '}
                    {seasonalForecast.mapePct !== null ? `${seasonalForecast.mapePct.toFixed(1)}%` : 'N/A'}
                  </span>
                  <span>
                    <span className="font-semibold text-[#343B27]">Intervals:</span> 80% &amp; 95% confidence bands
                  </span>
                </div>
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#D5C8AF] text-[#827968]">
                        <th className="text-left py-2 pr-2 font-semibold">Month</th>
                        <th className="text-right py-2 px-2 font-semibold">Seasonal Index</th>
                        <th className="text-right py-2 px-2 font-semibold">Actual Revenue</th>
                        <th className="text-right py-2 px-2 font-semibold">Seasonal Forecast</th>
                        <th className="text-right py-2 px-2 font-semibold">80% Band</th>
                        <th className="text-right py-2 pl-2 font-semibold">95% Band</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5C8AF]/60">
                      {seasonalForecast.points.map((pt) => (
                        <tr
                          key={pt.month}
                          className={pt.actualRevenue === null ? 'bg-[#E9DFC9]/65 font-semibold' : 'hover:bg-[#E9DFC9]/40'}
                        >
                          <td className="py-2 pr-2 tabular-nums">
                            {pt.month} {pt.actualRevenue === null ? '(Forecast)' : ''}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums">{pt.seasonalIndex.toFixed(2)}x</td>
                          <td className="py-2 px-2 text-right tabular-nums">
                            {pt.actualRevenue !== null ? formatMoney(pt.actualRevenue, sym, 0, code) : '—'}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums text-[#76543B]">
                            {pt.forecastRevenue !== null ? formatMoney(pt.forecastRevenue, sym, 0, code) : '—'}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums text-[#827968] whitespace-nowrap">
                            {pt.lower80 !== null && pt.upper80 !== null
                              ? `${formatMoney(pt.lower80, sym, 0, code)} – ${formatMoney(pt.upper80, sym, 0, code)}`
                              : '—'}
                          </td>
                          <td className="py-2 pl-2 text-right tabular-nums text-[#827968] whitespace-nowrap">
                            {pt.lower95 !== null && pt.upper95 !== null
                              ? `${formatMoney(pt.lower95, sym, 0, code)} – ${formatMoney(pt.upper95, sym, 0, code)}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#827968] py-4">{seasonalForecast.note}</p>
            )}
          </PreviewCard>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <PreviewCard
              title="AI Anomaly Detection (Robust MAD Modified Z-Score)"
              subtitle="Identifies statistically unusual monthly revenue and order spikes or drops relative to the historical median."
            >
              {anomalies.length > 0 ? (
                <div className="space-y-2.5 text-xs">
                  {anomalies.map((anom) => (
                    <div
                      key={anom.id}
                      className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#343126]">
                          {anom.period} · {anom.metric} ({anom.direction})
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                            anom.severity === 'High'
                              ? 'bg-[#76543B] text-white'
                              : 'bg-[#A58A5A] text-white'
                          }`}
                        >
                          {anom.severity} · Z = {anom.modifiedZScore.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-[#827968]">{anom.explanation}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#827968] py-4">
                  No extreme statistical anomalies detected beyond the ±2.2 MAD Modified Z-score threshold.
                </p>
              )}
            </PreviewCard>

            <PreviewCard
              title="Customer Journey Intelligence (Lifecycle Progression)"
              subtitle="Order-stage conversion funnel and median inter-order intervals from 1st purchase to habitual 4+ orders."
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#D5C8AF] text-[#827968]">
                      <th className="text-left py-2 pr-2 font-semibold">Lifecycle Stage</th>
                      <th className="text-right py-2 px-2 font-semibold">Buyers</th>
                      <th className="text-right py-2 px-2 font-semibold">Stage Conv.</th>
                      <th className="text-right py-2 px-2 font-semibold">Median Gap</th>
                      <th className="text-right py-2 pl-2 font-semibold">Avg Spend</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5C8AF]/60">
                    {journeyStages.map((stage) => (
                      <tr key={stage.stage} className="hover:bg-[#E9DFC9]/40">
                        <td className="py-2 pr-2 font-semibold text-[#343126]">{stage.stage}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{stage.customers.toLocaleString()}</td>
                        <td className="py-2 px-2 text-right tabular-nums text-[#343B27] font-medium">
                          {stage.conversionFromPrevPct.toFixed(1)}%
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums text-[#827968]">
                          {stage.medianGapDays !== null ? `${stage.medianGapDays.toFixed(1)}d` : '—'}
                        </td>
                        <td className="py-2 pl-2 text-right tabular-nums font-semibold">
                          {formatMoney(stage.avgSpend, sym, 0, code)}
                        </td>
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

