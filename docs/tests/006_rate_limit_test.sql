-- Test Script: 006_rate_limit_test.sql
-- Jalankan di Supabase STAGING SQL Editor setelah menerapkan 006_desk_rate_limit.sql.
-- Skrip ini dibungkus BEGIN ... ROLLBACK sehingga tidak meninggalkan data uji di database staging.

BEGIN;

DO $$
DECLARE
    v_owner_id uuid;
    v_event_id uuid;
    v_table_id uuid;
    v_test_token constant text := 'staging-rate-limit-test-token-006';
    v_resp jsonb;
    v_audit_count int;
    i int;
BEGIN
    -- 1. Ambil 1 user existing di staging untuk memenuhi FK events.owner_id
    SELECT id INTO v_owner_id FROM auth.users LIMIT 1;
    IF v_owner_id IS NULL THEN
        RAISE EXCEPTION 'Test gagal setup: tidak ada user di auth.users pada database staging.';
    END IF;

    -- 2. Buat event & service_table sementara (status active)
    INSERT INTO events (
        owner_id,
        name,
        event_date,
        package_type,
        initial_stock,
        remaining_stock,
        table_count,
        status
    ) VALUES (
        v_owner_id,
        '__TEST_RATE_LIMIT_006__',
        CURRENT_DATE,
        'Sembako',
        10,
        10,
        1,
        'active'
    )
    RETURNING id INTO v_event_id;

    INSERT INTO service_tables (
        event_id,
        name,
        link_token_hash,
        link_status
    ) VALUES (
        v_event_id,
        'Meja Uji Rate Limit',
        encode(digest(v_test_token, 'sha256'), 'hex'),
        'active'
    )
    RETURNING id INTO v_table_id;

    -- 3. Kirim 20 kode salah berurutan via check_ticket_for_desk
    FOR i IN 1..20 LOOP
        v_resp := check_ticket_for_desk(
            v_test_token,
            NULL,
            'BAD' || lpad(i::text, 3, '0')
        );

        IF i < 10 THEN
            IF v_resp->>'status' <> 'NOT_FOUND' THEN
                RAISE EXCEPTION 'Percobaan ke-% seharusnya NOT_FOUND, tetapi mendapat: %', i, v_resp;
            END IF;
        ELSE
            IF v_resp->>'status' <> 'RATE_LIMITED' THEN
                RAISE EXCEPTION 'Percobaan ke-% seharusnya RATE_LIMITED, tetapi mendapat: %', i, v_resp;
            END IF;

            IF COALESCE((v_resp->>'retry_after_seconds')::int, 0) <= 0 THEN
                RAISE EXCEPTION 'Percobaan ke-% retry_after_seconds tidak valid: %', i, v_resp;
            END IF;
        END IF;
    END LOOP;

    -- 4. Pastikan claim_ticket juga ikut terblokir untuk meja yang sama
    v_resp := claim_ticket(v_test_token, NULL, 'BAD999');
    IF v_resp->>'status' <> 'RATE_LIMITED' THEN
        RAISE EXCEPTION 'claim_ticket seharusnya RATE_LIMITED saat meja diblokir, tetapi mendapat: %', v_resp;
    END IF;

    -- 5. Pastikan audit_logs mencatat event rate_limited
    SELECT COUNT(*)
    INTO v_audit_count
    FROM audit_logs
    WHERE service_table_id = v_table_id
      AND result = 'rate_limited';

    IF v_audit_count < 1 THEN
        RAISE EXCEPTION 'audit_logs tidak mencatat result = rate_limited.';
    END IF;

    RAISE NOTICE 'PASS: 20 percobaan kode salah terblokir pada percobaan ke-10, claim_ticket ikut terblokir, dan % log rate_limited tercatat di audit_logs.', v_audit_count;
END;
$$;

ROLLBACK;
