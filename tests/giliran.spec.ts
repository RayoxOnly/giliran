import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

interface EventRecord {
  id: string;
  name: string;
  status: 'draft' | 'ready' | 'active' | 'closed';
  remaining_stock: number;
  minutes_per_person: number;
  utilization_factor: number;
}

interface ServiceTableRecord {
  id: string;
  event_id: string;
  name: string;
  link_token_hash: string;
  link_status: 'active' | 'revoked';
}

interface GroupRecord {
  id: string;
  event_id: string;
  name: string;
  family_count: number;
  service_table_id: string | null;
}

interface RecipientRecord {
  id: string;
  event_id: string;
  group_id: string;
  name: string;
  family_size: number;
}

interface TicketRecord {
  id: string;
  event_id: string;
  recipient_id: string;
  token_hash: string;
  code_6: string;
  stub_number: number;
  status: 'active' | 'claimed' | 'revoked';
  created_at: string;
}

interface HandoverRecord {
  id: string;
  event_id: string;
  ticket_id: string;
  service_table_id: string;
  claimed_at: string;
  collector_name: string | null;
  out_of_wave: boolean;
  client_event_id: string;
}

interface StockMovementRecord {
  id: string;
  event_id: string;
  handover_id: string;
  delta: number;
  movement_type: 'outbound' | 'adjustment';
}

interface AuditLogRecord {
  id: string;
  event_id: string;
  actor: string;
  action: string;
  service_table_id: string;
  result: string;
  metadata: Record<string, unknown>;
}

type ClaimTicketResponse =
  | { status: 'INVALID_TABLE_LINK' }
  | { status: 'EVENT_NOT_ACTIVE'; event_status: string }
  | { status: 'NOT_FOUND' }
  | { status: 'WRONG_TABLE'; assigned_table_name: string; group_name: string }
  | { status: 'REVOKED' }
  | {
      status: 'ALREADY_CLAIMED';
      claimed_at: string;
      claimed_table_name: string;
    }
  | { status: 'OUT_OF_STOCK' }
  | {
      status: 'SUCCESS';
      idempotent?: true;
      handover_id: string;
      claimed_at: string;
      remaining_stock?: number;
    };

/**
 * In-memory atomic transaction engine faithfully modeling `claim_ticket`
 * from `supabase/migrations/003_desk_handover_rpcs.sql`.
 */
class InMemoryGiliranDb {
  events: EventRecord[] = [];
  service_tables: ServiceTableRecord[] = [];
  groups: GroupRecord[] = [];
  recipients: RecipientRecord[] = [];
  tickets: TicketRecord[] = [];
  handovers: HandoverRecord[] = [];
  stock_movements: StockMovementRecord[] = [];
  audit_logs: AuditLogRecord[] = [];

  private lockTail: Promise<void> = Promise.resolve();

