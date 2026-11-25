-- GILIRAN Desk Link Rotation, Context, Ticket Check & Atomic Handover RPCs

-- 1. rotate_table_link(p_table_id uuid)
-- Generates a new 128-bit random token for a service table, stores only its
-- SHA-256 hash, sets link_status = 'active', and returns the raw token once.
CREATE OR REPLACE FUNCTION rotate_table_link(p_table_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_raw_token text;
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1
        FROM service_tables st
        JOIN events e ON e.id = st.event_id
        WHERE st.id = p_table_id
          AND e.owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    v_raw_token := encode(gen_random_bytes(16), 'hex');

    UPDATE service_tables
    SET link_token_hash = encode(digest(v_raw_token, 'sha256'), 'hex'),
        link_status = 'active'
    WHERE id = p_table_id;

    RETURN v_raw_token;
END;
$$;

REVOKE ALL ON FUNCTION rotate_table_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rotate_table_link(uuid) TO authenticated;

-- 2. get_desk_context(p_table_token text)
-- Resolves an active desk link token to event context, assigned groups,
-- and handover progress counts.
CREATE OR REPLACE FUNCTION get_desk_context(p_table_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_table_hash text;
    v_ctx RECORD;
    v_assigned_groups jsonb;
    v_handed_over_count int;
    v_total_assigned_count int;
BEGIN
    IF p_table_token IS NULL OR trim(p_table_token) = '' THEN
        RETURN jsonb_build_object('valid', false);
    END IF;

    v_table_hash := encode(digest(p_table_token, 'sha256'), 'hex');

    SELECT
        e.id AS event_id,
        e.name AS event_name,
        e.status AS event_status,
        e.remaining_stock,
        st.id AS table_id,
        st.name AS table_name
    INTO v_ctx
    FROM service_tables st
    JOIN events e ON e.id = st.event_id
    WHERE st.link_token_hash = v_table_hash
      AND st.link_status = 'active';

    IF NOT FOUND THEN
        RETURN jsonb_build_object('valid', false);
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', g.id,
                'name', g.name,
                'wave_start', g.wave_start,
                'wave_end', g.wave_end,
                'family_count', g.family_count
            )
            ORDER BY g.wave_start NULLS LAST, g.name
        ),
        '[]'::jsonb
    ),
    COALESCE(SUM(g.family_count), 0)::int
    INTO v_assigned_groups, v_total_assigned_count
    FROM groups g
    WHERE g.service_table_id = v_ctx.table_id;

    SELECT COUNT(*)::int
    INTO v_handed_over_count
    FROM handovers h
    WHERE h.service_table_id = v_ctx.table_id;

    RETURN jsonb_build_object(
        'valid', true,
        'event_id', v_ctx.event_id,
        'event_name', v_ctx.event_name,
        'event_status', v_ctx.event_status,
        'remaining_stock', v_ctx.remaining_stock,
        'table_id', v_ctx.table_id,
        'table_name', v_ctx.table_name,
        'assigned_groups', v_assigned_groups,
        'handed_over_count', v_handed_over_count,
        'total_assigned_count', v_total_assigned_count
    );
END;
$$;

