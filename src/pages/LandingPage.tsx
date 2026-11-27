import { useState, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';
import {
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
  Users,
} from 'lucide-react';
import { Logo } from '../components/Logo';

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
  hidden: { opacity: 0, y: 24 },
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
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};

const STEP_ICON_VARIANTS = {
  rest: { scale: 1, rotate: 0 },
  hover: {
    scale: 1.14,
    rotate: -5,
    transition: { type: 'spring' as const, stiffness: 460, damping: 16 },
  },
};

const STEPS = [
  {
    step: '1',
    title: 'Register & Schedule',
    description:
      'Add recipients, set item stock counts, and assign timed pickup windows before distribution starts.',
    icon: CalendarCheck,
  },
  {
    step: '2',
    title: 'Scan & Hand Over',
    description:
      'Table staff scan each recipient QR coupon or enter the 6-character code to mark it claimed once.',
    icon: ScanLine,
  },
  {
    step: '3',
    title: 'Reconcile & Report',
    description:
      'Track remaining stock in real time and export a clear hand-over log when the event closes.',
    icon: ClipboardCheck,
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

export function LandingPage() {
  const [isStubClaimed, setIsStubClaimed] = useState(false);

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const rotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [5, -5]), {
    stiffness: 240,
    damping: 22,
  });
  const rotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-5, 5]), {
    stiffness: 240,
    damping: 22,
  });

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

  function toggleStubClaimed() {
    setIsStubClaimed((prev) => !prev);
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F8FAFC] text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <Link to="/" aria-label="GILIRAN home" className="inline-flex min-h-11 shrink-0 items-center">
            <Logo />
          </Link>
          <MotionLink
            to="/login"
            initial="rest"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="btn-tactile inline-flex min-h-11 items-center justify-center rounded-lg bg-[#0F766E] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#115E59] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] sm:min-h-[56px] sm:px-5 sm:text-base"
          >
            Sign In as Admin
          </MotionLink>
        </div>
      </header>

      <main className="animate-page-enter mx-auto max-w-6xl space-y-10 px-4 py-8 sm:space-y-12 sm:px-6 sm:py-14">
        {/* Hero Section */}
        <section
          aria-labelledby="hero-heading"
          className="relative grid gap-8 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-10 lg:grid-cols-12 lg:items-center"
        >
          {/* Ambient Background Glow & Subtle Floating Grid (GPU transform/opacity only) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <motion.div
              animate={{
                scale: [1, 1.08, 1],
                opacity: [0.45, 0.7, 0.45],
                x: [0, 18, 0],
                y: [0, -12, 0],
              }}
              transition={{
                duration: 10,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(15,118,110,0.16)_0%,rgba(230,244,241,0.35)_45%,transparent_72%)]"
            />
            <motion.div
              animate={{
                scale: [1, 1.06, 1],
                opacity: [0.35, 0.55, 0.35],
                x: [0, -14, 0],
                y: [0, 10, 0],
              }}
              transition={{
                duration: 12,
                repeat: Infinity,
                ease: 'easeInOut',
                delay: 1.5,
              }}
              className="absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(17,109,91,0.12)_0%,rgba(230,244,241,0.3)_50%,transparent_75%)]"
            />
            <motion.div
              animate={{
                x: [0, 16, 0],
                y: [0, 16, 0],
                opacity: [0.3, 0.45, 0.3],
              }}
              transition={{
                duration: 14,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="absolute -inset-6 bg-[linear-gradient(to_right,rgba(15,118,110,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,118,110,0.04)_1px,transparent_1px)] bg-[size:32px_32px]"
            />
          </div>

          <motion.div
            variants={HERO_CONTAINER_VARIANTS}
            initial="hidden"
            animate="visible"
            className="relative z-10 min-w-0 space-y-6 lg:col-span-7"
          >
            <motion.div
              variants={HERO_ITEM_VARIANTS}
              className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#0F766E]/30 bg-[#E6F4F1] px-3.5 py-1.5 text-sm font-semibold text-[#0F766E]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Civic &amp; Community Distribution Triage</span>
            </motion.div>

            <motion.h1
              variants={HERO_ITEM_VARIANTS}
              id="hero-heading"
              className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[2.5rem] lg:leading-tight"
            >
              Everyone gets their turn, once, on time.
            </motion.h1>

            <motion.p
              variants={HERO_ITEM_VARIANTS}
              className="text-base leading-relaxed text-slate-700 sm:text-lg"
            >
              GILIRAN helps local organizers run orderly food, aid, and supply
              distributions with single-use digital coupons. Event Admins set up
              pickup windows, track stock counts, and issue 6-character codes or
              QR passes for every registered household. Table Staff scan and
              confirm each hand-over in seconds, even on busy distribution days.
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
                className="btn-tactile inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-6 text-base font-semibold text-white shadow-sm transition-shadow hover:bg-[#115E59] hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] sm:w-auto"
              >
                <span>Sign In as Admin</span>
                <motion.span
                  variants={CTA_ARROW_VARIANTS}
                  className="inline-flex items-center"
                >
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </motion.span>
              </MotionLink>
            </motion.div>

            <motion.div
              variants={HERO_ITEM_VARIANTS}
              className="rounded-xl border border-slate-200/80 bg-[#F6F9F8] px-4 py-3 text-base text-slate-700"
            >
              <strong className="font-semibold text-slate-900">
                Table Staff:
              </strong>{' '}
              Table Staff do not need an account—open the desk link shared by
              your Event Admin.
            </motion.div>
          </motion.div>

          {/* Interactive Sample Coupon Stub Card */}
          <div
            className="relative z-10 min-w-0 lg:col-span-5"
            style={{ perspective: 950 }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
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
              aria-label={
                isStubClaimed
                  ? 'Sample Pickup Stub K7M4P2, currently Claimed and Locked. Activate to reset.'
                  : 'Sample Pickup Stub K7M4P2, currently Ready to Claim. Activate to simulate scan.'
              }
              className={`group relative cursor-pointer select-none overflow-hidden rounded-2xl border p-5 shadow-sm transition-colors duration-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] sm:p-6 ${
                isStubClaimed
                  ? 'border-amber-300/90 bg-[#F6F9F8]'
                  : 'border-slate-200/80 bg-[#F8FAFC] hover:border-[#116D5B]/50'
              }`}
            >
              {/* Continuous Laser / Shimmer Scan Line */}
              <motion.div
                aria-hidden="true"
                animate={{
                  y: ['-20%', '380%', '-20%'],
                  opacity: isStubClaimed ? [0.15, 0.25, 0.15] : [0.35, 0.85, 0.35],
                }}
                transition={{
                  duration: 3.6,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
                className="pointer-events-none absolute inset-x-0 top-0 z-20 h-12 bg-gradient-to-b from-transparent via-[#0F766E]/15 to-transparent"
              >
                <div className="mx-3 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#116D5B]/75 to-transparent shadow-[0_0_10px_rgba(15,118,110,0.45)]" />
              </motion.div>

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-4">
                <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
                  <span className="relative inline-flex h-7 w-7 items-center justify-center overflow-hidden rounded-md bg-[#E6F4F1]">
                    <QrCode className="h-4 w-4 shrink-0 text-[#0F766E]" aria-hidden="true" />
                    <motion.span
                      aria-hidden="true"
                      animate={{ y: [-12, 14, -12] }}
                      transition={{
                        duration: 2.2,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }}
                      className="pointer-events-none absolute inset-x-0.5 h-[1.5px] bg-[#0F766E]/80"
                    />
                  </span>
                  <span>Sample Pickup Stub</span>
                </div>

                <AnimatePresence mode="wait">
                  {isStubClaimed ? (
                    <motion.span
                      key="claimed"
                      initial={{ opacity: 0, scale: 0.82, y: -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.85, y: 4 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/70 bg-slate-900 px-3 py-1 text-sm font-semibold text-amber-300 shadow-sm"
                    >
                      <svg
                        viewBox="0 0 20 20"
                        fill="none"
                        className="h-4 w-4 shrink-0 text-amber-300"
                        aria-hidden="true"
                      >
                        <motion.path
                          d="M4.5 10.5L8.2 14.2L15.5 6.5"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.35, ease: 'easeOut', delay: 0.05 }}
                        />
                      </svg>
                      <span>Claimed &amp; Locked</span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="ready"
                      initial={{ opacity: 0, scale: 0.88, y: -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.85, y: 4 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#0F766E] px-3 py-1 text-sm font-semibold text-white shadow-sm"
                    >
                      Ready to Claim
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>

              <div className="relative z-10 mt-5 space-y-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-slate-600">
                    Coupon Code
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-2xl font-bold tracking-widest transition-colors duration-300 ${
                        isStubClaimed ? 'text-slate-500' : 'text-slate-900'
                      }`}
                    >
                      K7M4P2
                    </span>
                    <AnimatePresence>
                      {isStubClaimed && (
                        <motion.span
                          initial={{ scale: 0, rotate: -18, opacity: 0 }}
                          animate={{ scale: 1, rotate: -6, opacity: 1 }}
                          exit={{ scale: 0, opacity: 0 }}
                          transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                          className="inline-flex items-center gap-1 rounded border border-amber-500/60 bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-800"
                        >
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          <span>Verified</span>
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-base">
                  <div className="min-w-0">
                    <div className="text-sm text-slate-600">Pickup Slot</div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-slate-900">
                      <Clock className="h-4 w-4 shrink-0 text-[#0F766E]" aria-hidden="true" />
                      <span>09:30 – 10:00</span>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm text-slate-600">Allocation</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      1 Supply Pack
                    </div>
                  </div>
                </div>
              </div>

              <div className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="min-w-0 flex-1 text-sm text-slate-600">
                  Single-use pass verified at the table desk. Marks as claimed
                  immediately after hand-over.
                </p>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleStubClaimed();
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] ${
                    isStubClaimed
                      ? 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                      : 'border-[#0F766E]/30 bg-[#E6F4F1] text-[#0F766E] hover:border-[#116D5B] hover:bg-[#0F766E] hover:text-white'
                  }`}
                >
                  {isStubClaimed ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset Stub</span>
                    </>
                  ) : (
                    <>
                      <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Simulate Scan</span>
                    </>
                  )}
                </motion.button>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 3-Step How-It-Works Strip */}
        <section aria-labelledby="how-it-works-heading" className="space-y-5">
          <div className="space-y-1">
            <h2
              id="how-it-works-heading"
              className="text-2xl font-bold tracking-tight text-slate-900"
            >
              How It Works
            </h2>
            <p className="text-base text-slate-700">
              Three clear steps from setup to final hand-over count.
            </p>
          </div>

          <div className="relative">
            {/* Animated Progress Connector Line (Desktop) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[16%] right-[16%] top-1/2 hidden -translate-y-1/2 md:block"
            >
              <div className="h-0.5 w-full rounded-full bg-slate-200/80" />
              <motion.div
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.85, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
                style={{ originX: 0 }}
                className="-mt-0.5 h-0.5 w-full rounded-full bg-gradient-to-r from-[#0F766E] via-[#116D5B] to-[#0F766E]"
              />
            </div>

            <motion.div
              variants={STEPS_CONTAINER_VARIANTS}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.25 }}
              className="relative grid gap-5 md:grid-cols-3"
            >
              {STEPS.map((item, index) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.step}
                    variants={STEP_CARD_VARIANTS}
                    whileHover={{
                      y: -6,
                      borderColor: '#116D5B',
                      transition: { type: 'spring', stiffness: 360, damping: 24 },
                    }}
                    className="relative flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition-shadow duration-200 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <motion.span
                          variants={STEP_ICON_VARIANTS}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#E6F4F1] text-[#0F766E]"
                        >
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </motion.span>
                        <span className="font-mono text-sm font-bold text-slate-500">
                          STEP {item.step}
                        </span>
                      </div>
                      <h3 className="mt-4 text-lg font-bold text-slate-900">
                        {item.step}. {item.title}
                      </h3>
                      <p className="mt-2 text-base leading-relaxed text-slate-700">
                        {item.description}
                      </p>
                    </div>

                    {index < STEPS.length - 1 && (
                      <>
                        <div
                          className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-[#0F766E] md:hidden"
                          aria-hidden="true"
                        >
                          <span>Next step</span>
                          <ArrowRight className="h-4 w-4" />
                        </div>
                        <span
                          className="pointer-events-none absolute -right-3.5 top-1/2 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[#116D5B]/30 bg-white text-[#0F766E] shadow-sm md:inline-flex"
                          aria-hidden="true"
                        >
                          <ArrowRight className="h-4 w-4" />
                        </span>
                      </>
                    )}
                  </motion.div>
                );
              })}
            </motion.div>
          </div>
        </section>

        {/* 4-Card Problem Grid */}
        <section aria-labelledby="problems-heading" className="space-y-5">
          <div className="space-y-1">
            <h2
              id="problems-heading"
              className="text-2xl font-bold tracking-tight text-slate-900"
            >
              Built for Real Distribution Desks
            </h2>
            <p className="text-base text-slate-700">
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
                  className="animate-card-enter min-w-0 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md"
                >
                  <div className="flex items-start gap-4">
                    <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-[#F8FAFC] text-[#0F766E]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg font-bold text-slate-900">
                        {problem.title}
                      </h3>
                      <p className="mt-2 text-base leading-relaxed text-slate-700">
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

      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-6 sm:flex-row sm:items-center sm:px-6">
          <div className="min-w-0 space-y-1">
            <div className="flex min-w-0 items-center gap-3 text-base text-slate-700">
              <FileSpreadsheet
                className="h-5 w-5 shrink-0 text-[#0F766E]"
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
            className="btn-tactile inline-flex min-h-[56px] w-full shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-[#F8FAFC] px-5 text-base font-semibold text-slate-900 shadow-sm hover:border-[#0F766E] hover:text-[#0F766E] sm:w-auto"
          >
            Event Admin Login
          </Link>
        </div>
      </footer>
    </div>
  );
}
