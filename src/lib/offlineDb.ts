import Dexie, { type Table } from 'dexie';

export interface OfflineTicket {
  ticket_id: string;
  event_id: string;
  table_id: string;
  token_hash: string;
  code_6: string;
  stub_number: number;
  recipient_first_name: string;
  group_name: string;
  family_size: number;
  wave_start: string | null;
  wave_end: string | null;
  status: 'active' | 'claimed';
}

export interface PendingHandover {
  client_event_id: string;
  table_token: string;
  table_id: string;
  ticket_token: string | null;
  code_6: string | null;
  collector_name: string | null;
  out_of_wave: boolean;
  queued_at: string;
  recipient_first_name: string;
  stub_number: number;
}

export interface SnapshotMeta {
  table_id: string;
  event_id: string;
  table_name: string;
  downloaded_at: string;
  ticket_count: number;
}

class GiliranOfflineDb extends Dexie {
  tickets!: Table<OfflineTicket, string>;
  pendingHandovers!: Table<PendingHandover, string>;
  snapshotMeta!: Table<SnapshotMeta, string>;

  constructor() {
    super('giliran_offline');
    this.version(1).stores({
      tickets: 'ticket_id, table_id, token_hash, code_6, [table_id+code_6], [table_id+token_hash]',
      pendingHandovers: 'client_event_id, table_id, queued_at',
      snapshotMeta: 'table_id',
    });
  }
}

export const offlineDb = new GiliranOfflineDb();

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function saveOfflineSnapshot(
  tableId: string,
  eventId: string,
  tableName: string,
  tickets: Omit<OfflineTicket, 'event_id' | 'table_id'>[],
): Promise<void> {
  const rows: OfflineTicket[] = tickets.map((ticket) => ({
    ...ticket,
    event_id: eventId,
    table_id: tableId,
  }));

  await offlineDb.transaction(
    'rw',
    offlineDb.tickets,
    offlineDb.snapshotMeta,
    async () => {
      await offlineDb.tickets.where('table_id').equals(tableId).delete();
      if (rows.length > 0) {
        await offlineDb.tickets.bulkPut(rows);
      }
      await offlineDb.snapshotMeta.put({
        table_id: tableId,
        event_id: eventId,
        table_name: tableName,
        downloaded_at: new Date().toISOString(),
        ticket_count: rows.length,
      });
    },
  );
}

export async function clearOfflineTableData(tableId: string): Promise<void> {
  await offlineDb.transaction(
    'rw',
    offlineDb.tickets,
    offlineDb.pendingHandovers,
    offlineDb.snapshotMeta,
    async () => {
      await offlineDb.tickets.where('table_id').equals(tableId).delete();
      await offlineDb.pendingHandovers.where('table_id').equals(tableId).delete();
      await offlineDb.snapshotMeta.delete(tableId);
    },
  );
}
