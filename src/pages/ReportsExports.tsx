import React, { useMemo, useState } from 'react';
import {
  buildAiExecutiveReportData,
  downloadReportPdf,
  downloadWorkbookXlsx,
  exportDataQualityPdf,
  exportExecutiveSummaryPdf,
  exportIntelligenceReportPdf,
} from '../data/reportExportEngine';
import { buildDatasetDiagnosticReport } from '../data/diagnosticEngine';
import {
  buildAutomatedActionMatrix,
  computeProductRecommendationsAndBasket,
  computeSeasonalSalesForecast,
} from '../data/advancedAnalyticsEngine';
import { PredictiveAnalyticsResult, downloadCsv, downloadTextFile } from '../data/sampleData';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  buildPowerBiExportFiles,
} from '../data/universalEngine';
import { CurrencyGate } from '../components/CurrencyGate';
import { PreviewCard } from '../components/PreviewCard';
import { SettingsPage } from './SettingsPage';

type ReportType =
  | 'ai-executive'
  | 'rfm'
  | 'segmentation'
  | 'sales'
  | 'retention'
  | 'high-value'
  | 'predictive-churn';

type ReportsTab = 'reports' | 'powerbi' | 'settings';

const REPORT_METADATA: Record<
  ReportType,
  { title: string; slug: string; pythonSheets: string; description: string }
> = {
  'ai-executive': {
    title: 'AI Executive Report',
    slug: 'ai_executive_report',
    pythonSheets: '1_Executive_Summary, 2_AI_Analyst_9_Areas, 3_11_Segment_Analysis, 4_Products_Regions, 5_Product_Demand_Forecast',
    description: 'Complete 7-section executive brief combining KPIs, FX provenance, 9-area AI Business Analyst findings, 11 segments, churn risk, demand outlook, and recommended actions.',
  },
  rfm: {
    title: 'Customer RFM Report',
    slug: 'customer_rfm_report',
    pythonSheets: 'Executive Summary, Customer RFM, Insights',
    description: 'Customer-level Recency, Frequency, Monetary metrics with 1–5 dimension scores and 11-segment labels.',
  },
  segmentation: {
    title: 'Customer Segmentation Report',
    slug: 'customer_segmentation_report',
    pythonSheets: 'Segment Overview, Segment Playbooks, Filtered Customers',
    description: 'Full 11-segment priority summary with average R/F/M scores, revenue share, and marketing actions.',
  },
  sales: {
    title: 'Sales Analytics Report',
    slug: 'sales_analytics_report',
    pythonSheets: 'Monthly Sales, Location Breakdown, Top Products',
    description: 'Monthly net revenue, invoice volume, MoM growth, and location-filtered totals.',
  },
  retention: {
    title: 'Customer Retention Report',
    slug: 'customer_retention_report',
    pythonSheets: 'Cohort Matrix, Churn Watchlist, Cadence Summary',
    description: 'Monthly cohort retention rates (M+0 through M+6) alongside cohort buyer sizes.',
  },
  'high-value': {
    title: 'High-Value Customer Report',
    slug: 'high_value_customer_report',
    pythonSheets: 'Champions & VIPs, Estimated 12M CLV, Top Affinity SKUs',
    description: 'Top revenue-generating accounts ranked by net spend with estimated future CLV and churn status.',
  },
  'predictive-churn': {
    title: 'Predictive Churn Report',
    slug: 'predictive_churn_report',
    pythonSheets: 'Model Evaluation, Churn Probabilities, Next-Purchase Timing',
    description: 'Chronological holdout churn probability scores, risk bands, and expected purchase cadence windows.',
  },
};

interface ReportsExportsProps {
  dataset: DatasetRecord;
  datasets: DatasetRecord[];
  analytics: ComputedDatasetAnalytics;
  predictive: PredictiveAnalyticsResult;
  onSelectDataset: (id: string) => void;
  onConfirmCurrency: (
    datasetId: string,
    code: string,
    symbol: string,
    customFxRates?: Record<string, number>
  ) => void;
}

