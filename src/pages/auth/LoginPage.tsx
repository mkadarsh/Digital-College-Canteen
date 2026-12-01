import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { handleLoginSuccess } from '../../utils/authRedirect';
import { CollegeCrest } from '../../components/common/CollegeCrest';
import {
  Lock,
  Mail,
  ArrowRight,
  UserCheck,
  ChefHat,
  ShieldCheck,
  GraduationCap,
  Sparkles,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Copy,
  Check,
  Building2,
  Store,
  Info,
} from 'lucide-react';

export const LoginPage: React.FC = () => {
  const {
    user,
    isLoading: authLoading,
    loginWithGoogle,
    staffLogin,
    registerStudent,
    requestMagicLink,
    switchRole,
    authConfig,
  } = useAuth();
  const navigate = useNavigate();
  const authFormRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (user && !authLoading) {
      handleLoginSuccess(user, navigate);
    }
  }, [user, authLoading, navigate]);

  const [activeTab, setActiveTab] = useState<'STUDENT' | 'STAFF'>('STUDENT');
  const [studentMode, setStudentMode] = useState<'REGISTER' | 'LOGIN'>('REGISTER');

  // Student Registration Form State
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regStudentId, setRegStudentId] = useState('');
  const [regDepartment, setRegDepartment] = useState('Computer Science');
  const [regYear, setRegYear] = useState('2nd Year');
  const [regPhone, setRegPhone] = useState('');

  // Student Returning Login Form State
  const [loginEmail, setLoginEmail] = useState('');

  // Staff/Admin Form State
  const [staffEmail, setStaffEmail] = useState('staff@canteen.demo');
  const [staffPassword, setStaffPassword] = useState('staff123');

  // College Identification State
  const [identifiedCollege, setIdentifiedCollege] = useState<{
    id: string;
    name: string;
    code: string;
    shortCode: string;
    city?: string;
    campus?: string;
    badgeColor?: string;
    canteensCount?: number;
    hasMultipleCanteens?: boolean;
  } | null>(null);
  const [collegeError, setCollegeError] = useState<string | null>(null);
  const [isCheckingCollege, setIsCheckingCollege] = useState(false);
  const [showDomainsGuide, setShowDomainsGuide] = useState(false);

  // Status & Feedback States
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    type: 'VERIFICATION_SENT' | 'MAGIC_LINK_SENT';
    email: string;
    message: string;
    token?: string;
    college?: any;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const targetEmail = studentMode === 'REGISTER' ? regEmail.trim() : loginEmail.trim();
    if (!targetEmail || !targetEmail.includes('@') || targetEmail.endsWith('@')) {
      setIdentifiedCollege(null);
      setCollegeError(null);
      return;
    }

    const domainPart = targetEmail.split('@')[1];
    if (!domainPart || !domainPart.includes('.')) {
      return;
    }

    const timer = setTimeout(async () => {
      setIsCheckingCollege(true);
      try {
        const res = await api.identifyCollege(targetEmail);
        if (res.success && res.college) {
          setIdentifiedCollege({
            ...res.college,
            canteensCount: res.canteensCount,
            hasMultipleCanteens: res.hasMultipleCanteens,
          });
          setCollegeError(null);
        }
      } catch (err: any) {
        setIdentifiedCollege(null);
        if (err.code === 'COLLEGE_NOT_SUPPORTED') {
          setCollegeError('This college is not currently supported.');
        } else {
          setCollegeError(null);
        }
      } finally {
        setIsCheckingCollege(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [regEmail, loginEmail, studentMode]);

  const handleStudentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setSuccessInfo(null);

    try {
      const res = await registerStudent({
        name: regName,
        email: regEmail,
        studentNumber: regStudentId,
        department: regDepartment,
        year: regYear,
        phone: regPhone,
      });

      setSuccessInfo({
        type: 'VERIFICATION_SENT',
        email: res.email,
        message: res.message || 'Verification link sent to your college email.',
        token: res.verificationToken,
      });
    } catch (err: any) {
      if (err.code === 'COLLEGE_NOT_SUPPORTED') {
        setError('This college is not currently supported.');
      } else {
        setError(err.message || 'Registration failed. Please check your details.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleStudentMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setSuccessInfo(null);

    try {
      const res = await requestMagicLink(loginEmail);
      setSuccessInfo({
        type: 'MAGIC_LINK_SENT',
        email: loginEmail,
        message: res.message || 'Authentication link sent to your college email.',
        token: res.magicLinkToken,
      });
    } catch (err: any) {
      if (err.code === 'COLLEGE_NOT_SUPPORTED') {
        setError('This college is not currently supported.');
      } else {
        setError(err.message || 'Failed to request login link.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const loggedUser = await staffLogin(staffEmail, staffPassword);
      handleLoginSuccess(loggedUser || user, navigate);
    } catch (err: any) {
      setError(err.message || 'Staff authentication failed. Please check credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickLogin = async (role: 'STUDENT' | 'STAFF' | 'SUB_ADMIN' | 'MAIN_ADMIN' | 'ADMIN') => {
    setIsLoading(true);
    setError(null);
    try {
      await switchRole(role);
      handleLoginSuccess({ role }, navigate);
    } catch (err: any) {
      setError(err.message || 'Quick login failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const loggedInUser = await loginWithGoogle();
      handleLoginSuccess(loggedInUser, navigate);
    } catch (err: any) {
      console.error('Google Sign In error:', err);
      if (err?.code === 'auth/popup-closed-by-user') {
        setError('Google sign-in popup was closed.');
      } else {
        setError(err?.message || 'Failed to authenticate with Google.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const copyTokenToClipboard = (tokenText: string) => {
    navigator.clipboard.writeText(tokenText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4 py-6 sm:py-10">
      <div className="bg-white rounded-3xl max-w-5xl w-full shadow-xl border border-[#E2EAF4] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* LEFT SHOWCASE PANEL (Storyboard Screen 1 — CETKR Royal Blue + Crest + Campus Photo) */}
        <div className="lg:col-span-5 bg-gradient-to-b from-[#064CA8] via-[#0A66D6] to-[#0D6FE3] text-white flex flex-col justify-between relative overflow-hidden">
          <div className="px-6 pt-8 pb-6 text-center space-y-4 relative z-10">
            <div className="flex justify-center">
              <CollegeCrest variant="light" size="lg" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-wide uppercase leading-tight">
                College of Engineering
                <span className="block">Trikaripur</span>
              </h1>
              <p className="text-xs sm:text-sm font-medium text-blue-100 tracking-wide">
                — Canteen Ordering Platform —
              </p>
              <p className="text-[11px] font-medium italic text-blue-200/90 pt-1">
                — Good Food &nbsp;|&nbsp; Better Days —
              </p>
            </div>
          </div>

          {/* Campus Building Photo */}
          <div className="relative mt-auto">
            <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-[#0C6AE0] to-transparent z-10 pointer-events-none" />
            <img
              src="/assets/aistudio/image_dcd758f3.png"
              alt="College of Engineering Trikaripur Campus"
              className="w-full h-56 sm:h-64 lg:h-72 object-cover object-center"
            />
          </div>

          {/* Mobile Get Started Action Bar */}
          <div className="lg:hidden bg-white p-4 border-t border-[#E2EAF4]">
            <button
              type="button"
              onClick={() => authFormRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="w-full py-3 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* RIGHT AUTH PANEL */}
        <div ref={authFormRef} className="lg:col-span-7 p-6 sm:p-8 space-y-5 bg-white">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                {authConfig?.canteenName || 'CETKR Canteen Portal'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sign in with your college ID, Google account, or instant demo persona
              </p>
            </div>
            <Link
              to="/"
              className="text-xs font-semibold text-[#0A66D6] hover:text-[#0856B8] whitespace-nowrap shrink-0"
            >
              Browse Menu
            </Link>
          </div>

          {/* Firebase Google Sign In */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isLoading}
              className="w-full py-2.5 px-4 bg-white hover:bg-[#F5F8FC] text-slate-800 font-semibold text-sm rounded-xl border border-[#D4E0EE] flex items-center justify-center space-x-3 transition cursor-pointer disabled:opacity-50"
            >
              <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="relative flex items-center justify-center my-1">
              <div className="border-t border-[#E2EAF4] w-full" />
              <span className="bg-white px-3 text-[11px] text-slate-400 font-medium absolute">
                or use college ID / persona
              </span>
            </div>
          </div>

          {/* 1-Click Demo Persona Bar */}
          <div className="p-3 bg-[#F5F8FC] rounded-2xl border border-[#E2EAF4] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center space-x-1">
                <Sparkles className="w-3.5 h-3.5 text-[#0A66D6]" />
                <span>1-Click Role-Based Login</span>
              </span>
              <span className="text-[10px] text-slate-400">Instant Demo</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => handleQuickLogin('STUDENT')}
                className="p-2 rounded-xl border border-[#CFE1FA] bg-[#EEF5FD] hover:bg-[#DCEBFA] text-[#0856B8] text-xs font-bold flex flex-col items-center justify-center transition cursor-pointer"
              >
                <UserCheck className="w-4 h-4 mb-0.5" />
                <span>Student</span>
              </button>

              <button
                type="button"
                onClick={() => handleQuickLogin('STAFF')}
                className="p-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-bold flex flex-col items-center justify-center transition cursor-pointer"
              >
                <ChefHat className="w-4 h-4 mb-0.5" />
                <span>Staff</span>
              </button>

              <button
                type="button"
                onClick={() => handleQuickLogin('SUB_ADMIN')}
                className="p-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex flex-col items-center justify-center transition cursor-pointer"
              >
                <Store className="w-4 h-4 mb-0.5" />
                <span>Sub Admin</span>
              </button>

              <button
                type="button"
                onClick={() => handleQuickLogin('MAIN_ADMIN')}
                className="p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold flex flex-col items-center justify-center transition cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 mb-0.5 text-slate-700" />
                <span>Main Admin</span>
              </button>
            </div>
          </div>

          {/* Role Tabs */}
          <div className="flex p-1 bg-[#F5F8FC] border border-[#E2EAF4] rounded-xl">
            <button
              type="button"
              onClick={() => {
                setActiveTab('STUDENT');
                setError(null);
                setSuccessInfo(null);
              }}
              className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer ${
                activeTab === 'STUDENT'
                  ? 'bg-white text-[#0A66D6] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              <span>Student (Passwordless)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('STAFF');
                setError(null);
                setSuccessInfo(null);
              }}
              className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer ${
                activeTab === 'STAFF'
                  ? 'bg-white text-[#0A66D6] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="w-4 h-4" />
              <span>Staff & Admin</span>
            </button>
          </div>

          {/* Success / Verification Link Banner */}
          {successInfo && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-left space-y-3">
              <div className="flex items-start space-x-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-emerald-900">
                    {successInfo.type === 'VERIFICATION_SENT'
                      ? 'Registration Link Dispatched!'
                      : 'Magic Login Link Dispatched!'}
                  </h4>
                  <p className="text-xs text-emerald-700 mt-0.5">
                    {successInfo.message} We sent it to{' '}
                    <span className="font-semibold text-emerald-900">{successInfo.email}</span>.
                  </p>
                </div>
              </div>

              {successInfo.token && (
                <div className="pt-2 border-t border-emerald-200 space-y-2">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                    Live Demo Test Link (Instant Activation)
                  </span>
                  <div className="flex items-center space-x-2">
                    <Link
                      to={
                        successInfo.type === 'VERIFICATION_SENT'
                          ? `/verify-email?token=${successInfo.token}`
                          : `/verify-magic-link?token=${successInfo.token}`
                      }
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center space-x-1.5 transition shadow-xs"
                    >
                      <span>Verify & Sign In Immediately</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => copyTokenToClipboard(successInfo.token!)}
                      title="Copy token"
                      className="p-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs border border-red-200 text-left flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          {/* TAB 1: STUDENT PASSWORDLESS FLOW */}
          {activeTab === 'STUDENT' && (
            <div className="space-y-4">
              <div className="flex border-b border-[#E2EAF4] text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setStudentMode('REGISTER');
                    setError(null);
                    setSuccessInfo(null);
                  }}
                  className={`pb-2 mr-5 transition cursor-pointer ${
                    studentMode === 'REGISTER'
                      ? 'text-[#0A66D6] font-bold border-b-2 border-[#0A66D6]'
                      : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  1. New Student: Register
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStudentMode('LOGIN');
                    setError(null);
                    setSuccessInfo(null);
                  }}
                  className={`pb-2 transition cursor-pointer ${
                    studentMode === 'LOGIN'
                      ? 'text-[#0A66D6] font-bold border-b-2 border-[#0A66D6]'
                      : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  2. Returning Student: Continue
                </button>
              </div>

              {studentMode === 'REGISTER' && (
                <form onSubmit={handleStudentRegister} className="space-y-3.5 text-xs text-left">
                  <div className="p-2.5 bg-[#EEF5FD] rounded-xl border border-[#CFE1FA] text-[11px] text-[#0856B8] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold block">Passwordless Student Registration</span>
                      <button
                        type="button"
                        onClick={() => setShowDomainsGuide(!showDomainsGuide)}
                        className="text-[#0A66D6] hover:text-[#0856B8] underline font-semibold flex items-center space-x-1 cursor-pointer"
                      >
                        <Info className="w-3 h-3" />
                        <span>{showDomainsGuide ? 'Hide Domains' : 'Allowed Email Domains'}</span>
                      </button>
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      Enter your official college email address to receive an instant verification link.
                    </p>
                  </div>

                  {showDomainsGuide && authConfig?.colleges && (
                    <div className="p-3 bg-[#F5F8FC] rounded-xl border border-[#E2EAF4] text-xs space-y-2">
                      <span className="font-bold text-slate-800 block text-[11px] uppercase tracking-wider">
                        Configured College & Allowed Domains
                      </span>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {authConfig.colleges.map((c: any) => (
                          <div key={c.id} className="p-2 bg-white rounded-lg border border-[#E2EAF4]">
                            <div className="flex items-center justify-between font-bold text-slate-900">
                              <span>
                                {c.name} ({c.shortCode})
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                {c.code}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {c.domains?.map((d: string) => (
                                <button
                                  key={d}
                                  type="button"
                                  onClick={() => setRegEmail(`student@${d}`)}
                                  className="text-[10px] font-mono px-1.5 py-0.5 bg-[#EEF5FD] text-[#0A66D6] border border-[#CFE1FA] rounded hover:bg-[#DCEBFA] transition cursor-pointer"
                                >
                                  @{d}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Full Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="e.g. Abhishek M"
                      required
                      className="w-full px-3 py-2 border border-[#D4E0EE] rounded-xl bg-[#F8FBFF] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6]"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Official College Email <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="e.g. student@cetkr.ac.in"
                        required
                        className={`w-full pl-9 pr-3 py-2 border rounded-xl bg-[#F8FBFF] focus:bg-white focus:outline-hidden focus:ring-2 transition ${
                          collegeError
                            ? 'border-red-400 focus:ring-red-400 bg-red-50/40'
                            : identifiedCollege
                            ? 'border-emerald-400 focus:ring-emerald-400 bg-emerald-50/20'
                            : 'border-[#D4E0EE] focus:ring-[#0A66D6]'
                        }`}
                      />
                    </div>

                    {isCheckingCollege && (
                      <p className="text-[11px] text-slate-400 mt-1">Checking college domain...</p>
                    )}

                    {identifiedCollege && (
                      <div className="mt-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start space-x-2 text-[11px]">
                        <Building2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <div className="font-bold flex items-center justify-between">
                            <span>
                              {identifiedCollege.name} ({identifiedCollege.shortCode})
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-200/70 text-emerald-800 text-[10px]">
                              {identifiedCollege.city || 'Campus'}
                            </span>
                          </div>
                          <p className="text-emerald-700 text-[10px] mt-0.5 flex items-center space-x-1">
                            <Store className="w-3 h-3 inline" />
                            <span>
                              {identifiedCollege.hasMultipleCanteens
                                ? `${identifiedCollege.canteensCount} canteens on campus`
                                : '1 active canteen (Automatically assigned)'}
                            </span>
                          </p>
                        </div>
                      </div>
                    )}

                    {collegeError && (
                      <div className="mt-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center space-x-1.5 text-xs font-semibold">
                        <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                        <span>{collegeError}</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Register / Roll ID <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={regStudentId}
                        onChange={(e) => setRegStudentId(e.target.value)}
                        placeholder="e.g. CETK/2026/1234"
                        required
                        className="w-full px-3 py-2 border border-[#D4E0EE] rounded-xl bg-[#F8FBFF] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6]"
                      />
                    </div>

                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Department</label>
                      <select
                        value={regDepartment}
                        onChange={(e) => setRegDepartment(e.target.value)}
                        className="w-full px-3 py-2 border border-[#D4E0EE] rounded-xl bg-[#F8FBFF] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6]"
                      >
                        <option value="Computer Science">Computer Science</option>
                        <option value="Electrical Eng">Electrical Eng</option>
                        <option value="Mechanical Eng">Mechanical Eng</option>
                        <option value="Civil Eng">Civil Eng</option>
                        <option value="Electronics & Comm">Electronics & Comm</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Academic Year</label>
                      <select
                        value={regYear}
                        onChange={(e) => setRegYear(e.target.value)}
                        className="w-full px-3 py-2 border border-[#D4E0EE] rounded-xl bg-[#F8FBFF] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6]"
                      >
                        <option value="1st Year">1st Year</option>
                        <option value="2nd Year">2nd Year</option>
                        <option value="3rd Year">3rd Year</option>
                        <option value="4th Year">4th Year</option>
                        <option value="Postgraduate">Postgraduate</option>
                      </select>
                    </div>

                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Phone (SMS Alerts)</label>
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full px-3 py-2 border border-[#D4E0EE] rounded-xl bg-[#F8FBFF] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading || Boolean(collegeError)}
                    className="w-full py-3 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] disabled:opacity-50 text-white font-bold text-xs shadow-sm transition flex items-center justify-center space-x-2 mt-2 cursor-pointer"
                  >
                    <span>{isLoading ? 'Sending Verification Link...' : 'Register & Send Verification Link'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {studentMode === 'LOGIN' && (
                <form onSubmit={handleStudentMagicLink} className="space-y-4 text-xs text-left">
                  <div className="p-2.5 bg-[#EEF5FD] rounded-xl border border-[#CFE1FA] text-[11px] text-[#0856B8] space-y-1">
                    <span className="font-bold block">Passwordless Student Access</span>
                    <p className="text-slate-600 leading-relaxed">
                      Enter your registered college email to receive a secure login link.
                    </p>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Official College Email</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="e.g. student@cetkr.ac.in"
                        required
                        className={`w-full pl-9 pr-3 py-2.5 border rounded-xl bg-[#F8FBFF] focus:bg-white focus:outline-hidden focus:ring-2 transition ${
                          collegeError
                            ? 'border-red-400 focus:ring-red-400 bg-red-50/40'
                            : identifiedCollege
                            ? 'border-emerald-400 focus:ring-emerald-400 bg-emerald-50/20'
                            : 'border-[#D4E0EE] focus:ring-[#0A66D6]'
                        }`}
                      />
                    </div>

                    {identifiedCollege && (
                      <div className="mt-2 p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center space-x-2 text-[11px]">
                        <Building2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="font-bold">
                          {identifiedCollege.name} ({identifiedCollege.shortCode})
                        </span>
                      </div>
                    )}

                    {collegeError && (
                      <div className="mt-2 p-2 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center space-x-1.5 text-xs font-semibold">
                        <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                        <span>{collegeError}</span>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading || Boolean(collegeError)}
                    className="w-full py-3 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] disabled:opacity-50 text-white font-bold text-xs shadow-sm transition flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{isLoading ? 'Sending Magic Link...' : 'Send Magic Login Link'}</span>
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TAB 2: STAFF & ADMIN PASSWORD FLOW */}
          {activeTab === 'STAFF' && (
            <form onSubmit={handleStaffLogin} className="space-y-4 text-xs text-left">
              <div className="p-2.5 bg-[#F5F8FC] rounded-xl border border-[#E2EAF4] text-[11px] text-slate-700 space-y-1">
                <span className="font-bold text-slate-900 block">Canteen Management Portal</span>
                <p className="text-slate-600 leading-relaxed">
                  Authorized kitchen operators and canteen administrators authenticate with institutional passwords.
                </p>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Staff / Admin Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    required
                    placeholder="staff@canteen.demo"
                    className="w-full pl-9 pr-3 py-2 border border-[#D4E0EE] rounded-xl bg-[#F8FBFF] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6]"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 border border-[#D4E0EE] rounded-xl bg-[#F8FBFF] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] text-white font-bold text-xs shadow-sm transition flex items-center justify-center space-x-2 cursor-pointer"
              >
                <span>{isLoading ? 'Authenticating...' : 'Sign In as Staff / Admin'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
