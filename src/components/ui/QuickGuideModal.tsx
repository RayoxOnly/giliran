import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  HelpCircle,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  Scissors,
  Share2,
  UserCheck,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';

export type GuideRole = 'admin' | 'desk';

interface GuideStep {
  title: string;
  badge: string;
  description: string;
  tip: string;
  visual:
    | 'csv'
    | 'coupons'
    | 'desk_link'
    | 'reconcile'
    | 'scan'
    | 'colors'
    | 'proxy_stub'
    | 'offline';
}

const ADMIN_STEPS: GuideStep[] = [
  {
    title: '1. Import & Validate Recipients',
    badge: 'Setup',
    description:
      'Upload your recipient CSV in the Recipients tab. Click "Run Check" below to see how GILIRAN flags duplicates before coupons are issued.',
    tip: 'Only keep minimal fields you already hold (name, group/RT). Never upload ID-card photos.',
    visual: 'csv',
  },
  {
    title: '2. Print QR Coupons + Tear-Off Stubs',
    badge: 'Plan',
    description:
      'Generate unique QR + 6-character coupons in the Coupons tab. Try clicking "Tear Stub" below to preview the physical audit backstop.',
    tip: 'Recipients do not need a smartphone—just hand them the printed slip.',
    visual: 'coupons',
  },
  {
    title: '3. Share or Rotate Desk Links',
    badge: 'Operate',
    description:
      'Volunteers open their table’s unique link on their own phone—no account needed. Try rotating the link below if a phone is lost.',
    tip: 'Revoking a desk link immediately blocks that old URL without affecting other tables.',
    visual: 'desk_link',
  },
  {
    title: '4. Three-Way Reconciliation',
    badge: 'Audit',
    description:
      'Enter counted torn stubs and remaining stock. Try adjusting the stub count below from 84 to 85 to clear the variance.',
    tip: 'Close the event with Anonymize mode when done to protect recipient privacy.',
    visual: 'reconcile',
  },
];

const DESK_STEPS: GuideStep[] = [
  {
    title: '1. Scan QR or Type 6-Char Code',
    badge: 'Verify',
    description:
      'Use your camera to scan the QR code, or toggle to 6-character manual entry if lighting is dim. Try switching modes below.',
    tip: 'Scanning only reads status—stock never drops until you tap "Handed Over".',
    visual: 'scan',
  },
  {
    title: '2. Read Color + Text Label',
    badge: '1-Second Decision',
    description:
      'Tap Green, Red, or Yellow below to preview the exact screen and rule for each result.',
    tip: 'Never hand over a package on RED (already claimed/revoked) or YELLOW (wrong table).',
    visual: 'colors',
  },
  {
    title: '3. Log Representative & Tear Stub',
    badge: 'Handover',
    description:
      'Toggle Representative Pick-up when someone collects for a recipient, then tap "Confirm Handover" below to lock the coupon and tear the stub.',
    tip: 'Drop every torn stub into your table box for end-of-event reconciliation.',
    visual: 'proxy_stub',
  },
  {
    title: '4. Offline Snapshot & Sync',
    badge: 'Offline Backup',
    description:
      'Tap "Prepare Offline Snapshot" before queues start. Try the mini offline-to-online sync simulator below.',
    tip: 'Even if a phone battery dies, the physical torn stub remains audit evidence.',
    visual: 'offline',
  },
];

