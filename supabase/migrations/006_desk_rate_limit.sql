-- GILIRAN Desk Rate Limiting for Manual Code / Ticket Lookup
-- Protects check_ticket_for_desk and claim_ticket against brute-force attempts
-- from anonymous /desk sessions.

-- 1. Internal counter & block state table (not directly accessible to anon/authenticated)
CREATE TABLE IF NOT EXISTS desk_rate_limits (
    service_table_id uuid PRIMARY KEY REFERENCES service_tables(id) ON DELETE CASCADE,
    window_started_at timestamptz NOT NULL DEFAULT now(),
    failed_attempts int NOT NULL DEFAULT 0,
    blocked_until timestamptz
);

ALTER TABLE desk_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE desk_rate_limits FROM PUBLIC, anon, authenticated;

-- 2. Internal helper: check if a service table is currently rate-limited
CREATE OR REPLACE FUNCTION _desk_rate_limit_check(
    p_table_id uuid,
    p_event_id uuid,
    p_table_name text,
    p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_now timestamptz := now();
    v_blocked_until timestamptz;
    v_retry_after int;
BEGIN
    SELECT d.blocked_until
    INTO v_blocked_until
    FROM desk_rate_limits d
    WHERE d.service_table_id = p_table_id;

    IF v_blocked_until IS NOT NULL AND v_blocked_until > v_now THEN
        v_retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_blocked_until - v_now)))::int);

        INSERT INTO audit_logs (
            event_id,
            actor,
            action,
            service_table_id,
            result,
            metadata
        ) VALUES (
            p_event_id,
            p_table_name,
            p_action,
            p_table_id,
            'rate_limited',
            jsonb_build_object(
                'retry_after_seconds', v_retry_after,
                'blocked_until', v_blocked_until
            )
        );

        RETURN jsonb_build_object(
            'status', 'RATE_LIMITED',
            'retry_after_seconds', v_retry_after
        );
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION _desk_rate_limit_check(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;

-- 3. Internal helper: record a NOT_FOUND attempt and block if threshold is reached
CREATE OR REPLACE FUNCTION _desk_rate_limit_record_failure(
    p_table_id uuid,
    p_event_id uuid,
    p_table_name text,
    p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    c_max_attempts constant int := 10;
    c_window_seconds constant int := 60;
    c_block_seconds constant int := 300; -- 5 minutes
    v_now timestamptz := now();
    v_failed_attempts int;
    v_blocked_until timestamptz;
    v_retry_after int;
BEGIN
    INSERT INTO desk_rate_limits (
        service_table_id,
        window_started_at,
        failed_attempts,
        blocked_until
    ) VALUES (
        p_table_id,
        v_now,
        1,
        NULL
    )
    ON CONFLICT (service_table_id) DO UPDATE
    SET
        window_started_at = CASE
            WHEN desk_rate_limits.blocked_until IS NOT NULL AND desk_rate_limits.blocked_until <= v_now THEN v_now
            WHEN desk_rate_limits.window_started_at + make_interval(secs => c_window_seconds) <= v_now THEN v_now
            ELSE desk_rate_limits.window_started_at
        END,
        failed_attempts = CASE
            WHEN desk_rate_limits.blocked_until IS NOT NULL AND desk_rate_limits.blocked_until <= v_now THEN 1
            WHEN desk_rate_limits.window_started_at + make_interval(secs => c_window_seconds) <= v_now THEN 1
            ELSE desk_rate_limits.failed_attempts + 1
        END,
        blocked_until = CASE
            WHEN (
                CASE
                    WHEN desk_rate_limits.blocked_until IS NOT NULL AND desk_rate_limits.blocked_until <= v_now THEN 1
                    WHEN desk_rate_limits.window_started_at + make_interval(secs => c_window_seconds) <= v_now THEN 1
                    ELSE desk_rate_limits.failed_attempts + 1
                END
            ) >= c_max_attempts THEN v_now + make_interval(secs => c_block_seconds)
            ELSE NULL
        END
    RETURNING failed_attempts, blocked_until
    INTO v_failed_attempts, v_blocked_until;

    IF v_blocked_until IS NOT NULL AND v_blocked_until > v_now THEN
        v_retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_blocked_until - v_now)))::int);

        INSERT INTO audit_logs (
            event_id,
            actor,
            action,
            service_table_id,
            result,
            metadata
        ) VALUES (
            p_event_id,
            p_table_name,
            p_action,
            p_table_id,
            'rate_limited',
            jsonb_build_object(
                'failed_attempts', v_failed_attempts,
                'retry_after_seconds', v_retry_after,
                'blocked_until', v_blocked_until
            )
        );

        RETURN jsonb_build_object(
            'status', 'RATE_LIMITED',
            'retry_after_seconds', v_retry_after
        );
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION _desk_rate_limit_record_failure(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;

-- 4. Update check_ticket_for_desk with rate-limit check & NOT_FOUND tracking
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
    v_rate_limit_resp jsonb;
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

    v_rate_limit_resp := _desk_rate_limit_check(
        v_desk.table_id,
        v_desk.event_id,
        v_desk.table_name,
        'check_ticket'
    );
    IF v_rate_limit_resp IS NOT NULL THEN
        RETURN v_rate_limit_resp;
    END IF;

    IF p_ticket_token IS NOT NULL AND trim(p_ticket_token) <> '' THEN
        v_ticket_hash := encode(digest(p_ticket_token, 'sha256'), 'hex');
    END IF;

    IF p_code_6 IS NOT NULL AND trim(p_code_6) <> '' THEN
        v_code_6 := upper(trim(p_code_6));
    END IF;

    IF v_ticket_hash IS NULL AND v_code_6 IS NULL THEN
        v_rate_limit_resp := _desk_rate_limit_record_failure(
            v_desk.table_id,
            v_desk.event_id,
            v_desk.table_name,
            'check_ticket'
        );
        IF v_rate_limit_resp IS NOT NULL THEN
            RETURN v_rate_limit_resp;
        END IF;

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
        v_rate_limit_resp := _desk_rate_limit_record_failure(
            v_desk.table_id,
            v_desk.event_id,
            v_desk.table_name,
            'check_ticket'
        );
        IF v_rate_limit_resp IS NOT NULL THEN
            RETURN v_rate_limit_resp;
        END IF;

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

-- 5. Update claim_ticket with rate-limit check & NOT_FOUND tracking
-- Preserves atomic claim logic (UPDATE tickets ... WHERE status = 'active').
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
    v_rate_limit_resp jsonb;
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

    v_rate_limit_resp := _desk_rate_limit_check(
        v_desk.table_id,
        v_desk.event_id,
        v_desk.table_name,
        'claim_attempt'
    );
    IF v_rate_limit_resp IS NOT NULL THEN
        RETURN v_rate_limit_resp;
    END IF;

    IF p_ticket_token IS NOT NULL AND trim(p_ticket_token) <> '' THEN
        v_ticket_hash := encode(digest(p_ticket_token, 'sha256'), 'hex');
    END IF;

    IF p_code_6 IS NOT NULL AND trim(p_code_6) <> '' THEN
        v_code_6 := upper(trim(p_code_6));
    END IF;

    IF v_ticket_hash IS NULL AND v_code_6 IS NULL THEN
        v_rate_limit_resp := _desk_rate_limit_record_failure(
            v_desk.table_id,
            v_desk.event_id,
            v_desk.table_name,
            'claim_attempt'
        );
        IF v_rate_limit_resp IS NOT NULL THEN
            RETURN v_rate_limit_resp;
        END IF;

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
        v_rate_limit_resp := _desk_rate_limit_record_failure(
            v_desk.table_id,
            v_desk.event_id,
            v_desk.table_name,
            'claim_attempt'
        );
        IF v_rate_limit_resp IS NOT NULL THEN
            RETURN v_rate_limit_resp;
        END IF;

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

NOTIFY pgrst, 'reload schema';
