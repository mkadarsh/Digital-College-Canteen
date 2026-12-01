import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import { DashboardMetrics, DashboardCharts, SystemSettings, CanteenStatus } from '../../types';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import { TenantSwitcher } from '../../components/common/TenantSwitcher';
import { RevenueTrendsWidget } from '../../components/admin/RevenueTrendsWidget';
import { AIGrowthIndicator } from '../../components/admin/AIGrowthIndicator';
import { useTenant } from '../../context/TenantContext';
import { useAuth } from '../../context/AuthContext';

import {
  LayoutDashboard,
  IndianRupee,
  ShoppingBag,
  Clock,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Package,
  RefreshCw,
  Plus,
  User,
  Check,
  X,
  Building2,
  QrCode,
  Search,
  ExternalLink,
  Flame,
  Zap,
  Coffee,
  Utensils,
  CreditCard,
  Wallet,
  Sparkles,
  PieChart as PieChartIcon,
  Download,
  FileSpreadsheet,
  Calendar,
  ToggleLeft,
  ToggleRight,
  ShieldCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
  Legend,
  AreaChart,
  Area,
  ReferenceLine,
} from 'recharts';

export const AdminDashboard: React.FC = () => {
  const { user } = useAuth();
  const { currentCollege, currentCanteen, availableColleges, availableCanteens, switchTenant, isGlobalAdmin, isCollegeAdmin } = useTenant();
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [charts, setCharts] = useState<DashboardCharts | null>(null);
  const [lowStockItems, setLowStockItems] = useState<any[]>([]);
  const [pendingCounterOrders, setPendingCounterOrders] = useState<any[]>([]);
  const [tenantComparison, setTenantComparison] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [restockItemId, setRestockItemId] = useState<string | null>(null);
  const [restockQty, setRestockQty] = useState(20);
  const authFailedRef = useRef(false);

  // Active chart view states
  const [revenueMetricView, setRevenueMetricView] = useState<'revenue' | 'orders' | 'combined'>('combined');
  const [revenueChartStyle, setRevenueChartStyle] = useState<'line' | 'bar' | 'area'>('line');
  const [hourlyViewFilter, setHourlyViewFilter] = useState<'all' | 'peaks_only'>('all');
  const [hourlyChartType, setHourlyChartType] = useState<'bar' | 'line'>('bar');

  // Counter Payment Confirmation Modal State
  const [confirmOrder, setConfirmOrder] = useState<any | null>(null);
  const [cashierNotes, setCashierNotes] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmedReceipt, setConfirmedReceipt] = useState<any | null>(null);
  const [counterSearch, setCounterSearch] = useState('');

  // CSV Report Export State
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);

  // Weekend Operation Override State
  const [systemSettings, setSystemSettings] = useState<SystemSettings | null>(null);
  const [canteenStatus, setCanteenStatus] = useState<CanteenStatus | null>(null);
  const [isTogglingWeekend, setIsTogglingWeekend] = useState(false);
  const [weekendMessage, setWeekendMessage] = useState<string | null>(null);

  // Selected Date Range State for Revenue Trends & AI Growth Indicator
  const [selectedDateRange, setSelectedDateRange] = useState<{
    startDate: string;
    endDate: string;
    label: string;
  }>({
    startDate: '2026-08-24',
    endDate: '2026-08-30',
    label: 'Last 7 Days',
  });
  const [periodComparison, setPeriodComparison] = useState<any | null>(null);

  const fetchDashboardData = useCallback(async () => {
    if (!user || authFailedRef.current) return;
    try {
      const [res, settingsRes, statusRes, tenantCompRes] = await Promise.all([
        api.getAdminDashboard({
          startDate: selectedDateRange.startDate,
          endDate: selectedDateRange.endDate,
        }),
        api.getAdminSettings().catch(() => null),
        api.getCanteenStatus().catch(() => null),
        api.getTenantComparison().catch(() => null),
      ]);
      if (res.success) {
        setMetrics(res.data.metrics);
        setCharts(res.data.charts);
        if (res.data.periodComparison) {
          setPeriodComparison(res.data.periodComparison);
        }
        setLowStockItems(res.data.lowStockItems || []);
        setPendingCounterOrders(res.data.pendingCounterOrders || []);
      }
      if (settingsRes?.success) {
        setSystemSettings(settingsRes.data.settings);
        if (settingsRes.data.canteenStatus) {
          setCanteenStatus(settingsRes.data.canteenStatus);
        }
      }
      if (statusRes?.success) {
        setCanteenStatus(statusRes.data);
      }
      if (tenantCompRes?.success) {
        setTenantComparison(tenantCompRes.data);
      }
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        authFailedRef.current = true;
        return;
      }
      if (err instanceof ApiError && err.code === 'ABORTED') {
        return;
      }
      console.warn('Admin dashboard load warning:', err?.message || err);
    } finally {
      setIsLoading(false);
    }
  }, [user, selectedDateRange.startDate, selectedDateRange.endDate]);

  const handleDateRangeFilter = useCallback(async (sDate: string, eDate: string, label?: string) => {
    setSelectedDateRange({
      startDate: sDate,
      endDate: eDate,
      label: label || `${sDate} ~ ${eDate}`,
    });
    if (!user || authFailedRef.current) return;
    try {
      const res = await api.getAdminDashboard({ startDate: sDate, endDate: eDate });
      if (res.success && res.data?.charts) {
        setCharts(res.data.charts);
        if (res.data.metrics) {
          setMetrics(res.data.metrics);
        }
        if (res.data.periodComparison) {
          setPeriodComparison(res.data.periodComparison);
        }
      }
    } catch (err) {
      console.warn('Custom date range fetch warning:', err);
    }
  }, [user]);


  const handleToggleWeekendOperation = async () => {
    setIsTogglingWeekend(true);
    try {
      const nextState = !systemSettings?.enableWeekendOperation;
      const res = await api.toggleWeekendOperation(nextState);
      if (res.success) {
        setSystemSettings(res.data.settings);
        if (res.data.canteenStatus) {
          setCanteenStatus(res.data.canteenStatus);
        }
        setWeekendMessage(res.message);
        setTimeout(() => setWeekendMessage(null), 4000);
        await fetchDashboardData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to toggle weekend operation');
    } finally {
      setIsTogglingWeekend(false);
    }
  };

  useEffect(() => {
    authFailedRef.current = false;
    if (!user) return;
    fetchDashboardData();
    const interval = setInterval(fetchDashboardData, 5000);
    return () => clearInterval(interval);
  }, [user, fetchDashboardData]);

  const handleRestock = async (itemId: string) => {
    try {
      await api.adjustInventory({
        menuItemId: itemId,
        delta: restockQty,
        reason: 'Quick restock from admin dashboard',
      });
      setRestockItemId(null);
      await fetchDashboardData();
    } catch (err: any) {
      alert(err.message || 'Failed to restock item');
    }
  };

  const handleConfirmCounterPayment = async () => {
    if (!confirmOrder) return;
    setIsConfirming(true);
    try {
      // Payment id or order id
      const paymentOrOrderId = confirmOrder.paymentId || confirmOrder.id;
      const res = await api.confirmAdminCounterPayment(paymentOrOrderId, {
        notes: cashierNotes || 'Admin Counter Cash Payment Confirmed',
        counterId: 'Admin-Desk-1',
      });

      if (res.success) {
        setConfirmedReceipt(res.data);
        setConfirmOrder(null);
        setCashierNotes('');
        await fetchDashboardData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to confirm counter payment.');
    } finally {
      setIsConfirming(false);
    }
  };

  // CSV Report Export Handler for Financial Reconciliation
  const handleDownloadReport = () => {
    if (!charts) {
      alert('Chart and metrics data is currently loading. Please try again in a moment.');
      return;
    }

    setIsExporting(true);

    try {
      const now = new Date();
      const dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
      const timeStr = now.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false });

      // CSV Content with UTF-8 BOM for Microsoft Excel & Google Sheets compatibility
      let csv = '\uFEFF';

      // Helper function to escape CSV cell values
      const escapeCell = (val: any) => {
        if (val === null || val === undefined) return '""';
        const str = String(val).replace(/"/g, '""');
        return `"${str}"`;
      };

      // 1. EXECUTIVE FINANCIAL SUMMARY
      csv += '=== CANTEEN FINANCIAL RECONCILIATION & REVENUE REPORT ===\n';
      csv += `Report Generated At,${escapeCell(`${dateStr} ${timeStr}`)}\n`;
      csv += `Campus / Terminal,${escapeCell('Main Campus Canteen - Admin Desk')}\n`;
      csv += `Today Gross Revenue (INR),${metrics?.todayRevenue ?? 0}\n`;
      csv += `Today Total Orders,${metrics?.todayOrderCount ?? 0}\n`;
      csv += `Average Order Value (AOV INR),${metrics?.avgOrderValue ?? 0}\n`;
      csv += `Claimed Orders,${metrics?.claimedCount ?? 0}\n`;
      csv += `Token Claim Rate (%),${metrics?.claimRatePercent ?? 0}%\n`;
      csv += `Pending Counter Cash Orders,${pendingCounterOrders.length}\n`;
      csv += `7-Day Total Revenue (INR),${revenueSummary.total}\n`;
      csv += `7-Day Daily Average Revenue (INR),${revenueSummary.avg}\n`;
      csv += `Peak Surge Window,${escapeCell(metrics?.peakHourLabel || '12:00 - 01:30 PM')}\n`;
      csv += '\n';

      // 2. 7-DAY DAILY REVENUE TRENDS
      csv += '=== SECTION 1: 7-DAY DAILY REVENUE & ORDER TRAJECTORY ===\n';
      csv += 'Day,Date,Revenue (INR),Total Orders,Average Ticket (INR)\n';
      (charts.revenueByDay || []).forEach((row) => {
        const avgTicket = row.avgTicket || Math.round(row.revenue / (row.orders || 1));
        csv += `${escapeCell(row.day)},${escapeCell(row.date || '')},${row.revenue},${row.orders},${avgTicket}\n`;
      });
      csv += '\n';

      // 3. HOURLY OPERATING ORDER VOLUMES & PEAK SURGES
      csv += '=== SECTION 2: HOURLY ORDER VOLUMES & PEAK SURGE DEMAND ===\n';
      csv += 'Hour Interval,Orders Count,Hourly Revenue (INR),Peak Window Classification,Surge Active,Velocity (orders/min)\n';
      (charts.hourlyVolume || []).forEach((row) => {
        const velocity = (Math.round((row.orders / 60) * 10) / 10).toFixed(1);
        let classification = 'Standard Operating';
        if (row.peakType === 'BREAKFAST_RUSH') classification = 'Breakfast Rush (8:30 - 10:00 AM)';
        else if (row.peakType === 'LUNCH_PEAK') classification = 'Lunch Peak Rush (12:00 - 1:30 PM)';
        else if (row.peakType === 'EVENING_TEA') classification = 'Evening Tea & Snacks (3:30 - 5:00 PM)';

        csv += `${escapeCell(row.hour)},${row.orders},${row.revenue || 0},${escapeCell(classification)},${row.isPeak ? 'YES' : 'NO'},${velocity}\n`;
      });
      csv += '\n';

      // 4. TOKEN CATEGORY SALES DISTRIBUTION
      csv += '=== SECTION 3: TOKEN CATEGORY REVENUE & SALES SHARE ===\n';
      csv += 'Category,Orders Count,Share (%)\n';
      const totalCatVal = (charts.categoryDistribution || []).reduce((acc, c) => acc + (c.value || 0), 0) || 1;
      (charts.categoryDistribution || []).forEach((cat) => {
        const sharePct = (cat as any).percent ?? Math.round(((cat.value || 0) / totalCatVal) * 100);
        csv += `${escapeCell(cat.name)},${cat.value},${sharePct}%\n`;
      });
      csv += '\n';

      // 5. PAYMENT CHANNELS RECONCILIATION
      csv += '=== SECTION 4: PAYMENT CHANNEL RECONCILIATION ===\n';
      csv += 'Payment Channel / Method,Orders Count,Estimated Revenue (INR),Status\n';
      (charts.paymentDistribution || []).forEach((pay) => {
        const payCount = pay.count ?? (pay as any).orders ?? 0;
        csv += `${escapeCell(pay.name)},${payCount},${pay.revenue || 0},${escapeCell('Settled / Verified')}\n`;
      });
      csv += '\n';

      // 6. TOP SELLING MENU ITEMS LEADERBOARD
      csv += '=== SECTION 5: TOP SELLING MENU ITEMS & REMAINING STOCK ===\n';
      csv += 'Rank,Item Name,Unit Price (INR),Units Sold Today,Available In-Stock,Gross Sales Value (INR)\n';
      (charts.topItems || []).forEach((item, idx) => {
        const gross = (item.sold || 0) * (item.price || 0);
        csv += `${idx + 1},${escapeCell(item.name)},${item.price},${item.sold},${item.available},${gross}\n`;
      });

      // Trigger automatic CSV file download in browser
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `canteen_financial_reconciliation_${dateStr}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3500);
    } catch (err: any) {
      console.error('Error generating CSV report:', err);
      alert('Failed to generate report CSV. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const CATEGORY_COLORS = ['#eab308', '#f97316', '#3b82f6', '#10b981'];

  const filteredCounterOrders = pendingCounterOrders.filter((o) => {
    const q = counterSearch.toLowerCase();
    return (
      o.orderNumber?.toLowerCase().includes(q) ||
      o.studentName?.toLowerCase().includes(q) ||
      o.studentNumber?.toLowerCase().includes(q) ||
      o.studentEmail?.toLowerCase().includes(q)
    );
  });

  // Calculate 7-day revenue total and average
  const revenueSummary = useMemo(() => {
    if (!charts?.revenueByDay || charts.revenueByDay.length === 0) {
      return { total: 0, avg: 0, maxDay: 'Fri', maxRevenue: 0 };
    }
    const total = charts.revenueByDay.reduce((s, d) => s + d.revenue, 0);
    const avg = Math.round(total / charts.revenueByDay.length);
    const max = charts.revenueByDay.reduce((prev, curr) => (curr.revenue > prev.revenue ? curr : prev), charts.revenueByDay[0]);
    return { total, avg, maxDay: max.day, maxRevenue: max.revenue };
  }, [charts?.revenueByDay]);

  // Hourly volume filtered for Peak analysis
  const filteredHourlyData = useMemo(() => {
    if (!charts?.hourlyVolume) return [];
    if (hourlyViewFilter === 'peaks_only') {
      return charts.hourlyVolume.filter((h) => h.isPeak || h.peakType !== 'NORMAL');
    }
    return charts.hourlyVolume;
  }, [charts?.hourlyVolume, hourlyViewFilter]);

  // Custom Tooltip for Revenue & Trend Chart
  const CustomRevenueTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-slate-900 text-white p-3 rounded-2xl shadow-xl border border-slate-800 text-xs space-y-1.5 font-sans min-w-[170px]">
          <div className="font-bold text-slate-200 border-b border-slate-700 pb-1 flex items-center justify-between">
            <span>{label}</span>
            {data.date && <span className="text-[10px] text-slate-400 font-mono">{data.date}</span>}
          </div>
          <div className="flex items-center justify-between space-x-3">
            <span className="text-purple-300">Revenue:</span>
            <span className="font-mono font-black text-amber-400 text-sm">₹{data.revenue?.toLocaleString()}</span>
          </div>
          <div className="flex items-center justify-between space-x-3">
            <span className="text-slate-300">Total Orders:</span>
            <span className="font-mono font-bold text-white">{data.orders} orders</span>
          </div>
          <div className="flex items-center justify-between space-x-3 pt-1 border-t border-slate-800 text-[11px]">
            <span className="text-slate-400">Avg Ticket (AOV):</span>
            <span className="font-mono text-emerald-400">₹{data.avgTicket || Math.round(data.revenue / (data.orders || 1))}</span>
          </div>
        </div>
      );
    }
    return null;
  };

  // Custom Tooltip for Hourly Peak Chart
  const CustomHourlyTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      let peakBadge = null;
      if (data.peakType === 'BREAKFAST_RUSH') {
        peakBadge = <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/30 text-amber-300">🌅 Breakfast Rush</span>;
      } else if (data.peakType === 'LUNCH_PEAK') {
        peakBadge = <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-500/30 text-orange-300">🍛 Lunch Rush (Peak)</span>;
      } else if (data.peakType === 'EVENING_TEA') {
        peakBadge = <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-500/30 text-blue-300">☕ Evening Tea & Snacks</span>;
      }

      return (
        <div className="bg-slate-900 text-white p-3 rounded-2xl shadow-xl border border-slate-800 text-xs space-y-1.5 font-sans min-w-[190px]">
          <div className="font-bold text-slate-200 border-b border-slate-700 pb-1 flex items-center justify-between">
            <span>{label}</span>
            {peakBadge}
          </div>
          <div className="flex items-center justify-between space-x-3">
            <span className="text-orange-300">Order Volume:</span>
            <span className="font-mono font-black text-orange-400 text-sm">{data.orders} orders</span>
          </div>
          <div className="flex items-center justify-between space-x-3">
            <span className="text-purple-300">Hourly Revenue:</span>
            <span className="font-mono font-bold text-white">₹{data.revenue?.toLocaleString()}</span>
          </div>
          <div className="flex items-center justify-between space-x-3 pt-1 border-t border-slate-800 text-[10px] text-slate-400">
            <span>Hourly Avg Velocity:</span>
            <span className="font-mono text-emerald-400">{Math.round((data.orders / 60) * 10) / 10} ord/min</span>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Dynamic Tenant Scoped Switcher Banner */}
        <TenantSwitcher variant="dashboard" />

        {/* Title */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2.5 flex-wrap">
            <LayoutDashboard className="w-6 h-6 text-purple-600" />
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              DigiCanteen Main Admin
            </h1>
            <span className="text-xs font-semibold text-slate-500">
              · College: <strong className="text-purple-700 font-bold">{currentCollege?.shortCode || currentCollege?.code || 'CETKR'}</strong>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {currentCollege?.name || 'College of Engineering Trikaripur'} · Interactive daily revenue tracking, hourly surges, and food outlet oversight
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleDownloadReport}
            disabled={isExporting}
            id="download-financial-report-btn"
            className={`inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-xs transition ${
              exportSuccess
                ? 'bg-emerald-600 text-white'
                : 'bg-purple-600 hover:bg-purple-700 text-white active:scale-95'
            }`}
            title="Export chart trends and financial metrics to CSV format for reconciliation"
          >
            {exportSuccess ? (
              <>
                <Check className="w-4 h-4 text-white" />
                <span>Report Downloaded!</span>
              </>
            ) : (
              <>
                <Download className={`w-4 h-4 ${isExporting ? 'animate-bounce' : ''}`} />
                <span>{isExporting ? 'Exporting CSV...' : 'Download Report'}</span>
              </>
            )}
          </button>

          <Link
            to="/staff/payments"
            className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs transition"
          >
            <Building2 className="w-4 h-4" />
            <span>Full Cashier Terminal</span>
          </Link>

          <button
            onClick={fetchDashboardData}
            className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Weekend Operation & Special Events Override Card */}
      <div
        id="weekend-operation-admin-panel"
        className={`rounded-3xl p-5 sm:p-6 border transition-all shadow-xs ${
          systemSettings?.enableWeekendOperation
            ? 'bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/5 border-amber-300'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 ${
                  systemSettings?.enableWeekendOperation
                    ? 'bg-amber-200 text-amber-900 border border-amber-300'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                {systemSettings?.enableWeekendOperation
                  ? 'Special Event Override: Active'
                  : 'Standard Schedule: Mon–Fri'}
              </span>
              {canteenStatus?.dayOfWeekIST && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-[11px] font-mono font-bold">
                  Today: {canteenStatus.dayOfWeekIST}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                  canteenStatus?.isOpen
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                Canteen {canteenStatus?.isOpen ? 'OPEN' : 'CLOSED'}
              </span>
            </div>

            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <span>Weekend Operation Status</span>
                {systemSettings?.enableWeekendOperation && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500 text-white uppercase tracking-wider">
                    Override Enabled
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 max-w-2xl leading-relaxed">
                {systemSettings?.enableWeekendOperation ? (
                  <span className="text-amber-950 font-medium">
                    ⚡ <strong>Weekend Ordering is OPEN.</strong> Automatic Saturday & Sunday closure is bypassed. Students and staff can place orders during regular operating hours (8:30 AM – 5:30 PM IST) for campus symposiums, hackathons, or special weekend events.
                  </span>
                ) : (
                  <span className="text-slate-500">
                    🔒 <strong>Weekend Ordering is CLOSED (Default).</strong> The canteen automatically closes on Saturday and Sunday. Toggle this control when the canteen needs to operate during special weekend campus events.
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 shrink-0">
            {weekendMessage && (
              <div className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-semibold animate-fade-in flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{weekendMessage}</span>
              </div>
            )}

            <button
              type="button"
              id="admin-toggle-weekend-operation-btn"
              onClick={handleToggleWeekendOperation}
              disabled={isTogglingWeekend}
              className={`relative inline-flex items-center gap-3 px-5 py-3 rounded-2xl font-bold text-xs transition-all shadow-xs active:scale-95 disabled:opacity-50 cursor-pointer ${
                systemSettings?.enableWeekendOperation
                  ? 'bg-amber-600 hover:bg-amber-700 text-white ring-4 ring-amber-500/20'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
              title="Toggle weekend ordering override for special events"
            >
              <div className="flex items-center gap-2">
                {isTogglingWeekend ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-white" />
                ) : systemSettings?.enableWeekendOperation ? (
                  <ToggleRight className="w-5 h-5 text-amber-200" />
                ) : (
                  <ToggleLeft className="w-5 h-5 text-slate-400" />
                )}
                <span>
                  {systemSettings?.enableWeekendOperation
                    ? 'Weekend Operations: ON'
                    : 'Weekend Operations: OFF'}
                </span>
              </div>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-black uppercase ${
                  systemSettings?.enableWeekendOperation
                    ? 'bg-amber-800/80 text-amber-100'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {systemSettings?.enableWeekendOperation ? 'Disable' : 'Enable'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Single-College Food Outlets Overview */}
      {tenantComparison && tenantComparison.comparison && (
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  College Food Outlets Overview
                </h2>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {currentCollege?.shortCode || 'CETKR'} • Single Campus
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparative performance across all dining halls and kiosks at {currentCollege?.name || 'your college'}. Click any outlet card to switch your operational scope.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider">College Total (Today)</p>
                <p className="text-sm font-black text-slate-900 font-mono">
                  ₹{(tenantComparison.totalNetworkRevenue || 0).toLocaleString()} • {tenantComparison.totalNetworkOrders || 0} orders
                </p>
              </div>
            </div>
          </div>

          <div
            className={`grid gap-4 ${
              tenantComparison.comparison.length === 1
                ? 'grid-cols-1'
                : tenantComparison.comparison.length === 2
                ? 'grid-cols-1 lg:grid-cols-2'
                : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
            }`}
          >
            {tenantComparison.comparison.map((col: any) => {
              const isSingleCollege = tenantComparison.comparison.length === 1;
              return (
                <div key={col.collegeId} className="rounded-[16px] border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-100 text-indigo-800">
                        {col.shortCode}
                      </span>
                      <span className="font-bold text-xs text-slate-900">{col.collegeName}</span>
                    </div>
                    <span className="text-[11px] font-mono font-bold text-slate-700">
                      ₹{col.totalRevenue.toLocaleString()}
                    </span>
                  </div>

                  <div
                    className={
                      isSingleCollege
                        ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3'
                        : 'space-y-2'
                    }
                  >
                    {col.canteens.map((can: any) => {
                      const isCurrent = currentCanteen?.id === can.canteenId;
                      return (
                        <div
                          key={can.canteenId}
                          className={`p-3 rounded-xl border transition-all flex flex-col justify-between ${
                            isCurrent
                              ? 'bg-orange-50/90 border-orange-300 ring-2 ring-orange-400/20 shadow-xs'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-xs text-slate-900">{can.canteenName}</span>
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-mono">
                                  {can.code}
                                </span>
                                {isCurrent && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-orange-500 text-white">
                                    ACTIVE
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{can.location}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => switchTenant(col.collegeId, can.canteenId)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition shrink-0 ${
                                isCurrent
                                  ? 'bg-orange-600 text-white cursor-default'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                              }`}
                            >
                              {isCurrent ? 'Current' : 'Switch Context'}
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-2 mt-2.5 pt-2 border-t border-slate-100 text-center">
                            <div className="bg-slate-50 rounded-lg p-1.5">
                              <span className="text-[9px] uppercase font-semibold text-slate-400 block">Today Rev</span>
                              <span className="text-xs font-black text-slate-800 font-mono">₹{can.todayRevenue.toLocaleString()}</span>
                            </div>
                            <div className="bg-slate-50 rounded-lg p-1.5">
                              <span className="text-[9px] uppercase font-semibold text-slate-400 block">Orders</span>
                              <span className="text-xs font-black text-slate-800 font-mono">{can.todayOrders}</span>
                            </div>
                            <div className="bg-slate-50 rounded-lg p-1.5">
                              <span className="text-[9px] uppercase font-semibold text-slate-400 block">Tokens</span>
                              <span className="text-xs font-black text-emerald-600 font-mono">{can.activeTokens} live</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Today's Revenue */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Today's Revenue</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
              ₹
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono">
            ₹{(metrics?.todayRevenue ?? 0).toLocaleString()}
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-emerald-600 font-semibold">Across {metrics?.todayOrderCount || 0} orders</span>
            <span className="text-slate-400 font-mono">AOV: ₹{metrics?.avgOrderValue || 77}</span>
          </div>
        </div>

        {/* Total Orders */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Orders Today</span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono">
            {metrics?.todayOrderCount || 0}
          </div>
          <div className="flex items-center space-x-2 text-[11px] text-slate-500">
            <span className="text-emerald-600 font-semibold">{metrics?.claimedCount || 0} Claimed</span>
            <span>•</span>
            <span className="text-purple-600 font-semibold">{metrics?.claimRatePercent || 92}% Claim Rate</span>
          </div>
        </div>

        {/* Peak Rush Window */}
        <div className="bg-white rounded-2xl p-5 border border-purple-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-900">Peak Rush Window</span>
            <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
              <Flame className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg font-black text-purple-950 font-mono truncate">
            {metrics?.peakHourLabel || '12:00 - 01:30 PM'}
          </div>
          <div className="flex items-center space-x-1.5 text-[11px] text-purple-700 font-semibold">
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>Lunch Dum Biriyani & Thali Peak</span>
          </div>
        </div>

        {/* Pending Pay at Counter */}
        <div className="bg-white rounded-2xl p-5 border border-amber-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">Pending at Counter</span>
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-amber-600 font-mono">
            {pendingCounterOrders.length}
          </div>
          <span className="text-[11px] text-amber-700 font-semibold block">
            Awaiting cash/counter collection
          </span>
        </div>
      </div>

      {/* Pay at Counter Orders Section for Admin */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-800 uppercase tracking-wide">
                Cashier Desk
              </span>
              <h2 className="text-base font-bold text-slate-900">
                Pay-at-Counter Orders (Pending Confirmation)
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Verify student identity, confirm cash/counter payment, and issue their instant pickup token.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search student or order #..."
                value={counterSearch}
                onChange={(e) => setCounterSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
              />
            </div>
            <span className="text-xs font-mono font-bold bg-amber-50 text-amber-800 px-2.5 py-1 rounded-xl border border-amber-200">
              {filteredCounterOrders.length} Pending
            </span>
          </div>
        </div>

        {filteredCounterOrders.length === 0 ? (
          <div className="bg-slate-50 border border-slate-200/60 rounded-2xl p-8 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <div className="text-sm font-bold text-slate-800">All Counter Orders Confirmed</div>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              There are no pending Pay-at-Counter orders waiting for payment right now. When students choose Pay at Counter, they will appear here instantly.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCounterOrders.map((order) => {
              const now = new Date().getTime();
              const exp = order.expiresAt ? new Date(order.expiresAt).getTime() : now + 600000;
              const diffSecs = Math.max(0, Math.floor((exp - now) / 1000));
              const mins = Math.floor(diffSecs / 60);
              const secs = diffSecs % 60;
              const isUrgent = diffSecs < 180;

              return (
                <div
                  key={order.id}
                  className="bg-white rounded-2xl border-2 border-amber-200 p-4 space-y-3.5 shadow-xs hover:border-amber-400 transition flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    {/* Header: Order Number and Timer */}
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black font-mono text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg">
                        #{order.orderNumber}
                      </span>
                      <div
                        className={`flex items-center space-x-1 text-xs font-mono font-bold px-2 py-0.5 rounded-lg ${
                          isUrgent ? 'bg-red-100 text-red-700 animate-pulse' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {mins}:{secs < 10 ? `0${secs}` : secs}
                        </span>
                      </div>
                    </div>

                    {/* Student Name & Student Info Card (High Visibility) */}
                    <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3 space-y-1">
                      <div className="text-[10px] font-bold text-amber-800 uppercase tracking-wider flex items-center space-x-1">
                        <User className="w-3 h-3 text-amber-600" />
                        <span>Student Customer</span>
                      </div>
                      <div className="text-sm font-black text-slate-900">
                        {order.studentName || 'Student'}
                      </div>
                      <div className="flex flex-wrap gap-x-2 text-[11px] font-mono text-slate-600">
                        {order.studentNumber && <span>ID: {order.studentNumber}</span>}
                        {order.studentEmail && <span>• {order.studentEmail}</span>}
                      </div>
                    </div>

                    {/* Ordered Items Summary */}
                    <div className="bg-slate-50 rounded-xl p-2.5 space-y-1 text-xs text-slate-700">
                      {order.items && order.items.length > 0 ? (
                        order.items.map((it: any, itIdx: number) => (
                          <div key={it.id || it.itemId || `${it.name || 'item'}-${itIdx}`} className="flex justify-between items-center text-[11px]">
                            <span className="font-medium truncate max-w-[170px]">
                              {it.quantity}x {it.name}
                            </span>
                            <span className="font-mono text-slate-600 font-semibold">
                              ₹{((it.price || 0) * (it.quantity || 1)).toFixed(2)}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="text-[11px] text-slate-600 truncate">{order.itemsSummary}</div>
                      )}
                    </div>
                  </div>

                  {/* Price & Action Button */}
                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-500 font-bold uppercase">To Collect:</span>
                      <span className="text-lg font-black text-amber-600 font-mono">
                        ₹{(order.total || 0).toFixed(2)}
                      </span>
                    </div>

                    <button
                      onClick={() => setConfirmOrder(order)}
                      className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs shadow-xs flex items-center justify-center space-x-1.5 transition active:scale-98"
                    >
                      <Check className="w-4 h-4" />
                      <span>Mark as Paid & Issue Token</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Modal for Admin */}
      {confirmOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-gradient-to-r from-amber-500 to-orange-500 text-white p-5 flex items-center justify-between">
              <div>
                <h3 className="font-black text-base leading-tight">Confirm Payment & Issue Token</h3>
                <p className="text-xs text-amber-100 mt-0.5">
                  Order #{confirmOrder.orderNumber}
                </p>
              </div>
              <button
                onClick={() => setConfirmOrder(null)}
                className="text-white/80 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {/* Student Details */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Student Name:</span>
                  <span className="font-bold text-slate-900 text-sm">
                    {confirmOrder.studentName || 'Student'}
                  </span>
                </div>
                {confirmOrder.studentNumber && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Student ID / Roll:</span>
                    <span className="font-mono text-slate-700 font-semibold">
                      {confirmOrder.studentNumber}
                    </span>
                  </div>
                )}
                {confirmOrder.studentEmail && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">College Email:</span>
                    <span className="font-mono text-slate-700">
                      {confirmOrder.studentEmail}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2 border-t border-slate-200 text-sm font-bold">
                  <span className="text-slate-700">Total Cash to Collect:</span>
                  <span className="text-amber-600 font-mono text-base font-black">
                    ₹{(confirmOrder.total || confirmOrder.amount || 0).toFixed(2)}
                  </span>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Cashier Notes (Optional):
                </label>
                <input
                  type="text"
                  placeholder="e.g. Received exact cash at Admin desk / UPI QR"
                  value={cashierNotes}
                  onChange={(e) => setCashierNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                />
              </div>

              <div className="pt-2 flex items-center justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setConfirmOrder(null)}
                  disabled={isConfirming}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCounterPayment}
                  disabled={isConfirming}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black shadow-md flex items-center space-x-2 transition"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isConfirming
                      ? 'Confirming...'
                      : `Confirm ₹${(confirmOrder.total || confirmOrder.amount || 0).toFixed(2)} Received`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Generated Token Receipt Modal */}
      {confirmedReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white p-6 text-center relative">
              <button
                onClick={() => setConfirmedReceipt(null)}
                className="absolute top-4 right-4 text-emerald-200 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="w-12 h-12 rounded-full bg-white text-emerald-600 flex items-center justify-center mx-auto mb-2 shadow-md">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="font-black text-xl">Payment Confirmed!</h3>
              <p className="text-xs text-emerald-100 mt-1">
                Order #{confirmedReceipt.order?.orderNumber} is now Active
              </p>
            </div>

            <div className="p-6 space-y-4 text-center">
              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Issued Pickup Token
                </span>
                <div className="text-4xl font-black text-slate-900 font-mono tracking-wider bg-slate-100 py-3 rounded-2xl border-2 border-emerald-500/30">
                  {confirmedReceipt.token || confirmedReceipt.order?.token || 'TOKEN'}
                </div>
              </div>

              <div className="text-xs text-slate-500 space-y-1">
                <div>Student: <span className="font-bold text-slate-800">{confirmedReceipt.order?.studentName || 'Student'}</span></div>
                <div>Amount Paid: <span className="font-mono font-bold text-emerald-600">₹{(confirmedReceipt.payment?.amount || confirmedReceipt.order?.total || 0).toFixed(2)}</span></div>
              </div>

              {confirmedReceipt.qrDataUrl && (
                <div className="flex flex-col items-center justify-center p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <img
                    src={confirmedReceipt.qrDataUrl}
                    alt="Pickup QR Code"
                    className="w-32 h-32 rounded-lg border border-slate-200"
                  />
                  <span className="text-[10px] text-slate-400 font-mono mt-1">
                    Digitally Signed Pickup QR
                  </span>
                </div>
              )}

              <button
                onClick={() => setConfirmedReceipt(null)}
                className="w-full py-3 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recharts Analytics Section */}
      <div className="space-y-6">
        {/* Peak Rush Intelligence Banner */}
        <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 rounded-3xl p-6 text-white shadow-md border border-purple-800/40 relative overflow-hidden">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-extrabold text-[10px] uppercase tracking-wider flex items-center space-x-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Real-Time Peak Surge Analysis</span>
                </span>
                <span className="text-xs text-purple-200 font-medium">Busiest Hour: <strong className="text-white font-mono">{charts?.peakInsights?.busiestHour || '12:00 PM'}</strong></span>
              </div>
              <h2 className="text-lg font-bold text-white tracking-tight">
                Canteen Traffic & Revenue Heatmap
              </h2>
              <p className="text-xs text-purple-200/80 max-w-2xl">
                Dynamic insights into meal-time surges (Breakfast 8:30-10:00 AM, Lunch Peak 12:00-1:30 PM, Evening Tea 3:30-5:00 PM) to optimize kitchen prep and counter staffing.
              </p>
            </div>

            <div className="flex items-center space-x-3 bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/10 shrink-0">
              <div className="text-center px-2">
                <span className="text-[10px] text-purple-200 block uppercase font-bold">Peak Hour Vol</span>
                <span className="text-lg font-black text-amber-300 font-mono">
                  {(charts?.peakInsights as any)?.lunchOrders ?? charts?.peakInsights?.busiestHourOrders ?? 34}{' '}
                  <span className="text-xs font-normal">orders</span>
                </span>
              </div>
              <div className="w-px h-8 bg-white/20" />
              <div className="text-center px-2">
                <span className="text-[10px] text-purple-200 block uppercase font-bold">Avg Fulfillment</span>
                <span className="text-lg font-black text-emerald-300 font-mono">
                  {charts?.peakInsights?.avgFulfillmentTimeMinutes ?? (charts?.peakInsights as any)?.avgOrderVelocity ?? '4.8'}{' '}
                  <span className="text-xs font-normal">min</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Top Analytics Row: Hourly Volume (with Peak highlights) + Category & Payment Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Hourly Order Volume Chart with Peak Indicators */}
          <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center space-x-2">
                  <Flame className="w-4 h-4 text-orange-500" />
                  <h3 className="font-bold text-sm text-slate-900">
                    Hourly Order Surges & Peak Canteen Hours
                  </h3>
                </div>
                <p className="text-xs text-slate-400">
                  Distribution of {metrics?.todayOrderCount || 0} orders across morning, lunch, and tea intervals
                </p>
              </div>

              {/* Peak Filter Tabs & Chart Type */}
              <div className="flex items-center space-x-2">
                <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold text-slate-600">
                  <button
                    onClick={() => setHourlyChartType('bar')}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      hourlyChartType === 'bar'
                        ? 'bg-white text-slate-900 shadow-2xs font-bold'
                        : 'hover:text-slate-900'
                    }`}
                  >
                    Bar Chart
                  </button>
                  <button
                    onClick={() => setHourlyChartType('line')}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      hourlyChartType === 'line'
                        ? 'bg-white text-slate-900 shadow-2xs font-bold'
                        : 'hover:text-slate-900'
                    }`}
                  >
                    Line Chart
                  </button>
                </div>

                <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold text-slate-600">
                  <button
                    onClick={() => setHourlyViewFilter('all')}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      hourlyViewFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'hover:text-slate-900'
                    }`}
                  >
                    7 AM - 6 PM
                  </button>
                  <button
                    onClick={() => setHourlyViewFilter('peaks_only')}
                    className={`px-2.5 py-1 rounded-lg transition flex items-center space-x-1 ${
                      hourlyViewFilter === 'peaks_only'
                        ? 'bg-amber-500 text-slate-950 font-bold shadow-2xs'
                        : 'hover:text-slate-900 text-amber-800'
                    }`}
                  >
                    <Flame className="w-3 h-3 text-amber-900" />
                    <span>Peaks Only</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Peak Hour Legend Badges */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center space-x-1 text-[11px] font-semibold bg-amber-50 border border-amber-200 text-amber-800 px-2.5 py-0.5 rounded-lg">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>🌅 Breakfast Surge (8:30 - 10:00 AM)</span>
              </span>
              <span className="inline-flex items-center space-x-1 text-[11px] font-semibold bg-orange-50 border border-orange-200 text-orange-800 px-2.5 py-0.5 rounded-lg">
                <span className="w-2 h-2 rounded-full bg-orange-500" />
                <span>🍛 Lunch Peak Rush (12:00 - 1:30 PM)</span>
              </span>
              <span className="inline-flex items-center space-x-1 text-[11px] font-semibold bg-blue-50 border border-blue-200 text-blue-800 px-2.5 py-0.5 rounded-lg">
                <span className="w-2 h-2 rounded-full bg-blue-500" />
                <span>☕ Evening Tea & Snacks (3:30 - 5:00 PM)</span>
              </span>
            </div>

            <div className="h-72 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                {hourlyChartType === 'bar' ? (
                  <BarChart data={filteredHourlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="hour" fontSize={11} stroke="#94a3b8" tickLine={false} />
                    <YAxis
                      yAxisId="left"
                      fontSize={11}
                      stroke="#94a3b8"
                      allowDecimals={false}
                      tickLine={false}
                      label={{ value: 'Orders', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#94a3b8' }}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      fontSize={11}
                      stroke="#94a3b8"
                      tickLine={false}
                      tickFormatter={(val) => `₹${val}`}
                    />
                    <Tooltip content={<CustomHourlyTooltip />} />
                    <Bar
                      yAxisId="left"
                      dataKey="orders"
                      radius={[6, 6, 0, 0]}
                      name="Orders Count"
                    >
                      {filteredHourlyData.map((entry, index) => {
                        let barFill = '#cbd5e1'; // normal default
                        if (entry.peakType === 'LUNCH_PEAK') barFill = '#f97316'; // vibrant orange
                        else if (entry.peakType === 'BREAKFAST_RUSH') barFill = '#f59e0b'; // warm amber
                        else if (entry.peakType === 'EVENING_TEA') barFill = '#3b82f6'; // blue
                        return <Cell key={`hourly-cell-${index}`} fill={barFill} />;
                      })}
                    </Bar>
                  </BarChart>
                ) : (
                  <LineChart data={filteredHourlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="hour" fontSize={11} stroke="#94a3b8" tickLine={false} />
                    <YAxis
                      yAxisId="left"
                      fontSize={11}
                      stroke="#94a3b8"
                      allowDecimals={false}
                      tickLine={false}
                      label={{ value: 'Orders', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#94a3b8' }}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      fontSize={11}
                      stroke="#94a3b8"
                      tickLine={false}
                      tickFormatter={(val) => `₹${val}`}
                    />
                    <Tooltip
                      content={<CustomHourlyTooltip />}
                      cursor={{ stroke: '#f97316', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                      wrapperStyle={{ outline: 'none', zIndex: 40 }}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="orders"
                      stroke="#f97316"
                      strokeWidth={3}
                      dot={{ r: 4, fill: '#f97316', strokeWidth: 2, stroke: '#fff' }}
                      activeDot={{ r: 6, fill: '#ea580c', stroke: '#fff', strokeWidth: 2 }}
                      name="Orders Count"
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="revenue"
                      stroke="#8b5cf6"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3.5, fill: '#8b5cf6', strokeWidth: 1.5, stroke: '#fff' }}
                      activeDot={{ r: 6, fill: '#7c3aed', stroke: '#fff', strokeWidth: 2 }}
                      name="Hourly Revenue (₹)"
                    />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Category & Payment Distribution Cards */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center space-x-2">
                <PieChartIcon className="w-4 h-4 text-purple-600" />
                <h3 className="font-bold text-sm text-slate-900">
                  Sales Category Distribution
                </h3>
              </div>
              <p className="text-xs text-slate-400">Order share across 4 meal token types</p>
            </div>

            <div className="h-52 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={charts?.categoryDistribution || []}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {charts?.categoryDistribution?.map((entry, index) => (
                      <Cell key={`cat-cell-${index}`} fill={entry.color || CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: any, name: any, item: any) => {
                      const totalCat = (charts?.categoryDistribution || []).reduce((s, c) => s + (c.value || 0), 0) || 1;
                      const pct = item?.payload?.percent ?? Math.round((Number(value || 0) / totalCat) * 100);
                      return [`${value} orders (${pct}%)`, name];
                    }}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderRadius: '12px',
                      border: 'none',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>

            {/* Payment Channel Breakdown Pill */}
            <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100 space-y-2">
              <span className="text-[11px] font-bold text-slate-600 block uppercase tracking-wider">
                Payment Channel Breakdown
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                  <div className="flex items-center space-x-1.5 text-blue-600 mb-1 font-semibold">
                    <Wallet className="w-3.5 h-3.5" />
                    <span>In-App Online</span>
                  </div>
                  <span className="text-base font-black font-mono text-slate-900">
                    {(() => {
                      const online = charts?.paymentDistribution?.find(
                        (p) => p.method === 'ONLINE' || p.name === 'Campus Online / UPI' || p.name === 'Online Pre-Paid'
                      );
                      return online?.count ?? (online as any)?.orders ?? 0;
                    })()}
                  </span>
                  <span className="text-[10px] text-slate-400 block">UPI / Online</span>
                </div>

                <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                  <div className="flex items-center space-x-1.5 text-amber-600 mb-1 font-semibold">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Counter Cash</span>
                  </div>
                  <span className="text-base font-black font-mono text-slate-900">
                    {(() => {
                      const counter = charts?.paymentDistribution?.find(
                        (p) => p.method === 'COUNTER' || p.name === 'Pay at Counter (Cash/Desk)' || p.name === 'Counter Cash'
                      );
                      return counter?.count ?? (counter as any)?.orders ?? 0;
                    })()}
                  </span>
                  <span className="text-[10px] text-slate-400 block">Desk Validated</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* AI Revenue Growth Indicator (Current Selected Date Range vs Previous Period) */}
        <AIGrowthIndicator
          startDate={selectedDateRange.startDate}
          endDate={selectedDateRange.endDate}
          rangeLabel={selectedDateRange.label}
          initialComparison={periodComparison}
        />

        {/* Daily and Weekly Revenue Trends Widget + Top 5 Selling Kerala Canteen Items */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <RevenueTrendsWidget
              dailyData={charts?.revenueByDay}
              weeklyData={charts?.revenueByWeek}
              collegeName={currentCollege?.shortCode || 'CETKR'}
              onRefresh={fetchDashboardData}
              onDateRangeChange={handleDateRangeFilter}
              isLoading={isLoading}
            />

          </div>


          {/* Top 5 Popular Kerala Canteen Items */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Top Selling Kerala Specials</h3>
                <p className="text-xs text-slate-400">Leaderboard by quantity sold today</p>
              </div>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                Live Stock
              </span>
            </div>

            <div className="space-y-3">
              {charts?.topItems?.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 hover:bg-slate-100/80 border border-slate-100 transition text-xs"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full font-black flex items-center justify-center text-[11px] shrink-0 ${
                        idx === 0
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : idx === 1
                          ? 'bg-slate-300 text-slate-800 font-bold'
                          : idx === 2
                          ? 'bg-amber-700 text-white font-bold'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="truncate">
                      <span className="font-bold text-slate-900 block truncate">{item.name}</span>
                      <span className="text-[11px] text-slate-500 font-mono">
                        ₹{item.price} • In Stock: <span className="font-bold text-slate-700">{item.available}</span>
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-2">
                    <span className="font-extrabold text-orange-600 font-mono block text-sm">
                      {item.sold} <span className="text-[10px] font-normal text-slate-500">sold</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Low Stock Alerts Table */}
      {lowStockItems.length > 0 && (
        <div className="bg-white rounded-3xl p-6 border border-red-200 shadow-xs space-y-4">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-5 h-5 text-red-600" />
            <h3 className="font-bold text-sm text-slate-900">
              Low Stock & Out of Stock Warnings ({lowStockItems.length})
            </h3>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="p-3">Item</th>
                  <th className="p-3">Available Stock</th>
                  <th className="p-3">Threshold</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Quick Restock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lowStockItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="p-3 font-semibold text-slate-900">{item.name}</td>
                    <td className="p-3 font-mono font-bold text-red-600">{item.availableQuantity}</td>
                    <td className="p-3 text-slate-500">{item.lowStockThreshold}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700">
                        {item.availableQuantity <= 0 ? 'SOLD OUT' : 'LOW STOCK'}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      {restockItemId === item.id ? (
                        <div className="flex items-center justify-end space-x-2">
                          <input
                            type="number"
                            value={restockQty}
                            onChange={(e) => setRestockQty(Number(e.target.value))}
                            className="w-16 px-2 py-1 border rounded text-xs"
                          />
                          <button
                            onClick={() => handleRestock(item.id)}
                            className="px-2 py-1 bg-emerald-600 text-white rounded font-bold"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setRestockItemId(null)}
                            className="px-2 py-1 bg-slate-200 text-slate-700 rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setRestockItemId(item.id)}
                          className="px-3 py-1 bg-slate-900 text-white hover:bg-slate-800 rounded-lg font-semibold inline-flex items-center space-x-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Stock</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>
    </>
  );
};

