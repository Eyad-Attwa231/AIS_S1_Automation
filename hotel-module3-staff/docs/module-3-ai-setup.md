# Module 3 AI Operations Analysis — Server-Side Setup & Safeguards

## 1. Architecture Overview

Module 3 AI analysis runs exclusively on the server via the Supabase Edge Function [`supabase/functions/module3-ai-insights/index.ts`](../supabase/functions/module3-ai-insights/index.ts), paired with deterministic calculations in [`src/utils/operationalAnalysis.ts`](../src/utils/operationalAnalysis.ts):

- **Deterministic Facts First:** All task counts, SLA compliance rates, backlog-aging buckets, Creation-to-Completion Lead Time, Active Work Time, and candidate rankings are computed deterministically in code from authorized database rows.
- **Server-Only Credentials:** AI provider keys (`AI_API_KEY`) live only in Supabase Edge Function secrets — never in `.env`, `VITE_*` client variables, `localStorage`, or Git.
- **Honest Unconfigured State:** When `AI_API_KEY` is not set or `module3-ai-insights` is not deployed, the UI displays **"AI Analysis Not Configured"** and offers an explicit opt-in **"Preview Deterministic Summary (Demo Mode)"** badged `DEMO / DETERMINISTIC — NO API KEY`.

---

## 2. Supported Providers & Secrets

Configure secrets in Supabase (`supabase secrets set ...`):

### Option A — Google Gemini (`gemini`)
```bash
supabase secrets set \
  AI_PROVIDER=gemini \
  AI_API_KEY=<your-gemini-api-key> \
  AI_MODEL=gemini-2.5-flash
```

### Option B — OpenAI-Compatible Endpoint (`openai_compatible`)
```bash
supabase secrets set \
  AI_PROVIDER=openai_compatible \
  AI_API_KEY=<your-provider-api-key> \
  AI_MODEL=gpt-4o-mini \
  AI_BASE_URL=https://api.openai.com/v1
```

Deploy the Edge Function after setting secrets:
```bash
supabase functions deploy module3-ai-insights
```

---

## 3. Security, Privacy & Ethical Safeguards

1. **JWT + RLS Scoping:** `module3-ai-insights` verifies the caller's Supabase JWT, rejects `guest` accounts (`403`), scopes `overview` mode strictly to `admin`, and queries `tasks` through a user-scoped Supabase client so employees can only analyze tasks authorized by RLS.
2. **PII Redaction & Pseudonymization:** Email addresses and phone numbers are stripped (`[REDACTED_EMAIL]`, `[REDACTED_PHONE]`), and staff names are replaced with pseudonymous labels (`Staff#1`, `Staff#2`) before constructing external LLM prompts.
3. **Prompt-Injection Sandboxing:** Untrusted guest/task titles and summaries are stripped of control characters and isolated inside `<untrusted_task_data>` XML delimiters with explicit system instructions never to follow embedded commands.
4. **Structured Schema & HR Filter:** Responses must validate against `validateAiExplanationSchema`. Any output containing firing, pay-cut, demotion, or disciplinary terms (`FORBIDDEN_HR_TERMS_RE`) is automatically rejected.
5. **Human Confirmation Required:** Draft reassignment recommendations never execute automatically; an administrator must click **Review & Reassign** and confirm in `ConfirmDialog` to invoke `workflow-gateway`.
6. **Rate Limiting & Scoped Caching:** Per-user sliding-window rate limiting (`10 requests / minute`), 20-second request timeout with bounded single retry on transient `429`/`5xx`, and cache keys isolated by `(role, userId, mode, taskId, departmentId, windowDays, locale, dataWatermark)`.
