import React, { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  buildMarketingStrategyRecommendation,
} from '../data/aiAnalystEngine';
import {
  buildAutomatedActionMatrix,
  runWhatIfSimulation,
} from '../data/advancedAnalyticsEngine';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  computePredictiveAnalytics,
  formatMoney,
  simulateCampaignRoi,
} from '../data/universalEngine';
import { ChartStoryBox, InfoTip } from '../components/BusinessStory';
import { CurrencyGate } from '../components/CurrencyGate';
import { HorizontalBarList } from '../components/OliveCharts';
import { authFetch } from '../utils/authClient';
import { KpiCard, PreviewCard } from '../components/PreviewCard';

interface RetentionMarketingProps {
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  onConfirmCurrency: (datasetId: string, code: string, symbol: string) => void;
}

export const RetentionMarketing: React.FC<RetentionMarketingProps> = ({
  dataset,
  analytics,
  onConfirmCurrency,
}) => {
  const activeSegments = useMemo(
    () => analytics.segments.filter((s) => s.customers > 0),
    [analytics.segments]
  );

  const [selectedSegKey, setSelectedSegKey] = useState<string>(
    () =>
      activeSegments.find((s) => s.key === 'at_risk' || s.key === 'cannot_lose_them')?.key ??
      activeSegments[0]?.key ??
      'at_risk'
  );
  const [discountPct, setDiscountPct] = useState<number>(12);
  const [responsePct, setResponsePct] = useState<number>(18);
  const [upliftMultiplier, setUpliftMultiplier] = useState<number>(1.25);
  const [fixedCost, setFixedCost] = useState<number>(15000);
  const [budgetCap, setBudgetCap] = useState<number>(50000);

  // Multi-Lever What-If Business Simulator state
  const [repeatRateLiftPct, setRepeatRateLiftPct] = useState<number>(8);
  const [aovLiftPct, setAovLiftPct] = useState<number>(5);
  const [churnReductionPct, setChurnReductionPct] = useState<number>(10);
  const [whatIfDiscountPct, setWhatIfDiscountPct] = useState<number>(6);
  const [grossMarginPct, setGrossMarginPct] = useState<number>(42);
  const [whatIfProgramCost, setWhatIfProgramCost] = useState<number>(25000);

  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;

  const predictive = useMemo(
    () => computePredictiveAnalytics(dataset, analytics, 90),
    [dataset, analytics]
  );

  const whatIfResult = useMemo(
    () =>
      runWhatIfSimulation(analytics, {
        repeatRateLiftPct,
        aovLiftPct,
        churnReductionPct,
        discountPct: whatIfDiscountPct,
        grossMarginPct,
        fixedProgramCost: whatIfProgramCost,
      }),
    [
      analytics,
      repeatRateLiftPct,
      aovLiftPct,
      churnReductionPct,
      whatIfDiscountPct,
      grossMarginPct,
      whatIfProgramCost,
    ]
  );

  const actionMatrix = useMemo(
    () => buildAutomatedActionMatrix(dataset, analytics, predictive),
    [dataset, analytics, predictive]
  );

  const targetSegment = useMemo(
    () =>
      analytics.segments.find((s) => s.key === selectedSegKey) ??
      activeSegments[0] ??
      analytics.segments[0],
    [analytics.segments, activeSegments, selectedSegKey]
  );

  const simulation = useMemo(
    () =>
      simulateCampaignRoi(targetSegment, {
        discountPct,
        expectedResponsePct: responsePct,
        fixedCost,
        upliftMultiplier,
        budgetCap,
      }),
    [targetSegment, discountPct, responsePct, fixedCost, upliftMultiplier, budgetCap]
  );

  const [strategyLoading, setStrategyLoading] = useState<boolean>(false);
  const [strategyNotice, setStrategyNotice] = useState<string | null>(null);
  const [aiStrategyOverride, setAiStrategyOverride] = useState<{
    channelMix?: string;
    offerDesign?: string;
    timingCadence?: string;
    rationale?: string;
    actionPlan?: string[];
  } | null>(null);

  const baseStrategy = useMemo(
    () =>
      buildMarketingStrategyRecommendation(dataset, analytics, targetSegment, simulation, {
        discountPct,
        budgetCap,
      }),
    [dataset, analytics, targetSegment, simulation, discountPct, budgetCap]
  );

  const activeStrategy = useMemo(
    () =>
      aiStrategyOverride
        ? {
            ...baseStrategy,
            channelMix: aiStrategyOverride.channelMix || baseStrategy.channelMix,
            offerDesign: aiStrategyOverride.offerDesign || baseStrategy.offerDesign,
            timingCadence: aiStrategyOverride.timingCadence || baseStrategy.timingCadence,
            rationale: aiStrategyOverride.rationale || baseStrategy.rationale,
            actionPlan:
              aiStrategyOverride.actionPlan && aiStrategyOverride.actionPlan.length > 0
                ? aiStrategyOverride.actionPlan
                : baseStrategy.actionPlan,
          }
        : baseStrategy,
    [baseStrategy, aiStrategyOverride]
  );

  const handleGenerateAiStrategy = async () => {
    if (strategyLoading) return;
    setStrategyLoading(true);
    setStrategyNotice(null);
    try {
      const res = await authFetch('/api/ai/strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          segmentContext: {
            segmentName: targetSegment.name,
            customers: targetSegment.customers,
            avgRecencyDays: targetSegment.avgRecency,
            avgFrequency: targetSegment.avgFrequency,
            totalRevenueFormatted: formatMoney(targetSegment.totalRevenue, sym, 0, code),
            currencyCode: code,
          },
          simulationParams: {
            discountPct,
            expectedResponsePct: responsePct,
            upliftMultiplier,
            budgetCap,
            estimatedCost: simulation.totalCost ?? simulation.discountCost + simulation.campaignFixedCost,
            expectedRoiPct: simulation.roiPct,
          },
        }),
      });
      const payload = (await res.json()) as {
        strategy?: {
          channelMix?: string;
          offerDesign?: string;
          timingCadence?: string;
          rationale?: string;
          actionPlan?: string[];
        };
        model?: string;
        error?: string;
      };
      if (!res.ok || !payload.strategy) {
        setAiStrategyOverride(null);
        setStrategyNotice(
          payload.error ??
            'Gemini AI unavailable — showing deterministic Marketing Strategist recommendation.'
        );
      } else {
        setAiStrategyOverride(payload.strategy);
        setStrategyNotice(`Live Gemini Marketing Strategist (${payload.model ?? 'gemini-4-hydrogen'}) generated from non-PII segment totals.`);
      }
    } catch {
      setAiStrategyOverride(null);
      setStrategyNotice('Could not reach server Gemini endpoint — showing deterministic Marketing Strategist recommendation.');
    } finally {
      setStrategyLoading(false);
    }
  };

  const dormantBuckets = useMemo(
    () =>
      analytics.inactivityBuckets.filter(
        (b) => b.bucket.startsWith('91') || b.bucket.startsWith('181')
      ),
    [analytics.inactivityBuckets]
  );
  const dormantCustomers = dormantBuckets.reduce((s, b) => s + b.customers, 0);
  const dormantRevenue = dormantBuckets.reduce((s, b) => s + b.revenueAtRisk, 0);
  const largestBucket = [...analytics.inactivityBuckets].sort((a, b) => b.customers - a.customers)[0];

  const inactivityStory = {
    whatItShows:
      'Groups all active buyers by how many days have passed since their last completed purchase.',
    observation: largestBucket
      ? `The largest group is "${largestBucket.bucket}" (${largestBucket.customers.toLocaleString()} buyers · ${largestBucket.sharePct}%), while ${dormantCustomers.toLocaleString()} customers have been inactive for 91+ days.`
      : 'Shows customer recency distribution across inactivity bands.',
    whyItMatters: `${formatMoney(
      dormantRevenue,
      sym,
      0,
      code
    )} in historical spend sits in 91+ day dormant accounts that rarely return without a timely nudge.`,
    action:
      'Trigger automated win-back campaigns for 61–90 day accounts before they cross into long-term dormancy.',
  };

  const expectedCost = simulation.totalCost ?? simulation.discountCost + simulation.campaignFixedCost;
  const remainingBudget = simulation.budgetRemaining ?? budgetCap - expectedCost;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold text-[#343126]">Retention &amp; Marketing</h1>
        <p className="text-sm text-[#827968] mt-1">
          {dataset.isSyntheticDemo
            ? SYNTHETIC_DEMO_NOTICE
            : dataset.isDemo
            ? 'DEMO DATA'
            : 'USER-UPLOADED DATA'}{' '}
          · {dataset.filename} · Inactivity risk bands, 11-segment playbooks, and interactive campaign budget &amp; ROI simulator.
        </p>
      </div>

      <CurrencyGate dataset={dataset} onConfirmCurrency={onConfirmCurrency}>
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Repeat Purchase Rate"
              value={`${analytics.kpis.repeatRatePct.toFixed(1)}%`}
              detail={`${analytics.repeatStats.repeatBuyers.toLocaleString()} repeat buyers`}
              helpText="Percentage of customers who placed 2 or more completed orders in the dataset."
            />
            <KpiCard
              label="One-Time Buyers"
              value={analytics.repeatStats.oneTimeBuyers.toLocaleString()}
              detail="Second-order conversion targets"
              helpText="Customers with only one completed order so far — your easiest pool for repeat-order lift."
            />
            <KpiCard
              label="Median Inter-Order Gap"
              value={
                analytics.repeatStats.medianGapDays !== null
                  ? `${analytics.repeatStats.medianGapDays.toFixed(1)} days`
                  : 'Single-order'
              }
              detail={
                analytics.repeatStats.avgGapDays !== null
                  ? `Mean ${analytics.repeatStats.avgGapDays.toFixed(1)} days`
                  : 'Requires repeat orders'
              }
              helpText="Typical number of days repeat customers wait between orders. Best timing for reminder emails."
            />
            <KpiCard
              label="91+ Day Inactive Spend"
              value={formatMoney(dormantRevenue, sym, 0, code)}
              detail={`${dormantCustomers.toLocaleString()} dormant accounts`}
              helpText="Historical revenue from customers who have not purchased in more than 90 days."
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <PreviewCard
              title="Customer Inactivity Distribution"
              subtitle="Days since most recent completed purchase across active accounts."
              helpText="Helps spot customers drifting away early so win-back offers go out before churn becomes permanent."
            >
              <HorizontalBarList
                items={analytics.inactivityBuckets.map((b, idx) => ({
                  label: `${b.bucket} (${b.customers.toLocaleString()} buyers · ${b.sharePct}%)`,
                  value: b.customers,
                  formatted: `${formatMoney(b.revenueAtRisk, sym, 0, code)} historical`,
                  color: idx >= 3 ? '#76543B' : idx === 2 ? '#A58A5A' : '#343B27',
                }))}
              />
              <ChartStoryBox story={inactivityStory} />
            </PreviewCard>

            <PreviewCard
              title="Marketing Campaign Simulator"
              subtitle="Model target audience, budget fit, and 3 response scenarios before spending."
              helpText="Compares Conservative, Expected, and Optimistic outcomes based on your selected segment and assumptions."
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#76543B] bg-[#E9DFC9]/65 border border-[#D5C8AF] rounded px-3 py-2 font-medium">
                  <span>{simulation.disclaimer}</span>
                  <InfoTip
                    label="How ROI is calculated"
                    explanation="Net Profit = Projected Revenue minus (Discount Cost + Fixed Campaign Cost). ROI % = Net Profit ÷ Total Cost × 100."
                  />
                </div>

                {/* Step 1: Assumptions */}
                <div className="bg-[#E9DFC9]/30 border border-[#D5C8AF] rounded-lg p-3.5 space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#827968]">
                    Campaign Assumptions (Editable Inputs)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-[#827968] mb-1">Target Segment</label>
                      <select
                        value={targetSegment.key}
                        onChange={(e) => setSelectedSegKey(e.target.value)}
                        className="w-full bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs text-[#343126]"
                      >
                        {analytics.segments.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.name} ({s.customers.toLocaleString()})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-medium text-[#827968] mb-1">
                        Campaign Budget ({code ?? sym})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={budgetCap}
                        onChange={(e) => setBudgetCap(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs text-[#343126] tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="block font-medium text-[#827968] mb-1">
                        Fixed Creative/Ops Cost ({code ?? sym})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={fixedCost}
                        onChange={(e) => setFixedCost(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs text-[#343126] tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-[#827968] mb-1">
                        Discount Offer: <span className="font-semibold text-[#343126]">{discountPct}%</span>
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={40}
                        value={discountPct}
                        onChange={(e) => setDiscountPct(Number(e.target.value))}
                        className="w-full accent-[#A58A5A]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#827968] mb-1">
                        Base Response: <span className="font-semibold text-[#343126]">{responsePct}%</span>
                      </label>
                      <input
                        type="range"
                        min={1}
                        max={60}
                        value={responsePct}
                        onChange={(e) => setResponsePct(Number(e.target.value))}
                        className="w-full accent-[#A58A5A]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#827968] mb-1">
                        Order Uplift: <span className="font-semibold text-[#343126]">{upliftMultiplier.toFixed(2)}x</span>
                      </label>
                      <input
                        type="range"
                        min={1}
                        max={3}
                        step={0.05}
                        value={upliftMultiplier}
                        onChange={(e) => setUpliftMultiplier(Number(e.target.value))}
                        className="w-full accent-[#A58A5A]"
                      />
                    </div>
                  </div>
                </div>

                {/* Step 2: Simulated Audience & Cost Estimate */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg p-3 text-xs">
                  <div>
                    <div className="text-[#827968]">Target Audience</div>
                    <div className="font-heading text-lg font-bold tabular-nums text-[#343126]">
                      {simulation.targetedCustomers.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-[#827968]">{simulation.segmentName}</div>
                  </div>
                  <div>
                    <div className="text-[#827968]">Est. Total Cost</div>
                    <div className="font-heading text-lg font-bold tabular-nums text-[#343126]">
                      {formatMoney(expectedCost, sym, 0, code)}
                    </div>
                    <div className="text-[10px] text-[#827968]">
                      Disc. {formatMoney(simulation.discountCost, sym, 0, code)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#827968]">Budget Headroom</div>
                    <div
                      className={`font-heading text-lg font-bold tabular-nums ${
                        remainingBudget >= 0 ? 'text-[#343B27]' : 'text-[#76543B]'
                      }`}
                    >
                      {remainingBudget >= 0 ? '+' : ''}
                      {formatMoney(remainingBudget, sym, 0, code)}
                    </div>
                    <div className="text-[10px] text-[#827968]">
                      {remainingBudget >= 0 ? 'Within budget cap' : 'Exceeds budget cap'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#827968]">Expected ROI</div>
                    <div className="font-heading text-lg font-bold tabular-nums text-[#76543B]">
                      {simulation.roiPct.toFixed(1)}%
                    </div>
                    <div className="text-[10px] text-[#827968]">
                      Net {formatMoney(simulation.netIncrementalProfit, sym, 0, code)}
                    </div>
                  </div>
                </div>

                {/* Step 3: 3-Scenario Comparison */}
                {simulation.scenarios && simulation.scenarios.length > 0 && (
                  <div className="overflow-x-auto border border-[#D5C8AF] rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-[#E9DFC9]/60">
                        <tr className="border-b border-[#D5C8AF] text-[#827968]">
                          <th className="text-left py-2 px-3 font-semibold">Simulated Scenario</th>
                          <th className="text-right py-2 px-2 font-semibold">Response</th>
                          <th className="text-right py-2 px-2 font-semibold">Buyers</th>
                          <th className="text-right py-2 px-2 font-semibold">Proj. Revenue</th>
                          <th className="text-right py-2 px-2 font-semibold">Est. Cost</th>
                          <th className="text-right py-2 px-2 font-semibold">Net Profit</th>
                          <th className="text-right py-2 px-3 font-semibold">ROI</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5C8AF]/60">
                        {simulation.scenarios.map((row) => (
                          <tr
                            key={row.scenario}
                            className={row.scenario === 'Expected' ? 'bg-[#E9DFC9]/45 font-semibold' : ''}
                          >
                            <td className="py-2 px-3 text-[#343126]">{row.scenario}</td>
                            <td className="py-2 px-2 text-right tabular-nums">{row.responseRatePct.toFixed(1)}%</td>
                            <td className="py-2 px-2 text-right tabular-nums">
                              {row.expectedResponders.toLocaleString()}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums">
                              {formatMoney(row.projectedRevenue, sym, 0, code)}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums">
                              {formatMoney(row.totalCost, sym, 0, code)}
                            </td>
                            <td
                              className={`py-2 px-2 text-right tabular-nums ${
                                row.netProfit >= 0 ? 'text-[#343B27]' : 'text-[#76543B]'
                              }`}
                            >
                              {formatMoney(row.netProfit, sym, 0, code)}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-[#76543B]">
                              {row.roiPct.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </PreviewCard>
          </div>

          {/* Audience Eligibility Checks (Historical) & AI Marketing Strategist */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <PreviewCard
              title="Audience Eligibility Checks (Historical Calculations)"
              subtitle="Verified readiness metrics before spending marketing budget on the selected target segment."
            >
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg p-3">
                    <div className="text-[#827968]">Eligible Active Buyers</div>
                    <div className="font-heading text-xl font-bold tabular-nums text-[#343126] mt-0.5">
                      {activeStrategy.eligibilityCheck.eligibleBuyers.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-[#827968]">
                      {activeStrategy.eligibilityCheck.returnOnlyExcluded.toLocaleString()} return-only accounts excluded
                    </div>
                  </div>
                  <div className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg p-3">
                    <div className="text-[#827968]">Readiness Status</div>
                    <div
                      className={`font-heading text-xl font-bold mt-0.5 ${
                        activeStrategy.eligibilityCheck.readyStatus === 'Eligible'
                          ? 'text-[#343B27]'
                          : 'text-[#76543B]'
                      }`}
                    >
                      {activeStrategy.eligibilityCheck.readyStatus}
                    </div>
                    <div className="text-[11px] text-[#827968] tabular-nums">
                      Avg Recency {activeStrategy.eligibilityCheck.avgRecencyDays.toFixed(1)}d · Avg Orders{' '}
                      {activeStrategy.eligibilityCheck.avgOrders.toFixed(2)}
                    </div>
                  </div>
                </div>
                <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-3 space-y-1">
                  <div>
                    <span className="font-semibold text-[#343126]">Budget Headroom: </span>
                    <span className="text-[#343B27]">{activeStrategy.eligibilityCheck.budgetHeadroomLabel}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#343126]">Margin Guardrail: </span>
                    <span className="text-[#76543B]">{activeStrategy.eligibilityCheck.marginGuardrailNote}</span>
                  </div>
                </div>
              </div>
            </PreviewCard>

            <PreviewCard
              title={`AI Marketing Strategist — ${activeStrategy.segmentName}`}
              subtitle="Recommended channel mix, offer framing, and launch cadence paired with your hypothetical simulation."
              action={
                <button
                  type="button"
                  onClick={() => void handleGenerateAiStrategy()}
                  disabled={strategyLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#A58A5A] hover:bg-[#76543B] disabled:opacity-50 text-white transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {strategyLoading ? 'Drafting...' : 'Refine with Gemini AI'}
                </button>
              }
            >
              <div className="space-y-2.5 text-xs">
                {strategyNotice && (
                  <div className="bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded px-3 py-2 text-[#343126]">
                    {strategyNotice}
                  </div>
                )}
                <p className="text-[#827968] leading-relaxed">{activeStrategy.rationale}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg p-2.5">
                    <div className="font-semibold text-[#343B27]">Channel Mix</div>
                    <div className="text-[#343126] mt-1">{activeStrategy.channelMix}</div>
                  </div>
                  <div className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg p-2.5">
                    <div className="font-semibold text-[#343B27]">Offer Design</div>
                    <div className="text-[#343126] mt-1">{activeStrategy.offerDesign}</div>
                  </div>
                  <div className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg p-2.5">
                    <div className="font-semibold text-[#343B27]">Timing Cadence</div>
                    <div className="text-[#343126] mt-1">{activeStrategy.timingCadence}</div>
                  </div>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[#343126]">
                  {activeStrategy.actionPlan.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            </PreviewCard>
          </div>

          <PreviewCard
            title="11-Segment Retention & Campaign Playbooks"
            subtitle="Prioritized lifecycle action plans aligned to active dataset segment counts."
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#D5C8AF] text-[#827968]">
                    <th className="text-left py-2 pr-2 font-semibold">Segment</th>
                    <th className="text-right py-2 px-2 font-semibold">Customers</th>
                    <th className="text-right py-2 px-2 font-semibold">Avg Recency</th>
                    <th className="text-right py-2 px-2 font-semibold">Historical Revenue</th>
                    <th className="text-left py-2 pl-3 font-semibold">Recommended Playbook</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5C8AF]/60">
                  {analytics.segments.map((s) => (
                    <tr key={s.key} className="hover:bg-[#E9DFC9]/40">
                      <td className="py-2 pr-2 font-semibold text-[#343126] whitespace-nowrap">{s.name}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.customers.toLocaleString()}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.avgRecency.toFixed(1)}d</td>
                      <td className="py-2 px-2 text-right tabular-nums">{formatMoney(s.totalRevenue, sym, 0, code)}</td>
                      <td className="py-2 pl-3 text-[#343126]">{s.recommendedAction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </PreviewCard>

          {/* What-If Business Simulator & Automated Action Matrix */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <PreviewCard
              title="What-If Business Profit Simulator"
              subtitle="Stress-test macro levers across repeat rate, average order value, churn retention, gross margin, and discount spend."
            >
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-lg p-3.5">
                  <div>
                    <label className="block font-medium text-[#827968] mb-1">
                      Repeat Lift: <span className="font-semibold text-[#343126]">{repeatRateLiftPct}%</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={35}
                      value={repeatRateLiftPct}
                      onChange={(e) => setRepeatRateLiftPct(Number(e.target.value))}
                      className="w-full accent-[#343B27]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#827968] mb-1">
                      AOV Lift: <span className="font-semibold text-[#343126]">{aovLiftPct}%</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={30}
                      value={aovLiftPct}
                      onChange={(e) => setAovLiftPct(Number(e.target.value))}
                      className="w-full accent-[#343B27]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#827968] mb-1">
                      Churn Saved: <span className="font-semibold text-[#343126]">{churnReductionPct}%</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={churnReductionPct}
                      onChange={(e) => setChurnReductionPct(Number(e.target.value))}
                      className="w-full accent-[#343B27]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#827968] mb-1">
                      Promo Discount: <span className="font-semibold text-[#343126]">{whatIfDiscountPct}%</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={30}
                      value={whatIfDiscountPct}
                      onChange={(e) => setWhatIfDiscountPct(Number(e.target.value))}
                      className="w-full accent-[#A58A5A]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#827968] mb-1">
                      Gross Margin: <span className="font-semibold text-[#343126]">{grossMarginPct}%</span>
                    </label>
                    <input
                      type="range"
                      min={10}
                      max={80}
                      value={grossMarginPct}
                      onChange={(e) => setGrossMarginPct(Number(e.target.value))}
                      className="w-full accent-[#A58A5A]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#827968] mb-1">
                      Program Cost ({code ?? sym})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={whatIfProgramCost}
                      onChange={(e) => setWhatIfProgramCost(Math.max(0, Number(e.target.value)))}
                      className="w-full bg-[#F8F4E9] border border-[#D5C8AF] rounded px-2 py-1 text-xs tabular-nums text-[#343126]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#E9DFC9]/50 border border-[#D5C8AF] rounded-lg p-3">
                  <div>
                    <div className="text-[#827968]">Baseline Rev</div>
                    <div className="font-heading text-base font-bold tabular-nums text-[#343126]">
                      {formatMoney(whatIfResult.baselineRevenue, sym, 0, code)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#827968]">Projected Rev</div>
                    <div className="font-heading text-base font-bold tabular-nums text-[#343B27]">
                      {formatMoney(whatIfResult.projectedRevenue, sym, 0, code)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#827968]">Net Profit Delta</div>
                    <div
                      className={`font-heading text-base font-bold tabular-nums ${
                        whatIfResult.projectedNetProfitDelta >= 0 ? 'text-[#343B27]' : 'text-[#76543B]'
                      }`}
                    >
                      {whatIfResult.projectedNetProfitDelta >= 0 ? '+' : ''}
                      {formatMoney(whatIfResult.projectedNetProfitDelta, sym, 0, code)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#827968]">Break-Even Lift</div>
                    <div className="font-heading text-base font-bold tabular-nums text-[#76543B]">
                      {whatIfResult.breakEvenLiftPct.toFixed(1)}%
                    </div>
                  </div>
                </div>

                <p className="text-[#343126] leading-relaxed bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-3">
                  {whatIfResult.summary}
                </p>
              </div>
            </PreviewCard>

            <PreviewCard
              title="Automated Business Action Matrix (Impact × Urgency)"
              subtitle="Prioritized cross-functional action plan ranked by Impact Score × Urgency Score."
            >
              {actionMatrix.length > 0 ? (
                <div className="space-y-2.5 text-xs">
                  {actionMatrix.map((item) => (
                    <div
                      key={item.id}
                      className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg p-3 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#343126]">{item.title}</span>
                        <span className="px-2 py-0.5 rounded bg-[#343B27] text-[#F8F4E9] text-[10px] font-semibold">
                          Priority {item.priorityScore} · {item.owner}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#76543B]">
                        Impact {item.impactScore}/10 × Urgency {item.urgencyScore}/10 · {item.evidence}
                      </div>
                      <div className="text-[#343126]">{item.recommendedStep}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#827968] py-6 text-center">
                  No prioritized operational actions triggered for the active dataset.
                </p>
              )}
            </PreviewCard>
          </div>
        </div>
      </CurrencyGate>
    </div>
  );
};

