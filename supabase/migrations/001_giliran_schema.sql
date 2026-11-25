-- GILIRAN PostgreSQL Schema & Row-Level Security Migration
-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Tables (in foreign-key dependency order)

CREATE TABLE events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name text NOT NULL,
    event_date date NOT NULL,
    package_type text NOT NULL,
    initial_stock int NOT NULL CHECK (initial_stock >= 0),
    remaining_stock int NOT NULL CHECK (remaining_stock >= 0),
    table_count int NOT NULL CHECK (table_count >= 1),
    minutes_per_person numeric NOT NULL DEFAULT 2.0,
    utilization_factor numeric NOT NULL DEFAULT 0.8,
    reserve_quota boolean NOT NULL DEFAULT false,
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'active', 'closed')),
    retention_mode text NOT NULL DEFAULT 'anonymize' CHECK (retention_mode IN ('anonymize', 'lpj_archive')),
    retention_end_date date,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE service_tables (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name text NOT NULL,
    link_token_hash text UNIQUE,
    link_status text NOT NULL DEFAULT 'active' CHECK (link_status IN ('active', 'revoked'))
);

CREATE TABLE groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name text NOT NULL,
    family_count int NOT NULL DEFAULT 0,
    wave_start time,
    wave_end time,
    service_table_id uuid REFERENCES service_tables(id) ON DELETE SET NULL
);

CREATE TABLE recipients (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    name text NOT NULL,
    family_size int NOT NULL DEFAULT 1,
    phone text
);

CREATE TABLE tickets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    recipient_id uuid NOT NULL REFERENCES recipients(id) ON DELETE CASCADE,
    token_hash text UNIQUE NOT NULL,
    code_6 varchar(6) NOT NULL,
    stub_number int NOT NULL,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'claimed', 'revoked')),
    issue_version int NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_tickets_event_stub UNIQUE (event_id, stub_number)
);

CREATE UNIQUE INDEX idx_unique_active_code
    ON tickets (event_id, code_6)
    WHERE status = 'active';

CREATE TABLE handovers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    ticket_id uuid UNIQUE NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    service_table_id uuid NOT NULL REFERENCES service_tables(id),
    claimed_at timestamptz NOT NULL DEFAULT now(),
    collector_name text,
    out_of_wave boolean NOT NULL DEFAULT false,
    client_event_id uuid UNIQUE NOT NULL
);

CREATE TABLE stock_movements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    handover_id uuid REFERENCES handovers(id) ON DELETE SET NULL,
    delta int NOT NULL,
    movement_type text NOT NULL CHECK (movement_type IN ('outbound', 'adjustment')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE incidents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    incident_type text NOT NULL CHECK (incident_type IN ('duplicate_coupon', 'photocopy', 'conflict', 'other')),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    admin_notes text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    actor text NOT NULL,
    action text NOT NULL,
    service_table_id uuid REFERENCES service_tables(id) ON DELETE SET NULL,
    result text NOT NULL,
    metadata jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Helpful indexes for event-scoped queries
CREATE INDEX idx_events_owner_id ON events (owner_id);
CREATE INDEX idx_service_tables_event_id ON service_tables (event_id);
CREATE INDEX idx_groups_event_id ON groups (event_id);
CREATE INDEX idx_recipients_event_id ON recipients (event_id);
CREATE INDEX idx_recipients_group_id ON recipients (group_id);
CREATE INDEX idx_tickets_event_id ON tickets (event_id);
CREATE INDEX idx_tickets_recipient_id ON tickets (recipient_id);
CREATE INDEX idx_handovers_event_id ON handovers (event_id);
CREATE INDEX idx_stock_movements_event_id ON stock_movements (event_id);
CREATE INDEX idx_incidents_event_id ON incidents (event_id);
CREATE INDEX idx_audit_logs_event_id ON audit_logs (event_id);

-- 3. Row-Level Security (RLS) & Privileges

ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Zero direct table access for anon
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- Grant explicit table-level privileges to authenticated (RLS still enforces owner_id = auth.uid())
GRANT SELECT, INSERT, UPDATE, DELETE ON events, service_tables, groups, recipients, tickets, incidents TO authenticated;
GRANT SELECT ON handovers, stock_movements, audit_logs TO authenticated;

-- Strictly deny direct client INSERT and UPDATE on append-only / server-managed tables
REVOKE INSERT, UPDATE ON handovers, stock_movements, audit_logs FROM authenticated;

-- Admin policies for authenticated users owning the event
CREATE POLICY events_owner_all
    ON events
    FOR ALL
    TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

CREATE POLICY service_tables_owner_all
    ON service_tables
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = service_tables.event_id
              AND events.owner_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = service_tables.event_id
              AND events.owner_id = auth.uid()
        )
    );

CREATE POLICY groups_owner_all
    ON groups
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = groups.event_id
              AND events.owner_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = groups.event_id
              AND events.owner_id = auth.uid()
        )
    );

CREATE POLICY recipients_owner_all
    ON recipients
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = recipients.event_id
              AND events.owner_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = recipients.event_id
              AND events.owner_id = auth.uid()
        )
    );

CREATE POLICY tickets_owner_all
    ON tickets
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = tickets.event_id
              AND events.owner_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = tickets.event_id
              AND events.owner_id = auth.uid()
        )
    );

CREATE POLICY incidents_owner_all
    ON incidents
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = incidents.event_id
              AND events.owner_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = incidents.event_id
              AND events.owner_id = auth.uid()
        )
    );

-- Read-only policies for authenticated event owners on handovers, stock_movements, audit_logs
CREATE POLICY handovers_owner_select
    ON handovers
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = handovers.event_id
              AND events.owner_id = auth.uid()
        )
    );

CREATE POLICY stock_movements_owner_select
    ON stock_movements
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = stock_movements.event_id
              AND events.owner_id = auth.uid()
        )
    );

CREATE POLICY audit_logs_owner_select
    ON audit_logs
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = audit_logs.event_id
              AND events.owner_id = auth.uid()
        )
    );
