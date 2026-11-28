import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

type AuthMode = 'signin' | 'signup';

export function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [checkingSession, setCheckingSession] = useState(isSupabaseConfigured);
  const [hasSession, setHasSession] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setCheckingSession(false);
      return;
    }

    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (isMounted) {
        setHasSession(Boolean(data.session));
        setCheckingSession(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (isMounted) {
        setHasSession(Boolean(nextSession));
        setCheckingSession(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (hasSession) {
    return <Navigate to="/admin/events" replace />;
  }

  function handleModeChange(nextMode: AuthMode) {
    setMode(nextMode);
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage(
        'Sign in is unavailable until Supabase environment variables are configured.'
      );
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);

    try {
      if (mode === 'signin') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (error) {
          setErrorMessage(error.message);
          return;
        }

        if (data.session) {
          navigate('/admin/events', { replace: true });
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });

        if (error) {
          setErrorMessage(error.message);
          return;
        }

        if (data.session) {
          navigate('/admin/events', { replace: true });
          return;
        }

        setSuccessMessage(
          'Account created. Check your email for a confirmation link, then sign in here.'
        );
        setMode('signin');
        setPassword('');
      }
    } catch {
      setErrorMessage('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const helperSubtitle =
    mode === 'signin'
      ? 'Sign in to manage recipient lists, coupons, live stock, and reconciliation.'
      : 'Create an Event Admin account to run auditable closed aid distributions.';

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#F6F9F8] text-slate-900">
      {/* Subtle Ambient Background */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="bg-dot-grid absolute inset-0 bg-[radial-gradient(rgba(15,92,77,0.09)_1px,transparent_1px)] opacity-60 [background-size:22px_22px]" />
        <motion.div
          animate={{ scale: [1, 1.07, 1], opacity: [0.35, 0.55, 0.35] }}
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[radial-gradient(circle,rgba(20,184,166,0.16)_0%,transparent_70%)]"
        />
        <motion.div
          animate={{ scale: [1, 1.06, 1], opacity: [0.3, 0.5, 0.3] }}
          transition={{ duration: 13, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
          className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-[radial-gradient(circle,rgba(15,118,110,0.14)_0%,transparent_70%)]"
        />
      </div>

      <header className="relative z-20 border-b border-emerald-900/5 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <Link
            to="/"
            aria-label="Giliran Home"
            className="inline-flex min-h-11 shrink-0 items-center"
          >
            <Logo />
          </Link>
          <Link
            to="/"
            className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900 sm:h-10 sm:px-4 sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-6xl items-center gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-12 lg:gap-12">
        {/* Left Editorial Brand Panel (desktop & tablet) */}
        <motion.div
          initial={{ opacity: 0, x: -18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="hidden space-y-6 lg:col-span-6 lg:block"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-900/10 bg-white/90 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-[#0F5C4D] shadow-sm">
            <ShieldCheck className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
            <span>Auditable Handover Ledger</span>
          </div>

          <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-slate-900 xl:text-4xl">
            One trustworthy record for{' '}
            <span className="bg-gradient-to-r from-[#0B4F43] to-[#14B8A6] bg-clip-text text-transparent">
              every aid package.
            </span>
          </h2>

          <p className="max-w-lg text-base leading-relaxed text-slate-600">
            Import your recipient list, print QR + 6-character tear-off coupons, and
            reconcile digital claims with physical stubs—without requiring recipients to
            own a smartphone.
          </p>

          <div className="space-y-3 pt-1">
            <div className="flex items-start gap-3.5 rounded-2xl border border-emerald-950/10 bg-white/85 p-4 shadow-sm backdrop-blur-sm">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#0F766E]">
                <QrCode className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Zero-App Recipient Access</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Printed A4 coupons with unambiguous 6-character fallback codes and tear-off stubs.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-2xl border border-emerald-950/10 bg-white/85 p-4 shadow-sm backdrop-blur-sm">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-[#0F766E]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Atomic One-Time Claim</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  PostgreSQL row-level locking ensures concurrent scans never hand out the same coupon twice.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-2xl border border-emerald-950/10 bg-white/85 p-4 shadow-sm backdrop-blur-sm">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Three-Way Reconciliation</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Match digital handovers, physical torn stubs, and remaining stock in one checkable report.
                </p>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right Auth Card */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto w-full max-w-lg lg:col-span-6"
        >
          <div className="surface-elevated min-w-0 rounded-3xl border border-emerald-950/10 bg-white/95 p-6 shadow-[0_20px_50px_-15px_rgba(15,92,77,0.14)] backdrop-blur-sm sm:p-8">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {mode === 'signin' ? 'Event Admin Sign In' : 'Create Admin Account'}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 sm:text-base">
              {helperSubtitle}
            </p>

            {/* Animated Mode Switcher */}
            <div
              className="relative mt-6 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200/90 bg-slate-100/80 p-1"
              role="tablist"
              aria-label="Authentication mode"
            >
              {(['signin', 'signup'] as const).map((tab) => {
                const active = mode === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleModeChange(tab)}
                    className={`relative z-10 min-h-[48px] rounded-lg px-4 text-sm font-bold transition-colors sm:text-base ${
                      active ? 'text-white' : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="loginAuthTab"
                        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                        className="absolute inset-0 -z-10 rounded-lg bg-gradient-to-r from-[#0B4F43] to-[#0F766E] shadow-sm"
                      />
                    )}
                    {tab === 'signin' ? 'Sign In' : 'Sign Up'}
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait">
              {!isSupabaseConfigured && (
                <motion.div
                  key="no-supabase"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  role="alert"
                  className="mt-5 flex items-start gap-3 rounded-xl border-2 border-[#D97706] bg-[#FEF3C7] p-4 text-[#92400E]"
                >
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]"
                    aria-hidden="true"
                  />
                  <div className="text-sm">
                    <p className="font-bold text-[#92400E]">Supabase Not Configured</p>
                    <p className="mt-1 font-medium text-[#92400E]">
                      Set <code className="font-mono font-semibold">VITE_SUPABASE_URL</code> and{' '}
                      <code className="font-mono font-semibold">VITE_SUPABASE_ANON_KEY</code> in
                      your <code className="font-mono font-semibold">.env</code> to enable sign in.
                    </p>
                  </div>
                </motion.div>
              )}

              {errorMessage && (
                <motion.div
                  key="auth-error"
                  initial={{ opacity: 0, x: 0 }}
                  animate={{ opacity: 1, x: [0, -6, 6, -3, 3, 0] }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35 }}
                  role="alert"
                  className="mt-5 flex items-start gap-3 rounded-xl border-2 border-[#DC2626] bg-[#FEE2E2] p-4 text-[#991B1B]"
                >
                  <AlertCircle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]"
                    aria-hidden="true"
                  />
                  <div className="text-sm">
                    <p className="font-bold text-[#991B1B]">Unable to Continue</p>
                    <p className="mt-0.5 font-medium text-[#991B1B]">{errorMessage}</p>
                  </div>
                </motion.div>
              )}

              {successMessage && (
                <motion.div
                  key="auth-success"
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  role="status"
                  className="mt-5 flex items-start gap-3 rounded-xl border-2 border-[#16A34A] bg-[#DCFCE7] p-4 text-[#14532D]"
                >
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]"
                    aria-hidden="true"
                  />
                  <div className="text-sm">
                    <p className="font-bold text-[#14532D]">Check Your Email</p>
                    <p className="mt-0.5 font-medium text-[#14532D]">{successMessage}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={!isSupabaseConfigured || submitting || checkingSession}
                  placeholder="organizer@example.org"
                  className="mt-1.5 block min-h-[52px] w-full min-w-0 rounded-xl border-2 border-slate-200 bg-white px-4 text-base text-slate-900 transition-all duration-150 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-4 focus:ring-[#0F766E]/10 disabled:cursor-not-allowed disabled:bg-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={!isSupabaseConfigured || submitting || checkingSession}
                    placeholder={
                      mode === 'signin' ? 'Enter your password' : 'Choose a strong password'
                    }
                    className="block min-h-[52px] w-full min-w-0 rounded-xl border-2 border-slate-200 bg-white pl-4 pr-12 text-base text-slate-900 transition-all duration-150 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-4 focus:ring-[#0F766E]/10 disabled:cursor-not-allowed disabled:bg-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                  >
                    {showPassword ? (
                      <EyeOff className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-5 w-5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <motion.button
                type="submit"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                disabled={!isSupabaseConfigured || submitting || checkingSession}
                className="btn-tactile mt-2 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0B4F43] to-[#0F766E] px-6 text-base font-bold text-white shadow-md transition hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting || checkingSession ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>
                      {checkingSession
                        ? 'Checking Session...'
                        : mode === 'signin'
                          ? 'Signing In...'
                          : 'Creating Account...'}
                    </span>
                  </>
                ) : (
                  <span>{mode === 'signin' ? 'Sign In to Dashboard' : 'Create Admin Account'}</span>
                )}
              </motion.button>
            </form>

            <div className="mt-6 flex items-start gap-3 rounded-xl border border-emerald-900/10 bg-[#F6F9F8] p-3.5 text-sm text-slate-700">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" aria-hidden="true" />
              <p>
                <span className="font-semibold text-slate-900">Table Staff?</span> You do not
                need an account. Open the desk link shared by your Event Admin.
              </p>
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
