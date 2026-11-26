import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  Users,
} from 'lucide-react';
import { Logo } from '../components/Logo';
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

function getStatusBadge(status: EventStatus) {
  switch (status) {
    case 'active':
      return {
        label: 'Active',
        classes: 'border-[#16A34A] bg-[#DCFCE7] text-[#166534]',
        icon: CheckCircle2,
      };
    case 'ready':
      return {
        label: 'Ready',
        classes: 'border-[#D97706] bg-[#FEF3C7] text-[#92400E]',
        icon: Clock,
      };
    case 'closed':
      return {
        label: 'Closed',
        classes: 'border-slate-400 bg-slate-100 text-slate-800',
        icon: Lock,
      };
    case 'draft':
    default:
      return {
        label: 'Draft',
        classes: 'border-[#D97706] bg-[#FEF3C7] text-[#92400E]',
        icon: FileText,
      };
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
  const StatusBadgeIcon = statusBadge?.icon ?? Clock;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F8FAFC] font-sans text-base text-slate-900">
      <header className="border-b border-slate-300 bg-white print:hidden">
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
                className="inline-flex min-h-11 sm:min-h-[56px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-base font-bold text-slate-800 transition-colors hover:bg-slate-50"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                <span>My Events</span>
              </Link>
            </div>

            {event && (
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
                <button
                  type="button"
                  onClick={() => void refreshData()}
                  disabled={refreshing}
                  className="inline-flex min-h-11 sm:min-h-[56px] min-w-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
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
                  className="inline-flex min-w-0 rounded-xl border border-slate-300 bg-[#F8FAFC] p-1"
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
                        className={`min-h-11 sm:min-h-[48px] rounded-lg px-3 sm:px-4 text-base font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                          isSelected
                            ? 'bg-[#0F766E] text-white hover:bg-[#115E59]'
                            : 'text-slate-700 hover:bg-white'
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
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-t border-slate-200 pt-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                    {event.name}
                  </h1>
                  {statusBadge && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-sm font-bold ${statusBadge.classes}`}
                    >
                      <StatusBadgeIcon className="h-4 w-4" aria-hidden="true" />
                      <span>{statusBadge.label}</span>
                    </span>
                  )}
                </div>
                <p className="mt-1 hidden text-base text-slate-600 sm:block">
                  Manage recipients, arrival waves, coupons, and handover reconciliation for this
                  event.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-base text-slate-700">
                <span className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2.5 font-semibold">
                  <Package className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
                  <span>{event.package_type}</span>
                </span>
                <span className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2.5 font-semibold">
                  <Calendar className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
                  <span>{formatEventDate(event.event_date)}</span>
                </span>
                <span className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2.5 font-semibold">
                  <Users className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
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
          <div className="flex w-full min-w-0 flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-16 text-center shadow-sm">
            <Loader2 className="h-10 w-10 animate-spin text-[#0F766E]" aria-hidden="true" />
            <p className="mt-4 text-lg font-bold text-slate-900">Loading Event Workspace</p>
            <p className="mt-1 hidden text-base text-slate-600 sm:block">
              Fetching your event details, groups, tables, and recipient list.
            </p>
          </div>
        ) : loadError || !event ? (
          <div
            role="alert"
            className="w-full min-w-0 rounded-2xl border-2 border-[#DC2626] bg-[#FEE2E2] p-6 text-[#991B1B] sm:p-8"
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
                    className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-6 text-base font-bold text-white transition-colors hover:bg-[#115E59]"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    <span>Back to My Events</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void fetchWorkspaceData(true)}
                    className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-6 text-base font-bold text-slate-900 transition-colors hover:bg-slate-50"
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
            <nav aria-label="Event setup steps" className="mb-6 print:hidden">
              <div
                role="tablist"
                aria-label="Event workspace steps"
                className="flex overflow-x-auto no-scrollbar gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-2 pb-1 shadow-sm sm:flex-wrap sm:gap-2 sm:pb-2"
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
                      className={`inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-xl px-4 py-2 text-base font-bold transition-colors sm:min-h-[56px] ${
                        isActive
                          ? 'bg-[#0F766E] text-white hover:bg-[#115E59]'
                          : 'border border-transparent bg-white text-slate-700 hover:border-slate-300 hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {tab.label}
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
            </div>
          </>
        )}
      </main>
    </div>
  );
}