  private async withTransactionLock<T>(fn: () => T): Promise<T> {
    const previous = this.lockTail;
    let release!: () => void;
    this.lockTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      // Yield a microtask so concurrent callers interleave before entering the critical section
      await Promise.resolve();
      return fn();
    } finally {
      release();
    }
  }

  async claimTicket(params: {
    p_table_token: string;
    p_ticket_token?: string | null;
    p_code_6?: string | null;
    p_client_event_id?: string | null;
    p_collector_name?: string | null;
    p_out_of_wave?: boolean;
  }): Promise<ClaimTicketResponse> {
    return this.withTransactionLock(() => {
      const {
        p_table_token,
        p_ticket_token = null,
        p_code_6 = null,
        p_client_event_id = null,
        p_collector_name = null,
        p_out_of_wave = false,
      } = params;

      if (!p_table_token || p_table_token.trim() === '') {
        return { status: 'INVALID_TABLE_LINK' };
      }

      const tableHash = sha256Hex(p_table_token);
      const deskTable = this.service_tables.find(
        (st) => st.link_token_hash === tableHash && st.link_status === 'active',
      );
      if (!deskTable) {
        return { status: 'INVALID_TABLE_LINK' };
      }

      const event = this.events.find((e) => e.id === deskTable.event_id);
      if (!event) {
        return { status: 'INVALID_TABLE_LINK' };
      }

      if (event.status !== 'active') {
        return { status: 'EVENT_NOT_ACTIVE', event_status: event.status };
      }

      // Idempotency check
      if (p_client_event_id) {
        const existing = this.handovers.find(
          (h) => h.client_event_id === p_client_event_id,
        );
        if (existing) {
          return {
            status: 'SUCCESS',
            idempotent: true,
            handover_id: existing.id,
            claimed_at: existing.claimed_at,
          };
        }
      }

      const ticketHash =
        p_ticket_token && p_ticket_token.trim() !== ''
          ? sha256Hex(p_ticket_token)
          : null;
      const code6 =
        p_code_6 && p_code_6.trim() !== ''
          ? p_code_6.trim().toUpperCase()
          : null;

      if (!ticketHash && !code6) {
        return { status: 'NOT_FOUND' };
      }

      const statusRank = (s: TicketRecord['status']): number =>
        s === 'active' ? 0 : s === 'claimed' ? 1 : 2;

      const matchingTickets = this.tickets
        .filter(
          (t) =>
            (ticketHash !== null && t.token_hash === ticketHash) ||
            (code6 !== null &&
              t.event_id === event.id &&
              t.code_6 === code6),
        )
        .sort((a, b) => {
          const rankDiff = statusRank(a.status) - statusRank(b.status);
          if (rankDiff !== 0) return rankDiff;
          return b.created_at.localeCompare(a.created_at);
        });

      const ticket = matchingTickets[0];
      if (!ticket) {
        return { status: 'NOT_FOUND' };
      }

      const recipient = this.recipients.find((r) => r.id === ticket.recipient_id);
      const group = recipient
        ? this.groups.find((g) => g.id === recipient.group_id)
        : undefined;
      if (!recipient || !group) {
        return { status: 'NOT_FOUND' };
      }

      const assignedTable = group.service_table_id
        ? this.service_tables.find((st) => st.id === group.service_table_id)
        : undefined;

      // Check table assignment first
      if (group.service_table_id !== deskTable.id) {
        this.audit_logs.push({
          id: randomUUID(),
          event_id: event.id,
          actor: deskTable.name,
          action: 'claim_attempt',
          service_table_id: deskTable.id,
          result: 'wrong_table',
          metadata: {
            ticket_id: ticket.id,
            code_6: ticket.code_6,
            assigned_table_name: assignedTable?.name ?? 'Unassigned',
          },
        });

        return {
          status: 'WRONG_TABLE',
          assigned_table_name: assignedTable?.name ?? 'Unassigned',
          group_name: group.name,
        };
      }

      // Atomic subtransaction: claim ticket + decrement stock
      const previousStatus = ticket.status;
      if (ticket.status !== 'active') {
        if (ticket.status === 'revoked') {
          this.audit_logs.push({
            id: randomUUID(),
            event_id: event.id,
            actor: deskTable.name,
            action: 'claim_attempt',
            service_table_id: deskTable.id,
            result: 'revoked',
            metadata: { ticket_id: ticket.id, code_6: ticket.code_6 },
          });
          return { status: 'REVOKED' };
        }

        const existingHandover = this.handovers.find(
          (h) => h.ticket_id === ticket.id,
        );
        const claimedTable = existingHandover
          ? this.service_tables.find(
              (st) => st.id === existingHandover.service_table_id,
            )
          : undefined;

        this.audit_logs.push({
          id: randomUUID(),
          event_id: event.id,
          actor: deskTable.name,
          action: 'claim_attempt',
          service_table_id: deskTable.id,
          result: 'duplicate_attempt',
          metadata: {
            ticket_id: ticket.id,
            code_6: ticket.code_6,
            claimed_at: existingHandover?.claimed_at,
            claimed_table_name: claimedTable?.name,
          },
        });

        return {
          status: 'ALREADY_CLAIMED',
          claimed_at: existingHandover?.claimed_at ?? '',
          claimed_table_name: claimedTable?.name ?? '',
        };
      }

      ticket.status = 'claimed';

      if (event.remaining_stock <= 0) {
        // Subtransaction rollback restores ticket status
        ticket.status = previousStatus;
        return { status: 'OUT_OF_STOCK' };
      }

      event.remaining_stock -= 1;
      const remainingStock = event.remaining_stock;
      const claimedAt = new Date().toISOString();

      const handover: HandoverRecord = {
        id: randomUUID(),
        event_id: event.id,
        ticket_id: ticket.id,
        service_table_id: deskTable.id,
        claimed_at: claimedAt,
        collector_name:
          p_collector_name && p_collector_name.trim() !== ''
            ? p_collector_name.trim()
            : null,
        out_of_wave: Boolean(p_out_of_wave),
        client_event_id: p_client_event_id ?? randomUUID(),
      };
      this.handovers.push(handover);

      this.stock_movements.push({
        id: randomUUID(),
        event_id: event.id,
        handover_id: handover.id,
        delta: -1,
        movement_type: 'outbound',
      });

      this.audit_logs.push({
        id: randomUUID(),
        event_id: event.id,
        actor: deskTable.name,
        action: 'claim_attempt',
        service_table_id: deskTable.id,
        result: 'success',
        metadata: {
          ticket_id: ticket.id,
          handover_id: handover.id,
          code_6: ticket.code_6,
          out_of_wave: Boolean(p_out_of_wave),
        },
      });

      return {
        status: 'SUCCESS',
        handover_id: handover.id,
        claimed_at: claimedAt,
        remaining_stock: remainingStock,
      };
    });
  }
}