REVOKE ALL ON FUNCTION get_desk_context(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_desk_context(text) TO anon, authenticated;

-- 3. check_ticket_for_desk(p_table_token text, p_ticket_token text, p_code_6 text)
-- Validates a coupon (via QR token or 6-char code) at a service table without
-- mutating state.
CREATE OR REPLACE FUNCTION check_ticket_for_desk(
    p_table_token text,
    p_ticket_token text DEFAULT NULL,
    p_code_6 text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_table_hash text;
    v_ticket_hash text;
    v_code_6 text;
    v_desk RECORD;
    v_ticket RECORD;
    v_handover RECORD;
    v_jakarta_time time;
    v_out_of_wave boolean;
BEGIN
    IF p_table_token IS NULL OR trim(p_table_token) = '' THEN
        RETURN jsonb_build_object('status', 'INVALID_TABLE_LINK');
    END IF;

    v_table_hash := encode(digest(p_table_token, 'sha256'), 'hex');

    SELECT
        st.id AS table_id,
        st.name AS table_name,
        e.id AS event_id,
        e.status AS event_status
    INTO v_desk
    FROM service_tables st
    JOIN events e ON e.id = st.event_id
    WHERE st.link_token_hash = v_table_hash
      AND st.link_status = 'active';

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'INVALID_TABLE_LINK');
    END IF;

    IF v_desk.event_status <> 'active' THEN
        RETURN jsonb_build_object(
            'status', 'EVENT_NOT_ACTIVE',
            'event_status', v_desk.event_status
        );
    END IF;

    IF p_ticket_token IS NOT NULL AND trim(p_ticket_token) <> '' THEN
        v_ticket_hash := encode(digest(p_ticket_token, 'sha256'), 'hex');
    END IF;

    IF p_code_6 IS NOT NULL AND trim(p_code_6) <> '' THEN
        v_code_6 := upper(trim(p_code_6));
    END IF;

    IF v_ticket_hash IS NULL AND v_code_6 IS NULL THEN
        RETURN jsonb_build_object('status', 'NOT_FOUND');
    END IF;

    SELECT
        t.id,
        t.status,
        t.stub_number,
        t.code_6,
        r.name AS recipient_name,
        r.family_size,
        g.name AS group_name,
        g.wave_start,
        g.wave_end,
        g.service_table_id,
        gt.name AS assigned_table_name
    INTO v_ticket
    FROM tickets t
    JOIN recipients r ON r.id = t.recipient_id
    JOIN groups g ON g.id = r.group_id
    LEFT JOIN service_tables gt ON gt.id = g.service_table_id
    WHERE (v_ticket_hash IS NOT NULL AND t.token_hash = v_ticket_hash)
       OR (v_code_6 IS NOT NULL AND t.event_id = v_desk.event_id AND t.code_6 = v_code_6)
    ORDER BY
        CASE t.status WHEN 'active' THEN 0 WHEN 'claimed' THEN 1 ELSE 2 END,
        t.created_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'NOT_FOUND');
    END IF;

    IF v_ticket.service_table_id IS DISTINCT FROM v_desk.table_id THEN
        RETURN jsonb_build_object(
            'status', 'WRONG_TABLE',
            'assigned_table_name', COALESCE(v_ticket.assigned_table_name, 'Unassigned'),
            'group_name', v_ticket.group_name
        );
    END IF;

    IF v_ticket.status = 'revoked' THEN
        RETURN jsonb_build_object('status', 'REVOKED');
    END IF;

    IF v_ticket.status = 'claimed' THEN
        SELECT h.claimed_at, ht.name AS claimed_table_name
        INTO v_handover
        FROM handovers h
        JOIN service_tables ht ON ht.id = h.service_table_id
        WHERE h.ticket_id = v_ticket.id;

        RETURN jsonb_build_object(
            'status', 'ALREADY_CLAIMED',
            'claimed_at', v_handover.claimed_at,
            'claimed_table_name', v_handover.claimed_table_name
        );
    END IF;

    IF v_ticket.wave_start IS NOT NULL AND v_ticket.wave_end IS NOT NULL THEN
        v_jakarta_time := (now() AT TIME ZONE 'Asia/Jakarta')::time;
        v_out_of_wave := (v_jakarta_time < v_ticket.wave_start OR v_jakarta_time > v_ticket.wave_end);
    ELSE
        v_out_of_wave := false;
    END IF;

    RETURN jsonb_build_object(
        'status', 'ELIGIBLE',
        'recipient_first_name', split_part(trim(v_ticket.recipient_name), ' ', 1),
        'group_name', v_ticket.group_name,
        'family_size', v_ticket.family_size,
        'wave_start', v_ticket.wave_start,
        'wave_end', v_ticket.wave_end,
        'out_of_wave', v_out_of_wave,
        'stub_number', v_ticket.stub_number,
        'code_6', v_ticket.code_6
    );
END;
$$;

