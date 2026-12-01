import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  QrCode,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  ArrowLeft,
  Clock,
  Pause,
  Play,
  History,
  X,
  Trash2,
} from 'lucide-react';
import { CameraScanner, CameraScannerResult } from '../../components/common/CameraScanner';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';

export interface StaffScannerToast {
  id: string;
  type: 'success' | 'error';
  title: string;
  message: string;
  token?: string;
  studentName?: string;
}

interface ScanHistoryEntry {
  id: string;
  timestamp: string;
  type: 'success' | 'error';
  statusType: string;
  token: string;
  studentName: string;
  message: string;
}

export interface StaffScannerProps {
  /** Default counter station identifier sent when claiming orders. */
  defaultCounterId?: string;
  /** Render compact embedded scanner without page chrome/navigation tabs. */
  embedded?: boolean;
  /** Optional callback forwarded after every QR/token validation. */
  onTokenVerified?: (result: CameraScannerResult) => void;
  /** Optional callback forwarded when a verified order is marked CLAIMED. */
  onOrderClaimed?: (order: any) => void;
}

const COUNTER_STATIONS = ['Counter-1', 'Counter-2', 'Counter-3', 'Express Pickup'];

const STATUS_TOAST_TITLES: Record<string, string> = {
  VALID_ORDER: 'Token Verified — Ready for Pickup',
  JUST_CLAIMED: 'Order Dispensed & Claimed',
  ALREADY_CLAIMED: 'Token Already Claimed',
  ORDER_NOT_READY: 'Order Not Ready Yet',
  ORDER_EXPIRED: 'Token Expired',
  ORDER_CANCELLED: 'Order Cancelled',
  PAYMENT_NOT_CONFIRMED: 'Payment Not Confirmed',
  INVALID_QR: 'Invalid QR Code',
  INVALID_TOKEN: 'Invalid Token',
};

