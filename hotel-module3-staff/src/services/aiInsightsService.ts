import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { TaskItem } from '../types/module3';
import {
  buildTaskResolutionChecklist,
  validateAiExplanationSchema,
  type DeterministicOperationalInsights,
  type ValidatedAiExplanation,
} from '../utils/operationalAnalysis';

export type AiAnalysisStatus =
  | 'verified_ai'
  | 'not_configured'
  | 'rate_limited'
  | 'provider_error'
  | 'demo_deterministic';

export interface AiAnalysisResponse {
  status: AiAnalysisStatus;
  provider?: string;
  model?: string;
  cached?: boolean;
  generatedAt: string;
  explanation: ValidatedAiExplanation | null;
  error?: string;
}

interface ClientCacheEntry {
  expiresAt: number;
  response: AiAnalysisResponse;
}

const CLIENT_AI_CACHE = new Map<string, ClientCacheEntry>();
const CLIENT_CACHE_TTL_MS = 90_000;

export const isServerAiEdgeEnabled = (): boolean =>
  import.meta.env.VITE_ENABLE_SERVER_AI_EDGE === 'true';

export const aiInsightsService = {
  /**
   * Invokes the server-side `module3-ai-insights` Supabase Edge Function.
   * - Never exposes or reads AI API keys in the browser.
   * - Scopes cache strictly by `(role, userId, mode, taskId, departmentId, windowDays, locale, watermark)`.
   * - Returns `status: 'not_configured'` cleanly when server secrets or Edge Function are not deployed.
   */
  async requestAnalysis(params: {
    userId: string;
    role: 'admin' | 'employee';
    mode: 'overview' | 'task';
    taskId?: string;
    departmentId?: string;
    windowDays?: number;
    locale: 'en' | 'ar';
    watermark?: string;
    forceRefresh?: boolean;
  }): Promise<AiAnalysisResponse> {
    const nowIso = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      return {
        status: 'not_configured',
        generatedAt: nowIso,
        explanation: null,
        error: 'Supabase connection is not configured.',
      };
    }

    if (!isServerAiEdgeEnabled()) {
      return {
        status: 'not_configured',
        generatedAt: nowIso,
        explanation: null,
        error: 'Server-side Edge Function `module3-ai-insights` is not deployed in this environment.',
      };
    }

    const cacheKey = [
      params.role,
      params.userId,
      params.mode,
      params.taskId || 'all',
      params.departmentId || 'all',
      String(params.windowDays || 7),
      params.locale,
      params.watermark || 'v1',
    ].join(':');

    if (!params.forceRefresh) {
      const hit = CLIENT_AI_CACHE.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        return { ...hit.response, cached: true };
      }
    }

    try {
      const { data, error } = await supabase.functions.invoke('module3-ai-insights', {
        body: {
          mode: params.mode,
          task_id: params.taskId,
          department_id:
            params.departmentId && params.departmentId !== 'ALL'
              ? params.departmentId
              : undefined,
          window_days: params.windowDays ?? 7,
          locale: params.locale,
          force_refresh: Boolean(params.forceRefresh),
        },
      });

      if (error) {
        const status = (error as { context?: { status?: number } }).context?.status;
        const msg = error.message || '';

        if (status === 429 || /rate limit/i.test(msg)) {
          return {
            status: 'rate_limited',
            generatedAt: nowIso,
            explanation: null,
            error: 'AI analysis rate limit reached. Please wait a minute before retrying.',
          };
        }

        if (
          status === 404 ||
          /failed to send a request to the edge function|not found|functionsfetcherror/i.test(msg)
        ) {
          return {
            status: 'not_configured',
            generatedAt: nowIso,
            explanation: null,
            error:
              'Server-side Edge Function `module3-ai-insights` is not deployed or AI_API_KEY is not configured.',
          };
        }

        return {
          status: 'provider_error',
          generatedAt: nowIso,
          explanation: null,
          error: msg || 'AI analysis service returned an error.',
        };
      }

      const generatedAt = String(data?.generated_at || data?.generatedAt || nowIso);

      if (!data || data.configured === false) {
        return {
          status: 'not_configured',
          generatedAt,
          explanation: null,
          error:
            data?.message ||
            'AI analysis not configured on server (set AI_PROVIDER, AI_API_KEY, and AI_MODEL in Supabase secrets).',
        };
      }

      if (
        data.provider_status === 'provider_error' ||
        data.providerStatus === 'provider_error'
      ) {
        return {
          status: 'provider_error',
          generatedAt,
          explanation: null,
          error: String(data.error || 'AI provider returned an error.'),
        };
      }

      const validated = validateAiExplanationSchema(data.explanation);
      if (!validated) {
        return {
          status: 'provider_error',
          generatedAt,
          explanation: null,
          error: 'AI provider returned an invalid or policy-rejected response format.',
        };
      }

      const result: AiAnalysisResponse = {
        status: 'verified_ai',
        provider: String(data.provider || data.providerName || 'configured_provider'),
        model: String(data.model || data.modelName || ''),
        cached: Boolean(data.cached),
        generatedAt,
        explanation: validated,
      };

      CLIENT_AI_CACHE.set(cacheKey, {
        expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
        response: result,
      });

      return result;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: 'not_configured',
        generatedAt: nowIso,
        explanation: null,
        error: msg,
      };
    }
  },

  /**
   * Explicit opt-in Deterministic / Demo Summary when no live AI API key is configured.
   * Clearly separated from `verified_ai` so it is never mistaken for a live LLM call.
   */
  buildExplicitDeterministicDemo(params: {
    mode: 'overview' | 'task';
    insights: DeterministicOperationalInsights;
    task?: TaskItem | null;
    isAr: boolean;
  }): AiAnalysisResponse {
    const { mode, insights, task, isAr } = params;
    const nowIso = new Date().toISOString();

    if (mode === 'task' && task) {
      const checklist = buildTaskResolutionChecklist(task, isAr);
      return {
        status: 'demo_deterministic',
        provider: 'deterministic-local-engine',
        model: 'rule-based-v1 (no LLM key)',
        generatedAt: nowIso,
        explanation: {
          executiveSummary: isAr
            ? `[معاينة تجريبية حتمية] المهمة ${task.taskNumber} في قسم ${task.departmentName} بأولوية ${task.priority} وحالة ${task.status}.`
            : `[Deterministic Demo Preview] Task ${task.taskNumber} in ${task.departmentName} has '${task.priority}' priority and '${task.status}' status.`,
          attentionNow: task.isOverdue
            ? [
                isAr
                  ? `تجاوز مهلة الاستحقاق للمهمة ${task.taskNumber} — تتطلب متابعة فورية.`
                  : `SLA deadline exceeded for ${task.taskNumber} — prioritize immediate follow-up.`,
              ]
            : [],
          observations: [
            {
              kind: 'fact',
              text: isAr
                ? `المصدر: ${task.guestRequestId ? 'مصنفة من طلبات النزلاء (موديول 2)' : 'تشغيل داخلي'}.`
                : `Source: ${task.guestRequestId ? 'Module 2 AI-classified guest request' : 'Internal hotel operations'}.`,
              evidenceRefs: [task.taskNumber],
            },
          ],
          suggestedChecklist: checklist,
          uncertaintyNotes: [
            isAr
              ? 'هذا الملخص ناتج عن محرك قواعد حتمي محلي لعدم إعداد مفتاح AI_API_KEY على الخادم.'
              : 'Generated by the local deterministic rule engine because server secret AI_API_KEY is not configured.',
          ],
        },
      };
    }

    const observations: ValidatedAiExplanation['observations'] = [];
    if (insights.overdueOpenCount > 0) {
      observations.push({
        kind: 'fact',
        text: isAr
          ? `يوجد ${insights.overdueOpenCount} مهمة مفتوحة متأخرة عن مهلة الـ SLA حالياً.`
          : `${insights.overdueOpenCount} open task(s) are currently past their SLA deadline.`,
        evidenceRefs: insights.attentionNow[0]?.taskRefs || [],
      });
    }
    if (insights.repeatedThemes.length > 0) {
      const topTheme = insights.repeatedThemes[0];
      observations.push({
        kind: 'fact',
        text: isAr
          ? `أكثر نمط متكرر: "${topTheme.theme}" بعدد ${topTheme.count} مهام (${topTheme.negativeCount} بانطباع سلبي).`
          : `Most frequent request pattern: "${topTheme.theme}" with ${topTheme.count} tasks (${topTheme.negativeCount} negative sentiment).`,
        evidenceRefs: topTheme.sampleTaskRefs,
      });
    }
    if (insights.draftReassignments.length > 0) {
      const firstDraft = insights.draftReassignments[0];
      observations.push({
        kind: 'suggestion',
        text: isAr
          ? `مقترح مسودة (يتطلب تأكيد المشرف): مراجعة إعادة إسناد ${firstDraft.taskNumber} إلى ${firstDraft.suggestedEmployeeName}.`
          : `Draft suggestion (requires admin confirmation): consider reassigning ${firstDraft.taskNumber} to ${firstDraft.suggestedEmployeeName}.`,
        evidenceRefs: [firstDraft.taskNumber],
      });
    }

    return {
      status: 'demo_deterministic',
      provider: 'deterministic-local-engine',
      model: 'rule-based-v1 (no LLM key)',
      generatedAt: nowIso,
      explanation: {
        executiveSummary: isAr
          ? `[معاينة تجريبية حتمية] تم تقييم ${insights.totalEvaluatedTasks} مهمة مصرح بها: ${insights.openCount} مفتوحة، ${insights.unassignedPendingCount} بانتظار الإسناد، و${insights.overdueOpenCount} متأخرة.`
          : `[Deterministic Demo Preview] Evaluated ${insights.totalEvaluatedTasks} authorized tasks: ${insights.openCount} open, ${insights.unassignedPendingCount} unassigned pending, and ${insights.overdueOpenCount} overdue.`,
        attentionNow: insights.attentionNow.map((a) => (isAr ? a.titleAr : a.titleEn)),
        observations,
        suggestedChecklist: isAr
          ? [
              'مراجعة المهام المتأخرة عن الـ SLA أولاً أو تأكيد مسودات إعادة الإسناد يدوياً.',
              'تشغيل الإسناد التلقائي المراعي للورديات للمهام المعلقة بعد مراجعة التغطية.',
              'التحقق من الأقسام ذات الشكاوى المتكررة وتوثيق المعالجة في الملاحظات الداخلية.',
            ]
          : [
              'Prioritize open tasks past SLA or review human-confirmed reassignment drafts.',
              'Run Shift-Aware Auto-Assign Pending for queued unassigned tasks.',
              'Inspect recurring Module 2 complaint categories and record internal handover notes.',
            ],
        uncertaintyNotes: [
          isAr
            ? 'لم يتم استدعاء مزود ذكاء اصطناعي خارجي (AI_API_KEY غير مفعّل)؛ جميع الأرقام أعلاه محسوبة حتمياً من قاعدة البيانات.'
            : 'No external LLM provider was called (AI_API_KEY not configured); all counts above are deterministic database facts.',
        ],
      },
    };
  },
};
