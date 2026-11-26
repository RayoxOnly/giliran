import React, { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  MessageCircle,
  PackageCheck,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Ticket as TicketIcon,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../../lib/supabase';
import type {
  Event,
  Group,
  Recipient,
  ServiceTable,
  Ticket,
  TicketStatus,
} from '../../types/database';

export interface CouponsTabProps {
  event: Event;
  groups: Group[];
  serviceTables: ServiceTable[];
  recipients: Recipient[];
  tickets: Ticket[];
  onRefresh: () => Promise<void>;
}

interface GeneratedTicketRow {
  recipient_id: string;
  raw_token: string;
  code_6: string;
  stub_number: number;
}

interface SessionTokenEntry {
  raw_token: string;
  code_6: string;
  stub_number: number;
}

type ReissuedTicketPayload = SessionTokenEntry;

type SessionTokenMap = Record<string, SessionTokenEntry>;

type PrintScope = 'no_phone' | 'all';

interface RecipientRow {
  recipient: Recipient;
  group: Group | undefined;
  table: ServiceTable | undefined;
  ticket: Ticket | undefined;
  rawToken: string | null;
  whatsappHref: string | null;
}

function hasPhoneNumber(phone: string | null | undefined): boolean {
  return Boolean(phone && phone.trim().length > 0);
}

function buildWhatsAppHref(params: {
  phone: string | null | undefined;
  rawToken: string | null;
  ticket: Ticket | undefined;
  recipientName: string;
  eventName: string;
}): string | null {
  const { phone, rawToken, ticket, recipientName, eventName } = params;
  if (!phone || !rawToken || ticket?.status !== 'active') return null;
  const phoneDigits = formatWhatsAppDigits(phone);
  if (!phoneDigits) return null;
  const ticketUrl = `${window.location.origin}/ticket?t=${rawToken}`;
  const whatsappText = `Hello ${recipientName}, here is your ${eventName} aid coupon (${ticket.code_6}, Stub ${formatStubNumber(ticket.stub_number)}). Open your digital pass: ${ticketUrl}`;
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(whatsappText)}`;
}

function getSessionStorageKey(eventId: string): string {
  return `giliran_raw_tokens_${eventId}`;
}

function loadSessionTokens(eventId: string): SessionTokenMap {
  try {
    const raw = window.sessionStorage.getItem(getSessionStorageKey(eventId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as SessionTokenMap;
  } catch {
    return {};
  }
}

function saveSessionTokens(eventId: string, tokens: SessionTokenMap): void {
  try {
    window.sessionStorage.setItem(
      getSessionStorageKey(eventId),
      JSON.stringify(tokens),
    );
  } catch {
    // Ignore sessionStorage quota or privacy-mode errors
  }
}

function formatTimeShort(value: string | null | undefined): string {
  if (!value) return '';
  const match = value.match(/^(\d{2}:\d{2})/);
  return match ? match[1] : value;
}

function formatWaveWindow(
  waveStart: string | null | undefined,
  waveEnd: string | null | undefined,
): string {
  const start = formatTimeShort(waveStart);
  const end = formatTimeShort(waveEnd);
  if (start && end) return `${start} - ${end}`;
  if (start) return `From ${start}`;
  return 'Unassigned';
}

function formatStubNumber(stubNumber: number): string {
  return `#${String(stubNumber).padStart(3, '0')}`;
}

function formatWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

function getLatestTicketForRecipient(
  tickets: Ticket[],
  recipientId: string,
): Ticket | undefined {
  const matching = tickets.filter((t) => t.recipient_id === recipientId);
  if (matching.length === 0) return undefined;
  const active = matching.find((t) => t.status === 'active');
  if (active) return active;
  const claimed = matching.find((t) => t.status === 'claimed');
  if (claimed) return claimed;
  return matching.reduce((latest, current) =>
    current.issue_version > latest.issue_version ? current : latest,
  );
}

