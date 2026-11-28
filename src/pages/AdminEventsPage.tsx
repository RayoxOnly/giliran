import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Loader2,
  LogOut,
  Package,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  SkeletonList,
  StatusBadge,
  type StatusBadgeVariant,
} from '../components/ui/MotionPrimitives';
import { QuickGuideButton } from '../components/ui/QuickGuideModal';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Event, EventStatus, ServiceTableInsert } from '../types/database';

const STATUS_CONFIG: Record<
  EventStatus,
  {
    label: string;
    variant: StatusBadgeVariant;
    pulse?: boolean;
  }
> = {
  draft: {
    label: 'Draft',
    variant: 'neutral',
  },
  ready: {
    label: 'Ready',
    variant: 'warning',
  },
  active: {
    label: 'Active',
    variant: 'success',
    pulse: true,
  },
  closed: {
    label: 'Closed',
    variant: 'danger',
  },
};

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatEventDate(dateStr: string): string {
  if (!dateStr) return 'No date set';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return dateStr;
  }
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function AdminEventsPage() {
  const navigate = useNavigate();

  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>('');
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const [events, setEvents] = useState<Event[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [eventDate, setEventDate] = useState(getTodayDateString);
  const [packageType, setPackageType] = useState('');
  const [initialStock, setInitialStock] = useState('100');
  const [tableCount, setTableCount] = useState('2');
  const [minutesPerPerson, setMinutesPerPerson] = useState('2');
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const loadEvents = useCallback(async (ownerId: string) => {
    if (!supabase) {
      setLoadingEvents(false);
      return;
    }

    setLoadingEvents(true);
    setFetchError(null);

    try {
      const { data, error } = await supabase
        .from('events')
        .select('*')
        .eq('owner_id', ownerId)
        .order('event_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) {
        setFetchError(error.message);
        return;
      }

      setEvents((data as Event[]) ?? []);
    } catch {
      setFetchError('Could not load your events right now. Please try again.');
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoadingEvents(false);
      return;
    }

    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      const sessionUser = data.session?.user ?? null;
      setUserId(sessionUser?.id ?? null);
      setUserEmail(sessionUser?.email ?? '');
      if (sessionUser?.id) {
        void loadEvents(sessionUser.id);
      } else {
        setLoadingEvents(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return;
      const sessionUser = nextSession?.user ?? null;
      setUserId(sessionUser?.id ?? null);
      setUserEmail(sessionUser?.email ?? '');
      if (sessionUser?.id) {
        void loadEvents(sessionUser.id);
      } else {
        setEvents([]);
        setLoadingEvents(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [loadEvents]);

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

  function openCreateModal() {
    setFormError(null);
    setName('');
    setEventDate(getTodayDateString());
    setPackageType('');
    setInitialStock('100');
    setTableCount('2');
    setMinutesPerPerson('2');
    setIsModalOpen(true);
  }

  function closeCreateModal() {
    if (creating) return;
    setIsModalOpen(false);
    setFormError(null);
  }

  async function handleCreateEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedPackageType = packageType.trim();
    const parsedInitialStock = Number(initialStock);
    const parsedTableCount = Number(tableCount);
    const parsedMinutesPerPerson = Number(minutesPerPerson);

    if (!trimmedName) {
      setFormError('Please enter an event name.');
      return;
    }
    if (!eventDate) {
      setFormError('Please choose an event date.');
      return;
    }
    if (!trimmedPackageType) {
      setFormError('Please enter a package type.');
      return;
    }
    if (!Number.isInteger(parsedInitialStock) || parsedInitialStock < 0) {
      setFormError('Initial stock must be a whole number of 0 or more.');
      return;
    }
    if (!Number.isInteger(parsedTableCount) || parsedTableCount < 1) {
      setFormError('Table count must be a whole number of at least 1.');
      return;
    }
    if (!Number.isInteger(parsedMinutesPerPerson) || parsedMinutesPerPerson < 1) {
      setFormError('Minutes per person must be a whole number of at least 1.');
      return;
    }

    if (!supabase || !userId) {
      setFormError('Your session is not ready. Please sign in again.');
      return;
    }

    setCreating(true);

    try {
      const { data: newEvent, error: eventError } = await supabase
        .from('events')
        .insert({
          owner_id: userId,
          name: trimmedName,
          event_date: eventDate,
          package_type: trimmedPackageType,
          initial_stock: parsedInitialStock,
          remaining_stock: parsedInitialStock,
          table_count: parsedTableCount,
          minutes_per_person: parsedMinutesPerPerson,
          status: 'draft',
        })
        .select()
        .single();

      if (eventError || !newEvent) {
        setFormError(eventError?.message ?? 'Could not create the event. Please try again.');
        return;
      }

      const createdEvent = newEvent as Event;

      const tableRows: ServiceTableInsert[] = Array.from(
        { length: parsedTableCount },
        (_, index) => ({
          event_id: createdEvent.id,
          name: `Table ${index + 1}`,
        }),
      );

      const { error: tablesError } = await supabase
        .from('service_tables')
        .insert(tableRows);

      if (tablesError) {
        setFormError(
          `Event was created, but service tables failed to save: ${tablesError.message}`,
        );
        await loadEvents(userId);
        return;
      }

      setIsModalOpen(false);
      navigate(`/admin/events/${createdEvent.id}`);
    } catch {
      setFormError('Something went wrong while creating the event. Please try again.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F6F9F8] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-emerald-900/5 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <Link
            to="/admin/events"
            aria-label="Giliran My Events"
            className="inline-flex min-h-11 shrink-0 items-center"
          >
            <Logo />
          </Link>

          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <QuickGuideButton role="events" />
            {userEmail && (
              <span className="surface-soft max-w-full truncate rounded-xl px-3 py-2 text-sm font-medium text-slate-700 sm:px-4 sm:text-base">
                {userEmail}
              </span>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="btn-tactile surface-soft inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-slate-800 transition-colors hover:bg-emerald-950/[0.03] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[56px] sm:px-5 sm:text-base"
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

      <main className="animate-page-enter mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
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

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.03em] text-slate-900 sm:text-3xl">
              My Events
            </h1>
            <p className="mt-1.5 text-base text-slate-600">
              Select an event to manage recipients, waves, and stock, or create a new event.
            </p>
          </div>

          <motion.button
            type="button"
            data-tour="events-create"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            onClick={openCreateModal}
            className="btn-tactile inline-flex min-h-[56px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] px-6 text-base font-bold text-white shadow-sm transition-all hover:from-[#0C4D40] hover:to-[#116958] hover:shadow-md sm:w-auto"
          >
            <span>+ Create New Event</span>
          </motion.button>
        </div>

        <section aria-label="Events list" data-tour="events-list" className="mt-8">
          {loadingEvents ? (
            <SkeletonList count={3} />
          ) : fetchError ? (
            <div
              role="alert"
              className="animate-pop-in rounded-2xl border-2 border-[#DC2626] bg-[#FEE2E2] p-6 text-[#991B1B]"
            >
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-6 w-6 shrink-0 text-[#DC2626]"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold">Could not load events</h2>
                  <p className="mt-1 text-base">{fetchError}</p>
                  {userId && (
                    <button
                      type="button"
                      onClick={() => void loadEvents(userId)}
                      className="btn-tactile mt-4 inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border border-[#DC2626] bg-white px-5 text-base font-bold text-[#991B1B] transition-colors hover:bg-red-50 sm:w-auto"
                    >
                      <RefreshCw className="h-5 w-5" aria-hidden="true" />
                      <span>Try Again</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : events.length === 0 ? (
            <div className="animate-card-enter surface-elevated rounded-2xl p-8 text-center sm:p-12">
              <div className="surface-soft mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-[#0F5C4D]">
                <Calendar className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="mt-5 text-xl font-bold tracking-[-0.03em] text-slate-900">
                No events created yet
              </h2>
              <p className="mx-auto mt-2 max-w-md text-base text-slate-600">
                Create your first aid distribution event to set up stock, service tables, and recipient waves.
              </p>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={openCreateModal}
                className="btn-tactile mt-6 inline-flex min-h-[56px] w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] px-6 text-base font-bold text-white shadow-sm transition-all hover:from-[#0C4D40] hover:to-[#116958] sm:w-auto"
              >
                + Create New Event
              </motion.button>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              {events.map((eventItem) => {
                const statusInfo = STATUS_CONFIG[eventItem.status] ?? STATUS_CONFIG.draft;
                const stockRatio =
                  eventItem.initial_stock > 0
                    ? eventItem.remaining_stock / eventItem.initial_stock
                    : 0;
                const stockBarColor =
                  eventItem.remaining_stock === 0
                    ? 'bg-[#DC2626]'
                    : stockRatio <= 0.2
                      ? 'bg-[#D97706]'
                      : 'bg-[#0F5C4D]';

                return (
                  <motion.article
                    key={eventItem.id}
                    whileHover={{ y: -4 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                    onClick={() => navigate(`/admin/events/${eventItem.id}`)}
                    className="animate-card-enter surface-elevated flex min-w-0 cursor-pointer flex-col justify-between rounded-2xl border border-emerald-950/10 p-5 shadow-sm transition-all duration-200 hover:border-[#0F766E]/45 hover:shadow-[0_14px_34px_-12px_rgba(15,118,110,0.18)] sm:p-6"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <h2 className="min-w-0 break-words text-xl font-bold tracking-[-0.03em] text-slate-900">
                          {eventItem.name}
                        </h2>
                        <StatusBadge
                          variant={statusInfo.variant}
                          label={statusInfo.label}
                          pulse={statusInfo.pulse}
                        />
                      </div>

                      <div className="mt-4 space-y-2.5 text-base text-slate-700">
                        <div className="flex items-center gap-2.5">
                          <Calendar
                            className="h-5 w-5 shrink-0 text-[#0F5C4D]"
                            aria-hidden="true"
                          />
                          <span>{formatEventDate(eventItem.event_date)}</span>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <Package
                            className="h-5 w-5 shrink-0 text-[#0F5C4D]"
                            aria-hidden="true"
                          />
                          <span>{eventItem.package_type}</span>
                        </div>

                        <div className="pt-1 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-sm font-medium text-slate-700">
                            <span>Remaining Stock</span>
                            <span className="font-mono font-bold text-[#0F5C4D]">
                              <AnimatedNumber value={eventItem.remaining_stock} /> / {eventItem.initial_stock}
                            </span>
                          </div>
                          <AnimatedProgressBar
                            value={eventItem.remaining_stock}
                            max={eventItem.initial_stock}
                            colorClass={stockBarColor}
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <span className="surface-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-base font-medium text-slate-800">
                            <Users className="h-4 w-4 text-[#0F5C4D]" aria-hidden="true" />
                            <span className="font-mono font-bold">
                              {eventItem.table_count}
                            </span>
                            <span>
                              {eventItem.table_count === 1 ? 'Table' : 'Tables'}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 border-t border-emerald-900/10 pt-4">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/admin/events/${eventItem.id}`);
                        }}
                        className="btn-tactile inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] px-5 text-base font-bold text-white shadow-sm transition-all hover:from-[#0C4D40] hover:to-[#116958]"
                      >
                        <span>Open Workspace</span>
                        <ArrowRight className="h-5 w-5" aria-hidden="true" />
                      </motion.button>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            key="create-event-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-event-title"
          >
            <motion.div
              key="create-event-dialog"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="surface-elevated max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl p-5 sm:p-8"
            >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2
                  id="create-event-title"
                  className="text-2xl font-bold tracking-[-0.03em] text-slate-900"
                >
                  Create New Event
                </h2>
                <p className="mt-1 text-base text-slate-600">
                  Enter your event details below to set up initial stock and service tables.
                </p>
              </div>
              <button
                type="button"
                onClick={closeCreateModal}
                disabled={creating}
                aria-label="Close modal"
                className="btn-tactile inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 sm:min-h-[56px] sm:min-w-[56px]"
              >
                <X className="h-6 w-6" aria-hidden="true" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-3 rounded-xl border-2 border-[#DC2626] bg-[#FEE2E2] p-4 text-[#991B1B]"
              >
                <AlertCircle
                  className="mt-0.5 h-6 w-6 shrink-0 text-[#DC2626]"
                  aria-hidden="true"
                />
                <p className="text-base font-medium">{formError}</p>
              </div>
            )}

            <form onSubmit={handleCreateEvent} className="mt-6 space-y-5">
              <div>
                <label
                  htmlFor="event-name"
                  className="block text-base font-bold text-slate-800"
                >
                  Event Name
                </label>
                <input
                  id="event-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ramadan Zakat Distribution"
                  className="mt-1.5 block min-h-[56px] w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="event-date"
                    className="block text-base font-bold text-slate-800"
                  >
                    Event Date
                  </label>
                  <input
                    id="event-date"
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="mt-1.5 block min-h-[56px] w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="package-type"
                    className="block text-base font-bold text-slate-800"
                  >
                    Package Type
                  </label>
                  <input
                    id="package-type"
                    type="text"
                    required
                    value={packageType}
                    onChange={(e) => setPackageType(e.target.value)}
                    placeholder="Zakat Fitrah Package"
                    className="mt-1.5 block min-h-[56px] w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="initial-stock"
                    className="block text-base font-bold text-slate-800"
                  >
                    Initial Stock
                  </label>
                  <input
                    id="initial-stock"
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={initialStock}
                    onChange={(e) => setInitialStock(e.target.value)}
                    className="mt-1.5 block min-h-[56px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="table-count"
                    className="block text-base font-bold text-slate-800"
                  >
                    Table Count
                  </label>
                  <input
                    id="table-count"
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={tableCount}
                    onChange={(e) => setTableCount(e.target.value)}
                    className="mt-1.5 block min-h-[56px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="minutes-per-person"
                    className="block text-base font-bold text-slate-800"
                  >
                    Minutes / Person
                  </label>
                  <input
                    id="minutes-per-person"
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={minutesPerPerson}
                    onChange={(e) => setMinutesPerPerson(e.target.value)}
                    className="mt-1.5 block min-h-[56px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeCreateModal}
                  disabled={creating}
                  className="btn-tactile inline-flex min-h-[56px] w-full items-center justify-center rounded-xl border border-slate-200/80 bg-white px-6 text-base font-bold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 sm:w-auto"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={creating}
                  className="btn-tactile inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] px-6 text-base font-bold text-white shadow-sm transition-all hover:from-[#0C4D40] hover:to-[#116958] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  {creating ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      <span>Creating Event...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                      <span>Create Event</span>
                    </>
                  )}
                </motion.button>
              </div>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
