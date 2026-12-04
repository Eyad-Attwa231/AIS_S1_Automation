# Module 3 Live Demo & Graduation Defense Guide

## 5-Minute Presentation Flow

### Step 1 — Role-Based Access & Live Database Counts (1 min)
1. Sign in as **Administrator** (`admin`).
2. Point out the **Sidebar**: live database-backed open tasks count, unassigned queue badge, unread notifications badge, and verified connection indicator (no hardcoded `'2'`/`'3'` badges).
3. Switch language to **Arabic (`عربي`)** in the top navbar to demonstrate full **RTL** layout, Arabic SLA countdown badges (`متبقي ...` / `متأخرة بمقدار ...`), and localized Arabic notifications in the bell dropdown.

### Step 2 — Module 2 Integration, Filters & Improved Kanban (1.5 min)
1. On **Operations Dashboard**, click **View Delayed** (if overdue tasks exist) to jump straight into **All & Assigned Tasks** with `?page=my-tasks&overdue=1` pre-applied in the URL.
2. Demonstrate the **Module 2 Category**, **Sentiment**, **Department**, and **Priority** filters, then switch to **Kanban View**.
3. Drag a task card (or use keyboard stage buttons) from `Assigned → In Progress → Completed`, toggle **Show Cancelled**, and demonstrate **Reopen** (`Completed → In Progress`).
4. Click **Details** on a Module 2 guest-request task to highlight:
   - Module 2 AI classification summary, sentiment, and **M3 → M2 Reverse Status Sync** indicator.
   - **Internal Staff Handover Notes** (`Staff Only • Never Visible to Guests`).
   - **Operational Audit Trail** (`task_events`) with actor, source, and timestamps.
   - **Admin Reassign Employee** with shift-aware candidate ranking and audit reason.

### Step 3 — Shift-Aware Bulk Assignment & Duty Governance (1 min)
1. Open **Task Assignment** to show employee cards with **Module 4 Shift Badges** (`On Shift` / `No Shift Schedule`) and **Priority-Weighted Workload Scores** (`urgent=3, high=2, normal/low=1`).
2. Click **Auto-Assign Pending** to show the confirmation modal and per-task execution report (`Assigned`, `No Eligible Staff`, `Skipped`).
3. Open **Departments, Staff & Shifts** to show shift windows and admin-controlled **On Duty / Off Duty** switches (with optimistic UI update).

### Step 4 — Operational Analytics & Safe AI Insights (1.5 min)
1. Return to **Operations Dashboard** (`Admin`) to present the **Operational Analytics** section:
   - **Creation-to-Completion Lead Time** vs **Active Work Time** (`in_progress → completed`) with explicit sample sizes (`n`).
   - **Task Volume by Department**, **SLA Compliance Trend**, **M2 Category/Sentiment Distribution**, and **Neutral Staff Throughput Summary** (CSV exportable).
2. Open **AI Operations Insights**:
   - Show evidence-backed **"What Needs Attention Now?"** cards with clickable `TSK-...` chips, **Backlog Aging**, and **Recurring Complaint Themes**.
   - Show honest server status (**Verified Provider** when `AI_API_KEY` is configured, or **AI Analysis Not Configured** with explicit `DEMO / DETERMINISTIC` preview when unconfigured).
   - Click **Review & Reassign** on a draft workload-balancing suggestion to demonstrate **Human-in-the-Loop Confirmation** before any database change occurs.
