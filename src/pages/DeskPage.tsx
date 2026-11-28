import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Ban,
  Camera,
  CheckCircle2,
  Clock,
  CloudOff,
  Download,
  Loader2,
  PackageX,
  QrCode,
  RefreshCw,
  SearchX,
  ShieldAlert,
  UserCheck,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  SkeletonCard,
  StatusBadge,
} from '../components/ui/MotionPrimitives';
import { QuickGuideButton } from '../components/ui/QuickGuideModal';
import {
  clearOfflineTableData,
  offlineDb,
  saveOfflineSnapshot,
  sha256Hex,
  type OfflineTicket,
  type PendingHandover,
  type SnapshotMeta,
} from '../lib/offlineDb';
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
      status: 'RATE_LIMITED';
      retry_after_seconds?: number;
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

interface SyncConflict {
  id: string;
  recipient_first_name: string;
  stub_number: number;
  code_6: string | null;
  reason: string;
}

const QR_READER_ELEMENT_ID = 'desk-qr-reader';

function isOutOfWaveNow(
  waveStart: string | null | undefined,
  waveEnd: string | null | undefined
): boolean {
  if (!waveStart || !waveEnd) return false;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const current = `${hh}:${mm}:${ss}`;
  const start = waveStart.length === 5 ? `${waveStart}:00` : waveStart;
  const end = waveEnd.length === 5 ? `${waveEnd}:00` : waveEnd;
  return current < start || current > end;
}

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

const SPRING_CARD_TRANSITION = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 25,
};

const SHAKE_CARD_TRANSITION = {
  x: { duration: 0.4, ease: 'easeInOut' as const },
  opacity: { duration: 0.2 },
  scale: { duration: 0.2 },
};

function AnimatedEmeraldCheckmark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const dimensions = size === 'sm' ? 'h-11 w-11' : 'h-16 w-16';
  const svgSize = size === 'sm' ? 'h-6 w-6' : 'h-9 w-9';

  return (
    <div className={`relative flex ${dimensions} shrink-0 items-center justify-center`}>
      <motion.span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-emerald-400/40"
        initial={{ scale: 0.75, opacity: 0.75 }}
        animate={{ scale: 1.55, opacity: 0 }}
        transition={{ duration: 1.25, repeat: Infinity, ease: 'easeOut' }}
      />
      <motion.span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-emerald-500/25"
        initial={{ scale: 0.8, opacity: 0.8 }}
        animate={{ scale: 1.3, opacity: 0 }}
        transition={{ duration: 0.75, ease: 'easeOut' }}
      />
      <motion.div
        initial={{ scale: 0.75, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
        className={`relative flex ${dimensions} items-center justify-center rounded-full bg-[#16A34A] text-white shadow-sm`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={svgSize}
          aria-hidden="true"
        >
          <motion.path
            d="M5 13l4 4L19 7"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.42, ease: 'easeOut', delay: 0.08 }}
          />
        </svg>
      </motion.div>
    </div>
  );
}

function QRScanOverlay() {
  const cornerPulse = {
    opacity: [0.65, 1, 0.65],
    scale: [1, 1.04, 1],
  };
  const cornerTransition = {
    duration: 1.8,
    repeat: Infinity,
    ease: 'easeInOut' as const,
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 p-3.5"
    >
      <div className="absolute inset-3 rounded-xl border border-emerald-400/25 shadow-[inset_0_0_24px_rgba(16,185,129,0.14)]" />
      <motion.span
        animate={cornerPulse}
        transition={cornerTransition}
        className="absolute left-3 top-3 h-7 w-7 rounded-tl-xl border-l-[3.5px] border-t-[3.5px] border-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.6)]"
      />
      <motion.span
        animate={cornerPulse}
        transition={cornerTransition}
        className="absolute right-3 top-3 h-7 w-7 rounded-tr-xl border-r-[3.5px] border-t-[3.5px] border-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.6)]"
      />
      <motion.span
        animate={cornerPulse}
        transition={cornerTransition}
        className="absolute bottom-3 left-3 h-7 w-7 rounded-bl-xl border-b-[3.5px] border-l-[3.5px] border-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.6)]"
      />
      <motion.span
        animate={cornerPulse}
        transition={cornerTransition}
        className="absolute bottom-3 right-3 h-7 w-7 rounded-br-xl border-b-[3.5px] border-r-[3.5px] border-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.6)]"
      />
      <motion.div
        initial={{ top: '12%' }}
        animate={{ top: ['12%', '86%', '12%'] }}
        transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute left-4 right-4 h-0.5 rounded-full bg-gradient-to-r from-transparent via-emerald-300 to-transparent shadow-[0_0_14px_3px_rgba(52,211,153,0.9)]"
      />
    </div>
  );
}

