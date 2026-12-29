import React, { useMemo, useState } from 'react';
import { Trash2, UploadCloud } from 'lucide-react';
import {
  CanonicalField,
  ComputedDatasetAnalytics,
  CurrencyStatus,
  DatasetRecord,
  FIELD_LABELS,
  OPTIONAL_FIELDS,
  REQUIRED_FIELDS,
  SUPPORTED_CURRENCIES,
  SYNTHETIC_DEMO_NOTICE,
  cleanDatasetRows,
  createDemoDataset,
  createIndianDemoDataset,
  detectColumns,
  formatMoney,
  getCurrencySymbolForCode,
  inspectCurrency,
  parseCsvFull,
} from '../data/universalEngine';
import { PredictiveAnalyticsResult } from '../data/sampleData';
import { DiagnosticReportPanel } from '../components/DiagnosticReportPanel';
import { HorizontalBarList } from '../components/OliveCharts';
import { KpiCard, PreviewCard } from '../components/PreviewCard';

interface DataManagementProps {
  datasets: DatasetRecord[];
  activeDataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  predictive: PredictiveAnalyticsResult;
  onSelectDataset: (id: string) => void;
  onSaveUploadedDataset: (dataset: DatasetRecord) => void;
  onDeleteDataset: (id: string) => void;
}

interface PendingUpload {
  filename: string;
  headers: string[];
  rawRows: Record<string, string>[];
  mapping: Record<CanonicalField, string | null>;
  currencyCode: string | null;
  currencySymbol: string;
  currencyStatus: CurrencyStatus;
  currencyCounts: Record<string, number>;
}

