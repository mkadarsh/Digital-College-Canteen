import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  BarChart,
  LineChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  IndianRupee,
  TrendingUp,
  ShoppingBag,
  Calendar,
  Layers,
  BarChart3,
  LineChart as LineChartIcon,
  Sparkles,
  Download,
  Check,
  Building2,
  Coffee,
  Store,
  ArrowUpRight,
  ArrowDownRight,
  Filter,
  X,
  ChevronDown,
  RotateCcw,
} from 'lucide-react';
import { RevenueDayItem, RevenueWeekItem } from '../../types';

interface RevenueTrendsWidgetProps {
  dailyData?: RevenueDayItem[];
  weeklyData?: RevenueWeekItem[];
  collegeName?: string;
  onRefresh?: () => void;
  onDateRangeChange?: (startDate: string, endDate: string, label?: string) => void;
  isLoading?: boolean;
}

type TimeframeMode = '7D' | '14D' | 'WEEKLY' | 'CUSTOM';
type MetricMode = 'COMBINED' | 'REVENUE' | 'ORDERS' | 'OUTLETS';
type ChartStyle = 'AREA' | 'BAR' | 'LINE';

export const RevenueTrendsWidget: React.FC<RevenueTrendsWidgetProps> = ({
  dailyData = [],
  weeklyData = [],
  collegeName = 'CETKR',
  onRefresh,
  onDateRangeChange,
  isLoading = false,
}) => {
  const [timeframe, setTimeframe] = useState<TimeframeMode>('7D');
  const [metricMode, setMetricMode] = useState<MetricMode>('COMBINED');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('AREA');
  const [copiedCsv, setCopiedCsv] = useState(false);

  // Date Range Picker State (aligned with default 7D view)
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [startDate, setStartDate] = useState('2026-08-24');
  const [endDate, setEndDate] = useState('2026-08-30');
  const [dateError, setDateError] = useState<string | null>(null);
  const datePickerRef = useRef<HTMLDivElement>(null);

  // Close date picker popup when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (datePickerRef.current && !datePickerRef.current.contains(event.target as Node)) {
        setIsDatePickerOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Quick Preset Handlers
  const handleSelectPreset = (preset: 'TODAY' | '7D' | '14D' | '30D' | 'THIS_MONTH' | 'LAST_MONTH') => {
    const todayStr = '2026-08-30';
    let s = '2026-08-24';
    let e = todayStr;

    switch (preset) {
      case 'TODAY':
        s = todayStr;
        e = todayStr;
        break;
      case '7D':
        s = '2026-08-24';
        e = todayStr;
        setStartDate(s);
        setEndDate(e);
        setDateError(null);
        setTimeframe('7D');
        setIsDatePickerOpen(false);
        if (onDateRangeChange) onDateRangeChange(s, e, 'Last 7 Days');
        return;
      case '14D':
        s = '2026-08-17';
        e = todayStr;
        setStartDate(s);
        setEndDate(e);
        setDateError(null);
        setTimeframe('14D');
        setIsDatePickerOpen(false);
        if (onDateRangeChange) onDateRangeChange(s, e, 'Last 14 Days');
        return;
      case '30D':
        s = '2026-08-01';
        e = todayStr;
        break;
      case 'THIS_MONTH':
        s = '2026-08-01';
        e = '2026-08-31';
        break;
      case 'LAST_MONTH':
        s = '2026-07-01';
        e = '2026-07-31';
        break;
    }

    setStartDate(s);
    setEndDate(e);
    setDateError(null);
    setTimeframe('CUSTOM');
    setIsDatePickerOpen(false);
    if (onDateRangeChange) onDateRangeChange(s, e, preset === 'TODAY' ? 'Today' : `${s} to ${e}`);
  };

  const handleApplyCustomRange = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!startDate || !endDate) return;
    if (new Date(startDate) > new Date(endDate)) {
      setDateError('Start date cannot be after end date.');
      return;
    }
    setDateError(null);
    setTimeframe('CUSTOM');
    setIsDatePickerOpen(false);
    if (onDateRangeChange) onDateRangeChange(startDate, endDate, `${startDate} to ${endDate}`);
  };

  const handleResetFilter = () => {
    setStartDate('2026-08-24');
    setEndDate('2026-08-30');
    setDateError(null);
    setTimeframe('7D');
    setIsDatePickerOpen(false);
    if (onDateRangeChange) onDateRangeChange('2026-08-24', '2026-08-30', 'Last 7 Days');
  };

  // Active dataset based on timeframe or custom date range filter
  const activeData = useMemo(() => {
    if (timeframe === 'WEEKLY') {
      if (weeklyData && weeklyData.length > 0) return weeklyData;
      return [
        { week: 'W31', label: 'Jul 27 - Aug 02', revenue: 31850, orders: 422, avgTicket: 75.5, growth: 4.8, mainCanteen: 20380, coffeeKiosk: 6690, juiceKiosk: 4780 },
        { week: 'W32', label: 'Aug 03 - Aug 09', revenue: 33420, orders: 445, avgTicket: 75.1, growth: 4.9, mainCanteen: 21390, coffeeKiosk: 7020, juiceKiosk: 5010 },
        { week: 'W33', label: 'Aug 10 - Aug 16', revenue: 35180, orders: 462, avgTicket: 76.1, growth: 5.3, mainCanteen: 22510, coffeeKiosk: 7390, juiceKiosk: 5280 },
        { week: 'W34', label: 'Aug 17 - Aug 23', revenue: 34740, orders: 450, avgTicket: 77.2, growth: -1.3, mainCanteen: 22230, coffeeKiosk: 7290, juiceKiosk: 5220 },
        { week: 'W35', label: 'Aug 24 - Aug 30', revenue: 39040, orders: 505, avgTicket: 77.3, growth: 12.4, mainCanteen: 24980, coffeeKiosk: 8200, juiceKiosk: 5860 },
      ];
    }

    const baseDaily = dailyData && dailyData.length > 0 ? dailyData : [
      { date: '2026-08-17', day: 'Mon', revenue: 4620, orders: 61, avgTicket: 75.7, mainCanteen: 2950, coffeeKiosk: 980, juiceKiosk: 690 },
      { date: '2026-08-18', day: 'Tue', revenue: 5120, orders: 69, avgTicket: 74.2, mainCanteen: 3280, coffeeKiosk: 1080, juiceKiosk: 760 },
      { date: '2026-08-19', day: 'Wed', revenue: 4980, orders: 66, avgTicket: 75.5, mainCanteen: 3190, coffeeKiosk: 1050, juiceKiosk: 740 },
      { date: '2026-08-20', day: 'Thu', revenue: 6450, orders: 84, avgTicket: 76.8, mainCanteen: 4120, coffeeKiosk: 1360, juiceKiosk: 970 },
      { date: '2026-08-21', day: 'Fri', revenue: 7120, orders: 92, avgTicket: 77.4, mainCanteen: 4560, coffeeKiosk: 1510, juiceKiosk: 1050 },
      { date: '2026-08-22', day: 'Sat', revenue: 3450, orders: 42, avgTicket: 82.1, mainCanteen: 2210, coffeeKiosk: 740, juiceKiosk: 500 },
      { date: '2026-08-23', day: 'Sun', revenue: 2980, orders: 36, avgTicket: 82.8, mainCanteen: 1910, coffeeKiosk: 640, juiceKiosk: 430 },
      { date: '2026-08-24', day: 'Mon', revenue: 4850, orders: 64, avgTicket: 75.8, mainCanteen: 3110, coffeeKiosk: 1020, juiceKiosk: 720 },
      { date: '2026-08-25', day: 'Tue', revenue: 5420, orders: 72, avgTicket: 75.3, mainCanteen: 3470, coffeeKiosk: 1140, juiceKiosk: 810 },
      { date: '2026-08-26', day: 'Wed', revenue: 5180, orders: 68, avgTicket: 76.2, mainCanteen: 3320, coffeeKiosk: 1090, juiceKiosk: 770 },
      { date: '2026-08-27', day: 'Thu', revenue: 6890, orders: 89, avgTicket: 77.4, mainCanteen: 4410, coffeeKiosk: 1450, juiceKiosk: 1030 },
      { date: '2026-08-28', day: 'Fri', revenue: 7650, orders: 98, avgTicket: 78.1, mainCanteen: 4890, coffeeKiosk: 1610, juiceKiosk: 1150 },
      { date: '2026-08-29', day: 'Sat', revenue: 3820, orders: 46, avgTicket: 83.0, mainCanteen: 2440, coffeeKiosk: 810, juiceKiosk: 570 },
      { date: '2026-08-30', day: 'Today', revenue: 5230, orders: 68, avgTicket: 76.9, mainCanteen: 3350, coffeeKiosk: 1100, juiceKiosk: 780 },
    ];

    const formatAxisDay = (item: RevenueDayItem, useShortDate: boolean) => {
      if (!useShortDate || !item.date) return item.day;
      const parts = item.date.split('-');
      if (parts.length === 3) {
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const mIdx = parseInt(parts[1], 10) - 1;
        const mLabel = monthNames[mIdx] || parts[1];
        const dNum = parseInt(parts[2], 10);
        return `${dNum} ${mLabel}`;
      }
      return item.day;
    };

    if (timeframe === 'CUSTOM') {
      const parseUTC = (str: string) => {
        const [y, m, d] = str.split('-').map((v) => parseInt(v, 10));
        return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
      };
      const start = parseUTC(startDate);
      const end = parseUTC(endDate);
      if (!isNaN(start.getTime()) && !isNaN(end.getTime()) && start <= end) {
        // Find existing or synthesize days in range
        const result: (RevenueDayItem & { axisLabel: string })[] = [];
        const cur = new Date(start.getTime());
        let count = 0;
        while (cur <= end && count < 62) {
          const dStr = cur.toISOString().split('T')[0];
          const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          const dayName = dStr === '2026-08-30' ? 'Today' : dayNames[cur.getUTCDay()];
          const matched = baseDaily.find((r) => r.date === dStr);
          if (matched) {
            result.push({
              ...matched,
              axisLabel: formatAxisDay(matched, true),
            });
          } else {
            const isWeekend = cur.getUTCDay() === 0 || cur.getUTCDay() === 6;
            const dayHash = cur.getUTCDate() + (cur.getUTCMonth() + 1) * 31;
            const r = isWeekend ? 3400 + (dayHash % 7) * 120 : 5200 + (dayHash % 9) * 280;
            const o = isWeekend ? 42 + (dayHash % 5) * 2 : 68 + (dayHash % 6) * 4;
            const mainRev = Math.round(r * 0.64);
            const coffeeRev = Math.round(r * 0.21);
            const juiceRev = r - mainRev - coffeeRev;
            const item: RevenueDayItem = {
              date: dStr,
              day: `${dayName} ${cur.getUTCDate()}/${cur.getUTCMonth() + 1}`,
              revenue: r,
              orders: o,
              avgTicket: Math.round((r / o) * 10) / 10,
              mainCanteen: mainRev,
              coffeeKiosk: coffeeRev,
              juiceKiosk: juiceRev,
            };
            result.push({
              ...item,
              axisLabel: formatAxisDay(item, true),
            });
          }
          cur.setUTCDate(cur.getUTCDate() + 1);
          count++;
        }
        if (result.length > 0) return result;
      }
      return baseDaily.slice(-7).map((it) => ({ ...it, axisLabel: formatAxisDay(it, false) }));
    }

    if (timeframe === '7D') {
      return baseDaily.slice(-7).map((it) => ({ ...it, axisLabel: formatAxisDay(it, false) }));
    }
    return baseDaily.slice(-14).map((it) => ({ ...it, axisLabel: formatAxisDay(it, true) }));
  }, [timeframe, dailyData, weeklyData, startDate, endDate]);

  // Summary Metrics calculations
  const summaryMetrics = useMemo(() => {
    if (!activeData || activeData.length === 0) {
      return { totalRevenue: 0, totalOrders: 0, avgRevenue: 0, avgTicket: 0, peakLabel: '-', peakValue: 0, growth: 0 };
    }
    const totalRev = activeData.reduce((acc, it) => acc + (it.revenue || 0), 0);
    const totalOrd = activeData.reduce((acc, it) => acc + (it.orders || 0), 0);
    const avgRev = Math.round(totalRev / activeData.length);
    const avgTkt = totalOrd > 0 ? Math.round((totalRev / totalOrd) * 10) / 10 : 0;

    let peak = activeData[0];
    for (const it of activeData) {
      if ((it.revenue || 0) > (peak.revenue || 0)) {
        peak = it;
      }
    }

    const peakName = 'week' in peak ? `${peak.week} (${(peak as any).label})` : (peak as any).day || (peak as any).date || 'Peak';

    // Growth percentage calculation
    let growthRate = 0;
    if (timeframe === 'WEEKLY' && activeData.length >= 2) {
      const last = activeData[activeData.length - 1].revenue || 0;
      const prev = activeData[activeData.length - 2].revenue || 1;
      growthRate = Math.round(((last - prev) / prev) * 1000) / 10;
    } else if (activeData.length >= 2) {
      const half = Math.floor(activeData.length / 2);
      const firstHalf = activeData.slice(0, half).reduce((s, i) => s + i.revenue, 0) || 1;
      const secondHalf = activeData.slice(half).reduce((s, i) => s + i.revenue, 0);
      growthRate = Math.round(((secondHalf - firstHalf) / firstHalf) * 1000) / 10;
    }

    return {
      totalRevenue: totalRev,
      totalOrders: totalOrd,
      avgRevenue: avgRev,
      avgTicket: avgTkt,
      peakLabel: peakName,
      peakValue: peak.revenue || 0,
      growth: growthRate,
    };
  }, [activeData, timeframe]);

  // Export current active view to CSV
  const handleExportCsv = () => {
    try {
      const isWeekly = timeframe === 'WEEKLY';
      const headers = isWeekly
        ? ['Week', 'Period', 'Revenue (INR)', 'Orders', 'Avg Ticket (INR)', 'Growth %', 'Main Canteen (INR)', 'Coffee Kiosk (INR)', 'Juice Kiosk (INR)']
        : ['Date', 'Day', 'Revenue (INR)', 'Orders', 'Avg Ticket (INR)', 'Main Canteen (INR)', 'Coffee Kiosk (INR)', 'Juice Kiosk (INR)'];

      const rows = activeData.map((d: any) =>
        isWeekly
          ? [
              d.week,
              `"${d.label}"`,
              d.revenue,
              d.orders,
              d.avgTicket,
              `${d.growth || 0}%`,
              d.mainCanteen || Math.round(d.revenue * 0.64),
              d.coffeeKiosk || Math.round(d.revenue * 0.21),
              d.juiceKiosk || Math.round(d.revenue * 0.15),
            ]
          : [
              d.date || '',
              d.day || '',
              d.revenue,
              d.orders,
              d.avgTicket,
              d.mainCanteen || Math.round(d.revenue * 0.64),
              d.coffeeKiosk || Math.round(d.revenue * 0.21),
              d.juiceKiosk || Math.round(d.revenue * 0.15),
            ]
      );

      const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      const rangeSuffix = timeframe === 'CUSTOM' ? `${startDate}_to_${endDate}` : timeframe.toLowerCase();
      link.setAttribute('download', `canteen_revenue_trend_${rangeSuffix}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setCopiedCsv(true);
      setTimeout(() => setCopiedCsv(false), 2500);
    } catch (e) {
      console.error('Export CSV failed:', e);
    }
  };

  const formatExactRupees = (val: number) =>
    val.toLocaleString('en-IN', {
      minimumFractionDigits: Number.isInteger(val) ? 0 : 2,
      maximumFractionDigits: 2,
    });

  // Custom Rich Tooltip
  const CustomRevenueTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const dataPoint = payload[0]?.payload || {};
    const isWeekly = timeframe === 'WEEKLY' || Boolean(dataPoint.week);
    const primaryTitle = isWeekly
      ? `${dataPoint.week ? `${dataPoint.week} • ` : ''}${dataPoint.label || label}`
      : `${dataPoint.day && dataPoint.day !== dataPoint.date ? `${dataPoint.day} • ` : ''}${dataPoint.date || label}`;

    const rev = Number(dataPoint.revenue || 0);
    const ord = Number(dataPoint.orders || 0);
    const avgTkt = dataPoint.avgTicket || (ord > 0 ? Math.round((rev / ord) * 10) / 10 : 0);

    const mainRev = dataPoint.mainCanteen ?? Math.round(rev * 0.64);
    const cafeRev = dataPoint.coffeeKiosk ?? Math.round(rev * 0.21);
    const juiceRev = dataPoint.juiceKiosk ?? Math.round(rev * 0.15);

    return (
      <div className="bg-slate-900/95 backdrop-blur-md text-white p-3.5 rounded-2xl shadow-2xl border border-slate-700/70 text-xs min-w-[230px] space-y-2.5 pointer-events-none">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-700/80">
          <div className="font-bold text-slate-100 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{primaryTitle}</span>
          </div>
          {dataPoint.growth !== undefined && (
            <span
              className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                dataPoint.growth >= 0 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
              }`}
            >
              {dataPoint.growth >= 0 ? `+${dataPoint.growth}%` : `${dataPoint.growth}%`}
            </span>
          )}
        </div>

        {/* Core Exact Metrics */}
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-slate-800/90 p-2 rounded-xl border border-amber-500/20">
            <p className="text-[10px] text-slate-400 font-medium">
              {isWeekly ? 'Exact Weekly Total' : 'Exact Daily Revenue'}
            </p>
            <p className="text-sm font-black text-amber-400 font-mono">₹{formatExactRupees(rev)}</p>
          </div>
          <div className="bg-slate-800/90 p-2 rounded-xl border border-indigo-500/20">
            <p className="text-[10px] text-slate-400 font-medium">Orders</p>
            <p className="text-sm font-black text-indigo-300 font-mono">{ord} ord</p>
          </div>
        </div>

        <div className="text-[11px] text-slate-300 flex items-center justify-between px-1">
          <span className="text-slate-400">Average Ticket:</span>
          <span className="font-bold font-mono text-slate-100">₹{avgTkt}</span>
        </div>

        {/* Outlet Breakdown */}
        <div className="pt-2 border-t border-slate-700/80 space-y-1 text-[11px]">
          <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Outlet Breakdown</p>
          <div className="flex items-center justify-between">
            <span className="text-slate-300 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
              Main Canteen
            </span>
            <span className="font-mono font-bold text-slate-200">₹{formatExactRupees(mainRev)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-300 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500 inline-block"></span>
              Coffee Kiosk
            </span>
            <span className="font-mono font-bold text-slate-200">₹{formatExactRupees(cafeRev)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-300 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-sky-500 inline-block"></span>
              Juice Kiosk
            </span>
            <span className="font-mono font-bold text-slate-200">₹{formatExactRupees(juiceRev)}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200 shadow-xs space-y-6">
      {/* Widget Header with College Context, Timeframe Switcher & Date Range Picker */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-white shadow-xs">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
                <span>Revenue & Order Trends</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  {collegeName} Multi-Outlet
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Visualize daily and weekly financial momentum, filter historical orders by custom timeframes, and compare outlet distributions.
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls: Preset Tabs, Date Range Picker Dropdown & CSV Export */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Preset Timeframe Switcher */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setStartDate('2026-08-24');
                setEndDate('2026-08-30');
                setTimeframe('7D');
                if (onDateRangeChange) onDateRangeChange('2026-08-24', '2026-08-30', 'Last 7 Days');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                timeframe === '7D'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 Days
            </button>
            <button
              type="button"
              onClick={() => {
                setStartDate('2026-08-17');
                setEndDate('2026-08-30');
                setTimeframe('14D');
                if (onDateRangeChange) onDateRangeChange('2026-08-17', '2026-08-30', 'Last 14 Days');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                timeframe === '14D'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              14 Days
            </button>
            <button
              type="button"
              onClick={() => {
                setStartDate('2026-07-27');
                setEndDate('2026-08-30');
                setTimeframe('WEEKLY');
                if (onDateRangeChange) onDateRangeChange('2026-07-27', '2026-08-30', 'Weekly (5W)');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                timeframe === 'WEEKLY'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Weekly (5W)
            </button>
          </div>

          {/* Date Range Picker Popover Trigger */}
          <div className="relative" ref={datePickerRef}>
            <button
              type="button"
              onClick={() => setIsDatePickerOpen(!isDatePickerOpen)}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold shadow-2xs transition cursor-pointer ${
                timeframe === 'CUSTOM'
                  ? 'border-amber-300 bg-amber-50 text-amber-900 ring-2 ring-amber-400/20'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="Filter historical trends by custom date range"
            >
              <Calendar className={`w-3.5 h-3.5 ${timeframe === 'CUSTOM' ? 'text-amber-600' : 'text-slate-500'}`} />
              <span>
                {timeframe === 'CUSTOM'
                  ? `${startDate} ~ ${endDate}`
                  : 'Custom Range'}
              </span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {/* Date Range Picker Modal / Dropdown Panel */}
            {isDatePickerOpen && (
              <div className="absolute right-0 mt-2 z-50 w-80 sm:w-88 bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 space-y-4 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center space-x-1.5 text-xs font-black text-slate-900">
                    <Calendar className="w-4 h-4 text-amber-500" />
                    <span>Select Custom Date Range</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDatePickerOpen(false)}
                    className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick Selection Presets */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Quick Presets
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('TODAY')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-800 transition cursor-pointer text-center"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('7D')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-800 transition cursor-pointer text-center"
                    >
                      Last 7 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('14D')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-800 transition cursor-pointer text-center"
                    >
                      Last 14 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('30D')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-800 transition cursor-pointer text-center"
                    >
                      Last 30 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('THIS_MONTH')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-800 transition cursor-pointer text-center"
                    >
                      This Month
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('LAST_MONTH')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-800 transition cursor-pointer text-center"
                    >
                      Last Month
                    </button>
                  </div>
                </div>

                {/* Custom Date Form */}
                <form onSubmit={handleApplyCustomRange} className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        From Date
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        max={endDate || '2026-12-31'}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs font-mono font-medium focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        To Date
                      </label>
                      <input
                        type="date"
                        value={endDate}
                        min={startDate}
                        max="2026-12-31"
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs font-mono font-medium focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                      />
                    </div>
                  </div>

                  {dateError && (
                    <p className="text-[11px] font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      {dateError}
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition cursor-pointer shadow-xs text-center"
                    >
                      Apply Filter
                    </button>
                    <button
                      type="button"
                      onClick={handleResetFilter}
                      className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs transition cursor-pointer"
                      title="Reset filter"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Export to CSV */}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold shadow-2xs transition cursor-pointer"
            title="Export filtered trend data as CSV spreadsheet"
          >
            {copiedCsv ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">Downloaded</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Export CSV</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Active Filter Pill (if custom range active) */}
      {timeframe === 'CUSTOM' && (
        <div className="flex items-center justify-between px-3.5 py-2 rounded-2xl bg-amber-50 border border-amber-200/80 text-xs animate-in fade-in duration-150">
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
            <span className="font-bold text-amber-900">Custom Date Range Filter Applied:</span>
            <span className="font-mono text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded-md font-semibold">
              {startDate} ~ {endDate} ({activeData.length} days)
            </span>
          </div>
          <button
            type="button"
            onClick={handleResetFilter}
            className="flex items-center space-x-1 text-[11px] font-bold text-amber-900 hover:text-amber-950 underline cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Reset to Default (7 Days)</span>
          </button>
        </div>
      )}

      {/* KPI Metric Badges Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Total Revenue */}
        <div className="bg-gradient-to-br from-amber-50 to-orange-50/40 rounded-2xl p-3.5 border border-amber-200/70 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1">
              <IndianRupee className="w-3 h-3 text-amber-600" />
              <span>{timeframe === 'WEEKLY' ? '5-Week' : timeframe === 'CUSTOM' ? `${activeData.length}-Day` : timeframe} Revenue</span>
            </span>
            {summaryMetrics.growth !== 0 && (
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5 ${
                  summaryMetrics.growth >= 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {summaryMetrics.growth >= 0 ? (
                  <ArrowUpRight className="w-3 h-3" />
                ) : (
                  <ArrowDownRight className="w-3 h-3" />
                )}
                {summaryMetrics.growth >= 0 ? `+${summaryMetrics.growth}%` : `${summaryMetrics.growth}%`}
              </span>
            )}
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
            ₹{summaryMetrics.totalRevenue.toLocaleString()}
          </div>
          <p className="text-[10px] text-amber-700/80">
            Avg {timeframe === 'WEEKLY' ? 'Weekly' : 'Daily'}: ₹{summaryMetrics.avgRevenue.toLocaleString()}
          </p>
        </div>

        {/* Total Orders */}
        <div className="bg-gradient-to-br from-indigo-50 to-blue-50/40 rounded-2xl p-3.5 border border-indigo-200/70 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-indigo-800 uppercase tracking-wider flex items-center gap-1">
              <ShoppingBag className="w-3 h-3 text-indigo-600" />
              <span>Total Orders</span>
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
            {summaryMetrics.totalOrders.toLocaleString()}
          </div>
          <p className="text-[10px] text-indigo-700/80">
            {Math.round(summaryMetrics.totalOrders / (activeData.length || 1))} orders / {timeframe === 'WEEKLY' ? 'week' : 'day'}
          </p>
        </div>

        {/* Average Ticket Size */}
        <div className="bg-gradient-to-br from-emerald-50 to-teal-50/40 rounded-2xl p-3.5 border border-emerald-200/70 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-emerald-600" />
              <span>Avg Ticket Size</span>
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
            ₹{summaryMetrics.avgTicket}
          </div>
          <p className="text-[10px] text-emerald-700/80">
            Average customer spend per order
          </p>
        </div>

        {/* Peak Record */}
        <div className="bg-gradient-to-br from-purple-50 to-pink-50/40 rounded-2xl p-3.5 border border-purple-200/70 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-purple-600" />
              <span>Peak Revenue</span>
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
            ₹{summaryMetrics.peakValue.toLocaleString()}
          </div>
          <p className="text-[10px] text-purple-700/80 truncate">
            {summaryMetrics.peakLabel}
          </p>
        </div>
      </div>

      {/* Chart Visual Customizer Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        {/* Metric Mode Filter */}
        <div className="flex items-center space-x-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setMetricMode('COMBINED')}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
              metricMode === 'COMBINED' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Combined (Dual Axis)
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('REVENUE')}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
              metricMode === 'REVENUE' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Revenue Only
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('ORDERS')}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
              metricMode === 'ORDERS' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Orders Only
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('OUTLETS')}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
              metricMode === 'OUTLETS' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Outlet
          </button>
        </div>

        {/* Chart Style Switcher (Area vs Bar vs Line) */}
        {metricMode !== 'COMBINED' && (
          <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setChartStyle('AREA')}
              className={`p-1.5 rounded-lg text-xs transition cursor-pointer ${
                chartStyle === 'AREA' ? 'bg-white text-amber-600 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Area Curve View"
            >
              <Layers className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartStyle('BAR')}
              className={`p-1.5 rounded-lg text-xs transition cursor-pointer ${
                chartStyle === 'BAR' ? 'bg-white text-amber-600 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Bar Chart View"
            >
              <BarChart3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartStyle('LINE')}
              className={`p-1.5 rounded-lg text-xs transition cursor-pointer ${
                chartStyle === 'LINE' ? 'bg-white text-amber-600 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Line Chart View"
            >
              <LineChartIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Main Recharts Canvas */}
      <div className="w-full h-[320px] sm:h-[360px] pt-2">
        <ResponsiveContainer width="100%" height="100%">
          {metricMode === 'COMBINED' ? (
            <ComposedChart data={activeData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="widgetRevenueAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis
                dataKey={timeframe === 'WEEKLY' ? 'week' : 'axisLabel'}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) => `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fontSize: 11, fill: '#6366f1' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) => `${val}`}
              />
              <Tooltip
                content={<CustomRevenueTooltip />}
                cursor={{ stroke: '#f59e0b', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                wrapperStyle={{ outline: 'none', zIndex: 40 }}
              />
              <Legend
                verticalAlign="top"
                align="right"
                wrapperStyle={{ paddingBottom: '12px', fontSize: '11px' }}
              />
              <ReferenceLine
                yAxisId="left"
                y={summaryMetrics.avgRevenue}
                stroke="#94a3b8"
                strokeDasharray="4 4"
                label={{ value: `Avg: ₹${summaryMetrics.avgRevenue}`, fill: '#64748b', fontSize: 10, position: 'insideTopLeft' }}
              />
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="revenue"
                name="Revenue (₹)"
                stroke="#f59e0b"
                strokeWidth={3}
                fillOpacity={1}
                fill="url(#widgetRevenueAreaGrad)"
                dot={{ r: 3.5, fill: '#f59e0b', strokeWidth: 1.5, stroke: '#ffffff' }}
                activeDot={{ r: 7, fill: '#d97706', stroke: '#ffffff', strokeWidth: 2.5 }}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="orders"
                name="Orders (#)"
                stroke="#6366f1"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#6366f1', strokeWidth: 2, stroke: '#ffffff' }}
                activeDot={{ r: 6, fill: '#4338ca', stroke: '#ffffff', strokeWidth: 2 }}
              />
            </ComposedChart>
          ) : metricMode === 'OUTLETS' && chartStyle === 'LINE' ? (
            <LineChart data={activeData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis
                dataKey={timeframe === 'WEEKLY' ? 'week' : 'axisLabel'}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) => `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`}
              />
              <Tooltip
                content={<CustomRevenueTooltip />}
                cursor={{ stroke: '#f59e0b', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                wrapperStyle={{ outline: 'none', zIndex: 40 }}
              />
              <Legend
                verticalAlign="top"
                align="right"
                wrapperStyle={{ paddingBottom: '12px', fontSize: '11px' }}
              />
              <Line
                type="monotone"
                dataKey="mainCanteen"
                name="Main Canteen (₹)"
                stroke="#10b981"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#10b981', strokeWidth: 2, stroke: '#ffffff' }}
                activeDot={{ r: 7, fill: '#059669', stroke: '#ffffff', strokeWidth: 2 }}
              />
              <Line
                type="monotone"
                dataKey="coffeeKiosk"
                name="Coffee Kiosk (₹)"
                stroke="#f59e0b"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#f59e0b', strokeWidth: 2, stroke: '#ffffff' }}
                activeDot={{ r: 7, fill: '#d97706', stroke: '#ffffff', strokeWidth: 2 }}
              />
              <Line
                type="monotone"
                dataKey="juiceKiosk"
                name="Juice Kiosk (₹)"
                stroke="#0ea5e9"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#0ea5e9', strokeWidth: 2, stroke: '#ffffff' }}
                activeDot={{ r: 7, fill: '#0284c7', stroke: '#ffffff', strokeWidth: 2 }}
              />
            </LineChart>
          ) : metricMode === 'OUTLETS' && chartStyle === 'BAR' ? (
            <BarChart data={activeData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis
                dataKey={timeframe === 'WEEKLY' ? 'week' : 'axisLabel'}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) => `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`}
              />
              <Tooltip
                content={<CustomRevenueTooltip />}
                cursor={{ fill: 'rgba(245, 158, 11, 0.08)' }}
                wrapperStyle={{ outline: 'none', zIndex: 40 }}
              />
              <Legend
                verticalAlign="top"
                align="right"
                wrapperStyle={{ paddingBottom: '12px', fontSize: '11px' }}
              />
              <Bar dataKey="mainCanteen" name="Main Canteen (₹)" stackId="outlets" fill="#10b981" />
              <Bar dataKey="coffeeKiosk" name="Coffee Kiosk (₹)" stackId="outlets" fill="#f59e0b" />
              <Bar dataKey="juiceKiosk" name="Juice Kiosk (₹)" stackId="outlets" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
            </BarChart>
          ) : metricMode === 'OUTLETS' ? (
            <AreaChart data={activeData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="widgetMainCanteenGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="widgetCoffeeKioskGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="widgetJuiceKioskGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis
                dataKey={timeframe === 'WEEKLY' ? 'week' : 'axisLabel'}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) => `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`}
              />
              <Tooltip
                content={<CustomRevenueTooltip />}
                cursor={{ stroke: '#f59e0b', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                wrapperStyle={{ outline: 'none', zIndex: 40 }}
              />
              <Legend
                verticalAlign="top"
                align="right"
                wrapperStyle={{ paddingBottom: '12px', fontSize: '11px' }}
              />
              <Area
                type="monotone"
                dataKey="mainCanteen"
                name="Main Canteen (₹)"
                stackId="1"
                stroke="#10b981"
                fill="url(#widgetMainCanteenGrad)"
                activeDot={{ r: 6, fill: '#059669', stroke: '#ffffff', strokeWidth: 2 }}
              />
              <Area
                type="monotone"
                dataKey="coffeeKiosk"
                name="Coffee Kiosk (₹)"
                stackId="1"
                stroke="#f59e0b"
                fill="url(#widgetCoffeeKioskGrad)"
                activeDot={{ r: 6, fill: '#d97706', stroke: '#ffffff', strokeWidth: 2 }}
              />
              <Area
                type="monotone"
                dataKey="juiceKiosk"
                name="Juice Kiosk (₹)"
                stackId="1"
                stroke="#0ea5e9"
                fill="url(#widgetJuiceKioskGrad)"
                activeDot={{ r: 6, fill: '#0284c7', stroke: '#ffffff', strokeWidth: 2 }}
              />
            </AreaChart>
          ) : chartStyle === 'BAR' ? (
            <BarChart data={activeData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis
                dataKey={timeframe === 'WEEKLY' ? 'week' : 'axisLabel'}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) =>
                  metricMode === 'REVENUE'
                    ? `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`
                    : `${val}`
                }
              />
              <Tooltip
                content={<CustomRevenueTooltip />}
                cursor={{ fill: 'rgba(245, 158, 11, 0.08)' }}
                wrapperStyle={{ outline: 'none', zIndex: 40 }}
              />
              <Bar
                dataKey={metricMode === 'REVENUE' ? 'revenue' : 'orders'}
                name={metricMode === 'REVENUE' ? 'Revenue (₹)' : 'Orders (#)'}
                fill={metricMode === 'REVENUE' ? '#f59e0b' : '#6366f1'}
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          ) : chartStyle === 'LINE' ? (
            <LineChart data={activeData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis
                dataKey={timeframe === 'WEEKLY' ? 'week' : 'axisLabel'}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) =>
                  metricMode === 'REVENUE'
                    ? `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`
                    : `${val}`
                }
              />
              <Tooltip
                content={<CustomRevenueTooltip />}
                cursor={{ stroke: metricMode === 'REVENUE' ? '#f59e0b' : '#6366f1', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                wrapperStyle={{ outline: 'none', zIndex: 40 }}
              />
              <Line
                type="monotone"
                dataKey={metricMode === 'REVENUE' ? 'revenue' : 'orders'}
                name={metricMode === 'REVENUE' ? 'Revenue (₹)' : 'Orders (#)'}
                stroke={metricMode === 'REVENUE' ? '#f59e0b' : '#6366f1'}
                strokeWidth={3}
                dot={{ r: 4.5, fill: metricMode === 'REVENUE' ? '#f59e0b' : '#6366f1', strokeWidth: 2, stroke: '#ffffff' }}
                activeDot={{ r: 7, fill: metricMode === 'REVENUE' ? '#d97706' : '#4338ca', stroke: '#ffffff', strokeWidth: 2.5 }}
              />
            </LineChart>
          ) : (
            <AreaChart data={activeData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="widgetSingleAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor={metricMode === 'REVENUE' ? '#f59e0b' : '#6366f1'}
                    stopOpacity={0.4}
                  />
                  <stop
                    offset="95%"
                    stopColor={metricMode === 'REVENUE' ? '#f59e0b' : '#6366f1'}
                    stopOpacity={0.02}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis
                dataKey={timeframe === 'WEEKLY' ? 'week' : 'axisLabel'}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) =>
                  metricMode === 'REVENUE'
                    ? `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`
                    : `${val}`
                }
              />
              <Tooltip
                content={<CustomRevenueTooltip />}
                cursor={{ stroke: metricMode === 'REVENUE' ? '#f59e0b' : '#6366f1', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                wrapperStyle={{ outline: 'none', zIndex: 40 }}
              />
              <Area
                type="monotone"
                dataKey={metricMode === 'REVENUE' ? 'revenue' : 'orders'}
                name={metricMode === 'REVENUE' ? 'Revenue (₹)' : 'Orders (#)'}
                stroke={metricMode === 'REVENUE' ? '#f59e0b' : '#6366f1'}
                strokeWidth={3}
                fillOpacity={1}
                fill="url(#widgetSingleAreaGrad)"
                dot={{ r: 4, fill: metricMode === 'REVENUE' ? '#f59e0b' : '#6366f1', strokeWidth: 2, stroke: '#ffffff' }}
                activeDot={{ r: 7, fill: metricMode === 'REVENUE' ? '#d97706' : '#4338ca', stroke: '#ffffff', strokeWidth: 2.5 }}
              />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Outlet Distribution Footer Bar */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-slate-500 font-medium">
          <Store className="w-4 h-4 text-slate-400" />
          <span>Campus Outlet Share:</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <span className="font-semibold text-slate-700">Main Canteen:</span>
            <span className="font-mono font-bold text-slate-900">~64%</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
            <span className="font-semibold text-slate-700">Coffee Kiosk:</span>
            <span className="font-mono font-bold text-slate-900">~21%</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-500"></span>
            <span className="font-semibold text-slate-700">Juice Kiosk:</span>
            <span className="font-mono font-bold text-slate-900">~15%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
