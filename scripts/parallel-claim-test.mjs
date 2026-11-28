#!/usr/bin/env node
/**
 * GILIRAN — Real Parallel Atomic Claim Verification Script (PostgreSQL / Supabase)
 *
 * Unlike `tests/giliran.spec.ts` (which tests an in-memory JS model), this script
 * fires real concurrent HTTP RPC requests to Supabase PostgreSQL (`claim_ticket`)
 * on a STAGING synthetic event and saves raw JSON evidence to `docs/tests/`.
 *
 * Required environment variables (NEVER hardcode secrets in code):
 *   SUPABASE_URL       — Your Supabase STAGING project URL
 *   SUPABASE_ANON_KEY  — Your Supabase STAGING anon key
 *   TABLE_TOKEN        — Active desk link token (?t=...) for a synthetic staging table
 *
 * Optional environment variables:
 *   CONCURRENCY        — Parallel callers per ticket (default: 10)
 *   MAX_TICKETS        — Maximum active tickets to test (default: 50)
 *
 * Usage:
 *   SUPABASE_URL="https://xxxx.supabase.co" \
 *   SUPABASE_ANON_KEY="eyJ..." \
 *   TABLE_TOKEN="your_staging_table_token" \
 *   node scripts/parallel-claim-test.mjs
 */

import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL)?.trim();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY)?.trim();
const TABLE_TOKEN = process.env.TABLE_TOKEN?.trim();
const CONCURRENCY = Number(process.env.CONCURRENCY || 10);
const MAX_TICKETS = Number(process.env.MAX_TICKETS || 50);

