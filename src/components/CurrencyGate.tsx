import React, { useState } from 'react';
import {
  DatasetRecord,
  SUPPORTED_CURRENCIES,
  getCurrencySymbolForCode,
} from '../data/universalEngine';
import { PreviewCard } from './PreviewCard';

interface CurrencyGateProps {
  dataset: DatasetRecord;
  onConfirmCurrency: (datasetId: string, code: string, symbol: string) => void;
  children: React.ReactNode;
}

export const CurrencyGate: React.FC<CurrencyGateProps> = ({
  dataset,
  onConfirmCurrency,
  children,
}) => {
  const [selectedCode, setSelectedCode] = useState<string>('INR');
  const [customCode, setCustomCode] = useState<string>('');
  const [customSymbol, setCustomSymbol] = useState<string>('');

  const isConfirmed =
    Boolean(dataset.currencyCode) &&
    (dataset.currencyStatus === 'detected_single' ||
      dataset.currencyStatus === 'user_selected');

  if (isConfirmed) {
    return <>{children}</>;
  }

  const mixedEntries = Object.entries(dataset.currencyCounts);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCode === 'OTHER') {
      const code = customCode.trim().toUpperCase();
      if (!code) return;
      onConfirmCurrency(dataset.id, code, customSymbol.trim() || `${code} `);
    } else {
      onConfirmCurrency(
        dataset.id,
        selectedCode,
        getCurrencySymbolForCode(selectedCode)
      );
    }
  };

  return (
    <PreviewCard
      title="Currency Selection Required"
      subtitle={`Dataset "${dataset.filename}" requires an explicit reporting currency before displaying financial KPIs, charts, or exports.`}
    >
      <div className="space-y-4">
        {dataset.currencyStatus === 'mixed_currency' && mixedEntries.length > 0 ? (
          <div className="text-xs text-[#76543B] bg-[#E9DFC9]/70 border border-[#D5C8AF] rounded-lg px-3.5 py-2.5 leading-relaxed">
            Multiple currencies detected in this file:{' '}
            {mixedEntries.map(([code, count]) => `${code} (${count.toLocaleString()} rows)`).join(', ')}.
            Select a reporting display currency below — Customer360 AI will normalize amounts using documented FX rates while keeping all original transaction values untouched.
          </div>
        ) : (
          <div className="text-xs text-[#827968] bg-[#E9DFC9]/50 border border-[#D5C8AF] rounded-lg px-3.5 py-2.5 leading-relaxed">
            No currency column was detected in this dataset. Customer360 never assumes INR, GBP, or USD solely from customer country. Select the currency of these records below.
          </div>
        )}

        <form onSubmit={handleConfirm} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-[#827968] mb-1">
              Select Currency
            </label>
            <select
              value={selectedCode}
              onChange={(e) => setSelectedCode(e.target.value)}
              className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
              <option value="OTHER">Other Currency</option>
            </select>
          </div>

          {selectedCode === 'OTHER' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#827968] mb-1">
                  Code
                </label>
                <input
                  type="text"
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value)}
                  placeholder="CHF"
                  maxLength={8}
                  className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#827968] mb-1">
                  Symbol
                </label>
                <input
                  type="text"
                  value={customSymbol}
                  onChange={(e) => setCustomSymbol(e.target.value)}
                  placeholder="Fr."
                  maxLength={6}
                  className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                />
              </div>
            </div>
          )}

          <div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap"
            >
              Confirm Currency for Dataset
            </button>
          </div>
        </form>
      </div>
    </PreviewCard>
  );
};
