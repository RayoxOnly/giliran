import { useState, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CopyCheck,
  FileSpreadsheet,
  KeyRound,
  Lock,
  PackageCheck,
  QrCode,
  RotateCcw,
  ScanLine,
  Scissors,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Logo } from '../components/Logo';
import { AmbientParticleCanvas } from '../components/ui/AmbientParticleCanvas';

const MotionLink = motion.create(Link);

const HERO_CONTAINER_VARIANTS = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
    },
  },
};

const HERO_ITEM_VARIANTS = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.5,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};

const CTA_ARROW_VARIANTS = {
  rest: { x: 0 },
  hover: {
    x: 4,
    transition: { type: 'spring' as const, stiffness: 420, damping: 24 },
  },
};

const STEPS_CONTAINER_VARIANTS = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.12,
    },
  },
};

const STEP_CARD_VARIANTS = {
  hidden: { opacity: 0, y: 22 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};

const STEPS = [
  {
    step: 'STEP 1',
    title: 'Register & Schedule',
    description:
      'Add recipients, set item stock counts, and assign timed pickup windows before distribution starts.',
    icon: CalendarCheck,
    preview: 'slots',
  },
  {
    step: 'STEP 2',
    title: 'Issue 6-Char & QR Passes',
    description:
      'Generate single-use digital passes with both a scannable QR code and a 6-character fallback code.',
    icon: QrCode,
    preview: 'pass',
  },
  {
    step: 'STEP 3',
    title: 'Instant 1-Tap Desk Lock',
    description:
      'Table staff scan or enter the code to lock the coupon in one tap and update remaining stock live.',
    icon: ClipboardCheck,
    preview: 'lock',
  },
] as const;

const PROBLEMS = [
  {
    title: 'Duplicate Coupons',
    description:
      'Paper tickets can be photocopied or passed back in line. Each GILIRAN coupon is tied to one recipient and locks immediately after hand-over.',
    icon: CopyCheck,
  },
  {
    title: 'Stock Mismatches',
    description:
      'Manual tally sheets often drift from actual boxes on the table. Live desk counts show what has been handed out and what remains.',
    icon: PackageCheck,
  },
  {
    title: 'Crowd Bottlenecks',
    description:
      'When everyone arrives at once, lines stall and tempers rise. Scheduled pickup slots spread arrivals evenly across the day.',
    icon: Users,
  },
  {
    title: 'Lost Coupons & Proxy Pickups',
    description:
      'People misplace paper slips or send a family member to collect. Staff can look up a 6-character code or record an approved proxy note at the desk.',
    icon: KeyRound,
  },
] as const;

function StepMiniPreview({ kind }: { kind: (typeof STEPS)[number]['preview'] }) {
  if (kind === 'slots') {
    return (
      <div className="mt-5 rounded-xl border border-emerald-950/10 bg-[#F6F9F8] p-3">
        <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
            <Clock className="h-3.5 w-3.5 text-[#0F5C4D]" aria-hidden="true" />
            09:00 – 10:00
          </span>
          <span className="font-mono text-[11px] font-semibold text-[#0F5C4D]">
            40 / 50 packs
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-emerald-950/10">
          <div className="h-full w-4/5 rounded-full bg-gradient-to-r from-[#0F5C4D] to-[#157F6B]" />
        </div>
      </div>
    );
  }

  if (kind === 'pass') {
    return (
      <div className="mt-5 flex items-center justify-between gap-2 rounded-xl border border-emerald-950/10 bg-[#F6F9F8] p-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#0F5C4D] shadow-sm ring-1 ring-emerald-950/10">
            <QrCode className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="text-[11px] font-medium text-[#475569]">Pass Code</div>
            <div className="font-mono text-sm font-bold tracking-widest text-[#0F172A]">
              K7M4P2
            </div>
          </div>
        </div>
        <span className="rounded-full bg-[#E6F4F1] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F5C4D]">
          Ready
        </span>
      </div>
    );
  }

  return (
    <div className="mt-5 flex items-center justify-between gap-2 rounded-xl border border-emerald-950/10 bg-[#F6F9F8] p-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0F5C4D] text-white">
          <Lock className="h-3 w-3" aria-hidden="true" />
        </span>
        <span>1-Tap Desk Lock</span>
      </div>
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
        Claimed
      </span>
    </div>
  );
}

type SimState = 'ready' | 'claimed' | 'duplicate' | 'wrong_table';

export function LandingPage() {
  const [simState, setSimState] = useState<SimState>('ready');
  const [isStubTorn, setIsStubTorn] = useState(false);
  const [shakeTick, setShakeTick] = useState(0);
  const isStubClaimed = simState === 'claimed' || simState === 'duplicate';

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const rotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [6, -6]), {
    stiffness: 240,
    damping: 22,
  });
  const rotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-6, 6]), {
    stiffness: 240,
    damping: 22,
  });
  const sheenX = useTransform(pointerX, [-0.5, 0.5], ['15%', '85%']);
  const sheenY = useTransform(pointerY, [-0.5, 0.5], ['15%', '85%']);
  const sheenBackground = useMotionTemplate`radial-gradient(circle at ${sheenX} ${sheenY}, rgba(21, 127, 107, 0.16), transparent 62%)`;

  function handleStubPointerMove(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    pointerX.set((event.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((event.clientY - rect.top) / rect.height - 0.5);
  }

  function handleStubPointerLeave() {
    pointerX.set(0);
    pointerY.set(0);
  }

  function selectSimState(next: SimState) {
    setSimState(next);
    if (next === 'claimed') {
      setIsStubTorn(true);
    } else if (next === 'ready') {
      setIsStubTorn(false);
    } else if (next === 'duplicate') {
      setShakeTick((t) => t + 1);
    }
  }

  function toggleStubClaimed() {
    if (simState === 'ready') {
      selectSimState('claimed');
    } else if (simState === 'claimed') {
      selectSimState('duplicate');
    } else {
      selectSimState('ready');
    }
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F6F9F8] text-[#0F172A]">
      {/* Frosted-glass sticky top bar */}
      <header className="sticky top-0 z-40 border-b border-emerald-900/5 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <Link
            to="/"
            aria-label="GILIRAN home"
            className="inline-flex min-h-11 shrink-0 items-center"
          >
            <Logo />
          </Link>
          <MotionLink
            to="/login"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] px-4 text-sm font-semibold text-white shadow-sm transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C4D] sm:px-5"
          >
            Sign In as Admin
          </MotionLink>
        </div>
      </header>

      <main className="animate-page-enter">
        {/* Split-Screen Hero on #F6F9F8 canvas */}
        <section
          aria-labelledby="hero-heading"
          className="relative overflow-hidden border-b border-emerald-950/5 bg-[#F6F9F8]"
        >
          {/* Ambient Animated Soft Emerald Radial Glow + Interactive Particle Network */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div className="bg-dot-grid absolute inset-0 bg-[radial-gradient(rgba(15,92,77,0.11)_1px,transparent_1px)] opacity-70 [background-size:22px_22px]" />
            <AmbientParticleCanvas />
            <motion.div
              animate={{
                scale: [1, 1.08, 1],
                opacity: [0.45, 0.72, 0.45],
                x: [0, 20, 0],
                y: [0, -14, 0],
              }}
              transition={{
                duration: 10,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[radial-gradient(circle,rgba(21,127,107,0.18)_0%,rgba(230,244,241,0.35)_45%,transparent_72%)]"
            />
            <motion.div
              animate={{
                scale: [1, 1.06, 1],
                opacity: [0.35, 0.58, 0.35],
                x: [0, -16, 0],
                y: [0, 12, 0],
              }}
              transition={{
                duration: 12,
                repeat: Infinity,
                ease: 'easeInOut',
                delay: 1.5,
              }}
              className="absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(15,92,77,0.14)_0%,rgba(230,244,241,0.28)_50%,transparent_75%)]"
            />
          </div>

          <div className="relative z-10 mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 sm:py-16 lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-20">
            {/* Left Column */}
            <motion.div
              variants={HERO_CONTAINER_VARIANTS}
              initial="hidden"
              animate="visible"
              className="min-w-0 space-y-6 lg:col-span-7"
            >
              <motion.div
                variants={HERO_ITEM_VARIANTS}
                className="inline-flex max-w-full items-center gap-2.5 rounded-full border border-emerald-900/10 bg-white/90 px-3.5 py-1.5 text-sm font-semibold text-[#0F5C4D] shadow-sm backdrop-blur-sm"
              >
                <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#157F6B] opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#157F6B]" />
                </span>
                <span className="truncate">Civic &amp; Community Distribution Triage</span>
              </motion.div>

              <motion.h1
                variants={HERO_ITEM_VARIANTS}
                id="hero-heading"
                className="text-3xl font-bold leading-[1.12] tracking-[-0.03em] text-[#0F172A] sm:text-5xl lg:text-[3.25rem]"
              >
                Everyone gets their turn,{' '}
                <span className="bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] bg-clip-text text-transparent">
                  once, on time.
                </span>
              </motion.h1>

              <motion.p
                variants={HERO_ITEM_VARIANTS}
                className="max-w-xl text-base leading-relaxed text-[#475569] sm:text-lg"
              >
                GILIRAN helps local organizers run orderly food, aid, and supply
                distributions with single-use digital coupons. Event Admins
                schedule pickup windows and track live stock, while Table Staff
                verify each hand-over in seconds.
              </motion.p>

              <motion.div
                variants={HERO_ITEM_VARIANTS}
                className="flex flex-col gap-3 sm:flex-row sm:items-center"
              >
                <MotionLink
                  to="/login"
                  initial="rest"
                  whileHover="hover"
                  whileTap={{ scale: 0.97 }}
                  variants={{
                    rest: { y: 0 },
                    hover: {
                      y: -2,
                      transition: { type: 'spring', stiffness: 420, damping: 24 },
                    },
                  }}
                  className="group relative inline-flex min-h-[56px] w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-[#0F5C4D] to-[#157F6B] px-6 text-base font-semibold text-white shadow-md transition-shadow hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C4D] sm:w-auto"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full"
                  />
                  <span className="relative z-10">Sign In as Admin</span>
                  <motion.span
                    variants={CTA_ARROW_VARIANTS}
                    className="relative z-10 inline-flex items-center"
                  >
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </motion.span>
                </MotionLink>
              </motion.div>

              <motion.div
                variants={HERO_ITEM_VARIANTS}
                className="flex items-start gap-3 rounded-2xl border border-emerald-950/10 bg-white/85 px-4 py-3.5 text-sm text-[#475569] shadow-sm backdrop-blur-sm sm:text-base"
              >
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E6F4F1] text-[#0F5C4D]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <p className="min-w-0 leading-relaxed">
                  <strong className="font-semibold text-[#0F172A]">
                    Table Staff:
                  </strong>{' '}
                  No account needed — open the desk link shared by your Event
                  Admin.
                </p>
              </motion.div>
            </motion.div>

            {/* Right Column — Interactive Apple-Wallet-Style Digital Pass */}
            <div
              className="relative min-w-0 lg:col-span-5"
              style={{ perspective: 1000 }}
            >
              <motion.div
                key={`stub-card-${shakeTick}`}
                initial={{ opacity: 0, scale: 0.96, y: 20 }}
                animate={
                  simState === 'duplicate'
                    ? { opacity: 1, scale: 1, y: 0, x: [0, -7, 7, -4, 4, 0] }
                    : { opacity: 1, scale: 1, y: 0, x: 0 }
                }
                transition={
                  simState === 'duplicate'
                    ? { duration: 0.42, ease: 'easeInOut' }
                    : { duration: 0.55, delay: 0.15, ease: [0.22, 1, 0.36, 1] }
                }
                style={{
                  rotateX,
                  rotateY,
                  transformStyle: 'preserve-3d',
                }}
                whileHover={{ y: -4 }}
                onPointerMove={handleStubPointerMove}
                onPointerLeave={handleStubPointerLeave}
                onClick={toggleStubClaimed}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleStubClaimed();
                  }
                }}
                aria-pressed={isStubClaimed}
                aria-label="Interactive sample pickup coupon K7M4P2. Click to cycle desk verification states."
                className={`surface-elevated group relative cursor-pointer select-none overflow-hidden rounded-3xl border bg-white shadow-[0_22px_50px_-14px_rgba(15,92,77,0.16)] transition-colors duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C4D] ${
                  simState === 'duplicate'
                    ? 'border-red-400 ring-2 ring-red-200/70'
                    : simState === 'wrong_table'
                      ? 'border-amber-400 ring-2 ring-amber-200/70'
                      : simState === 'claimed'
                        ? 'border-emerald-400 ring-2 ring-emerald-200/70'
                        : 'border-emerald-950/10 hover:border-[#157F6B]/40'
                }`}
              >
                {/* Holographic / Mint Light Sheen on Pointer Hover */}
                <motion.div
                  aria-hidden="true"
                  style={{ background: sheenBackground }}
                  className="pointer-events-none absolute inset-0 z-20 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                />

                {/* Pass Header */}
                <div
                  className={`relative z-10 flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-white transition-colors duration-300 sm:px-6 ${
                    simState === 'duplicate'
                      ? 'bg-gradient-to-br from-red-700 to-red-600'
                      : simState === 'wrong_table'
                        ? 'bg-gradient-to-br from-amber-600 to-amber-500'
                        : 'bg-gradient-to-br from-[#0F5C4D] to-[#157F6B]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/95">
                    <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>INTERACTIVE PREVIEW (SIMULATED)</span>
                  </div>

                  <AnimatePresence mode="wait">
                    {simState === 'claimed' && (
                      <motion.span
                        key="claimed"
                        initial={{ opacity: 0, scale: 0.82, y: -4 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.85, y: 4 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-800 shadow-sm"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        <span>GREEN: Handed Over</span>
                      </motion.span>
                    )}
                    {simState === 'duplicate' && (
                      <motion.span
                        key="duplicate"
                        initial={{ opacity: 0, scale: 0.82, y: -4 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.85, y: 4 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-red-700 shadow-sm"
                      >
                        <XCircle className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                        <span>RED: Already Claimed</span>
                      </motion.span>
                    )}
                    {simState === 'wrong_table' && (
                      <motion.span
                        key="wrong_table"
                        initial={{ opacity: 0, scale: 0.82, y: -4 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.85, y: 4 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-amber-800 shadow-sm"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                        <span>YELLOW: Wrong Table</span>
                      </motion.span>
                    )}
                    {simState === 'ready' && (
                      <motion.span
                        key="ready"
                        initial={{ opacity: 0, scale: 0.88, y: -4 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.85, y: 4 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-[#0F5C4D] shadow-sm"
                      >
                        <span className="h-2 w-2 rounded-full bg-[#157F6B]" />
                        <span>Ready to Claim</span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>

                {/* Pass Body: QR + Code with Laser Scan Line */}
                <div className="relative z-10 px-5 pt-5 pb-4 sm:px-6">
                  <div className="relative flex items-center justify-between gap-4 overflow-hidden rounded-2xl border border-emerald-950/10 bg-[#F6F9F8] p-4">
                    {/* Continuous Smooth Laser Scan Line */}
                    <motion.div
                      aria-hidden="true"
                      animate={{
                        y: ['-20%', '260%', '-20%'],
                        opacity: isStubClaimed ? [0.15, 0.3, 0.15] : [0.4, 0.9, 0.4],
                      }}
                      transition={{
                        duration: 3.4,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }}
                      className="pointer-events-none absolute inset-x-0 top-0 z-20 h-10 bg-gradient-to-b from-transparent via-[#157F6B]/15 to-transparent"
                    >
                      <div className="mx-2 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#157F6B] to-transparent shadow-[0_0_10px_rgba(21,127,107,0.5)]" />
                    </motion.div>

                    <div className="relative z-10 shrink-0 rounded-xl bg-white p-2 shadow-sm ring-1 ring-emerald-950/10">
                      <QRCodeSVG
                        value="GILIRAN:K7M4P2"
                        size={72}
                        bgColor="#FFFFFF"
                        fgColor={isStubClaimed ? '#64748B' : '#0F172A'}
                        level="M"
                      />
                    </div>

                    <div className="relative z-10 min-w-0 flex-1 text-right">
                      <div className="text-xs font-medium uppercase tracking-wider text-[#475569]">
                        Coupon Code
                      </div>
                      <div
                        className={`mt-1 font-mono text-2xl font-bold tracking-[0.18em] transition-colors duration-300 sm:text-3xl ${
                          isStubClaimed ? 'text-slate-400 line-through' : 'text-[#0F172A]'
                        }`}
                      >
                        K7M4P2
                      </div>
                      <AnimatePresence>
                        {isStubClaimed && (
                          <motion.span
                            initial={{ scale: 0, rotate: -14, opacity: 0 }}
                            animate={{ scale: 1, rotate: -4, opacity: 1 }}
                            exit={{ scale: 0, opacity: 0 }}
                            transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                            className="mt-1.5 inline-flex items-center gap-1 rounded border border-amber-500/60 bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-800"
                          >
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            <span>Verified</span>
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </div>

                {/* Dashed Tear-Line Divider with Side Ticket-Perforation Notches */}
                <div className="relative z-10 flex items-center px-5 sm:px-6">
                  <span
                    aria-hidden="true"
                    className="absolute -left-3.5 top-1/2 h-7 w-7 -translate-y-1/2 rounded-full border border-emerald-950/10 bg-[#F6F9F8]"
                  />
                  <div className="w-full border-t-2 border-dashed border-emerald-950/15" />
                  <span
                    aria-hidden="true"
                    className="absolute -right-3.5 top-1/2 h-7 w-7 -translate-y-1/2 rounded-full border border-emerald-950/10 bg-[#F6F9F8]"
                  />
                </div>

                {/* Pass Details & Interactive Desk Result Simulator */}
                <motion.div
                  animate={isStubTorn ? { y: 4, opacity: 0.92 } : { y: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                  className="relative z-10 space-y-3.5 px-5 pt-4 pb-5 sm:px-6"
                >
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#475569]">
                        Pickup Slot
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-[#0F172A]">
                        <Clock className="h-4 w-4 shrink-0 text-[#0F5C4D]" aria-hidden="true" />
                        <span>09:30 – 10:00</span>
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#475569]">
                        Committee Stub
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-[#0F172A]">
                        <Scissors className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                        <span>{isStubTorn ? 'Torn & Boxed' : 'Attached (#042)'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Live feedback strip */}
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={simState}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                        simState === 'claimed'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : simState === 'duplicate'
                            ? 'border-red-200 bg-red-50 text-red-900'
                            : simState === 'wrong_table'
                              ? 'border-amber-200 bg-amber-50 text-amber-900'
                              : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {simState === 'ready' && 'Tap a state below to preview how volunteers see Green, Red, or Yellow at the desk.'}
                      {simState === 'claimed' && 'Atomic claim locked in ledger • Stock −1 • Physical stub torn as backstop.'}
                      {simState === 'duplicate' && 'Blocked! Already collected at Table 1 (09:34) — do not hand over a second package.'}
                      {simState === 'wrong_table' && 'Assigned to Table 2 (RT 05) — volunteer directs recipient to the right desk.'}
                    </motion.div>
                  </AnimatePresence>

                  {/* Simulator controls (stopPropagation so card click doesn't double-fire) */}
                  <div
                    className="grid grid-cols-2 gap-1.5 border-t border-emerald-950/10 pt-3 sm:grid-cols-4"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => selectSimState('claimed')}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                        simState === 'claimed'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      <ScanLine className="h-3 w-3" aria-hidden="true" />
                      Valid
                    </button>
                    <button
                      type="button"
                      onClick={() => selectSimState('duplicate')}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                        simState === 'duplicate'
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'bg-red-50 text-red-800 hover:bg-red-100'
                      }`}
                    >
                      <XCircle className="h-3 w-3" aria-hidden="true" />
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => selectSimState('wrong_table')}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                        simState === 'wrong_table'
                          ? 'bg-amber-600 text-white shadow-sm'
                          : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Wrong Desk
                    </button>
                    <button
                      type="button"
                      onClick={() => selectSimState('ready')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-200"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Reset
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Bento-Style "How It Works" Section */}
        <section
          aria-labelledby="how-it-works-heading"
          className="mx-auto max-w-6xl space-y-6 px-4 py-12 sm:px-6 sm:py-16"
        >
          <div className="space-y-1.5">
            <h2
              id="how-it-works-heading"
              className="text-2xl font-bold tracking-[-0.02em] text-[#0F172A] sm:text-3xl"
            >
              How It Works
            </h2>
            <p className="text-base text-[#475569]">
              Three clear steps from setup to final hand-over count.
            </p>
          </div>

          <div className="relative">
            {/* Animated Horizontal Progress Connector Line (Desktop) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[16%] right-[16%] top-12 hidden md:block"
            >
              <div className="h-0.5 w-full rounded-full bg-emerald-950/10" />
              <motion.div
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.85, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
                style={{ originX: 0 }}
                className="-mt-0.5 h-0.5 w-full rounded-full bg-gradient-to-r from-[#0F5C4D] via-[#157F6B] to-[#0F5C4D]"
              />
            </div>

            <motion.div
              variants={STEPS_CONTAINER_VARIANTS}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.25 }}
              className="relative grid gap-5 md:grid-cols-3"
            >
              {STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.step}
                    variants={STEP_CARD_VARIANTS}
                    whileHover={{
                      y: -6,
                      transition: { type: 'spring', stiffness: 360, damping: 24 },
                    }}
                    className="relative flex min-w-0 flex-col justify-between rounded-2xl border border-emerald-950/10 bg-white p-6 shadow-sm transition-all duration-200 hover:border-[#157F6B]/50 hover:shadow-[0_14px_30px_-10px_rgba(15,92,77,0.16)]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6F4F1] text-[#0F5C4D]">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="font-mono text-xs font-bold tracking-wider text-[#0F5C4D]">
                          {item.step}
                        </span>
                      </div>
                      <h3 className="mt-4 text-lg font-bold text-[#0F172A]">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#475569] sm:text-base">
                        {item.description}
                      </p>
                    </div>

                    <StepMiniPreview kind={item.preview} />
                  </motion.div>
                );
              })}
            </motion.div>
          </div>
        </section>

        {/* 4-Card Problem Grid */}
        <section
          aria-labelledby="problems-heading"
          className="mx-auto max-w-6xl space-y-6 px-4 pb-14 sm:px-6 sm:pb-20"
        >
          <div className="space-y-1.5">
            <h2
              id="problems-heading"
              className="text-2xl font-bold tracking-[-0.02em] text-[#0F172A] sm:text-3xl"
            >
              Built for Real Distribution Desks
            </h2>
            <p className="text-base text-[#475569]">
              Practical safeguards for the four issues that slow down community
              hand-overs.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {PROBLEMS.map((problem) => {
              const Icon = problem.icon;
              return (
                <article
                  key={problem.title}
                  className="surface-soft animate-card-enter min-w-0 rounded-2xl border border-emerald-950/10 bg-white p-6 shadow-sm transition-all duration-200 hover:border-[#157F6B]/40 hover:shadow-md"
                >
                  <div className="flex items-start gap-4">
                    <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-950/10 bg-[#F6F9F8] text-[#0F5C4D]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg font-bold text-[#0F172A]">
                        {problem.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#475569] sm:text-base">
                        {problem.description}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-emerald-950/10 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-6 sm:flex-row sm:items-center sm:px-6">
          <div className="min-w-0 space-y-1">
            <div className="flex min-w-0 items-center gap-3 text-sm text-[#475569] sm:text-base">
              <FileSpreadsheet
                className="h-5 w-5 shrink-0 text-[#0F5C4D]"
                aria-hidden="true"
              />
              <span>
                GILIRAN — Fair queue and coupon tracking for community events.
              </span>
            </div>
            <p className="pl-8 text-sm text-slate-500">
              Built for GDGoC ITB STACK 2026 by Team CACUK
            </p>
          </div>
          <Link
            to="/login"
            className="btn-tactile inline-flex min-h-[48px] w-full shrink-0 items-center justify-center rounded-xl border border-emerald-950/10 bg-[#F6F9F8] px-5 text-sm font-semibold text-[#0F172A] shadow-sm hover:border-[#0F5C4D] hover:text-[#0F5C4D] sm:w-auto sm:text-base"
          >
            Event Admin Login
          </Link>
        </div>
      </footer>
    </div>
  );
}