// Safety guardrail: prevent accidentally modifying the live judge demo DB
const KNOWN_PROD_HOST = 'koqupzvyijwtprqmhzmv.supabase.co';
if (SUPABASE_URL && SUPABASE_URL.includes(KNOWN_PROD_HOST) && process.env.ALLOW_PRODUCTION !== 'YES') {
  console.error('ABORTED: SUPABASE_URL points to the live production judge demo.');
  console.error('Run this script against STAGING first. (If you intentionally created a separate synthetic test event on production, set ALLOW_PRODUCTION=YES.)');
  process.exit(1);
}

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !TABLE_TOKEN) {
  console.error('Missing required environment variables.');
  console.error('Please set SUPABASE_URL, SUPABASE_ANON_KEY, and TABLE_TOKEN.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});

async function main() {
  const startedAt = new Date().toISOString();
  console.log('=== GILIRAN Real Parallel Atomic Claim Test ===');
  console.log(`Started at   : ${startedAt}`);
  console.log(`Concurrency  : ${CONCURRENCY} parallel calls per ticket`);
  console.log(`Max tickets  : ${MAX_TICKETS}`);
  console.log('');

  // 1. Read desk context before test
  const { data: ctxBefore, error: ctxErr } = await supabase.rpc('get_desk_context', {
    p_table_token: TABLE_TOKEN,
  });
  if (ctxErr || !ctxBefore?.valid) {
    console.error('Failed to read desk context:', ctxErr?.message || ctxBefore);
    process.exit(1);
  }
  const stockBefore = ctxBefore.remaining_stock;
  console.log(`Event        : ${ctxBefore.event_name} (status: ${ctxBefore.event_status})`);
  console.log(`Table        : ${ctxBefore.table_name}`);
  console.log(`Stock before : ${stockBefore}`);

  if (ctxBefore.event_status !== 'active') {
    console.error(`ABORTED: Event status is "${ctxBefore.event_status}". Set event to "active" first.`);
    process.exit(1);
  }

  // 2. Fetch active tickets for this table using get_offline_table_snapshot
  const { data: snap, error: snapErr } = await supabase.rpc('get_offline_table_snapshot', {
    p_table_token: TABLE_TOKEN,
  });
  if (snapErr || !snap?.valid) {
    console.error('Failed to fetch table tickets via get_offline_table_snapshot:', snapErr?.message || snap);
    console.error('Make sure migration 005_offline_snapshot_rpc.sql is deployed on this Supabase project.');
    process.exit(1);
  }

  const activeTickets = (snap.tickets || []).filter((t) => t.status === 'active').slice(0, MAX_TICKETS);
  if (activeTickets.length === 0) {
    console.error('No active tickets found for this table. Generate synthetic tickets first.');
    process.exit(1);
  }
  console.log(`Active tickets selected: ${activeTickets.length}\n`);

  // 3. Scenario A: Parallel claim race per ticket
  const ticketResults = [];
  let totalCalls = 0;
  let totalSuccess = 0;
  let totalAlreadyClaimed = 0;
  let totalOutOfStock = 0;
  let totalErrors = 0;
  let doubleWinners = 0;
  let firstWinningPayload = null;

  for (let idx = 0; idx < activeTickets.length; idx++) {
    const ticket = activeTickets[idx];
    const clientEventIds = Array.from({ length: CONCURRENCY }, () => randomUUID());

    const t0 = performance.now();
    const responses = await Promise.all(
      clientEventIds.map(async (clientEventId) => {
        const callStart = performance.now();
        const { data, error } = await supabase.rpc('claim_ticket', {
          p_table_token: TABLE_TOKEN,
          p_ticket_token: null,
          p_code_6: ticket.code_6,
          p_client_event_id: clientEventId,
          p_collector_name: null,
          p_out_of_wave: false,
        });
        const latencyMs = Math.round(performance.now() - callStart);
        return {
          client_event_id: clientEventId,
          status: error ? 'RPC_ERROR' : data?.status || 'UNKNOWN',
          error: error?.message || null,
          remaining_stock: data?.remaining_stock ?? null,
          latency_ms: latencyMs,
        };
      }),
    );
    const roundMs = Math.round(performance.now() - t0);

    const successes = responses.filter((r) => r.status === 'SUCCESS');
    const alreadyClaimed = responses.filter((r) => r.status === 'ALREADY_CLAIMED');
    const outOfStock = responses.filter((r) => r.status === 'OUT_OF_STOCK');
    const errors = responses.filter(
      (r) => !['SUCCESS', 'ALREADY_CLAIMED', 'OUT_OF_STOCK'].includes(r.status),
    );

    totalCalls += responses.length;
    totalSuccess += successes.length;
    totalAlreadyClaimed += alreadyClaimed.length;
    totalOutOfStock += outOfStock.length;
    totalErrors += errors.length;

    if (successes.length > 1) {
      doubleWinners += 1;
    }
    if (!firstWinningPayload && successes.length === 1) {
      firstWinningPayload = {
        code_6: ticket.code_6,
        client_event_id: successes[0].client_event_id,
      };
    }

    ticketResults.push({
      round: idx + 1,
      code_6: ticket.code_6,
      concurrency: CONCURRENCY,
      success_count: successes.length,
      already_claimed_count: alreadyClaimed.length,
      out_of_stock_count: outOfStock.length,
      error_count: errors.length,
      round_ms: roundMs,
      min_latency_ms: Math.min(...responses.map((r) => r.latency_ms)),
      max_latency_ms: Math.max(...responses.map((r) => r.latency_ms)),
    });

    process.stdout.write(
      `[${String(idx + 1).padStart(2, '0')}/${activeTickets.length}] ${ticket.code_6} -> ` +
        `SUCCESS=${successes.length}, ALREADY_CLAIMED=${alreadyClaimed.length}, ` +
        `OUT_OF_STOCK=${outOfStock.length}, ERR=${errors.length} (${roundMs}ms)\n`,
    );
  }

  // 4. Scenario B: Idempotency replay with the exact same client_event_id
  let idempotencyResult = null;
  if (firstWinningPayload) {
    const { data, error } = await supabase.rpc('claim_ticket', {
      p_table_token: TABLE_TOKEN,
      p_ticket_token: null,
      p_code_6: firstWinningPayload.code_6,
      p_client_event_id: firstWinningPayload.client_event_id,
      p_collector_name: null,
      p_out_of_wave: false,
    });
    idempotencyResult = {
      code_6: firstWinningPayload.code_6,
      status: error ? 'RPC_ERROR' : data?.status,
      idempotent: Boolean(data?.idempotent),
      passed: !error && data?.status === 'SUCCESS' && data?.idempotent === true,
    };
  }

  // 5. Read desk context after test to verify stock consistency
  const { data: ctxAfter } = await supabase.rpc('get_desk_context', {
    p_table_token: TABLE_TOKEN,
  });
  const stockAfter = ctxAfter?.remaining_stock ?? null;
  const expectedStockAfter = stockBefore - totalSuccess;
  const stockConsistent = stockAfter !== null && stockAfter === expectedStockAfter && stockAfter >= 0;

  const passedAll =
    doubleWinners === 0 &&
    totalErrors === 0 &&
    stockConsistent &&
    (idempotencyResult ? idempotencyResult.passed : true);

  const report = {
    test_name: 'GILIRAN Real Parallel Atomic Claim Verification',
    environment: 'Supabase PostgreSQL (synthetic staging data)',
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    event_name: ctxBefore.event_name,
    table_name: ctxBefore.table_name,
    config: {
      tickets_tested: activeTickets.length,
      concurrency_per_ticket: CONCURRENCY,
      total_parallel_calls: totalCalls,
    },
    summary: {
      passed_all: passedAll,
      double_winners: doubleWinners,
      total_success: totalSuccess,
      total_already_claimed: totalAlreadyClaimed,
      total_out_of_stock: totalOutOfStock,
      total_errors: totalErrors,
      stock_before: stockBefore,
      stock_after: stockAfter,
      expected_stock_after: expectedStockAfter,
      stock_consistent: stockConsistent,
      idempotency_check: idempotencyResult,
    },
    limitations: [
      'Executed from a single client machine using Promise.all over HTTPS, not 10 separate physical phones.',
      'Tests online PostgreSQL atomic locking only; offline conflict sync requires separate multi-device browser tests.',
      'Uses synthetic recipient data only.',
    ],
    rounds: ticketResults,
  };

  // Save raw JSON log (contains NO secrets or tokens)
  const dateTag = startedAt.slice(0, 10);
  const outDir = path.resolve(process.cwd(), 'docs', 'tests');
  mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `parallel-claim-${dateTag}.json`);
  writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');

  console.log('\n=== SUMMARY ===');
  console.log(`Tickets tested   : ${activeTickets.length} x ${CONCURRENCY} parallel calls = ${totalCalls} total RPC calls`);
  console.log(`Double winners   : ${doubleWinners} (expected: 0)`);
  console.log(`Total SUCCESS    : ${totalSuccess}`);
  console.log(`Already claimed  : ${totalAlreadyClaimed}`);
  console.log(`Out of stock     : ${totalOutOfStock}`);
  console.log(`Errors           : ${totalErrors}`);
  console.log(`Stock            : ${stockBefore} -> ${stockAfter} (expected: ${expectedStockAfter}, consistent: ${stockConsistent})`);
  console.log(`Idempotency test : ${idempotencyResult?.passed ? 'PASS' : 'FAIL'}`);
  console.log(`OVERALL RESULT   : ${passedAll ? 'PASS' : 'FAIL'}`);
  console.log(`Log saved to     : ${outPath}`);

  if (!passedAll) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
