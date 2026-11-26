import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Ban,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  MapPin,
  Printer,
  Ticket as TicketIcon,
  User,
  Users,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { EventStatus, TicketStatus } from '../types/database';

interface PublicTicketRow {
  event_name: string | null;
  event_status: EventStatus | string | null;
  ticket_status?: TicketStatus | string | null;
  status?: TicketStatus | string | null;
  code_6: string;
  stub_number: number | string;
  recipient_first_name: string | null;
  group_name: string | null;
  wave_start: string | null;
  wave_end: string | null;
  table_name: string | null;
}

interface StatusBadgeConfig {
  label: string;
  className: string;
  Icon: typeof CheckCircle2;
}

function getStatusBadge(rawStatus: string | null | undefined): StatusBadgeConfig {
  const normalized = (rawStatus ?? '').toLowerCase();

  if (normalized === 'claimed') {
    return {
      label: 'Claimed',
      className: 'border-amber-300 bg-amber-50 text-amber-800',
      Icon: CheckCheck,
    };
  }

  if (normalized === 'revoked') {
    return {
      label: 'Revoked',
      className: 'border-red-300 bg-red-50 text-red-800',
      Icon: Ban,
    };
  }

  return {
    label: 'Active',
    className: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    Icon: CheckCircle2,
  };
}

function formatTimePart(value: string | null | undefined): string {
  if (!value) return '';
  const hhmmMatch = value.trim().match(/^(\d{2}:\d{2})/);
  if (hhmmMatch) {
    return hhmmMatch[1];
  }
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return value;
}

function formatWaveWindow(
  waveStart: string | null | undefined,
  waveEnd: string | null | undefined
): string {
  const start = formatTimePart(waveStart);
  const end = formatTimePart(waveEnd);

  if (start && end) {
    return `${start} – ${end}`;
  }
  if (start) {
    return start;
  }
  if (end) {
    return `Until ${end}`;
  }
  return 'Not scheduled yet';
}

function extractTicketRow(data: unknown): PublicTicketRow | null {
  if (!data) return null;
  if (Array.isArray(data)) {
    return data.length > 0 && data[0] && typeof data[0] === 'object'
      ? (data[0] as PublicTicketRow)
      : null;
  }
  if (typeof data === 'object') {
    return data as PublicTicketRow;
  }
  return null;
}