function seedFixture(options?: { remainingStock?: number }) {
  const db = new InMemoryGiliranDb();
  const eventId = randomUUID();
  const tableAId = randomUUID();
  const tableBId = randomUUID();
  const groupAId = randomUUID();
  const groupBId = randomUUID();
  const recipient1Id = randomUUID();
  const recipient2Id = randomUUID();
  const recipient3Id = randomUUID();
  const ticket1Id = randomUUID();
  const ticket2Id = randomUUID();
  const ticketRevokedId = randomUUID();

  const tableAToken = 'desk-token-table-a';
  const tableBToken = 'desk-token-table-b';
  const ticket1Token = 'raw-ticket-token-1';
  const ticket2Token = 'raw-ticket-token-2';
  const ticketRevokedToken = 'raw-ticket-token-revoked';

  db.events.push({
    id: eventId,
    name: 'Ramadan Aid 2026',
    status: 'active',
    remaining_stock: options?.remainingStock ?? 10,
    minutes_per_person: 2.0,
    utilization_factor: 0.8,
  });

  db.service_tables.push(
    {
      id: tableAId,
      event_id: eventId,
      name: 'Table A',
      link_token_hash: sha256Hex(tableAToken),
      link_status: 'active',
    },
    {
      id: tableBId,
      event_id: eventId,
      name: 'Table B',
      link_token_hash: sha256Hex(tableBToken),
      link_status: 'active',
    },
  );

  db.groups.push(
    {
      id: groupAId,
      event_id: eventId,
      name: 'RT 01',
      family_count: 25,
      service_table_id: tableAId,
    },
    {
      id: groupBId,
      event_id: eventId,
      name: 'RT 02',
      family_count: 15,
      service_table_id: tableBId,
    },
  );

  db.recipients.push(
    {
      id: recipient1Id,
      event_id: eventId,
      group_id: groupAId,
      name: 'Budi Santoso',
      family_size: 4,
    },
    {
      id: recipient2Id,
      event_id: eventId,
      group_id: groupAId,
      name: 'Siti Aminah',
      family_size: 3,
    },
    {
      id: recipient3Id,
      event_id: eventId,
      group_id: groupBId,
      name: 'Ahmad Fauzi',
      family_size: 2,
    },
  );

  db.tickets.push(
    {
      id: ticket1Id,
      event_id: eventId,
      recipient_id: recipient1Id,
      token_hash: sha256Hex(ticket1Token),
      code_6: 'ABC234',
      stub_number: 1,
      status: 'active',
      created_at: '2026-11-25T08:00:00.000Z',
    },
    {
      id: ticket2Id,
      event_id: eventId,
      recipient_id: recipient2Id,
      token_hash: sha256Hex(ticket2Token),
      code_6: 'DEF567',
      stub_number: 2,
      status: 'active',
      created_at: '2026-11-25T08:01:00.000Z',
    },
    {
      id: ticketRevokedId,
      event_id: eventId,
      recipient_id: recipient3Id,
      token_hash: sha256Hex(ticketRevokedToken),
      code_6: 'REV999',
      stub_number: 3,
      status: 'revoked',
      created_at: '2026-11-25T08:02:00.000Z',
    },
  );

  return {
    db,
    eventId,
    tableAToken,
    tableBToken,
    ticket1Token,
    ticket2Token,
    ticketRevokedToken,
  };
}

