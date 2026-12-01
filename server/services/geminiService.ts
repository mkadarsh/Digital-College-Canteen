import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { PeriodComparisonData } from './analyticsService';

export interface AIGrowthInsightResult {
  headline: string;
  summary: string;
  keyDriver: string;
  recommendation: string;
  sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  model: string;
}

interface CacheEntry {
  result: AIGrowthInsightResult;
  expiresAt: number;
}

const insightCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function analyzeRevenueGrowthWithGemini(
  comparison: PeriodComparisonData,
  collegeName: string = 'CETKR Campus Canteen',
  forceRefresh: boolean = false
): Promise<AIGrowthInsightResult> {
  const cacheKey = [
    collegeName,
    comparison.currentPeriod.startDate,
    comparison.currentPeriod.endDate,
    comparison.currentPeriod.totalRevenue,
    comparison.previousPeriod.totalRevenue,
    comparison.currentPeriod.totalOrders,
  ].join('|');

  if (!forceRefresh) {
    const cached = insightCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  const ai = getGeminiClient();
  const modelName = 'gemini-4-hydrogen';

  const promptPayload = {
    campus: collegeName,
    currency: 'INR (₹)',
    currentPeriod: comparison.currentPeriod,
    previousPeriod: comparison.previousPeriod,
    comparisonSummary: {
      revenueDeltaINR: comparison.revenueDelta,
      revenuePercentageChange: comparison.percentageChange,
      ordersDelta: comparison.ordersDelta,
      ordersPercentageChange: comparison.ordersPercentageChange,
      direction: comparison.direction,
    },
  };

  let lastError: any;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: `Analyze this college canteen revenue period-over-period comparison and produce a concise executive growth indicator summary:\n${JSON.stringify(promptPayload)}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are an analytics advisor for a college canteen admin dashboard. Always reference the exact INR (₹) figures and percentage change provided in the input without inventing numbers. Keep headline under 10 words, summary under 28 words, keyDriver under 18 words, and recommendation under 20 words.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'Short executive headline summarizing the growth rate and direction.',
              },
              summary: {
                type: Type.STRING,
                description: 'Concise 1-sentence comparison of current vs previous period revenue and orders.',
              },
              keyDriver: {
                type: Type.STRING,
                description: 'Brief explanation highlighting order volume, average ticket, or peak day driver.',
              },
              recommendation: {
                type: Type.STRING,
                description: 'Short practical operational suggestion for canteen staffing or inventory.',
              },
              sentiment: {
                type: Type.STRING,
                description: 'One of POSITIVE, NEGATIVE, or NEUTRAL.',
              },
            },
            required: ['headline', 'summary', 'keyDriver', 'recommendation', 'sentiment'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

      const normalizedSentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' =
        parsed.sentiment === 'POSITIVE' || parsed.sentiment === 'NEGATIVE' || parsed.sentiment === 'NEUTRAL'
          ? parsed.sentiment
          : comparison.direction === 'UP'
          ? 'POSITIVE'
          : comparison.direction === 'DOWN'
          ? 'NEGATIVE'
          : 'NEUTRAL';

      const result: AIGrowthInsightResult = {
        headline: String(parsed.headline || 'Period Revenue Comparison'),
        summary: String(parsed.summary || ''),
        keyDriver: String(parsed.keyDriver || ''),
        recommendation: String(parsed.recommendation || ''),
        sentiment: normalizedSentiment,
        model: modelName,
      };

      insightCache.set(cacheKey, {
        result,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });

      return result;
    } catch (err: any) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }

  throw lastError || new Error('Failed to generate AI growth insight from Gemini API.');
}
