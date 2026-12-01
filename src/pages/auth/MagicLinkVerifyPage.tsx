import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { CheckCircle2, XCircle, Loader2, ArrowRight, KeyRound, ShieldCheck } from 'lucide-react';
import { handleLoginSuccess } from '../../utils/authRedirect';

export const MagicLinkVerifyPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { verifyMagicLink } = useAuth();

  const tokenFromUrl = searchParams.get('token') || '';
  const [inputToken, setInputToken] = useState(tokenFromUrl);
  const [status, setStatus] = useState<'verifying' | 'success' | 'error' | 'idle'>(tokenFromUrl ? 'verifying' : 'idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [userData, setUserData] = useState<any>(null);

  useEffect(() => {
    if (tokenFromUrl) {
      handleVerification(tokenFromUrl);
    }
  }, [tokenFromUrl]);

  const handleVerification = async (tokenToVerify: string) => {
    if (!tokenToVerify.trim()) {
      setStatus('error');
      setErrorMessage('Authentication token is missing.');
      return;
    }

    setStatus('verifying');
    setErrorMessage(null);

    try {
      const res = await verifyMagicLink(tokenToVerify.trim());
      setUserData(res.user);
      setStatus('success');
      setTimeout(() => {
        handleLoginSuccess(res.user, navigate);
      }, 2000);
    } catch (err: any) {
      setStatus('error');
      setErrorMessage(err.message || 'Authentication link is invalid or expired.');
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-8 shadow-2xl border border-slate-200 text-center space-y-6">
        {status === 'verifying' && (
          <div className="space-y-4 py-8">
            <div className="w-16 h-16 rounded-full bg-blue-50 border-2 border-blue-200 flex items-center justify-center mx-auto text-blue-600 animate-pulse">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Signing You In</h2>
            <p className="text-xs text-slate-500">
              Validating your secure student login link...
            </p>
          </div>
        )}

        {status === 'success' && (
          <div className="space-y-4 py-6">
            <div className="w-16 h-16 rounded-full bg-emerald-50 border-2 border-emerald-300 flex items-center justify-center mx-auto text-emerald-600">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1">
              <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Authenticated</span>
              </span>
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                Welcome Back{userData ? `, ${userData.name}` : ''}!
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              Secure session established. Redirecting to your student dashboard...
            </p>
            <button
              onClick={() => handleLoginSuccess(userData, navigate)}
              className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition flex items-center justify-center space-x-2"
            >
              <span>Continue to Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {(status === 'error' || status === 'idle') && (
          <div className="space-y-6">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center mx-auto text-blue-600">
              <KeyRound className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl font-bold text-slate-900">Student Magic Link</h2>
              <p className="text-xs text-slate-500">
                Enter your authentication token to resume your student session.
              </p>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs border border-red-200 text-left flex items-start space-x-2">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleVerification(inputToken);
              }}
              className="space-y-3 text-left"
            >
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Magic Link Token
                </label>
                <input
                  type="text"
                  value={inputToken}
                  onChange={(e) => setInputToken(e.target.value)}
                  placeholder="Paste login token..."
                  className="w-full px-3 py-2.5 text-xs font-mono border rounded-xl bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition"
              >
                Sign In With Token
              </button>
            </form>

            <div className="pt-2">
              <Link to="/login" className="text-xs text-blue-600 font-semibold hover:underline">
                Back to Student Login
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