function InteractiveStepVisual({ kind }: { kind: GuideStep['visual'] }) {
  // Interactive mini-states for each step
  const [csvChecked, setCsvChecked] = useState(false);
  const [stubTorn, setStubTorn] = useState(false);
  const [linkVersion, setLinkVersion] = useState(1);
  const [stubCount, setStubCount] = useState(84);
  const [scanTab, setScanTab] = useState<'qr' | 'code'>('qr');
  const [colorPreview, setColorPreview] = useState<'green' | 'red' | 'yellow'>('green');
  const [isProxy, setIsProxy] = useState(true);
  const [handedDemo, setHandedDemo] = useState(false);
  const [offlineStep, setOfflineStep] = useState<'online' | 'queued' | 'synced'>('online');

  switch (kind) {
    case 'csv':
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-[#F6F9F8] p-3.5 text-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
              <FileSpreadsheet className="h-4 w-4 text-[#0F766E]" />
              recipients.csv (2 rows)
            </span>
            <button
              type="button"
              onClick={() => setCsvChecked((v) => !v)}
              className="rounded-lg bg-[#0F766E] px-2.5 py-1 text-[11px] font-bold text-white shadow-sm hover:bg-[#0B4F43]"
            >
              {csvChecked ? 'Reset' : 'Run Check'}
            </button>
          </div>
          <div className="space-y-1.5 font-mono text-[11px]">
            <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-slate-700">
              <span>Ahmad • RT 05</span>
              <span className="font-bold text-emerald-700">
                {csvChecked ? '✓ Valid' : 'Pending'}
              </span>
            </div>
            <div
              className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors ${
                csvChecked ? 'bg-amber-50 text-amber-900 border border-amber-300' : 'bg-white text-slate-700'
              }`}
            >
              <span>Umar Susanto • RT 04</span>
              <span className="font-bold">
                {csvChecked ? '! Duplicate flagged' : 'Pending'}
              </span>
            </div>
          </div>
        </div>
      );

    case 'coupons':
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-[#F6F9F8] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 rounded-xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 flex-1">
              <QrCode className="h-6 w-6 text-[#0F766E] shrink-0" />
              <div>
                <div className="font-mono text-sm font-bold tracking-widest text-slate-900">JVA9NG</div>
                <div className="text-[11px] text-slate-500">Wave 1 • Table 1</div>
              </div>
            </div>
            <motion.div
              animate={stubTorn ? { x: 8, rotate: 4, opacity: 0.75 } : { x: 0, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 380, damping: 22 }}
              className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 px-2.5 py-2 text-center"
            >
              <div className="text-[11px] font-bold text-amber-900">Stub #006</div>
              <div className="text-[10px] text-amber-800">{stubTorn ? 'Boxed ✓' : 'Attached'}</div>
            </motion.div>
          </div>
          <button
            type="button"
            onClick={() => setStubTorn((v) => !v)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50"
          >
            <Scissors className="h-3.5 w-3.5" />
            {stubTorn ? 'Re-attach Sample Stub' : 'Try Tearing Physical Stub'}
          </button>
        </div>
      );

    case 'desk_link':
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-[#F6F9F8] p-3.5 text-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
              <Share2 className="h-4 w-4 text-[#0F766E]" />
              Table 1 Link (v{linkVersion})
            </span>
            <button
              type="button"
              onClick={() => setLinkVersion((v) => v + 1)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B4F43]"
            >
              <RefreshCw className="h-3 w-3" />
              Rotate Link
            </button>
          </div>
          <div className="truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-700">
            /desk?t=table1_token_v{linkVersion}_a9f2
          </div>
          {linkVersion > 1 && (
            <div className="text-[11px] font-semibold text-amber-800">
              Previous link (v{linkVersion - 1}) is now revoked automatically.
            </div>
          )}
        </div>
      );

    case 'reconcile': {
      const variance = stubCount - 85;
      const balanced = variance === 0;
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-[#F6F9F8] p-3.5 space-y-2.5">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-white p-2 shadow-sm">
              <div className="text-[10px] font-semibold text-slate-500">Digital</div>
              <div className="font-mono text-lg font-bold text-slate-900">85</div>
            </div>
            <div className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-[#0F766E]/30">
              <div className="text-[10px] font-semibold text-[#0F766E]">Stubs (Tap ±)</div>
              <div className="mt-0.5 flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStubCount((c) => Math.max(80, c - 1))}
                  className="rounded bg-slate-100 p-0.5 hover:bg-slate-200"
                  aria-label="Decrease stub count"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono text-base font-bold text-slate-900">{stubCount}</span>
                <button
                  type="button"
                  onClick={() => setStubCount((c) => Math.min(90, c + 1))}
                  className="rounded bg-slate-100 p-0.5 hover:bg-slate-200"
                  aria-label="Increase stub count"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="rounded-lg bg-white p-2 shadow-sm">
              <div className="text-[10px] font-semibold text-slate-500">Outbound</div>
              <div className="font-mono text-lg font-bold text-slate-900">85</div>
            </div>
          </div>
          <div
            className={`rounded-lg px-3 py-1.5 text-center text-xs font-bold transition-colors ${
              balanced
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-red-100 text-red-900'
            }`}
          >
            {balanced
              ? '✓ BALANCED (0 Variance) — Ready to Export'
              : `! VARIANCE DETECTED (${variance > 0 ? `+${variance}` : variance}) — Adjust Stubs to 85`}
          </div>
        </div>
      );
    }

    case 'scan':
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-[#F6F9F8] p-3.5 space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-200/70 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setScanTab('qr')}
              className={`rounded-md py-1.5 transition ${
                scanTab === 'qr' ? 'bg-white text-[#0F766E] shadow-sm' : 'text-slate-600'
              }`}
            >
              Scan QR
            </button>
            <button
              type="button"
              onClick={() => setScanTab('code')}
              className={`rounded-md py-1.5 transition ${
                scanTab === 'code' ? 'bg-white text-[#0F766E] shadow-sm' : 'text-slate-600'
              }`}
            >
              Type 6-Char Code
            </button>
          </div>
          {scanTab === 'qr' ? (
            <div className="flex items-center gap-3 rounded-xl bg-white p-3 text-xs">
              <QrCode className="h-8 w-8 text-[#0F766E] shrink-0" />
              <div>
                <div className="font-bold text-slate-900">Camera Scanner Active</div>
                <div className="text-slate-500">Fastest mode — point at printed coupon QR</div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-xl bg-white p-3 text-xs">
              <span className="font-semibold text-slate-600">Fallback code:</span>
              <span className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1 font-mono text-sm font-bold tracking-[0.2em] text-slate-900">
                K7M4P2
              </span>
            </div>
          )}
        </div>
      );

    case 'colors':
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-[#F6F9F8] p-3.5 space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setColorPreview('green')}
              className={`rounded-lg py-1.5 transition ${
                colorPreview === 'green' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              Green
            </button>
            <button
              type="button"
              onClick={() => setColorPreview('red')}
              className={`rounded-lg py-1.5 transition ${
                colorPreview === 'red' ? 'bg-red-600 text-white shadow-sm' : 'bg-red-50 text-red-800'
              }`}
            >
              Red
            </button>
            <button
              type="button"
              onClick={() => setColorPreview('yellow')}
              className={`rounded-lg py-1.5 transition ${
                colorPreview === 'yellow' ? 'bg-amber-600 text-white shadow-sm' : 'bg-amber-50 text-amber-900'
              }`}
            >
              Yellow
            </button>
          </div>
          {colorPreview === 'green' && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <span>GREEN — Allowed! Verify recipient name, tap Handed Over, tear stub.</span>
            </div>
          )}
          {colorPreview === 'red' && (
            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-900">
              <XCircle className="h-5 w-5 shrink-0 text-red-600" />
              <span>RED — Already Claimed or Revoked! Stop &amp; refer to Event Admin.</span>
            </div>
          )}
          {colorPreview === 'yellow' && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
              <span>YELLOW — Wrong Table! Politely direct recipient to the table shown.</span>
            </div>
          )}
        </div>
      );

    case 'proxy_stub':
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-[#F6F9F8] p-3.5 text-xs space-y-2.5">
          <label className="flex cursor-pointer items-center justify-between rounded-xl bg-white px-3 py-2 shadow-sm">
            <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
              <UserCheck className="h-4 w-4 text-[#0F766E]" />
              Collected by representative
            </span>
            <input
              type="checkbox"
              checked={isProxy}
              onChange={(e) => setIsProxy(e.target.checked)}
              className="h-4 w-4 accent-[#0F766E]"
            />
          </label>
          {isProxy && (
            <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 font-medium text-[#0B4F43]">
              Logged collector: <strong>Budi Santoso (Son)</strong>
            </div>
          )}
          <button
            type="button"
            onClick={() => setHandedDemo((v) => !v)}
            className={`w-full rounded-lg py-2 font-bold text-white transition ${
              handedDemo ? 'bg-emerald-600' : 'bg-[#0F766E] hover:bg-[#0B4F43]'
            }`}
          >
            {handedDemo ? '✓ Handed Over & Stub Torn (Tap to Reset)' : 'Tap to Confirm Handover'}
          </button>
        </div>
      );

    case 'offline':
      return (
        <div className="rounded-2xl border border-emerald-900/10 bg-[#F6F9F8] p-3.5 text-xs space-y-2.5">
          <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 shadow-sm">
            <span className="inline-flex items-center gap-2 font-bold text-slate-800">
              {offlineStep === 'queued' ? (
                <WifiOff className="h-4 w-4 text-amber-600" />
              ) : (
                <Wifi className="h-4 w-4 text-emerald-600" />
              )}
              {offlineStep === 'online' && 'Online — Snapshot Ready'}
              {offlineStep === 'queued' && 'Offline — 1 Handover Queued'}
              {offlineStep === 'synced' && 'Reconnected — Synced to Ledger ✓'}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              setOfflineStep((s) =>
                s === 'online' ? 'queued' : s === 'queued' ? 'synced' : 'online'
              )
            }
            className="w-full rounded-lg bg-[#0F766E] py-1.5 font-bold text-white hover:bg-[#0B4F43]"
          >
            {offlineStep === 'online' && '1. Simulate Wi-Fi Drop & Claim Offline'}
            {offlineStep === 'queued' && '2. Reconnect & Sync Queue'}
            {offlineStep === 'synced' && 'Reset Simulator'}
          </button>
        </div>
      );
  }
}

