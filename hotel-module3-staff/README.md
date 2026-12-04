> Part of the Hotel Management System team project (**Module 3: Staff & Task Management**). Team repo: https://github.com/Eyad-Attwa231/AIS_S1_Automation

# Grand Luxe Hotel — Module 3: Staff & Task Management

**Module Owner:** Ziad Walid  
**Stack:** React 19 + TypeScript + Vite 8 + Tailwind CSS v4 • Supabase (Auth, Postgres, RLS, Realtime, Edge Functions) • n8n Automation (`HOTEL_M3_TASK_ASSIGNMENT` & `HOTEL_M3_NOTIFICATIONS_ESCALATION`)

---

## 1. Module Capabilities

### Admin vs. Employee Role Capabilities
- **Administrators (`role = 'admin'`):**
  - Global **Operations & Analytics Dashboard** (task volume by department, SLA compliance trends with sample size `n`, Creation-to-Completion Lead Time vs. Active Work Time, Module 2 category/sentiment breakdown, neutral staff throughput table, and CSV export).
  - **Shift-Aware Task Assignment Engine:** Manual assignment, **Reassign Employee** with audit reason and dual staff notifications, and concurrency-safe bulk **Auto-Assign Pending** with per-task partial-failure reporting.
  - **Admin Duty Governance:** Toggle staff `On Duty` / `Off Duty` (`employees.is_active`) with optimistic updates and rollback.
  - **AI Operations Insights Center:** Bottleneck detection, backlog aging, shift coverage, recurring complaint themes, and **human-confirmed** draft reassignment recommendations.
- **Staff / Employees (`role = 'employee'`):**
  - Scoped **Staff Dashboard** and **My Assigned Tasks** (Table + Drag-and-Drop & keyboard-accessible Kanban) showing strictly tasks assigned to the authenticated employee.
  - Forward and approved backward/reopen transitions (`assigned → in_progress → completed`, step-back `in_progress → assigned`, reopen `completed → in_progress`), **Internal Staff Handover Notes**, **Task Lifecycle Audit Timeline**, and permission-scoped **Task AI Resolution Checklists**.
  - Admin routes (`Task Assignment`, `AI Operations Insights`) and duty toggles are hidden in UI and blocked at route, service, Edge Function, and Postgres RLS layers.
- **Guests & Unauthenticated Users:** Strictly blocked from accessing Module 3 UI, `tasks`, `task_events`, `task_internal_notes`, `shifts`, and internal RPCs.

### Cross-Module Contracts
- **Module 2 ↔ Module 3 Bidirectional Synchronization:**
  - *Inbound:* Classified `public.guest_requests` and negative `public.feedback` automatically create prioritized tasks with Shared Contract SLA deadlines (`urgent +1h`, `high +4h`, `normal +24h`, `low +48h`).
  - *Outbound Reverse Sync (`20261125000400`):* Row-locked, loop-free Postgres trigger aggregates all tasks linked to a `request_id` (`in_progress → processing`; all non-cancelled linked tasks `completed → resolved` with guest notification preserved; reopened `completed → in_progress → processing`; all cancelled `→ cancelled`).
- **Module 4 Shift-Aware & Priority-Weighted Assignment:**
  - Evaluates `public.shifts` using half-open UTC intervals `[start_time, end_time)` (supporting overnight shifts across midnight and exact handover boundaries without double-counting) combined with priority weights (`urgent = 3`, `high = 2`, `normal = 1`, `low = 1`).
  - Never silently assigns off-duty (`is_active = false`) employees; surfaces explicit fallback notices when no shift schedule rows exist.
- **Durable Audit Trail & Internal Notes:**
  - `public.task_events`: Append-only database-trigger ledger (`INSERT`/`UPDATE`/`DELETE` revoked from ordinary users; anti-spoofing binds authenticated client updates strictly to `auth.uid()`).
  - `public.task_internal_notes`: Staff/admin-only handover notes isolated from guest RLS and guest tables.
- **Server-Side AI Insights (`module3-ai-insights`):**
  - Deterministic metrics computed in code; LLM (`gemini` or `openai_compatible`) used strictly for structured JSON synthesis with server-only API keys, PII redaction, pseudonymous staff labels, `<untrusted_task_data>` prompt-injection sandboxing, HR/disciplinary output rejection, and mandatory human confirmation for any suggested reassignment.
  - When `AI_API_KEY` is not configured, displays **"AI Analysis Not Configured"** with an explicit opt-in `DEMO / DETERMINISTIC — NO API KEY` preview.

---

## 2. Local vs. Deployed Feature Matrix & Known Limitations