function renderStatusBadge(status: TicketStatus | 'unissued'): React.ReactElement {
  switch (status) {
    case 'active':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          Active
        </span>
      );
    case 'claimed':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300 bg-sky-50 px-3 py-1 text-sm font-semibold text-sky-800">
          <PackageCheck className="h-4 w-4 text-sky-600" aria-hidden="true" />
          Claimed
        </span>
      );
    case 'revoked':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3 py-1 text-sm font-semibold text-rose-800">
          <Ban className="h-4 w-4 text-rose-600" aria-hidden="true" />
          Revoked
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-800">
          <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
          Not Issued
        </span>
      );
  }
}

export function CouponsTab({
  event,
  groups,
  serviceTables,
  recipients,
  tickets,
  onRefresh,
}: CouponsTabProps): React.ReactElement {
  const [rawTokensByRecipient, setRawTokensByRecipient] =
    useState<SessionTokenMap>(() => loadSessionTokens(event.id));
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [printScope, setPrintScope] = useState<PrintScope>('no_phone');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isUpdatingQuota, setIsUpdatingQuota] = useState(false);
  const [reissuingRecipientId, setReissuingRecipientId] = useState<string | null>(
    null,
  );
  const [sentWhatsAppIds, setSentWhatsAppIds] = useState<Record<string, boolean>>(
    {},
  );
  const [isGuidedModalOpen, setIsGuidedModalOpen] = useState(false);
  const [guidedIndex, setGuidedIndex] = useState(0);
  const [isGuidedComplete, setIsGuidedComplete] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setRawTokensByRecipient(loadSessionTokens(event.id));
  }, [event.id]);

  const groupMap = useMemo(() => {
    const map = new Map<string, Group>();
    for (const g of groups) {
      map.set(g.id, g);
    }
    return map;
  }, [groups]);

  const tableMap = useMemo(() => {
    const map = new Map<string, ServiceTable>();
    for (const st of serviceTables) {
      map.set(st.id, st);
    }
    return map;
  }, [serviceTables]);

  const filteredRecipients = useMemo(() => {
    const list =
      selectedGroupId === 'all'
        ? recipients
        : recipients.filter((r) => r.group_id === selectedGroupId);
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [recipients, selectedGroupId]);

  const recipientRows = useMemo<RecipientRow[]>(() => {
    return filteredRecipients.map((recipient) => {
      const group = groupMap.get(recipient.group_id);
      const table = group?.service_table_id
        ? tableMap.get(group.service_table_id)
        : undefined;
      const ticket = getLatestTicketForRecipient(tickets, recipient.id);
      const sessionEntry = rawTokensByRecipient[recipient.id];
      const hasMatchingRawToken =
        Boolean(ticket && sessionEntry) &&
        sessionEntry.code_6 === ticket?.code_6;
      const rawToken = hasMatchingRawToken ? sessionEntry.raw_token : null;
      const whatsappHref = buildWhatsAppHref({
        phone: recipient.phone,
        rawToken,
        ticket,
        recipientName: recipient.name,
        eventName: event.name,
      });

      return {
        recipient,
        group,
        table,
        ticket,
        rawToken,
        whatsappHref,
      };
    });
  }, [
    filteredRecipients,
    groupMap,
    tableMap,
    tickets,
    rawTokensByRecipient,
    event.name,
  ]);

  const noPhoneRows = useMemo(
    () => recipientRows.filter((row) => !hasPhoneNumber(row.recipient.phone)),
    [recipientRows],
  );

  const whatsappRows = useMemo(
    () => recipientRows.filter((row) => hasPhoneNumber(row.recipient.phone)),
    [recipientRows],
  );

  const printableNoPhoneCount = useMemo(
    () =>
      noPhoneRows.filter((row) => row.ticket && row.ticket.status === 'active')
        .length,
    [noPhoneRows],
  );

  const printableAllCount = useMemo(
    () =>
      recipientRows.filter(
        (row) => row.ticket && row.ticket.status === 'active',
      ).length,
    [recipientRows],
  );

  const sendableWhatsAppCount = useMemo(
    () => whatsappRows.filter((row) => Boolean(row.whatsappHref)).length,
    [whatsappRows],
  );

  const printableCoupons = useMemo(() => {
    return recipientRows.filter(
      (row): row is RecipientRow & { ticket: Ticket } => {
        if (!row.ticket || row.ticket.status !== 'active') return false;
        if (printScope === 'no_phone') {
          return !hasPhoneNumber(row.recipient.phone);
        }
        return true;
      },
    );
  }, [recipientRows, printScope]);

  const unissuedCount = useMemo(() => {
    return recipients.filter((r) => {
      const ticket = getLatestTicketForRecipient(tickets, r.id);
      return !ticket || ticket.status === 'revoked';
    }).length;
  }, [recipients, tickets]);

  const mergeGeneratedTokens = (rows: GeneratedTicketRow[]): number => {
    if (rows.length === 0) return 0;
    setRawTokensByRecipient((prev) => {
      const next: SessionTokenMap = { ...prev };
      for (const row of rows) {
        next[row.recipient_id] = {
          raw_token: row.raw_token,
          code_6: row.code_6,
          stub_number: row.stub_number,
        };
      }
      saveSessionTokens(event.id, next);
      return next;
    });
    return rows.length;
  };

  const handleGenerateCoupons = async (): Promise<void> => {
    if (!supabase) {
      setFeedback({
        type: 'error',
        message: 'Database connection is not configured.',
      });
      return;
    }

    setIsGenerating(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.rpc('generate_event_tickets', {
        p_event_id: event.id,
      });
      if (error) {
        throw error;
      }

      const generated = (data ?? []) as GeneratedTicketRow[];
      const count = mergeGeneratedTokens(generated);
      await onRefresh();

      if (count === 0) {
        setFeedback({
          type: 'success',
          message: 'All recipients already have an active coupon.',
        });
      } else {
        setFeedback({
          type: 'success',
          message: `Generated ${count} new coupon${count === 1 ? '' : 's'} in this browser session. Print your batch now.`,
        });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate coupons.';
      setFeedback({ type: 'error', message });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleReissue = async (recipient: Recipient): Promise<void> => {
    if (!supabase) {
      setFeedback({
        type: 'error',
        message: 'Database connection is not configured.',
      });
      return;
    }

    setReissuingRecipientId(recipient.id);
    setFeedback(null);
    try {
      const { data, error: rpcError } = await supabase.rpc(
        'reissue_recipient_ticket',
        { p_recipient_id: recipient.id },
      );
      if (rpcError) {
        throw rpcError;
      }

      const payload = (Array.isArray(data) ? data[0] : data) as
        | Partial<ReissuedTicketPayload>
        | null
        | undefined;

      if (
        !payload ||
        typeof payload.raw_token !== 'string' ||
        typeof payload.code_6 !== 'string' ||
        typeof payload.stub_number !== 'number'
      ) {
        throw new Error('Reissue did not return replacement coupon credentials.');
      }

      mergeGeneratedTokens([
        {
          recipient_id: recipient.id,
          raw_token: payload.raw_token,
          code_6: payload.code_6,
          stub_number: payload.stub_number,
        },
      ]);
      await onRefresh();

      setFeedback({
        type: 'success',
        message: `Reissued coupon for ${recipient.name}. Print or share the new slip now.`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to reissue coupon.';
      setFeedback({ type: 'error', message });
    } finally {
      setReissuingRecipientId(null);
    }
  };

  const handleToggleReserveQuota = async (): Promise<void> => {
    if (!supabase) {
      setFeedback({
        type: 'error',
        message: 'Database connection is not configured.',
      });
      return;
    }

    setIsUpdatingQuota(true);
    setFeedback(null);
    try {
      const nextValue = !event.reserve_quota;
      const { error } = await supabase
        .from('events')
        .update({ reserve_quota: nextValue })
        .eq('id', event.id);
      if (error) {
        throw error;
      }
      await onRefresh();
      setFeedback({
        type: 'success',
        message: nextValue
          ? 'Wave package quota reservation enabled.'
          : 'Wave package quota reservation disabled.',
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to update quota reservation setting.';
      setFeedback({ type: 'error', message });
    } finally {
      setIsUpdatingQuota(false);
    }
  };

  const handlePrintWithScope = (scope: PrintScope): void => {
    flushSync(() => {
      setPrintScope(scope);
    });
    window.print();
  };

  const markWhatsAppSent = (recipientId: string): void => {
    setSentWhatsAppIds((prev) =>
      prev[recipientId] ? prev : { ...prev, [recipientId]: true },
    );
  };

  const handleOpenGuidedModal = (): void => {
    if (whatsappRows.length === 0) return;
    setGuidedIndex(0);
    setIsGuidedComplete(false);
    setIsGuidedModalOpen(true);
  };

  const handleCloseGuidedModal = (): void => {
    setIsGuidedModalOpen(false);
  };

  const advanceGuidedStep = (): void => {
    if (guidedIndex + 1 < whatsappRows.length) {
      setGuidedIndex(guidedIndex + 1);
    } else {
      setIsGuidedComplete(true);
    }
  };

  const currentGuidedRow = whatsappRows[guidedIndex];

  const handleGuidedSendAndNext = (): void => {
    if (!currentGuidedRow?.whatsappHref) return;
    window.open(currentGuidedRow.whatsappHref, '_blank', 'noopener,noreferrer');
    markWhatsAppSent(currentGuidedRow.recipient.id);
    advanceGuidedStep();
  };

  const renderRecipientTable = (options: {
    variant: 'no_phone' | 'whatsapp';
    title: string;
    emptyMessage: string;
    rows: RecipientRow[];
    headerAction: React.ReactNode;
  }): React.ReactElement => {
    const { variant, title, emptyMessage, rows, headerAction } = options;
    const isWhatsApp = variant === 'whatsapp';

    return (
      <section className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
          <div className="w-full sm:w-auto">{headerAction}</div>
        </div>

        {rows.length === 0 ? (
          <div className="p-6 text-center text-base text-slate-600 sm:p-8">
            {emptyMessage}
          </div>
        ) : (
          <>
            {/* Mobile Cards (< 768px) */}
            <div className="space-y-3 p-4 md:hidden">
              {rows.map(({ recipient, group, table, ticket, whatsappHref }) => {
                const isReissuing = reissuingRecipientId === recipient.id;
                const isSent = Boolean(sentWhatsAppIds[recipient.id]);

                return (
                  <article
                    key={recipient.id}
                    className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="break-words text-base font-bold text-slate-900">
                          {recipient.name}
                        </div>
                        {isWhatsApp && recipient.phone && (
                          <div className="mt-0.5 text-sm text-slate-600">
                            {recipient.phone}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0">
                        {renderStatusBadge(ticket?.status ?? 'unissued')}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                        {group?.name ?? 'Unassigned'} ·{' '}
                        {formatWaveWindow(group?.wave_start, group?.wave_end)} ·{' '}
                        {table?.name ?? 'No table'}
                      </span>

                      {isWhatsApp && isSent && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                          <Check
                            className="h-3.5 w-3.5 text-emerald-600"
                            aria-hidden="true"
                          />
                          Sent
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                      <div>
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Stub #
                        </span>
                        <span className="font-mono text-base font-semibold text-slate-900">
                          {ticket ? formatStubNumber(ticket.stub_number) : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Code
                        </span>
                        <span className="font-mono text-base font-bold tracking-wider text-slate-900">
                          {ticket ? ticket.code_6 : '—'}
                        </span>
                      </div>
                    </div>

                    {(isWhatsApp && whatsappHref) ||
                    (ticket && ticket.status !== 'claimed') ? (
                      <div className="flex flex-col gap-2 pt-1">
                        {isWhatsApp && whatsappHref && (
                          <a
                            href={whatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => markWhatsAppSent(recipient.id)}
                            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-2.5 text-base font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                          >
                            <MessageCircle
                              className="h-5 w-5 text-emerald-700"
                              aria-hidden="true"
                            />
                            Share via WhatsApp
                          </a>
                        )}

                        {ticket && ticket.status !== 'claimed' && (
                          <button
                            type="button"
                            onClick={() => handleReissue(recipient)}
                            disabled={isReissuing}
                            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-base font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <RotateCcw
                              className={`h-4 w-4 ${isReissuing ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            {isReissuing ? 'Reissuing...' : 'Reissue'}
                          </button>
                        )}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-sm font-semibold uppercase tracking-wide text-slate-700">
                  <th className="px-4 py-3">
                    {isWhatsApp ? 'Recipient & Phone' : 'Recipient'}
                  </th>
                  <th className="px-4 py-3">Group &amp; Wave</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Stub #</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3 text-right">
                    {isWhatsApp ? 'Actions' : 'Reissue'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-base">
                {rows.map(
                  ({ recipient, group, table, ticket, whatsappHref }) => {
                    const isReissuing = reissuingRecipientId === recipient.id;
                    const isSent = Boolean(sentWhatsAppIds[recipient.id]);

                    return (
                      <tr key={recipient.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3.5 font-semibold text-slate-900">
                          <div>{recipient.name}</div>
                          {isWhatsApp && recipient.phone && (
                            <div className="text-sm font-normal text-slate-600">
                              {recipient.phone}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-slate-700">
                          <div className="font-medium text-slate-900">
                            {group?.name ?? 'Unassigned'}
                          </div>
                          <div className="text-sm text-slate-600">
                            {formatWaveWindow(
                              group?.wave_start,
                              group?.wave_end,
                            )}{' '}
                            · {table?.name ?? 'No table'}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          {renderStatusBadge(ticket?.status ?? 'unissued')}
                        </td>

                        <td className="px-4 py-3.5 font-mono text-base font-semibold text-slate-900">
                          {ticket ? formatStubNumber(ticket.stub_number) : '—'}
                        </td>

                        <td className="px-4 py-3.5 font-mono text-base font-bold tracking-wider text-slate-900">
                          {ticket ? ticket.code_6 : '—'}
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {isWhatsApp && whatsappHref && (
                              <a
                                href={whatsappHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => markWhatsAppSent(recipient.id)}
                                className="inline-flex min-h-[56px] items-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-2 text-base font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                              >
                                <MessageCircle
                                  className="h-5 w-5 text-emerald-700"
                                  aria-hidden="true"
                                />
                                Share via WhatsApp
                              </a>
                            )}

                            {isWhatsApp && isSent && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800">
                                <Check
                                  className="h-4 w-4 text-emerald-600"
                                  aria-hidden="true"
                                />
                                Sent
                              </span>
                            )}

                            {ticket && ticket.status !== 'claimed' && (
                              <button
                                type="button"
                                onClick={() => handleReissue(recipient)}
                                disabled={isReissuing}
                                className="inline-flex min-h-[56px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-base font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <RotateCcw
                                  className={`h-4 w-4 ${isReissuing ? 'animate-spin' : ''}`}
                                  aria-hidden="true"
                                />
                                {isReissuing ? 'Reissuing...' : 'Reissue'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  },
                )}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    );
  };

  return (
    <>
      {/* Screen UI */}
      <div className="space-y-6 print:hidden">
        {/* Top Amber Security Notice */}
        <div
          role="alert"
          className="hidden items-start gap-3 rounded-xl border-2 border-[#D97706] bg-[#FEF3C7] p-4 text-slate-900 shadow-sm sm:flex"
        >
          <ShieldAlert
            className="mt-0.5 h-6 w-6 shrink-0 text-[#D97706]"
            aria-hidden="true"
          />
          <p className="text-base font-medium leading-relaxed text-slate-900">
            For recipient privacy and anti-forgery security, raw coupon codes are
            only generated in your browser session. Print your coupon batch now;
            if a recipient loses their slip later, click &apos;Reissue&apos; next
            to their name.
          </p>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            role="status"
            className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-base font-medium ${
              feedback.type === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2
                className="h-5 w-5 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="h-5 w-5 shrink-0 text-rose-600"
                aria-hidden="true"
              />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Controls Card / Top Action Bar */}
        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
              <div className="min-w-0">
                <h2 className="text-xl font-bold text-slate-900">
                  Coupon Batch &amp; Print Controls
                </h2>
                <p className="mt-1 text-base text-slate-600">
                  {printableNoPhoneCount} no-phone coupon
                  {printableNoPhoneCount === 1 ? '' : 's'} ready to print ·{' '}
                  {whatsappRows.length} WhatsApp recipient
                  {whatsappRows.length === 1 ? '' : 's'}
                  {unissuedCount > 0
                    ? ` · ${unissuedCount} waiting for a coupon`
                    : ''}
                </p>
              </div>

              <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center lg:w-auto">
                <button
                  type="button"
                  onClick={handleGenerateCoupons}
                  disabled={isGenerating || recipients.length === 0}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[56px] sm:w-auto"
                >
                  {isGenerating ? (
                    <RefreshCw
                      className="h-5 w-5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <TicketIcon className="h-5 w-5" aria-hidden="true" />
                  )}
                  {isGenerating ? 'Generating...' : 'Generate Coupons'}
                </button>

                <button
                  type="button"
                  onClick={() => handlePrintWithScope('no_phone')}
                  disabled={printableNoPhoneCount === 0}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[56px] sm:w-auto"
                >
                  <Printer className="h-5 w-5" aria-hidden="true" />
                  Print No-Phone Coupons Only ({noPhoneRows.length})
                </button>

                <button
                  type="button"
                  onClick={handleOpenGuidedModal}
                  disabled={sendableWhatsAppCount === 0}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0F766E] bg-white px-5 py-3 text-base font-semibold text-[#0F766E] shadow-sm transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[56px] sm:w-auto"
                >
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  Send All via WhatsApp ({whatsappRows.length})
                </button>

                <button
                  type="button"
                  onClick={() => handlePrintWithScope('all')}
                  disabled={printableAllCount === 0}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[56px] sm:w-auto"
                >
                  <Printer className="h-5 w-5" aria-hidden="true" />
                  Print All Coupons
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 md:grid-cols-2">
              {/* Group Filter */}
              <div className="flex min-w-0 flex-col gap-1.5">
                <label
                  htmlFor="coupon-group-filter"
                  className="text-base font-semibold text-slate-800"
                >
                  Filter by Group
                </label>
                <select
                  id="coupon-group-filter"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 sm:min-h-[56px]"
                >
                  <option value="all">
                    All Groups ({recipients.length} recipients)
                  </option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Reserve Quota Toggle */}
              <div className="flex min-w-0 items-center justify-between gap-4 rounded-xl border border-slate-300 bg-slate-50 px-4 py-3">
                <div className="min-w-0">
                  <span className="block text-base font-semibold text-slate-900">
                    Reserve package quota during assigned wave
                  </span>
                  <span className="hidden text-sm text-slate-600 sm:block">
                    Prints a reservation guarantee on each coupon.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={event.reserve_quota}
                  aria-label="Reserve package quota during assigned wave"
                  disabled={isUpdatingQuota}
                  onClick={handleToggleReserveQuota}
                  className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:opacity-50 ${
                    event.reserve_quota ? 'bg-[#0F766E]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                      event.reserve_quota ? 'translate-x-6' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section A: No-Phone Recipients — Paper Print Batch */}
        {renderRecipientTable({
          variant: 'no_phone',
          title: `No-Phone Recipients — Paper Print Batch (${noPhoneRows.length})`,
          emptyMessage:
            'No paper-only recipients in this group. Recipients without a phone number appear here for A4 printing.',
          rows: noPhoneRows,
          headerAction: (
            <button
              type="button"
              onClick={() => handlePrintWithScope('no_phone')}
              disabled={printableNoPhoneCount === 0}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[56px] sm:w-auto"
            >
              <Printer className="h-5 w-5" aria-hidden="true" />
              Print All No-Phone Coupons
            </button>
          ),
        })}

        {/* Section B: WhatsApp Recipients — Digital Ticket */}
        {renderRecipientTable({
          variant: 'whatsapp',
          title: `WhatsApp Recipients — Digital Ticket (${whatsappRows.length})`,
          emptyMessage:
            'No WhatsApp recipients in this group. Recipients with a phone number appear here for digital sharing.',
          rows: whatsappRows,
          headerAction: (
            <button
              type="button"
              onClick={handleOpenGuidedModal}
              disabled={sendableWhatsAppCount === 0}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0F766E] bg-white px-5 py-2.5 text-base font-semibold text-[#0F766E] shadow-sm transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[56px] sm:w-auto"
            >
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
              Start Guided WhatsApp Send
            </button>
          ),
        })}
      </div>

      {/* Guided WhatsApp Send Modal */}
      {isGuidedModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guided-whatsapp-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-300 bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3
                  id="guided-whatsapp-title"
                  className="text-xl font-bold text-slate-900"
                >
                  Guided WhatsApp Send
                </h3>
                {!isGuidedComplete && (
                  <p className="mt-1 text-base font-medium text-slate-600">
                    Recipient {guidedIndex + 1} of {whatsappRows.length}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleCloseGuidedModal}
                aria-label="Close modal"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {isGuidedComplete || !currentGuidedRow ? (
              <div className="space-y-6 pt-5">
                <div className="flex items-start gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
                  <CheckCircle2
                    className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-base font-bold">
                      Finished stepping through WhatsApp recipients
                    </p>
                    <p className="mt-1 text-base">
                      {
                        whatsappRows.filter(
                          (row) => sentWhatsAppIds[row.recipient.id],
                        ).length
                      }{' '}
                      of {whatsappRows.length} marked as Sent in this session.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCloseGuidedModal}
                  className="inline-flex min-h-[56px] w-full items-center justify-center rounded-xl bg-[#0F766E] px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-[#115E59]"
                >
                  Done
                </button>
              </div>
            ) : (
              <div className="space-y-5 pt-5">
                <div className="space-y-3 rounded-xl border border-slate-300 bg-slate-50 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="block text-sm font-semibold uppercase tracking-wide text-slate-500">
                        Recipient
                      </span>
                      <span className="text-lg font-bold text-slate-900">
                        {currentGuidedRow.recipient.name}
                      </span>
                    </div>
                    {sentWhatsAppIds[currentGuidedRow.recipient.id] && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800">
                        <Check
                          className="h-4 w-4 text-emerald-600"
                          aria-hidden="true"
                        />
                        Sent
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-base">
                    <div>
                      <span className="block text-sm font-semibold text-slate-500">
                        Group
                      </span>
                      <span className="font-medium text-slate-900">
                        {currentGuidedRow.group?.name ?? 'Unassigned'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-sm font-semibold text-slate-500">
                        Phone
                      </span>
                      <span className="font-medium text-slate-900">
                        {currentGuidedRow.recipient.phone}
                      </span>
                    </div>
                    <div>
                      <span className="block text-sm font-semibold text-slate-500">
                        Stub #
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {currentGuidedRow.ticket
                          ? formatStubNumber(currentGuidedRow.ticket.stub_number)
                          : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-sm font-semibold text-slate-500">
                        Code
                      </span>
                      <span className="font-mono font-bold tracking-wider text-slate-900">
                        {currentGuidedRow.ticket?.code_6 ?? '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {!currentGuidedRow.whatsappHref && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-base text-amber-900">
                    <AlertTriangle
                      className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
                      aria-hidden="true"
                    />
                    <span>
                      {currentGuidedRow.ticket?.status !== 'active'
                        ? 'This recipient does not have an active coupon yet. Skip to continue.'
                        : 'This coupon was generated in another browser session. Reissue it to send via WhatsApp, or skip to continue.'}
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={handleGuidedSendAndNext}
                    disabled={!currentGuidedRow.whatsappHref}
                    className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-6 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <MessageCircle className="h-5 w-5" aria-hidden="true" />
                    Open WhatsApp &amp; Next
                  </button>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={advanceGuidedStep}
                      className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                    >
                      <SkipForward className="h-5 w-5" aria-hidden="true" />
                      Skip
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseGuidedModal}
                      className="inline-flex min-h-[56px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Print-Only A4 Tear-Off Sheet (8 coupons per A4 page: 2 cols x 4 rows) */}
      <div className="hidden print:block coupon-print-sheet">
        <div className="grid grid-cols-2 gap-3">
          {printableCoupons.map(
            ({ recipient, group, table, ticket, rawToken }) => {
              const qrValue = rawToken
                ? `${window.location.origin}/ticket?t=${rawToken}`
                : ticket.code_6;
              const stubLabel = formatStubNumber(ticket.stub_number);

              return (
                <article
                  key={ticket.id}
                  className="flex h-[63mm] break-inside-avoid overflow-hidden rounded-lg border-2 border-slate-900 bg-white text-black"
                >
                  {/* Left Main Coupon */}
                  <div className="flex flex-1 flex-col justify-between border-r-2 border-dashed border-slate-700 p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-bold uppercase tracking-wide text-slate-700">
                          {event.name}
                        </p>
                        <p className="mt-0.5 truncate text-sm font-bold leading-tight text-black">
                          {recipient.name}
                        </p>
                      </div>
                      <span className="shrink-0 rounded border border-slate-900 px-1.5 py-0.5 font-mono text-xs font-bold">
                        {stubLabel}
                      </span>
                    </div>

                    <div className="my-1 flex items-center gap-2.5">
                      <div className="shrink-0 rounded border border-slate-300 bg-white p-1">
                        <QRCodeSVG
                          value={qrValue}
                          size={76}
                          level="M"
                          includeMargin={false}
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5 text-[11px] leading-snug">
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-600">
                            Coupon Code
                          </span>
                          <span className="font-mono text-lg font-extrabold tracking-widest text-black">
                            {ticket.code_6}
                          </span>
                          {!rawToken && (
                            <span className="block text-[9px] text-slate-600">
                              Code fallback (printed outside session)
                            </span>
                          )}
                        </div>

                        <p className="truncate">
                          <span className="font-semibold">Group:</span>{' '}
                          {group?.name ?? 'Unassigned'}
                        </p>
                        <p className="truncate">
                          <span className="font-semibold">Wave:</span>{' '}
                          {formatWaveWindow(group?.wave_start, group?.wave_end)}
                        </p>
                        <p className="truncate">
                          <span className="font-semibold">Table:</span>{' '}
                          {table?.name ?? 'Unassigned'}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-0.5 border-t border-slate-300 pt-1 text-[9px] leading-tight text-slate-800">
                      {event.reserve_quota && (
                        <p className="font-semibold">
                          Your package is reserved during your wave window
                        </p>
                      )}
                      {event.retention_mode === 'lpj_archive' && (
                        <p>Name retained for accountability report</p>
                      )}
                    </div>
                  </div>

                  {/* Right Tear-Off Stub */}
                  <div className="flex w-[26mm] shrink-0 flex-col items-center justify-between bg-slate-50 p-2 text-center">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-700">
                      Tear-Off Stub
                    </span>
                    <div className="space-y-1">
                      <div>
                        <span className="block text-[9px] uppercase text-slate-600">
                          Stub #
                        </span>
                        <span className="font-mono text-sm font-bold text-black">
                          {stubLabel}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[9px] uppercase text-slate-600">
                          Code
                        </span>
                        <span className="font-mono text-sm font-extrabold tracking-wider text-black">
                          {ticket.code_6}
                        </span>
                      </div>
                    </div>
                    <span className="text-[9px] text-slate-600">
                      Keep for table
                    </span>
                  </div>
                </article>
              );
            },
          )}
        </div>
      </div>
    </>
  );
}
