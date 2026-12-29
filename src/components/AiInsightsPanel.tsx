import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Check, Copy, Search, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { PredictiveAnalyticsResult } from '../data/sampleData';
import {
  ActiveDashboardFilters,
  AiAnalystFinding,
  ChatTurnMessage,
  answerAskBusinessAiQuestion,
  buildNineAreaAnalystFindings,
  describeFilterScope,
} from '../data/aiAnalystEngine';
import {
  AskYourDataResult,
  SmartAlertItem,
  executeAskYourDataQuery,
  generateSmartAlerts,
} from '../data/advancedAnalyticsEngine';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  formatMoney,
} from '../data/universalEngine';
import { authFetch } from '../utils/authClient';
import { PreviewCard } from './PreviewCard';

interface AiInsightsPanelProps {
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  predictive: PredictiveAnalyticsResult;
  activeFilters?: ActiveDashboardFilters;
  isAuthenticated?: boolean;
}

const SUGGESTED_QUESTIONS = [
  'Which customer segments drive the most revenue and what should we do next?',
  'Who is at highest risk of churning and what win-back offer fits best?',
  'Which product categories, payment methods, and cities lead performance?',
  'What is our Pareto 80/20 concentration and repeat purchase opportunity?',
];

const ASK_DATA_PRESETS = [
  'High churn risk accounts',
  'Top returned products',
  'Revenue by state / location',
  'Payment mode mix',
  '11-segment RFM breakdown',
  'Monthly revenue growth trend',
];

