-- Test Script: 007_append_only_test.sql
-- Jalankan di Supabase STAGING SQL Editor setelah menerapkan 007_ledger_append_only.sql.
-- Skrip ini dibungkus BEGIN ... ROLLBACK sehingga tidak meninggalkan data uji di database staging.

BEGIN;

DO $$
DECLARE
    v_owner_id uuid;
    v_event_id uuid;
    v_table_id uuid;
    v_group_id uuid;
    v_recipient_id uuid;
    v_ticket_id uuid;
    v_handover_id uuid;
    v_test_table_token constant text := 'staging-append-only-table-007';
    v_test_ticket_token constant text := 'staging-append-only-ticket-007';
    v_claim_resp jsonb;
BEGIN
    -- 1. Ambil 1 user existing di staging sebagai owner event uji
    SELECT id INTO v_owner_id FROM auth.users LIMIT 1;
    IF v_owner_id IS NULL THEN
        RAISE EXCEPTION 'Test gagal setup: tidak ada user di auth.users pada database staging.';
    END IF;

    -- 2. Buat data uji: event, service_table, group, recipient, ticket
    INSERT INTO events (
        owner_id, name, event_date, package_type,
        initial_stock, remaining_stock, table_count, status
    ) VALUES (
        v_owner_id, '__TEST_APPEND_ONLY_007__', CURRENT_DATE, 'Sembako',
        10, 10, 1, 'active'
    )
    RETURNING id INTO v_event_id;

    INSERT INTO service_tables (
        event_id, name, link_token_hash, link_status
    ) VALUES (
        v_event_id, 'Meja Uji 007',
        encode(digest(v_test_table_token, 'sha256'), 'hex'), 'active'
    )
    RETURNING id INTO v_table_id;

    INSERT INTO groups (event_id, name, family_count, service_table_id)
    VALUES (v_event_id, 'Kelompok Uji', 1, v_table_id)
    RETURNING id INTO v_group_id;

    INSERT INTO recipients (event_id, group_id, name, family_size)
    VALUES (v_event_id, v_group_id, 'Penerima Uji', 4)
    RETURNING id INTO v_recipient_id;

    INSERT INTO tickets (
        event_id, recipient_id, token_hash, code_6, stub_number, status, issue_version
    ) VALUES (
        v_event_id, v_recipient_id,
        encode(digest(v_test_ticket_token, 'sha256'), 'hex'),
        'TST007', 1, 'active', 1
    )
    RETURNING id INTO v_ticket_id;

    -- 3. Pastikan INSERT ke handovers via claim_ticket berjalan normal
    v_claim_resp := claim_ticket(
        v_test_table_token,
        v_test_ticket_token,
        NULL,
        gen_random_uuid(),
        NULL,
        false
    );

    IF v_claim_resp->>'status' <> 'SUCCESS' THEN
        RAISE EXCEPTION 'Setup gagal: claim_ticket mengembalikan %', v_claim_resp;
    END IF;

    v_handover_id := (v_claim_resp->>'handover_id')::uuid;

    -- 4. Uji sebagai role authenticated (pemilik event)
    PERFORM set_config('request.jwt.claim.sub', v_owner_id::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner_id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;

    -- 4a. UPDATE handovers harus ditolak
    BEGIN
        UPDATE handovers SET collector_name = 'diubah' WHERE id = v_handover_id;
        RAISE EXCEPTION 'FAIL: UPDATE handovers oleh authenticated seharusnya ditolak.';
    EXCEPTION
        WHEN insufficient_privilege OR raise_exception THEN
            NULL; -- Ditolak sesuai harapan
    END;

    -- 4b. DELETE handovers harus ditolak
    BEGIN
        DELETE FROM handovers WHERE id = v_handover_id;
        RAISE EXCEPTION 'FAIL: DELETE handovers oleh authenticated seharusnya ditolak.';
    EXCEPTION
        WHEN insufficient_privilege OR raise_exception THEN
            NULL; -- Ditolak sesuai harapan
    END;

    -- 4c. DELETE ticket yang sudah punya handover harus ditolak (FK ON DELETE RESTRICT)
    BEGIN
        DELETE FROM tickets WHERE id = v_ticket_id;
        RAISE EXCEPTION 'FAIL: DELETE tickets ber-handover oleh authenticated seharusnya ditolak.';
    EXCEPTION
        WHEN foreign_key_violation OR raise_exception THEN
            NULL; -- Ditolak sesuai harapan
    END;

    RESET ROLE;

    -- 5. Uji sebagai role anon
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}'::text, true);
    SET LOCAL ROLE anon;

    -- 5a. UPDATE handovers harus ditolak
    BEGIN
        UPDATE handovers SET collector_name = 'diubah' WHERE id = v_handover_id;
        RAISE EXCEPTION 'FAIL: UPDATE handovers oleh anon seharusnya ditolak.';
    EXCEPTION
        WHEN insufficient_privilege OR raise_exception THEN
            NULL;
    END;

    -- 5b. DELETE handovers harus ditolak
    BEGIN
        DELETE FROM handovers WHERE id = v_handover_id;
        RAISE EXCEPTION 'FAIL: DELETE handovers oleh anon seharusnya ditolak.';
    EXCEPTION
        WHEN insufficient_privilege OR raise_exception THEN
            NULL;
    END;

    -- 5c. DELETE ticket ber-handover harus ditolak
    BEGIN
        DELETE FROM tickets WHERE id = v_ticket_id;
        RAISE EXCEPTION 'FAIL: DELETE tickets ber-handover oleh anon seharusnya ditolak.';
    EXCEPTION
        WHEN insufficient_privilege OR foreign_key_violation OR raise_exception THEN
            NULL;
    END;

    RESET ROLE;

    -- 6. Uji langsung trigger append-only (bahkan sebagai role pemilik tabel / postgres)
    BEGIN
        UPDATE handovers SET collector_name = 'bypass' WHERE id = v_handover_id;
        RAISE EXCEPTION 'FAIL: Trigger append-only tidak memblokir UPDATE.';
    EXCEPTION
        WHEN raise_exception THEN
            IF SQLERRM NOT LIKE '%handovers is append-only%' THEN
                RAISE EXCEPTION 'Pesan error trigger tidak sesuai: %', SQLERRM;
            END IF;
    END;

    BEGIN
        DELETE FROM handovers WHERE id = v_handover_id;
        RAISE EXCEPTION 'FAIL: Trigger append-only tidak memblokir DELETE.';
    EXCEPTION
        WHEN raise_exception THEN
            IF SQLERRM NOT LIKE '%handovers is append-only%' THEN
                RAISE EXCEPTION 'Pesan error trigger tidak sesuai: %', SQLERRM;
            END IF;
    END;

    RAISE NOTICE 'PASS: INSERT via claim_ticket sukses, dan UPDATE/DELETE handovers serta DELETE tiket ber-handover ditolak untuk authenticated, anon, maupun trigger level.';
END;
$$;

ROLLBACK;
