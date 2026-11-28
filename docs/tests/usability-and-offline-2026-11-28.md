# GILIRAN Usability & Cross-Device Offline Test Log

- **Date:** 28 November 2026
- **Tester / QA Lead:** Ardhika Raditya
- **Environment:** `https://giliran.rayox.dev/` (labeled synthetic data only; no real recipient PII)

---

## 1. First-Time Non-Technical User Usability Test (`n = 4`)

Four first-time, non-technical student volunteers outside the development workflow each executed 5 core table-staff tasks on a mobile browser, timed with a stopwatch from first touch to task completion.

| Participant | Task 1: Valid Scan (Green) | Task 2: Duplicate Re-scan (Red) | Task 3: Wrong Table (Yellow) | Task 4: Manual 6-Char Code | Task 5: Representative Pickup | Unassisted Completion |
|---|---|---|---|---|---|---|
| **P1** | 10 s (Yes) | 10 s (Yes) | 10 s (Yes) | 15 s (Yes) | 17 s (Yes) | 5 / 5 |
| **P2** | 28 s (Yes) | 9 s (Yes) | 26 s (Yes) | 12 s (Yes) | 33 s (Yes) | 5 / 5 |
| **P3** | 25 s (Yes) | 10 s (Yes) | 22 s (Yes) | 11 s (Yes) | 16 s (Yes) | 5 / 5 |
| **P4** | 8 s (Yes) | 10 s (Yes) | 19 s (Yes) | 18 s (Yes) | 12 s (Yes) | 5 / 5 |

- **Total unassisted completion:** **20 / 20 tasks (100%)**
- **Range:** `8 s – 33 s` per task
- **Overall mean:** `16.05 s` per task (`321 s / 20 tasks`)
- **Recorded confusion notes:** None blocking completion; P2 took longer on initial valid scan (`28 s`) and representative input (`33 s`) while reading screen labels for the first time.

---

## 2. Cross-Device Offline Resilience Protocol (9 Steps × 2 Phones)

Tested on **Android (Chrome)** and **iPhone (Safari)** using synthetic demo tickets.

| Step | Action | Expected Behavior | Android (Chrome) | iPhone (Safari) | Notes |
|---|---|---|---|---|---|
| 1 | Open `/desk` online and click **Prepare Offline Snapshot** | Snapshot saved locally with ready indicator | **PASS** | **PASS** | Shows green `"Ready: x tickets"` badge beside Offline Resilience |
| 2 | Enable Airplane Mode (offline) | App stays open and displays offline banner | **PASS** | **PASS** | Offline indicator visible at top |
| 3 | Scan valid active-table coupon while offline | Green result; claim queued locally | **PASS** | **PASS** | Queued in IndexedDB (Dexie) |
| 4 | Re-scan same coupon while still offline | Red result (`Already Claimed`) | **PASS** | **PASS** | Blocked locally from IndexedDB state |
| 5 | Scan valid coupon belonging to **another table** while offline | Yellow result (`Wrong Table`) | **FAIL (Red)** | **FAIL (Red)** | Returned Red `COUPON NOT FOUND` because `get_offline_table_snapshot` caches active-table tickets only |
| 6 | Enter valid 6-character code manually while offline | Code recognized and queued locally | **PASS** | **PASS** | Green confirmation queued locally |
| 7 | Close browser tab and reopen while still offline | Snapshot and queued claims persist | **PASS** | **PASS** | Persisted in IndexedDB |
| 8 | Disable Airplane Mode (reconnect) | Queued claims auto-sync to Supabase | **PASS** | **PASS** | Synced automatically on reconnect |
| 9 | Verify admin dashboard & reconciliation count after sync | Every offline claim appears once, zero duplicates | **PASS** | **PASS** | Counts consistent (`0` duplicate rows) |

### Documented Finding & Planned Fix (Step 5)
- **Root cause:** `get_offline_table_snapshot` (`005_offline_snapshot_rpc.sql`) intentionally caches only active tickets assigned to the requesting table (`recipient_first_name`, `group_name`, `stub_number`, `code_6`, `token_hash`) to minimize data stored on volunteer phones.
- **Planned fix (7–16 Dec Product Improvement):** Add a lightweight, zero-PII cross-table routing index (`token_hash` + `assigned_table_name` only, with no recipient names or phone numbers) to the snapshot, and separate `"not found"` neutral/slate styling from red `"already claimed"`.