export function TicketPage() {
  const [searchParams] = useSearchParams();
  const rawToken = searchParams.get('t')?.trim() ?? '';

  const [ticket, setTicket] = useState<PublicTicketRow | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isUnavailable, setIsUnavailable] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;

    async function loadTicket() {
      if (!rawToken || !isSupabaseConfigured || !supabase) {
        if (isMounted) {
          setTicket(null);
          setIsUnavailable(true);
          setIsLoading(false);
        }
        return;
      }

      setIsLoading(true);
      setIsUnavailable(false);

      const { data, error } = await supabase.rpc('get_public_ticket', {
        p_raw_token: rawToken,
      });

      if (!isMounted) return;

      if (error) {
        setTicket(null);
        setIsUnavailable(true);
        setIsLoading(false);
        return;
      }

      const row = extractTicketRow(data);

      if (!row || row.event_status === 'closed') {
        setTicket(null);
        setIsUnavailable(true);
        setIsLoading(false);
        return;
      }

      setTicket(row);
      setIsUnavailable(false);
      setIsLoading(false);
    }

    void loadTicket();

    return () => {
      isMounted = false;
    };
  }, [rawToken]);

  if (isLoading) {
    return (
      <main className="min-h-screen overflow-x-hidden bg-[#F8FAFC] px-4 py-8 text-base text-slate-900">
        <div className="mx-auto w-full max-w-md min-w-0 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
            <Logo className="origin-left scale-90" />
          </div>
          <div className="space-y-4 py-8 text-center">
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#0F766E]" />
            <p className="text-base font-medium text-slate-700">
              Loading your pickup ticket...
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (isUnavailable || !ticket) {
    return (
      <main className="min-h-screen overflow-x-hidden bg-[#F8FAFC] px-4 py-8 text-base text-slate-900">
        <div className="mx-auto w-full max-w-md min-w-0 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 border-b border-slate-200 pb-4">
            <Logo className="origin-left scale-90" />
          </div>
          <div className="flex flex-col items-center space-y-3 py-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200/80 bg-slate-100 text-slate-600">
              <TicketIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Ticket unavailable or invalid
            </h1>
            <p className="text-base text-slate-600">
              This ticket link may be incorrect, expired, or the distribution event has closed.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const statusValue = ticket.ticket_status ?? ticket.status ?? 'active';
  const statusBadge = getStatusBadge(statusValue);
  const StatusIcon = statusBadge.Icon;
  const ticketUrl = `${window.location.origin}/ticket?t=${encodeURIComponent(rawToken)}`;
  const waveWindow = formatWaveWindow(ticket.wave_start, ticket.wave_end);

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#F8FAFC] px-4 py-6 text-base text-slate-900 print:min-h-0 print:bg-white print:p-0">
      <div className="mx-auto w-full max-w-md space-y-4">
        <article className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm print:border print:shadow-none">
          {/* Boarding-Pass Header */}
          <header className="border-b border-slate-200/80 bg-slate-50/70 px-5 py-4 print:bg-white">
            <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <Logo className="origin-left scale-90" />
                <h1 className="truncate text-lg font-bold text-slate-900">
                  {ticket.event_name || 'Distribution Pickup Pass'}
                </h1>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold ${statusBadge.className}`}
              >
                <StatusIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{statusBadge.label}</span>
              </span>
            </div>
          </header>

          {/* QR Code & Verification Codes */}
          <section
            aria-label="Ticket QR code and verification number"
            className="flex flex-col items-center border-b-2 border-dashed border-slate-200 px-5 py-6 text-center"
          >
            <div className="max-w-full rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <QRCodeSVG
                value={ticketUrl}
                size={216}
                level="M"
                bgColor="#FFFFFF"
                fgColor="#0F172A"
                className="h-auto max-w-full"
              />
            </div>

            <div className="mt-5 w-full min-w-0 space-y-1.5">
              <p className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                Pickup Code
              </p>
              <p className="break-all font-mono text-3xl font-bold tracking-[0.2em] text-slate-900 sm:text-4xl">
                {ticket.code_6}
              </p>
              <p className="font-mono text-base font-semibold text-slate-700">
                Stub #{ticket.stub_number}
              </p>
            </div>
          </section>

          {/* Recipient & Pickup Details */}
          <section aria-label="Pickup details" className="divide-y divide-slate-200 px-5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 py-3.5 sm:gap-4">
              <span className="inline-flex items-center gap-2 text-base text-slate-600">
                <User className="h-5 w-5 shrink-0 text-[#0F766E]" aria-hidden="true" />
                Recipient
              </span>
              <span className="min-w-0 break-words text-right text-base font-bold text-slate-900">
                {ticket.recipient_first_name || 'Recipient'}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 py-3.5 sm:gap-4">
              <span className="inline-flex items-center gap-2 text-base text-slate-600">
                <Users className="h-5 w-5 shrink-0 text-[#0F766E]" aria-hidden="true" />
                Group
              </span>
              <span className="min-w-0 break-words text-right text-base font-semibold text-slate-900">
                {ticket.group_name || 'Unassigned'}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 py-3.5 sm:gap-4">
              <span className="inline-flex items-center gap-2 text-base text-slate-600">
                <CalendarClock className="h-5 w-5 shrink-0 text-[#0F766E]" aria-hidden="true" />
                Wave Time
              </span>
              <span className="min-w-0 break-words text-right text-base font-semibold text-slate-900">
                {waveWindow}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 py-3.5 sm:gap-4">
              <span className="inline-flex items-center gap-2 text-base text-slate-600">
                <MapPin className="h-5 w-5 shrink-0 text-[#0F766E]" aria-hidden="true" />
                Table
              </span>
              <span className="min-w-0 break-words text-right text-base font-bold text-[#0F766E]">
                {ticket.table_name || 'Not assigned yet'}
              </span>
            </div>
          </section>
        </article>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#0F766E] px-5 text-base font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] print:hidden"
        >
          <Printer className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Print Ticket</span>
        </button>
      </div>
    </main>
  );
}

export default TicketPage;
