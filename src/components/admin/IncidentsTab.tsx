import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type {
  Event,
  Incident,
  IncidentStatus,
  IncidentType,
  Recipient,
  Ticket,
} from '../../types/database';

export interface IncidentsTabProps {
  event: Event;
  tickets: Ticket[];
  recipients: Recipient[];
  incidents: Incident[];
  onRefresh: () => Promise<void>;
}

interface ReissueTicketRow {
  recipient_id: string;
  raw_token: string;
  code_6: string;
  stub_number: number;
  issue_version: number;
}

interface SessionTokenEntry {
  raw_token: string;
  code_6: string;
  stub_number: number;
}

type SessionTokenMap = Record<string, SessionTokenEntry>;

const INCIDENT_TYPE_LABELS: Record<IncidentType, string> = {
  duplicate_coupon: 'Duplicate Coupon',
  photocopy: 'Photocopy Suspected',
  conflict: 'Table / Wave Conflict',
  other: 'Other Issue',
};

function getSessionStorageKey(eventId: string): string {
  return `giliran_raw_tokens_${eventId}`;
}

function storeReissuedToken(
  eventId: string,
  row: ReissueTicketRow,
): void {
  try {
    const key = getSessionStorageKey(eventId);
    const raw = window.sessionStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    const tokenMap: SessionTokenMap =
      parsed && typeof parsed === 'object' ? (parsed as SessionTokenMap) : {};

    tokenMap[row.recipient_id] = {
      raw_token: row.raw_token,
      code_6: row.code_6,
      stub_number: row.stub_number,
    };

    window.sessionStorage.setItem(key, JSON.stringify(tokenMap));
  } catch {
    // Ignore sessionStorage quota or privacy-mode errors
  }
}

