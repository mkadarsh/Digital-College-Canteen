import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  TrendingUp,
  TrendingDown,
  Minus,
  RefreshCw,
  Calendar,
  ArrowRight,
  AlertCircle,
  Lightbulb,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

interface AIGrowthIndicatorProps {
  startDate: string;
  endDate: string;
  rangeLabel?: string;
  initialComparison?: any;
}

interface ComparisonSnapshot {
  currentPeriod: {
    startDate: string;
    endDate: string;
    days: number;
    totalRevenue: number;
    totalOrders: number;
    avgDailyRevenue: number;
    avgTicket: number;
    peakDay: { date: string; day: string; revenue: number } | null;
  };
  previousPeriod: {
    startDate: string;
    endDate: string;
    days: number;
    totalRevenue: number;
    totalOrders: number;
    avgDailyRevenue: number;
    avgTicket: number;
  };
  revenueDelta: number;
  percentageChange: number;
  ordersDelta: number;
  ordersPercentageChange: number;
  direction: 'UP' | 'DOWN' | 'FLAT';
}

interface AIInsightSnapshot {
  headline: string;
  summary: string;
  keyDriver: string;
  recommendation: string;
  sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  model: string;
}

function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = months[parseInt(parts[1], 10) - 1] || parts[1];
  const d = parseInt(parts[2], 10);
  return `${d} ${m}`;
}

