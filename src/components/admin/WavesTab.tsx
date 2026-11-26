import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Link2,
  RefreshCw,
  Save,
  ShieldOff,
  Sparkles,
  Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Event, Group, ServiceTable } from '../../types/database';

export interface WavesTabProps {
  event: Event;
  groups: Group[];
  serviceTables: ServiceTable[];
  onRefresh: () => Promise<void>;
}

interface GroupDraft {
  wave_start: string;
  wave_end: string;
  service_table_id: string;
}

function normalizeTimeInput(value: string | null | undefined): string {
  if (!value) return '';
  const match = value.match(/^(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

function parseTimeToMinutes(value: string): number | null {
  if (!value) return null;
  const parts = value.split(':');
  if (parts.length < 2) return null;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function clampUtilization(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0.8;
  if (value > 1) return 1;
  return Math.round(value * 100) / 100;
}

function buildInitialDrafts(groups: Group[]): Record<string, GroupDraft> {
  const drafts: Record<string, GroupDraft> = {};
  for (const group of groups) {
    drafts[group.id] = {
      wave_start: normalizeTimeInput(group.wave_start),
      wave_end: normalizeTimeInput(group.wave_end),
      service_table_id: group.service_table_id ?? '',
    };
  }
  return drafts;
}

function getTableLinksStorageKey(eventId: string): string {
  return `giliran_table_links_${eventId}`;
}

function readStoredTableLinks(eventId: string): Record<string, string> {
  try {
    const raw = window.sessionStorage.getItem(getTableLinksStorageKey(eventId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value.trim()) {
        result[key] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeStoredTableLinks(
  eventId: string,
  links: Record<string, string>,
): void {
  try {
    const key = getTableLinksStorageKey(eventId);
    if (Object.keys(links).length === 0) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(links));
    }
  } catch {
    // Ignore sessionStorage errors in restricted browser contexts
  }
}

function extractRawToken(data: unknown): string | null {
  if (typeof data === 'string' && data.trim()) {
    return data.trim();
  }
  if (Array.isArray(data) && data.length > 0) {
    return extractRawToken(data[0]);
  }
  if (data && typeof data === 'object' && 'raw_token' in data) {
    const token = (data as { raw_token?: unknown }).raw_token;
    if (typeof token === 'string' && token.trim()) {
      return token.trim();
    }
  }
  return null;
}

export function WavesTab({
  event,
  groups,
  serviceTables,
  onRefresh,
}: WavesTabProps): React.ReactElement {
  const initialUtil = clampUtilization(event.utilization_factor ?? 0.8);
  const [utilizationInput, setUtilizationInput] = useState<string>(
    String(initialUtil),
  );
  const [drafts, setDrafts] = useState<Record<string, GroupDraft>>(() =>
    buildInitialDrafts(groups),
  );
  const [isSavingFactor, setIsSavingFactor] = useState(false);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [tableTokens, setTableTokens] = useState<Record<string, string>>(() =>
    readStoredTableLinks(event.id),
  );
  const [busyTableAction, setBusyTableAction] = useState<{
    tableId: string;
    action: 'generate' | 'revoke';
  } | null>(null);
  const [copiedTableId, setCopiedTableId] = useState<string | null>(null);
  const [linkFeedback, setLinkFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    setUtilizationInput(String(clampUtilization(event.utilization_factor ?? 0.8)));
  }, [event.utilization_factor]);

  useEffect(() => {
    setDrafts(buildInitialDrafts(groups));
  }, [groups]);

  useEffect(() => {
    setTableTokens(readStoredTableLinks(event.id));
    setLinkFeedback(null);
    setCopiedTableId(null);
  }, [event.id]);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const parsedUtil = Number(utilizationInput);
  const isUtilValid =
    utilizationInput.trim() !== '' &&
    Number.isFinite(parsedUtil) &&
    parsedUtil > 0 &&
    parsedUtil <= 1;

  const effectiveUtil = isUtilValid
    ? parsedUtil
    : clampUtilization(event.utilization_factor ?? 0.8);

  const minutesPerPerson = Math.max(0.5, event.minutes_per_person || 1);

  const totalFamilies = useMemo(
    () => groups.reduce((sum, g) => sum + (g.family_count || 0), 0),
    [groups],
  );

  const hourlyCapacityPerTable = 60 / minutesPerPerson;
  const singleTableTotalEstimate =
    (totalFamilies * minutesPerPerson) / effectiveUtil;

  const getRequiredMinutes = (familyCount: number): number =>
    (familyCount * minutesPerPerson) / effectiveUtil;

  const handleUtilizationBlur = async () => {
    if (!isUtilValid) {
      return;
    }
    const normalized = Math.round(parsedUtil * 100) / 100;
    setUtilizationInput(String(normalized));

    if (normalized === event.utilization_factor) {
      return;
    }

    if (!supabase) {
      setFeedback({
        type: 'error',
        message: 'Database connection is not configured.',
      });
      return;
    }

    setIsSavingFactor(true);
    setFeedback(null);
    const { error } = await supabase
      .from('events')
      .update({ utilization_factor: normalized })
      .eq('id', event.id);

    setIsSavingFactor(false);

    if (error) {
      setFeedback({
        type: 'error',
        message: `Could not update utilization factor: ${error.message}`,
      });
      return;
    }

    await onRefresh();
    setFeedback({
      type: 'success',
      message: `Utilization factor updated to ${normalized}.`,
    });
  };

  const handleDraftChange = (
    groupId: string,
    field: keyof GroupDraft,
    value: string,
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [groupId]: {
        ...(prev[groupId] ?? {
          wave_start: '',
          wave_end: '',
          service_table_id: '',
        }),
        [field]: value,
      },
    }));
  };

  const handleAutoSuggestWaves = () => {
    setFeedback(null);

    if (groups.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Add at least one group before auto-suggesting waves.',
      });
      return;
    }

    if (serviceTables.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Add at least one service table before auto-suggesting waves.',
      });
      return;
    }

    const startOfDayMinutes = 8 * 60; // 08:00
    const tableNextStart = serviceTables.map(() => startOfDayMinutes);

    // Balance largest groups first across available tables
    const sortedGroups = [...groups].sort(
      (a, b) => (b.family_count || 0) - (a.family_count || 0),
    );

    const nextDrafts: Record<string, GroupDraft> = { ...drafts };

    for (const group of sortedGroups) {
      let bestTableIndex = 0;
      for (let i = 1; i < tableNextStart.length; i += 1) {
        if (tableNextStart[i] < tableNextStart[bestTableIndex]) {
          bestTableIndex = i;
        }
      }

      const requiredMin = getRequiredMinutes(group.family_count || 0);
      // Round up to clean 5-minute increments, minimum equal to required minutes (at least 5 min)
      const slotMinutes = Math.max(5, Math.ceil(requiredMin / 5) * 5);
      const startMin = tableNextStart[bestTableIndex];
      const endMin = startMin + slotMinutes;

      tableNextStart[bestTableIndex] = endMin;

      nextDrafts[group.id] = {
        service_table_id: serviceTables[bestTableIndex].id,
        wave_start: formatMinutesToTime(startMin),
        wave_end: formatMinutesToTime(endMin),
      };
    }

    setDrafts(nextDrafts);
    setFeedback({
      type: 'success',
      message:
        'Wave times suggested across all tables. Review any adjustments, then click Save Wave Schedule.',
    });
  };

  const handleSaveSchedule = async () => {
    if (!isUtilValid) {
      setFeedback({
        type: 'error',
        message:
          'Utilization factor must be greater than 0 and at most 1.0 before saving.',
      });
      return;
    }

    if (!supabase) {
      setFeedback({
        type: 'error',
        message: 'Database connection is not configured.',
      });
      return;
    }

    setIsSavingSchedule(true);
    setFeedback(null);

    try {
      const normalizedUtil = Math.round(parsedUtil * 100) / 100;
      const { error: eventError } = await supabase
        .from('events')
        .update({ utilization_factor: normalizedUtil })
        .eq('id', event.id);

      if (eventError) {
        throw new Error(eventError.message);
      }

      const groupUpdates = groups.map((group) => {
        const draft = drafts[group.id] ?? {
          wave_start: '',
          wave_end: '',
          service_table_id: '',
        };
        return supabase!
          .from('groups')
          .update({
            wave_start: draft.wave_start || null,
            wave_end: draft.wave_end || null,
            service_table_id: draft.service_table_id || null,
          })
          .eq('id', group.id);
      });

      const results = await Promise.all(groupUpdates);
      const failed = results.find((res) => res.error);
      if (failed?.error) {
        throw new Error(failed.error.message);
      }

      await onRefresh();
      setFeedback({
        type: 'success',
        message: 'Wave schedule and utilization factor saved.',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save wave schedule.';
      setFeedback({
        type: 'error',
        message,
      });
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleGenerateDeskLink = async (table: ServiceTable) => {
    if (!supabase) {
      setLinkFeedback({
        type: 'error',
        message: 'Database connection is not configured.',
      });
      return;
    }

    setBusyTableAction({ tableId: table.id, action: 'generate' });
    setLinkFeedback(null);

    try {
      const { data, error } = await supabase.rpc('rotate_table_link', {
        p_table_id: table.id,
      });

      if (error) {
        throw new Error(error.message);
      }

      const rawToken = extractRawToken(data);
      if (!rawToken) {
        throw new Error('Server did not return a desk link token.');
      }

      setTableTokens((prev) => {
        const next = { ...prev, [table.id]: rawToken };
        writeStoredTableLinks(event.id, next);
        return next;
      });

      await onRefresh();
      setLinkFeedback({
        type: 'success',
        message: `Desk link generated for ${table.name}.`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate desk link.';
      setLinkFeedback({
        type: 'error',
        message,
      });
    } finally {
      setBusyTableAction(null);
    }
  };

  const handleCopyDeskLink = async (tableId: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedTableId(tableId);
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopiedTableId((current) => (current === tableId ? null : current));
      }, 2000);
    } catch {
      setLinkFeedback({
        type: 'error',
        message: 'Could not copy link to clipboard. Please copy the URL manually.',
      });
    }
  };

  const handleRevokeDeskLink = async (table: ServiceTable) => {
    if (!supabase) {
      setLinkFeedback({
        type: 'error',
        message: 'Database connection is not configured.',
      });
      return;
    }

    setBusyTableAction({ tableId: table.id, action: 'revoke' });
    setLinkFeedback(null);

    try {
      const { error } = await supabase
        .from('service_tables')
        .update({
          link_status: 'revoked',
          link_token_hash: null,
        })
        .eq('id', table.id);

      if (error) {
        throw new Error(error.message);
      }

      setTableTokens((prev) => {
        const next = { ...prev };
        delete next[table.id];
        writeStoredTableLinks(event.id, next);
        return next;
      });

      if (copiedTableId === table.id) {
        setCopiedTableId(null);
      }

      await onRefresh();
      setLinkFeedback({
        type: 'success',
        message: `Desk link revoked for ${table.name}.`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to revoke desk link.';
      setLinkFeedback({
        type: 'error',
        message,
      });
    } finally {
      setBusyTableAction(null);
    }
  };

  const evaluateGroupStatus = (group: Group) => {
    const draft = drafts[group.id] ?? {
      wave_start: '',
      wave_end: '',
      service_table_id: '',
    };
    const requiredMin = Math.ceil(getRequiredMinutes(group.family_count || 0));
    const startMin = parseTimeToMinutes(draft.wave_start);
    const endMin = parseTimeToMinutes(draft.wave_end);

    if (startMin === null || endMin === null) {
      return {
        isWarning: true,
        requiredMin,
        assignedMin: null as number | null,
        label: 'Missing wave times',
      };
    }

    const assignedMin = endMin - startMin;
    if (assignedMin <= 0) {
      return {
        isWarning: true,
        requiredMin,
        assignedMin,
        label: 'End time must be after start',
      };
    }

    if (assignedMin < requiredMin) {
      return {
        isWarning: true,
        requiredMin,
        assignedMin,
        label: `Short by ${requiredMin - assignedMin} min`,
      };
    }

    return {
      isWarning: false,
      requiredMin,
      assignedMin,
      label: `OK (${assignedMin} min assigned)`,
    };
  };

  const warningCount = groups.filter((g) => evaluateGroupStatus(g).isWarning).length;

  return (
    <div className="min-w-0 space-y-6 font-['Plus_Jakarta_Sans',sans-serif] text-base text-slate-900">
      {/* Helper Banner */}
      <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <h2 className="text-xl font-bold text-slate-900">
              Waves &amp; Tables
            </h2>
            <p className="hidden text-base text-slate-700 sm:block">
              Plan arrival waves so families do not crowd the tables. Adjust times
              freely—the system warns you if a group needs more time than
              assigned.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-3">
            <button
              type="button"
              onClick={handleAutoSuggestWaves}
              disabled={isSavingSchedule}
              className="inline-flex min-h-[56px] w-full min-w-0 items-center justify-center gap-2 rounded-lg border border-[#0F766E] bg-white px-5 py-3 text-base font-semibold text-[#0F766E] transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              <Sparkles className="h-5 w-5" aria-hidden="true" />
              Auto-Suggest Waves
            </button>
            <button
              type="button"
              onClick={handleSaveSchedule}
              disabled={isSavingSchedule || !isUtilValid}
              className="inline-flex min-h-[56px] w-full min-w-0 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {isSavingSchedule ? (
                <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-5 w-5" aria-hidden="true" />
              )}
              Save Wave Schedule
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-4 flex items-center gap-3 rounded-lg border px-4 py-3 text-base font-medium ${
              feedback.type === 'error'
                ? 'border-red-300 bg-[#FEE2E2] text-[#DC2626]'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>

      {/* Capacity Formula Box & Utilization Factor */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5 lg:col-span-2">
          <div className="mb-4 flex items-center gap-2">
            <Calculator className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-slate-900">
              Capacity Formula Box
            </h3>
          </div>

          <div className="space-y-3">
            <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-semibold text-slate-700">
                  Hourly Capacity per Table
                </div>
                <div className="font-['JetBrains_Mono',monospace] text-sm text-slate-600">
                  60 / minutes_per_person ({minutesPerPerson} min)
                </div>
              </div>
              <div className="font-['JetBrains_Mono',monospace] text-lg font-bold tabular-nums text-[#0F766E]">
                {hourlyCapacityPerTable.toFixed(1)} families/hr
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-semibold text-slate-700">
                  Group Service Time (min)
                </div>
                <div className="font-['JetBrains_Mono',monospace] text-sm text-slate-600">
                  (family_count × {minutesPerPerson}) / {effectiveUtil}
                </div>
              </div>
              <div className="font-['JetBrains_Mono',monospace] text-base font-semibold tabular-nums text-slate-800">
                {(minutesPerPerson / effectiveUtil).toFixed(2)} min/family
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-semibold text-slate-700">
                  Single-Table Total Estimate
                </div>
                <div className="font-['JetBrains_Mono',monospace] text-sm text-slate-600">
                  ({totalFamilies} total_families × {minutesPerPerson}) /{' '}
                  {effectiveUtil}
                </div>
              </div>
              <div className="font-['JetBrains_Mono',monospace] text-lg font-bold tabular-nums text-slate-900">
                {Math.ceil(singleTableTotalEstimate)} min (
                {(singleTableTotalEstimate / 60).toFixed(1)} hr)
              </div>
            </div>
          </div>
        </div>

        {/* Utilization Factor Card */}
        <div className="flex w-full min-w-0 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <div className="space-y-3">
            <label
              htmlFor="utilization-factor-input"
              className="block text-lg font-bold text-slate-900"
            >
              Utilization Factor
            </label>
            <p className="hidden text-sm text-slate-600 sm:block">
              Buffer for breaks and handovers (default{' '}
              <span className="font-['JetBrains_Mono',monospace] font-semibold">
                0.8
              </span>
              ). Must be above 0 and up to 1.0.
            </p>
            <div className="flex items-center gap-3">
              <input
                id="utilization-factor-input"
                type="number"
                step="0.05"
                min="0.05"
                max="1"
                value={utilizationInput}
                onChange={(e) => setUtilizationInput(e.target.value)}
                onBlur={handleUtilizationBlur}
                className={`min-h-[48px] w-full min-w-0 rounded-lg border px-3 py-2 font-['JetBrains_Mono',monospace] text-lg font-semibold tabular-nums focus:outline-none focus:ring-2 ${
                  isUtilValid
                    ? 'border-slate-300 bg-white text-slate-900 focus:border-[#0F766E] focus:ring-[#0F766E]/20'
                    : 'border-[#DC2626] bg-[#FEE2E2] text-[#DC2626] focus:border-[#DC2626] focus:ring-red-200'
                }`}
              />
            </div>
            {!isUtilValid && (
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[#DC2626]">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                Enter a value &gt; 0 and &le; 1.0
              </p>
            )}
            {isSavingFactor && (
              <p className="text-sm text-slate-600">Saving factor...</p>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Active Tables
              </div>
              <div className="font-['JetBrains_Mono',monospace] text-lg font-bold tabular-nums text-slate-900">
                {serviceTables.length}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Total Families
              </div>
              <div className="font-['JetBrains_Mono',monospace] text-lg font-bold tabular-nums text-slate-900">
                {totalFamilies}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Editable Schedule Table */}
      <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-slate-900">
              Group Wave Schedule ({groups.length})
            </h3>
          </div>
          {groups.length > 0 && (
            <div>
              {warningCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-3 py-1 text-sm font-semibold text-[#DC2626]">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  {warningCount}{' '}
                  {warningCount === 1 ? 'group needs' : 'groups need'} attention
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  All waves have enough time
                </span>
              )}
            </div>
          )}
        </div>

        {groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-center text-slate-600">
            <Users className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="text-base font-medium text-slate-700">
              No groups added yet.
            </p>
            <p className="text-sm text-slate-500">
              Import or add recipient groups first to plan arrival waves.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700">
                  <th className="px-4 py-3">Group Name</th>
                  <th className="px-4 py-3">Families</th>
                  <th className="px-4 py-3">Required Time</th>
                  <th className="px-4 py-3">Assigned Table</th>
                  <th className="px-4 py-3">Wave Start</th>
                  <th className="px-4 py-3">Wave End</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {groups.map((group) => {
                  const draft = drafts[group.id] ?? {
                    wave_start: '',
                    wave_end: '',
                    service_table_id: '',
                  };
                  const status = evaluateGroupStatus(group);

                  return (
                    <tr
                      key={group.id}
                      className={
                        status.isWarning
                          ? 'bg-red-50/40'
                          : 'bg-white hover:bg-slate-50/70'
                      }
                    >
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {group.name}
                      </td>
                      <td className="px-4 py-3 font-['JetBrains_Mono',monospace] tabular-nums text-slate-800">
                        {group.family_count}
                      </td>
                      <td className="px-4 py-3 font-['JetBrains_Mono',monospace] font-semibold tabular-nums text-slate-900">
                        {status.requiredMin} min
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Assigned table for ${group.name}`}
                          value={draft.service_table_id}
                          onChange={(e) =>
                            handleDraftChange(
                              group.id,
                              'service_table_id',
                              e.target.value,
                            )
                          }
                          className="min-h-[44px] w-full min-w-[160px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                        >
                          <option value="">Unassigned</option>
                          {serviceTables.map((table) => (
                            <option key={table.id} value={table.id}>
                              {table.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="time"
                          aria-label={`Wave start for ${group.name}`}
                          value={draft.wave_start}
                          onChange={(e) =>
                            handleDraftChange(
                              group.id,
                              'wave_start',
                              e.target.value,
                            )
                          }
                          className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 font-['JetBrains_Mono',monospace] text-base tabular-nums text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="time"
                          aria-label={`Wave end for ${group.name}`}
                          value={draft.wave_end}
                          onChange={(e) =>
                            handleDraftChange(
                              group.id,
                              'wave_end',
                              e.target.value,
                            )
                          }
                          className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 font-['JetBrains_Mono',monospace] text-base tabular-nums text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                        />
                      </td>
                      <td className="px-4 py-3">
                        {status.isWarning ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-3 py-1.5 text-sm font-semibold text-[#DC2626]">
                            <AlertTriangle
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            {status.label}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-sm font-semibold text-emerald-800">
                            <CheckCircle2
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            {status.label}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Staff Desk Links */}
      <div className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex flex-col gap-1 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-slate-900">
              Staff Desk Links ({serviceTables.length})
            </h3>
          </div>
          <p className="hidden text-base text-slate-700 sm:block">
            Generate a private link for each table so volunteers can open their
            desk scanner without logging in, and revoke it anytime.
          </p>
        </div>

        {linkFeedback && (
          <div
            role="status"
            className={`mb-4 flex items-center gap-3 rounded-lg border px-4 py-3 text-base font-medium ${
              linkFeedback.type === 'error'
                ? 'border-red-300 bg-[#FEE2E2] text-[#DC2626]'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
            }`}
          >
            {linkFeedback.type === 'error' ? (
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            )}
            <span>{linkFeedback.message}</span>
          </div>
        )}

        {serviceTables.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-8 text-center text-slate-600">
            <Link2 className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="text-base font-medium text-slate-700">
              No service tables configured yet.
            </p>
            <p className="text-sm text-slate-500">
              Add service tables to this event to generate staff desk links.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {serviceTables.map((table) => {
              const rawToken = tableTokens[table.id];
              const isActive = table.link_status === 'active';
              const isBusy = busyTableAction?.tableId === table.id;
              const isGenerating =
                isBusy && busyTableAction?.action === 'generate';
              const isRevoking = isBusy && busyTableAction?.action === 'revoke';
              const deskUrl =
                isActive && rawToken
                  ? `${window.location.origin}/desk?t=${rawToken}`
                  : null;
              const isCopied = copiedTableId === table.id;

              return (
                <div
                  key={table.id}
                  className="w-full min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 shadow-sm"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-lg font-bold text-slate-900">
                        {table.name}
                      </span>
                      {isActive ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800">
                          <CheckCircle2
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-3 py-1 text-sm font-semibold text-[#DC2626]">
                          <ShieldOff
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          Revoked
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-3">
                      <button
                        type="button"
                        onClick={() => handleGenerateDeskLink(table)}
                        disabled={isBusy}
                        className="inline-flex min-h-[56px] w-full min-w-0 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                      >
                        {isGenerating ? (
                          <RefreshCw
                            className="h-5 w-5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <KeyRound className="h-5 w-5" aria-hidden="true" />
                        )}
                        Generate Desk Link
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRevokeDeskLink(table)}
                        disabled={isBusy || !isActive}
                        className="inline-flex min-h-[56px] w-full min-w-0 items-center justify-center gap-2 rounded-lg border border-red-300 bg-white px-5 py-3 text-base font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                      >
                        {isRevoking ? (
                          <RefreshCw
                            className="h-5 w-5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <ShieldOff className="h-5 w-5" aria-hidden="true" />
                        )}
                        Revoke Link
                      </button>
                    </div>
                  </div>

                  {deskUrl ? (
                    <div className="mt-4 flex flex-col gap-3 rounded-lg border border-slate-300 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1 overflow-x-auto">
                        <code className="block break-all font-['JetBrains_Mono',monospace] text-sm text-slate-800">
                          {deskUrl}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyDeskLink(table.id, deskUrl)}
                        className="inline-flex min-h-[56px] w-full min-w-0 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#0F766E] bg-white px-5 py-3 text-base font-semibold text-[#0F766E] transition-colors hover:bg-teal-50 sm:w-auto"
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-5 w-5" aria-hidden="true" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="h-5 w-5" aria-hidden="true" />
                            Copy Link
                          </>
                        )}
                      </button>
                    </div>
                  ) : isActive ? (
                    <p className="mt-3 text-sm text-slate-600">
                      Link is active. Click{' '}
                      <span className="font-semibold text-slate-800">
                        Generate Desk Link
                      </span>{' '}
                      to rotate and reveal a new URL for this session.
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default WavesTab;
