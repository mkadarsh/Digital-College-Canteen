import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { AuditLogItem } from '../../types';
import {
  ShieldCheck,
  RefreshCw,
  Search,
  Filter,
  Lock,
  KeyRound,
  FileText,
  UserCheck,
  ArrowRight,
  Clock,
  Layers,
  Sparkles,
} from 'lucide-react';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';

export const AuditLogsPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getAdminAuditLogs();
      if (res.success && res.data) {
        setLogs(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch audit logs:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (actionFilter !== 'ALL' && !log.action.includes(actionFilter)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const actionMatch = log.action.toLowerCase().includes(q);
        const userMatch = (log.userName || '').toLowerCase().includes(q);
        const entityMatch = (log.entity || '').toLowerCase().includes(q);
        const metaMatch = log.metadata ? JSON.stringify(log.metadata).toLowerCase().includes(q) : false;
        return actionMatch || userMatch || entityMatch || metaMatch;
      }
      return true;
    });
  }, [logs, actionFilter, searchQuery]);

  // Humanized metadata renderer for clean professional presentation
  const renderLogDetails = (log: AuditLogItem) => {
    const meta = log.metadata;
    if (!meta || Object.keys(meta).length === 0) {
      return <span className="text-slate-400">No additional parameters</span>;
    }

    if (log.action.includes('PRICE') && (meta.oldPrice !== undefined || meta.newPrice !== undefined)) {
      return (
        <div className="flex items-center space-x-2 text-xs">
          <span className="text-slate-500">Price changed:</span>
          <span className="line-through text-slate-400 font-mono">₹{meta.oldPrice}</span>
          <ArrowRight className="w-3 h-3 text-slate-400" />
          <span className="font-bold text-slate-900 font-mono">₹{meta.newPrice}</span>
          {meta.reason && <span className="text-slate-500">({meta.reason})</span>}
        </div>
      );
    }

    if (log.action.includes('INVENTORY') || log.action.includes('STOCK')) {
      return (
        <div className="flex items-center space-x-2 text-xs flex-wrap gap-1">
          {meta.delta !== undefined && (
            <span
              className={`font-mono font-bold ${
                Number(meta.delta) > 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {Number(meta.delta) > 0 ? `+${meta.delta}` : String(meta.delta)} units
            </span>
          )}
          {meta.newQuantity !== undefined && (
            <span className="text-slate-500">
              (New Balance: <strong className="font-mono text-slate-800">{meta.newQuantity}</strong>)
            </span>
          )}
          {meta.reason && <span className="text-slate-500">· {meta.reason}</span>}
        </div>
      );
    }

    if (log.action.includes('CLAIM') || log.action.includes('ORDER')) {
      return (
        <div className="flex items-center space-x-2 text-xs flex-wrap gap-1">
          {meta.token && (
            <span className="font-mono font-bold text-indigo-700">Token #{meta.token}</span>
          )}
          {meta.paymentMethod && (
            <span className="text-slate-500">· Method: {meta.paymentMethod}</span>
          )}
          {meta.counter && <span className="text-slate-500">· Counter: {meta.counter}</span>}
          {meta.amount !== undefined && (
            <span className="font-mono font-bold text-slate-900">· ₹{meta.amount}</span>
          )}
        </div>
      );
    }

    if (log.action.includes('OUTLET')) {
      return (
        <div className="flex items-center space-x-2 text-xs">
          {meta.outletName && <span className="font-bold text-slate-800">{meta.outletName}</span>}
          {meta.subAdminEmail && (
            <span className="text-slate-500">· Admin: {meta.subAdminEmail}</span>
          )}
          {meta.status && <span className="text-slate-500">· Status: {meta.status}</span>}
        </div>
      );
    }

    // Default clean key-value summary
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
        {Object.entries(meta).map(([k, v]) => (
          <span key={k} className="inline-flex items-center space-x-1">
            <span className="text-slate-400">{k}:</span>
            <span className="font-mono text-slate-800">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>
            <span className="text-slate-300">·</span>
          </span>
        ))}
      </div>
    );
  };

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Title */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2.5">
              <ShieldCheck className="w-6 h-6 text-purple-600" />
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                Security & Audit Trail
              </h1>
              <span className="text-xs font-semibold text-slate-400">· CETKR Deployment</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Append-only, immutable activity log tracking all price updates, stock replenishment, token claims, and session security checks
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/users?tab=matrix"
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 text-xs font-semibold transition"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>RBAC Matrix</span>
            </Link>
            <Link
              to="/admin/users?tab=sessions"
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold transition"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Active Sessions</span>
            </Link>
            <button
              onClick={fetchLogs}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Logs</span>
            </button>
          </div>
        </div>

        {/* Security Overview Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Audited Events</span>
              <FileText className="w-4 h-4 text-purple-500" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
              {logs.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Total recorded tamper-proof entries</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Security State</span>
              <Lock className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-bold text-emerald-700 mt-2">Enforced</div>
            <div className="text-[11px] text-slate-400 mt-1">Server-side session & role verification</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>College Scope</span>
              <UserCheck className="w-4 h-4 text-blue-500" />
            </div>
            <div className="text-2xl font-bold text-blue-700 mt-2">CETKR</div>
            <div className="text-[11px] text-slate-400 mt-1">@cetkr.ac.in authorized domain</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Signature Mode</span>
              <KeyRound className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-2">HMAC-SHA256</div>
            <div className="text-[11px] text-slate-400 mt-1">Anti-tamper token cryptographic sealing</div>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
          {/* Segmented Filter Buttons */}
          <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl w-full sm:w-auto overflow-x-auto">
            <button
              onClick={() => setActionFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                actionFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Events ({logs.length})
            </button>
            <button
              onClick={() => setActionFilter('ORDER')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                actionFilter === 'ORDER'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Orders & Claims
            </button>
            <button
              onClick={() => setActionFilter('INVENTORY')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                actionFilter === 'INVENTORY'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Inventory
            </button>
            <button
              onClick={() => setActionFilter('PRICE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                actionFilter === 'PRICE'
                  ? 'bg-white text-purple-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Price Updates
            </button>
            <button
              onClick={() => setActionFilter('RULE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                actionFilter === 'RULE'
                  ? 'bg-white text-amber-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rules
            </button>
          </div>

          {/* Search Field */}
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by action, actor, entity..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
            />
          </div>
        </div>

        {/* Audit Log Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-6 py-3.5">Timestamp (IST)</th>
                  <th className="px-6 py-3.5">Actor</th>
                  <th className="px-6 py-3.5">Action</th>
                  <th className="px-6 py-3.5">Entity</th>
                  <th className="px-6 py-3.5">Audit Parameters</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-slate-400">
                      <RefreshCw className="w-6 h-6 animate-spin mx-auto text-purple-600 mb-2" />
                      <span>Loading immutable audit trail...</span>
                    </td>
                  </tr>
                ) : filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-slate-400">
                      No audit events match current filters
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-6 py-3.5 font-mono text-slate-500 text-[11px] whitespace-nowrap tabular-nums">
                        {new Date(log.timestamp).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: true,
                        })}
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="font-bold text-slate-900">{log.userName || 'System Automated'}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {log.userRole || 'SYSTEM'}
                        </div>
                      </td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`font-mono text-[11px] font-bold ${
                            log.action.includes('CLAIM')
                              ? 'text-emerald-700'
                              : log.action.includes('PRICE')
                              ? 'text-purple-700'
                              : log.action.includes('INVENTORY')
                              ? 'text-blue-700'
                              : log.action.includes('OUTLET')
                              ? 'text-amber-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 font-semibold text-slate-700">{log.entity}</td>
                      <td className="px-6 py-3.5">{renderLogDetails(log)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
};
