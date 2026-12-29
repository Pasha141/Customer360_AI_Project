import type { Express, NextFunction, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import type { AuthenticatedRequest } from './authService.ts';

export const GEMINI_MODEL = 'gemini-4-hydrogen';

const PII_KEYS = new Set([
  'customerid',
  'customer_id',
  'customerids',
  'email',
  'phone',
  'mobile',
  'address',
  'rawrows',
  'cleanedrows',
  'topwhales',
  'scoredcustomers',
]);

export function scrubPiiFromString(input: string): string {
  return input
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/(?:\+?\d[\d\s\-()]{7,}\d)/g, (match) =>
      /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(match.trim()) ||
      /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(match.trim())
        ? match
        : '[REDACTED_PHONE]'
    )
    .replace(/\b(?:CUST[-_]?\d+|C\d{3,})\b/gi, '[REDACTED_ID]');
}

export function sanitizeContext(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return scrubPiiFromString(value);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 30).map((item) => sanitizeContext(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (PII_KEYS.has(k.toLowerCase())) continue;
      out[k] = sanitizeContext(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function getConfiguredApiKey(): string | null {
  const raw = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') return null;
  return raw;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const DEFAULT_AI_RATE_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_AI_RATE_MAX_REQUESTS = 40;
const AI_TIMEOUT_MS = 90000;

export function getAiClientIp(req: Request): string {
  const ip = (req.ip || req.socket?.remoteAddress || 'unknown').trim();
  return ip ? ip.slice(0, 64) : 'unknown';
}

function sendAiError(res: Response, err: unknown, label: string): void {
  const message = err instanceof Error ? err.message : `Upstream Gemini ${label} request failed.`;
  if (message === 'AI_TIMEOUT') {
    res.status(504).json({ error: `Gemini ${label} request timed out.`, code: 'GEMINI_TIMEOUT' });
    return;
  }
  if (message.includes('"code":503') || message.includes('UNAVAILABLE') || message.includes('high demand')) {
    res.status(503).json({
      error: 'Gemini AI is experiencing temporary upstream high demand. All deterministic analytics remain active; please retry shortly.',
      code: 'GEMINI_HIGH_DEMAND',
    });
    return;
  }
  res.status(502).json({ error: message, code: 'GEMINI_UPSTREAM_ERROR' });
}

async function generateWithTimeout(ai: GoogleGenAI, prompt: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('AI_TIMEOUT'));
        }, AI_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type AuthMiddleware = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => void;

export interface AiRouteOptions {
  generateText?: (prompt: string) => Promise<string>;
  rateWindowMs?: number;
  rateMaxRequests?: number;
}

export function registerAiRoutes(
  app: Express,
  requireAuth: AuthMiddleware,
  options: AiRouteOptions = {}
): void {
  const rateWindowMs = options.rateWindowMs ?? DEFAULT_AI_RATE_WINDOW_MS;
  const rateMaxRequests = options.rateMaxRequests ?? DEFAULT_AI_RATE_MAX_REQUESTS;
  const aiRateLimitStore = new Map<string, number[]>();

  const enforceAiRateLimit = (req: Request, res: Response): boolean => {
    const key = `ai:${getAiClientIp(req)}`;
    const now = Date.now();
    const recent = (aiRateLimitStore.get(key) ?? []).filter((ts) => now - ts < rateWindowMs);
    if (recent.length >= rateMaxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((rateWindowMs - (now - oldest)) / 1000));
      aiRateLimitStore.set(key, recent);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `AI request limit reached. Please try again in ${retryAfterSec} seconds.`,
        code: 'RATE_LIMITED',
        retryAfterSec,
      });
      return false;
    }
    recent.push(now);
    aiRateLimitStore.set(key, recent);
    return true;
  };

  const runPrompt = async (res: Response, prompt: string, label: string): Promise<string | null> => {
    if (options.generateText) {
      return options.generateText(prompt);
    }
    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      res.status(503).json({
        error:
          label === 'insights'
            ? 'GEMINI_API_KEY is not configured in the server environment. Set it in Settings > Secrets to enable live Gemini AI responses.'
            : 'GEMINI_API_KEY is not configured in the server environment.',
        code: 'GEMINI_UNAVAILABLE',
      });
      return null;
    }
    const ai = createGeminiClient(apiKey);
    const response = await generateWithTimeout(ai, prompt);
    return (response.text ?? '').trim();
  };

  app.use('/api/ai', requireAuth);

  app.post('/api/ai/insights', async (req: AuthenticatedRequest, res: Response) => {
    if (!enforceAiRateLimit(req, res)) return;
    const body = (req.body ?? {}) as {
      question?: unknown;
      history?: unknown;
      dataPeriod?: unknown;
      activeFilters?: unknown;
      analyticsContext?: unknown;
    };
    const question = typeof body.question === 'string'
      ? scrubPiiFromString(body.question.trim()).slice(0, 1500)
      : '';
    if (!question) {
      res.status(400).json({ error: 'Please provide an analytics question.', code: 'BAD_REQUEST' });
      return;
    }

    const sanitizedContext = sanitizeContext(body.analyticsContext ?? {});
    const sanitizedHistory = Array.isArray(body.history)
      ? body.history.slice(-6).map((turn: unknown) => {
          const t = (turn ?? {}) as { role?: unknown; content?: unknown };
          return {
            role: t.role === 'assistant' ? 'assistant' : 'user',
            content: typeof t.content === 'string' ? scrubPiiFromString(t.content).slice(0, 600) : '',
          };
        })
      : [];
    const dataPeriod = typeof body.dataPeriod === 'string'
      ? scrubPiiFromString(body.dataPeriod).slice(0, 120)
      : 'Active dataset timeline';
    const activeFilters = sanitizeContext(body.activeFilters ?? {});

    const prompt = [
      'You are Customer360 AI, a senior retail & RFM business intelligence analyst.',
      'Answer the user question strictly using the aggregated, non-PII dataset metrics JSON below.',
      'Rules:',
      '1. Start by stating Data Period and Active Filters used.',
      '2. Explicitly separate "Verified Data Facts:" (exact numbers & currency from JSON) from "AI Interpretation & Recommended Actions:".',
      '3. If a metric or column (such as Category, City, State, PaymentMethod, StockCode) is absent or marked unavailable, state that clearly and honestly.',
      '4. Never invent figures or cite synthetic demo data as real DMart financials.',
      '',
      `DATA PERIOD: ${dataPeriod}`,
      `ACTIVE FILTERS: ${JSON.stringify(activeFilters)}`,
      '',
      'AGGREGATED ANALYTICS JSON:',
      JSON.stringify(sanitizedContext, null, 2),
      sanitizedHistory.length > 0
        ? `\nCONVERSATION HISTORY:\n${JSON.stringify(sanitizedHistory, null, 2)}`
        : '',
      '',
      `USER QUESTION: ${question}`,
    ].join('\n');

    try {
      const text = await runPrompt(res, prompt, 'insights');
      if (text === null) return;
      if (!text) {
        res.status(502).json({
          error: 'Gemini returned an empty response.',
          code: 'GEMINI_EMPTY_RESPONSE',
        });
        return;
      }
      res.json({
        answer: text,
        model: GEMINI_MODEL,
      });
    } catch (err) {
      sendAiError(res, err, 'insights');
    }
  });

  app.post('/api/ai/analyst', async (req: AuthenticatedRequest, res: Response) => {
    if (!enforceAiRateLimit(req, res)) return;
    const body = (req.body ?? {}) as {
      dataPeriod?: unknown;
      activeFilters?: unknown;
      analyticsContext?: unknown;
    };

    const sanitizedContext = sanitizeContext(body.analyticsContext ?? {});
    const dataPeriod = typeof body.dataPeriod === 'string'
      ? scrubPiiFromString(body.dataPeriod).slice(0, 120)
      : 'Active dataset timeline';
    const activeFilters = sanitizeContext(body.activeFilters ?? {});

    const prompt = [
      'You are Customer360 AI Business Analyst.',
      'Produce a concise JSON array of 9 structured findings covering these 9 areas in order:',
      '1. Revenue & Growth Momentum',
      '2. Customer Acquisition & Repeat Retention',
      '3. 11-Segment Lifecycle Performance',
      '4. High-Value & Declining Accounts',
      '5. Product Performance & Returns Impact',
      '6. Regional, State & City Footprint',
      '7. Pareto 80/20 Revenue Concentration',
      '8. Churn Risk & Reorder Cadence Alerts',
      '9. Revenue Expansion & Cross-Sell Opportunities',
      'Each item MUST be JSON with keys: areaNumber (1-9), whatHappened (string), aiInterpretation (string), recommendedActions (array of 2 concise strings).',
      'Ground every claim strictly in the JSON metrics; never invent numbers. Return valid JSON only.',
      `DATA PERIOD: ${dataPeriod} | ACTIVE FILTERS: ${JSON.stringify(activeFilters)}`,
      JSON.stringify(sanitizedContext, null, 2),
    ].join('\n');

    try {
      const rawText = await runPrompt(res, prompt, 'analyst');
      if (rawText === null) return;
      const jsonMatch = rawText.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        res.status(502).json({ error: 'Gemini analyst response was not valid JSON array.', code: 'BAD_AI_JSON' });
        return;
      }
      const parsed = JSON.parse(jsonMatch[0]);
      res.json({ findings: parsed, model: GEMINI_MODEL });
    } catch (err) {
      sendAiError(res, err, 'analyst');
    }
  });

  app.post('/api/ai/strategy', async (req: AuthenticatedRequest, res: Response) => {
    if (!enforceAiRateLimit(req, res)) return;
    const body = (req.body ?? {}) as {
      segmentContext?: unknown;
      simulationParams?: unknown;
    };

    const segCtx = sanitizeContext(body.segmentContext ?? {});
    const simCtx = sanitizeContext(body.simulationParams ?? {});
    const prompt = [
      'You are Customer360 AI Marketing Strategist.',
      'Return a valid JSON object with keys: channelMix (string), offerDesign (string), timingCadence (string), rationale (string), actionPlan (array of 3 concise strings).',
      'Use only the aggregated non-PII segment and simulation parameters below; never invent customer counts or financial results.',
      `SEGMENT STATS: ${JSON.stringify(segCtx)}`,
      `SIMULATION INPUTS: ${JSON.stringify(simCtx)}`,
    ].join('\n');

    try {
      const rawText = await runPrompt(res, prompt, 'strategy');
      if (rawText === null) return;
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        res.status(502).json({ error: 'Gemini strategy response was not valid JSON.', code: 'BAD_AI_JSON' });
        return;
      }
      const parsed = JSON.parse(jsonMatch[0]);
      res.json({ strategy: parsed, model: GEMINI_MODEL });
    } catch (err) {
      sendAiError(res, err, 'strategy');
    }
  });

  app.post('/api/ai/diagnostics', async (req: AuthenticatedRequest, res: Response) => {
    if (!enforceAiRateLimit(req, res)) return;
    const body = (req.body ?? {}) as {
      diagnosticSummary?: unknown;
    };

    const sanitizedDiag = sanitizeContext(body.diagnosticSummary ?? {});
    const prompt = [
      'You are Customer360 AI Chief Data & Commercial Diagnostician.',
      'Given the verified aggregated diagnostic facts below, return a strict JSON object with keys:',
      '- executiveSummary (string, 2-3 sentences)',
      '- aiHypotheses (array of 3 concise root-cause hypotheses clearly distinct from verified facts)',
      '- aiRecommendations (array of 4 actionable, concrete business solutions tied to the metrics)',
      'Never invent numbers or contradict verified statistics. Return valid JSON only.',
      JSON.stringify(sanitizedDiag, null, 2),
    ].join('\n');

    try {
      const rawText = await runPrompt(res, prompt, 'diagnostics');
      if (rawText === null) return;
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        res.status(502).json({ error: 'Gemini diagnostics response was not valid JSON.', code: 'BAD_AI_JSON' });
        return;
      }
      const parsed = JSON.parse(jsonMatch[0]);
      res.json({ enrichment: parsed, model: GEMINI_MODEL });
    } catch (err) {
      sendAiError(res, err, 'diagnostics');
    }
  });
}
