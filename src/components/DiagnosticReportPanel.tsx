import React, { useMemo, useState } from 'react';
import { FileDown, ShieldAlert, Sparkles } from 'lucide-react';
import { PredictiveAnalyticsResult } from '../data/sampleData';
import {
  DatasetDiagnosticReport,
  buildDatasetDiagnosticReport,
} from '../data/diagnosticEngine';
import {
  buildAutomatedActionMatrix,
  computeProductRecommendationsAndBasket,
  computeSeasonalSalesForecast,
} from '../data/advancedAnalyticsEngine';
import {
  exportDataQualityPdf,
  exportIntelligenceReportPdf,
} from '../data/reportExportEngine';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
} from '../data/universalEngine';
import { authFetch } from '../utils/authClient';
import { PreviewCard } from './PreviewCard';

interface DiagnosticReportPanelProps {
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  predictive: PredictiveAnalyticsResult;
  justUploadedFilename?: string | null;
}

export const DiagnosticReportPanel: React.FC<DiagnosticReportPanelProps> = ({
  dataset,
  analytics,
  predictive,
  justUploadedFilename,
}) => {
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [geminiOverride, setGeminiOverride] = useState<{
    executiveSummary?: string;
    aiHypotheses?: string[];
    aiRecommendations?: string[];
  } | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  const report: DatasetDiagnosticReport = useMemo(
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

  const handleRefineWithGemini = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    setAiStatus(null);
    try {
      const res = await authFetch('/api/ai/diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diagnosticSummary: {
            filename: dataset.filename,
            healthScore: report.overallHealthScore,
            sectionAHealth: {
              retentionPct: report.sectionAHealth.retentionPct,
              duplicatesRemoved: report.sectionAHealth.duplicatesRemoved,
              outliers: report.sectionAHealth.outliers,
            },
            sectionBPerformance: report.sectionBPerformance,
            sectionCProblems: report.sectionCProblems,
            verifiedFacts: report.sectionDRootCause.verifiedFacts,
          },
        }),
      });
      const data = (await res.json()) as {
        enrichment?: {
          executiveSummary?: string;
          aiHypotheses?: string[];
          aiRecommendations?: string[];
        };
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.enrichment) {
        setGeminiOverride(null);
        setAiStatus(
          data.error ?? 'Gemini endpoint unavailable — displaying deterministic diagnostic analysis.'
        );
      } else {
        setGeminiOverride(data.enrichment);
        setAiStatus(`Diagnostics enriched via ${data.model ?? 'gemini-4-hydrogen'} (non-PII summary).`);
      }
    } catch {
      setGeminiOverride(null);
      setAiStatus('Unable to reach server Gemini diagnostics endpoint — deterministic diagnostic report shown.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleDownloadIntelligencePdf = () => {
    const res = exportIntelligenceReportPdf(dataset, analytics, predictive, report, {
      seasonalForecast,
      basketRules: basketData.basketRules,
      actionMatrix,
    });
    setPdfNotice(`Downloaded 12-Section AI Intelligence Report (${res.filename}, ${(res.byteLength / 1024).toFixed(1)} KB).`);
  };

  const handleDownloadQualityPdf = () => {
    const res = exportDataQualityPdf(dataset, report);
    setPdfNotice(`Downloaded Data Quality Audit Report (${res.filename}, ${(res.byteLength / 1024).toFixed(1)} KB).`);
  };

  const activeHypotheses =
    geminiOverride?.aiHypotheses && geminiOverride.aiHypotheses.length > 0
      ? geminiOverride.aiHypotheses
      : report.sectionDRootCause.aiHypotheses;

  return (
    <PreviewCard
      title={`AI Dataset Diagnostic Report (Parts A–G) — ${dataset.filename}`}
      subtitle={`Dataset Health: ${report.overallHealthScore}/100 (${report.healthGrade}) · Generated ${report.generatedAt}${
        justUploadedFilename === dataset.filename ? ' · Auto-generated on upload' : ''
      }`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadQualityPdf}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#4E563C] hover:bg-[#343B27] text-[#F8F4E9] text-[11px] font-medium whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Download Data Quality Report (PDF)
          </button>
          <button
            type="button"
            onClick={handleDownloadIntelligencePdf}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#A58A5A] hover:bg-[#76543B] text-white text-[11px] font-semibold whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Download AI Intelligence Report (PDF)
          </button>
          <button
            type="button"
            onClick={() => void handleRefineWithGemini()}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#F8F4E9]/20 hover:bg-[#F8F4E9]/30 border border-[#F8F4E9]/40 text-[#F8F4E9] text-[11px] font-medium whitespace-nowrap disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiLoading ? 'Analyzing...' : 'Enhance Root Cause with Gemini'}
          </button>
        </div>
      }
    >
      <div className="space-y-5 text-xs">
        {pdfNotice && (
          <div className="text-[#343B27] bg-[#E9DFC9]/65 border border-[#D5C8AF] rounded-lg px-3 py-2">
            {pdfNotice}
          </div>
        )}
        {aiStatus && (
          <div className="text-[#343126] bg-[#E9DFC9]/65 border border-[#D5C8AF] rounded-lg px-3 py-2">
            {aiStatus}
          </div>
        )}
        {geminiOverride?.executiveSummary && (
          <div className="bg-[#E9DFC9]/45 border border-[#A58A5A]/60 rounded-lg p-3 text-[#343126]">
            <span className="font-semibold text-[#343B27]">Gemini Executive Synthesis: </span>
            {geminiOverride.executiveSummary}
          </div>
        )}

        {/* Part A & Part B */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-xl p-4 space-y-2.5">
            <div className="font-heading text-sm font-bold text-[#343B27]">
              A. Dataset Health &amp; Outlier Audit ({report.overallHealthScore}/100 · {report.healthGrade})
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
              <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <div className="text-[#827968]">Retention</div>
                <div className="font-bold text-[#343126]">{report.sectionAHealth.retentionPct}%</div>
              </div>
              <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <div className="text-[#827968]">Duplicates Stripped</div>
                <div className="font-bold text-[#343126]">{report.sectionAHealth.duplicatesRemoved.toLocaleString()}</div>
              </div>
              <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <div className="text-[#827968]">Missing IDs</div>
                <div className="font-bold text-[#343126]">{report.sectionAHealth.missingCustomerRows.toLocaleString()}</div>
              </div>
              <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <div className="text-[#827968]">Span</div>
                <div className="font-bold text-[#343126]">{report.sectionAHealth.spanDays} days</div>
              </div>
            </div>
            <div className="space-y-1 text-[#343126]">
              <div>
                <span className="font-semibold">Mapped Optional Dimensions: </span>
                {report.sectionAHealth.mappedOptionalFields.join(', ') || 'None'}
              </div>
              {report.sectionAHealth.unmappedOptionalFields.length > 0 && (
                <div className="text-[#827968]">
                  <span className="font-semibold text-[#343126]">Unmapped Optional: </span>
                  {report.sectionAHealth.unmappedOptionalFields.join(', ')}
                </div>
              )}
              <ul className="list-disc pl-4 text-[#76543B] pt-1 space-y-0.5">
                {report.sectionAHealth.outliers.map((o) => (
                  <li key={o.metric}>
                    <span className="font-semibold text-[#343126]">{o.metric}</span> ({o.method}): {o.outlierCount.toLocaleString()} outliers above {o.upperFence.toLocaleString('en-IN')} (max {o.maxObserved.toLocaleString('en-IN')}).
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-xl p-4 space-y-2.5">
            <div className="font-heading text-sm font-bold text-[#343B27]">
              B. Business Performance Summary
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] tabular-nums">
              <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <div className="text-[#827968]">Net Revenue</div>
                <div className="font-bold text-[#343126]">{report.sectionBPerformance.netRevenueFormatted}</div>
              </div>
              <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <div className="text-[#827968]">Orders / Buyers</div>
                <div className="font-bold text-[#343126]">
                  {report.sectionBPerformance.completedOrders.toLocaleString()} / {report.sectionBPerformance.activeBuyers.toLocaleString()}
                </div>
              </div>
              <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <div className="text-[#827968]">AOV / Repeat</div>
                <div className="font-bold text-[#343126]">
                  {report.sectionBPerformance.aovFormatted} · {report.sectionBPerformance.repeatRatePct.toFixed(1)}%
                </div>
              </div>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[#343126]">
              <li>Gross Sales: {report.sectionBPerformance.grossSalesFormatted} · Refunds: {report.sectionBPerformance.refundAmountFormatted} · Discounts: {report.sectionBPerformance.discountsFormatted}</li>
              <li>Top SKU: {report.sectionBPerformance.topProductSummary}</li>
              <li>Leading Market: {report.sectionBPerformance.topRegionSummary} · Top Category: {report.sectionBPerformance.topCategorySummary}</li>
            </ul>
          </div>
        </div>

        {/* Part C & Part D */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-xl p-4 space-y-2.5">
            <div className="font-heading text-sm font-bold text-[#76543B] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              C. Diagnosed Problems
            </div>
            <div className="space-y-2">
              {report.sectionCProblems.map((prob) => (
                <div key={prob.id} className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#343126]">{prob.title}</span>
                    <span className="text-[11px] font-semibold text-[#76543B]">{prob.severity} Severity</span>
                  </div>
                  <div className="text-[#343B27] font-medium mt-0.5 tabular-nums">{prob.evidenceMetric}</div>
                  <div className="text-[#827968] mt-0.5">{prob.impactSummary}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-xl p-4 space-y-3">
            <div className="font-heading text-sm font-bold text-[#343B27]">
              D. Root Cause Analysis (Verified Evidence vs. AI Hypotheses)
            </div>
            <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-3">
              <div className="font-semibold text-[#343B27] mb-1">Verified Data Evidence (Deterministic)</div>
              <ul className="list-disc pl-4 space-y-1 text-[#343126] tabular-nums">
                {report.sectionDRootCause.verifiedFacts.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
            <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-3">
              <div className="font-semibold text-[#76543B] mb-1">AI Operational Hypotheses</div>
              <ul className="list-disc pl-4 space-y-1 text-[#827968]">
                {activeHypotheses.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Part E & Part F */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-xl p-4 space-y-2.5">
            <div className="font-heading text-sm font-bold text-[#343B27]">
              E. AI Recommendations &amp; Solutions
            </div>
            {report.sectionESolutions.map((sol) => (
              <div key={sol.title} className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-2.5">
                <div className="font-semibold text-[#343126]">{sol.title}</div>
                <div className="text-[#343126] mt-0.5">{sol.recommendation}</div>
                <div className="text-[11px] text-[#343B27] font-medium mt-1">
                  Expected Impact: {sol.expectedImpact}
                </div>
              </div>
            ))}
            {geminiOverride?.aiRecommendations && geminiOverride.aiRecommendations.length > 0 && (
              <div className="bg-[#F8F4E9] border border-[#A58A5A] rounded-lg p-2.5">
                <div className="font-semibold text-[#76543B] mb-1">Additional Gemini Solutions</div>
                <ul className="list-disc pl-4 space-y-1 text-[#343126]">
                  {geminiOverride.aiRecommendations.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-xl p-4 space-y-2.5">
            <div className="font-heading text-sm font-bold text-[#343B27]">
              F. Predictive Summary &amp; Outlook
            </div>
            <ul className="space-y-2 text-[#343126]">
              <li className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <span className="font-semibold text-[#343B27]">Churn Risk ML: </span>
                {report.sectionFPredictive.churnStatus}
              </li>
              <li className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <span className="font-semibold text-[#343B27]">Revenue Projection: </span>
                {report.sectionFPredictive.revenueForecastStatus}
              </li>
              <li className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <span className="font-semibold text-[#343B27]">SKU Demand Forecast: </span>
                {report.sectionFPredictive.skuDemandStatus}
              </li>
              <li className="bg-[#F8F4E9] border border-[#D5C8AF] rounded p-2">
                <span className="font-semibold text-[#343B27]">Reorder Cadence &amp; CLV: </span>
                {report.sectionFPredictive.repeatCadenceSummary} {report.sectionFPredictive.estimated12mClvLeader}
              </li>
            </ul>
          </div>
        </div>

        {/* Part G: 0/30/60/90 Day Action Plan */}
        <div className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-xl p-4 space-y-2.5">
          <div className="font-heading text-sm font-bold text-[#343B27]">
            G. Phased Business Action Plan (Immediate / 30 / 60 / 90 Days)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {report.sectionGActionPlan.map((bucket) => (
              <div key={bucket.horizon} className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-3">
                <div className="font-semibold text-[#76543B] mb-1.5">{bucket.horizon}</div>
                <ul className="list-disc pl-4 space-y-1 text-[#343126]">
                  {bucket.actions.map((act) => (
                    <li key={act}>{act}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PreviewCard>
  );
};
