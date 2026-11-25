-- GILIRAN Offline Snapshot & Sync Conflict Logging RPCs

-- 1. get_offline_table_snapshot(p_table_token text)
-- Returns the active ticket snapshot for a service table so the desk app
-- can verify and queue handovers while offline.
CREATE OR REPLACE FUNCTION get_offline_table_snapshot(p_table_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_table_hash text;
    v_ctx RECORD;
    v_tickets jsonb;
BEGIN
    IF p_table_token IS NULL OR trim(p_table_token) = '' THEN
        RETURN jsonb_build_object('valid', false);
    END IF;

    v_table_hash := encode(digest(p_table_token, 'sha256'), 'hex');

    SELECT
        e.id AS event_id,
        st.id AS table_id,
        st.name AS table_name
    INTO v_ctx
    FROM service_tables st
    JOIN events e ON e.id = st.event_id
    WHERE st.link_token_hash = v_table_hash
      AND st.link_status = 'active'
      AND e.status <> 'closed';

    IF NOT FOUND THEN
        RETURN jsonb_build_object('valid', false);
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'ticket_id', t.id,
                'token_hash', t.token_hash,
                'code_6', t.code_6,
                'stub_number', t.stub_number,
                'recipient_first_name', split_part(trim(r.name), ' ', 1),
                'group_name', g.name,
                'family_size', r.family_size,
                'wave_start', g.wave_start,
                'wave_end', g.wave_end,
                'status', t.status
            )
            ORDER BY t.stub_number ASC
        ),
        '[]'::jsonb
    )
    INTO v_tickets
    FROM tickets t
    JOIN recipients r ON r.id = t.recipient_id
    JOIN groups g ON g.id = r.group_id
    WHERE g.service_table_id = v_ctx.table_id
      AND t.status = 'active';

    RETURN jsonb_build_object(
        'valid', true,
        'event_id', v_ctx.event_id,
        'table_id', v_ctx.table_id,
        'table_name', v_ctx.table_name,
        'tickets', v_tickets
    );
END;
$$;

REVOKE ALL ON FUNCTION get_offline_table_snapshot(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_offline_table_snapshot(text) TO anon, authenticated;

-- 2. log_offline_sync_conflict(...)
-- Logs an incident when a queued offline handover fails on sync because the
-- ticket was already claimed elsewhere.
CREATE OR REPLACE FUNCTION log_offline_sync_conflict(
    p_table_token text,
    p_ticket_token text DEFAULT NULL,
    p_code_6 text DEFAULT NULL,
    p_notes text DEFAULT NULL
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
    v_ticket_id uuid;
BEGIN
    IF p_table_token IS NULL OR trim(p_table_token) = '' THEN
        RETURN jsonb_build_object('logged', false);
    END IF;

    v_table_hash := encode(digest(p_table_token, 'sha256'), 'hex');

    SELECT
        st.id AS table_id,
        st.event_id
    INTO v_desk
    FROM service_tables st
    WHERE st.link_token_hash = v_table_hash
      AND st.link_status = 'active';

    IF NOT FOUND THEN
        RETURN jsonb_build_object('logged', false);
    END IF;

    IF p_ticket_token IS NOT NULL AND trim(p_ticket_token) <> '' THEN
        v_ticket_hash := encode(digest(p_ticket_token, 'sha256'), 'hex');
    END IF;

    IF p_code_6 IS NOT NULL AND trim(p_code_6) <> '' THEN
        v_code_6 := upper(trim(p_code_6));
    END IF;

    IF v_ticket_hash IS NULL AND v_code_6 IS NULL THEN
        RETURN jsonb_build_object('logged', false);
    END IF;

    SELECT t.id
    INTO v_ticket_id
    FROM tickets t
    WHERE (v_ticket_hash IS NOT NULL AND t.token_hash = v_ticket_hash)
       OR (v_code_6 IS NOT NULL AND t.event_id = v_desk.event_id AND t.code_6 = v_code_6)
    ORDER BY
        CASE t.status WHEN 'claimed' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,
        t.created_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('logged', false);
    END IF;

    INSERT INTO incidents (
        event_id,
        ticket_id,
        incident_type,
        status,
        admin_notes
    ) VALUES (
        v_desk.event_id,
        v_ticket_id,
        'conflict',
        'open',
        COALESCE(
            NULLIF(trim(p_notes), ''),
            'Offline sync conflict: ticket was already claimed while device was offline.'
        )
    );

    RETURN jsonb_build_object('logged', true);
END;
$$;

REVOKE ALL ON FUNCTION log_offline_sync_conflict(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION log_offline_sync_conflict(text, text, text, text) TO anon, authenticated;
