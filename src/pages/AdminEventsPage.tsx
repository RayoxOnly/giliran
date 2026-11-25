import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Calendar, Loader2, LogOut } from 'lucide-react';
import { Logo } from '../components/Logo';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export function AdminEventsPage() {
  const navigate = useNavigate();
  const [userEmail, setUserEmail] = useState<string>('');
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return;
    }

    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (isMounted) {
        setUserEmail(data.session?.user.email ?? '');
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (isMounted) {
        setUserEmail(nextSession?.user.email ?? '');
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSignOut() {
    setSignOutError(null);

    if (!supabase) {
      navigate('/login', { replace: true });
      return;
    }

    setSigningOut(true);

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setSignOutError(error.message);
        return;
      }
      navigate('/login', { replace: true });
    } catch {
      setSignOutError('Could not sign out right now. Please try again.');
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="border-b border-[#CBD5E1] bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/admin/events" aria-label="Giliran My Events" className="inline-flex items-center">
            <Logo />
          </Link>

          <div className="flex flex-wrap items-center gap-3">
            {userEmail && (
              <span className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2 text-base font-medium text-slate-700">
                {userEmail}
              </span>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 text-base font-bold text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {signingOut ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  <span>Signing Out...</span>
                </>
              ) : (
                <>
                  <LogOut className="h-5 w-5" aria-hidden="true" />
                  <span>Sign Out</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        {signOutError && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-xl border-2 border-[#DC2626] bg-[#FEE2E2] p-4 text-[#991B1B]"
          >
            <AlertCircle
              className="mt-0.5 h-6 w-6 shrink-0 text-[#DC2626]"
              aria-hidden="true"
            />
            <div>
              <p className="text-lg font-bold text-[#991B1B]">Sign Out Failed</p>
              <p className="mt-1 text-base font-medium text-[#991B1B]">{signOutError}</p>
            </div>
          </div>
        )}

        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            My Events
          </h1>
          <p className="mt-2 text-base text-slate-600">
            Review your aid distribution events here once you create one.
          </p>
        </div>

        <section
          aria-label="Events list"
          className="mt-6 rounded-2xl border-2 border-[#CBD5E1] bg-white p-8 text-center shadow-sm sm:p-12"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F766E]">
            <Calendar className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-5 text-xl font-bold text-slate-900">
            No events created yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-base text-slate-600">
            Your event list is empty right now. Event setup tools will appear in this
            dashboard in the next step.
          </p>
        </section>
      </main>
    </div>
  );
}
