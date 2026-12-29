import React, { useState } from 'react';
import { SEGMENT_DEFINITIONS, ScoringMethod } from '../data/sampleData';
import {
  DOCUMENTED_FX_TABLE,
  FX_REFERENCE_DATE,
  FX_SOURCE_NOTE,
} from '../data/currencyEngine';
import {
  DatasetRecord,
  SUPPORTED_CURRENCIES,
  getCurrencySymbolForCode,
} from '../data/universalEngine';
import { PreviewCard } from '../components/PreviewCard';

import { downloadTextFile } from '../data/sampleData';

interface SnapshotExportEntry {
  id: string;
  filename: string;
  createdAt: string;
  sizeLabel: string;
}

interface SettingsPageProps {
  dataset: DatasetRecord;
  datasets: DatasetRecord[];
  onSelectDataset: (id: string) => void;
  onConfirmCurrency: (
    datasetId: string,
    code: string,
    symbol: string,
    customFxRates?: Record<string, number>
  ) => void;
  embedded?: boolean;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  dataset,
  datasets,
  onSelectDataset,
  onConfirmCurrency,
  embedded = false,
}) => {
  const [defaultRefDate, setDefaultRefDate] = useState<string>(
    () => dataset.qualitySummary.dateMax || '2026-02-26'
  );
  const [defaultScoring, setDefaultScoring] = useState<ScoringMethod>('percentile');
  const [defaultK, setDefaultK] = useState<number>(5);
  const [selectedCurrency, setSelectedCurrency] = useState<string>(
    () =>
      dataset.currencyCode && SUPPORTED_CURRENCIES.some((c) => c.code === dataset.currencyCode)
        ? dataset.currencyCode
        : dataset.currencyCode
        ? 'OTHER'
        : 'INR'
  );
  const [customCode, setCustomCode] = useState<string>(
    () =>
      dataset.currencyCode && !SUPPORTED_CURRENCIES.some((c) => c.code === dataset.currencyCode)
        ? dataset.currencyCode
        : ''
  );
  const [customSymbol, setCustomSymbol] = useState<string>(
    () =>
      dataset.currencyCode && !SUPPORTED_CURRENCIES.some((c) => c.code === dataset.currencyCode)
        ? dataset.currencySymbol
        : ''
  );
  const [fxFrom, setFxFrom] = useState<string>(() => dataset.sourceCurrencyCode ?? 'USD');
  const [fxTo, setFxTo] = useState<string>(() => dataset.currencyCode ?? 'INR');
  const [fxRateInput, setFxRateInput] = useState<string>(() => {
    const existing = dataset.customFxRates?.[`${dataset.sourceCurrencyCode ?? 'USD'}->${dataset.currencyCode ?? 'INR'}`];
    return existing ? String(existing) : '';
  });
  const [customFxRates, setCustomFxRates] = useState<Record<string, number>>(
    () => dataset.customFxRates ?? {}
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [backups, setBackups] = useState<SnapshotExportEntry[]>([
    {
      id: 'snap-initial',
      filename: `customer360_${dataset.id.slice(0, 12)}_manifest.json`,
      createdAt: dataset.uploadedAt,
      sizeLabel: `${dataset.qualitySummary.cleanRows.toLocaleString()} rows`,
    },
  ]);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    let updatedCurLabel = dataset.currencyCode ?? 'Unset';
    const nextRates = { ...customFxRates };
    const parsedOverride = Number(fxRateInput);
    if (fxFrom.trim() && fxTo.trim() && Number.isFinite(parsedOverride) && parsedOverride > 0) {
      nextRates[`${fxFrom.trim().toUpperCase()}->${fxTo.trim().toUpperCase()}`] = parsedOverride;
      setCustomFxRates(nextRates);
    }

    if (selectedCurrency === 'OTHER') {
      const code = customCode.trim().toUpperCase();
      if (code) {
        const sym = customSymbol.trim() || `${code} `;
        onConfirmCurrency(dataset.id, code, sym, nextRates);
        updatedCurLabel = `${code} (${sym.trim()})`;
      }
    } else if (selectedCurrency) {
      const sym = getCurrencySymbolForCode(selectedCurrency);
      onConfirmCurrency(dataset.id, selectedCurrency, sym, nextRates);
      updatedCurLabel = `${selectedCurrency} (${sym.trim()})`;
    }
    setSavedNotice(
      `Updated "${dataset.filename}": Display Currency ${updatedCurLabel}, Reference Date ${defaultRefDate}, Scoring "${defaultScoring}", Default k=${defaultK}.`
    );
  };

  const handleClearFxOverride = (pairKey: string) => {
    const nextRates = { ...customFxRates };
    delete nextRates[pairKey];
    setCustomFxRates(nextRates);
    const activeCode = dataset.currencyCode ?? selectedCurrency;
    const activeSym =
      activeCode === 'OTHER'
        ? customSymbol.trim() || `${customCode.trim().toUpperCase()} `
        : getCurrencySymbolForCode(activeCode);
    if (activeCode) {
      onConfirmCurrency(dataset.id, activeCode, activeSym, nextRates);
    }
  };

  const handleExportMetadataSnapshot = () => {
    const now = new Date();
    const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 12);
    const filename = `customer360_snapshot_${stamp}.json`;
    const manifest = JSON.stringify(
      {
        exportedAt: now.toISOString(),
        activeDataset: {
          id: dataset.id,
          filename: dataset.filename,
          currencyCode: dataset.currencyCode,
          currencyStatus: dataset.currencyStatus,
          customFxRates: dataset.customFxRates ?? {},
          qualitySummary: dataset.qualitySummary,
        },
        preferences: {
          defaultRefDate,
          defaultScoring,
          defaultK,
        },
        isolatedDatasetsCount: datasets.length,
      },
      null,
      2
    );
    downloadTextFile(filename, manifest, 'application/json;charset=utf-8;');
    const entry: SnapshotExportEntry = {
      id: `snap-${Date.now()}`,
      filename,
      createdAt: `${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
      sizeLabel: `${(manifest.length / 1024).toFixed(1)} KB`,
    };
    setBackups((prev) => [entry, ...prev]);
    setSavedNotice(`Exported configuration & dataset manifest snapshot (${filename}).`);
  };

  return (
    <div className="space-y-6">
      {!embedded && (
        <div>
          <h1 className="font-heading text-3xl font-bold text-[#343126]">Settings &amp; Administration</h1>
          <p className="text-sm text-[#827968] mt-1">
            {dataset.isDemo ? 'DEMO DATA' : 'USER-UPLOADED DATA'} · {dataset.filename} · Dataset currency, documented FX rates, RFM defaults, and temporary session controls.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <PreviewCard
          title="Dataset Currency, FX Override & Analysis Preferences"
          subtitle={`Original source amounts remain untouched. Reporting display currency converts via ECB / RBI reference rates (${FX_REFERENCE_DATE}) or optional custom FX override.`}
        >
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg px-3 py-2.5 text-xs space-y-1">
              <div className="font-semibold text-[#343126]">
                Original Currency: <span className="text-[#76543B]">{dataset.sourceCurrencyCode ?? (dataset.currencyStatus === 'mixed_currency' ? 'Mixed source currencies' : 'Unspecified in source')}</span>
                {' · '}
                Display Currency: <span className="text-[#343B27]">{dataset.currencyCode ?? 'Unset'}</span>
              </div>
              <div className="text-[11px] text-[#827968]">{FX_SOURCE_NOTE}</div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#827968] mb-1">Display Currency</label>
                <select
                  value={selectedCurrency}
                  onChange={(e) => setSelectedCurrency(e.target.value)}
                  className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                  <option value="OTHER">Other (Custom Currency)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#827968] mb-1">Default Reference Date</label>
                <input
                  type="date"
                  value={defaultRefDate}
                  onChange={(e) => setDefaultRefDate(e.target.value)}
                  className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                />
              </div>
            </div>

            {selectedCurrency === 'OTHER' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#827968] mb-1">Custom Currency Code</label>
                  <input
                    type="text"
                    value={customCode}
                    onChange={(e) => setCustomCode(e.target.value)}
                    placeholder="e.g. CHF"
                    maxLength={8}
                    className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#827968] mb-1">Custom Symbol</label>
                  <input
                    type="text"
                    value={customSymbol}
                    onChange={(e) => setCustomSymbol(e.target.value)}
                    placeholder="e.g. Fr."
                    maxLength={6}
                    className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                  />
                </div>
              </div>
            )}

            <div className="bg-[#E9DFC9]/30 border border-[#D5C8AF] rounded-lg p-3 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#827968]">
                Optional Custom FX Override (1 From = Rate To)
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="block text-[11px] text-[#827968] mb-1">From</label>
                  <input
                    type="text"
                    value={fxFrom}
                    onChange={(e) => setFxFrom(e.target.value.toUpperCase())}
                    maxLength={6}
                    placeholder="USD"
                    className="w-full bg-[#F8F4E9] border border-[#D5C8AF] rounded px-2.5 py-1.5 text-xs text-[#343126]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#827968] mb-1">To</label>
                  <input
                    type="text"
                    value={fxTo}
                    onChange={(e) => setFxTo(e.target.value.toUpperCase())}
                    maxLength={6}
                    placeholder="INR"
                    className="w-full bg-[#F8F4E9] border border-[#D5C8AF] rounded px-2.5 py-1.5 text-xs text-[#343126]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#827968] mb-1">Rate</label>
                  <input
                    type="number"
                    min="0"
                    step="0.0001"
                    value={fxRateInput}
                    onChange={(e) => setFxRateInput(e.target.value)}
                    placeholder="e.g. 85.20"
                    className="w-full bg-[#F8F4E9] border border-[#D5C8AF] rounded px-2.5 py-1.5 text-xs text-[#343126] tabular-nums"
                  />
                </div>
              </div>
              {Object.keys(customFxRates).length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {Object.entries(customFxRates).map(([pair, rate]) => (
                    <button
                      key={pair}
                      type="button"
                      onClick={() => handleClearFxOverride(pair)}
                      className="text-[11px] px-2.5 py-1 rounded border border-[#D5C8AF] bg-[#F8F4E9] text-[#343126] hover:bg-[#E9DFC9]"
                    >
                      {pair}: {rate} · Remove
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label className="block text-xs font-medium text-[#827968] mb-1">Default RFM Scoring Method</label>
                <select
                  value={defaultScoring}
                  onChange={(e) => setDefaultScoring(e.target.value as ScoringMethod)}
                  className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                >
                  <option value="percentile">Tie-safe percentile ranks</option>
                  <option value="quantile">Equal-frequency quintiles</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#827968] mb-1">
                  Default K-Means Clusters: <span className="font-semibold text-[#343126] tabular-nums">k = {defaultK}</span>
                </label>
                <input
                  type="range"
                  min={2}
                  max={8}
                  value={defaultK}
                  onChange={(e) => setDefaultK(Number(e.target.value))}
                  className="w-full accent-[#A58A5A]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-[#827968]">
                Dataset preferences and uploaded records stay temporary in active session memory only.
              </span>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap"
              >
                Save Dataset Settings
              </button>
            </div>

            {savedNotice && (
              <div className="text-xs text-[#343B27] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded px-3 py-2">
                {savedNotice}
              </div>
            )}
          </form>
        </PreviewCard>

        <PreviewCard
          title="Temporary Session Workspace & Privacy Policy"
          subtitle="Uploaded CSV/Excel datasets are processed in browser session memory only and cleared automatically on sign-out or tab close."
          action={
            <button
              type="button"
              onClick={handleExportMetadataSnapshot}
              className="px-2.5 py-1 text-xs font-medium rounded bg-[#343B27] text-[#F8F4E9] hover:bg-[#4E563C] transition-colors whitespace-nowrap"
            >
              Export Snapshot (.json)
            </button>
          }
        >
          <div className="grid grid-cols-3 gap-3 mb-4 text-xs bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg p-3">
            <div>
              <div className="text-[#827968]">Active Dataset</div>
              <div className="font-semibold text-[#343126] mt-0.5 truncate" title={dataset.filename}>
                {dataset.filename}
              </div>
            </div>
            <div>
              <div className="text-[#827968]">Currency Status</div>
              <div className="font-semibold text-[#343126] mt-0.5">
                {dataset.currencyCode ? `${dataset.currencyCode} (${dataset.currencyStatus})` : 'Unset'}
              </div>
            </div>
            <div>
              <div className="text-[#827968]">Saved Datasets</div>
              <div className="font-semibold text-[#343126] tabular-nums mt-0.5">
                {datasets.length} isolated
              </div>
            </div>
          </div>

          {datasets.length > 1 && (
            <div className="mb-4">
              <label className="block text-xs font-medium text-[#827968] mb-1">Switch Active Dataset</label>
              <select
                value={dataset.id}
                onChange={(e) => onSelectDataset(e.target.value)}
                className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
              >
                {datasets.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.isDemo ? '[DEMO] ' : '[UPLOAD] '}
                    {ds.filename} ({ds.currencyCode ?? 'Currency Unset'})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="overflow-x-auto mb-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#D5C8AF] text-[#827968]">
                  <th className="text-left py-2 pr-2 font-semibold">Backup Archive</th>
                  <th className="text-left py-2 pr-2 font-semibold">Timestamp</th>
                  <th className="text-right py-2 px-2 font-semibold">Size</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5C8AF]/60">
                {backups.map((b) => (
                  <tr key={b.id} className="hover:bg-[#E9DFC9]/40">
                    <td className="py-2 pr-2 font-medium text-[#343126]">{b.filename}</td>
                    <td className="py-2 pr-2 text-[#827968] tabular-nums">{b.createdAt}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{b.sizeLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="text-[11px] text-[#827968] bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded p-2.5">
            <span className="font-semibold text-[#343126]">Data-Retention Policy:</span> SQLite stores authentication records only (<code>users</code>, <code>auth_sessions</code>, <code>verification_tokens</code>, <code>otp_verifications</code>). Uploaded transactions, RFM scores, predictive outputs, and alerts are never written to permanent database storage.
          </div>
        </PreviewCard>
      </div>

      <PreviewCard
        title="11-Segment Priority Rules Reference"
        subtitle="Exact mutually exclusive evaluation sequence implemented in core/segmentation.py."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#D5C8AF] text-[#827968]">
                <th className="text-left py-2 pr-2 font-semibold">Priority</th>
                <th className="text-left py-2 pr-3 font-semibold">Segment Name</th>
                <th className="text-left py-2 pr-3 font-semibold">Score Rule</th>
                <th className="text-left py-2 font-semibold">Behavioral Characteristics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5C8AF]/60">
              {SEGMENT_DEFINITIONS.map((seg) => (
                <tr key={seg.key} className="hover:bg-[#E9DFC9]/40">
                  <td className="py-2 pr-2 tabular-nums text-[#827968]">{seg.priority}</td>
                  <td className="py-2 pr-3 font-semibold text-[#343126]">{seg.name}</td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-[#76543B]">{seg.rule}</td>
                  <td className="py-2 text-[#343126]">{seg.characteristics}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </PreviewCard>

      <PreviewCard
        title={`Documented Reference FX Table (As of ${FX_REFERENCE_DATE})`}
        subtitle="ECB / RBI indicative mid-market rates per 1.00 USD used whenever Display Currency differs from Original Currency."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#D5C8AF] text-[#827968]">
                <th className="text-left py-2 pr-3 font-semibold">Currency</th>
                <th className="text-left py-2 pr-3 font-semibold">Description</th>
                <th className="text-right py-2 px-3 font-semibold">Units per 1.00 USD</th>
                <th className="text-left py-2 pl-3 font-semibold">Reference Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5C8AF]/60">
              {Object.values(DOCUMENTED_FX_TABLE).map((fx) => (
                <tr key={fx.code} className="hover:bg-[#E9DFC9]/40">
                  <td className="py-2 pr-3 font-semibold text-[#343126]">{fx.code}</td>
                  <td className="py-2 pr-3 text-[#343126]">{fx.label}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-[#76543B]">{fx.unitsPerUsd.toFixed(4)}</td>
                  <td className="py-2 pl-3 tabular-nums text-[#827968]">{FX_REFERENCE_DATE}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </PreviewCard>
    </div>
  );
};
