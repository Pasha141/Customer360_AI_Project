import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { ChartExplanation, PageId, PredictiveAnalyticsResult } from '../data/sampleData';
import { ComputedDatasetAnalytics, DatasetRecord, formatMoney } from '../data/universalEngine';

export const InfoTip: React.FC<{ label: string; explanation: string }> = ({
  label,
  explanation,
}) => {
  const [open, setOpen] = useState(false);
  return (
    <span className="inline-flex items-center gap-1 relative align-middle">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#76543B] hover:text-[#343126] underline-offset-2 hover:underline"
        aria-expanded={open}
        title={explanation}
      >
        <HelpCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>
      {open && (
        <span className="block mt-1 sm:mt-0 sm:ml-1 text-[11px] bg-[#E9DFC9] border border-[#D5C8AF] rounded px-2.5 py-1 text-[#343126] max-w-sm">
          {explanation}
        </span>
      )}
    </span>
  );
};

export const ChartStoryBox: React.FC<{
  story: ChartExplanation;
}> = ({ story }) => {
  return (
    <div className="mt-4 pt-3.5 border-t border-[#D5C8AF]/80 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-[#E9DFC9]/35 rounded-lg p-3.5">
      <div>
        <div className="font-semibold text-[#343B27]">What this chart shows</div>
        <p className="text-[#343126] mt-0.5 leading-relaxed">{story.whatItShows}</p>
      </div>
      <div>
        <div className="font-semibold text-[#343B27]">Important observation</div>
        <p className="text-[#343126] mt-0.5 leading-relaxed">{story.observation}</p>
      </div>
      <div>
        <div className="font-semibold text-[#76543B]">Why it matters</div>
        <p className="text-[#343126] mt-0.5 leading-relaxed">{story.whyItMatters}</p>
      </div>
      <div>
        <div className="font-semibold text-[#76543B]">Recommended business action</div>
        <p className="text-[#343126] mt-0.5 leading-relaxed">{story.action}</p>
      </div>
    </div>
  );
};

