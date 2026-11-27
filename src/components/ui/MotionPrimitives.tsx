import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  ShieldCheck,
} from 'lucide-react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface AnimatedNumberProps {
  value: number;
  durationMs?: number;
  className?: string;
}

export function AnimatedNumber({
  value,
  durationMs = 300,
  className = '',
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState<number>(value);
  const previousValueRef = useRef<number>(value);

  useEffect(() => {
    const startValue = previousValueRef.current;
    previousValueRef.current = value;

    if (startValue === value || durationMs <= 0 || prefersReducedMotion()) {
      setDisplayValue(value);
      return;
    }

    let rafId = 0;
    let startTime: number | null = null;

    const tick = (timestamp: number) => {
      if (startTime === null) {
        startTime = timestamp;
      }
      const elapsed = timestamp - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startValue + (value - startValue) * eased;

      setDisplayValue(Number.isInteger(value) ? Math.round(current) : current);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setDisplayValue(value);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [value, durationMs]);

  return <span className={`tabular-nums ${className}`}>{displayValue}</span>;
}

export interface AnimatedProgressBarProps {
  value: number;
  max: number;
  label?: string;
  colorClass?: string;
  className?: string;
}

export function AnimatedProgressBar({
  value,
  max,
  label,
  colorClass = 'bg-gradient-to-r from-[#0F5C4D] to-[#157F6B]',
  className = '',
}: AnimatedProgressBarProps) {
  const shouldReduceMotion = useReducedMotion();
  const safeMax = max > 0 ? max : 1;
  const percentage = Math.min(100, Math.max(0, (value / safeMax) * 100));

  return (
    <div className={`w-full ${className}`}>
      {label ? (
        <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-600">
          <span>{label}</span>
          <span className="tabular-nums text-slate-900">
            {value} / {max}
          </span>
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-label={label ?? 'Progress'}
        className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <motion.div
          className={`h-full rounded-full print:animate-none ${colorClass}`}
          initial={shouldReduceMotion ? { width: `${percentage}%` } : { width: '0%' }}
          animate={{ width: `${percentage}%` }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.55, ease: [0.22, 1, 0.36, 1] }
          }
        />
      </div>
    </div>
  );
}

export type StatusBadgeVariant =
  | 'success'
  | 'danger'
  | 'warning'
  | 'neutral'
  | 'teal';

export interface StatusBadgeProps {
  variant: StatusBadgeVariant;
  label: string;
  pulse?: boolean;
  className?: string;
}

const BADGE_STYLES: Record<
  StatusBadgeVariant,
  {
    container: string;
    dot: string;
    ring: string;
    Icon: typeof CheckCircle2;
  }
> = {
  success: {
    container: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dot: 'bg-emerald-600',
    ring: 'bg-emerald-500',
    Icon: CheckCircle2,
  },
  danger: {
    container: 'border-red-200 bg-red-50 text-red-800',
    dot: 'bg-red-600',
    ring: 'bg-red-500',
    Icon: AlertOctagon,
  },
  warning: {
    container: 'border-amber-200 bg-amber-50 text-amber-800',
    dot: 'bg-amber-600',
    ring: 'bg-amber-500',
    Icon: AlertTriangle,
  },
  neutral: {
    container: 'border-slate-200 bg-slate-100 text-slate-700',
    dot: 'bg-slate-500',
    ring: 'bg-slate-400',
    Icon: CircleDot,
  },
  teal: {
    container: 'border-teal-200 bg-teal-50 text-[#0F766E]',
    dot: 'bg-[#0F766E]',
    ring: 'bg-[#0F766E]',
    Icon: ShieldCheck,
  },
};

export function StatusBadge({
  variant,
  label,
  pulse = false,
  className = '',
}: StatusBadgeProps) {
  const style = BADGE_STYLES[variant];
  const Icon = style.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-tight ${style.container} ${className}`}
    >
      {pulse ? (
        <span className="relative flex h-2 w-2 items-center justify-center print:hidden">
          <span
            aria-hidden="true"
            className={`animate-pulse-ring absolute inline-flex h-full w-full rounded-full ${style.ring}`}
          />
          <span className={`relative inline-flex h-2 w-2 rounded-full ${style.dot}`} />
        </span>
      ) : (
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

export function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div
      className={`rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm ${className}`}
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="skeleton-shimmer h-4 w-28 rounded-md" />
        <div className="skeleton-shimmer h-5 w-16 rounded-full" />
      </div>
      <div className="mt-3 space-y-2">
        <div className="skeleton-shimmer h-4 w-3/4 rounded-md" />
        <div className="skeleton-shimmer h-3 w-1/2 rounded-md" />
      </div>
    </div>
  );
}

export function SkeletonList({
  count = 3,
  className = '',
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading"
      className={`space-y-3 ${className}`}
    >
      {Array.from({ length: count }, (_, idx) => (
        <SkeletonCard key={idx} />
      ))}
    </div>
  );
}

export interface SuccessCheckmarkProps {
  label: string;
  sublabel?: string;
}

export function SuccessCheckmark({ label, sublabel }: SuccessCheckmarkProps) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={
        shouldReduceMotion
          ? { duration: 0 }
          : { type: 'spring', stiffness: 320, damping: 22 }
      }
      className="flex flex-col items-center text-center print:animate-none"
    >
      <div className="relative flex h-16 w-16 items-center justify-center">
        <span
          aria-hidden="true"
          className="animate-pulse-ring absolute inset-0 rounded-full bg-emerald-400/40 print:hidden"
        />
        <motion.div
          initial={shouldReduceMotion ? false : { scale: 0.6 }}
          animate={{ scale: 1 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 380, damping: 20, delay: 0.05 }
          }
          className="relative flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm print:animate-none"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-7 w-7"
            aria-hidden="true"
          >
            <motion.path
              d="M5 13l4 4L19 7"
              initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: 0.12 }
              }
            />
          </svg>
        </motion.div>
      </div>
      <p className="mt-3 text-base font-bold text-slate-900">{label}</p>
      {sublabel ? (
        <p className="mt-1 text-sm text-slate-600">{sublabel}</p>
      ) : null}
    </motion.div>
  );
}