export const DataManagement: React.FC<DataManagementProps> = ({
  datasets,
  activeDataset,
  analytics,
  predictive,
  onSelectDataset,
  onSaveUploadedDataset,
  onDeleteDataset,
}) => {
  const [pending, setPending] = useState<PendingUpload | null>(null);
  const [customCurCode, setCustomCurCode] = useState<string>('');
  const [customCurSymbol, setCustomCurSymbol] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [lastUploadedName, setLastUploadedName] = useState<string | null>(null);

  const handleLoadPreset = (kind: 'indian' | 'uk') => {
    setErrorMsg(null);
    const targetId = kind === 'indian' ? 'indian-demo-dataset' : 'demo-dataset';
    const existing = datasets.find((d) => d.id === targetId);
    if (existing) {
      onSelectDataset(existing.id);
      setStatusMsg(`Activated "${existing.filename}".`);
      return;
    }
    const preset = kind === 'indian' ? createIndianDemoDataset() : createDemoDataset();
    onSaveUploadedDataset(preset);
    setStatusMsg(`Loaded and activated "${preset.filename}".`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const maxBytes = 50 * 1024 * 1024;
    if (file.size === 0) {
      setErrorMsg(`Uploaded file "${file.name}" is empty (0 bytes).`);
      e.target.value = '';
      return;
    }
    if (file.size > maxBytes) {
      setErrorMsg(`File "${file.name}" exceeds the 50 MB browser processing limit.`);
      e.target.value = '';
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const allowedExts = new Set(['csv', 'tsv', 'txt', 'xlsx', 'xls']);
    if (!allowedExts.has(ext)) {
      setErrorMsg(`Unsupported file format ".${ext || 'unknown'}". Upload a .csv, .tsv, .txt, .xlsx, or .xls file.`);
      e.target.value = '';
      return;
    }

    if (ext === 'xlsx' || ext === 'xls') {
      const reader = new FileReader();
      reader.onerror = () => {
        setErrorMsg(`Unable to read Excel file "${file.name}".`);
      };
      reader.onload = async () => {
        try {
          const XLSX = await import('@e965/xlsx');
          const buf = reader.result as ArrayBuffer;
          const wb = XLSX.read(buf, { type: 'array', cellDates: true });
          const sheetName = wb.SheetNames[0];
          if (!sheetName) {
            setErrorMsg(`No readable sheets found in Excel workbook "${file.name}".`);
            return;
          }
          const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
            defval: '',
            raw: false,
            dateNF: 'yyyy-mm-dd',
          });
          if (rawJson.length === 0) {
            setErrorMsg(`Sheet "${sheetName}" in "${file.name}" is empty.`);
            return;
          }
          const headerSet = new Set<string>();
          rawJson.slice(0, 50).forEach((r) => {
            Object.keys(r).forEach((k) => {
              const cleaned = k.trim();
              if (cleaned) headerSet.add(cleaned);
            });
          });
          const headers = Array.from(headerSet);
          if (headers.length === 0) {
            setErrorMsg(`No usable column headers found in sheet "${sheetName}".`);
            return;
          }
          const rows = rawJson.map((r) => {
            const normalized: Record<string, string> = {};
            for (const h of headers) {
              const val = r[h];
              if (val instanceof Date && !Number.isNaN(val.getTime())) {
                normalized[h] = val.toISOString().slice(0, 10);
              } else {
                normalized[h] = val === null || val === undefined ? '' : String(val).trim();
              }
            }
            return normalized;
          });
          const detected = detectColumns(headers);
          const curInfo = inspectCurrency(rows, detected.Currency);
          setPending({
            filename: file.name,
            headers,
            rawRows: rows,
            mapping: detected,
            currencyCode: curInfo.code,
            currencySymbol: curInfo.symbol,
            currencyStatus: curInfo.status,
            currencyCounts: curInfo.counts,
          });
          setStatusMsg(
            `Parsed Excel sheet "${sheetName}" (${rows.length.toLocaleString()} rows, ${headers.length} columns) from "${file.name}". Verify mapping below and click Clean & Activate Dataset.`
          );
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : `Failed to parse Excel workbook "${file.name}".`
          );
        }
      };
      reader.readAsArrayBuffer(file);
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setErrorMsg(`Unable to read text file "${file.name}".`);
    };
    reader.onload = () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const parsed = parseCsvFull(text);
        if (parsed.headers.length === 0 || parsed.rows.length === 0) {
          setErrorMsg(`Could not parse any rows or headers from "${file.name}".`);
          return;
        }
        const detected = detectColumns(parsed.headers);
        const curInfo = inspectCurrency(parsed.rows, detected.Currency);
        setPending({
          filename: file.name,
          headers: parsed.headers,
          rawRows: parsed.rows,
          mapping: detected,
          currencyCode: curInfo.code,
          currencySymbol: curInfo.symbol,
          currencyStatus: curInfo.status,
          currencyCounts: curInfo.counts,
        });
        setStatusMsg(
          `Parsed ${parsed.rows.length.toLocaleString()} rows and ${parsed.headers.length} columns from "${file.name}". Verify mapping below and click Clean & Activate Dataset.`
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : `Failed to parse "${file.name}".`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const updatePendingMapping = (field: CanonicalField, sourceCol: string | null) => {
    if (!pending) return;
    const nextMapping = { ...pending.mapping, [field]: sourceCol };
    let curState = {
      currencyCode: pending.currencyCode,
      currencySymbol: pending.currencySymbol,
      currencyStatus: pending.currencyStatus,
      currencyCounts: pending.currencyCounts,
    };
    if (field === 'Currency') {
      const probed = inspectCurrency(pending.rawRows, sourceCol);
      curState = {
        currencyCode: probed.code,
        currencySymbol: probed.symbol,
        currencyStatus: probed.status,
        currencyCounts: probed.counts,
      };
    }
    setPending({ ...pending, mapping: nextMapping, ...curState });
  };

  const missingRequired = useMemo(() => {
    if (!pending) return [];
    return REQUIRED_FIELDS.filter(
      (f) => !pending.mapping[f] && !(f === 'UnitPrice' && pending.mapping.TotalAmount)
    );
  }, [pending]);

  const hasDuplicateMapping = useMemo(() => {
    if (!pending) return false;
    const chosen = Object.values(pending.mapping).filter(Boolean) as string[];
    return new Set(chosen).size !== chosen.length;
  }, [pending]);

  const handleActivatePending = () => {
    if (!pending) return;
    setErrorMsg(null);
    try {
      const { cleanedRows, qualitySummary } = cleanDatasetRows(pending.rawRows, pending.mapping);
      const id = `ds_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const record: DatasetRecord = {
        id,
        filename: pending.filename,
        uploadedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
        isDemo: false,
        rawHeaders: pending.headers,
        rawRows: pending.rawRows,
        columnMapping: pending.mapping,
        sourceCurrencyCode:
          pending.currencyStatus === 'detected_single' || pending.currencyStatus === 'user_selected'
            ? pending.currencyCode
            : null,
        currencyCode: pending.currencyCode,
        currencySymbol: pending.currencySymbol,
        currencyStatus: pending.currencyStatus,
        currencyCounts: pending.currencyCounts,
        processingStatus: 'rfm_computed',
        cleanedRows,
        qualitySummary,
      };
      onSaveUploadedDataset(record);
      setLastUploadedName(record.filename);
      setPending(null);
      setStatusMsg(
        `Activated "${record.filename}" (${record.qualitySummary.cleanRows.toLocaleString()} cleaned rows across ${record.qualitySummary.uniqueCustomers.toLocaleString()} customers). All modules and the AI Dataset Diagnostic Report now reflect this dataset.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cleaning failed.');
    }
  };

  const activeQuality = activeDataset.qualitySummary;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold text-[#343126]">Data Management</h1>
        <p className="text-sm text-[#827968] mt-1">
          Upload retail CSV datasets from any company, verify auto-detected schemas &amp; currency, or load the Synthetic Indian Retail Demo (INR).
        </p>
      </div>

      {/* Saved Datasets Registry */}
      <PreviewCard
        title="Saved & Isolated Datasets"
        subtitle="Switch between uploaded datasets and built-in demonstration samples without mixing customers, revenue, or RFM scores."
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleLoadPreset('indian')}
              className="px-2.5 py-1 rounded bg-[#343B27] text-[#F8F4E9] hover:bg-[#4E563C] text-[11px] font-medium whitespace-nowrap"
            >
              Indian Retail Demo (INR)
            </button>
            <button
              type="button"
              onClick={() => handleLoadPreset('uk')}
              className="px-2.5 py-1 rounded bg-[#4E563C] text-[#F8F4E9] hover:bg-[#343B27] text-[11px] font-medium whitespace-nowrap"
            >
              Legacy UK Sample
            </button>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#D5C8AF] text-[#827968]">
                <th className="text-left py-2 pr-3 font-semibold">Origin</th>
                <th className="text-left py-2 pr-3 font-semibold">Dataset Name</th>
                <th className="text-left py-2 pr-3 font-semibold">Dataset ID</th>
                <th className="text-right py-2 px-2 font-semibold">Records</th>
                <th className="text-left py-2 px-2 font-semibold">Currency</th>
                <th className="text-left py-2 px-2 font-semibold">Status</th>
                <th className="text-right py-2 pl-2 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5C8AF]/60">
              {datasets.map((ds) => {
                const isActive = ds.id === activeDataset.id;
                return (
                  <tr key={ds.id} className={isActive ? 'bg-[#E9DFC9]/70' : 'hover:bg-[#E9DFC9]/35'}>
                    <td className="py-2 pr-3 font-semibold text-[#76543B] whitespace-nowrap">
                      {ds.isSyntheticDemo ? 'SYNTHETIC DEMO' : ds.isDemo ? 'DEMO DATA' : 'USER-UPLOADED'}
                    </td>
                    <td className="py-2 pr-3 font-medium text-[#343126]">{ds.filename}</td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-[#827968]">{ds.id}</td>
                    <td className="py-2 px-2 text-right tabular-nums">
                      {ds.qualitySummary.cleanRows.toLocaleString()}
                    </td>
                    <td className="py-2 px-2">{ds.currencyCode ?? 'Unset'}</td>
                    <td className="py-2 px-2 text-[#827968]">{ds.processingStatus}</td>
                    <td className="py-2 pl-2 text-right whitespace-nowrap">
                      {isActive ? (
                        <span className="text-[11px] font-semibold text-[#343B27]">Active</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectDataset(ds.id)}
                          className="px-2.5 py-1 rounded bg-[#343B27] text-[#F8F4E9] hover:bg-[#4E563C] text-[11px] mr-1.5"
                        >
                          Activate
                        </button>
                      )}
                      {!ds.isDemo && (
                        <button
                          type="button"
                          onClick={() => onDeleteDataset(ds.id)}
                          aria-label={`Delete ${ds.filename}`}
                          className="p-1 text-[#827968] hover:text-[#76543B] align-middle"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {activeDataset.isSyntheticDemo && (
          <div className="mt-3 text-xs text-[#76543B] bg-[#E9DFC9]/50 border border-[#D5C8AF] rounded px-3 py-2">
            {SYNTHETIC_DEMO_NOTICE} · Generated across 180 synthetic retail customers and 14 months in INR (₹) so RFM, Predictive ML, Cohorts, Category, Payment, and AI BI run on real row-level transactions.
          </div>
        )}
      </PreviewCard>

      {/* Upload Dropzone */}
      <PreviewCard
        title="Upload Retail Transaction Dataset"
        subtitle="Auto-detects DMart, Reliance, Amazon, Flipkart, Shopify, POS, or custom CSV schemas."
      >
        <div className="border-2 border-dashed border-[#D5C8AF] rounded-xl p-6 text-center bg-[#E9DFC9]/30">
          <UploadCloud className="w-8 h-8 text-[#A58A5A] mx-auto mb-2" />
          <div className="text-sm font-medium text-[#343126]">
            Select any retail transaction CSV, TSV, or Excel (.xlsx / .xls) file to analyze
          </div>
          <p className="text-xs text-[#827968] mt-1 mb-4">
            Auto-generates the 7-part AI Dataset Diagnostic Report upon activation. Supports comma, semicolon, tab, pipe CSVs and native Excel workbooks.
          </p>
          <label className="inline-block cursor-pointer px-4 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors">
            Choose CSV or Excel Dataset
            <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        {errorMsg && (
          <div className="mt-3 text-xs text-[#76543B] bg-[#E9DFC9]/70 border border-[#76543B]/40 rounded px-3 py-2">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="mt-3 text-xs text-[#343B27] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded px-3 py-2">
            {statusMsg}
          </div>
        )}
      </PreviewCard>

      {/* Column Mapping & Currency Configuration for Pending Upload */}
      {pending && (
        <PreviewCard
          title={`Column Mapping & Currency — ${pending.filename}`}
          subtitle={`${pending.rawRows.length.toLocaleString()} raw rows detected. Verify required fields, optional retail dimensions (Category, City, State, PaymentMethod, Discount), and currency.`}
        >
          <div className="space-y-5">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#343126] mb-2">
                Required Fields (All 5 Required)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {REQUIRED_FIELDS.map((field) => {
                  const isMissing = !pending.mapping[field] && !(field === 'UnitPrice' && pending.mapping.TotalAmount);
                  return (
                    <div key={field}>
                      <label className="block text-xs font-medium text-[#343126] mb-1">
                        {FIELD_LABELS[field]}
                      </label>
                      <select
                        value={pending.mapping[field] ?? ''}
                        onChange={(e) => updatePendingMapping(field, e.target.value || null)}
                        className={`w-full rounded-lg px-2.5 py-2 text-xs text-[#343126] border ${
                          isMissing
                            ? 'bg-[#E9DFC9] border-[#76543B]'
                            : 'bg-[#E9DFC9]/40 border-[#D5C8AF]'
                        }`}
                      >
                        <option value="">-- Select column --</option>
                        {pending.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#827968] mb-2">
                Optional Fields (SKU, Product, Category, City/State/Country, Payment, Discount, Currency)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {OPTIONAL_FIELDS.map((field) => (
                  <div key={field}>
                    <label className="block text-xs font-medium text-[#827968] mb-1">
                      {FIELD_LABELS[field]}
                    </label>
                    <select
                      value={pending.mapping[field] ?? ''}
                      onChange={(e) => updatePendingMapping(field, e.target.value || null)}
                      className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs text-[#343126]"
                    >
                      <option value="">Not mapped</option>
                      {pending.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {missingRequired.length > 0 && (
              <div className="text-xs text-[#76543B] bg-[#E9DFC9]/70 border border-[#76543B]/40 rounded px-3 py-2">
                Missing required mappings: {missingRequired.map((f) => FIELD_LABELS[f]).join(', ')}. Map every required column above to compute RFM and financial metrics accurately.
              </div>
            )}
            {hasDuplicateMapping && (
              <div className="text-xs text-[#76543B] bg-[#E9DFC9]/70 border border-[#76543B]/40 rounded px-3 py-2">
                Each mapped field must point to a distinct column in your file.
              </div>
            )}

            {/* Currency Selection */}
            <div className="pt-3 border-t border-[#D5C8AF]/70 space-y-2">
              <div className="text-xs font-semibold text-[#343126]">Currency Configuration</div>
              {pending.currencyStatus === 'detected_single' ? (
                <div className="text-xs text-[#343B27]">
                  Auto-detected single currency from mapped column:{' '}
                  <span className="font-semibold">
                    {pending.currencyCode} ({pending.currencySymbol.trim()})
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-[#827968] mb-1">
                      {pending.currencyStatus === 'mixed_currency'
                        ? 'Multiple currencies found — select reporting currency'
                        : 'Select dataset currency (not assumed automatically)'}
                    </label>
                    <select
                      value={
                        pending.currencyCode && SUPPORTED_CURRENCIES.some((c) => c.code === pending.currencyCode)
                          ? pending.currencyCode
                          : pending.currencyCode
                          ? 'OTHER'
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) {
                          setPending({ ...pending, currencyCode: null, currencySymbol: '', currencyStatus: 'unset' });
                        } else if (val === 'OTHER') {
                          const code = customCurCode.trim().toUpperCase() || 'CUR';
                          setPending({
                            ...pending,
                            currencyCode: code,
                            currencySymbol: customCurSymbol.trim() || `${code} `,
                            currencyStatus: 'user_selected',
                          });
                        } else {
                          setPending({
                            ...pending,
                            currencyCode: val,
                            currencySymbol: getCurrencySymbolForCode(val),
                            currencyStatus: 'user_selected',
                          });
                        }
                      }}
                      className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs text-[#343126]"
                    >
                      <option value="">Select currency later...</option>
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                      <option value="OTHER">Other (Custom)</option>
                    </select>
                  </div>

                  {pending.currencyCode && !SUPPORTED_CURRENCIES.some((c) => c.code === pending.currencyCode) && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={customCurCode}
                        onChange={(e) => {
                          const code = e.target.value.toUpperCase();
                          setCustomCurCode(code);
                          setPending({
                            ...pending,
                            currencyCode: code || 'CUR',
                            currencySymbol: customCurSymbol || `${code} `,
                            currencyStatus: 'user_selected',
                          });
                        }}
                        placeholder="Code (e.g. CHF)"
                        className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={customCurSymbol}
                        onChange={(e) => {
                          setCustomCurSymbol(e.target.value);
                          setPending({
                            ...pending,
                            currencySymbol: e.target.value || `${pending.currencyCode} `,
                            currencyStatus: 'user_selected',
                          });
                        }}
                        placeholder="Symbol"
                        className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={missingRequired.length > 0 || hasDuplicateMapping}
                onClick={handleActivatePending}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#343B27] hover:bg-[#4E563C] disabled:opacity-40 text-[#F8F4E9] transition-colors"
              >
                Clean &amp; Activate Dataset
              </button>
            </div>
          </div>
        </PreviewCard>
      )}

      {/* Active Dataset Quality Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Source Rows"
          value={activeQuality.sourceRows.toLocaleString()}
          detail={`${activeDataset.isDemo ? 'Demo' : 'Uploaded'} file`}
        />
        <KpiCard
          label="Cleaned Rows"
          value={activeQuality.cleanRows.toLocaleString()}
          detail={`${activeQuality.retentionPct}% retained`}
        />
        <KpiCard
          label="Duplicates Removed"
          value={activeQuality.duplicatesRemoved.toLocaleString()}
          detail="Exact duplicate lines"
        />
        <KpiCard
          label="Returns & Cancellations"
          value={(activeQuality.returnRows + activeQuality.cancelledInvoiceRows).toLocaleString()}
          detail={`${activeQuality.returnRows.toLocaleString()} returns · ${activeQuality.cancelledInvoiceRows.toLocaleString()} C-invoices`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <PreviewCard
          title="Active Dataset Quality Breakdown"
          subtitle={`${activeDataset.filename} · ${activeQuality.dateMin} to ${activeQuality.dateMax}`}
        >
          <HorizontalBarList
            items={activeQuality.breakdown.map((b, idx) => ({
              label: b.label,
              value: b.count,
              formatted: b.count.toLocaleString(),
              color: idx === 0 ? '#343B27' : '#A58A5A',
            }))}
          />
        </PreviewCard>

        <PreviewCard
          title="Active Column Mapping"
          subtitle="Verified schema binding used across all 8 analytics modules."
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {[...REQUIRED_FIELDS, ...OPTIONAL_FIELDS].map((field) => (
              <div
                key={field}
                className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg px-2.5 py-2 flex items-center justify-between gap-2"
              >
                <span className="text-[#827968] truncate">{FIELD_LABELS[field]}</span>
                <span className="font-medium text-[#343126] truncate">
                  {activeDataset.columnMapping[field] ?? '—'}
                </span>
              </div>
            ))}
          </div>
        </PreviewCard>
      </div>

      {/* Automatic 7-Section AI Dataset Diagnostic Report (Parts A-G) */}
      <DiagnosticReportPanel
        dataset={activeDataset}
        analytics={analytics}
        predictive={predictive}
        justUploadedFilename={lastUploadedName}
      />

      {activeDataset.cleanedRows.length > 0 && (
        <PreviewCard
          title="Cleaned Transactions Preview (Top 10)"
          subtitle={`Normalized transaction records from ${activeDataset.filename}`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#D5C8AF] text-[#827968]">
                  <th className="text-left py-2 pr-2 font-semibold">CustomerID</th>
                  <th className="text-left py-2 pr-2 font-semibold">InvoiceNo</th>
                  <th className="text-left py-2 pr-2 font-semibold">Date</th>
                  <th className="text-left py-2 pr-2 font-semibold">SKU / Item</th>
                  <th className="text-left py-2 pr-2 font-semibold">Category</th>
                  <th className="text-right py-2 px-2 font-semibold">Qty</th>
                  <th className="text-right py-2 px-2 font-semibold">Original Amount</th>
                  <th className="text-left py-2 px-2 font-semibold">Source Cur</th>
                  <th className="text-left py-2 px-2 font-semibold">Payment</th>
                  <th className="text-left py-2 pl-2 font-semibold">Location</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5C8AF]/60">
                {activeDataset.cleanedRows.slice(0, 10).map((row, idx) => {
                  const origAmt = row.originalLineTotal ?? row.lineTotal;
                  const origCur = row.originalCurrency ?? row.currency ?? activeDataset.sourceCurrencyCode ?? activeDataset.currencyCode;
                  const origSym = getCurrencySymbolForCode(origCur);
                  return (
                    <tr key={`${row.invoiceNo}-${row.stockCode}-${idx}`} className="hover:bg-[#E9DFC9]/40">
                      <td className="py-2 pr-2 tabular-nums font-medium">{row.customerId}</td>
                      <td className="py-2 pr-2 tabular-nums">{row.invoiceNo}</td>
                      <td className="py-2 pr-2 tabular-nums text-[#827968]">{row.invoiceDate}</td>
                      <td className="py-2 pr-2 truncate max-w-[160px]">
                        {row.stockCode !== 'UNSPECIFIED' ? `${row.stockCode} · ${row.description}` : row.description}
                      </td>
                      <td className="py-2 pr-2 text-[#827968]">{row.category}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{row.quantity}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-medium">
                        {formatMoney(origAmt, origSym, 2, origCur)}
                      </td>
                      <td className="py-2 px-2 text-[#827968]">{origCur ?? 'Unset'}</td>
                      <td className="py-2 px-2 text-[#827968]">{row.paymentMethod}</td>
                      <td className="py-2 pl-2 text-[#827968]">{row.location}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </PreviewCard>
      )}
    </div>
  );
};
