export type EventStatus = 'draft' | 'ready' | 'active' | 'closed';
export type RetentionMode = 'anonymize' | 'lpj_archive';
export type LinkStatus = 'active' | 'revoked';
export type TicketStatus = 'active' | 'claimed' | 'revoked';
export type StockMovementType = 'outbound' | 'adjustment';
export type IncidentType = 'duplicate_coupon' | 'photocopy' | 'conflict' | 'other';
export type IncidentStatus = 'open' | 'resolved';

export interface Event {
  id: string;
  owner_id: string;
  name: string;
  event_date: string;
  package_type: string;
  initial_stock: number;
  remaining_stock: number;
  table_count: number;
  minutes_per_person: number;
  utilization_factor: number;
  reserve_quota: boolean;
  status: EventStatus;
  retention_mode: RetentionMode;
  retention_end_date: string | null;
  created_at: string;
}

export interface ServiceTable {
  id: string;
  event_id: string;
  name: string;
  link_token_hash: string | null;
  link_status: LinkStatus;
}

export interface Group {
  id: string;
  event_id: string;
  name: string;
  family_count: number;
  wave_start: string | null;
  wave_end: string | null;
  service_table_id: string | null;
}

export interface Recipient {
  id: string;
  event_id: string;
  group_id: string;
  name: string;
  family_size: number;
  phone: string | null;
}

export interface Ticket {
  id: string;
  event_id: string;
  recipient_id: string;
  token_hash: string;
  code_6: string;
  stub_number: number;
  status: TicketStatus;
  issue_version: number;
  created_at: string;
}

export interface Handover {
  id: string;
  event_id: string;
  ticket_id: string;
  service_table_id: string;
  claimed_at: string;
  collector_name: string | null;
  out_of_wave: boolean;
  client_event_id: string;
}

export interface StockMovement {
  id: string;
  event_id: string;
  handover_id: string | null;
  delta: number;
  movement_type: StockMovementType;
  created_at: string;
}

export interface Incident {
  id: string;
  event_id: string;
  ticket_id: string;
  incident_type: IncidentType;
  status: IncidentStatus;
  admin_notes: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  event_id: string;
  actor: string;
  action: string;
  service_table_id: string | null;
  result: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export type EventInsert = Omit<
  Event,
  | 'id'
  | 'minutes_per_person'
  | 'utilization_factor'
  | 'reserve_quota'
  | 'status'
  | 'retention_mode'
  | 'retention_end_date'
  | 'created_at'
> & {
  id?: string;
  minutes_per_person?: number;
  utilization_factor?: number;
  reserve_quota?: boolean;
  status?: EventStatus;
  retention_mode?: RetentionMode;
  retention_end_date?: string | null;
  created_at?: string;
};
export type EventUpdate = Partial<EventInsert>;

export type ServiceTableInsert = Omit<
  ServiceTable,
  'id' | 'link_token_hash' | 'link_status'
> & {
  id?: string;
  link_token_hash?: string | null;
  link_status?: LinkStatus;
};
export type ServiceTableUpdate = Partial<ServiceTableInsert>;

export type GroupInsert = Omit<
  Group,
  'id' | 'family_count' | 'wave_start' | 'wave_end' | 'service_table_id'
> & {
  id?: string;
  family_count?: number;
  wave_start?: string | null;
  wave_end?: string | null;
  service_table_id?: string | null;
};
export type GroupUpdate = Partial<GroupInsert>;

export type RecipientInsert = Omit<Recipient, 'id' | 'family_size' | 'phone'> & {
  id?: string;
  family_size?: number;
  phone?: string | null;
};
export type RecipientUpdate = Partial<RecipientInsert>;

export type TicketInsert = Omit<
  Ticket,
  'id' | 'status' | 'issue_version' | 'created_at'
> & {
  id?: string;
  status?: TicketStatus;
  issue_version?: number;
  created_at?: string;
};
export type TicketUpdate = Partial<TicketInsert>;

export type HandoverInsert = Omit<
  Handover,
  'id' | 'claimed_at' | 'collector_name' | 'out_of_wave'
> & {
  id?: string;
  claimed_at?: string;
  collector_name?: string | null;
  out_of_wave?: boolean;
};
export type HandoverUpdate = Partial<HandoverInsert>;

export type StockMovementInsert = Omit<
  StockMovement,
  'id' | 'handover_id' | 'created_at'
> & {
  id?: string;
  handover_id?: string | null;
  created_at?: string;
};
export type StockMovementUpdate = Partial<StockMovementInsert>;

export type IncidentInsert = Omit<
  Incident,
  'id' | 'status' | 'admin_notes' | 'created_at'
> & {
  id?: string;
  status?: IncidentStatus;
  admin_notes?: string | null;
  created_at?: string;
};
export type IncidentUpdate = Partial<IncidentInsert>;

export type AuditLogInsert = Omit<
  AuditLog,
  'id' | 'service_table_id' | 'metadata' | 'created_at'
> & {
  id?: string;
  service_table_id?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string;
};
export type AuditLogUpdate = Partial<AuditLogInsert>;

export interface Database {
  public: {
    Tables: {
      events: {
        Row: Event;
        Insert: EventInsert;
        Update: EventUpdate;
      };
      service_tables: {
        Row: ServiceTable;
        Insert: ServiceTableInsert;
        Update: ServiceTableUpdate;
      };
      groups: {
        Row: Group;
        Insert: GroupInsert;
        Update: GroupUpdate;
      };
      recipients: {
        Row: Recipient;
        Insert: RecipientInsert;
        Update: RecipientUpdate;
      };
      tickets: {
        Row: Ticket;
        Insert: TicketInsert;
        Update: TicketUpdate;
      };
      handovers: {
        Row: Handover;
        Insert: HandoverInsert;
        Update: HandoverUpdate;
      };
      stock_movements: {
        Row: StockMovement;
        Insert: StockMovementInsert;
        Update: StockMovementUpdate;
      };
      incidents: {
        Row: Incident;
        Insert: IncidentInsert;
        Update: IncidentUpdate;
      };
      audit_logs: {
        Row: AuditLog;
        Insert: AuditLogInsert;
        Update: AuditLogUpdate;
      };
    };
  };
}