export function QuickGuideButton({
  role,
  compact = false,
}: {
  role: GuideRole;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  const steps = role === 'admin' ? ADMIN_STEPS : DESK_STEPS;
  const current = steps[stepIdx];

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'ArrowRight') setStepIdx((i) => Math.min(steps.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setStepIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, steps.length]);

  const handleOpen = () => {
    setStepIdx(0);
    setOpen(true);
  };

  const modalNode = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-guide-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-emerald-900/10 bg-white shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between bg-gradient-to-r from-[#0B4F43] to-[#0F766E] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <ClipboardCheck className="h-5 w-5 text-emerald-200" aria-hidden="true" />
                <div>
                  <h2 id="quick-guide-title" className="text-base font-bold leading-tight">
                    {role === 'admin' ? 'Event Admin Quick Guide' : 'Table Staff Quick Guide'}
                  </h2>
                  <p className="text-xs text-emerald-100">
                    Interactive Step {stepIdx + 1} of {steps.length} • {current.badge}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close guide"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-white transition hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5">
              <AnimatePresence mode="wait">
                <motion.div
                  key={stepIdx}
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -14 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-4"
                >
                  <InteractiveStepVisual kind={current.visual} />
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{current.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      {current.description}
                    </p>
                  </div>
                  <div className="rounded-xl border border-teal-200/70 bg-teal-50/60 px-3.5 py-2.5 text-xs font-medium text-[#0B4F43]">
                    <strong className="font-bold">Tip:</strong> {current.tip}
                  </div>
                </motion.div>
              </AnimatePresence>

              {/* Progress dots + controls */}
              <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="flex items-center gap-1.5">
                  {steps.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setStepIdx(idx)}
                      aria-label={`Go to step ${idx + 1}`}
                      className={`h-2 rounded-full transition-all ${
                        idx === stepIdx ? 'w-6 bg-[#0F766E]' : 'w-2 bg-slate-300 hover:bg-slate-400'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {stepIdx > 0 && (
                    <button
                      type="button"
                      onClick={() => setStepIdx((i) => i - 1)}
                      className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Back
                    </button>
                  )}
                  {stepIdx < steps.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setStepIdx((i) => i + 1)}
                      className="inline-flex h-10 items-center gap-1 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#0B4F43]"
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="inline-flex h-10 items-center gap-1 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#0B4F43]"
                    >
                      Got It
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        aria-label="Open Quick Guide"
        className={`btn-tactile inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-900/15 bg-white text-sm font-semibold text-[#0F5C4D] shadow-sm transition hover:border-[#0F766E]/40 hover:bg-emerald-50/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] ${
          compact ? 'h-9 px-2.5 text-xs' : 'min-h-11 px-3.5'
        }`}
      >
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
        <span>{compact ? 'Guide' : 'Quick Guide'}</span>
      </button>

      {typeof document !== 'undefined' ? createPortal(modalNode, document.body) : null}
    </>
  );
}
