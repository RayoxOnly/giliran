import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Package,
  PackageCheck,
  RefreshCw,
} from 'lucide-react';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  StatusBadge,
} from '../ui/MotionPrimitives';
import type {
  Event,
  Group,
  Handover,
  Recipient,
  Ticket,
} from '../../types/database';

export interface StockTabProps {
  event: Event;
  groups: Group[];
  recipients: Recipient[];
  tickets: Ticket[];
  handovers: Handover[];
  onRefresh: () => Promise<void>;
}

const POLL_INTERVAL_MS = 30_000;

function formatTimestamp(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const StockTab: React.FC<StockTabProps> = ({
  event,
  groups,
  recipients,
  tickets,
  handovers,
  onRefresh,
}) => {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void onRefresh().finally(() => {
        setLastUpdated(new Date());
      });
    }, POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [onRefresh]);

  const handleManualRefresh = async (): Promise<void> => {
    setIsRefreshing(true);
    try {
      await onRefresh();
      setLastUpdated(new Date());
    } finally {
      setIsRefreshing(false);
    }
  };

  const reservedQuotaCount = useMemo(() => {
    if (!event.reserve_quota) return 0;

    const claimedRecipientIds = new Set<string>();
    const activeRecipientIds = new Set<string>();

    for (const ticket of tickets) {
      if (ticket.status === 'claimed') {
        claimedRecipientIds.add(ticket.recipient_id);
      } else if (ticket.status === 'active') {
        activeRecipientIds.add(ticket.recipient_id);
      }
    }

    let count = 0;
    for (const recipient of recipients) {
      if (
        activeRecipientIds.has(recipient.id) &&
        !claimedRecipientIds.has(recipient.id)
      ) {
        count += 1;
      }
    }
    return count;
  }, [event.reserve_quota, recipients, tickets]);

  const totalHandovers = handovers.length;
  const remainingStock = event.remaining_stock;
  const initialStock = event.initial_stock;
  const unreservedStock = Math.max(0, remainingStock - reservedQuotaCount);

  const stockHealth = useMemo(() => {
    if (remainingStock <= 0) {
      return {
        label: 'Out of Stock',
        variant: 'danger' as const,
        pulse: false,
      };
    }
    if (remainingStock <= Math.max(5, Math.ceil(initialStock * 0.1))) {
      return {
        label: 'Low Stock',
        variant: 'warning' as const,
        pulse: false,
      };
    }
    return {
      label: 'In Stock',
      variant: 'success' as const,
      pulse: true,
    };
  }, [initialStock, remainingStock]);

  const groupProgress = useMemo(() => {
    const claimedTicketIds = new Set(handovers.map((h) => h.ticket_id));
    const ticketByRecipient = new Map<string, Ticket[]>();

    for (const ticket of tickets) {
      const list = ticketByRecipient.get(ticket.recipient_id) ?? [];
      list.push(ticket);
      ticketByRecipient.set(ticket.recipient_id, list);
    }

    return groups.map((group) => {
      const groupRecipients = recipients.filter((r) => r.group_id === group.id);
      let claimedCount = 0;
      let activeCount = 0;

      for (const recipient of groupRecipients) {
        const recTickets = ticketByRecipient.get(recipient.id) ?? [];
        const hasClaimed = recTickets.some(
          (t) => t.status === 'claimed' || claimedTicketIds.has(t.id),
        );
        if (hasClaimed) {
          claimedCount += 1;
        } else if (recTickets.some((t) => t.status === 'active')) {
          activeCount += 1;
        }
      }

      return {
        id: group.id,
        name: group.name,
        totalFamilies: groupRecipients.length,
        claimedCount,
        activeCount,
      };
    });
  }, [groups, handovers, recipients, tickets]);

  return (
    <div className="min-w-0 space-y-6">
      <section className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-bold text-slate-900">
                Live Stock &amp; Handovers
              </h2>
              <StatusBadge
                variant={stockHealth.variant}
                label={stockHealth.label}
                pulse={stockHealth.pulse}
              />
            </div>
            <p className="mt-1 hidden text-base text-slate-600 sm:block">
              Monitor remaining aid packages and completed handovers, refreshed
              automatically every 30 seconds.
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 print:hidden sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <div className="flex w-full min-w-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-3 text-sm text-slate-700 sm:w-auto sm:justify-start">
              <Clock className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Last updated:</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatTimestamp(lastUpdated)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={isRefreshing}
              className="btn-tactile inline-flex min-h-[56px] w-full min-w-0 items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-3 text-base font-semibold text-white transition hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              <RefreshCw
                className={`h-5 w-5 print:animate-none ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isRefreshing ? 'Refreshing...' : 'Refresh Now'}
            </button>
          </div>
        </div>

        <div
          className={`mt-6 grid gap-4 ${
            event.reserve_quota ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
          }`}
        >
          <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-5 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
              <Package className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
              Initial Stock
            </div>
            <p className="mt-2 font-mono text-3xl font-bold text-slate-900">
              <AnimatedNumber value={initialStock} />
            </p>
            <p className="mt-1 hidden text-sm text-slate-600 sm:block">
              Total {event.package_type} packages prepared
            </p>
          </div>

          <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-5 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
              <PackageCheck
                className="h-4 w-4 text-[#16A34A]"
                aria-hidden="true"
              />
              Handovers Completed
            </div>
            <p className="mt-2 font-mono text-3xl font-bold text-[#166534]">
              <AnimatedNumber value={totalHandovers} />
            </p>
            <p className="mt-1 hidden text-sm text-slate-600 sm:block">
              Packages handed out at service desks
            </p>
          </div>

          <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-5 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
              <Package className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
              Remaining Stock
            </div>
            <p className="mt-2 font-mono text-3xl font-bold text-slate-900">
              <AnimatedNumber value={remainingStock} />
            </p>
            <p className="mt-1 hidden text-sm text-slate-600 sm:block">
              Packages currently left in inventory
            </p>
          </div>

          {event.reserve_quota && (
            <div className="w-full min-w-0 rounded-2xl border border-[#D97706] bg-[#FEF3C7]/40 p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[#92400E]">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Reserved Quota
              </div>
              <p className="mt-2 font-mono text-3xl font-bold text-[#92400E]">
                <AnimatedNumber value={reservedQuotaCount} />
              </p>
              <p className="mt-1 hidden text-sm text-slate-700 sm:block">
                Unserved families with active coupons ({unreservedStock} unreserved)
              </p>
            </div>
          )}
        </div>

        <div className="mt-6 print:hidden">
          <AnimatedProgressBar
            value={totalHandovers}
            max={initialStock}
            label="Distribution Progress"
          />
        </div>
      </section>

      <section className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-8">
        <h3 className="text-lg font-bold text-slate-900">
          Distribution by Community Group
        </h3>
        <p className="mt-1 hidden text-base text-slate-600 sm:block">
          Track how many families in each group have claimed their package versus
          still waiting.
        </p>

        {groupProgress.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-6 text-center text-base text-slate-600">
            No community groups created yet.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-300">
            <table className="min-w-full divide-y divide-slate-200 text-left text-base">
              <thead className="bg-[#F8FAFC] text-sm font-semibold text-slate-700">
                <tr>
                  <th className="px-4 py-3">Group</th>
                  <th className="px-4 py-3">Registered Families</th>
                  <th className="px-4 py-3">Claimed</th>
                  <th className="px-4 py-3">Pending Active Coupons</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {groupProgress.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {row.name}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-800">
                      <AnimatedNumber value={row.totalFamilies} />
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#166534]">
                      <AnimatedNumber value={row.claimedCount} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-800">
                      <AnimatedNumber value={row.activeCount} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
