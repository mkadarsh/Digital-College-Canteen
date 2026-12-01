import React, { useState } from 'react';
import { api } from '../../api/client';
import {
  Search,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  Camera,
  ShieldCheck,
  PackageCheck,
  User,
  History,
  RotateCcw,
} from 'lucide-react';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import { CameraScanner, CameraScannerResult } from '../../components/common/CameraScanner';

export const CounterPickupScreen: React.FC = () => {
  const [tokenInput, setTokenInput] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const [verificationResult, setVerificationResult] = useState<CameraScannerResult | null>(null);
  const [isInlineCameraOpen, setIsInlineCameraOpen] = useState(true);
  const [recentClaims, setRecentClaims] = useState<any[]>([]);
  const [confirmUndoOrderId, setConfirmUndoOrderId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleVerifyManualToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;

    setIsVerifying(true);
    setVerificationResult(null);
    setNotice(null);
    try {
      const res = await api.verifyToken({ token: tokenInput.trim() });
      setVerificationResult(res as CameraScannerResult);
    } catch (err: any) {
      setVerificationResult({
        success: false,
        code: err.code || 'VERIFICATION_ERROR',
        statusType: 'INVALID_TOKEN',
        message: err.message || 'Token not found or invalid.',
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleUndoClaim = async (orderId: string) => {
    setIsUndoing(true);
    setNotice(null);
    try {
      const res = await api.undoClaimOrder(orderId);
      if (res.success) {
        setConfirmUndoOrderId(null);
        setNotice({ type: 'success', text: 'Order claim reversed — status restored to READY FOR PICKUP.' });
        setRecentClaims((prev) => prev.filter((c) => c.id !== orderId));
        if (verificationResult?.data?.order?.token) {
          const refreshed = await api.verifyToken({ token: verificationResult.data.order.token });
          setVerificationResult(refreshed as CameraScannerResult);
        }
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to undo claim.' });
    } finally {
      setIsUndoing(false);
    }
  };

  const handleClaimOrder = async () => {
    const orderId = verificationResult?.data?.order?.id;
    if (!orderId) return;

    setIsClaiming(true);
    setNotice(null);
    try {
      const res = await api.claimToken(orderId, 'Counter-1');
      if (res.success && res.data) {
        setRecentClaims((prev) => [res.data, ...prev.filter((c) => c.id !== res.data.id).slice(0, 9)]);
        setVerificationResult({
          success: true,
          code: 'CLAIM_SUCCESS',
          statusType: 'JUST_CLAIMED',
          message: `Order ${res.data.token} successfully dispensed and marked CLAIMED.`,
          data: {
            order: res.data,
            items: verificationResult?.data?.items || [],
          },
        });
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to claim order. It might already be claimed.' });
      if (verificationResult?.data?.order?.token) {
        const refresh = await api.verifyToken({ token: verificationResult.data.order.token });
        setVerificationResult(refresh as CameraScannerResult);
      }
    } finally {
      setIsClaiming(false);
    }
  };

  const testSampleToken = (token: string) => {
    setTokenInput(token);
    setNotice(null);
    api
      .verifyToken({ token })
      .then((res) => setVerificationResult(res as CameraScannerResult))
      .catch((err) => {
        setVerificationResult({
          success: false,
          code: err.code || 'TOKEN_NOT_FOUND',
          statusType: 'INVALID_TOKEN',
          message: err.message || 'Token not found.',
        });
      });
  };

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Header */}
        <div className="bg-slate-900 text-white rounded-2xl p-6 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-5 h-5 text-blue-400" />
              <h1 className="text-xl font-bold tracking-tight">Counter Pickup & QR Verification</h1>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              Scan student QR tokens with the live web camera or look up tokens against the order database
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/counter/display"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center space-x-1.5 transition whitespace-nowrap"
            >
              <span>Open TV Token Display</span>
            </a>
            <div className="text-xs bg-slate-800 px-3 py-2 rounded-xl border border-slate-700 font-mono text-slate-300 whitespace-nowrap">
              Counter: Station #1
            </div>
          </div>
        </div>

        {/* Inline Notice Banner */}
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Two-Column Verification Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Web Camera Scanner */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-blue-600" />
                <h2 className="font-bold text-sm text-slate-900">
                  Web Camera QR Scanner
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsInlineCameraOpen((prev) => !prev)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                {isInlineCameraOpen ? 'Pause Camera' : 'Resume Camera'}
              </button>
            </div>

            <CameraScanner
              isActive={isInlineCameraOpen}
              counterId="Counter-1"
              showResultPanel={true}
              onVerified={(res) => {
                setVerificationResult(res);
              }}
              onClaimed={(claimedOrder) => {
                setRecentClaims((prev) => [
                  claimedOrder,
                  ...prev.filter((c) => c.id !== claimedOrder.id).slice(0, 9),
                ]);
              }}
            />
          </div>

          {/* Right: Manual Token Entry + Latest Verification Summary */}
          <div className="lg:col-span-5 space-y-6">
            {/* Manual Lookup Card */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
              <div>
                <div className="flex items-center space-x-2">
                  <Search className="w-4 h-4 text-orange-600" />
                  <h2 className="font-bold text-sm text-slate-900">Manual Token Verification</h2>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Enter alphanumeric token string (e.g. L-001, M-101, S-101)
                </p>
              </div>

              <form onSubmit={handleVerifyManualToken} className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="e.g. M-101"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                    className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold uppercase focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <button
                    type="submit"
                    disabled={isVerifying || !tokenInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {isVerifying ? 'Checking...' : 'Verify'}
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>Quick Lookup:</span>
                  <button
                    type="button"
                    onClick={() => testSampleToken('M-101')}
                    className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded font-mono text-slate-700 cursor-pointer"
                  >
                    M-101
                  </button>
                  <button
                    type="button"
                    onClick={() => testSampleToken('S-101')}
                    className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded font-mono text-slate-700 cursor-pointer"
                  >
                    S-101
                  </button>
                </div>
              </form>
            </div>

            {/* Detailed Validation Result Card */}
            {verificationResult && (
              <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
                {verificationResult.statusType === 'VALID_ORDER' && (
                  <div className="p-3.5 rounded-xl bg-emerald-600 text-white flex items-center space-x-3">
                    <CheckCircle2 className="w-6 h-6 shrink-0" />
                    <div>
                      <h3 className="font-bold text-sm">Valid Order Confirmed</h3>
                      <p className="text-xs text-emerald-100 mt-0.5">
                        Order verified against database and ready to dispense.
                      </p>
                    </div>
                  </div>
                )}

                {verificationResult.statusType === 'JUST_CLAIMED' && (
                  <div className="p-3.5 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2.5">
                      <PackageCheck className="w-6 h-6 shrink-0 text-emerald-400" />
                      <div>
                        <h3 className="font-bold text-sm">Food Dispensed & Claimed</h3>
                        <p className="text-xs text-slate-300 mt-0.5">
                          Digital token closed cleanly.
                        </p>
                      </div>
                    </div>
                    {verificationResult.data?.order?.id && (
                      <button
                        type="button"
                        disabled={isUndoing}
                        onClick={() => setConfirmUndoOrderId(verificationResult.data!.order.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Undo</span>
                      </button>
                    )}
                  </div>
                )}

                {verificationResult.statusType === 'ALREADY_CLAIMED' && (
                  <div className="p-3.5 rounded-xl bg-rose-600 text-white flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2.5">
                      <AlertTriangle className="w-6 h-6 shrink-0" />
                      <div>
                        <h3 className="font-bold text-sm">Already Claimed</h3>
                        <p className="text-xs text-rose-100 mt-0.5">{verificationResult.message}</p>
                      </div>
                    </div>
                    {verificationResult.data?.order?.id && (
                      <button
                        type="button"
                        disabled={isUndoing}
                        onClick={() => setConfirmUndoOrderId(verificationResult.data!.order.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-white text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Undo Claim</span>
                      </button>
                    )}
                  </div>
                )}

                {verificationResult.statusType === 'ORDER_NOT_READY' && (
                  <div className="p-3.5 rounded-xl bg-amber-500 text-white flex items-center space-x-3">
                    <Clock className="w-6 h-6 shrink-0" />
                    <div>
                      <h3 className="font-bold text-sm">Order Not Ready Yet</h3>
                      <p className="text-xs text-amber-50 mt-0.5">{verificationResult.message}</p>
                    </div>
                  </div>
                )}

                {!['VALID_ORDER', 'JUST_CLAIMED', 'ALREADY_CLAIMED', 'ORDER_NOT_READY'].includes(
                  verificationResult.statusType || ''
                ) && (
                  <div className="p-3.5 rounded-xl bg-rose-600 text-white flex items-center space-x-3">
                    <XCircle className="w-6 h-6 shrink-0" />
                    <div>
                      <h3 className="font-bold text-sm">Verification Rejected</h3>
                      <p className="text-xs text-rose-100 mt-0.5">{verificationResult.message}</p>
                    </div>
                  </div>
                )}

                {/* Inline Undo Confirmation */}
                {confirmUndoOrderId &&
                  verificationResult.data?.order?.id === confirmUndoOrderId && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-amber-900">
                        Restore token to READY FOR PICKUP?
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmUndoOrderId(null)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isUndoing}
                          onClick={() => handleUndoClaim(confirmUndoOrderId)}
                          className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          {isUndoing ? 'Reversing...' : 'Confirm Undo'}
                        </button>
                      </div>
                    </div>
                  )}

                {verificationResult.data?.order && (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between pb-3 border-b border-slate-100 gap-2">
                      <div>
                        <span className="text-xs font-medium text-slate-500 block">
                          Verified Token
                        </span>
                        <span className="text-3xl font-black text-orange-600 font-mono tabular-nums">
                          {verificationResult.data.order.token}
                        </span>
                        <span className="text-xs text-slate-500 block">
                          Order #{verificationResult.data.order.orderNumber}
                        </span>
                      </div>

                      <div className="text-right text-xs text-slate-600 space-y-0.5">
                        <div className="font-bold text-slate-900 flex items-center justify-end gap-1">
                          <User className="w-3.5 h-3.5" />
                          <span>{verificationResult.data.order.studentName}</span>
                        </div>
                        <div>
                          Payment:{' '}
                          <strong className="text-emerald-700">
                            {verificationResult.data.order.paymentStatus}
                          </strong>
                        </div>
                        <div>
                          Status:{' '}
                          <strong className="text-slate-900">
                            {verificationResult.data.order.orderStatus}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {(verificationResult.data.items || []).map((it: any, itIdx: number) => (
                        <div
                          key={it.id || it.menuItemId || `${it.name || 'item'}-${itIdx}`}
                          className="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 text-xs"
                        >
                          <span className="font-semibold text-slate-900">
                            {it.quantity}× {it.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600">
                            ₹
                            {(
                              it.subtotal ??
                              (it.unitPrice ?? it.price ?? 0) * (it.quantity ?? 1)
                            ).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {verificationResult.statusType === 'VALID_ORDER' && (
                      <button
                        type="button"
                        onClick={handleClaimOrder}
                        disabled={isClaiming}
                        className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                      >
                        <PackageCheck className="w-4 h-4" />
                        <span>
                          {isClaiming ? 'Claiming...' : 'Dispense Food & Mark Claimed'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Recent Claims Audit */}
            {recentClaims.length > 0 && (
              <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
                <div className="flex items-center space-x-2">
                  <History className="w-4 h-4 text-slate-500" />
                  <h3 className="font-bold text-xs text-slate-800">
                    Recent Claims at Counter
                  </h3>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {recentClaims.map((claim, claimIdx) => (
                    <div
                      key={claim.id || claim.token || `claim-${claimIdx}`}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold font-mono text-slate-900 mr-2">
                          {claim.token}
                        </span>
                        <span className="text-slate-600 font-medium">{claim.studentName}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400 font-mono tabular-nums">
                          {claim.claimedAt ? new Date(claim.claimedAt).toLocaleTimeString() : ''}
                        </span>
                        <button
                          type="button"
                          disabled={isUndoing}
                          onClick={() => handleUndoClaim(claim.id)}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Undo</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