export function DeskPage() {
  const [searchParams] = useSearchParams();
  const tableToken = searchParams.get('t')?.trim() ?? '';

  const [context, setContext] = useState<DeskContext | null>(null);
  const [isLoadingContext, setIsLoadingContext] = useState<boolean>(true);
  const [contextError, setContextError] = useState<string | null>(null);

  const [scanMode, setScanMode] = useState<'qr' | 'code'>('qr');
  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(true);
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

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(false);
  const [snapshotMeta, setSnapshotMeta] = useState<SnapshotMeta | null>(null);
  const [isPreparingSnapshot, setIsPreparingSnapshot] = useState<boolean>(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncConflicts, setSyncConflicts] = useState<SyncConflict[]>([]);
  const [activeOfflineTicket, setActiveOfflineTicket] =
    useState<OfflineTicket | null>(null);
  const [rateLimitCountdown, setRateLimitCountdown] = useState<number>(0);

  useEffect(() => {
    if (checkResult?.status === 'RATE_LIMITED') {
      setRateLimitCountdown(
        Math.max(1, Math.round(checkResult.retry_after_seconds ?? 300))
      );
    } else {
      setRateLimitCountdown(0);
    }
  }, [checkResult]);

  useEffect(() => {
    if (rateLimitCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setRateLimitCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [rateLimitCountdown]);

  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const isSyncingRef = useRef<boolean>(false);
  const codeInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const isEffectivelyOffline = !isOnline || isOfflineMode;
  const activeTableId = context?.table_id ?? snapshotMeta?.table_id ?? null;

  const refreshOfflineState = useCallback(async (tableId: string | null) => {
    try {
      if (tableId) {
        const [meta, count] = await Promise.all([
          offlineDb.snapshotMeta.get(tableId),
          offlineDb.pendingHandovers.where('table_id').equals(tableId).count(),
        ]);
        setSnapshotMeta(meta ?? null);
        setPendingCount(count);
      } else {
        const [meta, count] = await Promise.all([
          offlineDb.snapshotMeta.toCollection().first(),
          offlineDb.pendingHandovers.count(),
        ]);
        setSnapshotMeta(meta ?? null);
        setPendingCount(count);
      }
    } catch {
      // Ignore IndexedDB read errors
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const fetchDeskContext = useCallback(async () => {
    const client = supabase;
    if (!tableToken || !isSupabaseConfigured || !client) {
      setContext({ valid: false });
      setIsLoadingContext(false);
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      try {
        const meta = await offlineDb.snapshotMeta.toCollection().first();
        if (meta) {
          setContext((prev) =>
            prev?.valid
              ? prev
              : {
                  valid: true,
                  event_id: meta.event_id,
                  table_id: meta.table_id,
                  table_name: meta.table_name,
                  event_status: 'active',
                }
          );
          setContextError(null);
        }
      } catch {
        // Ignore offline hydration errors
      }
      setIsLoadingContext(false);
      return;
    }

    const { data, error } = await client.rpc('get_desk_context', {
      p_table_token: tableToken,
    });

    if (error) {
      try {
        const meta = await offlineDb.snapshotMeta.toCollection().first();
        if (meta) {
          setContext((prev) =>
            prev?.valid
              ? prev
              : {
                  valid: true,
                  event_id: meta.event_id,
                  table_id: meta.table_id,
                  table_name: meta.table_name,
                  event_status: 'active',
                }
          );
        }
      } catch {
        // Ignore offline hydration errors
      }
      setContextError('Could not load table status. Please check your connection.');
      setIsLoadingContext(false);
      return;
    }

    setContextError(null);
    if (data && typeof data === 'object') {
      const parsedContext = data as DeskContext;
      setContext(parsedContext);
      if (parsedContext.event_status === 'closed' && parsedContext.table_id) {
        await clearOfflineTableData(parsedContext.table_id);
        setSnapshotMeta(null);
        setPendingCount(0);
      }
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
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void fetchDeskContext();
      }
    }, 30000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [fetchDeskContext, tableToken]);

  useEffect(() => {
    void refreshOfflineState(activeTableId);
  }, [activeTableId, refreshOfflineState]);

  const handlePrepareSnapshot = useCallback(async () => {
    const client = supabase;
    if (!client || !tableToken) return;

    setSnapshotError(null);
    setIsPreparingSnapshot(true);

    const { data, error } = await client.rpc('get_offline_table_snapshot', {
      p_table_token: tableToken,
    });

    if (error || !data || typeof data !== 'object') {
      setIsPreparingSnapshot(false);
      const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
      const errMsg = error?.message?.toLowerCase() ?? '';
      const isNetworkErr =
        offlineNow ||
        errMsg.includes('failed to fetch') ||
        errMsg.includes('networkerror') ||
        errMsg.includes('network request failed');

      if (isNetworkErr) {
        setSnapshotError('No internet connection. Reconnect to download the offline snapshot.');
      } else {
        setSnapshotError('Server error: offline snapshot could not be prepared. Contact the Event Admin.');
      }
      return;
    }

    const parsed = data as {
      valid: boolean;
      event_id?: string;
      table_id?: string;
      table_name?: string;
      tickets?: Omit<OfflineTicket, 'event_id' | 'table_id'>[];
    };

    if (!parsed.valid || !parsed.table_id || !parsed.event_id) {
      setIsPreparingSnapshot(false);
      setSnapshotError('Offline snapshot is unavailable for this table right now.');
      return;
    }

    try {
      await saveOfflineSnapshot(
        parsed.table_id,
        parsed.event_id,
        parsed.table_name ?? context?.table_name ?? 'Table',
        parsed.tickets ?? []
      );
      await navigator.storage?.persist?.();
      await refreshOfflineState(parsed.table_id);
    } catch {
      setSnapshotError('Could not save offline snapshot to this device.');
    } finally {
      setIsPreparingSnapshot(false);
    }
  }, [context?.table_name, refreshOfflineState, tableToken]);

  const handleSyncPending = useCallback(async () => {
    const client = supabase;
    if (!client || !tableToken || !activeTableId || isSyncingRef.current) {
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    isSyncingRef.current = true;
    setIsSyncing(true);
    setSyncError(null);

    try {
      const queued = await offlineDb.pendingHandovers
        .where('table_id')
        .equals(activeTableId)
        .sortBy('queued_at');

      if (queued.length === 0) {
        await refreshOfflineState(activeTableId);
        return;
      }

      for (const item of queued) {
        const { data, error } = await client.rpc('claim_ticket', {
          p_table_token: item.table_token,
          p_ticket_token: item.ticket_token,
          p_code_6: item.code_6,
          p_client_event_id: item.client_event_id,
          p_collector_name: item.collector_name,
          p_out_of_wave: item.out_of_wave,
        });

        if (error || !data || typeof data !== 'object') {
          setSyncError(
            'Sync paused because the server could not be reached. Remaining handovers are still saved.'
          );
          break;
        }

        const response = data as {
          status: string;
          claimed_table_name?: string | null;
        };

        if (response.status === 'SUCCESS') {
          await offlineDb.pendingHandovers.delete(item.client_event_id);
        } else if (response.status === 'ALREADY_CLAIMED') {
          await client.rpc('log_offline_sync_conflict', {
            p_table_token: tableToken,
            p_ticket_token: item.ticket_token,
            p_code_6: item.code_6,
          });
          await offlineDb.pendingHandovers.delete(item.client_event_id);
          setSyncConflicts((prev) => [
            ...prev,
            {
              id: item.client_event_id,
              recipient_first_name: item.recipient_first_name,
              stub_number: item.stub_number,
              code_6: item.code_6,
              reason: response.claimed_table_name
                ? `Already claimed at ${response.claimed_table_name} while offline.`
                : 'Already claimed at another table while offline.',
            },
          ]);
        } else if (response.status === 'EVENT_NOT_ACTIVE') {
          setSyncError('Event is not active yet. Pending handovers remain queued.');
          break;
        } else {
          await offlineDb.pendingHandovers.delete(item.client_event_id);
          setSyncConflicts((prev) => [
            ...prev,
            {
              id: item.client_event_id,
              recipient_first_name: item.recipient_first_name,
              stub_number: item.stub_number,
              code_6: item.code_6,
              reason: `Could not sync (${response.status}). Please check with Event Admin.`,
            },
          ]);
        }
      }

      const remainingCount = await offlineDb.pendingHandovers
        .where('table_id')
        .equals(activeTableId)
        .count();

      setPendingCount(remainingCount);

      if (remainingCount === 0) {
        await clearOfflineTableData(activeTableId);
        setSnapshotMeta(null);
        await fetchDeskContext();
      }
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [activeTableId, fetchDeskContext, refreshOfflineState, tableToken]);

  useEffect(() => {
    if (isOnline && pendingCount > 0 && activeTableId && !isSyncingRef.current) {
      void handleSyncPending();
    }
  }, [activeTableId, handleSyncPending, isOnline, pendingCount]);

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
      if (!tableToken) return;

      setIsChecking(true);
      setLookupError(null);
      setClaimError(null);
      setCollectorError(null);
      setHandoverSuccess(null);
      setIsProxyCollection(false);
      setCollectorName('');
      setActiveOfflineTicket(null);

      if (isEffectivelyOffline) {
        if (!activeTableId || !snapshotMeta) {
          setIsChecking(false);
          setLookupError(
            'No offline snapshot prepared for this table. Connect to the internet and tap "Prepare Offline Snapshot".'
          );
          return;
        }

        try {
          let matched: OfflineTicket | undefined;
          if (target.ticketToken) {
            const tokenHash = await sha256Hex(target.ticketToken);
            matched = await offlineDb.tickets
              .where('[table_id+token_hash]')
              .equals([activeTableId, tokenHash])
              .first();
          } else if (target.code6) {
            const upperCode = target.code6.trim().toUpperCase();
            matched = await offlineDb.tickets
              .where('[table_id+code_6]')
              .equals([activeTableId, upperCode])
              .first();
          }

          setIsChecking(false);
          setActiveLookup(target);

          if (!matched) {
            setCheckResult({ status: 'NOT_FOUND' });
            return;
          }

          if (matched.status === 'claimed') {
            setCheckResult({
              status: 'ALREADY_CLAIMED',
              claimed_at: null,
              claimed_table_name:
                snapshotMeta.table_name || context?.table_name || 'This table (offline)',
            });
            return;
          }

          setActiveOfflineTicket(matched);
          setCheckResult({
            status: 'ELIGIBLE',
            recipient_first_name: matched.recipient_first_name,
            group_name: matched.group_name,
            family_size: matched.family_size,
            wave_start: matched.wave_start,
            wave_end: matched.wave_end,
            out_of_wave: isOutOfWaveNow(matched.wave_start, matched.wave_end),
            stub_number: matched.stub_number,
            code_6: matched.code_6,
          });
        } catch {
          setIsChecking(false);
          setLookupError('Could not read offline coupon data on this device.');
        }
        return;
      }

      const client = supabase;
      if (!client) {
        setIsChecking(false);
        return;
      }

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
    [
      activeTableId,
      context?.table_name,
      isEffectivelyOffline,
      snapshotMeta,
      tableToken,
    ]
  );

  const shouldRunScanner =
    scanMode === 'qr' &&
    isScannerOpen &&
    !isLoadingContext &&
    Boolean(tableToken) &&
    isSupabaseConfigured &&
    Boolean(context?.valid) &&
    !handoverSuccess &&
    !checkResult;

  useEffect(() => {
    if (!shouldRunScanner) {
      void stopScanner();
      return;
    }

    let isCancelled = false;
    setScannerError(null);

    const startScanner = async () => {
      try {
        const waitStartedAt = performance.now();
        while (!isCancelled && !document.getElementById(QR_READER_ELEMENT_ID)) {
          if (performance.now() - waitStartedAt > 600) {
            break;
          }
          await new Promise((resolve) => window.requestAnimationFrame(resolve));
        }

        if (isCancelled || !document.getElementById(QR_READER_ELEMENT_ID)) {
          return;
        }

        const scanner = new Html5Qrcode(QR_READER_ELEMENT_ID);
        html5QrRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 170, height: 170 },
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
            'Camera unavailable. Allow camera access or use the 6-character code.'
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
  }, [performTicketCheck, shouldRunScanner, stopScanner]);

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

  const codeBoxes = Array.from({ length: 6 }, (_, i) => manualCode[i] ?? '');

  const updateCodeBoxes = (nextBoxes: string[]) => {
    setManualCode(nextBoxes.join('').slice(0, 6));
    setLookupError(null);
  };

  const handleCodeBoxChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleaned) {
      const next = [...codeBoxes];
      next[index] = '';
      updateCodeBoxes(next);
      return;
    }

    if (cleaned.length > 1) {
      const next = [...codeBoxes];
      const startIndex = cleaned.length >= 6 ? 0 : index;
      for (let offset = 0; offset < cleaned.length && startIndex + offset < 6; offset++) {
        next[startIndex + offset] = cleaned[offset];
      }
      updateCodeBoxes(next);
      const focusIdx = Math.min(5, startIndex + cleaned.length);
      codeInputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...codeBoxes];
    next[index] = cleaned;
    updateCodeBoxes(next);
    if (index < 5) {
      codeInputRefs.current[index + 1]?.focus();
    }
  };

  const handleCodeBoxKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Backspace') {
      if (codeBoxes[index]) {
        e.preventDefault();
        const next = [...codeBoxes];
        next[index] = '';
        updateCodeBoxes(next);
      } else if (index > 0) {
        e.preventDefault();
        const next = [...codeBoxes];
        next[index - 1] = '';
        updateCodeBoxes(next);
        codeInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      codeInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      codeInputRefs.current[index + 1]?.focus();
    }
  };

  const handleCodeBoxPaste = (
    index: number,
    e: React.ClipboardEvent<HTMLInputElement>
  ) => {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData('text')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    if (!pasted) return;

    const next = [...codeBoxes];
    const startIndex = pasted.length === 6 ? 0 : index;
    for (let offset = 0; offset < pasted.length && startIndex + offset < 6; offset++) {
      next[startIndex + offset] = pasted[offset];
    }
    updateCodeBoxes(next);
    const focusIdx = Math.min(5, startIndex + pasted.length - (pasted.length === 6 ? 1 : 0));
    codeInputRefs.current[focusIdx]?.focus();
  };

  const handleConfirmHandover = async () => {
    if (!tableToken || !activeLookup || checkResult?.status !== 'ELIGIBLE') {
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

    if (isEffectivelyOffline) {
      if (!activeTableId || !activeOfflineTicket) {
        setIsClaiming(false);
        setClaimError('Offline ticket record not found. Please scan again.');
        return;
      }

      try {
        const clientEventId = crypto.randomUUID();
        const queuedAt = new Date().toISOString();
        const pendingItem: PendingHandover = {
          client_event_id: clientEventId,
          table_token: tableToken,
          table_id: activeTableId,
          ticket_token: activeLookup.ticketToken,
          code_6: activeLookup.code6 ?? checkResult.code_6,
          collector_name: isProxyCollection ? trimmedCollector : null,
          out_of_wave: checkResult.out_of_wave,
          queued_at: queuedAt,
          recipient_first_name: checkResult.recipient_first_name,
          stub_number: checkResult.stub_number,
        };

        await offlineDb.transaction(
          'rw',
          offlineDb.tickets,
          offlineDb.pendingHandovers,
          async () => {
            await offlineDb.tickets.update(activeOfflineTicket.ticket_id, {
              status: 'claimed',
            });
            await offlineDb.pendingHandovers.add(pendingItem);
          }
        );

        await refreshOfflineState(activeTableId);
        setIsClaiming(false);
        setHandoverSuccess({
          handover_id: clientEventId,
          claimed_at: queuedAt,
          recipient_first_name: checkResult.recipient_first_name,
          group_name: checkResult.group_name,
          stub_number: checkResult.stub_number,
          code_6: checkResult.code_6,
          collector_name: isProxyCollection ? trimmedCollector : null,
          out_of_wave: checkResult.out_of_wave,
        });
        setCheckResult(null);
        setActiveOfflineTicket(null);
      } catch {
        setIsClaiming(false);
        setClaimError('Could not save offline handover. Please try again.');
      }
      return;
    }

    const client = supabase;
    if (!client) {
      setIsClaiming(false);
      return;
    }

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
    setActiveOfflineTicket(null);
    setManualCode('');
    setLookupError(null);
    setClaimError(null);
    setCollectorError(null);
    setIsProxyCollection(false);
    setCollectorName('');
    setIsScannerOpen(scanMode === 'qr');
  };

  if (isLoadingContext) {
    return (
      <div className="min-h-screen w-full min-w-0 overflow-x-hidden bg-[#F6F9F8] flex items-center justify-center p-4">
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading desk"
          className="w-full max-w-md space-y-3"
        >
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    );
  }

  if (!tableToken || !isSupabaseConfigured || !context?.valid) {
    return (
      <div className="min-h-screen w-full min-w-0 overflow-x-hidden bg-[#F6F9F8] flex flex-col items-center justify-center p-4">
        <div className="surface-elevated w-full max-w-md rounded-2xl p-6 sm:p-8 text-center">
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

  const handedOverCount = context.handed_over_count ?? 0;
  const totalAssignedCount = context.total_assigned_count ?? 0;
  const eventIsActive = context.event_status === 'active';

  return (
    <div className="min-h-screen w-full min-w-0 overflow-x-hidden bg-[#F6F9F8] text-slate-900 flex flex-col">
      {/* Frosted-Glass Sticky Top Bar */}
      <header className="sticky top-0 z-20 w-full backdrop-blur-md bg-white/80 border-b border-emerald-900/5">
        <div className="w-full max-w-xl mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/icon.svg"
              alt="GILIRAN"
              className="w-8 h-8 shrink-0 rounded-lg shadow-sm"
            />
            <span className="font-bold text-sm sm:text-base text-slate-900 truncate">
              {context.table_name ?? 'Table'}
            </span>
          </div>

          <div className="shrink-0 flex items-center gap-1.5">
            <div
              data-tour="desk-counters"
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-950/[0.04] border border-emerald-900/10 px-2.5 py-1 text-xs font-semibold text-slate-700 whitespace-nowrap"
            >
              {typeof context.remaining_stock === 'number' && (
                <>
                  <span className="text-slate-500">Stock</span>
                  <AnimatedNumber
                    value={context.remaining_stock}
                    className="font-mono font-bold text-[#0F766E]"
                  />
                  <span className="text-slate-300">|</span>
                </>
              )}
              <span className="text-slate-500">Handed</span>
              <span className="font-mono font-bold text-slate-900">
                <AnimatedNumber value={handedOverCount} />/{totalAssignedCount}
              </span>
            </div>
            <QuickGuideButton role="desk" compact />
          </div>
        </div>
      </header>

      <main className="flex-1 w-full min-w-0 max-w-xl mx-auto px-3 sm:px-4 py-3 sm:py-5 space-y-4">
        {/* Offline & Pending Sync Banner */}
        {(pendingCount > 0 || isEffectivelyOffline) && (
          <div className="rounded-2xl bg-[#FEF3C7] border-2 border-[#D97706] p-4 shadow-sm space-y-3">
            <div className="flex items-start gap-3">
              <WifiOff className="w-6 h-6 text-[#D97706] shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-base font-bold text-amber-950">
                  OFFLINE — {pendingCount} pending sync
                </p>
                <p className="text-sm text-amber-900 mt-0.5">
                  {!isOnline
                    ? 'Device is offline. Handovers are saved locally and will sync when internet returns.'
                    : isOfflineMode
                      ? 'Offline Mode is ON. Handovers are saved locally until you turn it off or sync.'
                      : 'Saved offline handovers are waiting to sync with the server.'}
                </p>
              </div>
            </div>

            {syncError && (
              <p className="text-sm font-semibold text-[#991B1B] bg-[#FEE2E2] border border-[#DC2626] rounded-xl px-3 py-2">
                {syncError}
              </p>
            )}

            <motion.button
              type="button"
              disabled={!isOnline || isSyncing || pendingCount === 0}
              onClick={() => void handleSyncPending()}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              className="btn-tactile w-full min-h-[56px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-base px-5 py-3 flex items-center justify-center gap-2 transition-colors"
            >
              {isSyncing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Syncing {pendingCount} handover{pendingCount === 1 ? '' : 's'}...
                </>
              ) : (
                <>
                  <RefreshCw className="w-5 h-5" />
                  Sync Now
                </>
              )}
            </motion.button>
          </div>
        )}

        {/* Offline Sync Conflict Warning */}
        {syncConflicts.length > 0 && (
          <div className="rounded-2xl bg-[#FEE2E2] border-2 border-[#DC2626] p-4 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-[#DC2626] shrink-0 mt-0.5" />
                <div>
                  <p className="text-base font-bold text-[#991B1B]">
                    Offline Sync Conflict ({syncConflicts.length})
                  </p>
                  <p className="text-sm text-[#7F1D1D] mt-0.5">
                    These coupons were already claimed elsewhere while this device was offline. The Event Admin has been notified.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSyncConflicts([])}
                aria-label="Dismiss conflict warning"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-[#991B1B] hover:bg-red-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <ul className="space-y-1.5">
              {syncConflicts.map((conflict) => (
                <li
                  key={conflict.id}
                  className="rounded-xl bg-white border border-[#DC2626]/40 px-3 py-2 text-sm text-slate-900"
                >
                  <span className="font-bold">{conflict.recipient_first_name}</span>{' '}
                  <span className="font-mono text-xs text-slate-600">
                    (Stub #{conflict.stub_number}
                    {conflict.code_6 ? ` · ${conflict.code_6}` : ''})
                  </span>
                  <span className="block text-[#991B1B] font-medium mt-0.5">
                    {conflict.reason}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {contextError && !isEffectivelyOffline && (
          <div className="animate-pop-in rounded-xl bg-[#FEF3C7] border border-[#D97706] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
              <p className="text-sm font-medium text-amber-950">{contextError}</p>
            </div>
            <button
              type="button"
              onClick={() => void fetchDeskContext()}
              className="btn-tactile shrink-0 min-h-11 rounded-lg bg-white border border-[#D97706] px-3 text-xs font-bold text-amber-950 hover:bg-amber-50 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        {!eventIsActive && (
          <div className="rounded-xl bg-[#FEF3C7] border-2 border-[#D97706] p-3.5 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-amber-950">
                Event is currently {context.event_status ?? 'not active'}
              </p>
              <p className="text-xs sm:text-sm text-amber-900 mt-0.5">
                Handovers can only be recorded when the Event Admin sets the event to Active.
              </p>
            </div>
          </div>
        )}

        <AnimatePresence mode="wait">
          {/* Handover Complete Card (GREEN) */}
          {handoverSuccess ? (
            <motion.section
              key="handover-success"
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{
                opacity: 1,
                scale: 1,
                y: 0,
                boxShadow: [
                  '0 0 0 0 rgba(22, 163, 74, 0.35), 0 16px 36px -10px rgba(15, 92, 77, 0.15)',
                  '0 0 0 10px rgba(22, 163, 74, 0), 0 16px 36px -10px rgba(15, 92, 77, 0.15)',
                  '0 0 0 0 rgba(22, 163, 74, 0), 0 16px 36px -10px rgba(15, 92, 77, 0.12)',
                ],
              }}
              exit={{ opacity: 0, scale: 0.96, y: -8, transition: { duration: 0.15 } }}
              transition={{
                ...SPRING_CARD_TRANSITION,
                boxShadow: { duration: 1.5, repeat: 1, ease: 'easeOut' },
              }}
              className="rounded-2xl bg-[#ECFDF5] border-2 border-[#16A34A] p-4 sm:p-6 space-y-4"
            >
              <div className="py-1 flex flex-col items-center text-center">
                <AnimatedEmeraldCheckmark />
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-600/10 border border-emerald-600/20 px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-[#15803D]">
                  Stub Torn &amp; Recorded
                </span>
                <h1 className="mt-1.5 text-2xl font-bold text-[#14532D] tracking-tight">
                  Hand-Over Confirmed
                </h1>
              </div>

              <div className="surface-elevated rounded-xl p-3.5 sm:p-4 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm text-slate-600">Recipient</span>
                  <span className="text-xl font-bold text-slate-900 text-right truncate">
                    {handoverSuccess.recipient_first_name}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="text-slate-600">Group</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {handoverSuccess.group_name}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="text-slate-600">Stub &amp; Code</span>
                  <span className="font-mono font-bold text-slate-900">
                    #{handoverSuccess.stub_number} · {handoverSuccess.code_6}
                  </span>
                </div>
                {handoverSuccess.collector_name && (
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="text-slate-600">Collected by</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {handoverSuccess.collector_name}
                    </span>
                  </div>
                )}
                {handoverSuccess.claimed_at && (
                  <div className="flex items-baseline justify-between gap-2 text-xs pt-2 border-t border-slate-100">
                    <span className="text-slate-500">Confirmed at</span>
                    <span className="font-mono text-slate-700">
                      {formatClaimTimestamp(handoverSuccess.claimed_at)}
                    </span>
                  </div>
                )}
              </div>

              <motion.button
                type="button"
                onClick={handleResetToScanner}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                className="btn-tactile w-full min-h-12 h-14 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-base px-5 flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <QrCode className="w-5 h-5" />
                Scan Next Coupon
              </motion.button>
            </motion.section>
          ) : checkResult ? (
            /* Traffic-Light Result Cards */
            <motion.section
              key={`result-${checkResult.status}`}
              aria-live="polite"
              exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
              className="space-y-4"
            >
              {checkResult.status === 'ELIGIBLE' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={SPRING_CARD_TRANSITION}
                  className="rounded-2xl bg-[#DCFCE7] border-2 border-[#16A34A] p-4 sm:p-6 shadow-sm space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <AnimatedEmeraldCheckmark size="sm" />
                    <div className="flex-1 min-w-0">
                      <h1 className="text-xl sm:text-2xl font-bold text-[#14532D] leading-tight">
                        ELIGIBLE — READY TO SERVE
                      </h1>
                      {checkResult.out_of_wave && (
                        <div className="mt-1.5">
                          <StatusBadge variant="warning" label="Out-of-Wave" />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-white border border-[#16A34A]/30 p-3.5 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm text-slate-600">Recipient</span>
                      <span className="text-2xl font-bold text-slate-900 text-right truncate">
                        {checkResult.recipient_first_name}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="text-slate-600">Group</span>
                      <span className="font-semibold text-slate-900 text-right">
                        {checkResult.group_name} · Family of {checkResult.family_size}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 text-sm pt-2 border-t border-slate-100">
                      <span className="text-slate-600">Coupon Stub</span>
                      <span className="font-mono font-bold text-slate-800">
                        #{checkResult.stub_number} · {checkResult.code_6}
                      </span>
                    </div>
                  </div>

                  {/* Compact Collected by Representative Toggle */}
                  <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2 space-y-2.5">
                    <label className="flex items-center justify-between gap-3 cursor-pointer min-h-11">
                      <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <UserCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
                        Collected by Representative
                      </span>
                      <input
                        type="checkbox"
                        checked={isProxyCollection}
                        onChange={(e) => {
                          setIsProxyCollection(e.target.checked);
                          setCollectorError(null);
                        }}
                        className="w-5 h-5 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                      />
                    </label>

                    {isProxyCollection && (
                      <div className="pb-1.5">
                        <input
                          id="collector-name-input"
                          type="text"
                          value={collectorName}
                          onChange={(e) => {
                            setCollectorName(e.target.value);
                            setCollectorError(null);
                          }}
                          placeholder="Representative / delivery person name"
                          aria-label="Representative or delivery person name"
                          className="w-full h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                        />
                        {collectorError && (
                          <p className="text-xs font-semibold text-[#DC2626] mt-1">
                            {collectorError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {claimError && (
                    <div className="animate-pop-in rounded-xl bg-[#FEE2E2] border border-[#DC2626] p-3 flex items-center justify-between gap-3 text-sm font-semibold text-[#991B1B]">
                      <span>{claimError}</span>
                      <button
                        type="button"
                        disabled={isClaiming}
                        onClick={() => void handleConfirmHandover()}
                        className="btn-tactile shrink-0 min-h-11 rounded-lg bg-white border border-[#DC2626] px-3 text-xs font-bold text-[#991B1B] hover:bg-red-50 inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry
                      </button>
                    </div>
                  )}

                  {isClaiming && (
                    <motion.div
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="space-y-2"
                    >
                      <SkeletonCard className="border-[#16A34A]/30" />
                    </motion.div>
                  )}

                  <div className="space-y-2">
                    <motion.button
                      type="button"
                      disabled={isClaiming}
                      onClick={() => void handleConfirmHandover()}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      className="btn-tactile w-full h-14 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-semibold text-base px-5 flex items-center justify-center gap-2 shadow-sm transition-colors"
                    >
                      {isClaiming ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          Recording Handover...
                        </>
                      ) : (
                        'CONFIRM HANDOVER & TEAR STUB'
                      )}
                    </motion.button>

                    <button
                      type="button"
                      disabled={isClaiming}
                      onClick={handleResetToScanner}
                      className="btn-tactile w-full h-11 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm px-4"
                    >
                      Cancel &amp; Scan Next
                    </button>
                  </div>
                </motion.div>
              )}

              {checkResult.status === 'ALREADY_CLAIMED' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97, x: 0 }}
                  animate={{ opacity: 1, scale: 1, x: [0, -8, 8, -5, 5, 0] }}
                  transition={SHAKE_CARD_TRANSITION}
                  className="rounded-2xl bg-gradient-to-b from-amber-50 to-red-50 border-2 border-[#DC2626] p-4 sm:p-6 shadow-md space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-full bg-red-100 border border-[#DC2626]/30 flex items-center justify-center shrink-0">
                      <XCircle className="w-7 h-7 text-[#DC2626]" />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <StatusBadge variant="danger" pulse label="Duplicate / Already Claimed" />
                      <h1 className="text-xl sm:text-2xl font-bold text-[#991B1B] leading-tight">
                        Already Claimed
                      </h1>
                      <p className="text-sm sm:text-base text-[#7F1D1D]">
                        Do not hand over a package. This coupon has already been redeemed.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-white border border-[#DC2626]/30 p-3.5 space-y-2.5 text-sm shadow-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-slate-600">Claimed At</span>
                      <span className="font-mono font-bold text-slate-900 text-right">
                        {formatClaimTimestamp(checkResult.claimed_at)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-slate-600">Claimed Table</span>
                      <span className="font-bold text-[#991B1B] text-right">
                        {checkResult.claimed_table_name ?? 'Unknown table'}
                      </span>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    onClick={handleResetToScanner}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    className="btn-tactile w-full min-h-12 h-14 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-base px-5"
                  >
                    Scan Next Coupon
                  </motion.button>
                </motion.div>
              )}

              {checkResult.status === 'REVOKED' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97, x: 0 }}
                  animate={{ opacity: 1, scale: 1, x: [0, -8, 8, -5, 5, 0] }}
                  transition={SHAKE_CARD_TRANSITION}
                  className="rounded-2xl bg-[#FEE2E2] border-2 border-[#DC2626] p-4 sm:p-6 shadow-sm space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <Ban className="w-10 h-10 text-[#DC2626] shrink-0" />
                    <div className="min-w-0 space-y-1.5">
                      <StatusBadge variant="danger" pulse label="Revoked Coupon" />
                      <h1 className="text-xl sm:text-2xl font-bold text-[#991B1B] leading-tight">
                        REVOKED COUPON
                      </h1>
                      <p className="text-sm sm:text-base font-semibold text-[#7F1D1D]">
                        Revoked — Refer to Admin
                      </p>
                      <p className="text-sm text-[#7F1D1D]">
                        This coupon has been cancelled or replaced. Ask the recipient to check with the Event Admin.
                      </p>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    onClick={handleResetToScanner}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    className="btn-tactile w-full h-14 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-base px-5"
                  >
                    Scan Next Coupon
                  </motion.button>
                </motion.div>
              )}

              {checkResult.status === 'WRONG_TABLE' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={SPRING_CARD_TRANSITION}
                  className="rounded-2xl bg-[#FEF3C7] border-2 border-[#D97706] p-4 sm:p-6 shadow-sm space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-10 h-10 text-[#D97706] shrink-0" />
                    <div className="min-w-0">
                      <h1 className="text-xl sm:text-2xl font-bold text-amber-950 leading-tight">
                        WRONG TABLE
                      </h1>
                      <p className="text-sm sm:text-base text-amber-900 mt-1">
                        This coupon belongs to a different service table.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-white border border-[#D97706]/40 p-3.5 space-y-1">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Direct recipient to
                    </p>
                    <p className="text-2xl font-bold text-slate-900">
                      {checkResult.assigned_table_name}
                    </p>
                    {checkResult.group_name && (
                      <p className="text-sm text-slate-700">
                        Group: <span className="font-semibold">{checkResult.group_name}</span>
                      </p>
                    )}
                  </div>

                  <motion.button
                    type="button"
                    onClick={handleResetToScanner}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    className="btn-tactile w-full h-14 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-base px-5"
                  >
                    Scan Next Coupon
                  </motion.button>
                </motion.div>
              )}

              {checkResult.status === 'OUT_OF_STOCK' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97, x: 0 }}
                  animate={{ opacity: 1, scale: 1, x: [0, -8, 8, -5, 5, 0] }}
                  transition={SHAKE_CARD_TRANSITION}
                  className="rounded-2xl bg-[#FEE2E2] border-2 border-[#DC2626] p-4 sm:p-6 shadow-sm space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <PackageX className="w-10 h-10 text-[#DC2626] shrink-0" />
                    <div className="min-w-0 space-y-1.5">
                      <StatusBadge variant="danger" pulse label="Stock Depleted" />
                      <h1 className="text-xl sm:text-2xl font-bold text-[#991B1B] leading-tight">
                        OUT OF STOCK
                      </h1>
                      <p className="text-sm sm:text-base text-[#7F1D1D]">
                        No packages remain in event stock. Please refer to the Event Admin before proceeding.
                      </p>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    onClick={handleResetToScanner}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    className="btn-tactile w-full h-14 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-base px-5"
                  >
                    Scan Next Coupon
                  </motion.button>
                </motion.div>
              )}

              {checkResult.status === 'NOT_FOUND' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97, x: 0 }}
                  animate={{ opacity: 1, scale: 1, x: [0, -8, 8, -5, 5, 0] }}
                  transition={SHAKE_CARD_TRANSITION}
                  className="rounded-2xl bg-[#FEE2E2] border-2 border-[#DC2626] p-4 sm:p-6 shadow-sm space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <SearchX className="w-10 h-10 text-[#DC2626] shrink-0" />
                    <div className="min-w-0 space-y-1.5">
                      <StatusBadge variant="danger" pulse label="Not Found" />
                      <h1 className="text-xl sm:text-2xl font-bold text-[#991B1B] leading-tight">
                        COUPON NOT FOUND
                      </h1>
                      <p className="text-sm sm:text-base text-[#7F1D1D]">
                        No coupon matches that QR code or 6-character code for this event.
                      </p>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    onClick={handleResetToScanner}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    className="btn-tactile w-full h-14 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-base px-5"
                  >
                    Scan Next Coupon
                  </motion.button>
                </motion.div>
              )}

              {checkResult.status === 'EVENT_NOT_ACTIVE' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={SPRING_CARD_TRANSITION}
                  className="rounded-2xl bg-[#FEF3C7] border-2 border-[#D97706] p-4 sm:p-6 shadow-sm space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-10 h-10 text-[#D97706] shrink-0" />
                    <div className="min-w-0">
                      <h1 className="text-xl sm:text-2xl font-bold text-amber-950 leading-tight">
                        EVENT NOT ACTIVE
                      </h1>
                      <p className="text-sm sm:text-base text-amber-900 mt-1">
                        This event is currently <span className="font-semibold">{checkResult.event_status ?? 'inactive'}</span>. Handovers are paused until the Event Admin activates it.
                      </p>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    onClick={handleResetToScanner}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    className="btn-tactile w-full h-14 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-base px-5"
                  >
                    Scan Next Coupon
                  </motion.button>
                </motion.div>
              )}

              {checkResult.status === 'RATE_LIMITED' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97, x: 0 }}
                  animate={{ opacity: 1, scale: 1, x: [0, -8, 8, -5, 5, 0] }}
                  transition={SHAKE_CARD_TRANSITION}
                  className="rounded-2xl bg-[#FEF3C7] border-2 border-[#D97706] p-4 sm:p-6 shadow-sm space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <Clock className="w-10 h-10 text-[#D97706] shrink-0" />
                    <div className="min-w-0 space-y-1.5">
                      <StatusBadge variant="warning" pulse label="Temporarily Locked" />
                      <h1 className="text-xl sm:text-2xl font-bold text-amber-950 leading-tight">
                        TOO MANY INVALID CODES
                      </h1>
                      <p className="text-sm sm:text-base text-amber-900">
                        Manual code lookup is temporarily paused for this desk to prevent code guessing.
                        {rateLimitCountdown > 0
                          ? ` Wait ${rateLimitCountdown}s, or scan the printed QR code.`
                          : ' You can try again now.'}
                      </p>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    onClick={handleResetToScanner}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    className="btn-tactile w-full h-14 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-base px-5"
                  >
                    {rateLimitCountdown > 0
                      ? `Back to Scanner (${rateLimitCountdown}s)`
                      : 'Back to Scanner'}
                  </motion.button>
                </motion.div>
              )}
            </motion.section>
          ) : (
            /* Primary Scanner & Manual Code Entry */
            <motion.section
              key="scanner-section"
              data-tour="desk-scanner"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
              transition={{ duration: 0.2 }}
              className="surface-elevated rounded-2xl p-3.5 sm:p-5 space-y-3.5"
            >
              {/* Compact Handed Over Summary Progress */}
              <AnimatedProgressBar
                value={handedOverCount}
                max={totalAssignedCount}
                label="Handed Over"
                colorClass="bg-[#0F766E]"
              />

              {/* Segmented Toggle */}
              <div
                role="tablist"
                aria-label="Coupon lookup mode"
                data-tour="desk-mode"
                className="grid grid-cols-2 gap-1 rounded-xl bg-emerald-950/[0.04] border border-emerald-900/5 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={scanMode === 'qr'}
                  onClick={() => {
                    setScanMode('qr');
                    setScannerError(null);
                    setLookupError(null);
                    setIsScannerOpen(true);
                  }}
                  className={`btn-tactile min-h-11 rounded-lg px-3 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    scanMode === 'qr'
                      ? 'bg-white text-[#0F766E] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  Scan QR
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={scanMode === 'code'}
                  onClick={() => {
                    setScanMode('code');
                    setIsScannerOpen(false);
                    setScannerError(null);
                    setLookupError(null);
                    window.requestAnimationFrame(() => {
                      const firstEmpty = Math.min(5, manualCode.length);
                      codeInputRefs.current[firstEmpty]?.focus();
                    });
                  }}
                  className={`btn-tactile min-h-11 rounded-lg px-3 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    scanMode === 'code'
                      ? 'bg-white text-[#0F766E] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Type 6-Char Code
                </button>
              </div>

              <AnimatePresence mode="wait">
                {scanMode === 'qr' ? (
                  <motion.div
                    key="mode-qr"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-3"
                  >
                    {/* Compact Responsive Square Viewfinder */}
                    <div className="w-full max-w-[230px] aspect-square mx-auto rounded-2xl overflow-hidden border-2 border-[#0F766E]/80 bg-slate-950 relative flex items-center justify-center shadow-inner">
                      {isScannerOpen ? (
                        <>
                          <div
                            id={QR_READER_ELEMENT_ID}
                            className="w-full h-full [&_video]:w-full [&_video]:h-full [&_video]:object-cover"
                          />
                          <QRScanOverlay />
                        </>
                      ) : (
                        <div className="p-4 text-center space-y-2">
                          <Camera className="w-8 h-8 text-slate-400 mx-auto" />
                          <motion.button
                            type="button"
                            disabled={isChecking}
                            onClick={() => {
                              setScannerError(null);
                              setIsScannerOpen(true);
                            }}
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.97 }}
                            className="btn-tactile min-h-11 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold px-3 py-2"
                          >
                            Start Camera
                          </motion.button>
                        </div>
                      )}
                    </div>

                    {scannerError && (
                      <div className="animate-pop-in rounded-xl bg-[#FEF3C7] border border-[#D97706] px-3 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm text-amber-950">
                        <span>{scannerError}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setScannerError(null);
                            setIsScannerOpen(true);
                          }}
                          className="btn-tactile shrink-0 min-h-11 rounded-lg bg-white border border-[#D97706] px-3 text-xs font-bold text-amber-950 hover:bg-amber-50 inline-flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Retry
                        </button>
                      </div>
                    )}

                    {/* Quick 6-Char Input Right Underneath */}
                    <form onSubmit={handleManualCheck} className="flex items-center gap-2">
                      <input
                        id="manual-code-input"
                        type="text"
                        value={manualCode}
                        onChange={(e) => {
                          setManualCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
                          setLookupError(null);
                        }}
                        maxLength={6}
                        autoCapitalize="characters"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="6-CHAR CODE"
                        aria-label="6-character coupon code"
                        className="flex-1 min-w-0 min-h-12 h-12 rounded-xl border border-emerald-900/15 bg-white px-3 font-mono text-lg font-bold uppercase tracking-widest text-center text-slate-900 placeholder:text-slate-400 placeholder:text-xs placeholder:tracking-wider focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                      />
                      <motion.button
                        type="submit"
                        disabled={isChecking || manualCode.trim().length === 0}
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.97 }}
                        className="btn-tactile min-h-12 h-12 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-sm px-4 flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                      >
                        {isChecking ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          'Check'
                        )}
                      </motion.button>
                    </form>
                  </motion.div>
                ) : (
                  <motion.form
                    key="mode-code"
                    onSubmit={handleManualCheck}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-3.5 pt-1"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-500 px-0.5">
                        <span>Enter 6-character coupon code</span>
                        <span className="font-mono">{manualCode.length}/6</span>
                      </div>
                      <div
                        role="group"
                        aria-label="6-character coupon code"
                        className="grid grid-cols-6 gap-1.5 sm:gap-2.5"
                      >
                        {codeBoxes.map((char, index) => (
                          <motion.div
                            key={index}
                            animate={char ? { scale: [1, 1.07, 1] } : { scale: 1 }}
                            transition={{ duration: 0.16, ease: 'easeOut' }}
                          >
                            <input
                              ref={(el) => {
                                codeInputRefs.current[index] = el;
                              }}
                              id={index === 0 ? 'manual-code-input' : `manual-code-box-${index}`}
                              type="text"
                              inputMode="text"
                              value={char}
                              onChange={(e) => handleCodeBoxChange(index, e.target.value)}
                              onKeyDown={(e) => handleCodeBoxKeyDown(index, e)}
                              onPaste={(e) => handleCodeBoxPaste(index, e)}
                              onFocus={(e) => e.target.select()}
                              maxLength={6}
                              autoCapitalize="characters"
                              autoComplete="off"
                              spellCheck={false}
                              aria-label={`Code character ${index + 1} of 6`}
                              className={`w-full min-h-12 h-14 rounded-xl border-2 font-mono text-xl sm:text-2xl font-bold uppercase text-center transition-colors focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 ${
                                char
                                  ? 'border-[#0F766E] bg-emerald-50/50 text-slate-900'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-[#0F766E]'
                              }`}
                            />
                          </motion.div>
                        ))}
                      </div>
                    </div>

                    <motion.button
                      type="submit"
                      disabled={isChecking || manualCode.trim().length === 0}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      className="btn-tactile w-full min-h-12 h-14 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white font-semibold text-base px-5 flex items-center justify-center gap-2 transition-colors shadow-sm"
                    >
                      {isChecking ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          Verifying...
                        </>
                      ) : (
                        'Verify Code'
                      )}
                    </motion.button>
                  </motion.form>
                )}
              </AnimatePresence>

              {lookupError && (
                <div className="animate-pop-in rounded-xl bg-[#FEE2E2] border border-[#DC2626] p-3 flex items-center justify-between gap-3 text-sm font-semibold text-[#991B1B]">
                  <span>{lookupError}</span>
                  {(activeLookup || manualCode.trim().length > 0) && (
                    <button
                      type="button"
                      disabled={isChecking}
                      onClick={() => {
                        const target = activeLookup ?? {
                          ticketToken: null,
                          code6: manualCode.trim().toUpperCase(),
                        };
                        void performTicketCheck(target);
                      }}
                      className="btn-tactile shrink-0 min-h-11 rounded-lg bg-white border border-[#DC2626] px-3 text-xs font-bold text-[#991B1B] hover:bg-red-50 inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                  )}
                </div>
              )}

              <AnimatePresence>
                {isChecking && (
                  <motion.div
                    key="checking-skeleton"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-2.5 pt-1"
                    role="status"
                    aria-busy="true"
                    aria-label="Verifying coupon"
                  >
                    <div className="flex items-center justify-center gap-2 text-sm font-medium text-[#0F766E]">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Verifying coupon...
                    </div>
                    <SkeletonCard />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Offline Snapshot & Offline Mode Controls */}
        <section data-tour="desk-offline" className="surface-elevated rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CloudOff className="w-5 h-5 text-[#0F766E]" />
              <span className="text-sm sm:text-base font-bold text-slate-900">
                Offline Resilience
              </span>
            </div>

            {snapshotMeta && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] border border-[#16A34A] px-2.5 py-0.5 text-xs font-bold text-[#14532D]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                Ready: {snapshotMeta.ticket_count} tickets
              </span>
            )}
          </div>

          {snapshotError && (
            <div className="rounded-xl bg-[#FEE2E2] border border-[#DC2626] p-3 text-xs sm:text-sm font-semibold text-[#991B1B]">
              {snapshotError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <motion.button
              type="button"
              disabled={!isOnline || isPreparingSnapshot}
              onClick={() => void handlePrepareSnapshot()}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              className="btn-tactile w-full min-h-12 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 transition-colors"
            >
              {isPreparingSnapshot ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Preparing...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Prepare Offline Snapshot
                </>
              )}
            </motion.button>

            <motion.button
              type="button"
              role="switch"
              aria-checked={isOfflineMode}
              onClick={() => setIsOfflineMode((prev) => !prev)}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              className={`btn-tactile w-full min-h-12 rounded-xl border-2 font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 transition-colors ${
                isOfflineMode
                  ? 'bg-[#FEF3C7] border-[#D97706] text-amber-950'
                  : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
              }`}
            >
              <WifiOff className="w-4 h-4 shrink-0" />
              Offline Mode: {isOfflineMode ? 'ON' : 'OFF'}
            </motion.button>
          </div>
        </section>
      </main>
    </div>
  );
}