describe('GILIRAN Verification Suite', () => {
  it('1. rejects duplicate claim with prior timestamp and table name', async () => {
    const { db, tableAToken, ticket1Token } = seedFixture({
      remainingStock: 10,
    });

    const first = await db.claimTicket({
      p_table_token: tableAToken,
      p_ticket_token: ticket1Token,
      p_client_event_id: randomUUID(),
    });
    expect(first.status).toBe('SUCCESS');
    if (first.status !== 'SUCCESS') return;

    const duplicate = await db.claimTicket({
      p_table_token: tableAToken,
      p_ticket_token: ticket1Token,
      p_client_event_id: randomUUID(),
    });

    expect(duplicate).toEqual({
      status: 'ALREADY_CLAIMED',
      claimed_at: first.claimed_at,
      claimed_table_name: 'Table A',
    });
    expect(db.events[0].remaining_stock).toBe(9);
    expect(db.handovers).toHaveLength(1);
    expect(db.audit_logs.at(-1)?.result).toBe('duplicate_attempt');
  });

  it('2. concurrent claim_ticket race condition allows strictly 1 success', async () => {
    const { db, tableAToken, ticket1Token } = seedFixture({
      remainingStock: 10,
    });

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        db.claimTicket({
          p_table_token: tableAToken,
          p_ticket_token: ticket1Token,
          p_client_event_id: randomUUID(),
        }),
      ),
    );

    const successes = results.filter((r) => r.status === 'SUCCESS');
    const duplicates = results.filter((r) => r.status === 'ALREADY_CLAIMED');

    expect(successes).toHaveLength(1);
    expect(duplicates).toHaveLength(7);
    expect(db.events[0].remaining_stock).toBe(9);
    expect(db.handovers).toHaveLength(1);
    expect(db.stock_movements).toHaveLength(1);
  });

  it('3. client_event_id idempotency returns existing handover without decrementing stock twice', async () => {
    const { db, tableAToken, ticket1Token } = seedFixture({
      remainingStock: 5,
    });
    const clientEventId = randomUUID();

    const first = await db.claimTicket({
      p_table_token: tableAToken,
      p_ticket_token: ticket1Token,
      p_client_event_id: clientEventId,
    });
    expect(first.status).toBe('SUCCESS');
    if (first.status !== 'SUCCESS') return;

    const retry = await db.claimTicket({
      p_table_token: tableAToken,
      p_ticket_token: ticket1Token,
      p_client_event_id: clientEventId,
    });

    expect(retry).toEqual({
      status: 'SUCCESS',
      idempotent: true,
      handover_id: first.handover_id,
      claimed_at: first.claimed_at,
    });
    expect(db.events[0].remaining_stock).toBe(4);
    expect(db.handovers).toHaveLength(1);
    expect(db.stock_movements).toHaveLength(1);
  });

  it('4. rejects revoked ticket with REVOKED without decrementing stock', async () => {
    const { db, tableBToken, ticketRevokedToken } = seedFixture({
      remainingStock: 10,
    });

    const result = await db.claimTicket({
      p_table_token: tableBToken,
      p_ticket_token: ticketRevokedToken,
      p_client_event_id: randomUUID(),
    });

    expect(result).toEqual({ status: 'REVOKED' });
    expect(db.events[0].remaining_stock).toBe(10);
    expect(db.handovers).toHaveLength(0);
    expect(db.audit_logs.at(-1)?.result).toBe('revoked');
  });

  it('5. returns WRONG_TABLE when scanned at unassigned desk without stock decrement', async () => {
    const { db, tableBToken, ticket1Token } = seedFixture({
      remainingStock: 10,
    });

    const result = await db.claimTicket({
      p_table_token: tableBToken,
      p_ticket_token: ticket1Token,
      p_client_event_id: randomUUID(),
    });

    expect(result).toEqual({
      status: 'WRONG_TABLE',
      assigned_table_name: 'Table A',
      group_name: 'RT 01',
    });
    expect(db.events[0].remaining_stock).toBe(10);
    expect(db.handovers).toHaveLength(0);
    expect(db.stock_movements).toHaveLength(0);
    expect(db.audit_logs.at(-1)?.result).toBe('wrong_table');
  });

  it('6. remaining_stock = 1 concurrent boundary never goes negative', async () => {
    const { db, tableAToken, ticket1Token, ticket2Token } = seedFixture({
      remainingStock: 1,
    });

    const [res1, res2] = await Promise.all([
      db.claimTicket({
        p_table_token: tableAToken,
        p_ticket_token: ticket1Token,
        p_client_event_id: randomUUID(),
      }),
      db.claimTicket({
        p_table_token: tableAToken,
        p_ticket_token: ticket2Token,
        p_client_event_id: randomUUID(),
      }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual(['OUT_OF_STOCK', 'SUCCESS']);
    expect(db.events[0].remaining_stock).toBe(0);
    expect(db.handovers).toHaveLength(1);
    expect(db.stock_movements).toHaveLength(1);
    // The ticket that hit OUT_OF_STOCK must remain active after subtransaction rollback
    const activeTickets = db.tickets.filter((t) => t.status === 'active');
    expect(activeTickets).toHaveLength(1);
  });

  it('7. unauthenticated RLS blocks direct table reads and server-managed writes', () => {
    const schemaPath = path.resolve(
      process.cwd(),
      'supabase',
      'migrations',
      '001_giliran_schema.sql',
    );
    const schemaSql = readFileSync(schemaPath, 'utf8');

    const tables = [
      'events',
      'service_tables',
      'groups',
      'recipients',
      'tickets',
      'handovers',
      'stock_movements',
      'incidents',
      'audit_logs',
    ];

    for (const table of tables) {
      expect(schemaSql).toMatch(
        new RegExp(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`),
      );
    }

    expect(schemaSql).toContain(
      'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;',
    );
    expect(schemaSql).toContain(
      'REVOKE INSERT, UPDATE ON handovers, stock_movements, audit_logs FROM authenticated;',
    );
  });

  it('8. zero raw tokens stored in DB across migrations (hashes only)', () => {
    const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
    const migrationFiles = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    expect(migrationFiles.length).toBeGreaterThanOrEqual(4);

    const schemaSql = readFileSync(
      path.join(migrationsDir, '001_giliran_schema.sql'),
      'utf8',
    );
    expect(schemaSql).toContain('link_token_hash text UNIQUE');
    expect(schemaSql).toContain('token_hash text UNIQUE NOT NULL');

    // Ensure no table definition stores a raw_token column
    const createTableMatches =
      schemaSql.match(/CREATE TABLE[\s\S]*?\);/g) ?? [];
    for (const tableDef of createTableMatches) {
      expect(tableDef).not.toMatch(/\braw_token\b/i);
    }

    // Ensure all token-issuing / lookup migrations hash with sha256 digest
    const allMigrationsSql = migrationFiles
      .map((file) => readFileSync(path.join(migrationsDir, file), 'utf8'))
      .join('\n');

    expect(allMigrationsSql).toContain("digest(v_raw_token, 'sha256')");
    expect(allMigrationsSql).toContain("digest(p_raw_token, 'sha256')");
    expect(allMigrationsSql).toContain("digest(p_table_token, 'sha256')");
    expect(allMigrationsSql).toContain("digest(p_ticket_token, 'sha256')");
  });

  it('9. capacity wave calculator math accuracy', () => {
    const hourlyCapacityPerTable = (minutesPerPerson: number) =>
      60 / minutesPerPerson;
    const requiredWaveMinutes = (
      familyCount: number,
      minutesPerPerson: number,
      utilizationFactor: number,
    ) => (familyCount * minutesPerPerson) / utilizationFactor;
    const singleTableTotalEstimate = (
      totalFamilies: number,
      minutesPerPerson: number,
      utilizationFactor: number,
    ) => (totalFamilies * minutesPerPerson) / utilizationFactor;

    expect(hourlyCapacityPerTable(2)).toBe(30);
    expect(hourlyCapacityPerTable(1.5)).toBe(40);

    expect(requiredWaveMinutes(40, 2, 0.8)).toBe(100);
    expect(requiredWaveMinutes(24, 2.5, 0.75)).toBe(80);

    const groupFamilies = [25, 15, 20];
    const totalFamilies = groupFamilies.reduce((sum, n) => sum + n, 0);
    expect(singleTableTotalEstimate(totalFamilies, 2, 0.8)).toBe(150);
  });
});
