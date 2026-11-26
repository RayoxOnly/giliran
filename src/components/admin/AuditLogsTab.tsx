import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  ShieldAlert,
} from 'lucide-react';
import type { AuditLog, ServiceTable } from '../../types/database';

export interface AuditLogsTabProps {
  auditLogs: AuditLog[];
  serviceTables: ServiceTable[];
}

type AuditFilter = 'all' | 'success' | 'rejected' | 'duplicate';

const REJECTED_RESULTS = new Set([
  'revoked',
  'wrong_table',
  'rejected',
  'out_of_stock',
]);

function formatLogTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getResultBadge(result: string) {
  const normalized = result.toLowerCase();
  if (normalized === 'success') {
    return {
      label: 'Success',
      classes: 'border-[#16A34A] bg-[#DCFCE7] text-[#166534]',
      icon: CheckCircle2,
    };
  }
  if (normalized === 'duplicate_attempt') {
    return {
      label: 'Duplicate Attempt',
      classes: 'border-[#D97706] bg-[#FEF3C7] text-[#92400E]',
      icon: AlertTriangle,
    };
  }
  if (REJECTED_RESULTS.has(normalized)) {
    return {
      label: result.replace(/_/g, ' '),
      classes: 'border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]',
      icon: ShieldAlert,
    };
  }
  return {
    label: result.replace(/_/g, ' '),
    classes: 'border-slate-300 bg-slate-100 text-slate-800',
    icon: ClipboardList,
  };
}

export const AuditLogsTab: React.FC<AuditLogsTabProps> = ({
  auditLogs,
  serviceTables,
}) => {
  const [activeFilter, setActiveFilter] = useState<AuditFilter>('all');

  const tableNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const table of serviceTables) {
      map.set(table.id, table.name);
    }
    return map;
  }, [serviceTables]);

  const sortedLogs = useMemo(() => {
    return [...auditLogs].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [auditLogs]);

  const counts = useMemo(() => {
    let success = 0;
    let rejected = 0;
    let duplicate = 0;

    for (const log of sortedLogs) {
      const res = log.result.toLowerCase();
      if (res === 'success') success += 1;
      else if (REJECTED_RESULTS.has(res)) rejected += 1;
      else if (res === 'duplicate_attempt') duplicate += 1;
    }

    return {
      all: sortedLogs.length,
      success,
      rejected,
      duplicate,
    };
  }, [sortedLogs]);

  const filteredLogs = useMemo(() => {
    return sortedLogs.filter((log) => {
      const res = log.result.toLowerCase();
      if (activeFilter === 'success') return res === 'success';
      if (activeFilter === 'rejected') return REJECTED_RESULTS.has(res);
      if (activeFilter === 'duplicate') return res === 'duplicate_attempt';
      return true;
    });
  }, [activeFilter, sortedLogs]);

  const filterPills: { id: AuditFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'success', label: 'Success', count: counts.success },
    { id: 'rejected', label: 'Rejected', count: counts.rejected },
    { id: 'duplicate', label: 'Duplicate Attempts', count: counts.duplicate },
  ];

  return (
    <section className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900">
            Event Audit Trail
          </h2>
          <p className="mt-1 hidden text-base text-slate-600 sm:block">
            Review a timestamped record of every handover, rejected scan, and
            admin action across all tables.
          </p>
        </div>
      </div>

      <div
        className="mt-4 flex gap-2 overflow-x-auto no-scrollbar pb-1 sm:mt-6 sm:flex-wrap sm:gap-2.5 sm:pb-0"
        role="tablist"
        aria-label="Filter audit logs by result"
      >
        {filterPills.map((pill) => {
          const isSelected = activeFilter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveFilter(pill.id)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2 text-base font-semibold transition sm:min-h-[56px] sm:py-2.5 ${
                isSelected
                  ? 'border-[#0F766E] bg-[#0F766E] text-white'
                  : 'border-slate-300 bg-[#F8FAFC] text-slate-800 hover:bg-slate-100'
              }`}
            >
              <span>{pill.label}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-sm font-bold ${
                  isSelected
                    ? 'bg-white/20 text-white'
                    : 'bg-white text-slate-700'
                }`}
              >
                {pill.count}
              </span>
            </button>
          );
        })}
      </div>

      {filteredLogs.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-8 text-center text-base text-slate-600">
          No audit log entries match this filter.
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-300">
          <table className="min-w-full divide-y divide-slate-200 text-left text-base">
            <thead className="bg-[#F8FAFC] text-sm font-semibold text-slate-700">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Service Table</th>
                <th className="px-4 py-3">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredLogs.map((log) => {
                const badge = getResultBadge(log.result);
                const BadgeIcon = badge.icon;
                const tableName = log.service_table_id
                  ? (tableNameById.get(log.service_table_id) ?? 'Unknown Table')
                  : 'Admin / Event';

                return (
                  <tr key={log.id} className="hover:bg-[#F8FAFC]">
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-sm text-slate-700">
                      {formatLogTimestamp(log.created_at)}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-900">
                      {log.actor}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-sm text-slate-800">
                      {log.action}
                    </td>
                    <td className="px-4 py-3.5 text-slate-800">{tableName}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold capitalize ${badge.classes}`}
                      >
                        <BadgeIcon className="h-4 w-4" aria-hidden="true" />
                        {badge.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