| Feature | Local / Pre-Deploy Behavior | After Approved Backend Deployment |
| :--- | :--- | :--- |
| **Auth, Role Gates, LTR/RTL, Filters, Kanban, Analytics** | Fully active against Supabase `tasks`, `employees`, `departments`, `shifts`, `notifications` | Unchanged |
| **Audit Trail (`task_events`) & Internal Notes (`task_internal_notes`)** | Gracefully falls back to baseline task timestamps & shows *"migration pending"* notice until `000400`/`000500` are applied | Full append-only DB trigger ledger + persisted staff notes |
| **M3 → M2 Reverse Status Sync & Durable `auto_reassigned_at`** | Verified in isolated local PostgreSQL (`PGlite`) integration tests | Active on live `guest_requests` & n8n 15m escalation schedule |
| **Manual Reassign & Bulk Auto-Assign** | Compatible with deployed `workflow-gateway` v27 via `assign_task` orchestration | Uses atomic row-locked `rpc_m3_assign_or_reassign_task` & `auto_assign_pending` |
| **Server-Side AI Provider (`module3-ai-insights`)** | Shows honest **AI Analysis Not Configured** + explicit `DEMO / DETERMINISTIC` preview | Live Gemini / OpenAI-compatible synthesis once `AI_API_KEY` secret is set |

**Known Limitations:**
- Live database migrations (`20261125000100`–`20261126000500`), Edge Function updates, and n8n workflow imports require explicit deployment approval (see [`docs/module-3-deployment-approval-checklist.md`](./docs/module-3-deployment-approval-checklist.md)).
- Screenshots are not bundled with synthetic claims because live browser capture against staged demo accounts was not run in this headless verification pass; run `npm run dev` locally to inspect all EN/AR views interactively.

---

## 3. End-to-End Demo Walkthrough

1. **Login & Role Scope:** Open `http://localhost:5173`, sign in as **Admin** (and toggle `عربي` / `English` in the top navbar to verify RTL/LTR, Arabic SLA countdowns, and localized notification dropdowns).
2. **Task Creation / Import (M2 → M3):** When Module 2 classifies a guest request (or via synthetic staging seed), the task enters `Pending` with its M2 category, sentiment, AI summary, room number, and SLA deadline.
3. **Shift-Aware Assignment:** Navigate to **Task Assignment** → inspect employee **On Shift / Unscheduled** badges and priority-weighted load scores (`3/2/1`) → assign manually or click **Auto-Assign Pending** to view the confirmation modal and per-task execution report.
4. **Progress & Handover:** Open **All & Assigned Tasks** → switch to **Kanban View** → drag (or click keyboard stage buttons) to move the task to **In Progress**, open **Details**, and post an **Internal Staff Handover Note** (`Staff Only • Never Visible to Guests`).
5. **Completion & M3 → M2 Reverse Synchronization:** Move the task to **Completed** → `completed_at` is stamped, the audit trail records `resolved`, and (once migration `000400` is deployed) the linked Module 2 `guest_requests` row transitions from `processing` to `resolved` (only when all non-cancelled sibling tasks are completed).
6. **Operational Analytics:** Open **Operations Dashboard** (`Admin`) → inspect **Creation-to-Completion Lead Time** vs. **Active Work Time**, **Task Volume by Department**, **SLA Compliance Trend** (with sample sizes `n`), **M2 Category Distribution**, and export CSV.
7. **AI Operations Insights:** Open **AI Operations Insights** → review evidence-backed **"What Needs Attention Now?"** cards (`TSK-...` deep links), **Backlog Aging**, **Recurring Themes**, and click **Review & Reassign** on a draft workload-balancing suggestion to see mandatory human confirmation.

---

## 4. Local Setup & Verification

```bash
npm install
cp .env.example .env   # Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY only
npm run dev            # Start local dev server

# Full verification suite (runs in CI without requiring AI_API_KEY)
npm run lint
npm run typecheck
npm test               # Includes real PGlite PostgreSQL 16 RLS/trigger integration tests
npm run build
```

---

## 5. Documentation Index

- [`docs/module-3-bugfix-report.md`](./docs/module-3-bugfix-report.md) — Bug-fix & security review evidence checklist
- [`docs/module-3-deployment-approval-checklist.md`](./docs/module-3-deployment-approval-checklist.md) — Production deployment runbook, backups & approval gate
- [`docs/module-3-architecture.md`](./docs/module-3-architecture.md) — Architecture, RLS matrix & lifecycle rules
- [`docs/module-3-setup.md`](./docs/module-3-setup.md) — Environment, migrations & stable webhook setup
- [`docs/module-3-ai-setup.md`](./docs/module-3-ai-setup.md) — Server-side AI provider configuration & safeguards
- [`docs/module-3-integrations.md`](./docs/module-3-integrations.md) — Module 2, Module 4, Module 5 & n8n contracts
- [`docs/module-3-testing.md`](./docs/module-3-testing.md) — Integration vs. unit test verification tiers
- [`docs/module-3-demo-guide.md`](./docs/module-3-demo-guide.md) — Live demo script
- [`docs/module-3-release-notes.md`](./docs/module-3-release-notes.md) — Release summary
- [`n8n_workflows/README.md`](./n8n_workflows/README.md) — n8n workflow comparison, backup & import runbook
