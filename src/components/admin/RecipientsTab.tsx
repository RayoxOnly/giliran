import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type {
  Event,
  Group,
  GroupInsert,
  Recipient,
  RecipientInsert,
} from '../../types/database';

export interface RecipientsTabProps {
  event: Event;
  groups: Group[];
  recipients: Recipient[];
  onRefresh: () => Promise<void>;
}

interface StagedRow {
  localId: string;
  name: string;
  group: string;
  family_size: number;
  phone: string;
}

type RowStatus = 'valid' | 'missing' | 'duplicate';

interface ValidatedRow extends StagedRow {
  status: RowStatus;
  reason: string;
}

const TEMPLATE_CSV = [
  'name,group,family_size,phone',
  'Siti Aminah,RT 01,4,081234567890',
  'Budi Santoso,RT 02,3,081987654321',
].join('\n');

function createLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function makeDuplicateKey(name: string, group: string): string {
  return `${name.trim().toLowerCase()}\u0000${group.trim().toLowerCase()}`;
}

/**
 * Parses CSV text into a 2D array of strings, handling quoted fields,
 * escaped quotes (""), commas/newlines inside quotes, and UTF-8 BOM.
 */
function parseCsvMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  // Drop trailing completely empty lines (common at EOF)
  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((cell) => cell.trim() === '')
  ) {
    rows.pop();
  }

  return rows;
}

function parseFamilySize(raw: string): number {
  const parsed = Number.parseInt(raw.trim(), 10);
  if (Number.isNaN(parsed) || parsed < 1) {
    return 1;
  }
  return parsed;
}

