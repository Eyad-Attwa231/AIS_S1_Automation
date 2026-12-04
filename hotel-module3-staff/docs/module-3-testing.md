# Module 3 Testing & Verification Guide

## 1. Automated Verification Commands

```bash
npm run lint        # Oxlint static analysis (0 errors)
npm run typecheck   # TypeScript project references check (tsc -b)
npm test            # Vitest unit, UI, Edge Function & real PGlite PostgreSQL 16 integration suites
npm run build       # Full TypeScript + Vite production bundle build
```

All four checks run automatically in GitHub Actions (`.github/workflows/ci.yml`) on every push and pull request without requiring an external `AI_API_KEY` or live database credentials.

---

## 2. Honest Verification Classification

### Tier 1 — Verified with Real Local Integration Tests (`npm test`)
- **Real PostgreSQL 16 DDL, RLS, Triggers & Concurrency (`src/test/postgresRlsAndTriggers.integration.test.ts` via `@electric-sql/pglite`):**
  - Applies migrations `20261125000100` through `20261126000500` onto a real in-process PostgreSQL 16 engine.
  - Verifies `anon`, `guest`, `employee`, and `admin` RLS policies and `SECURITY DEFINER` function execution privileges (`REVOKE ... FROM PUBLIC, anon, authenticated`).
  - Verifies employees can only read/update their own assigned tasks, cannot alter protected columns (`priority`, `assigned_employee_id`, `auto_reassigned_at`), cannot spoof `hms.audit_actor_id` / `hms.audit_source`, and neither staff nor admins can forge, update, or delete `public.task_events`.
  - Verifies real forward & multi-task reverse synchronization triggers (`M2 ↔ M3`), proving a multi-task guest request stays `'processing'` until **all** non-cancelled linked tasks reach `'completed'`, transitions to `'resolved'` with a single guest notification, and reverts to `'processing'` if reopened.
  - Verifies row-locked `rpc_m3_assign_or_reassign_task` concurrency conflict detection (`409 concurrent_assignment_conflict`), off-duty staff rejection (`employee_off_duty`), and durable `auto_reassigned_at` one-time overdue reassignment (even after `notifications` are deleted).
- **Real Edge Function Request/Response Handlers (`src/test/edgeFunctions.integration.test.ts`):**
  - Executes `createWorkflowGatewayHandler` and `createAiInsightsHandler` end-to-end: `401` missing/invalid JWT, `403` guest/employee on admin routes and `mode: "overview"`, `409` concurrent reassignment conflicts, PII redaction & pseudonymous staff labels on outbound provider requests, bounded retry on `503`, `502` rejection on forbidden HR/firing LLM output, and strict per-user/per-role cache isolation.
- **RTL/LTR Component & Domain Logic Suites:**
  - `src/test/lifecycleAndSla.test.ts`
  - `src/test/shiftAndAssignment.test.ts`
  - `src/test/notificationsAndUrlState.test.ts`
  - `src/test/aiSafeguardsAndAnalytics.test.ts`
  - `src/test/taskServiceAuthorization.test.ts`
  - `src/test/uiComponentsAndWorkflows.test.tsx`

### Tier 2 — Verified with Mocks / Static & SQL Query Inspection Only
- **n8n Node Graph Execution Engine:** Docker Desktop daemon was offline during the final review pass, so n8n JSON structure, connections, `responseNode` mode, and their embedded PostgreSQL queries were verified via static JSON assertions + executing the SQL queries against PGlite rather than triggering a live Docker n8n container run.
- **External LLM Network Transport:** Gemini / OpenAI HTTP responses are mocked at the `fetch` boundary in tests (no live paid API calls during CI).

### Tier 3 — Awaiting Live Deployment Verification (Pending Approval)
- Applying SQL migrations `20261125000100`–`20261126000500` to live Supabase (`mgsbvvhegzucyehxsgwz`).
- Deploying `workflow-gateway` and `module3-ai-insights` with live server secrets (`AI_API_KEY`, `N8N_BASE_URL`, `N8N_GATEWAY_SECRET`).
- Importing `HOTEL_M3_TASK_ASSIGNMENT.json` and `HOTEL_M3_NOTIFICATIONS_ESCALATION.json` into the running n8n instance and configuring `private.m3_webhook_config`.
See [`docs/module-3-deployment-approval-checklist.md`](./module-3-deployment-approval-checklist.md) for the post-deployment smoke tests.
