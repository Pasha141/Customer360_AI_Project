import React from 'react';
import { ArrowRight } from 'lucide-react';
import { BusinessActionSignal, PageId } from '../data/sampleData';
import { PreviewCard } from './PreviewCard';

interface BusinessActionCenterProps {
  signals: BusinessActionSignal[];
  onNavigate: (page: PageId) => void;
}

export const BusinessActionCenter: React.FC<BusinessActionCenterProps> = ({
  signals,
  onNavigate,
}) => {
  if (signals.length === 0) {
    return (
      <PreviewCard
        title="Business Action Center"
        subtitle="Clear next steps derived from revenue trends, products, customer segments, and markets."
      >
        <p className="text-xs text-[#827968] py-4">
          Upload or select an active dataset with completed transactions to populate tailored business actions.
        </p>
      </PreviewCard>
    );
  }

  return (
    <PreviewCard
      title="Business Action Center"
      subtitle="Every key shift, risk, and growth opportunity in plain language with supporting metrics and recommended actions."
      helpText="Instead of raw statistics, this panel pinpoints exactly what needs attention—declining revenue, product return issues, VIP protection, churn risk, repeat-purchase gaps, and regional expansion."
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {signals.map((sig) => {
          const toneLabel =
            sig.tone === 'warning'
              ? 'Attention Needed'
              : sig.tone === 'positive'
              ? 'Strength'
              : 'Growth Lever';
          const toneTextClass =
            sig.tone === 'warning'
              ? 'text-[#76543B]'
              : sig.tone === 'positive'
              ? 'text-[#343B27]'
              : 'text-[#5C684D]';

          return (
            <article
              key={sig.id}
              className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className={`font-semibold ${toneTextClass}`}>
                    {sig.topic} · {toneLabel}
                  </span>
                  <span className="font-heading text-base font-bold text-[#343126] tabular-nums shrink-0">
                    {sig.metricValue}
                  </span>
                </div>
                <div className="text-sm font-semibold text-[#343126] leading-snug">
                  {sig.headline}
                </div>
                <div className="text-[11px] text-[#827968] tabular-nums">
                  {sig.metricLabel}
                </div>
                <p className="text-xs text-[#343126]/90 leading-relaxed">{sig.detail}</p>
              </div>

              <div className="pt-2.5 border-t border-[#D5C8AF]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-xs text-[#343B27] leading-snug">
                  <span className="font-semibold">Action: </span>
                  {sig.recommendedAction}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate(sig.targetPage)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#76543B] hover:text-[#343126] whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <span>Explore</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </PreviewCard>
  );
};
