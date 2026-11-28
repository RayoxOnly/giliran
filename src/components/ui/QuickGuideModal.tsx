import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Compass, X } from 'lucide-react';

export type GuideRole = 'events' | 'admin' | 'desk';

interface TourStep {
  selector: string;
  title: string;
  description: string;
}

const EVENTS_TOUR_STEPS: TourStep[] = [
  {
    selector: '[data-tour="events-create"]',
    title: '1. Create a Distribution Event',
    description:
      'Start a new closed aid distribution (zakat, qurban, or charity packages) by setting the event name, date, total package stock, and table count.',
  },
  {
    selector: '[data-tour="events-list"]',
    title: '2. Open Any Event Workspace',
    description:
      'Click an event card to manage its recipient CSV, arrival waves, printable QR coupons, live stock, and three-way reconciliation.',
  },
  {
    selector: '[data-tour="tour-trigger"]',
    title: '3. Replay Tour Anytime',
    description:
      'Click this Tour button whenever you want a quick guided walkthrough of this page.',
  },
];

const ADMIN_TOUR_STEPS: TourStep[] = [
  {
    selector: '[data-tour="admin-status"]',
    title: '1. Control Event Status',
    description:
      'Keep your event in Draft while importing recipients, then switch to Active when distribution tables are ready to scan.',
  },
  {
    selector: '[data-tour="admin-kpis"]',
    title: '2. Track Live Stock & Claims',
    description:
      'Watch total quota, issued coupons, claimed handovers, and remaining stock update in real time as volunteers scan.',
  },
  {
    selector: '#tab-recipients',
    title: '3. Import & Validate Recipients CSV',
    description:
      'Upload your recipient list here—GILIRAN automatically flags duplicate names and incomplete rows before coupons exist.',
  },
  {
    selector: '#tab-waves',
    title: '4. Assign Waves, Tables & Desk Links',
    description:
      'Balance arrival waves across tables and copy each table’s unique desk link for volunteers (no volunteer login required).',
  },
  {
    selector: '#tab-coupons',
    title: '5. Print QR + 6-Char Coupons & Reissue',
    description:
      'Generate printable A4 coupons with tear-off stubs. If a recipient loses a slip, revoke the old token and reissue a replacement here.',
  },
  {
    selector: '#tab-reconcile',
    title: '6. Three-Way Reconciliation & Closure',
    description:
      'Compare digital handovers, physical torn stubs, and remaining stock, review representative pick-ups, export CSV, and close with anonymization.',
  },
  {
    selector: '[data-tour="admin-panel"]',
    title: '7. Active Workspace Panel',
    description:
      'Everything for the currently selected tab runs right here. You can replay this tour anytime from the Tour button above.',
  },
];

