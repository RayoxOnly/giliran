import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CopyCheck,
  FileSpreadsheet,
  KeyRound,
  PackageCheck,
  QrCode,
  ScanLine,
  Users,
} from 'lucide-react';
import { Logo } from '../components/Logo';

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
  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F8FAFC] text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <Link to="/" aria-label="GILIRAN home" className="inline-flex min-h-11 shrink-0 items-center">
            <Logo />
          </Link>
          <Link
            to="/login"
            className="btn-tactile inline-flex min-h-11 items-center justify-center rounded-lg bg-[#0F766E] px-4 text-sm font-semibold text-white hover:bg-[#115E59] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] sm:min-h-[56px] sm:px-5 sm:text-base"
          >
            Sign In as Admin
          </Link>
        </div>
      </header>

      <main className="animate-page-enter mx-auto max-w-6xl space-y-10 px-4 py-8 sm:space-y-12 sm:px-6 sm:py-14">
        {/* Hero Section */}
        <section
          aria-labelledby="hero-heading"
          className="animate-card-enter grid gap-8 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-10 lg:grid-cols-12 lg:items-center"
        >
          <div className="min-w-0 space-y-6 lg:col-span-7">
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#0F766E]/30 bg-[#0F766E]/10 px-3.5 py-1.5 text-sm font-semibold text-[#0F766E]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Civic &amp; Community Distribution Triage</span>
            </div>

            <h1
              id="hero-heading"
              className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[2.5rem] lg:leading-tight"
            >
              Everyone gets their turn, once, on time.
            </h1>

            <p className="text-base leading-relaxed text-slate-700 sm:text-lg">
              GILIRAN helps local organizers run orderly food, aid, and supply
              distributions with single-use digital coupons. Event Admins set up
              pickup windows, track stock counts, and issue 6-character codes or
              QR passes for every registered household. Table Staff scan and
              confirm each hand-over in seconds, even on busy distribution days.
            </p>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                to="/login"
                className="btn-tactile inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-6 text-base font-semibold text-white hover:bg-[#115E59] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] sm:w-auto"
              >
                <span>Sign In as Admin</span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-4 py-3 text-base text-slate-700">
              <strong className="font-semibold text-slate-900">
                Table Staff:
              </strong>{' '}
              Table Staff do not need an account—open the desk link shared by
              your Event Admin.
            </div>
          </div>

          {/* Sample Coupon Stub Card */}
          <div className="min-w-0 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-4">
                <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
                  <QrCode className="h-4 w-4 shrink-0 text-[#0F766E]" aria-hidden="true" />
                  <span>Sample Pickup Stub</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0F766E] px-3 py-1 text-sm font-semibold text-white">
                  Ready to Claim
                </span>
              </div>

              <div className="mt-5 space-y-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-slate-600">
                    Coupon Code
                  </span>
                  <span className="font-mono text-2xl font-bold tracking-widest text-slate-900">
                    K7M4P2
                  </span>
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

              <p className="mt-4 text-sm text-slate-600">
                Single-use pass verified at the table desk. Marks as claimed
                immediately after hand-over.
              </p>
            </div>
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

          <div className="grid gap-5 md:grid-cols-3">
            {STEPS.map((item, index) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="animate-card-enter relative flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0F766E]/40 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F766E]/10 text-[#0F766E]">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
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
                        className="pointer-events-none absolute -right-3.5 top-1/2 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-[#0F766E] shadow-sm md:inline-flex"
                        aria-hidden="true"
                      >
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </>
                  )}
                </div>
              );
            })}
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
