import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Ban,
  Camera,
  CheckCircle2,
  Clock,
  Keyboard,
  Loader2,
  PackageX,
  QrCode,
  RefreshCw,
  SearchX,
  ShieldAlert,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AssignedGroup {
  id: string;
  name: string;
  wave_start: string | null;
  wave_end: string | null;
  family_count: number;
}

interface DeskContext {
  valid: boolean;
  event_id?: string;
  event_name?: string;
  event_status?: string;
  remaining_stock?: number;
  table_id?: string;
  table_name?: string;
  assigned_groups?: AssignedGroup[];
  handed_over_count?: number;
  total_assigned_count?: number;
}

type DeskCheckResult =
  | {
      status: 'ELIGIBLE';
      recipient_first_name: string;
      group_name: string;
      family_size: number;
      wave_start: string | null;
      wave_end: string | null;
      out_of_wave: boolean;
      stub_number: number;
      code_6: string;
    }
  | {
      status: 'ALREADY_CLAIMED';
      claimed_at: string | null;
      claimed_table_name: string | null;
    }
  | {
      status: 'REVOKED';
    }
  | {
      status: 'WRONG_TABLE';
      assigned_table_name: string;
      group_name?: string;
    }
  | {
      status: 'NOT_FOUND';
    }
  | {
      status: 'OUT_OF_STOCK';
    }
  | {
      status: 'EVENT_NOT_ACTIVE';
      event_status?: string;
    }
  | {
      status: 'INVALID_TABLE_LINK';
    };

interface HandoverSuccessState {
  handover_id: string;
  claimed_at: string | null;
  remaining_stock?: number;
  recipient_first_name: string;
  group_name: string;
  stub_number: number;
  code_6: string;
  collector_name: string | null;
  out_of_wave: boolean;
}

interface LookupTarget {
  ticketToken: string | null;
  code6: string | null;
}

const QR_READER_ELEMENT_ID = 'desk-qr-reader';