REVOKE ALL ON FUNCTION check_ticket_for_desk(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION check_ticket_for_desk(text, text, text) TO anon, authenticated;

-- 4. claim_ticket(...)
-- Atomically claims an eligible coupon, decrements event stock, and records
-- handover, stock movement, and audit log entries in a single ACID transaction.
CREATE OR REPLACE FUNCTION claim_ticket(
    p_table_token text,
    p_ticket_token text DEFAULT NULL,
    p_code_6 text DEFAULT NULL,
    p_client_event_id uuid DEFAULT NULL,
    p_collector_name text DEFAULT NULL,
    p_out_of_wave boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_table_hash text;
    v_ticket_hash text;
    v_code_6 text;
    v_desk RECORD;
    v_existing_handover RECORD;
    v_ticket RECORD;
    v_updated_ticket tickets%ROWTYPE;
    v_remaining_stock int;
    v_handover RECORD;
BEGIN
    IF p_table_token IS NULL OR trim(p_table_token) = '' THEN
        RETURN jsonb_build_object('status', 'INVALID_TABLE_LINK');
    END IF;

    v_table_hash := encode(digest(p_table_token, 'sha256'), 'hex');

    SELECT
        st.id AS table_id,
        st.name AS table_name,
        e.id AS event_id,
        e.status AS event_status
    INTO v_desk
    FROM service_tables st
    JOIN events e ON e.id = st.event_id
    WHERE st.link_token_hash = v_table_hash
      AND st.link_status = 'active';

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'INVALID_TABLE_LINK');
    END IF;

    IF v_desk.event_status <> 'active' THEN
        RETURN jsonb_build_object(
            'status', 'EVENT_NOT_ACTIVE',
            'event_status', v_desk.event_status
        );
    END IF;

    -- Idempotency check
    IF p_client_event_id IS NOT NULL THEN
        SELECT h.id, h.claimed_at
        INTO v_existing_handover
        FROM handovers h
        WHERE h.client_event_id = p_client_event_id;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'status', 'SUCCESS',
                'idempotent', true,
                'handover_id', v_existing_handover.id,
                'claimed_at', v_existing_handover.claimed_at
            );
        END IF;
    END IF;

    IF p_ticket_token IS NOT NULL AND trim(p_ticket_token) <> '' THEN
        v_ticket_hash := encode(digest(p_ticket_token, 'sha256'), 'hex');
    END IF;

    IF p_code_6 IS NOT NULL AND trim(p_code_6) <> '' THEN
        v_code_6 := upper(trim(p_code_6));
    END IF;

    IF v_ticket_hash IS NULL AND v_code_6 IS NULL THEN
        RETURN jsonb_build_object('status', 'NOT_FOUND');
    END IF;

    SELECT
        t.id,
        t.status,
        t.code_6,
        g.name AS group_name,
        g.service_table_id,
        gt.name AS assigned_table_name
    INTO v_ticket
    FROM tickets t
    JOIN recipients r ON r.id = t.recipient_id
    JOIN groups g ON g.id = r.group_id
    LEFT JOIN service_tables gt ON gt.id = g.service_table_id
    WHERE (v_ticket_hash IS NOT NULL AND t.token_hash = v_ticket_hash)
       OR (v_code_6 IS NOT NULL AND t.event_id = v_desk.event_id AND t.code_6 = v_code_6)
    ORDER BY
        CASE t.status WHEN 'active' THEN 0 WHEN 'claimed' THEN 1 ELSE 2 END,
        t.created_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'NOT_FOUND');
    END IF;

    -- Check table assignment first
    IF v_ticket.service_table_id IS DISTINCT FROM v_desk.table_id THEN
        INSERT INTO audit_logs (
            event_id,
            actor,
            action,
            service_table_id,
            result,
            metadata
        ) VALUES (
            v_desk.event_id,
            v_desk.table_name,
            'claim_attempt',
            v_desk.table_id,
            'wrong_table',
            jsonb_build_object(
                'ticket_id', v_ticket.id,
                'code_6', v_ticket.code_6,
                'assigned_table_name', COALESCE(v_ticket.assigned_table_name, 'Unassigned')
            )
        );

        RETURN jsonb_build_object(
            'status', 'WRONG_TABLE',
            'assigned_table_name', COALESCE(v_ticket.assigned_table_name, 'Unassigned'),
            'group_name', v_ticket.group_name
        );
    END IF;

    -- Atomic row-level lock & claim + stock decrement in subtransaction
    BEGIN
        UPDATE tickets
        SET status = 'claimed'
        WHERE id = v_ticket.id
          AND status = 'active'
        RETURNING * INTO v_updated_ticket;

        IF NOT FOUND THEN
            IF v_ticket.status = 'revoked' THEN
                INSERT INTO audit_logs (
                    event_id,
                    actor,
                    action,
                    service_table_id,
                    result,
                    metadata
                ) VALUES (
                    v_desk.event_id,
                    v_desk.table_name,
                    'claim_attempt',
                    v_desk.table_id,
                    'revoked',
                    jsonb_build_object('ticket_id', v_ticket.id, 'code_6', v_ticket.code_6)
                );

                RETURN jsonb_build_object('status', 'REVOKED');
            END IF;

            SELECT h.claimed_at, ht.name AS claimed_table_name
            INTO v_existing_handover
            FROM handovers h
            JOIN service_tables ht ON ht.id = h.service_table_id
            WHERE h.ticket_id = v_ticket.id;

            INSERT INTO audit_logs (
                event_id,
                actor,
                action,
                service_table_id,
                result,
                metadata
            ) VALUES (
                v_desk.event_id,
                v_desk.table_name,
                'claim_attempt',
                v_desk.table_id,
                'duplicate_attempt',
                jsonb_build_object(
                    'ticket_id', v_ticket.id,
                    'code_6', v_ticket.code_6,
                    'claimed_at', v_existing_handover.claimed_at,
                    'claimed_table_name', v_existing_handover.claimed_table_name
                )
            );

            RETURN jsonb_build_object(
                'status', 'ALREADY_CLAIMED',
                'claimed_at', v_existing_handover.claimed_at,
                'claimed_table_name', v_existing_handover.claimed_table_name
            );
        END IF;

        UPDATE events
        SET remaining_stock = remaining_stock - 1
        WHERE id = v_desk.event_id
          AND remaining_stock > 0
        RETURNING remaining_stock INTO v_remaining_stock;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'OUT_OF_STOCK';
        END IF;
    EXCEPTION
        WHEN SQLSTATE 'P0001' THEN
            RETURN jsonb_build_object('status', 'OUT_OF_STOCK');
    END;

    INSERT INTO handovers (
        event_id,
        ticket_id,
        service_table_id,
        collector_name,
        out_of_wave,
        client_event_id
    ) VALUES (
        v_desk.event_id,
        v_ticket.id,
        v_desk.table_id,
        NULLIF(trim(COALESCE(p_collector_name, '')), ''),
        COALESCE(p_out_of_wave, false),
        COALESCE(p_client_event_id, gen_random_uuid())
    )
    RETURNING id, claimed_at INTO v_handover;

    INSERT INTO stock_movements (
        event_id,
        handover_id,
        delta,
        movement_type
    ) VALUES (
        v_desk.event_id,
        v_handover.id,
        -1,
        'outbound'
    );

    INSERT INTO audit_logs (
        event_id,
        actor,
        action,
        service_table_id,
        result,
        metadata
    ) VALUES (
        v_desk.event_id,
        v_desk.table_name,
        'claim_attempt',
        v_desk.table_id,
        'success',
        jsonb_build_object(
            'ticket_id', v_ticket.id,
            'handover_id', v_handover.id,
            'code_6', v_ticket.code_6,
            'out_of_wave', COALESCE(p_out_of_wave, false)
        )
    );

    RETURN jsonb_build_object(
        'status', 'SUCCESS',
        'handover_id', v_handover.id,
        'claimed_at', v_handover.claimed_at,
        'remaining_stock', v_remaining_stock
    );
END;
$$;

REVOKE ALL ON FUNCTION claim_ticket(text, text, text, uuid, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_ticket(text, text, text, uuid, text, boolean) TO anon, authenticated;