export const ExecutiveNarrativeBanner: React.FC<{
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  predictive: PredictiveAnalyticsResult;
  onNavigate: (page: PageId) => void;
}> = ({ dataset, analytics, predictive, onNavigate }) => {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;
  const pc = analytics.periodComparison;
  const topSeg = [...analytics.segments]
    .filter((s) => s.customers > 0)
    .sort((a, b) => b.totalRevenue - a.totalRevenue)[0];
  const riskSegs = analytics.segments.filter(
    (s) => s.key === 'at_risk' || s.key === 'cannot_lose_them'
  );
  const riskCust = riskSegs.reduce((s, seg) => s + seg.customers, 0);
  const riskRev = riskSegs.reduce((s, seg) => s + seg.totalRevenue, 0);
  const topProduct = analytics.products[0];
  const topLocation = analytics.locations[0];
  const highProbCount = predictive.ready
    ? predictive.scoredCustomers.filter((c) => c.riskBand === 'High').length
    : null;

  const whatIsHappening = pc.available && pc.revenueDeltaPct !== null
    ? `Across ${analytics.minDate} to ${analytics.maxDate}, ${dataset.filename} generated ${formatMoney(
        analytics.kpis.totalNetRevenue,
        sym,
        0,
        code
      )} from ${analytics.kpis.completedOrderCustomers.toLocaleString()} customers. In the latest window (${pc.currentLabel}), revenue ${
        pc.revenueDeltaPct >= 0 ? 'increased' : 'declined'
      } ${pc.revenueDeltaPct >= 0 ? '+' : ''}${pc.revenueDeltaPct.toFixed(1)}% vs ${pc.previousLabel}.`
    : `${dataset.filename} generated ${formatMoney(
        analytics.kpis.totalNetRevenue,
        sym,
        0,
        code
      )} across ${analytics.kpis.totalCompletedOrders.toLocaleString()} completed orders from ${analytics.kpis.completedOrderCustomers.toLocaleString()} buyers.`;

  const whyItIsHappening = `${
    topSeg
      ? `${topSeg.name} (${topSeg.sharePct.toFixed(1)}% of customers) drive ${topSeg.revenueSharePct.toFixed(1)}% of RFM revenue. `
      : ''
  }${
    topProduct
      ? `Top product "${topProduct.description}" leads sales (${formatMoney(topProduct.netRevenue, sym, 0, code)}). `
      : ''
  }${
    analytics.kpis.refundAmount > 0
      ? `Returns reduce gross sales by ${formatMoney(analytics.kpis.refundAmount, sym, 0, code)}.`
      : ''
  }`;

  const whoNeedsAttention =
    riskCust > 0
      ? `${riskCust.toLocaleString()} valuable past buyers in "At Risk" & "Cannot Lose Them" (${formatMoney(
          riskRev,
          sym,
          0,
          code
        )} historical spend) need urgent win-back outreach${
          highProbCount !== null
            ? `, alongside ${highProbCount.toLocaleString()} accounts flagged High Churn Risk by ML`
            : ''
        }.`
      : `${analytics.repeatStats.oneTimeBuyers.toLocaleString()} single-order buyers need a timely follow-up to convert into repeat shoppers.`;

  const whereOpportunities = `${
    topLocation
      ? `${topLocation.location} leads regional demand (${topLocation.sharePct.toFixed(1)}% share). `
      : ''
  }Converting ${analytics.repeatStats.oneTimeBuyers.toLocaleString()} one-time buyers (current repeat rate ${analytics.kpis.repeatRatePct.toFixed(
    1
  )}%) and cross-selling Potential Loyalists represent the highest immediate upside.`;

  return (
    <section className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-xl overflow-hidden">
      <div className="bg-[#343B27] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-bold text-[#F8F4E9]">
            Executive Business Story — What You Need to Know Today
          </h2>
          <p className="text-xs text-[#D5C8AF]">
            Plain-language summary calculated directly from {dataset.filename}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('segmentation')}
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#4E563C] text-[#F8F4E9] hover:bg-[#5C684D] transition-colors whitespace-nowrap"
          >
            Inspect Segments
          </button>
          <button
            type="button"
            onClick={() => onNavigate('retention-marketing')}
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#A58A5A] text-white hover:bg-[#76543B] transition-colors whitespace-nowrap"
          >
            Plan Campaign ROI
          </button>
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
        <div className="space-y-1">
          <div className="font-semibold text-[#343B27]">1. What is happening?</div>
          <p className="text-[#343126] leading-relaxed">{whatIsHappening}</p>
        </div>
        <div className="space-y-1">
          <div className="font-semibold text-[#343B27]">2. Why is it happening?</div>
          <p className="text-[#343126] leading-relaxed">{whyItIsHappening}</p>
        </div>
        <div className="space-y-1">
          <div className="font-semibold text-[#76543B]">3. Who needs attention?</div>
          <p className="text-[#343126] leading-relaxed">{whoNeedsAttention}</p>
        </div>
        <div className="space-y-1">
          <div className="font-semibold text-[#343B27]">4. Where are opportunities?</div>
          <p className="text-[#343126] leading-relaxed">{whereOpportunities}</p>
        </div>
        <div className="space-y-1 bg-[#E9DFC9]/55 border border-[#D5C8AF] rounded-lg p-3">
          <div className="font-semibold text-[#76543B]">5. What to do next</div>
          <p className="text-[#343126] leading-relaxed">
            Prioritize win-back offers for {riskCust.toLocaleString()} lapsed frequent buyers, reward{' '}
            {(analytics.segments.find((s) => s.key === 'champions')?.customers ?? 0).toLocaleString()}{' '}
            Champions without margin-eroding discounts, and nudge one-time buyers near day{' '}
            {analytics.repeatStats.medianGapDays ? Math.round(analytics.repeatStats.medianGapDays) : 30}.
          </p>
        </div>
      </div>
    </section>
  );
};