function formatStubNumber(stubNumber: number): string {
  return `#${String(stubNumber).padStart(3, '0')}`;
}

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const IncidentsTab: React.FC<IncidentsTabProps> = ({
  event,
  tickets,
  recipients,
  incidents,
  onRefresh,
}) => {
  const [selectedTicketId, setSelectedTicketId] = useState<string>('');
  const [codeSearch, setCodeSearch] = useState<string>('');
  const [incidentType, setIncidentType] =
    useState<IncidentType>('duplicate_coupon');
  const [status, setStatus] = useState<IncidentStatus>('open');
  const [adminNotes, setAdminNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [togglingIncidentId, setTogglingIncidentId] = useState<string | null>(
    null,
  );
  const [reissuingIncidentId, setReissuingIncidentId] = useState<string | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reissueBanner, setReissueBanner] = useState<{
    recipientName: string;
    code_6: string;
    stub_number: number;
  } | null>(null);

  const recipientById = useMemo(() => {
    const map = new Map<string, Recipient>();
    for (const r of recipients) {
      map.set(r.id, r);
    }
    return map;
  }, [recipients]);

  const ticketById = useMemo(() => {
    const map = new Map<string, Ticket>();
    for (const t of tickets) {
      map.set(t.id, t);
    }
    return map;
  }, [tickets]);

  const sortedTickets = useMemo(() => {
    return [...tickets].sort((a, b) => a.stub_number - b.stub_number);
  }, [tickets]);

  const handleCodeSearchChange = (value: string): void => {
    const normalized = value.toUpperCase().trim();
    setCodeSearch(value.toUpperCase());
    if (!normalized) return;

    const matched = tickets.find(
      (t) => t.code_6.toUpperCase() === normalized,
    );
    if (matched) {
      setSelectedTicketId(matched.id);
    }
  };

  const handleTicketSelectChange = (ticketId: string): void => {
    setSelectedTicketId(ticketId);
    const ticket = ticketById.get(ticketId);
    if (ticket) {
      setCodeSearch(ticket.code_6);
    }
  };

  const resolvedSelectedTicket = useMemo(() => {
    if (selectedTicketId) {
      return ticketById.get(selectedTicketId);
    }
    const trimmed = codeSearch.trim().toUpperCase();
    if (!trimmed) return undefined;
    return tickets.find((t) => t.code_6.toUpperCase() === trimmed);
  }, [codeSearch, selectedTicketId, ticketById, tickets]);

  const handleSubmitIncident = async (
    e: React.FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    e.preventDefault();
    setErrorMessage(null);

    if (!supabase) {
      setErrorMessage('Database connection is not configured.');
      return;
    }

    if (!resolvedSelectedTicket) {
      setErrorMessage(
        'Please select a valid ticket or enter an existing 6-character coupon code.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.from('incidents').insert({
        event_id: event.id,
        ticket_id: resolvedSelectedTicket.id,
        incident_type: incidentType,
        status,
        admin_notes: adminNotes.trim() || null,
      });

      if (error) {
        throw error;
      }

      setSelectedTicketId('');
      setCodeSearch('');
      setAdminNotes('');
      setIncidentType('duplicate_coupon');
      setStatus('open');
      await onRefresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to log incident.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (incident: Incident): Promise<void> => {
    if (!supabase) {
      setErrorMessage('Database connection is not configured.');
      return;
    }

    setErrorMessage(null);
    setTogglingIncidentId(incident.id);
    try {
      const nextStatus: IncidentStatus =
        incident.status === 'open' ? 'resolved' : 'open';
      const { error } = await supabase
        .from('incidents')
        .update({ status: nextStatus })
        .eq('id', incident.id);

      if (error) {
        throw error;
      }

      await onRefresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to update incident status.',
      );
    } finally {
      setTogglingIncidentId(null);
    }
  };

  const handleReissueForRecipient = async (
    incident: Incident,
    recipient: Recipient | undefined,
  ): Promise<void> => {
    if (!supabase) {
      setErrorMessage('Database connection is not configured.');
      return;
    }
    if (!recipient) {
      setErrorMessage('Could not find the genuine recipient for this ticket.');
      return;
    }

    setErrorMessage(null);
    setReissueBanner(null);
    setReissuingIncidentId(incident.id);
    try {
      const { data, error } = await supabase.rpc('reissue_recipient_ticket', {
        p_recipient_id: recipient.id,
      });

      if (error) {
        throw error;
      }

      const row = (Array.isArray(data) ? data[0] : data) as
        | ReissueTicketRow
        | undefined;
      if (!row || !row.raw_token) {
        throw new Error('Reissue completed without returning a new ticket token.');
      }

      storeReissuedToken(event.id, row);
      await onRefresh();

      setReissueBanner({
        recipientName: recipient.name,
        code_6: row.code_6,
        stub_number: row.stub_number,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to reissue ticket for genuine recipient.',
      );
    } finally {
      setReissuingIncidentId(null);
    }
  };

  const sortedIncidents = useMemo(() => {
    return [...incidents].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [incidents]);

  return (
    <div className="min-w-0 space-y-6">
      <section className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-8">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-[#F8FAFC] text-[#0F766E]">
            <FileWarning className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-900">
              Log Field Incident
            </h2>
            <p className="mt-1 hidden text-base text-slate-600 sm:block">
              Record duplicate coupon attempts, suspected photocopies, or queue
              conflicts for audit and resolution.
            </p>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 flex items-center gap-3 rounded-xl border border-[#DC2626] bg-[#FEE2E2] px-4 py-3 text-base font-medium text-[#991B1B]"
          >
            <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {reissueBanner && (
          <div
            role="status"
            className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#16A34A] bg-[#DCFCE7] px-5 py-4 text-base text-[#166534]"
          >
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  New ticket issued for {reissueBanner.recipientName}
                </p>
                <p className="text-sm">
                  Old active coupons were revoked and the new token is saved in
                  this browser session.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 font-mono text-base font-bold">
              <span className="rounded-lg border border-[#16A34A] bg-white px-3 py-1.5 text-[#166534]">
                Code: {reissueBanner.code_6}
              </span>
              <span className="rounded-lg border border-[#16A34A] bg-white px-3 py-1.5 text-[#166534]">
                Stub {formatStubNumber(reissueBanner.stub_number)}
              </span>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmitIncident(e)} className="mt-6 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="incident-code6"
                className="block text-sm font-semibold text-slate-800"
              >
                Enter 6-Character Code
              </label>
              <input
                id="incident-code6"
                type="text"
                maxLength={6}
                value={codeSearch}
                onChange={(e) => handleCodeSearchChange(e.target.value)}
                placeholder="e.g. A7K2M9"
                className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-base uppercase text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="incident-ticket-select"
                className="block text-sm font-semibold text-slate-800"
              >
                Or Select Ticket / Recipient
              </label>
              <select
                id="incident-ticket-select"
                value={resolvedSelectedTicket?.id ?? selectedTicketId}
                onChange={(e) => handleTicketSelectChange(e.target.value)}
                className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
              >
                <option value="">-- Choose a ticket --</option>
                {sortedTickets.map((ticket) => {
                  const recipient = recipientById.get(ticket.recipient_id);
                  return (
                    <option key={ticket.id} value={ticket.id}>
                      {ticket.code_6} — {recipient?.name ?? 'Unknown Recipient'} (Stub{' '}
                      {formatStubNumber(ticket.stub_number)}, {ticket.status})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="incident-type"
                className="block text-sm font-semibold text-slate-800"
              >
                Incident Type
              </label>
              <select
                id="incident-type"
                value={incidentType}
                onChange={(e) => setIncidentType(e.target.value as IncidentType)}
                className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
              >
                <option value="duplicate_coupon">Duplicate Coupon</option>
                <option value="photocopy">Photocopy</option>
                <option value="conflict">Conflict</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="min-w-0">
              <label
                htmlFor="incident-status"
                className="block text-sm font-semibold text-slate-800"
              >
                Initial Status
              </label>
              <select
                id="incident-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as IncidentStatus)}
                className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
              >
                <option value="open">Open</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="incident-notes"
              className="block text-sm font-semibold text-slate-800"
            >
              Admin Notes
            </label>
            <textarea
              id="incident-notes"
              rows={3}
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder="Describe what happened at the service desk and how it was verified..."
              className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[56px] w-full min-w-0 items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-6 py-3 text-base font-semibold text-white transition hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {isSubmitting ? 'Saving Incident...' : 'Log Incident'}
            </button>
          </div>
        </form>
      </section>

      <section className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-slate-900">
              Reported Incidents ({sortedIncidents.length})
            </h3>
            <p className="mt-1 hidden text-base text-slate-600 sm:block">
              Toggle resolution status or reissue a fresh coupon for the genuine
              recipient in one click.
            </p>
          </div>
        </div>

        {sortedIncidents.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-8 text-center text-base text-slate-600">
            No incidents logged for this event yet.
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {sortedIncidents.map((incident) => {
              const ticket = ticketById.get(incident.ticket_id);
              const recipient = ticket
                ? recipientById.get(ticket.recipient_id)
                : undefined;
              const isOpen = incident.status === 'open';
              const isToggling = togglingIncidentId === incident.id;
              const isReissuing = reissuingIncidentId === incident.id;

              return (
                <article
                  key={incident.id}
                  className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-4 shadow-sm sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold ${
                            isOpen
                              ? 'border-[#D97706] bg-[#FEF3C7] text-[#92400E]'
                              : 'border-[#16A34A] bg-[#DCFCE7] text-[#166534]'
                          }`}
                        >
                          {isOpen ? (
                            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          )}
                          {isOpen ? 'Open' : 'Resolved'}
                        </span>

                        <span className="rounded-full border border-slate-300 bg-white px-3 py-1 text-sm font-semibold text-slate-800">
                          {INCIDENT_TYPE_LABELS[incident.incident_type]}
                        </span>

                        {ticket && (
                          <span className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-sm font-bold text-slate-900">
                            {ticket.code_6} · Stub {formatStubNumber(ticket.stub_number)}
                          </span>
                        )}
                      </div>

                      <p className="text-base font-bold text-slate-900">
                        Recipient: {recipient?.name ?? 'Unknown Recipient'}
                      </p>

                      {incident.admin_notes && (
                        <p className="text-base text-slate-700">
                          {incident.admin_notes}
                        </p>
                      )}

                      <p className="font-mono text-sm text-slate-500">
                        Logged {formatDateTime(incident.created_at)}
                      </p>
                    </div>

                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleStatus(incident)}
                        disabled={isToggling}
                        className="inline-flex min-h-[56px] w-full min-w-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-800 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                      >
                        {isToggling
                          ? 'Updating...'
                          : isOpen
                            ? 'Mark Resolved'
                            : 'Reopen Incident'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleReissueForRecipient(incident, recipient)
                        }
                        disabled={isReissuing || !recipient}
                        className="inline-flex min-h-[56px] w-full min-w-0 items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-3 text-base font-semibold text-white transition hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                      >
                        <RotateCcw
                          className={`h-5 w-5 ${isReissuing ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        {isReissuing
                          ? 'Reissuing...'
                          : 'Reissue Ticket for Genuine Recipient'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
