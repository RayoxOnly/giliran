import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Info,
  Loader2,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

type AuthMode = 'signin' | 'signup';

export function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      ? 'Enter your email and password below to open your event dashboard.'
      : 'Enter your email and choose a password below to create an Event Admin account.';

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F8FAFC] text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <Link
            to="/"
            aria-label="Giliran Home"
            className="inline-flex min-h-11 shrink-0 items-center"
          >
            <Logo />
          </Link>
          <Link
            to="/"
            className="btn-tactile inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900 sm:min-h-[56px] sm:text-base"
          >
            <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-col px-4 py-8 sm:px-6 sm:py-12">
        <div className="animate-page-enter min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {mode === 'signin' ? 'Event Admin Sign In' : 'Create Event Admin Account'}
          </h1>
          <p className="mt-2 text-base text-slate-600">{helperSubtitle}</p>

          <div
            className="mt-6 grid grid-cols-2 gap-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-1.5"
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => handleModeChange('signin')}
              className={`btn-tactile min-h-[56px] rounded-lg px-4 text-base font-semibold ${
                mode === 'signin'
                  ? 'bg-[#0F766E] text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => handleModeChange('signup')}
              className={`btn-tactile min-h-[56px] rounded-lg px-4 text-base font-semibold ${
                mode === 'signup'
                  ? 'bg-[#0F766E] text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white hover:text-slate-900'
              }`}
            >
              Sign Up
            </button>
          </div>

          {!isSupabaseConfigured && (
            <div
              role="alert"
              className="animate-pop-in mt-6 flex items-start gap-3 rounded-xl border-2 border-[#D97706] bg-[#FEF3C7] p-4 text-[#92400E]"
            >
              <AlertTriangle
                className="mt-0.5 h-6 w-6 shrink-0 text-[#D97706]"
                aria-hidden="true"
              />
              <div>
                <p className="text-lg font-bold text-[#92400E]">
                  Supabase Not Configured
                </p>
                <p className="mt-1 text-base font-medium text-[#92400E]">
                  Set <code className="font-mono font-semibold">VITE_SUPABASE_URL</code> and{' '}
                  <code className="font-mono font-semibold">VITE_SUPABASE_ANON_KEY</code> in your
                  environment to enable sign in and sign up.
                </p>
              </div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="animate-pop-in mt-6 flex items-start gap-3 rounded-xl border-2 border-[#DC2626] bg-[#FEE2E2] p-4 text-[#991B1B]"
            >
              <AlertCircle
                className="mt-0.5 h-6 w-6 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
              <div>
                <p className="text-lg font-bold text-[#991B1B]">Unable to Continue</p>
                <p className="mt-1 text-base font-medium text-[#991B1B]">{errorMessage}</p>
              </div>
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="animate-pop-in mt-6 flex items-start gap-3 rounded-xl border-2 border-[#16A34A] bg-[#DCFCE7] p-4 text-[#14532D]"
            >
              <CheckCircle2
                className="mt-0.5 h-6 w-6 shrink-0 text-[#16A34A]"
                aria-hidden="true"
              />
              <div>
                <p className="text-lg font-bold text-[#14532D]">Check Your Email</p>
                <p className="mt-1 text-base font-medium text-[#14532D]">
                  {successMessage}
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
            <div>
              <label
                htmlFor="auth-email"
                className="block text-base font-semibold text-slate-900"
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
                className="mt-2 block min-h-[56px] w-full min-w-0 rounded-xl border-2 border-[#CBD5E1] bg-white px-4 text-base text-slate-900 transition-all duration-150 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-4 focus:ring-[#0F766E]/10 disabled:cursor-not-allowed disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-base font-semibold text-slate-900"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={!isSupabaseConfigured || submitting || checkingSession}
                placeholder={
                  mode === 'signin' ? 'Enter your password' : 'Choose a password'
                }
                className="mt-2 block min-h-[56px] w-full min-w-0 rounded-xl border-2 border-[#CBD5E1] bg-white px-4 text-base text-slate-900 transition-all duration-150 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-4 focus:ring-[#0F766E]/10 disabled:cursor-not-allowed disabled:bg-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={!isSupabaseConfigured || submitting || checkingSession}
              className="btn-tactile flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-6 text-base font-bold text-white hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50"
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
                <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
              )}
            </button>
          </form>

          <div className="mt-6 flex items-start gap-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4">
            <Info
              className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]"
              aria-hidden="true"
            />
            <p className="text-base text-slate-700">
              <span className="font-semibold text-slate-900">Table Staff?</span> You do
              not need an account. Open the desk link shared by your Event Admin.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
