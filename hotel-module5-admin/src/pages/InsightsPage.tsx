import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Database,
  Lightbulb,
  LockKeyhole,
  MessageCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { EmptyState } from '../components/shared/EmptyState';
import { FilterBar } from '../components/shared/FilterBar';
import { FormInput } from '../components/shared/FormInput';
import { LoadingState } from '../components/shared/LoadingState';
import { cn } from '../lib/utils';
import { ChatAssistantPage } from './ChatAssistantPage';
import {
  generateInsights,
  InsightsRequestError,
  readCachedInsights,
  writeCachedInsights,
  type CachedInsights,
  type InsightsDateRange,
} from '../services/insightsService';

interface LocalDateRange extends InsightsDateRange {}
interface PageState {
  ownerId: string | null;
  result: CachedInsights | null;
  error: string | null;
  cacheWarning: boolean;
}

function localDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function initialRange(): LocalDateRange {
  const today = new Date();
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
  return { from: localDateString(from), to: localDateString(today) };
}

function hasContent(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length > 0;
  return true;
}

type InsightPayload = Record<string, unknown>;

const insightFields = ['summary', 'management_overview', 'warnings', 'insights', 'recommendations', 'data_limitations'] as const;

function findInsightPayload(root: unknown): InsightPayload | null {
  const candidates: Array<{ payload: InsightPayload; score: number; depth: number }> = [];
  const visited = new Set<object>();
  let initialValue = root;
  if (typeof root === 'string') {
    try { initialValue = JSON.parse(root) as unknown; } catch { /* Keep non-JSON text unchanged. */ }
  }
  const pending: Array<{ value: unknown; depth: number }> = [{ value: initialValue, depth: 0 }];
  let checked = 0;

  while (pending.length && checked < 1000) {
    const { value, depth } = pending.shift()!;
    if (!value || typeof value !== 'object' || visited.has(value) || depth > 12) continue;
    visited.add(value);
    checked += 1;

    if (Array.isArray(value)) {
      value.forEach((item) => pending.push({ value: item, depth: depth + 1 }));
      continue;
    }

    const record = value as Record<string, unknown>;
    const presentFields = insightFields.filter((field) => Object.prototype.hasOwnProperty.call(record, field));
    if (presentFields.length) {
      const score = presentFields.length
        + (Object.prototype.hasOwnProperty.call(record, 'summary') ? 2 : 0)
        + (Object.prototype.hasOwnProperty.call(record, 'management_overview') ? 2 : 0)
        + (typeof record.success === 'boolean' ? 1 : 0);
      candidates.push({ payload: record, score, depth });
    }

    Object.values(record).forEach((child) => pending.push({ value: child, depth: depth + 1 }));
  }

  candidates.sort((a, b) => b.score - a.score || b.depth - a.depth);
  return candidates[0]?.payload ?? null;
}

interface ManagementArea {
  area: string;
  status?: string;
  assessment?: unknown;
}

function readManagementAreas(value: unknown): ManagementArea[] {
  const entries = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : [];
  return entries.flatMap((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
    const record = entry as Record<string, unknown>;
    if (typeof record.area !== 'string' || !record.area.trim()) return [];
    return [{
      area: record.area,
      status: typeof record.status === 'string' ? record.status : undefined,
      assessment: record.assessment,
    }];
  });
}

function statusLabel(status: string | undefined, t: (key: string) => string): string {
  if (!status) return t('insights.status_not_provided');
  const key = `insights.status.${status.toLocaleLowerCase()}`;
  const translated = t(key);
  return translated === key ? status.replace(/_/g, ' ') : translated;
}

function statusStyle(status: string | undefined): string {
  switch (status?.toLocaleLowerCase()) {
    case 'good': return 'border-green-200 bg-green-50 text-green-800';
    case 'warning': return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'critical': return 'border-red-200 bg-red-50 text-red-800';
    case 'insufficient_data': return 'border-border bg-background text-text-muted';
    default: return 'border-border bg-background text-text-muted';
  }
}

function keyLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (first) => first.toLocaleUpperCase());
}