export function RecipientsTab({
  event,
  groups,
  recipients,
  onRefresh,
}: RecipientsTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [stagedRows, setStagedRows] = useState<StagedRow[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Manual single-recipient add form state
  const [manualName, setManualName] = useState('');
  const [manualGroup, setManualGroup] = useState('');
  const [manualFamilySize, setManualFamilySize] = useState<number>(1);
  const [manualPhone, setManualPhone] = useState('');

  // Collapsible group cards state (collapsed group IDs)
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<string>>(
    () => new Set(),
  );

  // Lookup map: group_id -> group.name
  const groupNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of groups) {
      map.set(g.id, g.name);
    }
    return map;
  }, [groups]);

  // Existing saved (name, group) keys
  const savedKeys = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipients) {
      const groupName = groupNameById.get(r.group_id) ?? '';
      if (r.name.trim() && groupName.trim()) {
        set.add(makeDuplicateKey(r.name, groupName));
      }
    }
    return set;
  }, [recipients, groupNameById]);

  // Validate all staged rows
  const validatedRows: ValidatedRow[] = useMemo(() => {
    const seenInStaging = new Set<string>();

    return stagedRows.map((row) => {
      const trimmedName = row.name.trim();
      const trimmedGroup = row.group.trim();

      if (!trimmedName || !trimmedGroup) {
        return {
          ...row,
          status: 'missing',
          reason: !trimmedName && !trimmedGroup
            ? 'Missing name and group'
            : !trimmedName
              ? 'Missing name'
              : 'Missing group',
        };
      }

      const key = makeDuplicateKey(trimmedName, trimmedGroup);

      if (savedKeys.has(key)) {
        return {
          ...row,
          status: 'duplicate',
          reason: 'Already saved in this group',
        };
      }

      if (seenInStaging.has(key)) {
        return {
          ...row,
          status: 'duplicate',
          reason: 'Duplicate in staged list',
        };
      }

      seenInStaging.add(key);

      return {
        ...row,
        status: 'valid',
        reason: 'Ready to save',
      };
    });
  }, [stagedRows, savedKeys]);

  const validCount = useMemo(
    () => validatedRows.filter((r) => r.status === 'valid').length,
    [validatedRows],
  );
  const attentionCount = validatedRows.length - validCount;

  // Group saved recipients by group
  const groupedSavedRecipients = useMemo(() => {
    const byGroupId = new Map<string, Recipient[]>();
    for (const r of recipients) {
      const list = byGroupId.get(r.group_id);
      if (list) {
        list.push(r);
      } else {
        byGroupId.set(r.group_id, [r]);
      }
    }

    return [...groups]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((group) => ({
        group,
        items: (byGroupId.get(group.id) ?? []).sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      }));
  }, [groups, recipients]);

  function handleDownloadTemplate() {
    const blob = new Blob([TEMPLATE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'recipients-template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function processCsvFile(file: File) {
    setUploadError(null);
    setSaveSuccess(null);

    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setUploadError('Please upload a valid .csv file.');
      return;
    }

    try {
      const text = await file.text();
      const matrix = parseCsvMatrix(text);

      if (matrix.length === 0) {
        setUploadError('The uploaded CSV file is empty.');
        return;
      }

      const headers = matrix[0].map((h) => h.trim().toLowerCase());
      const nameIdx = headers.indexOf('name');
      const groupIdx = headers.indexOf('group');
      const familySizeIdx = headers.indexOf('family_size');
      const phoneIdx = headers.indexOf('phone');

      if (nameIdx === -1 || groupIdx === -1) {
        setUploadError(
          'CSV header must include "name" and "group" columns. Download the template to check the format.',
        );
        return;
      }

      const dataRows = matrix.slice(1);
      if (dataRows.length === 0) {
        setUploadError('The CSV file has headers but no recipient rows.');
        return;
      }

      const parsedRows: StagedRow[] = dataRows.map((cells) => ({
        localId: createLocalId(),
        name: (cells[nameIdx] ?? '').trim(),
        group: (cells[groupIdx] ?? '').trim(),
        family_size:
          familySizeIdx !== -1
            ? parseFamilySize(cells[familySizeIdx] ?? '')
            : 1,
        phone: phoneIdx !== -1 ? (cells[phoneIdx] ?? '').trim() : '',
      }));

      setStagedRows((prev) => [...prev, ...parsedRows]);
    } catch {
      setUploadError('Could not read the CSV file. Please check the file encoding and try again.');
    }
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void processCsvFile(file);
    }
    e.target.value = '';
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processCsvFile(file);
    }
  }

  function handleManualAdd(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    const newRow: StagedRow = {
      localId: createLocalId(),
      name: manualName.trim(),
      group: manualGroup.trim(),
      family_size: manualFamilySize >= 1 ? manualFamilySize : 1,
      phone: manualPhone.trim(),
    };

    setStagedRows((prev) => [...prev, newRow]);
    setManualName('');
    setManualFamilySize(1);
    setManualPhone('');
  }

  function handleUpdateStagedRow(
    localId: string,
    field: keyof Omit<StagedRow, 'localId'>,
    value: string | number,
  ) {
    setStagedRows((prev) =>
      prev.map((row) => {
        if (row.localId !== localId) return row;
        if (field === 'family_size') {
          const num = typeof value === 'number' ? value : Number.parseInt(value, 10);
          return { ...row, family_size: Number.isNaN(num) || num < 1 ? 1 : num };
        }
        return { ...row, [field]: String(value) };
      }),
    );
  }

  function handleRemoveStagedRow(localId: string) {
    setStagedRows((prev) => prev.filter((row) => row.localId !== localId));
  }

  async function handleSaveValidRecipients() {
    setSaveError(null);
    setSaveSuccess(null);

    const rowsToSave = validatedRows.filter((r) => r.status === 'valid');
    if (rowsToSave.length === 0) {
      return;
    }

    const client = supabase;
    if (!client) {
      setSaveError('Database connection is not configured.');
      return;
    }

    setIsSaving(true);

    try {
      // 1. Resolve existing groups (case-insensitive) & create missing ones
      const groupIdByLowerName = new Map<string, string>();
      for (const g of groups) {
        groupIdByLowerName.set(g.name.trim().toLowerCase(), g.id);
      }

      const missingGroupNames = new Map<string, string>();
      for (const row of rowsToSave) {
        const trimmed = row.group.trim();
        const lower = trimmed.toLowerCase();
        if (!groupIdByLowerName.has(lower) && !missingGroupNames.has(lower)) {
          missingGroupNames.set(lower, trimmed);
        }
      }

      if (missingGroupNames.size > 0) {
        const groupInserts: GroupInsert[] = Array.from(
          missingGroupNames.values(),
        ).map((name) => ({
          event_id: event.id,
          name,
          family_count: 0,
        }));

        const { data: insertedGroups, error: groupInsertError } = await client
          .from('groups')
          .insert(groupInserts)
          .select('id, name');

        if (groupInsertError) {
          throw new Error(groupInsertError.message);
        }

        for (const created of (insertedGroups ?? []) as Array<{
          id: string;
          name: string;
        }>) {
          groupIdByLowerName.set(created.name.trim().toLowerCase(), created.id);
        }
      }

      // 2. Insert valid recipients
      const recipientInserts: RecipientInsert[] = rowsToSave.map((row) => {
        const groupId = groupIdByLowerName.get(row.group.trim().toLowerCase());
        if (!groupId) {
          throw new Error(`Could not resolve group "${row.group}".`);
        }
        return {
          event_id: event.id,
          group_id: groupId,
          name: row.name.trim(),
          family_size: row.family_size >= 1 ? row.family_size : 1,
          phone: row.phone.trim() || null,
        };
      });

      const { error: recipientInsertError } = await client
        .from('recipients')
        .insert(recipientInserts);

      if (recipientInsertError) {
        throw new Error(recipientInsertError.message);
      }

      // 3. Update groups.family_count for each affected group
      const existingCountByGroupId = new Map<string, number>();
      for (const r of recipients) {
        existingCountByGroupId.set(
          r.group_id,
          (existingCountByGroupId.get(r.group_id) ?? 0) + 1,
        );
      }

      const addedCountByGroupId = new Map<string, number>();
      for (const rec of recipientInserts) {
        addedCountByGroupId.set(
          rec.group_id,
          (addedCountByGroupId.get(rec.group_id) ?? 0) + 1,
        );
      }

      await Promise.all(
        Array.from(addedCountByGroupId.entries()).map(
          async ([groupId, addedCount]) => {
            const newCount =
              (existingCountByGroupId.get(groupId) ?? 0) + addedCount;
            const { error: updateError } = await client
              .from('groups')
              .update({ family_count: newCount })
              .eq('id', groupId);

            if (updateError) {
              throw new Error(updateError.message);
            }
          },
        ),
      );

      // 4. Refresh parent state & clear saved rows from staging
      const savedLocalIds = new Set(rowsToSave.map((r) => r.localId));
      await onRefresh();
      setStagedRows((prev) =>
        prev.filter((row) => !savedLocalIds.has(row.localId)),
      );
      setSaveSuccess(
        `Saved ${rowsToSave.length} recipient${rowsToSave.length === 1 ? '' : 's'} successfully.`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save recipients.';
      setSaveError(message);
    } finally {
      setIsSaving(false);
    }
  }

  function toggleGroupCollapse(groupId: string) {
    setCollapsedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }

  return (
    <div className="space-y-6 text-base text-slate-900">
      {/* Top Helper & Template Card */}
      <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-900">
              Recipients &amp; Community Groups
            </h2>
            <p className="mt-1 hidden text-base text-slate-600 sm:block">
              Upload your recipient list. We automatically check for duplicate
              names or blank rows before saving.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-base font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 sm:min-h-[56px] sm:w-auto"
          >
            <Download className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
            Download CSV Template
          </button>
        </div>

        {/* CSV Dropzone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`mt-5 rounded-xl border-2 border-dashed p-5 text-center transition-colors sm:mt-6 sm:p-8 ${
            isDragging
              ? 'border-[#0F766E] bg-teal-50/60'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileInputChange}
            className="hidden"
            aria-label="Upload recipient CSV file"
          />
          <FileSpreadsheet
            className="mx-auto h-10 w-10 text-[#0F766E]"
            aria-hidden="true"
          />
          <p className="mt-3 hidden text-base font-semibold text-slate-900 sm:block">
            Drag and drop your CSV file here
          </p>
          <p className="mt-2 hidden text-base text-slate-600 sm:mt-1 sm:block">
            Columns: <span className="font-mono text-sm">name</span>,{' '}
            <span className="font-mono text-sm">group</span>,{' '}
            <span className="font-mono text-sm">family_size</span>,{' '}
            <span className="font-mono text-sm">phone</span>
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 sm:min-h-[56px] sm:w-auto"
          >
            <Upload className="h-5 w-5" aria-hidden="true" />
            Choose CSV File
          </button>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-3 rounded-lg border border-[#DC2626] bg-[#FEE2E2] px-4 py-3 text-base font-medium text-[#DC2626]"
          >
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{uploadError}</span>
          </div>
        )}

        {/* Manual Single-Recipient Add Form */}
        <form
          onSubmit={handleManualAdd}
          className="mt-6 border-t border-slate-200 pt-6"
        >
          <h3 className="text-base font-bold text-slate-900">
            Or Add One Recipient Manually
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="min-w-0">
              <label
                htmlFor="manual-name"
                className="mb-1 block text-sm font-semibold text-slate-700"
              >
                Name *
              </label>
              <input
                id="manual-name"
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="e.g. Siti Aminah"
                className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 sm:min-h-[56px]"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="manual-group"
                className="mb-1 block text-sm font-semibold text-slate-700"
              >
                Group / RT *
              </label>
              <input
                id="manual-group"
                type="text"
                list="existing-groups-datalist"
                value={manualGroup}
                onChange={(e) => setManualGroup(e.target.value)}
                placeholder="e.g. RT 01"
                className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 sm:min-h-[56px]"
              />
              <datalist id="existing-groups-datalist">
                {groups.map((g) => (
                  <option key={g.id} value={g.name} />
                ))}
              </datalist>
            </div>

            <div className="min-w-0">
              <label
                htmlFor="manual-family-size"
                className="mb-1 block text-sm font-semibold text-slate-700"
              >
                Family Size
              </label>
              <input
                id="manual-family-size"
                type="number"
                min={1}
                value={manualFamilySize}
                onChange={(e) => {
                  const val = Number.parseInt(e.target.value, 10);
                  setManualFamilySize(Number.isNaN(val) || val < 1 ? 1 : val);
                }}
                className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 sm:min-h-[56px]"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="manual-phone"
                className="mb-1 block text-sm font-semibold text-slate-700"
              >
                Phone (Optional)
              </label>
              <input
                id="manual-phone"
                type="tel"
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                placeholder="e.g. 08123456789"
                className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 sm:min-h-[56px]"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 sm:min-h-[56px]"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
                Add to List
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Feedback Banners */}
      {saveSuccess && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-[#16A34A] bg-[#DCFCE7] px-5 py-4 text-base font-semibold text-[#16A34A]"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{saveSuccess}</span>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border border-[#DC2626] bg-[#FEE2E2] px-5 py-4 text-base font-semibold text-[#DC2626]"
        >
          <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Pre-Save Staging Table */}
      {validatedRows.length > 0 && (
        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-slate-900">
                Review Before Saving
              </h3>
              <p className="mt-1 text-base font-medium text-slate-700">
                {validCount} valid {validCount === 1 ? 'row' : 'rows'} ready,{' '}
                {attentionCount} {attentionCount === 1 ? 'row' : 'rows'} need
                attention
              </p>
            </div>

            <button
              type="button"
              disabled={validCount === 0 || isSaving}
              onClick={() => void handleSaveValidRecipients()}
              className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 sm:min-h-[56px] sm:w-auto"
            >
              {isSaving ? (
                <>
                  <Loader2
                    className="h-5 w-5 animate-spin"
                    aria-hidden="true"
                  />
                  Saving...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  Save Valid Recipients ({validCount})
                </>
              )}
            </button>
          </div>

          {/* Mobile Staging Cards (< 768px) */}
          <div className="mt-4 space-y-3 md:hidden">
            {validatedRows.map((row) => (
              <article
                key={row.localId}
                className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  {row.status === 'missing' && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-3 py-1 text-sm font-semibold text-[#DC2626]">
                      <AlertCircle
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      {row.reason}
                    </span>
                  )}
                  {row.status === 'duplicate' && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-1 text-sm font-semibold text-[#D97706]">
                      <AlertTriangle
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      {row.reason}
                    </span>
                  )}
                  {row.status === 'valid' && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] px-3 py-1 text-sm font-semibold text-[#16A34A]">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      {row.reason}
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Name
                    </label>
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) =>
                        handleUpdateStagedRow(
                          row.localId,
                          'name',
                          e.target.value,
                        )
                      }
                      aria-label="Recipient name"
                      className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Group / RT
                    </label>
                    <input
                      type="text"
                      value={row.group}
                      onChange={(e) =>
                        handleUpdateStagedRow(
                          row.localId,
                          'group',
                          e.target.value,
                        )
                      }
                      aria-label="Recipient group"
                      className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                        Family Size
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={row.family_size}
                        onChange={(e) =>
                          handleUpdateStagedRow(
                            row.localId,
                            'family_size',
                            e.target.value,
                          )
                        }
                        aria-label="Family size"
                        className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                        Phone
                      </label>
                      <input
                        type="tel"
                        value={row.phone}
                        onChange={(e) =>
                          handleUpdateStagedRow(
                            row.localId,
                            'phone',
                            e.target.value,
                          )
                        }
                        placeholder="Optional"
                        aria-label="Phone number"
                        className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveStagedRow(row.localId)}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Remove
                </button>
              </article>
            ))}
          </div>

          {/* Desktop Staging Table (>= 768px) */}
          <div className="mt-4 hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-base">
              <thead>
                <tr className="border-b border-slate-300 text-sm font-bold uppercase tracking-wide text-slate-600">
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3 pr-3">Name</th>
                  <th className="py-3 pr-3">Group / RT</th>
                  <th className="py-3 pr-3">Family Size</th>
                  <th className="py-3 pr-3">Phone</th>
                  <th className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {validatedRows.map((row) => {
                  const rowBg =
                    row.status === 'missing'
                      ? 'bg-[#FEE2E2]/55'
                      : row.status === 'duplicate'
                        ? 'bg-[#FEF3C7]/60'
                        : 'bg-[#DCFCE7]/45';

                  return (
                    <tr key={row.localId} className={rowBg}>
                      <td className="py-3 pr-3 align-middle">
                        {row.status === 'missing' && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-3 py-1 text-sm font-semibold text-[#DC2626]">
                            <AlertCircle
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            {row.reason}
                          </span>
                        )}
                        {row.status === 'duplicate' && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-1 text-sm font-semibold text-[#D97706]">
                            <AlertTriangle
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            {row.reason}
                          </span>
                        )}
                        {row.status === 'valid' && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] px-3 py-1 text-sm font-semibold text-[#16A34A]">
                            <CheckCircle2
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            {row.reason}
                          </span>
                        )}
                      </td>

                      <td className="py-2 pr-3 align-middle">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) =>
                            handleUpdateStagedRow(
                              row.localId,
                              'name',
                              e.target.value,
                            )
                          }
                          aria-label="Recipient name"
                          className="min-h-[44px] w-full min-w-[160px] rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
                        />
                      </td>

                      <td className="py-2 pr-3 align-middle">
                        <input
                          type="text"
                          value={row.group}
                          onChange={(e) =>
                            handleUpdateStagedRow(
                              row.localId,
                              'group',
                              e.target.value,
                            )
                          }
                          aria-label="Recipient group"
                          className="min-h-[44px] w-full min-w-[120px] rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
                        />
                      </td>

                      <td className="py-2 pr-3 align-middle">
                        <input
                          type="number"
                          min={1}
                          value={row.family_size}
                          onChange={(e) =>
                            handleUpdateStagedRow(
                              row.localId,
                              'family_size',
                              e.target.value,
                            )
                          }
                          aria-label="Family size"
                          className="min-h-[44px] w-24 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
                        />
                      </td>

                      <td className="py-2 pr-3 align-middle">
                        <input
                          type="tel"
                          value={row.phone}
                          onChange={(e) =>
                            handleUpdateStagedRow(
                              row.localId,
                              'phone',
                              e.target.value,
                            )
                          }
                          placeholder="Optional"
                          aria-label="Phone number"
                          className="min-h-[44px] w-full min-w-[140px] rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
                        />
                      </td>

                      <td className="py-2 text-right align-middle">
                        <button
                          type="button"
                          onClick={() => handleRemoveStagedRow(row.localId)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Saved Recipients Grouped by Community / RT */}
      <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Users className="h-6 w-6 shrink-0 text-[#0F766E]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-slate-900">
              Saved Recipients by Group
            </h3>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
            {recipients.length} total across {groups.length}{' '}
            {groups.length === 1 ? 'group' : 'groups'}
          </span>
        </div>

        {groupedSavedRecipients.length === 0 ? (
          <div className="py-10 text-center text-base text-slate-600">
            No recipients saved yet. Upload a CSV file or add a recipient above
            to get started.
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {groupedSavedRecipients.map(({ group, items }) => {
              const isCollapsed = collapsedGroupIds.has(group.id);
              return (
                <div
                  key={group.id}
                  className="overflow-hidden rounded-xl border border-slate-300 bg-white"
                >
                  <button
                    type="button"
                    onClick={() => toggleGroupCollapse(group.id)}
                    aria-expanded={!isCollapsed}
                    className="flex min-h-11 w-full items-center justify-between gap-2 bg-slate-50 px-4 py-3 text-left transition-colors hover:bg-slate-100 sm:min-h-[56px] sm:px-5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                      {isCollapsed ? (
                        <ChevronRight
                          className="h-5 w-5 shrink-0 text-slate-600"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          className="h-5 w-5 shrink-0 text-slate-600"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate text-base font-bold text-slate-900">
                        {group.name}
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full bg-teal-50 px-3 py-1 text-sm font-semibold text-[#0F766E]">
                      {group.family_count}{' '}
                      {group.family_count === 1 ? 'family' : 'families'}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="border-t border-slate-200">
                      {items.length === 0 ? (
                        <p className="px-4 py-4 text-base text-slate-500 sm:px-5">
                          No recipients in this group yet.
                        </p>
                      ) : (
                        <>
                          {/* Mobile Cards (< 768px) */}
                          <div className="space-y-3 p-4 md:hidden">
                            {items.map((recipient) => (
                              <article
                                key={recipient.id}
                                className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="break-words text-base font-bold text-slate-900">
                                      {recipient.name}
                                    </div>
                                    <div className="mt-0.5 text-sm text-slate-600">
                                      {recipient.phone || 'No phone number'}
                                    </div>
                                  </div>
                                  <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-[#0F766E]">
                                    {group.name}
                                  </span>
                                </div>
                                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-sm text-slate-700">
                                  <span>Family Size</span>
                                  <span className="font-semibold text-slate-900">
                                    {recipient.family_size}
                                  </span>
                                </div>
                              </article>
                            ))}
                          </div>

                          {/* Desktop Table (>= 768px) */}
                          <div className="hidden overflow-x-auto md:block">
                            <table className="w-full border-collapse text-left text-base">
                              <thead>
                                <tr className="border-b border-slate-200 bg-white text-sm font-semibold text-slate-600">
                                  <th className="px-5 py-3">Name</th>
                                  <th className="px-5 py-3">Family Size</th>
                                  <th className="px-5 py-3">Phone</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {items.map((recipient) => (
                                  <tr key={recipient.id} className="bg-white">
                                    <td className="px-5 py-3 font-medium text-slate-900">
                                      {recipient.name}
                                    </td>
                                    <td className="px-5 py-3 text-slate-700">
                                      {recipient.family_size}
                                    </td>
                                    <td className="px-5 py-3 text-slate-700">
                                      {recipient.phone || '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