export const StaffScanner: React.FC<StaffScannerProps> = ({
  defaultCounterId = 'Counter-1',
  embedded = false,
  onTokenVerified,
  onOrderClaimed,
}) => {
  const [counterId, setCounterId] = useState<string>(defaultCounterId);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(true);
  const [toast, setToast] = useState<StaffScannerToast | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanHistoryEntry[]>([]);
  const toastTimerRef = useRef<number | null>(null);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (nextToast: Omit<StaffScannerToast, 'id'>) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToast({ ...nextToast, id });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 5000);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleVerified = useCallback(
    (result: CameraScannerResult) => {
      const statusType =
        result.statusType || (result.success ? 'VALID_ORDER' : 'INVALID_QR');
      const isSuccess =
        Boolean(result.success) &&
        (statusType === 'VALID_ORDER' || statusType === 'JUST_CLAIMED');

      const order = result.data?.order;
      const tokenLabel = order?.token || order?.orderNumber || 'Unknown Token';
      const studentName = order?.studentName || order?.customerName || 'Walk-in / Student';
      const defaultMsg = isSuccess
        ? `Token ${tokenLabel} verified for ${studentName}.`
        : 'QR token could not be verified against the order database.';
      const message = result.message || defaultMsg;
      const title =
        STATUS_TOAST_TITLES[statusType] ||
        (isSuccess ? 'Token Verified' : 'QR Validation Failed');

      showToast({
        type: isSuccess ? 'success' : 'error',
        title,
        message,
        token: order?.token,
        studentName: order?.studentName || order?.customerName,
      });

      setScanHistory((prev) => [
        {
          id: `scan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
          }),
          type: isSuccess ? 'success' : 'error',
          statusType,
          token: tokenLabel,
          studentName,
          message,
        },
        ...prev.slice(0, 14),
      ]);

      onTokenVerified?.(result);
    },
    [onTokenVerified, showToast]
  );

  const handleClaimed = useCallback(
    (order: any) => {
      const tokenLabel = order?.token || order?.orderNumber || 'Token';
      showToast({
        type: 'success',
        title: 'Pickup Dispensed Successfully',
        message: `Order ${tokenLabel} marked CLAIMED at ${counterId}.`,
        token: order?.token,
        studentName: order?.studentName || order?.customerName,
      });
      onOrderClaimed?.(order);
    },
    [counterId, onOrderClaimed, showToast]
  );

  const scannerBody = (
    <div className="space-y-6">
      {/* Floating Success / Error Toast */}
      {toast && (
        <div
          key={toast.id}
          role={toast.type === 'error' ? 'alert' : 'status'}
          aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
          data-toast-type={toast.type}
          className={`fixed top-20 right-4 z-50 max-w-md w-[calc(100vw-2rem)] sm:w-full rounded-2xl shadow-2xl border p-4 flex items-start gap-3 transition-all ${
            toast.type === 'success'
              ? 'bg-emerald-950 text-white border-emerald-500/60'
              : 'bg-rose-950 text-white border-rose-500/60'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              toast.type === 'success'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-rose-500/20 text-rose-300'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-6 h-6" />
            ) : (
              <XCircle className="w-6 h-6" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                  toast.type === 'success'
                    ? 'bg-emerald-500/25 text-emerald-200'
                    : 'bg-rose-500/25 text-rose-200'
                }`}
              >
                {toast.type === 'success' ? 'Success' : 'Error'}
              </span>
              {toast.token && (
                <span className="text-xs font-mono font-extrabold text-amber-300">
                  #{toast.token}
                </span>
              )}
            </div>
            <h4 className="font-bold text-sm mt-1 leading-snug">{toast.title}</h4>
            <p
              className={`text-xs mt-0.5 leading-relaxed ${
                toast.type === 'success' ? 'text-emerald-100' : 'text-rose-100'
              }`}
            >
              {toast.message}
            </p>
            {toast.studentName && (
              <p className="text-[11px] text-white/75 mt-1 font-medium">
                Customer: {toast.studentName}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={dismissToast}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!embedded && (
        <div className="bg-slate-900 text-white rounded-2xl p-6 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Link
                to="/staff"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                title="Back to Staff Operations Hub"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <ShieldCheck className="w-5 h-5 text-orange-400" />
              <h1 className="text-xl font-bold tracking-tight">Staff Digital Token Scanner</h1>
            </div>
            <p className="text-xs text-slate-300 pl-9">
              Live Web Camera QR verification against the order database with instant validation alerts
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs">
              <span className="text-slate-400 font-semibold">Station:</span>
              <select
                value={counterId}
                onChange={(e) => setCounterId(e.target.value)}
                className="bg-transparent text-white font-bold focus:outline-none cursor-pointer"
                aria-label="Counter Station"
              >
                {COUNTER_STATIONS.map((station) => (
                  <option key={station} value={station} className="bg-slate-900 text-white">
                    {station}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setIsCameraActive((prev) => !prev)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                isCameraActive
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40 hover:bg-amber-500/30'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              {isCameraActive ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause Camera</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Resume Camera</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <div className={embedded ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'}>
        {/* Web Camera Scanner Column */}
        <div className={embedded ? '' : 'lg:col-span-7 space-y-3'}>
          {embedded && (
            <div className="flex items-center justify-between gap-2 pb-1">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-orange-600" />
                <span className="text-sm font-bold text-slate-900">Token Camera Verification</span>
              </div>
              <button
                type="button"
                onClick={() => setIsCameraActive((prev) => !prev)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {isCameraActive ? 'Pause Camera' : 'Resume Camera'}
              </button>
            </div>
          )}

          <CameraScanner
            isActive={isCameraActive}
            counterId={counterId}
            onVerified={handleVerified}
            onClaimed={handleClaimed}
            showResultPanel={true}
          />
        </div>

        {/* Right Column: Live Scan Log & Guidance */}
        {!embedded && (
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-600" />
                  <h2 className="font-bold text-sm text-slate-900">Recent Scan Validations</h2>
                </div>
                {scanHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setScanHistory([])}
                    className="text-xs text-slate-500 hover:text-rose-600 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {scanHistory.length === 0 ? (
                <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
                  <Camera className="w-7 h-7 text-slate-300 mx-auto" />
                  <p className="text-xs font-semibold text-slate-600">No scans recorded yet</p>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                    Point the camera at a student digital token QR or upload a QR image to verify it against the order database.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
                  {scanHistory.map((entry) => (
                    <div
                      key={entry.id}
                      className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                        entry.type === 'success'
                          ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                          : 'bg-rose-50/80 border-rose-200 text-rose-950'
                      }`}
                    >
                      {entry.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-extrabold text-slate-900">
                            {entry.token}
                          </span>
                          <span className="text-[10px] text-slate-500 flex items-center gap-1 shrink-0">
                            <Clock className="w-3 h-3" />
                            {entry.timestamp}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-700 mt-0.5">
                          {entry.studentName}
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5 break-words">
                          {entry.message}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 text-xs text-slate-600 space-y-1.5">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-orange-600" />
                <span>Toast Status Guide</span>
              </div>
              <p>
                <strong className="text-emerald-700">Success toast:</strong> Shown when a token is HMAC-verified, paid, and ready for counter pickup or just marked claimed.
              </p>
              <p>
                <strong className="text-rose-700">Error toast:</strong> Shown if a QR code is tampered/invalid, already claimed, expired, cancelled, or awaiting payment.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return scannerBody;
  }

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">{scannerBody}</div>
    </>
  );
};

export default StaffScanner;
