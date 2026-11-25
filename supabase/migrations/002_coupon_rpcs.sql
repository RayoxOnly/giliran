-- GILIRAN Coupon Generation & Public Ticket Lookup RPCs

-- 1. generate_event_tickets(p_event_id uuid)
-- Generates cryptographically random 128-bit tokens (stored only as SHA-256 hashes)
-- and unique 6-character unambiguous uppercase codes for all recipients in an event
-- who do not currently have an active ticket.
CREATE OR REPLACE FUNCTION generate_event_tickets(p_event_id uuid)
RETURNS TABLE (
    recipient_id uuid,
    raw_token text,
    code_6 varchar(6),
    stub_number int
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    v_stub int;
    v_raw_token text;
    v_token_hash text;
    v_bytes bytea;
    v_code_6 varchar(6);
    v_issue_version int;
    r RECORD;
    i int;
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1
        FROM events e
        WHERE e.id = p_event_id
          AND e.owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    v_stub := COALESCE(
        (SELECT MAX(t.stub_number) FROM tickets t WHERE t.event_id = p_event_id),
        0
    );

    FOR r IN
        SELECT rec.id
        FROM recipients rec
        WHERE rec.event_id = p_event_id
          AND NOT EXISTS (
              SELECT 1
              FROM tickets t
              WHERE t.recipient_id = rec.id
                AND t.status = 'active'
          )
        ORDER BY rec.name, rec.id
    LOOP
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
                WHERE t.event_id = p_event_id
                  AND t.code_6 = v_code_6
                  AND t.status = 'active'
            );
        END LOOP;

        v_stub := v_stub + 1;
        v_issue_version := COALESCE(
            (SELECT MAX(t.issue_version) FROM tickets t WHERE t.recipient_id = r.id),
            0
        ) + 1;

        INSERT INTO tickets (
            event_id,
            recipient_id,
            token_hash,
            code_6,
            stub_number,
            status,
            issue_version
        ) VALUES (
            p_event_id,
            r.id,
            v_token_hash,
            v_code_6,
            v_stub,
            'active',
            v_issue_version
        );

        recipient_id := r.id;
        raw_token := v_raw_token;
        code_6 := v_code_6;
        stub_number := v_stub;
        RETURN NEXT;
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION generate_event_tickets(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION generate_event_tickets(uuid) TO authenticated;

-- 2. get_public_ticket(p_raw_token text)
-- Publicly resolves a raw coupon token to minimal non-PII ticket details
-- for active/non-closed events.
CREATE OR REPLACE FUNCTION get_public_ticket(p_raw_token text)
RETURNS TABLE (
    event_name text,
    event_status text,
    recipient_first_name text,
    group_name text,
    wave_start time,
    wave_end time,
    table_name text,
    ticket_status text,
    code_6 varchar(6),
    stub_number int
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_hash text;
BEGIN
    IF p_raw_token IS NULL OR trim(p_raw_token) = '' THEN
        RETURN;
    END IF;

    v_hash := encode(digest(p_raw_token, 'sha256'), 'hex');

    RETURN QUERY
    SELECT
        e.name,
        e.status,
        split_part(trim(r.name), ' ', 1),
        g.name,
        g.wave_start,
        g.wave_end,
        COALESCE(st.name, 'Unassigned'),
        t.status,
        t.code_6,
        t.stub_number
    FROM tickets t
    JOIN events e ON e.id = t.event_id
    JOIN recipients r ON r.id = t.recipient_id
    JOIN groups g ON g.id = r.group_id
    LEFT JOIN service_tables st ON st.id = g.service_table_id
    WHERE t.token_hash = v_hash
      AND e.status <> 'closed';
END;
$$;

REVOKE ALL ON FUNCTION get_public_ticket(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_public_ticket(text) TO anon, authenticated;
