-- GILIRAN Append-Only Ledger Protection for handovers
-- Prevents any UPDATE or DELETE on handovers and blocks cascading deletes
-- from tickets or events that already have handover records.

-- 1. Trigger function to enforce append-only behavior on handovers
CREATE OR REPLACE FUNCTION prevent_handovers_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'handovers is append-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_handovers_append_only ON handovers;

CREATE TRIGGER trg_handovers_append_only
    BEFORE UPDATE OR DELETE ON handovers
    FOR EACH ROW
    EXECUTE FUNCTION prevent_handovers_mutation();

-- 2. Replace ON DELETE CASCADE with ON DELETE RESTRICT on handovers.ticket_id and handovers.event_id
DO $$
DECLARE
    v_conname text;
BEGIN
    -- Drop existing FK constraint(s) on handovers.ticket_id
    FOR v_conname IN
        SELECT con.conname
        FROM pg_constraint con
        JOIN pg_class tbl ON tbl.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = tbl.relnamespace
        JOIN pg_attribute att ON att.attrelid = tbl.oid AND att.attnum = ANY(con.conkey)
        WHERE n.nspname = 'public'
          AND tbl.relname = 'handovers'
          AND con.contype = 'f'
          AND att.attname = 'ticket_id'
    LOOP
        EXECUTE format('ALTER TABLE public.handovers DROP CONSTRAINT %I', v_conname);
    END LOOP;

    -- Drop existing FK constraint(s) on handovers.event_id
    FOR v_conname IN
        SELECT con.conname
        FROM pg_constraint con
        JOIN pg_class tbl ON tbl.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = tbl.relnamespace
        JOIN pg_attribute att ON att.attrelid = tbl.oid AND att.attnum = ANY(con.conkey)
        WHERE n.nspname = 'public'
          AND tbl.relname = 'handovers'
          AND con.contype = 'f'
          AND att.attname = 'event_id'
    LOOP
        EXECUTE format('ALTER TABLE public.handovers DROP CONSTRAINT %I', v_conname);
    END LOOP;
END;
$$;

ALTER TABLE public.handovers
    ADD CONSTRAINT handovers_ticket_id_fkey
        FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE RESTRICT,
    ADD CONSTRAINT handovers_event_id_fkey
        FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE RESTRICT;

NOTIFY pgrst, 'reload schema';
