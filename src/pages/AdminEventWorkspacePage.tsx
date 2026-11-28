import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Package,
  RefreshCw,
  Ticket as TicketIcon,
  Users,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  SkeletonList,
  StatusBadge,
} from '../components/ui/MotionPrimitives';
import { QuickGuideButton } from '../components/ui/QuickGuideModal';
import { AuditLogsTab } from '../components/admin/AuditLogsTab';
import { CouponsTab } from '../components/admin/CouponsTab';
import { IncidentsTab } from '../components/admin/IncidentsTab';
import { RecipientsTab } from '../components/admin/RecipientsTab';
import { ReconcileTab } from '../components/admin/ReconcileTab';
import { StockTab } from '../components/admin/StockTab';
import { WavesTab } from '../components/admin/WavesTab';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AuditLog,
  Event,
  EventStatus,
  Group,
  Handover,
  Incident,
  Recipient,
  ServiceTable,
  Ticket,
} from '../types/database';

type WorkspaceTabId =
  | 'recipients'
  | 'waves'
  | 'coupons'
  | 'stock'
  | 'incidents'
  | 'audit'
  | 'reconcile';

interface TabDefinition {
  id: WorkspaceTabId;
  label: string;
  subtitle: string;
}

const WORKSPACE_TABS: TabDefinition[] = [
  {
    id: 'recipients',
    label: '1. Recipients',
    subtitle: 'Add families by CSV or manual entry and organize them into community groups.',
  },
  {
    id: 'waves',
    label: '2. Waves & Tables',
    subtitle: 'Assign arrival times and service tables so crowds stay spread out.',
  },
  {
    id: 'coupons',
    label: '3. Coupons',
    subtitle: 'Generate, print, and reissue unique QR coupons for each registered family.',
  },
  {
    id: 'stock',
    label: '4. Stock',
    subtitle: 'Track remaining aid packages and record any manual stock adjustments.',
  },
  {
    id: 'incidents',
    label: '5. Incidents',
    subtitle: 'Review and resolve duplicate coupon scans, photocopies, or table conflicts.',
  },
  {
    id: 'audit',
    label: '6. Audit Logs',
    subtitle: 'Inspect a timestamped log of every handover, scan, and admin change.',
  },
  {
    id: 'reconcile',
    label: '7. Reconcile & Close',
    subtitle: 'Verify final package counts, export reports, and close the event safely.',
  },
];

const TOGGLEABLE_STATUSES: { value: 'draft' | 'active' | 'closed'; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'closed', label: 'Closed' },
];

function getStatusBadge(status: EventStatus): {
  label: string;
  variant: 'success' | 'warning' | 'neutral';
  pulse?: boolean;
} {
  switch (status) {
    case 'active':
      return { label: 'Active', variant: 'success', pulse: true };
    case 'ready':
      return { label: 'Ready', variant: 'warning' };
    case 'closed':
      return { label: 'Closed', variant: 'neutral' };
    case 'draft':
    default:
      return { label: 'Draft', variant: 'warning' };
  }
}