export const AiInsightsPanel: React.FC<AiInsightsPanelProps> = ({
  dataset,
  analytics,
  predictive,
  activeFilters = { selectedLocation: 'All Locations', monthWindow: 'all' },
  isAuthenticated = false,
}) => {
  const [question, setQuestion] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [analystLoading, setAnalystLoading] = useState<boolean>(false);
  const [analystSource, setAnalystSource] = useState<'deterministic' | 'gemini'>('deterministic');
  const [analystNote, setAnalystNote] = useState<string | null>(null);
  const [geminiOverrides, setGeminiOverrides] = useState<
    Record<number, { whatHappened?: string; aiInterpretation?: string; recommendedActions?: string[] }>
  >({});
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatTurnMessage[]>([]);
  const [copiedPayload, setCopiedPayload] = useState<boolean>(false);

  const [askDataInput, setAskDataInput] = useState<string>('High churn risk accounts');
  const [askDataResult, setAskDataResult] = useState<AskYourDataResult>(() =>
    executeAskYourDataQuery('High churn risk accounts', dataset, analytics, predictive)
  );
  const [smartAlerts, setSmartAlerts] = useState<SmartAlertItem[]>(() =>
    generateSmartAlerts(dataset, analytics, predictive)
  );
  const [alertsSyncNote, setAlertsSyncNote] = useState<string | null>(null);

  const scope = useMemo(
    () => describeFilterScope(analytics, activeFilters),
    [analytics, activeFilters]
  );

  const baselineFindings = useMemo(
    () => buildNineAreaAnalystFindings(dataset, analytics, predictive, activeFilters),
    [dataset, analytics, predictive, activeFilters]
  );

  const findings: AiAnalystFinding[] = useMemo(
    () =>
      baselineFindings.map((f) => {
        const ov = geminiOverrides[f.areaNumber];
        if (!ov) return f;
        return {
          ...f,
          whatHappened: ov.whatHappened || f.whatHappened,
          aiInterpretation: ov.aiInterpretation || f.aiInterpretation,
          recommendedActions:
            ov.recommendedActions && ov.recommendedActions.length > 0
              ? ov.recommendedActions
              : f.recommendedActions,
        };
      }),
    [baselineFindings, geminiOverrides]
  );

  useEffect(() => {
    setGeminiOverrides({});
    setAnalystSource('deterministic');
    setAnalystNote(null);
    setAskDataResult(executeAskYourDataQuery(askDataInput, dataset, analytics, predictive));
  }, [dataset.id, dataset.currencyCode, activeFilters.selectedLocation, activeFilters.monthWindow]);

  useEffect(() => {
    const computedAlerts = generateSmartAlerts(dataset, analytics, predictive);
    setSmartAlerts(computedAlerts);
    setAlertsSyncNote(
      'Session-local Smart Alerts active in browser memory (never persisted to database).'
    );
  }, [dataset, analytics, predictive]);

  const handleUpdateAlertStatus = (alertId: string, status: 'open' | 'acknowledged' | 'resolved') => {
    setSmartAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, status } : a)));
  };

  const handleRunAskData = (queryText: string) => {
    const q = queryText.trim();
    if (!q) return;
    setAskDataInput(q);
    setAskDataResult(executeAskYourDataQuery(q, dataset, analytics, predictive));
  };

  const sanitizedContext = useMemo(() => {
    const sym = dataset.currencySymbol;
    const code = dataset.currencyCode;
    return {
      datasetName: dataset.filename,
      originLabel: dataset.isSyntheticDemo
        ? SYNTHETIC_DEMO_NOTICE
        : dataset.isDemo
        ? 'Built-in Demo Data'
        : 'User-Uploaded Dataset',
      originalCurrency: analytics.currencyProvenance.originalSummary,
      displayCurrency: code,
      dataPeriod: scope.periodLabel,
      activeFilters,
      kpis: {
        totalNetRevenueFormatted: formatMoney(analytics.kpis.totalNetRevenue, sym, 0, code),
        totalCompletedOrders: analytics.kpis.totalCompletedOrders,
        completedOrderCustomers: analytics.kpis.completedOrderCustomers,
        returnOnlyCustomers: analytics.kpis.returnOnlyCustomers,
        aovFormatted: formatMoney(analytics.kpis.aov, sym, 2, code),
        repeatRatePct: analytics.kpis.repeatRatePct,
        paretoTop20Pct: analytics.paretoTop20Pct,
      },
      segments: analytics.segments
        .filter((s) => s.customers > 0)
        .map((s) => ({
          name: s.name,
          customers: s.customers,
          sharePct: s.sharePct,
          totalRevenueFormatted: formatMoney(s.totalRevenue, sym, 0, code),
          revenueSharePct: s.revenueSharePct,
        })),
      topProducts: analytics.products.slice(0, 6).map((p) => ({
        code: p.code,
        description: p.description,
        netRevenueFormatted: formatMoney(p.netRevenue, sym, 0, code),
        returnRatePct: p.returnRatePct,
      })),
      topCategories: analytics.categories.slice(0, 6).map((c) => ({
        category: c.category,
        revenueFormatted: formatMoney(c.netRevenue, sym, 0, code),
        sharePct: c.sharePct,
      })),
      topLocations: analytics.locations.slice(0, 6).map((l) => ({
        location: l.location,
        revenueFormatted: formatMoney(l.netRevenue, sym, 0, code),
        sharePct: l.sharePct,
      })),
      paymentMethods: analytics.paymentMethods.slice(0, 5).map((p) => ({
        paymentMethod: p.paymentMethod,
        sharePct: p.sharePct,
        aovFormatted: formatMoney(p.aov, sym, 0, code),
      })),
      predictiveSummary: predictive.ready
        ? {
            primaryModel: predictive.primaryModelName,
            rocAuc: predictive.models[0]?.rocAuc ?? null,
            observationChurnRatePct: predictive.churnRatePct,
            highRiskCount: predictive.scoredCustomers.filter((c) => c.riskBand === 'High').length,
          }
        : { status: 'unavailable', reason: predictive.reason },
      productDemandSummary: predictive.productDemandForecast?.ready
        ? predictive.productDemandForecast.rows.slice(0, 5)
        : { status: 'unavailable', reason: predictive.productDemandForecast?.reason },
    };
  }, [dataset, analytics, predictive, scope.periodLabel, activeFilters]);

  const handleRefineWithGemini = async () => {
    if (analystLoading) return;
    setAnalystLoading(true);
    setAnalystNote(null);
    try {
      const res = await authFetch('/api/ai/analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataPeriod: scope.periodLabel,
          activeFilters,
          analyticsContext: sanitizedContext,
        }),
      });
      const payload = (await res.json()) as {
        findings?: Array<{
          areaNumber: number;
          whatHappened?: string;
          aiInterpretation?: string;
          recommendedActions?: string[];
        }>;
        model?: string;
        error?: string;
      };
      if (!res.ok || !Array.isArray(payload.findings)) {
        setAnalystSource('deterministic');
        setAnalystNote(
          payload.error ??
            'Gemini AI endpoint unavailable — showing deterministic 9-area analyst findings calculated locally.'
        );
      } else {
        const nextMap: Record<
          number,
          { whatHappened?: string; aiInterpretation?: string; recommendedActions?: string[] }
        > = {};
        for (const item of payload.findings) {
          if (item && typeof item.areaNumber === 'number') {
            nextMap[item.areaNumber] = {
              whatHappened: item.whatHappened,
              aiInterpretation: item.aiInterpretation,
              recommendedActions: Array.isArray(item.recommendedActions)
                ? item.recommendedActions
                : undefined,
            };
          }
        }
        setGeminiOverrides(nextMap);
        setAnalystSource('gemini');
        setAnalystNote(
          `Narratives refined via Gemini (${payload.model ?? 'gemini-4-hydrogen'}) while keeping Verified Data Facts strictly anchored to local calculations.`
        );
      }
    } catch {
      setAnalystSource('deterministic');
      setAnalystNote(
        'Could not reach server-side Gemini endpoint — showing deterministic 9-area findings calculated locally.'
      );
    } finally {
      setAnalystLoading(false);
    }
  };

  const askQuestion = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;

    const userTurn: ChatTurnMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      periodLabel: scope.periodLabel,
      filterLabel: scope.filterLabel,
    };

    const localEval = answerAskBusinessAiQuestion({
      question: clean,
      history: messages,
      dataset,
      analytics,
      predictive,
      filters: activeFilters,
    });

    if (localEval.isLocalCustomerLookup) {
      const localTurn: ChatTurnMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: localEval.answer,
        source: 'local-pii-safe',
        periodLabel: scope.periodLabel,
        filterLabel: scope.filterLabel,
      };
      setMessages((prev) => [...prev, userTurn, localTurn]);
      setStatusNote(
        'Customer ID detected: answered strictly on-device in your browser so customer identifiers never leave your session.'
      );
      setQuestion('');
      return;
    }

    setQuestion('');
    setLoading(true);
    setStatusNote(null);

    try {
      const res = await authFetch('/api/ai/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: clean,
          history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          dataPeriod: scope.periodLabel,
          activeFilters,
          analyticsContext: sanitizedContext,
        }),
      });
      const data = (await res.json()) as { answer?: string; model?: string; error?: string };
      if (!res.ok || !data.answer) {
        const fallbackTurn: ChatTurnMessage = {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          content: localEval.answer,
          source: 'fallback',
          periodLabel: scope.periodLabel,
          filterLabel: scope.filterLabel,
        };
        setMessages((prev) => [...prev, userTurn, fallbackTurn]);
        setStatusNote(
          data.error ??
            'Gemini AI endpoint unavailable — showing deterministic answer grounded in active period & filters.'
        );
      } else {
        const geminiTurn: ChatTurnMessage = {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          content: data.answer,
          source: 'gemini',
          periodLabel: scope.periodLabel,
          filterLabel: scope.filterLabel,
        };
        setMessages((prev) => [...prev, userTurn, geminiTurn]);
        setStatusNote(
          `Live Gemini multi-turn response (${data.model ?? 'gemini-4-hydrogen'}) grounded in ${scope.periodLabel}.`
        );
      }
    } catch {
      const fallbackTurn: ChatTurnMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: localEval.answer,
        source: 'fallback',
        periodLabel: scope.periodLabel,
        filterLabel: scope.filterLabel,
      };
      setMessages((prev) => [...prev, userTurn, fallbackTurn]);
      setStatusNote('Could not reach Gemini endpoint — displaying deterministic answer calculated locally.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 0A. AI Smart Alerts (Per-User Synced When Authenticated) */}
      <PreviewCard
        title="AI Smart Alerts & Anomaly Watchlist"
        subtitle={
          alertsSyncNote ??
          'Statistical MAD anomaly alerts, high-risk churn queues, SKU return spikes, and Pareto concentration warnings.'
        }
      >
        <div className="space-y-3">
          {smartAlerts.map((alert) => (
            <div
              key={alert.id}
              className={`rounded-xl border p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${
                alert.status === 'resolved'
                  ? 'bg-[#E9DFC9]/25 border-[#D5C8AF]/60 opacity-75'
                  : alert.severity === 'critical'
                  ? 'bg-[#E9DFC9]/70 border-[#76543B]'
                  : 'bg-[#E9DFC9]/45 border-[#D5C8AF]'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Bell
                    className={`w-3.5 h-3.5 ${
                      alert.severity === 'critical' ? 'text-[#76543B]' : 'text-[#A58A5A]'
                    }`}
                  />
                  <span className="font-semibold uppercase text-[10px] tracking-wide px-2 py-0.5 rounded bg-[#F8F4E9] border border-[#D5C8AF] text-[#343126]">
                    {alert.severity} · {alert.category}
                  </span>
                  <span className="font-semibold text-[#343126]">{alert.title}</span>
                  <span className="text-[11px] font-semibold tabular-nums text-[#76543B]">
                    {alert.metricValue}
                  </span>
                </div>
                <p className="text-[#827968] leading-relaxed">{alert.detail}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-medium uppercase text-[#827968] mr-1">
                  {alert.status}
                </span>
                {alert.status !== 'acknowledged' && (
                  <button
                    type="button"
                    onClick={() => void handleUpdateAlertStatus(alert.id, 'acknowledged')}
                    className="px-2.5 py-1 rounded border border-[#D5C8AF] bg-[#F8F4E9] hover:bg-[#E9DFC9] text-[11px] font-medium text-[#343126]"
                  >
                    Acknowledge
                  </button>
                )}
                {alert.status !== 'resolved' ? (
                  <button
                    type="button"
                    onClick={() => void handleUpdateAlertStatus(alert.id, 'resolved')}
                    className="px-2.5 py-1 rounded bg-[#343B27] hover:bg-[#4E563C] text-[11px] font-medium text-[#F8F4E9]"
                  >
                    Resolve
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleUpdateAlertStatus(alert.id, 'open')}
                    className="px-2.5 py-1 rounded border border-[#D5C8AF] bg-[#F8F4E9] hover:bg-[#E9DFC9] text-[11px] font-medium text-[#343126]"
                  >
                    Reopen
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </PreviewCard>

      {/* 0B. Ask Your Data (Instant Safe Structured Query Runner) */}
      <PreviewCard
        title="Ask Your Data — Instant Structured Query Explorer"
        subtitle="Safe deterministic query parser returning verifiable tables directly from your active dataset (zero arbitrary code execution)."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {ASK_DATA_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleRunAskData(preset)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  askDataInput.toLowerCase() === preset.toLowerCase()
                    ? 'bg-[#343B27] border-[#343B27] text-[#F8F4E9] font-semibold'
                    : 'bg-[#E9DFC9]/60 hover:bg-[#E9DFC9] border-[#D5C8AF] text-[#343126]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRunAskData(askDataInput);
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={askDataInput}
              onChange={(e) => setAskDataInput(e.target.value)}
              placeholder="Try: 'top returned products', 'state revenue', 'payment methods', 'churn risk', or 'segments'..."
              className="flex-1 bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3.5 py-2 text-xs text-[#343126]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white transition-colors whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              Run Structured Query
            </button>
          </form>

          <div className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-xl p-3.5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#343B27]">
                Intent: {askDataResult.matchedIntent}
              </span>
              <span className="text-[#827968]">
                {askDataResult.rows.length} rows returned
              </span>
            </div>
            <p className="text-[#343126]">{askDataResult.answer}</p>
            {askDataResult.rows.length > 0 && (
              <div className="overflow-x-auto max-h-64 overflow-y-auto bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#D5C8AF] text-[#827968]">
                      {askDataResult.headers.map((h) => (
                        <th key={h} className="text-left py-2 px-3 font-semibold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5C8AF]/60">
                    {askDataResult.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[#E9DFC9]/40">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="py-1.5 px-3 tabular-nums text-[#343126] whitespace-nowrap">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </PreviewCard>

      {/* 1. AI Business Analyst — 9 Strategic Areas with 5-Part Structured Cards */}
      <PreviewCard
        title="AI Business Analyst — 9 Strategic Intelligence Areas"
        subtitle={`Data Period: ${scope.periodLabel} · ${scope.filterLabel} · Verified dataset calculations separated cleanly from AI interpretation and recommended actions.`}
        action={
          <button
            type="button"
            onClick={() => void handleRefineWithGemini()}
            disabled={analystLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#A58A5A] hover:bg-[#76543B] disabled:opacity-50 text-white transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {analystLoading ? 'Refining...' : 'Refine Narratives with Gemini'}
          </button>
        }
      >
        <div className="space-y-4">
          {analystNote && (
            <div className="text-xs rounded-lg px-3.5 py-2 border border-[#D5C8AF] bg-[#E9DFC9]/60 text-[#343126]">
              {analystNote}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {findings.map((finding) => (
              <div
                key={finding.id}
                className="bg-[#E9DFC9]/35 border border-[#D5C8AF] rounded-xl p-4 space-y-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2 border-b border-[#D5C8AF]/70 pb-2">
                  <h3 className="font-heading text-base font-bold text-[#343126]">
                    {finding.areaTitle}
                  </h3>
                  <span className="text-[11px] font-medium text-[#827968] whitespace-nowrap">
                    {analystSource === 'gemini' ? 'Gemini + Data' : 'Verified Data'}
                  </span>
                </div>

                <div>
                  <div className="font-semibold text-[#343B27]">1. What happened?</div>
                  <p className="text-[#343126] mt-0.5 leading-relaxed">{finding.whatHappened}</p>
                </div>

                <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-lg p-2.5">
                  <div className="font-semibold text-[#343126]">
                    2. What does the data show? (Verified Data Facts)
                  </div>
                  <ul className="mt-1 space-y-1 text-[#343126] list-disc pl-4 tabular-nums">
                    {finding.verifiedDataFacts.map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="font-semibold text-[#76543B]">
                    3. Why does it matter? (AI Interpretation)
                  </div>
                  <p className="text-[#343126] mt-0.5 leading-relaxed">{finding.aiInterpretation}</p>
                </div>

                <div>
                  <div className="font-semibold text-[#343126]">
                    4. Affected customers / products / regions
                  </div>
                  <p className="text-[#827968] mt-0.5">
                    {finding.affectedEntities.join(' · ')}
                  </p>
                </div>

                <div>
                  <div className="font-semibold text-[#343B27]">
                    5. What should the business do next?
                  </div>
                  <ul className="mt-1 space-y-1 text-[#343126] list-disc pl-4">
                    {finding.recommendedActions.map((act) => (
                      <li key={act}>{act}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      </PreviewCard>

      {/* 2. Multi-Turn Ask Your Business AI */}
      <PreviewCard
        title="Ask Your Business AI (Multi-Turn Assistant)"
        subtitle={`Active Data Period: ${scope.periodLabel} · ${scope.filterLabel}. Aggregated KPIs are anonymized before Gemini calls; specific Customer ID lookups run strictly on-device.`}
        action={
          messages.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setStatusNote(null);
              }}
              className="text-xs font-medium text-[#F8F4E9] underline whitespace-nowrap"
            >
              Clear Conversation
            </button>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void askQuestion(q)}
                className="text-left text-xs px-3 py-1.5 rounded-lg bg-[#E9DFC9]/70 hover:bg-[#E9DFC9] border border-[#D5C8AF] text-[#343126] transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askQuestion(question);
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask follow-ups about revenue shifts, churn risk, categories, or enter a Customer ID for local lookup..."
              className="flex-1 bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3.5 py-2 text-xs text-[#343126] focus:outline-none focus:ring-2 focus:ring-[#A58A5A]"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#343B27] hover:bg-[#4E563C] disabled:opacity-40 text-[#F8F4E9] transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {loading ? 'Analyzing...' : 'Ask Customer360 AI'}
            </button>
          </form>

          {statusNote && (
            <div className="flex items-center gap-2 text-xs rounded-lg px-3.5 py-2 border border-[#D5C8AF] bg-[#E9DFC9]/65 text-[#343126]">
              <ShieldCheck className="w-4 h-4 text-[#343B27] shrink-0" />
              <span>{statusNote}</span>
            </div>
          )}

          {messages.length > 0 ? (
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg p-3.5 border text-xs leading-relaxed whitespace-pre-line ${
                    msg.role === 'user'
                      ? 'bg-[#343B27] border-[#343B27] text-[#F8F4E9] ml-6'
                      : 'bg-[#F8F4E9] border-[#D5C8AF] text-[#343126] mr-6'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px] opacity-80">
                    <span className="font-semibold">
                      {msg.role === 'user'
                        ? 'Your Question'
                        : msg.source === 'gemini'
                        ? 'Gemini Business AI'
                        : msg.source === 'local-pii-safe'
                        ? 'Local On-Device Customer Lookup'
                        : 'Deterministic Data Analyst'}
                    </span>
                    <span className="tabular-nums">
                      {msg.periodLabel} · {msg.filterLabel}
                    </span>
                  </div>
                  {msg.content}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-[#827968] py-2">
              Ask any question above or follow up across multiple turns for {dataset.filename} ({scope.periodLabel}).
            </div>
          )}
        </div>
      </PreviewCard>

      <PreviewCard
        title="Privacy-Safe Payload Preview"
        subtitle="Exact anonymized summary JSON eligible for server-side AI context (zero customer IDs, emails, phones, or raw transaction rows)."
        action={
          <button
            type="button"
            onClick={() => {
              const jsonText = JSON.stringify(sanitizedContext, null, 2);
              if (navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(jsonText).then(() => {
                  setCopiedPayload(true);
                  window.setTimeout(() => setCopiedPayload(false), 2000);
                });
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-[#F8F4E9]/15 hover:bg-[#F8F4E9]/25 text-[#F8F4E9] border border-[#F8F4E9]/30 transition-colors whitespace-nowrap"
          >
            {copiedPayload ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Copied JSON</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy JSON</span>
              </>
            )}
          </button>
        }
      >
        <pre className="w-full max-w-full min-w-0 text-[11px] leading-relaxed font-mono bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg p-3.5 whitespace-pre-wrap break-words [overflow-wrap:anywhere] overflow-x-hidden overflow-y-auto max-h-72 text-[#343126]">
          {JSON.stringify(sanitizedContext, null, 2)}
        </pre>
      </PreviewCard>
    </div>
  );
};