function extractTicketTokenFromScan(rawValue: string): string {
  const trimmed = rawValue.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed, window.location.origin);
    const tParam = parsed.searchParams.get('t')?.trim();
    if (tParam) {
      return tParam;
    }
  } catch {
    // Fallback to raw string if it is not a valid URL
  }

  const queryMatch = trimmed.match(/[?&]t=([^&#]+)/i);
  if (queryMatch?.[1]) {
    try {
      return decodeURIComponent(queryMatch[1]).trim();
    } catch {
      return queryMatch[1].trim();
    }
  }

  return trimmed;
}

function formatClaimTimestamp(value: string | null | undefined): string {
  if (!value) return 'Unknown time';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatTimeShort(value: string | null | undefined): string {
  if (!value) return '';
  const match = value.trim().match(/^(\d{2}:\d{2})/);
  return match ? match[1] : value;
}

export function DeskPage() {
  const [searchParams] = useSearchParams();
  const tableToken = searchParams.get('t')?.trim() ?? '';

  const [context, setContext] = useState<DeskContext | null>(null);
  const [isLoadingContext, setIsLoadingContext] = useState<boolean>(true);
  const [contextError, setContextError] = useState<string | null>(null);

  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState<string>('');

  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [activeLookup, setActiveLookup] = useState<LookupTarget | null>(null);
  const [checkResult, setCheckResult] = useState<DeskCheckResult | null>(null);

  const [isProxyCollection, setIsProxyCollection] = useState<boolean>(false);
  const [collectorName, setCollectorName] = useState<string>('');
  const [collectorError, setCollectorError] = useState<string | null>(null);
  const [isClaiming, setIsClaiming] = useState<boolean>(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [handoverSuccess, setHandoverSuccess] =
    useState<HandoverSuccessState | null>(null);

  const html5QrRef = useRef<Html5Qrcode | null>(null);

  const fetchDeskContext = useCallback(async () => {
    const client = supabase;
    if (!tableToken || !isSupabaseConfigured || !client) {
      setContext({ valid: false });
      setIsLoadingContext(false);
      return;
    }

    const { data, error } = await client.rpc('get_desk_context', {
      p_table_token: tableToken,
    });

    if (error) {
      setContextError('Could not load table status. Please check your connection.');
      setIsLoadingContext(false);
      return;
    }

    setContextError(null);
    if (data && typeof data === 'object') {
      setContext(data as DeskContext);
    } else {
      setContext({ valid: false });
    }
    setIsLoadingContext(false);
  }, [tableToken]);

  useEffect(() => {
    setIsLoadingContext(true);
    void fetchDeskContext();

    if (!tableToken || !isSupabaseConfigured || !supabase) {
      return;
    }

    const intervalId = window.setInterval(() => {
      void fetchDeskContext();
    }, 30000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [fetchDeskContext, tableToken]);

  const stopScanner = useCallback(async () => {
    const scanner = html5QrRef.current;
    if (!scanner) return;
    html5QrRef.current = null;

    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }
    } catch {
      // Ignore stop errors if already stopped
    }

    try {
      scanner.clear();
    } catch {
      // Ignore clear errors
    }
  }, []);

  const performTicketCheck = useCallback(
    async (target: LookupTarget) => {
      const client = supabase;
      if (!client || !tableToken) return;

      setIsChecking(true);
      setLookupError(null);
      setClaimError(null);
      setCollectorError(null);
      setHandoverSuccess(null);
      setIsProxyCollection(false);
      setCollectorName('');

      const { data, error } = await client.rpc('check_ticket_for_desk', {
        p_table_token: tableToken,
        p_ticket_token: target.ticketToken,
        p_code_6: target.code6,
      });

      setIsChecking(false);

      if (error || !data || typeof data !== 'object') {
        setLookupError('Unable to verify coupon right now. Please try again.');
        return;
      }

      const parsed = data as DeskCheckResult;
      if (parsed.status === 'INVALID_TABLE_LINK') {
        setContext({ valid: false });
        return;
      }

      setActiveLookup(target);
      setCheckResult(parsed);
    },
    [tableToken]
  );

  useEffect(() => {
    if (!isScannerOpen) {
      void stopScanner();
      return;
    }

    let isCancelled = false;
    setScannerError(null);

    const startScanner = async () => {
      try {
        const scanner = new Html5Qrcode(QR_READER_ELEMENT_ID);
        html5QrRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 240, height: 240 },
          },
          (decodedText) => {
            if (isCancelled) return;
            isCancelled = true;
            const extractedToken = extractTicketTokenFromScan(decodedText);
            setIsScannerOpen(false);
            void stopScanner().then(() => {
              if (extractedToken) {
                void performTicketCheck({
                  ticketToken: extractedToken,
                  code6: null,
                });
              }
            });
          },
          () => {
            // Per-frame decode failure is normal while aiming
          }
        );

        if (isCancelled) {
          await stopScanner();
        }
      } catch {
        if (!isCancelled) {
          setScannerError(
            'Camera could not be started. Please allow camera access or enter the 6-character code below.'
          );
          setIsScannerOpen(false);
        }
      }
    };

    void startScanner();

    return () => {
      isCancelled = true;
      void stopScanner();
    };
  }, [isScannerOpen, performTicketCheck, stopScanner]);

  const handleManualCheck = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim().toUpperCase();
    if (!cleaned) {
      setLookupError('Please enter the 6-character coupon code.');
      return;
    }
    setIsScannerOpen(false);
    void performTicketCheck({
      ticketToken: null,
      code6: cleaned,
    });
  };

  const handleConfirmHandover = async () => {
    const client = supabase;
    if (!client || !tableToken || !activeLookup || checkResult?.status !== 'ELIGIBLE') {
      return;
    }

    const trimmedCollector = collectorName.trim();
    if (isProxyCollection && !trimmedCollector) {
      setCollectorError('Please enter the representative or delivery person name.');
      return;
    }

    setCollectorError(null);
    setClaimError(null);
    setIsClaiming(true);

    const { data, error } = await client.rpc('claim_ticket', {
      p_table_token: tableToken,
      p_ticket_token: activeLookup.ticketToken,
      p_code_6: activeLookup.code6,
      p_client_event_id: crypto.randomUUID(),
      p_collector_name: isProxyCollection ? trimmedCollector : null,
      p_out_of_wave: checkResult.out_of_wave,
    });

    setIsClaiming(false);

    if (error || !data || typeof data !== 'object') {
      setClaimError('Could not complete handover. Please try again.');
      return;
    }

    const response = data as {
      status: string;
      handover_id?: string;
      claimed_at?: string | null;
      remaining_stock?: number;
      claimed_table_name?: string | null;
      assigned_table_name?: string;
      group_name?: string;
      event_status?: string;
    };

    if (response.status === 'SUCCESS') {
      setHandoverSuccess({
        handover_id: response.handover_id ?? '',
        claimed_at: response.claimed_at ?? null,
        remaining_stock: response.remaining_stock,
        recipient_first_name: checkResult.recipient_first_name,
        group_name: checkResult.group_name,
        stub_number: checkResult.stub_number,
        code_6: checkResult.code_6,
        collector_name: isProxyCollection ? trimmedCollector : null,
        out_of_wave: checkResult.out_of_wave,
      });
      setCheckResult(null);
      await fetchDeskContext();
      return;
    }

    if (response.status === 'INVALID_TABLE_LINK') {
      setContext({ valid: false });
      return;
    }

    setCheckResult(response as DeskCheckResult);
  };

  const handleResetToScanner = () => {
    setCheckResult(null);
    setHandoverSuccess(null);
    setActiveLookup(null);
    setManualCode('');
    setLookupError(null);
    setClaimError(null);
    setCollectorError(null);
    setIsProxyCollection(false);
    setCollectorName('');
  };

  if (isLoadingContext) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-white border border-slate-300 p-8 text-center shadow-sm">
          <Loader2 className="w-10 h-10 text-[#0F766E] animate-spin mx-auto mb-4" />
          <p className="text-lg font-semibold text-slate-900">Loading desk...</p>
          <p className="text-base text-slate-600 mt-1">
            Checking your table assignment.
          </p>
        </div>
      </div>
    );
  }

  if (!tableToken || !isSupabaseConfigured || !context?.valid) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-white border-2 border-slate-300 p-6 sm:p-8 shadow-sm text-center">
          <div className="flex justify-center mb-6">
            <Logo />
          </div>
          <div className="w-16 h-16 rounded-full bg-[#FEE2E2] border border-[#DC2626] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-9 h-9 text-[#DC2626]" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            Desk Link Invalid or Revoked
          </h1>
          <p className="text-base text-slate-700 mt-3 leading-relaxed">
            {!isSupabaseConfigured
              ? 'The application is not connected to the server yet.'
              : 'This table desk link is invalid, expired, or has been revoked by the Event Admin.'}
          </p>
          <p className="text-base text-slate-600 mt-3">
            Please ask your Event Admin to generate a new desk link for your table.
          </p>
        </div>
      </div>
    );
  }

  const assignedGroups = context.assigned_groups ?? [];
  const handedOverCount = context.handed_over_count ?? 0;
  const totalAssignedCount = context.total_assigned_count ?? 0;
  const eventIsActive = context.event_status === 'active';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-300 shadow-sm">
        <div className="max-w-xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-lg bg-[#0F766E] px-2.5 py-1 text-sm font-bold text-white">
                  {context.table_name ?? 'Table'}
                </span>
                <span className="text-sm font-medium text-slate-600 truncate">
                  {context.event_name}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="rounded-xl bg-slate-100 border border-slate-300 px-3 py-1.5 text-right">
                <span className="block text-xs font-medium text-slate-600 leading-tight">
                  Handed Over
                </span>
                <span className="font-mono text-lg font-bold text-slate-900 leading-tight">
                  {handedOverCount} / {totalAssignedCount}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchDeskContext()}
                aria-label="Refresh desk counts"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Assigned Groups List */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium text-slate-600 inline-flex items-center gap-1 mr-1">
              <Users className="w-4 h-4 text-slate-500" />
              Groups:
            </span>
            {assignedGroups.length === 0 ? (
              <span className="text-sm text-slate-500">No groups assigned yet</span>
            ) : (
              assignedGroups.map((group) => {
                const start = formatTimeShort(group.wave_start);
                const end = formatTimeShort(group.wave_end);
                const timeLabel = start && end ? ` (${start}–${end})` : '';
                return (
                  <span
                    key={group.id}
                    className="inline-flex items-center rounded-full bg-slate-100 border border-slate-300 px-2.5 py-0.5 text-sm font-medium text-slate-800"
                  >
                    {group.name}
                    {timeLabel && (
                      <span className="font-mono text-xs text-slate-600 ml-1">
                        {timeLabel}
                      </span>
                    )}
                  </span>
                );
              })
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-5 space-y-5">
        {contextError && (
          <div className="rounded-xl bg-[#FEF3C7] border border-[#D97706] p-4 flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-[#D97706] shrink-0 mt-0.5" />
            <p className="text-base font-medium text-amber-950">{contextError}</p>
          </div>
        )}

        {!eventIsActive && (
          <div className="rounded-xl bg-[#FEF3C7] border-2 border-[#D97706] p-4 flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-[#D97706] shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-bold text-amber-950">
                Event is currently {context.event_status ?? 'not active'}
              </p>
              <p className="text-base text-amber-900 mt-0.5">
                Handovers can only be recorded when the Event Admin sets the event to Active.
              </p>
            </div>
          </div>
        )}

        {/* Handover Complete Card */}
        {handoverSuccess && (
          <section className="rounded-2xl bg-[#DCFCE7] border-2 border-[#16A34A] p-6 shadow-sm space-y-5">
            <div className="flex items-start gap-4">
              <CheckCircle2 className="w-12 h-12 text-[#16A34A] shrink-0" />
              <div>
                <p className="text-sm font-bold uppercase tracking-wide text-[#15803D]">
                  Handover Recorded
                </p>
                <h1 className="text-2xl font-bold text-slate-900 mt-0.5">
                  STUB TORN &amp; CONFIRMED
                </h1>
              </div>
            </div>

            <div className="rounded-xl bg-white border border-[#16A34A]/40 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-base text-slate-600">Recipient</span>
                <span className="text-lg font-bold text-slate-900">
                  {handoverSuccess.recipient_first_name}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-base text-slate-600">Group</span>
                <span className="text-base font-semibold text-slate-900">
                  {handoverSuccess.group_name}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-base text-slate-600">Stub &amp; Code</span>
                <span className="font-mono text-base font-bold text-slate-900">
                  #{handoverSuccess.stub_number} · {handoverSuccess.code_6}
                </span>
              </div>
              {handoverSuccess.collector_name && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base text-slate-600">Collected by</span>
                  <span className="text-base font-semibold text-slate-900">
                    {handoverSuccess.collector_name}
                  </span>
                </div>
              )}
              {handoverSuccess.claimed_at && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base text-slate-600">Time</span>
                  <span className="font-mono text-sm text-slate-800">
                    {formatClaimTimestamp(handoverSuccess.claimed_at)}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleResetToScanner}
              className="w-full min-h-[56px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-lg px-6 py-3 flex items-center justify-center gap-2 transition-colors"
            >
              <QrCode className="w-6 h-6" />
              Scan Next Coupon
            </button>
          </section>
        )}

        {/* Traffic-Light Result Cards */}
        {!handoverSuccess && checkResult && (
          <section aria-live="polite" className="space-y-4">
            {checkResult.status === 'ELIGIBLE' && (
              <div className="rounded-2xl bg-[#DCFCE7] border-2 border-[#16A34A] p-6 shadow-sm space-y-5">
                <div className="flex items-start gap-4">
                  <CheckCircle2 className="w-12 h-12 text-[#16A34A] shrink-0" />
                  <div className="flex-1 min-w-0">
                    <h1 className="text-2xl font-bold text-[#14532D] leading-tight">
                      ELIGIBLE — READY TO SERVE
                    </h1>
                    {checkResult.out_of_wave && (
                      <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] border border-[#D97706] px-3 py-1 text-sm font-bold text-amber-900">
                        <Clock className="w-4 h-4 text-[#D97706]" />
                        Out-of-Wave
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-white border border-[#16A34A]/40 p-4 space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-base text-slate-600">First Name</span>
                    <span className="text-2xl font-bold text-slate-900">
                      {checkResult.recipient_first_name}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-base text-slate-600">Group</span>
                    <span className="text-lg font-semibold text-slate-900">
                      {checkResult.group_name}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-base text-slate-600">Family Size</span>
                    <span className="font-mono text-lg font-bold text-slate-900">
                      {checkResult.family_size}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-slate-200">
                    <span className="text-base text-slate-600">Coupon Stub</span>
                    <span className="font-mono text-base font-bold text-slate-800">
                      Stub #{checkResult.stub_number} · {checkResult.code_6}
                    </span>
                  </div>
                </div>

                {/* Optional Representative / Home Delivery Toggle */}
                <div className="rounded-xl bg-white border border-slate-300 p-4 space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[44px]">
                    <span className="flex items-center gap-2.5 text-base font-semibold text-slate-900">
                      <UserCheck className="w-5 h-5 text-[#0F766E] shrink-0" />
                      Collected by Representative / Home Delivery
                    </span>
                    <input
                      type="checkbox"
                      checked={isProxyCollection}
                      onChange={(e) => {
                        setIsProxyCollection(e.target.checked);
                        setCollectorError(null);
                      }}
                      className="w-6 h-6 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                    />
                  </label>

                  {isProxyCollection && (
                    <div>
                      <label
                        htmlFor="collector-name-input"
                        className="block text-base font-medium text-slate-700 mb-1.5"
                      >
                        Representative / Delivery Person Name
                      </label>
                      <input
                        id="collector-name-input"
                        type="text"
                        value={collectorName}
                        onChange={(e) => {
                          setCollectorName(e.target.value);
                          setCollectorError(null);
                        }}
                        placeholder="Enter full name"
                        className="w-full min-h-[56px] rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                      />
                      {collectorError && (
                        <p className="text-sm font-semibold text-[#DC2626] mt-1.5">
                          {collectorError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {claimError && (
                  <div className="rounded-xl bg-[#FEE2E2] border border-[#DC2626] p-3 text-base font-semibold text-[#991B1B]">
                    {claimError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={isClaiming}
                  onClick={() => void handleConfirmHandover()}
                  className="w-full min-h-[64px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-bold text-lg px-6 py-4 flex items-center justify-center gap-2 shadow-sm transition-colors"
                >
                  {isClaiming ? (
                    <>
                      <Loader2 className="w-6 h-6 animate-spin" />
                      Recording Handover...
                    </>
                  ) : (
                    'CONFIRM HANDOVER & TEAR STUB'
                  )}
                </button>

                <button
                  type="button"
                  disabled={isClaiming}
                  onClick={handleResetToScanner}
                  className="w-full min-h-[56px] rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-base px-6 py-3"
                >
                  Cancel &amp; Scan Next Coupon
                </button>
              </div>
            )}

            {checkResult.status === 'ALREADY_CLAIMED' && (
              <div className="rounded-2xl bg-[#FEE2E2] border-2 border-[#DC2626] p-6 shadow-sm space-y-5">
                <div className="flex items-start gap-4">
                  <XCircle className="w-12 h-12 text-[#DC2626] shrink-0" />
                  <div>
                    <h1 className="text-2xl font-bold text-[#991B1B] leading-tight">
                      REJECTED — ALREADY CLAIMED
                    </h1>
                    <p className="text-base text-[#7F1D1D] mt-1">
                      Do not hand over a package. This coupon has already been used.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-white border border-[#DC2626]/40 p-4 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-base text-slate-600">Claimed At</span>
                    <span className="font-mono text-base font-bold text-slate-900 text-right">
                      {formatClaimTimestamp(checkResult.claimed_at)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-base text-slate-600">Claimed Table</span>
                    <span className="text-lg font-bold text-slate-900">
                      {checkResult.claimed_table_name ?? 'Unknown table'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetToScanner}
                  className="w-full min-h-[56px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-lg px-6 py-3"
                >
                  Scan Next Coupon
                </button>
              </div>
            )}

            {checkResult.status === 'REVOKED' && (
              <div className="rounded-2xl bg-[#FEE2E2] border-2 border-[#DC2626] p-6 shadow-sm space-y-5">
                <div className="flex items-start gap-4">
                  <Ban className="w-12 h-12 text-[#DC2626] shrink-0" />
                  <div>
                    <h1 className="text-2xl font-bold text-[#991B1B] leading-tight">
                      REVOKED COUPON
                    </h1>
                    <p className="text-lg font-semibold text-[#7F1D1D] mt-2">
                      Revoked — Refer to Admin
                    </p>
                    <p className="text-base text-[#7F1D1D] mt-1">
                      This coupon has been cancelled or replaced. Ask the recipient to check with the Event Admin.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetToScanner}
                  className="w-full min-h-[56px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-lg px-6 py-3"
                >
                  Scan Next Coupon
                </button>
              </div>
            )}

            {checkResult.status === 'WRONG_TABLE' && (
              <div className="rounded-2xl bg-[#FEF3C7] border-2 border-[#D97706] p-6 shadow-sm space-y-5">
                <div className="flex items-start gap-4">
                  <AlertTriangle className="w-12 h-12 text-[#D97706] shrink-0" />
                  <div>
                    <h1 className="text-2xl font-bold text-amber-950 leading-tight">
                      WRONG TABLE
                    </h1>
                    <p className="text-base text-amber-900 mt-1">
                      This coupon belongs to a different service table.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-white border border-[#D97706]/50 p-4 space-y-1.5">
                  <p className="text-base text-slate-600">
                    Please direct the recipient to:
                  </p>
                  <p className="text-2xl font-bold text-slate-900">
                    {checkResult.assigned_table_name}
                  </p>
                  {checkResult.group_name && (
                    <p className="text-base text-slate-700">
                      Group: <span className="font-semibold">{checkResult.group_name}</span>
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleResetToScanner}
                  className="w-full min-h-[56px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-lg px-6 py-3"
                >
                  Scan Next Coupon
                </button>
              </div>
            )}

            {checkResult.status === 'OUT_OF_STOCK' && (
              <div className="rounded-2xl bg-[#FEE2E2] border-2 border-[#DC2626] p-6 shadow-sm space-y-5">
                <div className="flex items-start gap-4">
                  <PackageX className="w-12 h-12 text-[#DC2626] shrink-0" />
                  <div>
                    <h1 className="text-2xl font-bold text-[#991B1B] leading-tight">
                      OUT OF STOCK
                    </h1>
                    <p className="text-base text-[#7F1D1D] mt-1">
                      No packages remain in event stock. Please refer to the Event Admin before proceeding.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetToScanner}
                  className="w-full min-h-[56px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-lg px-6 py-3"
                >
                  Scan Next Coupon
                </button>
              </div>
            )}

            {checkResult.status === 'NOT_FOUND' && (
              <div className="rounded-2xl bg-[#FEE2E2] border-2 border-[#DC2626] p-6 shadow-sm space-y-5">
                <div className="flex items-start gap-4">
                  <SearchX className="w-12 h-12 text-[#DC2626] shrink-0" />
                  <div>
                    <h1 className="text-2xl font-bold text-[#991B1B] leading-tight">
                      COUPON NOT FOUND
                    </h1>
                    <p className="text-base text-[#7F1D1D] mt-1">
                      No coupon matches that QR code or 6-character code for this event. Please check the code and try again.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetToScanner}
                  className="w-full min-h-[56px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-lg px-6 py-3"
                >
                  Scan Next Coupon
                </button>
              </div>
            )}

            {checkResult.status === 'EVENT_NOT_ACTIVE' && (
              <div className="rounded-2xl bg-[#FEF3C7] border-2 border-[#D97706] p-6 shadow-sm space-y-5">
                <div className="flex items-start gap-4">
                  <AlertTriangle className="w-12 h-12 text-[#D97706] shrink-0" />
                  <div>
                    <h1 className="text-2xl font-bold text-amber-950 leading-tight">
                      EVENT NOT ACTIVE
                    </h1>
                    <p className="text-base text-amber-900 mt-1">
                      This event is currently <span className="font-semibold">{checkResult.event_status ?? 'inactive'}</span>. Handovers are paused until the Event Admin activates it.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetToScanner}
                  className="w-full min-h-[56px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-lg px-6 py-3"
                >
                  Scan Next Coupon
                </button>
              </div>
            )}
          </section>
        )}

        {/* Primary Scanner & Manual Code Entry */}
        {!handoverSuccess && !checkResult && (
          <section className="space-y-5">
            <div className="rounded-2xl bg-white border border-slate-300 p-5 sm:p-6 shadow-sm space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  Check Recipient Coupon
                </h1>
                <p className="text-base text-slate-600 mt-1">
                  Scan the QR code on the coupon or type the 6-character code below.
                </p>
              </div>

              {!isScannerOpen ? (
                <button
                  type="button"
                  disabled={isChecking}
                  onClick={() => {
                    setLookupError(null);
                    setIsScannerOpen(true);
                  }}
                  className="w-full min-h-[56px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-bold text-lg px-6 py-4 flex items-center justify-center gap-3 shadow-sm transition-colors"
                >
                  <Camera className="w-6 h-6" />
                  SCAN COUPON QR
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border-2 border-[#0F766E] bg-slate-950">
                    <div id={QR_READER_ELEMENT_ID} className="w-full" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsScannerOpen(false)}
                    className="w-full min-h-[56px] rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 font-semibold text-base px-6 py-3 flex items-center justify-center gap-2"
                  >
                    <X className="w-5 h-5" />
                    Cancel Scan
                  </button>
                </div>
              )}

              {scannerError && (
                <div className="rounded-xl bg-[#FEF3C7] border border-[#D97706] p-3.5 text-base text-amber-950">
                  {scannerError}
                </div>
              )}

              <div className="relative py-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center">
                  <span className="bg-white px-3 text-sm font-medium text-slate-500">
                    OR ENTER CODE MANUALLY
                  </span>
                </div>
              </div>

              <form onSubmit={handleManualCheck} className="space-y-3">
                <label
                  htmlFor="manual-code-input"
                  className="flex items-center gap-2 text-base font-semibold text-slate-800"
                >
                  <Keyboard className="w-5 h-5 text-slate-500" />
                  6-Character Coupon Code
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    id="manual-code-input"
                    type="text"
                    value={manualCode}
                    onChange={(e) => {
                      setManualCode(e.target.value.toUpperCase().replace(/\s+/g, ''));
                      setLookupError(null);
                    }}
                    maxLength={6}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="e.g. A7K9M2"
                    className="flex-1 min-h-[56px] rounded-xl border border-slate-300 bg-white px-4 font-mono text-2xl font-bold uppercase tracking-[0.2em] text-slate-900 placeholder:text-slate-400 placeholder:text-lg placeholder:tracking-normal focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                  <button
                    type="submit"
                    disabled={isChecking || manualCode.trim().length === 0}
                    className="min-h-[56px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-base px-6 py-3 flex items-center justify-center gap-2 shrink-0 transition-colors"
                  >
                    {isChecking ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Checking...
                      </>
                    ) : (
                      'Check Code'
                    )}
                  </button>
                </div>
              </form>

              {lookupError && (
                <div className="rounded-xl bg-[#FEE2E2] border border-[#DC2626] p-3.5 text-base font-semibold text-[#991B1B]">
                  {lookupError}
                </div>
              )}

              {isChecking && (
                <div className="flex items-center justify-center gap-2 py-2 text-base font-medium text-[#0F766E]">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Verifying coupon...
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