export const ReportsExports: React.FC<ReportsExportsProps> = ({
  dataset,
  datasets,
  analytics,
  predictive,
  onSelectDataset,
  onConfirmCurrency,
}) => {
  const [activeTab, setActiveTab] = useState<ReportsTab>('reports');
  const [reportType, setReportType] = useState<ReportType>('ai-executive');
  const [locationFilter, setLocationFilter] = useState<string>('All Locations');
  const [startDate, setStartDate] = useState<string>(
    () => analytics.minDate || dataset.qualitySummary.dateMin || ''
  );
  const [endDate, setEndDate] = useState<string>(
    () => analytics.maxDate || dataset.qualitySummary.dateMax || ''
  );
  const [lastExportMsg, setLastExportMsg] = useState<string | null>(null);

  const meta = REPORT_METADATA[reportType];
  const curSuffix = dataset.currencyCode ? ` (${dataset.currencyCode})` : '';
  const baseSlug = dataset.filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');

  const powerBiFiles = useMemo(
    () => buildPowerBiExportFiles(dataset, analytics, predictive),
    [dataset, analytics, predictive]
  );

  const aiExecutiveBundle = useMemo(
    () => buildAiExecutiveReportData(dataset, analytics, predictive),
    [dataset, analytics, predictive]
  );

  const diagnosticReport = useMemo(
    () => buildDatasetDiagnosticReport(dataset, analytics, predictive),
    [dataset, analytics, predictive]
  );
  const seasonalForecast = useMemo(
    () => computeSeasonalSalesForecast(analytics, 3),
    [analytics]
  );
  const basketData = useMemo(
    () => computeProductRecommendationsAndBasket(dataset),
    [dataset]
  );
  const actionMatrix = useMemo(
    () => buildAutomatedActionMatrix(dataset, analytics, predictive),
    [dataset, analytics, predictive]
  );

  const exportTable = useMemo((): { headers: string[]; rows: (string | number)[][] } => {
    if (reportType === 'ai-executive') {
      return {
        headers: aiExecutiveBundle.previewHeaders,
        rows: aiExecutiveBundle.previewRows,
      };
    }
    if (reportType === 'rfm') {
      const rows = analytics.customers
        .filter((c) => locationFilter === 'All Locations' || c.country === locationFilter)
        .map((c) => [
          c.customerId,
          c.country,
          c.segmentName,
          c.recency,
          c.frequency,
          c.monetary,
          c.rfmCode,
          c.rfmScore,
        ]);
      return {
        headers: ['Customer ID', 'Location', 'Segment', 'Recency (d)', 'Orders', `Monetary${curSuffix}`, 'RFM Code', 'Score'],
        rows,
      };
    }

    if (reportType === 'segmentation') {
      return {
        headers: ['Priority', 'Segment', 'Rule', 'Customers', 'Share %', `Revenue${curSuffix}`, 'Recommended Action'],
        rows: analytics.segments.map((s) => [
          s.priority,
          s.name,
          s.rule,
          s.customers,
          s.sharePct,
          s.totalRevenue,
          s.recommendedAction,
        ]),
      };
    }

    if (reportType === 'sales') {
      const startYm = startDate ? startDate.slice(0, 7) : '';
      const endYm = endDate ? endDate.slice(0, 7) : '9999-12';
      const filteredMonths = analytics.monthlyRevenue.filter(
        (m) => m.month >= startYm && m.month <= endYm
      );
      return {
        headers: ['Month', 'Location Scope', `Net Revenue${curSuffix}`, 'Orders', 'MoM Growth %'],
        rows: filteredMonths.map((m) => [
          m.month,
          locationFilter,
          locationFilter === 'All Locations'
            ? m.netRevenue
            : (m.countrySplit[locationFilter] ?? 0),
          m.orders,
          m.momGrowthPct ?? 'Baseline',
        ]),
      };
    }

    if (reportType === 'retention') {
      return {
        headers: ['Cohort', 'Cohort Size', 'M+0 %', 'M+1 %', 'M+2 %', 'M+3 %', 'M+4 %', 'M+5 %', 'M+6 %'],
        rows: analytics.cohorts.map((row) => [
          row.cohort,
          row.size,
          ...row.rates.map((r) => (r !== null ? r.toFixed(1) : '—')),
        ]),
      };
    }

    if (reportType === 'predictive-churn') {
      const countryById = new Map(analytics.customers.map((c) => [c.customerId, c.country]));
      const scoped = predictive.scoredCustomers.filter(
        (c) => locationFilter === 'All Locations' || countryById.get(c.customerId) === locationFilter
      );
      return {
        headers: ['Customer ID', 'Segment', 'Recency (d)', 'Orders', `Monetary${curSuffix}`, 'Churn Prob %', 'Risk Band'],
        rows: scoped.map((c) => [
          c.customerId,
          c.segmentName,
          c.recency,
          c.frequency,
          c.monetary,
          c.churnProbabilityPct,
          c.riskBand,
        ]),
      };
    }

    const sortedBySpend = [...analytics.customers]
      .filter((c) => locationFilter === 'All Locations' || c.country === locationFilter)
      .sort((a, b) => b.monetary - a.monetary);
    const topTwentyCount = sortedBySpend.length > 0 ? Math.max(1, Math.ceil(sortedBySpend.length * 0.2)) : 0;
    const cutoffSpend = topTwentyCount > 0 ? sortedBySpend[topTwentyCount - 1].monetary : 0;
    const highValue = sortedBySpend.filter((c) => c.monetary >= cutoffSpend);
    return {
      headers: ['Customer ID', 'Location', 'Segment', 'Orders', `Net Spend${curSuffix}`, `Est. 12M CLV${curSuffix}`, 'Churn Risk'],
      rows: highValue.map((c) => [
        c.customerId,
        c.country,
        c.segmentName,
        c.frequency,
        c.monetary,
        c.estimatedFutureClv12m ?? 0,
        c.churnRisk,
      ]),
    };
  }, [reportType, aiExecutiveBundle, analytics, predictive, locationFilter, startDate, endDate, curSuffix]);

  const previewTable = useMemo(
    () => ({
      headers: exportTable.headers,
      rows: exportTable.rows.slice(0, 100),
    }),
    [exportTable]
  );

  const handleDownloadCsv = () => {
    const filename = `${baseSlug}_${meta.slug}.csv`;
    downloadCsv(filename, exportTable.headers, exportTable.rows);
    setLastExportMsg(`Downloaded ${filename} (${exportTable.rows.length.toLocaleString()} full rows).`);
  };

  const handleDownloadXlsx = () => {
    const filename = `${baseSlug}_${meta.slug}.xlsx`;
    const sheets =
      reportType === 'ai-executive'
        ? aiExecutiveBundle.sheets
        : [
            {
              name: meta.title,
              headers: exportTable.headers,
              rows: exportTable.rows,
            },
          ];
    void downloadWorkbookXlsx(filename, sheets);
    setLastExportMsg(
      `Downloaded multi-sheet Excel workbook ${filename}${
        reportType === 'ai-executive' ? '' : ` (${exportTable.rows.length.toLocaleString()} full rows)`
      }.`
    );
  };

  const handleDownloadPdf = () => {
    const filename = `${baseSlug}_${meta.slug}.pdf`;
    if (reportType === 'ai-executive') {
      const result = exportExecutiveSummaryPdf(dataset, analytics, predictive, {
        filename,
        locationFilter,
        startDate,
        endDate,
      });
      setLastExportMsg(
        `Downloaded Executive Summary PDF (${result.filename}, ${(result.byteLength / 1024).toFixed(1)} KB).`
      );
      return;
    }
    downloadReportPdf({
      filename,
      title: `Customer360 AI — ${meta.title}`,
      subtitle: `${dataset.filename} · Display Currency: ${dataset.currencyCode ?? 'Unset'} (${analytics.currencyProvenance.originalSummary} source) · Period: ${analytics.minDate} to ${analytics.maxDate}`,
      tableHeaders: exportTable.headers,
      tableRows: exportTable.rows,
    });
    setLastExportMsg(`Downloaded executive PDF report ${filename}.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold text-[#343126]">Reports &amp; Settings</h1>
          <p className="text-sm text-[#827968] mt-1">
            {dataset.isSyntheticDemo
              ? SYNTHETIC_DEMO_NOTICE
              : dataset.isDemo
              ? 'DEMO DATA'
              : 'USER-UPLOADED DATA'}{' '}
            · {dataset.filename} · PDF, Excel (.xlsx), and formula-safe CSV exports, Power BI star-schema pack, and session workspace settings.
          </p>
        </div>

        <div className="flex flex-wrap max-w-full bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-1 self-start gap-1">
          {[
            { id: 'reports', label: '7 Reports (PDF/XLSX/CSV)' },
            { id: 'powerbi', label: 'Power BI Pack' },
            { id: 'settings', label: 'Settings & Database' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as ReportsTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#343B27] text-[#F8F4E9]'
                  : 'text-[#343126] hover:bg-[#E9DFC9]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <CurrencyGate dataset={dataset} onConfirmCurrency={onConfirmCurrency}>
        {activeTab === 'settings' ? (
          <SettingsPage
            dataset={dataset}
            datasets={datasets}
            onSelectDataset={onSelectDataset}
            onConfirmCurrency={onConfirmCurrency}
            embedded
          />
        ) : activeTab === 'powerbi' ? (
          <div className="space-y-6">
            <PreviewCard
              title="Power BI Integration Pack (Star Schema + DAX)"
              subtitle="Download normalized fact/dimension CSVs, schema dictionary, and DAX measures for Power BI Desktop. (Note: Does not generate a proprietary binary .pbix archive; in Python/Streamlit /app.py this downloads as a single ZIP bundle.)"
            >
              {dataset.cleanedRows.length === 0 ? (
                <p className="text-xs text-[#76543B] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded p-3">
                  Switch to the Synthetic Indian Retail Demo (INR) or upload a CSV dataset in Data Management to export row-level Power BI star-schema tables.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {powerBiFiles.map((file) => (
                    <div
                      key={file.filename}
                      className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#343126]">{file.filename}</div>
                        <div className="text-[11px] text-[#827968] mt-1">{file.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadTextFile(`${baseSlug}_${file.filename}`, file.content, file.mimeType)}
                        className="px-3 py-1.5 text-xs font-semibold rounded bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9] transition-colors self-start"
                      >
                        Download
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </PreviewCard>
          </div>
        ) : (
          <div className="space-y-6">
            <PreviewCard
              title="Report Builder & Filters"
              subtitle="Select any of the 7 Customer360 AI reports (including AI Executive Report) and export to PDF, Excel (.xlsx), or CSV."
            >
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs font-medium text-[#827968] mb-1">Report Type</label>
                  <select
                    value={reportType}
                    onChange={(e) => {
                      setReportType(e.target.value as ReportType);
                      setLastExportMsg(null);
                    }}
                    className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                  >
                    <option value="ai-executive">AI Executive Report (7-Section Brief)</option>
                    <option value="rfm">Customer RFM Report</option>
                    <option value="segmentation">Customer Segmentation Report</option>
                    <option value="sales">Sales Analytics Report</option>
                    <option value="retention">Customer Retention Report</option>
                    <option value="high-value">High-Value Customer Report</option>
                    <option value="predictive-churn">Predictive Churn Report</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#827968] mb-1">Location Scope</label>
                  <select
                    value={locationFilter}
                    onChange={(e) => setLocationFilter(e.target.value)}
                    className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                  >
                    <option value="All Locations">All Locations</option>
                    {analytics.locations.slice(0, 30).map((loc) => (
                      <option key={loc.location} value={loc.location}>
                        {loc.location}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#827968] mb-1">Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#827968] mb-1">End Date</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-xs text-[#343126]"
                  />
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-[#D5C8AF]/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="text-xs text-[#827968]">
                  <span className="font-semibold text-[#343126]">{meta.title}:</span> {meta.description}
                  <div className="mt-0.5">
                    Python &amp; Browser workbooks include worksheets: {meta.pythonSheets} · Currency: {dataset.currencyCode}.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const res = exportIntelligenceReportPdf(
                        dataset,
                        analytics,
                        predictive,
                        diagnosticReport,
                        {
                          seasonalForecast,
                          basketRules: basketData.basketRules,
                          actionMatrix,
                        }
                      );
                      setLastExportMsg(
                        `Downloaded 12-Section AI Intelligence Report PDF (${res.filename}, ${(res.byteLength / 1024).toFixed(1)} KB).`
                      );
                    }}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9] transition-colors whitespace-nowrap"
                  >
                    Download AI Intelligence Report (PDF)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const res = exportDataQualityPdf(dataset, diagnosticReport);
                      setLastExportMsg(
                        `Downloaded Data Quality Report PDF (${res.filename}, ${(res.byteLength / 1024).toFixed(1)} KB).`
                      );
                    }}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#4E563C] hover:bg-[#343B27] text-[#F8F4E9] transition-colors whitespace-nowrap"
                  >
                    Download Data Quality Report (PDF)
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#76543B] hover:bg-[#5E422E] text-[#F8F4E9] transition-colors whitespace-nowrap"
                  >
                    Download Selected PDF
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadXlsx}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap"
                  >
                    Download Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D5C8AF] bg-[#F8F4E9] hover:bg-[#E9DFC9] text-[#343126] transition-colors whitespace-nowrap"
                  >
                    Download CSV
                  </button>
                </div>
              </div>

              {lastExportMsg && (
                <div className="mt-3 text-xs text-[#343B27] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded px-3 py-2">
                  {lastExportMsg}
                </div>
              )}
            </PreviewCard>

            {reportType === 'ai-executive' && (
              <PreviewCard
                title="AI Executive Report — 7-Section Executive Preview"
                subtitle="Structured executive brief ready for PDF, Excel (.xlsx), or CSV export."
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {aiExecutiveBundle.sections.map((sec) => (
                    <div
                      key={sec.sectionNumber}
                      className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-lg p-3.5 space-y-1.5"
                    >
                      <div className="font-heading text-sm font-bold text-[#343126]">
                        {sec.sectionNumber}. {sec.title}
                      </div>
                      <p className="text-[#343126] leading-relaxed">{sec.summary}</p>
                      <ul className="list-disc pl-4 space-y-0.5 text-[#827968]">
                        {sec.bullets.slice(0, 4).map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </PreviewCard>
            )}

            <PreviewCard
              title={`${meta.title} — Filtered Table Preview`}
              subtitle={
                exportTable.rows.length > previewTable.rows.length
                  ? `Showing first ${previewTable.rows.length.toLocaleString()} of ${exportTable.rows.length.toLocaleString()} rows from ${dataset.filename}. CSV and Excel (.xlsx) downloads include all ${exportTable.rows.length.toLocaleString()} rows.`
                  : `Showing all ${exportTable.rows.length.toLocaleString()} rows computed from ${dataset.filename}.`
              }
            >
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#D5C8AF] text-[#827968]">
                      {previewTable.headers.map((header) => (
                        <th key={header} className="text-left py-2 pr-3 font-semibold whitespace-nowrap">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5C8AF]/60">
                    {previewTable.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-[#E9DFC9]/40">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="py-2 pr-3 tabular-nums text-[#343126]">
                            {typeof cell === 'number' ? cell.toLocaleString('en-IN') : cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {previewTable.rows.length === 0 && (
                  <p className="text-xs text-[#827968] py-5 text-center">
                    No rows match the active filter combination or predictive scoring is unavailable for this dataset.
                  </p>
                )}
              </div>
            </PreviewCard>
          </div>
        )}
      </CurrencyGate>
    </div>
  );
};