export const AIGrowthIndicator: React.FC<AIGrowthIndicatorProps> = ({
  startDate,
  endDate,
  rangeLabel,
  initialComparison,
}) => {
  const { user } = useAuth();
  const [comparison, setComparison] = useState<ComparisonSnapshot | null>(initialComparison || null);
  const [aiInsight, setAiInsight] = useState<AIInsightSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const requestSeqRef = React.useRef(0);

  const fetchGrowthAnalysis = useCallback(
    async (forceRefresh = false) => {
      if (!user) return;
      const seq = ++requestSeqRef.current;
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await api.getAdminAiGrowth({
          startDate,
          endDate,
          forceRefresh,
        });
        if (seq !== requestSeqRef.current) return;
        if (res.success && res.data) {
          setComparison(res.data.comparison);
          setAiInsight(res.data.aiInsight);
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        if (err instanceof ApiError && err.data?.data?.comparison) {
          setComparison(err.data.data.comparison);
        }
        setErrorMsg(err?.message || 'Unable to fetch AI growth insight right now.');
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [user, startDate, endDate]
  );

  useEffect(() => {
    if (!user) return;
    fetchGrowthAnalysis(false);
  }, [user, fetchGrowthAnalysis]);

  useEffect(() => {
    if (
      initialComparison &&
      initialComparison.currentPeriod?.startDate === startDate &&
      initialComparison.currentPeriod?.endDate === endDate
    ) {
      setComparison(initialComparison);
    }
  }, [initialComparison, startDate, endDate]);

  const pct = comparison?.percentageChange ?? 0;
  const delta = comparison?.revenueDelta ?? 0;
  const isUp = pct > 0.2;
  const isDown = pct < -0.2;

  const badgeColors = isUp
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : isDown
    ? 'bg-rose-50 text-rose-700 border-rose-200'
    : 'bg-slate-100 text-slate-700 border-slate-200';

  const currRangeStr = comparison
    ? `${formatShortDate(comparison.currentPeriod.startDate)} – ${formatShortDate(comparison.currentPeriod.endDate)}`
    : `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`;

  const prevRangeStr = comparison
    ? `${formatShortDate(comparison.previousPeriod.startDate)} – ${formatShortDate(comparison.previousPeriod.endDate)}`
    : 'Previous Period';

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-slate-900 tracking-tight">
                AI Revenue Growth Indicator
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                {rangeLabel || `${comparison?.currentPeriod.days || 7}-Day Window`}
              </span>
            </div>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
              <Calendar className="w-3 h-3 text-slate-400" />
              <span>
                Comparing <strong className="text-slate-700">{currRangeStr}</strong> vs prior{' '}
                <strong className="text-slate-700">{prevRangeStr}</strong>
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {comparison && (
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm font-black font-mono ${badgeColors}`}
            >
              {isUp ? (
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              ) : isDown ? (
                <TrendingDown className="w-4 h-4 text-rose-600" />
              ) : (
                <Minus className="w-4 h-4 text-slate-500" />
              )}
              <span>{pct > 0 ? `+${pct}%` : `${pct}%`}</span>
              <span className="text-[11px] font-semibold opacity-80">
                ({delta >= 0 ? `+₹${Math.abs(delta).toLocaleString('en-IN')}` : `-₹${Math.abs(delta).toLocaleString('en-IN')}`})
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => fetchGrowthAnalysis(true)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            title="Refresh AI revenue growth comparison"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-indigo-600' : 'text-slate-500'}`} />
            <span className="hidden sm:inline">{isLoading ? 'Analyzing...' : 'Refresh AI'}</span>
          </button>
        </div>
      </div>

      {/* Content Grid: Period Numbers + AI Insight */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Period Comparison Metrics */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-3">
          <div className="bg-slate-50/90 rounded-2xl p-3.5 border border-slate-200/80 flex flex-col justify-between space-y-1.5">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Selected Period
              </span>
              <span className="text-[11px] font-semibold text-slate-600">{currRangeStr}</span>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-slate-900 font-mono">
                ₹{(comparison?.currentPeriod.totalRevenue ?? 0).toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-slate-500">
                {comparison?.currentPeriod.totalOrders ?? 0} orders • Avg ₹
                {(comparison?.currentPeriod.avgDailyRevenue ?? 0).toLocaleString('en-IN')}/day
              </div>
            </div>
          </div>

          <div className="bg-slate-50/60 rounded-2xl p-3.5 border border-slate-200/70 flex flex-col justify-between space-y-1.5">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Previous Period
              </span>
              <span className="text-[11px] font-semibold text-slate-600">{prevRangeStr}</span>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-slate-700 font-mono">
                ₹{(comparison?.previousPeriod.totalRevenue ?? 0).toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-slate-500">
                {comparison?.previousPeriod.totalOrders ?? 0} orders • Avg ₹
                {(comparison?.previousPeriod.avgDailyRevenue ?? 0).toLocaleString('en-IN')}/day
              </div>
            </div>
          </div>
        </div>

        {/* AI Narrative Panel */}
        <div className="lg:col-span-7 bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/50 rounded-2xl p-4 border border-indigo-200/70 flex flex-col justify-between space-y-2.5">
          {isLoading ? (
            <div className="space-y-2.5 animate-pulse py-1">
              <div className="h-4 bg-indigo-100 rounded w-2/3" />
              <div className="h-3 bg-slate-100 rounded w-full" />
              <div className="h-3 bg-slate-100 rounded w-5/6" />
            </div>
          ) : errorMsg ? (
            <div className="flex items-start justify-between gap-3 text-xs">
              <div className="flex items-start gap-2 text-amber-800">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">AI narrative unavailable</p>
                  <p className="text-slate-600">{errorMsg}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => fetchGrowthAnalysis(true)}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold text-[11px] shrink-0 hover:bg-indigo-700 transition cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : aiInsight ? (
            <>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>{aiInsight.headline}</span>
                  </span>
                  <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-100/70 px-2 py-0.5 rounded-md shrink-0">
                    Orders {comparison && comparison.ordersPercentageChange >= 0 ? `+${comparison.ordersPercentageChange}%` : `${comparison?.ordersPercentageChange ?? 0}%`}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{aiInsight.summary}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-indigo-100/80 text-[11px]">
                <div className="flex items-start gap-1.5 text-slate-700">
                  <ArrowRight className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900">Driver:</strong> {aiInsight.keyDriver}
                  </span>
                </div>
                <div className="flex items-start gap-1.5 text-slate-700">
                  <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900">Action:</strong> {aiInsight.recommendation}
                  </span>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
