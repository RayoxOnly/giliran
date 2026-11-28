-- GILIRAN Representative Handovers List RPC
-- Allows an authenticated event owner to list all handovers collected by a
-- representative (non-empty collector_name) for their own event.

CREATE OR REPLACE FUNCTION get_representative_handovers(p_event_id uuid)
RETURNS TABLE (
    handover_id uuid,
    claimed_at timestamptz,
    table_name text,
    collector_name text,
    recipient_name text,
    stub_number int,
    code_6 varchar(6)
)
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

    RETURN QUERY
    SELECT
        h.id AS handover_id,
        h.claimed_at,
        st.name AS table_name,
        trim(h.collector_name) AS collector_name,
        r.name AS recipient_name,
        t.stub_number,
        t.code_6
    FROM handovers h
    JOIN service_tables st ON st.id = h.service_table_id
    JOIN tickets t ON t.id = h.ticket_id
    JOIN recipients r ON r.id = t.recipient_id
    WHERE h.event_id = p_event_id
      AND h.collector_name IS NOT NULL
      AND trim(h.collector_name) <> ''
    ORDER BY h.claimed_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION get_representative_handovers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_representative_handovers(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