function JsonValue({ value, depth = 0, t }: { value: unknown; depth?: number; t: (key: string) => string }): React.ReactNode {
  if (typeof value === 'string') return <p className="text-sm text-text-main whitespace-pre-wrap break-words">{value}</p>;
  if (typeof value === 'number' || typeof value === 'boolean') return <p className="text-sm text-text-main break-words">{String(value)}</p>;
  if (value === null) return <p className="text-sm text-text-muted">{t('insights.null_value')}</p>;
  if (Array.isArray(value)) {
    if (!value.length) return <p className="text-sm text-text-muted">{t('insights.empty_list')}</p>;
    return <ul className="space-y-2">{value.map((item, index) => <li key={index} className="border-s-2 border-secondary/30 ps-3"><JsonValue value={item} depth={depth + 1} t={t} /></li>)}</ul>;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (!entries.length) return <p className="text-sm text-text-muted">{t('insights.empty_object')}</p>;
    return <div className={cn('space-y-3', depth > 0 && 'border-s border-border ps-4')}>{entries.map(([key, child]) => (
      <div key={key} className="min-w-0">
        <h5 className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1">{keyLabel(key)}</h5>
        <JsonValue value={child} depth={depth + 1} t={t} />
      </div>
    ))}</div>;
  }
  return <p className="text-sm text-text-muted">{t('insights.unsupported_value')}</p>;
}

function readPageState(userId: string | null): PageState {
  return {
    ownerId: userId,
    result: userId ? readCachedInsights(userId) : null,
    error: null,
    cacheWarning: false,
  };
}