const DESK_TOUR_STEPS: TourStep[] = [
  {
    selector: '[data-tour="desk-counters"]',
    title: '1. Live Table Counters',
    description:
      'See remaining event stock and how many packages this table has handed over—updates automatically after every claim.',
  },
  {
    selector: '[data-tour="desk-mode"]',
    title: '2. Scan QR or Type 6-Char Code',
    description:
      'Use the camera to scan printed QR coupons, or switch to Type 6-Char Code if lighting is dim or paper is creased.',
  },
  {
    selector: '[data-tour="desk-scanner"]',
    title: '3. Verify, Confirm & Tear Stub',
    description:
      'Scanning shows Green (allowed), Red (already claimed/revoked), or Yellow (wrong table). Log any representative name, press Handed Over, and tear the physical stub.',
  },
  {
    selector: '[data-tour="desk-offline"]',
    title: '4. Prepare Offline Backup',
    description:
      'Tap Prepare Offline Snapshot before queues start so this phone can keep verifying and queuing handovers even if Wi-Fi drops.',
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const STORAGE_PREFIX = 'giliran_spotlight_tour_done_v1_';

export function QuickGuideButton({
  role,
  compact = false,
  autoStart = true,
}: {
  role: GuideRole;
  compact?: boolean;
  autoStart?: boolean;
}) {
  const steps =
    role === 'events'
      ? EVENTS_TOUR_STEPS
      : role === 'admin'
        ? ADMIN_TOUR_STEPS
        : DESK_TOUR_STEPS;
  const [open, setOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);

  const finishTour = useCallback(() => {
    setOpen(false);
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${role}`, '1');
    } catch {
      // ignore storage errors in private mode
    }
  }, [role]);

  // Auto-start once on first visit
  useEffect(() => {
    if (!autoStart || typeof window === 'undefined') return;
    let alreadySeen = false;
    try {
      alreadySeen = window.localStorage.getItem(`${STORAGE_PREFIX}${role}`) === '1';
    } catch {
      alreadySeen = true;
    }
    if (alreadySeen) return;

    const timer = window.setTimeout(() => {
      const firstEl = document.querySelector(steps[0].selector);
      if (firstEl) {
        setStepIdx(0);
        setOpen(true);
      }
    }, 650);

    return () => window.clearTimeout(timer);
  }, [autoStart, role, steps]);

  const measureCurrentTarget = useCallback(() => {
    if (!open) return;
    const step = steps[stepIdx];
    const el = document.querySelector(step.selector);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const pad = 6;
    setRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: Math.min(window.innerWidth - 8, r.width + pad * 2),
      height: r.height + pad * 2,
    });
  }, [open, stepIdx, steps]);

  // Scroll target into view & track resize/scroll
  useEffect(() => {
    if (!open) return;
    const step = steps[stepIdx];
    const el = document.querySelector(step.selector);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }

    measureCurrentTarget();
    const t1 = window.setTimeout(measureCurrentTarget, 220);
    const t2 = window.setTimeout(measureCurrentTarget, 450);

    window.addEventListener('resize', measureCurrentTarget);
    window.addEventListener('scroll', measureCurrentTarget, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measureCurrentTarget);
      window.removeEventListener('scroll', measureCurrentTarget, true);
    };
  }, [open, stepIdx, steps, measureCurrentTarget]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finishTour();
      } else if (e.key === 'ArrowRight') {
        setStepIdx((i) => (i < steps.length - 1 ? i + 1 : i));
      } else if (e.key === 'ArrowLeft') {
        setStepIdx((i) => (i > 0 ? i - 1 : i));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, steps.length, finishTour]);

  const startTour = () => {
    setStepIdx(0);
    setOpen(true);
  };

  const current = steps[stepIdx];

  // Smart tooltip positioning (below target if space, else above, else centered)
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;
  const cardWidth = Math.min(340, viewportW - 24);
  const estimatedCardHeight = 200;

  let tooltipTop = Math.max(16, (viewportH - estimatedCardHeight) / 2);
  let tooltipLeft = Math.max(12, (viewportW - cardWidth) / 2);

  if (rect) {
    const spaceBelow = viewportH - (rect.top + rect.height);
    const spaceAbove = rect.top;

    if (spaceBelow >= estimatedCardHeight + 18) {
      tooltipTop = rect.top + rect.height + 14;
    } else if (spaceAbove >= estimatedCardHeight + 18) {
      tooltipTop = Math.max(12, rect.top - estimatedCardHeight - 14);
    } else {
      tooltipTop = Math.max(12, Math.min(viewportH - estimatedCardHeight - 12, rect.top + 12));
    }

    const idealLeft = rect.left + rect.width / 2 - cardWidth / 2;
    tooltipLeft = Math.max(12, Math.min(viewportW - cardWidth - 12, idealLeft));
  }

  const overlayNode = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="spotlight-tour-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[100]"
          role="dialog"
          aria-modal="true"
          aria-label="Interactive page tour"
        >
          {/* Clickable backdrop to dismiss */}
          <div
            className="fixed inset-0"
            onClick={finishTour}
            style={{
              backgroundColor: rect ? 'transparent' : 'rgba(15, 23, 42, 0.62)',
            }}
          />

          {/* Animated Spotlight Cutout Ring */}
          {rect && (
            <motion.div
              animate={{
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height,
              }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="pointer-events-none fixed rounded-2xl border-2 border-[#14B8A6]"
              style={{
                boxShadow:
                  '0 0 0 9999px rgba(15, 23, 42, 0.62), 0 0 0 4px rgba(20, 184, 166, 0.35)',
              }}
            />
          )}

          {/* Floating Coachmark Tooltip Card */}
          <motion.div
            key={stepIdx}
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              top: tooltipTop,
              left: tooltipLeft,
            }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            style={{ width: cardWidth }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[101] overflow-hidden rounded-2xl border border-emerald-900/15 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-gradient-to-r from-[#0B4F43] to-[#0F766E] px-4 py-2.5 text-white">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-100">
                <Compass className="h-4 w-4 text-emerald-200" aria-hidden="true" />
                <span>
                  Step {stepIdx + 1} of {steps.length}
                </span>
              </div>
              <button
                type="button"
                onClick={finishTour}
                aria-label="Skip tour"
                className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/25"
              >
                <span>Skip</span>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="p-4">
              <h3 className="text-base font-bold text-slate-900">{current.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {current.description}
              </p>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex items-center gap-1.5">
                  {steps.map((_, idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === stepIdx ? 'w-5 bg-[#0F766E]' : 'w-1.5 bg-slate-300'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {stepIdx > 0 && (
                    <button
                      type="button"
                      onClick={() => setStepIdx((i) => i - 1)}
                      className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Back
                    </button>
                  )}
                  {stepIdx < steps.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setStepIdx((i) => i + 1)}
                      className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#0F766E] px-3.5 text-xs font-bold text-white shadow-sm hover:bg-[#0B4F43]"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={finishTour}
                      className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#0F766E] px-3.5 text-xs font-bold text-white shadow-sm hover:bg-[#0B4F43]"
                    >
                      Done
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
        data-tour="tour-trigger"
        onClick={startTour}
        aria-label="Start interactive page tour"
        className={`btn-tactile inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-900/15 bg-white text-sm font-semibold text-[#0F5C4D] shadow-sm transition hover:border-[#0F766E]/40 hover:bg-emerald-50/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] ${
          compact ? 'h-9 px-2.5 text-xs' : 'min-h-11 px-3.5'
        }`}
      >
        <Compass className="h-4 w-4" aria-hidden="true" />
        <span>Tour</span>
      </button>

      {typeof document !== 'undefined' ? createPortal(overlayNode, document.body) : null}
    </>
  );
}
