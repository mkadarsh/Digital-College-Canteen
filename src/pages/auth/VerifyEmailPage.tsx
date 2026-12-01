import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { handleLoginSuccess } from '../../utils/authRedirect';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowRight,
  Mail,
  RefreshCw,
  Sparkles,
  ShieldCheck,
  Building2,
  Store,
  MapPin,
  Clock,
  Check,
} from 'lucide-react';

export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { verifyEmail, resendVerification, user } = useAuth();

  const tokenFromUrl = searchParams.get('token') || '';
  const emailFromUrl = searchParams.get('email') || '';

  const [inputToken, setInputToken] = useState(tokenFromUrl);
  const [resendEmail, setResendEmail] = useState(emailFromUrl);
  const [status, setStatus] = useState<'verifying' | 'success' | 'canteen_selection' | 'error' | 'idle'>(
    tokenFromUrl ? 'verifying' : 'idle'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifiedUserData, setVerifiedUserData] = useState<any>(null);
  const [collegeData, setCollegeData] = useState<any>(null);
  const [availableCanteens, setAvailableCanteens] = useState<any[]>([]);
  const [selectedCanteenId, setSelectedCanteenId] = useState<string>('');
  const [isSavingCanteen, setIsSavingCanteen] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    if (tokenFromUrl) {
      handleVerification(tokenFromUrl);
    }
  }, [tokenFromUrl]);

  const handleVerification = async (tokenToVerify: string) => {
    if (!tokenToVerify.trim()) {
      setStatus('error');
      setErrorMessage('Verification token is missing. Please check the link in your email.');
      return;
    }

    setStatus('verifying');
    setErrorMessage(null);

    try {
      const res = await verifyEmail(tokenToVerify.trim());
      setVerifiedUserData(res.user);
      setCollegeData(res.college || null);
      const canteens = res.availableCanteens || [];
      setAvailableCanteens(canteens);

      if (res.hasMultipleCanteens && canteens.length > 1) {
        // Multi-canteen college: prompt student with "Choose your canteen"
        const defaultId = res.user?.canteenId || canteens[0]?.id || '';
        setSelectedCanteenId(defaultId);
        setStatus('canteen_selection');
      } else {
        // Single canteen college: automatically selected
        if (canteens.length === 1) {
          localStorage.setItem('tenant_canteen_id', canteens[0].id);
        }
        if (res.college?.id) {
          localStorage.setItem('tenant_college_id', res.college.id);
        }
        setStatus('success');
        // After 2.5s redirect to assigned role dashboard
        setTimeout(() => {
          handleLoginSuccess(res.user || user, navigate);
        }, 2500);
      }
    } catch (err: any) {
      setStatus('error');
      setErrorMessage(err.message || 'Verification token is invalid or has expired.');
    }
  };

  const handleConfirmCanteen = async () => {
    if (!selectedCanteenId) {
      handleLoginSuccess(verifiedUserData || user, navigate);
      return;
    }

    setIsSavingCanteen(true);
    try {
      await api.chooseCanteen(selectedCanteenId);
      localStorage.setItem('tenant_canteen_id', selectedCanteenId);
      if (collegeData?.id) {
        localStorage.setItem('tenant_college_id', collegeData.id);
      }
      handleLoginSuccess(verifiedUserData || user, navigate);
    } catch (err) {
      // If network glitch, set local tenant anyway and proceed
      localStorage.setItem('tenant_canteen_id', selectedCanteenId);
      if (collegeData?.id) {
        localStorage.setItem('tenant_college_id', collegeData.id);
      }
      handleLoginSuccess(verifiedUserData || user, navigate);
    } finally {
      setIsSavingCanteen(false);
    }
  };

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resendEmail.trim()) return;

    setIsResending(true);
    setResendMessage(null);
    try {
      const res = await resendVerification(resendEmail.trim());
      setResendMessage(res.message || 'New verification email sent.');
      if (res.verificationToken) {
        setInputToken(res.verificationToken);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to resend verification email.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4">
      <div className={`bg-white rounded-3xl w-full shadow-2xl border border-slate-200 text-center transition-all ${
        status === 'canteen_selection' ? 'max-w-xl p-6 sm:p-8 space-y-5' : 'max-w-md p-8 space-y-6'
      }`}>
        {/* Loading State */}
        {status === 'verifying' && (
          <div className="space-y-4 py-8">
            <div className="w-16 h-16 rounded-full bg-orange-50 border-2 border-orange-200 flex items-center justify-center mx-auto text-orange-600 animate-pulse">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Verifying College Email</h2>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              Validating your token and activating your passwordless student session...
            </p>
          </div>
        )}

        {/* Multi-Canteen Selection Step: "Choose your canteen" */}
        {status === 'canteen_selection' && (
          <div className="space-y-5 text-left py-2">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-orange-50 border-2 border-orange-200 flex items-center justify-center mx-auto text-orange-600 shadow-xs">
                <Store className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Email Verified • {collegeData?.shortCode || 'Campus'}</span>
                </span>
                <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                  Choose your canteen
                </h2>
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {collegeData?.name || 'Your college'} has multiple active dining facilities. Select your primary canteen to start ordering.
              </p>
            </div>

            {/* Canteen Selection Cards */}
            <div className="space-y-2.5 pt-1">
              {availableCanteens.map((canteen) => {
                const isSelected = selectedCanteenId === canteen.id;
                return (
                  <div
                    key={canteen.id}
                    onClick={() => setSelectedCanteenId(canteen.id)}
                    className={`p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex items-start space-x-3.5 ${
                      isSelected
                        ? 'border-orange-500 bg-orange-50/40 shadow-sm'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="pt-0.5">
                      <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition ${
                        isSelected ? 'border-orange-600 bg-orange-600 text-white' : 'border-slate-300 bg-white'
                      }`}>
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-900 tracking-tight">
                          {canteen.name}
                        </h4>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold shrink-0">
                          {canteen.typeLabel || 'Canteen'}
                        </span>
                      </div>

                      <div className="flex items-center space-x-2 text-xs text-slate-500 mt-1 flex-wrap gap-y-1">
                        <span className="flex items-center space-x-1">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          <span>{canteen.building || canteen.location}</span>
                        </span>
                        {canteen.openTime && canteen.closeTime && (
                          <>
                            <span className="text-slate-300">•</span>
                            <span className="flex items-center space-x-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              <span>{canteen.openTime} - {canteen.closeTime}</span>
                            </span>
                          </>
                        )}
                      </div>

                      {canteen.specialties && canteen.specialties.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {canteen.specialties.slice(0, 3).map((s: string, idx: number) => (
                            <span
                              key={idx}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Note clarifying multi-canteen ordering */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-[11px] text-slate-600 flex items-start space-x-2">
              <Sparkles className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
              <span>
                <strong>Campus Dining Freedom:</strong> Setting a primary canteen helps customize your default menu. You can freely switch and order from any canteen on campus anytime!
              </span>
            </div>

            <button
              type="button"
              disabled={isSavingCanteen || !selectedCanteenId}
              onClick={handleConfirmCanteen}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 disabled:opacity-50 text-white font-bold text-xs shadow-md transition flex items-center justify-center space-x-2 cursor-pointer"
            >
              <span>{isSavingCanteen ? 'Saving Selection...' : 'Confirm & Go to Menu'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Single Canteen Success State (e.g. SNGCE auto-selected) */}
        {status === 'success' && (
          <div className="space-y-4 py-6">
            <div className="w-16 h-16 rounded-full bg-emerald-50 border-2 border-emerald-300 flex items-center justify-center mx-auto text-emerald-600 shadow-sm animate-bounce">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1">
              <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Email Verified & Active</span>
              </span>
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                Welcome to Campus Canteen!
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              Your college email has been verified. Secure session is initialized. Redirecting you to today's food menu...
            </p>
            {verifiedUserData && (
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-left text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-medium">Student Name:</span>
                  <span className="font-bold text-slate-800">{verifiedUserData.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-medium">Email:</span>
                  <span className="font-mono text-slate-700">{verifiedUserData.email}</span>
                </div>
                {verifiedUserData.studentId && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Roll No:</span>
                    <span className="font-semibold text-slate-800">{verifiedUserData.studentId}</span>
                  </div>
                )}
                {availableCanteens.length === 1 && (
                  <div className="flex justify-between pt-1 border-t border-slate-200/60">
                    <span className="text-slate-500 font-medium">Primary Canteen:</span>
                    <span className="font-bold text-orange-600">{availableCanteens[0].name}</span>
                  </div>
                )}
              </div>
            )}
            <button
              onClick={() => handleLoginSuccess(verifiedUserData || user, navigate)}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-bold text-xs shadow-md transition flex items-center justify-center space-x-2 cursor-pointer"
            >
              <span>Go to Menu & Orders Now</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Error / Manual Input State */}
        {(status === 'error' || status === 'idle') && (
          <div className="space-y-6">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-600">
              <Mail className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl font-bold text-slate-900">Email Verification</h2>
              <p className="text-xs text-slate-500">
                Enter your verification token or request a fresh link to complete your registration.
              </p>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs border border-red-200 text-left flex items-start space-x-2">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span>{errorMessage}</span>
              </div>
            )}

            {resendMessage && (
              <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs border border-emerald-200 text-left flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                <span>{resendMessage}</span>
              </div>
            )}

            {/* Manual Token Verification Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleVerification(inputToken);
              }}
              className="space-y-3 text-left"
            >
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Verification Token
                </label>
                <input
                  type="text"
                  value={inputToken}
                  onChange={(e) => setInputToken(e.target.value)}
                  placeholder="Paste 64-char token here..."
                  className="w-full px-3 py-2.5 text-xs font-mono border rounded-xl bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs shadow-sm transition"
              >
                Verify & Activate Account
              </button>
            </form>

            <div className="border-t border-slate-200 pt-4 text-left space-y-3">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Need a new verification email?
              </span>
              <form onSubmit={handleResend} className="flex space-x-2">
                <input
                  type="email"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  placeholder="name@cetkr.ac.in"
                  required
                  className="flex-1 px-3 py-2 text-xs border rounded-xl bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
                <button
                  type="submit"
                  disabled={isResending}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition shrink-0 flex items-center space-x-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isResending ? 'animate-spin' : ''}`} />
                  <span>Resend</span>
                </button>
              </form>
            </div>

            <div className="pt-2">
              <Link to="/login" className="text-xs text-orange-600 font-semibold hover:underline">
                Back to Sign In / Register
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