const InsightsContent: React.FC = () => {
  const { user, isAdmin, openLoginModal } = useAuth();
  const { t, language } = useLanguage();
  const [range, setRange] = useState<LocalDateRange>(initialRange);
  const [pageState, setPageState] = useState<PageState>(() => readPageState(user?.id ?? null));
  const [loading, setLoading] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const requestInFlight = useRef(false);

  useEffect(() => {
    setPageState(readPageState(isAdmin && user?.id ? user.id : null));
  }, [isAdmin, user?.id]);

  const currentState = pageState.ownerId === user?.id && isAdmin
    ? pageState
    : { ownerId: user?.id ?? null, result: null, error: null, cacheWarning: false };
  const currentPayload = currentState.result ? findInsightPayload(currentState.result.response) : null;
  const managementAreas = readManagementAreas(currentPayload?.management_overview);

  const generate = async () => {
    if (!isAdmin || !user?.id || loading || requestInFlight.current) return;
    if (!range.from || !range.to || range.from > range.to) {
      setRangeError(t('insights.invalid_range'));
      return;
    }

    requestInFlight.current = true;
    setLoading(true);
    setRangeError(null);
    setPageState((previous) => ({
      ownerId: user.id,
      result: previous.ownerId === user.id ? previous.result : readCachedInsights(user.id),
      error: null,
      cacheWarning: false,
    }));

    const requestedRange = { ...range };
    try {
      const response = await generateInsights(requestedRange);
      if (!hasContent(response)) throw new Error(t('insights.invalid_response'));
      const payload = findInsightPayload(response);
      if (!payload) throw new Error(t('insights.invalid_response'));
      if (payload.success === false) throw new Error(t('insights.workflow_unsuccessful'));
      const result: CachedInsights = {
        version: 1,
        generatedAt: new Date().toISOString(),
        range: requestedRange,
        response,
      };
      const saved = writeCachedInsights(user.id, result);
      setPageState({ ownerId: user.id, result, error: null, cacheWarning: !saved });
    } catch (error) {
      setPageState((previous) => ({
        ownerId: user.id,
        result: previous.ownerId === user.id ? previous.result : readCachedInsights(user.id),
        error: error instanceof InsightsRequestError
          ? t(`insights.error.${error.code}`)
          : error instanceof Error ? error.message : String(error),
        cacheWarning: false,
      }));
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  };

  const formatTimestamp = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };

  return <div className="space-y-6">
    <header className="bg-surface rounded-xl border border-border p-6 shadow-sm">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary/10 text-secondary border border-secondary/20">workflow-gateway</span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">generate_insights</span>
          </div>
          <h2 className="text-xl font-bold text-text-main">{t('insights.title')}</h2>
          <p className="text-sm text-text-muted mt-1">{t('insights.subtitle')}</p>
          <p className="flex items-center gap-1.5 text-xs text-text-muted mt-3">
            <Clock3 className="w-3.5 h-3.5" />
            {currentState.result
              ? <>{t('insights.last_generated')}: <time dateTime={currentState.result.generatedAt}>{formatTimestamp(currentState.result.generatedAt)}</time></>
              : t('insights.not_generated')}
          </p>
          {currentState.result && <p className="text-xs text-text-muted mt-1">{t('insights.generated_for')}: {currentState.result.range.from} — {currentState.result.range.to}</p>}
        </div>
        <button
          type="button"
          onClick={() => void generate()}
          disabled={!isAdmin || loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {loading ? t('insights.generating') : currentState.result ? t('insights.refresh') : t('insights.generate')}
        </button>
      </div>
    </header>

    <FilterBar>
      <div className="flex items-center gap-2 text-xs font-medium text-text-muted bg-background px-3 py-2 rounded-lg border border-border shrink-0">
        <CalendarDays className="w-4 h-4 text-secondary" /><span>{t('insights.selected_period')}</span>
      </div>
      <FormInput label={t('insights.from')} type="date" value={range.from} max={range.to} onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))} disabled={!isAdmin || loading} required />
      <FormInput label={t('insights.to')} type="date" value={range.to} min={range.from} onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))} disabled={!isAdmin || loading} required />
      <p className="self-end pb-2 text-xs text-text-muted">{t('insights.manual_refresh_only')}</p>
    </FilterBar>

    {rangeError && <div role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{rangeError}</div>}

    {!isAdmin ? <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-amber-900">
      <div className="flex items-start gap-3"><LockKeyhole className="w-5 h-5 mt-0.5 shrink-0" /><div><h3 className="font-semibold">{t('insights.admin_required')}</h3><p className="text-sm mt-1">{t('insights.permission_detail')}</p><button type="button" onClick={openLoginModal} className="mt-3 font-semibold underline underline-offset-2">{t('dashboard.sign_in_to_view')}</button></div></div>
    </div> : <>
      {currentState.error && <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /><div><p className="font-semibold">{t('insights.generation_error')}</p><p className="mt-1 break-words">{currentState.error}</p>{currentState.result && <p className="mt-2">{t('insights.previous_preserved')}</p>}</div></div>}
      {currentState.cacheWarning && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{t('insights.cache_warning')}</div>}

      {currentState.result ? <>
        {loading && <div role="status" className="text-sm text-text-muted">{t('insights.refreshing_keep_current')}</div>}
        {currentPayload ? <>
          <section className="bg-surface rounded-xl border border-border p-6 shadow-sm border-s-4 border-s-secondary">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <Sparkles className="w-5 h-5 text-secondary" />
              <h3 className="text-base font-bold text-text-main">{t('insights.executive_summary')}</h3>
              <span className="text-[11px] text-text-muted ms-auto">{t('insights.cached')}</span>
            </div>
            {currentPayload.summary === undefined
              ? <p className="text-sm text-text-muted">{t('insights.summary_unavailable')}</p>
              : <div className="text-base leading-7 text-text-main"><JsonValue value={currentPayload.summary} t={t} /></div>}
            {typeof currentPayload.success === 'boolean' && <div className={cn('inline-flex items-center gap-1.5 mt-4 px-2.5 py-1 rounded-full border text-xs font-semibold', currentPayload.success ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800')}>
              <CheckCircle2 className="w-3.5 h-3.5" />{currentPayload.success ? t('insights.analysis_success') : t('insights.analysis_unsuccessful')}
            </div>}
          </section>

          <section className="bg-surface rounded-xl border border-border p-5 shadow-sm">
            <div className="mb-4"><h3 className="text-base font-bold text-text-main">{t('insights.management_overview')}</h3><p className="text-xs text-text-muted mt-1">{t('insights.returned_areas_only')}</p></div>
            {managementAreas.length ? <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {managementAreas.map((area, index) => <ManagementAreaCard key={`${area.area}-${index}`} area={area} t={t} />)}
            </div> : currentPayload.management_overview === undefined || !hasContent(currentPayload.management_overview)
              ? <p className="text-sm text-text-muted">{t('insights.overview_unavailable')}</p>
              : <div className="space-y-2"><p className="text-sm text-amber-800">{t('insights.overview_format_notice')}</p><JsonValue value={currentPayload.management_overview} t={t} /></div>}
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <InsightContentSection title={t('insights.warnings')} icon={<AlertTriangle className="w-4 h-4 text-amber-600" />} value={currentPayload.warnings} t={t} />
            <InsightContentSection title={t('insights.key_insights')} icon={<Sparkles className="w-4 h-4 text-secondary" />} value={currentPayload.insights} t={t} />
            <InsightContentSection title={t('insights.recommendations')} icon={<Lightbulb className="w-4 h-4 text-primary" />} value={currentPayload.recommendations} t={t} />
            <InsightContentSection title={t('insights.data_limitations')} icon={<Database className="w-4 h-4 text-text-muted" />} value={currentPayload.data_limitations} t={t} />
          </div>
        </> : <section className="bg-surface rounded-xl border border-border p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3"><AlertTriangle className="w-4 h-4 text-amber-600" /><h3 className="text-base font-bold text-text-main">{t('insights.response_unrecognized')}</h3></div>
          <p className="text-sm text-text-muted mb-4">{t('insights.response_unrecognized_detail')}</p>
          <JsonValue value={currentState.result.response} t={t} />
        </section>}
      </> : loading ? <LoadingState message={t('insights.generating')} /> : <section className="bg-surface rounded-xl border border-border p-6 shadow-sm">
        <EmptyState
          icon={<Sparkles className="w-8 h-8 text-secondary" />}
          title={t('insights.empty_title')}
          description={t('insights.empty_detail')}
          action={{ label: t('insights.generate'), onClick: () => void generate() }}
        />
      </section>}

      <div className="flex items-start gap-3 rounded-xl border border-border bg-background/60 p-4 text-xs text-text-muted">
        <Database className="w-4 h-4 mt-0.5 shrink-0 text-secondary" />
        <p>{t('insights.storage_notice')}</p>
      </div>
    </>}
  </div>;
};

const ManagementAreaCard: React.FC<{ area: ManagementArea; t: (key: string) => string }> = ({ area, t }) => (
  <article className="rounded-lg border border-border bg-background/40 p-4 min-w-0">
    <div className="flex flex-col items-start gap-3 mb-3">
      <h4 className="text-sm font-semibold leading-5 text-text-main">{area.area}</h4>
      <span className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold', statusStyle(area.status))}>
        <span className={cn('w-1.5 h-1.5 rounded-full', area.status?.toLocaleLowerCase() === 'good' ? 'bg-green-600' : area.status?.toLocaleLowerCase() === 'warning' ? 'bg-amber-600' : area.status?.toLocaleLowerCase() === 'critical' ? 'bg-red-600' : 'bg-gray-400')} />
        {statusLabel(area.status, t)}
      </span>
    </div>
    {area.assessment === undefined ? <p className="text-sm text-text-muted">{t('insights.assessment_unavailable')}</p> : <JsonValue value={area.assessment} t={t} />}
  </article>
);

const InsightContentSection: React.FC<{
  title: string;
  icon: React.ReactNode;
  value: unknown;
  t: (key: string) => string;
}> = ({ title, icon, value, t }) => (
  <section className="bg-surface rounded-xl border border-border p-5 shadow-sm min-w-0">
    <div className="flex items-center gap-2 mb-4">{icon}<h3 className="text-sm font-bold text-text-main">{title}</h3></div>
    {value === undefined
      ? <p className="text-sm text-text-muted">{t('insights.section_unavailable')}</p>
      : !hasContent(value)
        ? <p className="text-sm text-text-muted">{t('insights.section_empty')}</p>
        : <JsonValue value={value} t={t} />}
  </section>
);

export const InsightsPage: React.FC = () => {
  const { t } = useLanguage();
  const [activeSection, setActiveSection] = useState<'insights' | 'assistant'>('insights');

  return <div className="space-y-5">
    <div role="tablist" aria-label={t('ai_sections.label')} className="flex flex-wrap gap-2 rounded-xl border border-border bg-surface p-2 shadow-sm">
      <button
        id="ai-insights-tab"
        type="button"
        role="tab"
        aria-selected={activeSection === 'insights'}
        aria-controls="ai-insights-panel"
        onClick={() => setActiveSection('insights')}
        className={cn('inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors', activeSection === 'insights' ? 'bg-primary text-white' : 'text-text-muted hover:bg-background hover:text-text-main')}
      >
        <Sparkles className="h-4 w-4" aria-hidden="true" />{t('ai_sections.insights')}
      </button>
      <button
        id="ai-assistant-tab"
        type="button"
        role="tab"
        aria-selected={activeSection === 'assistant'}
        aria-controls="ai-assistant-panel"
        onClick={() => setActiveSection('assistant')}
        className={cn('inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors', activeSection === 'assistant' ? 'bg-primary text-white' : 'text-text-muted hover:bg-background hover:text-text-main')}
      >
        <MessageCircle className="h-4 w-4" aria-hidden="true" />{t('ai_sections.assistant')}
      </button>
    </div>

    <div id="ai-insights-panel" role="tabpanel" aria-labelledby="ai-insights-tab" hidden={activeSection !== 'insights'}>
      <InsightsContent />
    </div>
    <div id="ai-assistant-panel" role="tabpanel" aria-labelledby="ai-assistant-tab" hidden={activeSection !== 'assistant'}>
      <ChatAssistantPage />
    </div>
  </div>;
};
