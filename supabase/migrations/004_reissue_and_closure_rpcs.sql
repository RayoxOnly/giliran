-- GILIRAN Ticket Reissue & Event Closure RPCs

-- 1. reissue_recipient_ticket(p_recipient_id uuid)
-- Atomically revokes any active ticket for a recipient, issues a new active
-- ticket with incremented issue_version and next event stub_number, and
-- records an audit log entry.
CREATE OR REPLACE FUNCTION reissue_recipient_ticket(p_recipient_id uuid)
RETURNS TABLE (
    recipient_id uuid,
    raw_token text,
    code_6 varchar(6),
    stub_number int,
    issue_version int
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    v_event_id uuid;
    v_next_version int;
    v_next_stub int;
    v_raw_token text;
    v_token_hash text;
    v_bytes bytea;
    v_code_6 varchar(6);
    i int;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    SELECT rec.event_id
    INTO v_event_id
    FROM recipients rec
    JOIN events e ON e.id = rec.event_id
    WHERE rec.id = p_recipient_id
      AND e.owner_id = auth.uid();

    IF v_event_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    UPDATE tickets t
    SET status = 'revoked'
    WHERE t.recipient_id = p_recipient_id
      AND t.status = 'active';

    v_next_version := COALESCE(
        (SELECT MAX(t.issue_version) FROM tickets t WHERE t.recipient_id = p_recipient_id),
        0
    ) + 1;

    v_next_stub := COALESCE(
        (SELECT MAX(t.stub_number) FROM tickets t WHERE t.event_id = v_event_id),
        0
    ) + 1;

    v_raw_token := encode(gen_random_bytes(16), 'hex');
    v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');

    LOOP
        v_bytes := gen_random_bytes(6);
        v_code_6 := '';
        FOR i IN 0..5 LOOP
            v_code_6 := v_code_6 || substr(v_alphabet, (get_byte(v_bytes, i) % 31) + 1, 1);
        END LOOP;

        EXIT WHEN NOT EXISTS (
            SELECT 1
            FROM tickets t
            WHERE t.event_id = v_event_id
              AND t.code_6 = v_code_6
              AND t.status = 'active'
        );
    END LOOP;

    INSERT INTO tickets (
        event_id,
        recipient_id,
        token_hash,
        code_6,
        stub_number,
        status,
        issue_version
    ) VALUES (
        v_event_id,
        p_recipient_id,
        v_token_hash,
        v_code_6,
        v_next_stub,
        'active',
        v_next_version
    );

    INSERT INTO audit_logs (
        event_id,
        actor,
        action,
        result,
        metadata
    ) VALUES (
        v_event_id,
        'admin',
        'reissue_ticket',
        'success',
        jsonb_build_object(
            'recipient_id', p_recipient_id,
            'new_stub_number', v_next_stub,
            'issue_version', v_next_version
        )
    );

    recipient_id := p_recipient_id;
    raw_token := v_raw_token;
    code_6 := v_code_6;
    stub_number := v_next_stub;
    issue_version := v_next_version;
    RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION reissue_recipient_ticket(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION reissue_recipient_ticket(uuid) TO authenticated;

-- 2. close_event_with_retention(p_event_id uuid, p_retention_mode text, p_retention_end_date date DEFAULT NULL)
-- Closes an event, optionally anonymizes recipient PII, revokes all /desk links,
-- and records an audit log entry.
CREATE OR REPLACE FUNCTION close_event_with_retention(
    p_event_id uuid,
    p_retention_mode text,
    p_retention_end_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1
        FROM events e
        WHERE e.id = p_event_id
          AND e.owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    IF p_retention_mode IS NULL OR p_retention_mode NOT IN ('anonymize', 'lpj_archive') THEN
        RAISE EXCEPTION 'Invalid retention_mode';
    END IF;

    IF p_retention_mode = 'anonymize' THEN
        WITH numbered AS (
            SELECT id, row_number() OVER (ORDER BY id) AS rn
            FROM recipients
            WHERE event_id = p_event_id
        )
        UPDATE recipients r
        SET name = 'Recipient #' || lpad(n.rn::text, 3, '0'),
            phone = NULL
        FROM numbered n
        WHERE r.id = n.id;
    END IF;

    UPDATE events
    SET status = 'closed',
        retention_mode = p_retention_mode,
        retention_end_date = CASE WHEN p_retention_mode = 'lpj_archive' THEN p_retention_end_date ELSE NULL END
    WHERE id = p_event_id;

    UPDATE service_tables
    SET link_status = 'revoked',
        link_token_hash = NULL
    WHERE event_id = p_event_id;

    INSERT INTO audit_logs (
        event_id,
        actor,
        action,
        result,
        metadata
    ) VALUES (
        p_event_id,
        'admin',
        'close_event',
        'success',
        jsonb_build_object(
            'retention_mode', p_retention_mode,
            'retention_end_date', CASE WHEN p_retention_mode = 'lpj_archive' THEN p_retention_end_date ELSE NULL END
        )
    );

    RETURN jsonb_build_object(
        'status', 'closed',
        'retention_mode', p_retention_mode,
        'retention_end_date', p_retention_end_date
    );
END;
$$;

REVOKE ALL ON FUNCTION close_event_with_retention(uuid, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION close_event_with_retention(uuid, text, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
