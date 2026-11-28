import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileCheck2,
  Lock,
  Printer,
  Search,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  SuccessCheckmark,
} from '../ui/MotionPrimitives';
import type {
  AuditLog,
  Event,
  Handover,
  Incident,
  RetentionMode,
  ServiceTable,
  Ticket,
} from '../../types/database';

export interface ReconcileTabProps {
  event: Event;
  serviceTables: ServiceTable[];
  tickets: Ticket[];
  handovers: Handover[];
  incidents: Incident[];
  auditLogs: AuditLog[];
  onRefresh: () => Promise<void>;
}

interface RepresentativeHandoverRow {
  handover_id: string;
  claimed_at: string;
  table_name: string;
  collector_name: string;
  recipient_name: string;
  stub_number: number;
  code_6: string;
}

function getDefaultRetentionEndDate(eventDate: string): string {
  const base = eventDate ? new Date(`${eventDate}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + 30);
    return fallback.toISOString().slice(0, 10);
  }
  base.setDate(base.getDate() + 30);
  return base.toISOString().slice(0, 10);
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return parsed;
}

function formatSignedDelta(value: number): string {
  if (value > 0) return `+${value}`;
  return String(value);
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export const ReconcileTab: React.FC<ReconcileTabProps> = ({
  event,
  serviceTables,
  tickets,
  handovers,
  incidents,
  auditLogs,
  onRefresh,
}) => {
  const [physicalTornStubsInput, setPhysicalTornStubsInput] = useState<string>('');
  const [remainingPackagesInput, setRemainingPackagesInput] = useState<string>(
    String(event.remaining_stock),
  );
  const [traceSearch, setTraceSearch] = useState<string>('');
  const [retentionMode, setRetentionMode] = useState<RetentionMode>(
    event.retention_mode ?? 'anonymize',
  );
  const [retentionEndDate, setRetentionEndDate] = useState<string>(
    event.retention_end_date ?? getDefaultRetentionEndDate(event.event_date),
  );
  const [closing, setClosing] = useState<boolean>(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [closeSuccess, setCloseSuccess] = useState<string | null>(null);
  const [repRows, setRepRows] = useState<RepresentativeHandoverRow[]>([]);
  const [loadingRepRows, setLoadingRepRows] = useState<boolean>(false);
  const [repError, setRepError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;

    const fetchRepresentatives = async () => {
      setLoadingRepRows(true);
      setRepError(null);
      const { data, error } = await client.rpc('get_representative_handovers', {
        p_event_id: event.id,
      });
      if (cancelled) return;
      if (error) {
        setRepError(error.message);
        setRepRows([]);
      } else {
        setRepRows((data as RepresentativeHandoverRow[]) ?? []);
      }
      setLoadingRepRows(false);
    };

    void fetchRepresentatives();
    return () => {
      cancelled = true;
    };
  }, [event.id, handovers.length]);

  const isClosed = event.status === 'closed';

  const ticketMap = useMemo(() => {
    const map = new Map<string, Ticket>();
    for (const ticket of tickets) {
      map.set(ticket.id, ticket);
    }
    return map;
  }, [tickets]);

  const tableMap = useMemo(() => {
    const map = new Map<string, ServiceTable>();
    for (const table of serviceTables) {
      map.set(table.id, table);
    }
    return map;
  }, [serviceTables]);

  // Three-way reconciliation numbers
  const digitalHandovers = handovers.length;
  const physicalTornStubs = parseNonNegativeInt(physicalTornStubsInput);
  const remainingPhysicalPackages = parseNonNegativeInt(remainingPackagesInput);
  const physicalOutbound =
    remainingPhysicalPackages !== null
      ? event.initial_stock - remainingPhysicalPackages
      : null;

  const hasAllThreeInputs =
    physicalTornStubs !== null && physicalOutbound !== null;

  const isBalanced =
    hasAllThreeInputs &&
    digitalHandovers === physicalTornStubs &&
    physicalTornStubs === physicalOutbound;

  // Operational summary counters
  const duplicateAttemptsBlocked = useMemo(
    () => auditLogs.filter((log) => log.result === 'duplicate_attempt').length,
    [auditLogs],
  );

  const openIncidentsCount = useMemo(
    () => incidents.filter((incident) => incident.status === 'open').length,
    [incidents],
  );

  const reissuedCouponsCount = useMemo(() => {
    const fromTickets = tickets.filter((ticket) => ticket.issue_version > 1).length;
    const fromAuditLogs = auditLogs.filter(
      (log) => log.action === 'reissue_ticket',
    ).length;
    return Math.max(fromTickets, fromAuditLogs);
  }, [tickets, auditLogs]);

  const representativePickupsCount = useMemo(
    () =>
      handovers.filter(
        (handover) =>
          typeof handover.collector_name === 'string' &&
          handover.collector_name.trim().length > 0,
      ).length,
    [handovers],
  );

  const outOfWaveHandoversCount = useMemo(
    () => handovers.filter((handover) => handover.out_of_wave === true).length,
    [handovers],
  );

  // Drill-down trace rows for reconciliation
  const traceRows = useMemo(() => {
    const rows = handovers.map((handover) => {
      const ticket = ticketMap.get(handover.ticket_id);
      const table = tableMap.get(handover.service_table_id);
      const stubNumber = ticket ? ticket.stub_number : null;
      const tableName = table ? table.name : 'Unknown Table';
      const collector =
        handover.collector_name && handover.collector_name.trim().length > 0
          ? handover.collector_name.trim()
          : 'Recipient (Self)';

      return {
        id: handover.id,
        stubNumber,
        stubLabel:
          stubNumber !== null ? `#${String(stubNumber).padStart(3, '0')}` : '—',
        tableName,
        claimedAt: handover.claimed_at,
        collector,
        isRepresentative: Boolean(
          handover.collector_name && handover.collector_name.trim().length > 0,
        ),
        outOfWave: handover.out_of_wave,
      };
    });

    rows.sort((a, b) => {
      if (a.stubNumber !== null && b.stubNumber !== null) {
        return a.stubNumber - b.stubNumber;
      }
      return a.claimedAt.localeCompare(b.claimedAt);
    });

    return rows;
  }, [handovers, ticketMap, tableMap]);

  const filteredTraceRows = useMemo(() => {
    const query = traceSearch.trim().toLowerCase();
    if (!query) return traceRows;
    return traceRows.filter(
      (row) =>
        row.stubLabel.toLowerCase().includes(query) ||
        row.tableName.toLowerCase().includes(query) ||
        row.collector.toLowerCase().includes(query),
    );
  }, [traceRows, traceSearch]);

  // Aggregate table breakdown for PII-free donor summary
  const tableBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const table of serviceTables) {
      counts.set(table.id, 0);
    }
    for (const handover of handovers) {
      counts.set(
        handover.service_table_id,
        (counts.get(handover.service_table_id) ?? 0) + 1,
      );
    }
    return serviceTables.map((table) => ({
      id: table.id,
      name: table.name,
      count: counts.get(table.id) ?? 0,
    }));
  }, [serviceTables, handovers]);

  const handleExportCsv = () => {
    const lines: string[] = [];

    lines.push(['Section', 'Metric', 'Value'].map(escapeCsvCell).join(','));
    lines.push(['Event', 'Event Name', event.name].map(escapeCsvCell).join(','));
    lines.push(['Event', 'Event Date', event.event_date].map(escapeCsvCell).join(','));
    lines.push(['Event', 'Package Type', event.package_type].map(escapeCsvCell).join(','));
    lines.push(['Event', 'Status', event.status].map(escapeCsvCell).join(','));
    lines.push(
      ['Reconciliation', 'Initial Stock', event.initial_stock]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      ['Reconciliation', 'Digital Handovers', digitalHandovers]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      [
        'Reconciliation',
        'Physical Torn Stubs Collected',
        physicalTornStubs !== null ? physicalTornStubs : 'Not Entered',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      [
        'Reconciliation',
        'Remaining Physical Packages',
        remainingPhysicalPackages !== null
          ? remainingPhysicalPackages
          : 'Not Entered',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      [
        'Reconciliation',
        'Physical Outbound',
        physicalOutbound !== null ? physicalOutbound : 'Not Calculated',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      [
        'Reconciliation',
        'Status',
        !hasAllThreeInputs
          ? 'Pending Physical Count'
          : isBalanced
            ? 'BALANCED (0 Variance)'
            : 'VARIANCE DETECTED',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      ['Operations', 'Duplicate Attempts Blocked', duplicateAttemptsBlocked]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      ['Operations', 'Incidents Logged', incidents.length]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      ['Operations', 'Open Incidents', openIncidentsCount]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      ['Operations', 'Reissued Coupons', reissuedCouponsCount]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      ['Operations', 'Representative / Home-Delivery Pickups', representativePickupsCount]
        .map(escapeCsvCell)
        .join(','),
    );
    lines.push(
      ['Operations', 'Out-of-Wave Handovers', outOfWaveHandoversCount]
        .map(escapeCsvCell)
        .join(','),
    );

    lines.push('');
    lines.push(
      ['Stub Number', 'Service Table', 'Claimed At', 'Pickup Type', 'Out of Wave']
        .map(escapeCsvCell)
        .join(','),
    );

    for (const row of traceRows) {
      lines.push(
        [
          row.stubLabel,
          row.tableName,
          row.claimedAt,
          row.isRepresentative ? 'Representative / Delivery' : 'Standard',
          row.outOfWave ? 'Yes' : 'No',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }

    const csvContent = lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const safeName = event.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `giliran-reconciliation-${safeName || 'event'}-${event.event_date}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handlePrintDonorSummary = () => {
    window.print();
  };

  const handleCloseEvent = async () => {
    setCloseError(null);
    setCloseSuccess(null);

    if (!supabase) {
      setCloseError('Supabase is not configured. Cannot close the event.');
      return;
    }

    if (retentionMode === 'lpj_archive' && !retentionEndDate) {
      setCloseError('Please select a retention end date for LPJ Archive mode.');
      return;
    }

    setClosing(true);
    try {
      const { error } = await supabase.rpc('close_event_with_retention', {
        p_event_id: event.id,
        p_retention_mode: retentionMode,
        p_retention_end_date:
          retentionMode === 'lpj_archive' ? retentionEndDate : null,
      });

      if (error) {
        setCloseError(error.message || 'Failed to close event.');
        return;
      }

      await onRefresh();
      setCloseSuccess(
        'Event closed, desk links locked, and data retention policy applied.',
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error closing event.';
      setCloseError(message);
    } finally {
      setClosing(false);
    }
  };

  return (
    <div>
      {/* Interactive Screen UI */}
      <div className="min-w-0 space-y-6 print:hidden">
        {/* Section 1: Three-Way Reconciliation */}
        <section className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
                <ClipboardCheck className="h-6 w-6 text-[#0F766E]" />
                Three-Way Reconciliation
              </h2>
              <p className="mt-1 hidden text-base text-slate-600 sm:block">
                Enter the physical stub and remaining package counts to verify they match digital handovers.
              </p>
            </div>
            <div className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-base">
              <span className="text-slate-600">Initial Stock: </span>
              <span className="font-mono font-bold text-slate-900">
                <AnimatedNumber value={event.initial_stock} />
              </span>
            </div>
          </div>

          <div className="mb-5">
            <AnimatedProgressBar
              value={digitalHandovers}
              max={event.initial_stock}
              label="Distribution Progress"
            />
          </div>

          {/* Physical Count Inputs */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="physical-torn-stubs"
                className="mb-1.5 block text-base font-semibold text-slate-800"
              >
                Physical Torn Stubs Collected
              </label>
              <input
                id="physical-torn-stubs"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={physicalTornStubsInput}
                onChange={(e) => setPhysicalTornStubsInput(e.target.value)}
                placeholder="Enter counted torn stubs"
                className="min-h-[56px] w-full min-w-0 rounded-lg border border-slate-300 bg-white px-4 font-mono text-lg font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="remaining-physical-packages"
                className="mb-1.5 block text-base font-semibold text-slate-800"
              >
                Remaining Physical Packages
              </label>
              <input
                id="remaining-physical-packages"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={remainingPackagesInput}
                onChange={(e) => setRemainingPackagesInput(e.target.value)}
                placeholder="Enter remaining packages on site"
                className="min-h-[56px] w-full min-w-0 rounded-lg border border-slate-300 bg-white px-4 font-mono text-lg font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>
          </div>

          {/* Three Numbers Comparison Strip */}
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0F766E]/40 hover:shadow-md">
              <div className="text-base font-medium text-slate-600">
                1. Digital Handovers
              </div>
              <div className="mt-1 font-mono text-3xl font-bold text-slate-900">
                <AnimatedNumber value={digitalHandovers} />
              </div>
              <div className="mt-1 hidden text-sm text-slate-500 sm:block">
                Recorded scans &amp; manual claims
              </div>
            </div>

            <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0F766E]/40 hover:shadow-md">
              <div className="text-base font-medium text-slate-600">
                2. Physical Torn Stubs
              </div>
              <div className="mt-1 font-mono text-3xl font-bold text-slate-900">
                {physicalTornStubs !== null ? (
                  <AnimatedNumber value={physicalTornStubs} />
                ) : (
                  '—'
                )}
              </div>
              <div className="mt-1 hidden text-sm text-slate-500 sm:block">
                Manual count from collection box
              </div>
            </div>

            <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0F766E]/40 hover:shadow-md">
              <div className="text-base font-medium text-slate-600">
                3. Physical Outbound
              </div>
              <div className="mt-1 font-mono text-3xl font-bold text-slate-900">
                {physicalOutbound !== null ? (
                  <AnimatedNumber value={physicalOutbound} />
                ) : (
                  '—'
                )}
              </div>
              <div className="mt-1 font-mono text-sm text-slate-500">
                {event.initial_stock} −{' '}
                {remainingPhysicalPackages !== null
                  ? remainingPhysicalPackages
                  : '?'}
              </div>
            </div>
          </div>

          {/* Reconciliation Result Banner */}
          {!hasAllThreeInputs ? (
            <div className="animate-pop-in print:animate-none mt-5 flex items-center gap-3 rounded-xl border border-slate-300 bg-slate-50 p-4 text-base text-slate-700">
              <AlertTriangle className="h-6 w-6 shrink-0 text-amber-600" />
              <span>
                Enter both physical counts above to run the automatic three-way variance check.
              </span>
            </div>
          ) : isBalanced ? (
            <div
              className="animate-pop-in print:animate-none mt-5 flex items-center gap-3 rounded-xl border p-5"
              style={{
                backgroundColor: '#DCFCE7',
                borderColor: '#16A34A',
                color: '#14532D',
              }}
            >
              <CheckCircle2
                className="h-7 w-7 shrink-0"
                style={{ color: '#16A34A' }}
              />
              <div>
                <div className="text-lg font-bold">BALANCED (0 Variance)</div>
                <div className="text-base">
                  All three counts match at{' '}
                  <span className="font-mono font-bold">{digitalHandovers}</span>{' '}
                  packages distributed.
                </div>
              </div>
            </div>
          ) : (
            <div
              className="animate-pop-in print:animate-none mt-5 rounded-xl border p-5"
              style={{
                backgroundColor: '#FEE2E2',
                borderColor: '#DC2626',
                color: '#7F1D1D',
              }}
            >
              <div className="flex items-start gap-3">
                <XCircle
                  className="mt-0.5 h-7 w-7 shrink-0"
                  style={{ color: '#DC2626' }}
                />
                <div className="flex-1">
                  <div className="text-lg font-bold">
                    VARIANCE DETECTED — Counts Do Not Match
                  </div>
                  <p className="mt-1 text-base">
                    Review the differences below and use the handover trace table to locate missing stubs or unlogged packages.
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-red-300 bg-white/80 p-3">
                      <div className="text-sm font-medium text-red-900">
                        Stubs vs Digital
                      </div>
                      <div className="font-mono text-xl font-bold text-red-700">
                        {formatSignedDelta(physicalTornStubs - digitalHandovers)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-red-300 bg-white/80 p-3">
                      <div className="text-sm font-medium text-red-900">
                        Outbound vs Digital
                      </div>
                      <div className="font-mono text-xl font-bold text-red-700">
                        {formatSignedDelta(physicalOutbound - digitalHandovers)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-red-300 bg-white/80 p-3">
                      <div className="text-sm font-medium text-red-900">
                        Outbound vs Stubs
                      </div>
                      <div className="font-mono text-xl font-bold text-red-700">
                        {formatSignedDelta(physicalOutbound - physicalTornStubs)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Drill-down Trace Table (shown on variance, or expandable/searchable for audit) */}
          {hasAllThreeInputs && !isBalanced && (
            <div className="mt-6 w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-900">
                    Handover Trace Table
                  </h3>
                  <p className="hidden text-base text-slate-600 sm:block">
                    Check each digital handover by stub number, table, timestamp, and collector.
                  </p>
                </div>
                <div className="relative w-full min-w-0 sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={traceSearch}
                    onChange={(e) => setTraceSearch(e.target.value)}
                    placeholder="Filter stub, table, collector..."
                    className="min-h-[44px] w-full min-w-0 rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-300">
                <table className="min-w-full divide-y divide-slate-200 text-left text-base">
                  <thead className="bg-slate-50 text-sm font-semibold uppercase tracking-wide text-slate-700">
                    <tr>
                      <th className="px-4 py-3">Stub #</th>
                      <th className="px-4 py-3">Service Table</th>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Collector</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {filteredTraceRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-6 text-center text-base text-slate-500"
                        >
                          No matching handover records found.
                        </td>
                      </tr>
                    ) : (
                      filteredTraceRows.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50">
                          <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-slate-900">
                            {row.stubLabel}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-800">
                            {row.tableName}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-sm text-slate-600">
                            {formatDateTime(row.claimedAt)}
                          </td>
                          <td className="px-4 py-3 text-slate-800">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{row.collector}</span>
                              {row.outOfWave && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  Out-of-Wave
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* Section 2: Operational Summary Counters */}
        <section className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-4">
            <h2 className="text-xl font-bold text-slate-900">
              Operational Summary
            </h2>
            <p className="mt-1 hidden text-base text-slate-600 sm:block">
              Key exceptions and special handling counts recorded during distribution.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  Duplicate Attempts Blocked
                </span>
                <ShieldAlert className="h-5 w-5 shrink-0 text-amber-600" />
              </div>
              <div className="mt-2 font-mono text-3xl font-bold text-slate-900">
                <AnimatedNumber value={duplicateAttemptsBlocked} />
              </div>
            </div>

            <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  Incidents Logged
                </span>
                <AlertTriangle
                  className={`h-5 w-5 shrink-0 ${
                    openIncidentsCount > 0 ? 'text-red-600' : 'text-slate-500'
                  }`}
                />
              </div>
              <div className="mt-2 font-mono text-3xl font-bold text-slate-900">
                <AnimatedNumber value={incidents.length} />
              </div>
              <div className="mt-1 text-sm text-slate-600">
                <span className="font-mono font-semibold">
                  <AnimatedNumber value={openIncidentsCount} />
                </span>{' '}
                open
              </div>
            </div>

            <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  Reissued Coupons
                </span>
                <FileCheck2 className="h-5 w-5 shrink-0 text-[#0F766E]" />
              </div>
              <div className="mt-2 font-mono text-3xl font-bold text-slate-900">
                <AnimatedNumber value={reissuedCouponsCount} />
              </div>
            </div>

            <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  Representative / Home-Delivery
                </span>
                <UserCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
              </div>
              <div className="mt-2 font-mono text-3xl font-bold text-slate-900">
                <AnimatedNumber value={representativePickupsCount} />
              </div>
            </div>

            <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-400/60 hover:shadow-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  Out-of-Wave Handovers
                </span>
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
              </div>
              <div className="mt-2 font-mono text-3xl font-bold text-slate-900">
                <AnimatedNumber value={outOfWaveHandoversCount} />
              </div>
            </div>
          </div>

          {representativePickupsCount > 0 && (
            <div className="animate-pop-in mt-5 rounded-xl border border-teal-200/80 bg-teal-50/40 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <UserCheck className="h-4 w-4 text-[#0F766E]" />
                  <span>
                    Recorded Representative Pick-ups ({repRows.length || representativePickupsCount})
                  </span>
                </div>
                <span className="text-xs font-medium text-slate-500">
                  Admin-only audit trace
                </span>
              </div>
              {loadingRepRows ? (
                <p className="text-sm text-slate-500">Loading representative list...</p>
              ) : repError ? (
                <p className="text-sm text-red-600">{repError}</p>
              ) : (
                <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200/80 bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Time</th>
                        <th className="px-3 py-2">Table</th>
                        <th className="px-3 py-2">Representative</th>
                        <th className="px-3 py-2">Recipient</th>
                        <th className="px-3 py-2">Coupon</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {repRows.length > 0
                        ? repRows.map((row) => (
                            <tr key={row.handover_id} className="hover:bg-teal-50/40">
                              <td className="px-3 py-2 whitespace-nowrap font-mono text-xs text-slate-500">
                                {formatDateTime(row.claimed_at)}
                              </td>
                              <td className="px-3 py-2 text-slate-700">{row.table_name}</td>
                              <td className="px-3 py-2 font-semibold text-[#0F766E]">
                                {row.collector_name}
                              </td>
                              <td className="px-3 py-2 text-slate-700">{row.recipient_name}</td>
                              <td className="px-3 py-2 font-mono text-xs text-slate-600">
                                #{row.stub_number} ({row.code_6})
                              </td>
                            </tr>
                          ))
                        : traceRows
                            .filter((row) => row.isRepresentative)
                            .map((row) => (
                              <tr key={row.id} className="hover:bg-teal-50/40">
                                <td className="px-3 py-2 whitespace-nowrap font-mono text-xs text-slate-500">
                                  {formatDateTime(row.claimedAt)}
                                </td>
                                <td className="px-3 py-2 text-slate-700">{row.tableName}</td>
                                <td className="px-3 py-2 font-semibold text-[#0F766E]">
                                  {row.collector}
                                </td>
                                <td className="px-3 py-2 text-slate-500">—</td>
                                <td className="px-3 py-2 font-mono text-xs text-slate-600">
                                  {row.stubLabel}
                                </td>
                              </tr>
                            ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Section 3: PII-Free Exports */}
        <section className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-4">
            <h2 className="text-xl font-bold text-slate-900">
              PII-Free Reports &amp; Donor Summary
            </h2>
            <p className="mt-1 hidden text-base text-slate-600 sm:block">
              Download or print aggregate reconciliation reports with zero recipient names or phone numbers.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn-tactile inline-flex min-h-[56px] w-full min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-base font-semibold text-slate-900 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
            >
              <Download className="h-5 w-5 text-[#0F766E]" />
              Export CSV Report
            </button>

            <button
              type="button"
              onClick={handlePrintDonorSummary}
              className="btn-tactile inline-flex min-h-[56px] w-full min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-5 text-base font-semibold text-white transition hover:bg-[#0D655E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/40"
            >
              <Printer className="h-5 w-5" />
              Print PII-Free Donor Summary
            </button>
          </div>
        </section>

        {/* Section 4: Close Event & Data Retention */}
        <section className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-4">
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <Lock className="h-6 w-6 text-[#0F766E]" />
              Close Event &amp; Data Retention
            </h2>
            <p className="mt-1 hidden text-base text-slate-600 sm:block">
              Lock all volunteer desk links and apply your chosen recipient data retention policy.
            </p>
          </div>

          {openIncidentsCount > 0 && !isClosed && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-400 bg-amber-50 p-4 text-amber-950">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
              <div>
                <div className="text-base font-bold">
                  Warning: {openIncidentsCount} Open Incident
                  {openIncidentsCount === 1 ? '' : 's'} Remaining
                </div>
                <p className="mt-0.5 text-base text-amber-900">
                  There are still unresolved incidents logged for this event. Resolve them in the Incidents tab before closing, or proceed only if reviewed.
                </p>
              </div>
            </div>
          )}

          {isClosed ? (
            <div
              className="animate-pop-in print:animate-none rounded-xl border p-5"
              style={{
                backgroundColor: '#DCFCE7',
                borderColor: '#16A34A',
                color: '#14532D',
              }}
            >
              <SuccessCheckmark
                label="Event Closed & Desk Links Locked"
                sublabel={
                  event.retention_mode === 'lpj_archive' && event.retention_end_date
                    ? `Retention mode: LPJ Archive (scheduled deletion after ${event.retention_end_date}).`
                    : 'Retention mode: Anonymized. Recipient names have been anonymized and phone numbers cleared.'
                }
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label
                  className={`flex w-full min-w-0 cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${
                    retentionMode === 'anonymize'
                      ? 'border-[#0F766E] bg-teal-50/50 ring-2 ring-[#0F766E]/20'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="retention_mode"
                    value="anonymize"
                    checked={retentionMode === 'anonymize'}
                    onChange={() => setRetentionMode('anonymize')}
                    className="mt-1 h-5 w-5 accent-[#0F766E]"
                  />
                  <div className="min-w-0">
                    <div className="text-base font-bold text-slate-900">
                      Anonymize (Default)
                    </div>
                    <p className="mt-1 text-base text-slate-600">
                      Replaces recipient names with{' '}
                      <span className="font-mono text-sm font-semibold">
                        Recipient #001..N
                      </span>{' '}
                      and clears all phone numbers immediately.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex w-full min-w-0 cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${
                    retentionMode === 'lpj_archive'
                      ? 'border-[#0F766E] bg-teal-50/50 ring-2 ring-[#0F766E]/20'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="retention_mode"
                    value="lpj_archive"
                    checked={retentionMode === 'lpj_archive'}
                    onChange={() => setRetentionMode('lpj_archive')}
                    className="mt-1 h-5 w-5 accent-[#0F766E]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                      <Archive className="h-4 w-4 text-[#0F766E]" />
                      LPJ Archive
                    </div>
                    <p className="mt-1 text-base text-slate-600">
                      Retains recipient names for accountability reporting until a chosen end date.
                    </p>
                  </div>
                </label>
              </div>

              {retentionMode === 'lpj_archive' && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="retention-end-date"
                        className="mb-1.5 block text-base font-semibold text-slate-900"
                      >
                        Retention End Date
                      </label>
                      <input
                        id="retention-end-date"
                        type="date"
                        value={retentionEndDate}
                        onChange={(e) => setRetentionEndDate(e.target.value)}
                        className="min-h-[48px] w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 font-mono text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 sm:max-w-xs"
                      />
                    </div>
                    <div className="flex items-start gap-2 text-base text-amber-950 sm:flex-[2]">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                      <span>
                        Deletion reminder: Permanently delete or anonymize archived recipient names once this retention date passes.
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {closeError && (
                <div className="animate-pop-in flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 p-4 text-base text-red-800">
                  <XCircle className="h-5 w-5 shrink-0 text-red-600" />
                  <span>{closeError}</span>
                </div>
              )}

              {closeSuccess && (
                <div className="animate-pop-in flex items-center gap-2 rounded-lg border border-green-300 bg-green-50 p-4 text-base text-green-800">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
                  <span>{closeSuccess}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleCloseEvent}
                disabled={closing}
                className="btn-tactile inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-6 text-base font-bold text-white transition hover:bg-[#0D655E] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Lock className="h-5 w-5" />
                {closing ? 'Closing Event & Locking Links...' : 'Close Event & Lock Links'}
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Print-Only PII-Free Donor Summary Sheet */}
      <div className="hidden print:block print:bg-white print:p-6 print:text-slate-900">
        <div className="border-b-2 border-slate-800 pb-4">
          <div className="text-sm font-semibold uppercase tracking-wider text-slate-600">
            GILIRAN — PII-Free Donor &amp; Reconciliation Summary
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{event.name}</h1>
          <div className="mt-2 flex flex-wrap gap-6 text-sm text-slate-700">
            <div>
              Date: <span className="font-mono font-semibold">{event.event_date}</span>
            </div>
            <div>
              Package Type: <span className="font-semibold">{event.package_type}</span>
            </div>
            <div>
              Event Status:{' '}
              <span className="font-mono font-semibold uppercase">{event.status}</span>
            </div>
          </div>
        </div>

        <div className="mt-6">
          <h2 className="text-lg font-bold text-slate-900">
            Stock &amp; Three-Way Reconciliation
          </h2>
          <table className="mt-2 w-full border-collapse border border-slate-300 text-sm">
            <tbody>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Initial Stock
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {event.initial_stock}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Digital Handovers Recorded
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {digitalHandovers}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Physical Torn Stubs Collected
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {physicalTornStubs !== null ? physicalTornStubs : 'Not Entered'}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Remaining Physical Packages
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {remainingPhysicalPackages !== null
                    ? remainingPhysicalPackages
                    : 'Not Entered'}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Physical Outbound (Initial − Remaining)
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {physicalOutbound !== null ? physicalOutbound : '—'}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Reconciliation Result
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-bold">
                  {!hasAllThreeInputs
                    ? 'Pending Physical Count'
                    : isBalanced
                      ? 'BALANCED (0 Variance)'
                      : 'VARIANCE DETECTED'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-6">
          <h2 className="text-lg font-bold text-slate-900">Operational Counters</h2>
          <table className="mt-2 w-full border-collapse border border-slate-300 text-sm">
            <tbody>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Duplicate Attempts Blocked
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {duplicateAttemptsBlocked}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Incidents Logged (Open)
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {incidents.length} ({openIncidentsCount} open)
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Reissued Coupons
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {reissuedCouponsCount}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Representative / Home-Delivery Pickups
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {representativePickupsCount}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-2 font-medium">
                  Out-of-Wave Handovers
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                  {outOfWaveHandoversCount}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-6">
          <h2 className="text-lg font-bold text-slate-900">
            Distribution by Service Table
          </h2>
          <table className="mt-2 w-full border-collapse border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 px-3 py-2 text-left">
                  Service Table
                </th>
                <th className="border border-slate-300 px-3 py-2 text-right">
                  Packages Handed Over
                </th>
              </tr>
            </thead>
            <tbody>
              {tableBreakdown.map((item) => (
                <tr key={item.id}>
                  <td className="border border-slate-300 px-3 py-2">{item.name}</td>
                  <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold">
                    {item.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-6 text-xs text-slate-500">
          This report contains aggregate operational counts only. No recipient names, phone numbers, or personal identifiers are included.
        </p>
      </div>
    </div>
  );
};

export default ReconcileTab;
