import React, { useState } from 'react';
import { HelpCircle, TrendingDown, TrendingUp } from 'lucide-react';

interface PreviewCardProps {
  title: string;
  subtitle?: string;
  helpText?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}

export const PreviewCard: React.FC<PreviewCardProps> = ({
  title,
  subtitle,
  helpText,
  children,
  action,
}) => {
  const [showHelp, setShowHelp] = useState(false);

  return (
    <section className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-xl overflow-hidden min-w-0">
      <div className="bg-[#78836A] px-5 py-2.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm font-semibold text-[#F8F4E9] tracking-wide truncate">
            {title}
          </h2>
          {helpText && (
            <button
              type="button"
              onClick={() => setShowHelp((prev) => !prev)}
              aria-label={`Explain ${title}`}
              title="Plain-English explanation"
              className="text-[#F8F4E9]/85 hover:text-white focus-visible:outline-2 focus-visible:outline-white rounded shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="p-5 min-w-0">
        {showHelp && helpText && (
          <div className="mb-3 px-3.5 py-2.5 rounded-lg bg-[#E9DFC9]/65 border border-[#D5C8AF] text-xs text-[#343126] leading-relaxed">
            <span className="font-semibold text-[#343B27]">Plain-English Meaning: </span>
            {helpText}
          </div>
        )}
        {subtitle && <p className="text-xs text-[#827968] mb-3">{subtitle}</p>}
        {children}
      </div>
    </section>
  );
};

interface KpiCardProps {
  label: string;
  value: string;
  detail: string;
  helpText?: string;
  deltaPct?: number | null;
  deltaLabel?: string;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  detail,
  helpText,
  deltaPct,
  deltaLabel,
}) => {
  const [showTip, setShowTip] = useState(false);
  const hasDelta = deltaPct !== undefined && deltaPct !== null && Number.isFinite(deltaPct);
  const isPositive = (deltaPct ?? 0) >= 0;

  return (
    <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-xl overflow-hidden flex flex-col">
      <div className="bg-[#78836A] px-4 py-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#F8F4E9] tracking-wide truncate">
          {label}
        </span>
        {helpText && (
          <button
            type="button"
            onClick={() => setShowTip((prev) => !prev)}
            aria-label={`What ${label} means`}
            title={helpText}
            className="text-[#F8F4E9]/85 hover:text-white shrink-0"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="px-4 py-3.5 flex-1 flex flex-col justify-between">
        <div>
          <div className="font-heading text-2xl font-bold text-[#343126] tabular-nums">
            {value}
          </div>
          {hasDelta && (
            <div
              className={`mt-1 flex items-center gap-1 text-xs font-semibold tabular-nums ${
                isPositive ? 'text-[#343B27]' : 'text-[#76543B]'
              }`}
            >
              {isPositive ? (
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {isPositive ? '+' : ''}
                {deltaPct!.toFixed(1)}%
              </span>
              {deltaLabel && (
                <span className="font-normal text-[#827968] truncate">{deltaLabel}</span>
              )}
            </div>
          )}
        </div>

        <div className="text-xs text-[#827968] mt-1.5 leading-snug">{detail}</div>

        {showTip && helpText && (
          <div className="mt-2 pt-2 border-t border-[#D5C8AF] text-[11px] text-[#343126] leading-relaxed">
            {helpText}
          </div>
        )}
      </div>
    </div>
  );
};