function formatEventDate(dateString: string): string {
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) {
    return dateString;
  }
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function AdminEventWorkspacePage() {
  const { eventId } = useParams<{ eventId: string }>();

  const [event, setEvent] = useState<Event | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [serviceTables, setServiceTables] = useState<ServiceTable[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [handovers, setHandovers] = useState<Handover[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTabId>('recipients');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const fetchWorkspaceData = useCallback(
    async (isInitialLoad = false) => {
      if (!eventId) {
        setLoadError('No event ID was provided in the address.');
        setLoading(false);
        return;
      }

      if (!isSupabaseConfigured || !supabase) {
        setLoadError(
          'Supabase is not configured. Please check your environment settings and try again.'
        );
        setLoading(false);
        return;
      }

      if (isInitialLoad) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setLoadError(null);

      try {
        const [
          eventRes,
          groupsRes,
          tablesRes,
          recipientsRes,
          ticketsRes,
          handoversRes,
          incidentsRes,
          auditLogsRes,
        ] = await Promise.all([
          supabase.from('events').select('*').eq('id', eventId).maybeSingle(),
          supabase.from('groups').select('*').eq('event_id', eventId).order('name'),
          supabase.from('service_tables').select('*').eq('event_id', eventId).order('name'),
          supabase.from('recipients').select('*').eq('event_id', eventId).order('name'),
          supabase
            .from('tickets')
            .select('*')
            .eq('event_id', eventId)
            .order('stub_number', { ascending: true }),
          supabase
            .from('handovers')
            .select('*')
            .eq('event_id', eventId)
            .order('claimed_at', { ascending: false }),
          supabase
            .from('incidents')
            .select('*')
            .eq('event_id', eventId)
            .order('created_at', { ascending: false }),
          supabase
            .from('audit_logs')
            .select('*')
            .eq('event_id', eventId)
            .order('created_at', { ascending: false }),
        ]);

        if (eventRes.error) {
          throw new Error(eventRes.error.message);
        }
        if (!eventRes.data) {
          setEvent(null);
          setLoadError('We could not find this event. It may have been removed.');
          return;
        }
        if (groupsRes.error) {
          throw new Error(groupsRes.error.message);
        }
        if (tablesRes.error) {
          throw new Error(tablesRes.error.message);
        }
        if (recipientsRes.error) {
          throw new Error(recipientsRes.error.message);
        }
        if (ticketsRes.error) {
          throw new Error(ticketsRes.error.message);
        }
        if (handoversRes.error) {
          throw new Error(handoversRes.error.message);
        }
        if (incidentsRes.error) {
          throw new Error(incidentsRes.error.message);
        }
        if (auditLogsRes.error) {
          throw new Error(auditLogsRes.error.message);
        }

        setEvent(eventRes.data as Event);
        setGroups((groupsRes.data ?? []) as Group[]);
        setServiceTables((tablesRes.data ?? []) as ServiceTable[]);
        setRecipients((recipientsRes.data ?? []) as Recipient[]);
        setTickets((ticketsRes.data ?? []) as Ticket[]);
        setHandovers((handoversRes.data ?? []) as Handover[]);
        setIncidents((incidentsRes.data ?? []) as Incident[]);
        setAuditLogs((auditLogsRes.data ?? []) as AuditLog[]);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not load event details. Please try again.';
        setLoadError(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [eventId]
  );

  useEffect(() => {
    void fetchWorkspaceData(true);
  }, [fetchWorkspaceData]);

  const refreshData = useCallback(async (): Promise<void> => {
    await fetchWorkspaceData(false);
  }, [fetchWorkspaceData]);

  async function handleStatusChange(nextStatus: 'draft' | 'active' | 'closed') {
    if (!event || !supabase || event.status === nextStatus) {
      return;
    }

    setStatusError(null);
    setUpdatingStatus(true);

    try {
      const { data, error } = await supabase
        .from('events')
        .update({ status: nextStatus })
        .eq('id', event.id)
        .select('*')
        .single();

      if (error) {
        throw new Error(error.message);
      }

      setEvent(data as Event);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not update the event status. Please try again.';
      setStatusError(message);
    } finally {
      setUpdatingStatus(false);
    }
  }

  const activeTabInfo =
    WORKSPACE_TABS.find((tab) => tab.id === activeTab) ?? WORKSPACE_TABS[0];

  const statusBadge = event ? getStatusBadge(event.status) : null;

  const issuedPassesCount = tickets.filter((t) => t.status !== 'revoked').length;
  const claimedCount = handovers.length;
  const totalQuota = event?.initial_stock ?? 0;
  const remainingStock = event?.remaining_stock ?? 0;
  const remainingRatio = totalQuota > 0 ? remainingStock / totalQuota : 0;
  const remainingBarColor =
    remainingStock === 0
      ? 'bg-[#DC2626]'
      : remainingRatio <= 0.2
        ? 'bg-[#D97706]'
        : 'bg-[#0F5C4D]';

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F6F9F8] font-sans text-base text-slate-900">
      <header className="sticky top-0 z-30 border-b border-emerald-900/5 bg-white/80 backdrop-blur-md print:hidden">
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
            <div className="flex flex-wrap items-center gap-2 sm:gap-4">
              <Link
                to="/admin/events"
                aria-label="Giliran My Events"
                className="inline-flex items-center"
              >
                <Logo />
              </Link>

              <Link
                to="/admin/events"
                className="btn-tactile surface-soft inline-flex min-h-11 sm:min-h-[52px] items-center justify-center gap-2 rounded-xl px-4 text-base font-bold text-slate-800 transition-colors hover:bg-emerald-950/[0.03]"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                <span>My Events</span>
              </Link>
            </div>

            {event && (
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
                <QuickGuideButton role="admin" />
                <button
                  type="button"
                  onClick={() => void refreshData()}
                  disabled={refreshing}
                  className="btn-tactile surface-soft inline-flex min-h-11 sm:min-h-[52px] min-w-0 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold text-slate-700 transition-colors hover:bg-emerald-950/[0.03] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-5 w-5 ${refreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
                </button>

                <div
                  role="group"
                  aria-label="Event status"
                  data-tour="admin-status"
                  className="surface-soft inline-flex min-w-0 rounded-xl p-1"
                >
                  {TOGGLEABLE_STATUSES.map((option) => {
                    const isSelected = event.status === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => void handleStatusChange(option.value)}
                        disabled={updatingStatus}
                        aria-pressed={isSelected}
                        className={`btn-tactile min-h-11 sm:min-h-[44px] rounded-lg px-3 sm:px-4 text-base font-bold transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                          isSelected
                            ? 'bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] text-white shadow-sm hover:from-[#0C4D40] hover:to-[#116958]'
                            : 'text-slate-700 hover:bg-emerald-950/[0.04]'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {event && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-t border-emerald-900/10 pt-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-bold tracking-[-0.03em] text-slate-900 sm:text-3xl">
                    {event.name}
                  </h1>
                  {statusBadge && (
                    <StatusBadge
                      variant={statusBadge.variant}
                      label={statusBadge.label}
                      pulse={statusBadge.pulse}
                    />
                  )}
                </div>
                <p className="mt-1 hidden text-base text-slate-600 sm:block">
                  Manage recipients, arrival waves, coupons, and handover reconciliation for this
                  event.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-sm sm:text-base text-slate-700">
                <span className="surface-soft inline-flex items-center gap-2 rounded-xl px-3.5 py-2 font-semibold">
                  <Package className="h-5 w-5 text-[#0F5C4D]" aria-hidden="true" />
                  <span>{event.package_type}</span>
                </span>
                <span className="surface-soft inline-flex items-center gap-2 rounded-xl px-3.5 py-2 font-semibold">
                  <Calendar className="h-5 w-5 text-[#0F5C4D]" aria-hidden="true" />
                  <span>{formatEventDate(event.event_date)}</span>
                </span>
                <span className="surface-soft inline-flex items-center gap-2 rounded-xl px-3.5 py-2 font-semibold">
                  <Users className="h-5 w-5 text-[#0F5C4D]" aria-hidden="true" />
                  <span>{recipients.length} families</span>
                </span>
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {statusError && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-xl border-2 border-[#DC2626] bg-[#FEE2E2] p-4 text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-[#DC2626]" aria-hidden="true" />
            <div>
              <p className="text-lg font-bold">Status Update Failed</p>
              <p className="mt-1 text-base font-medium">{statusError}</p>
            </div>
          </div>
        )}

        {loading ? (
          <div aria-label="Loading Event Workspace" className="w-full min-w-0">
            <SkeletonList count={4} />
          </div>
        ) : loadError || !event ? (
          <div
            role="alert"
            className="animate-pop-in w-full min-w-0 rounded-2xl border-2 border-[#DC2626] bg-[#FEE2E2] p-6 text-[#991B1B] sm:p-8"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-7 w-7 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-xl font-bold">Could Not Open Event</h2>
                <p className="mt-1 text-base font-medium">
                  {loadError ?? 'This event could not be loaded.'}
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link
                    to="/admin/events"
                    className="btn-tactile inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] px-6 text-base font-bold text-white shadow-sm transition-all hover:from-[#0C4D40] hover:to-[#116958]"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    <span>Back to My Events</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void fetchWorkspaceData(true)}
                    className="btn-tactile surface-soft inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl px-6 text-base font-bold text-slate-900 transition-colors hover:bg-emerald-950/[0.03]"
                  >
                    <RefreshCw className="h-5 w-5" aria-hidden="true" />
                    <span>Try Again</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            <section
              aria-label="Event distribution summary"
              data-tour="admin-kpis"
              className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 print:hidden"
            >
              <div className="surface-elevated min-w-0 rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Total Quota
                  </span>
                  <Package className="h-4 w-4 shrink-0 text-[#0F5C4D]" aria-hidden="true" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold tracking-[-0.03em] text-slate-900 sm:text-3xl">
                  <AnimatedNumber value={totalQuota} />
                </p>
                <AnimatedProgressBar
                  value={totalQuota}
                  max={Math.max(totalQuota, 1)}
                  colorClass="bg-[#0F5C4D]"
                  className="mt-3"
                />
              </div>

              <div className="surface-elevated min-w-0 rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Issued Passes
                  </span>
                  <TicketIcon className="h-4 w-4 shrink-0 text-[#157F6B]" aria-hidden="true" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold tracking-[-0.03em] text-slate-900 sm:text-3xl">
                  <AnimatedNumber value={issuedPassesCount} />
                </p>
                <AnimatedProgressBar
                  value={issuedPassesCount}
                  max={Math.max(totalQuota, issuedPassesCount, 1)}
                  colorClass="bg-[#157F6B]"
                  className="mt-3"
                />
              </div>

              <div className="surface-elevated min-w-0 rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Claimed
                  </span>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold tracking-[-0.03em] text-slate-900 sm:text-3xl">
                  <AnimatedNumber value={claimedCount} />
                </p>
                <AnimatedProgressBar
                  value={claimedCount}
                  max={Math.max(issuedPassesCount, totalQuota, 1)}
                  colorClass="bg-emerald-600"
                  className="mt-3"
                />
              </div>

              <div className="surface-elevated min-w-0 rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Remaining Stock
                  </span>
                  <Package className="h-4 w-4 shrink-0 text-[#0F5C4D]" aria-hidden="true" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold tracking-[-0.03em] text-slate-900 sm:text-3xl">
                  <AnimatedNumber value={remainingStock} />
                </p>
                <AnimatedProgressBar
                  value={remainingStock}
                  max={Math.max(totalQuota, 1)}
                  colorClass={remainingBarColor}
                  className="mt-3"
                />
              </div>
            </section>

            <nav aria-label="Event setup steps" data-tour="admin-tabs" className="mb-6 print:hidden">
              <div
                role="tablist"
                aria-label="Event workspace steps"
                className="surface-elevated flex overflow-x-auto no-scrollbar gap-1.5 rounded-2xl p-2 pb-1 sm:flex-wrap sm:gap-2 sm:pb-2"
              >
                {WORKSPACE_TABS.map((tab) => {
                  const isActive = tab.id === activeTab;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      id={`tab-${tab.id}`}
                      aria-selected={isActive}
                      aria-controls={`panel-${tab.id}`}
                      onClick={() => setActiveTab(tab.id)}
                      className={`btn-tactile relative inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-xl px-4 py-2 text-base font-bold transition-colors sm:min-h-[52px] ${
                        isActive
                          ? 'text-white'
                          : 'text-slate-700 hover:bg-emerald-950/[0.04]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="activeAdminTab"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 hidden px-1 text-base text-slate-600 sm:block">{activeTabInfo.subtitle}</p>
            </nav>

            <div
              role="tabpanel"
              id={`panel-${activeTab}`}
              aria-labelledby={`tab-${activeTab}`}
              data-tour="admin-panel"
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                >
                  {activeTab === 'recipients' && (
                    <RecipientsTab
                      event={event}
                      groups={groups}
                      recipients={recipients}
                      onRefresh={refreshData}
                    />
                  )}

                  {activeTab === 'waves' && (
                    <WavesTab
                      event={event}
                      groups={groups}
                      serviceTables={serviceTables}
                      onRefresh={refreshData}
                    />
                  )}

                  {activeTab === 'coupons' && (
                    <CouponsTab
                      event={event}
                      groups={groups}
                      serviceTables={serviceTables}
                      recipients={recipients}
                      tickets={tickets}
                      onRefresh={refreshData}
                    />
                  )}

                  {activeTab === 'stock' && (
                    <StockTab
                      event={event}
                      groups={groups}
                      recipients={recipients}
                      tickets={tickets}
                      handovers={handovers}
                      onRefresh={refreshData}
                    />
                  )}

                  {activeTab === 'incidents' && (
                    <IncidentsTab
                      event={event}
                      tickets={tickets}
                      recipients={recipients}
                      incidents={incidents}
                      onRefresh={refreshData}
                    />
                  )}

                  {activeTab === 'audit' && (
                    <AuditLogsTab auditLogs={auditLogs} serviceTables={serviceTables} />
                  )}

                  {activeTab === 'reconcile' && (
                    <ReconcileTab
                      event={event}
                      serviceTables={serviceTables}
                      tickets={tickets}
                      handovers={handovers}
                      incidents={incidents}
                      auditLogs={auditLogs}
                      onRefresh={refreshData}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
