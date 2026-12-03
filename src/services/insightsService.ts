import { supabase } from '../lib/supabase';
import { classifyFunctionError, type FunctionFailureCode } from './functionErrors';

export interface InsightsDateRange {
  from: string;
  to: string;
}

export interface CachedInsights {
  version: 1;
  generatedAt: string;
  range: InsightsDateRange;
  response: unknown;
}

export class InsightsRequestError extends Error {
  readonly code: FunctionFailureCode;

  constructor(code: FunctionFailureCode) {
    super(code);
    this.name = 'InsightsRequestError';
    this.code = code;
  }
}

function cacheKey(profileId: string): string {
  return `hms:module5:ai-insights:v1:${encodeURIComponent(profileId)}`;
}

export function readCachedInsights(profileId: string): CachedInsights | null {
  try {
    const stored = window.localStorage.getItem(cacheKey(profileId));
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') return null;

    const value = parsed as Partial<CachedInsights>;
    if (
      value.version !== 1
      || typeof value.generatedAt !== 'string'
      || !Number.isFinite(Date.parse(value.generatedAt))
      || !value.range
      || typeof value.range.from !== 'string'
      || typeof value.range.to !== 'string'
      || !Object.prototype.hasOwnProperty.call(value, 'response')
      || value.response === null
      || value.response === undefined
    ) return null;

    return value as CachedInsights;
  } catch {
    return null;
  }
}

export function writeCachedInsights(profileId: string, value: CachedInsights): boolean {
  try {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) return false;
    window.localStorage.setItem(cacheKey(profileId), serialized);
    return true;
  } catch {
    return false;
  }
}

export async function generateInsights(range: InsightsDateRange): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke('abdallah', {
    body: {
      action: 'generate_insights',
      payload: {
        from: range.from,
        to: range.to,
      },
    },
  });

  if (error) throw new InsightsRequestError(await classifyFunctionError(error));
  if (data === null || data === undefined) {
    throw new Error('The workflow returned an empty response.');
  }

  try {
    JSON.stringify(data);
  } catch {
    throw new Error('The workflow returned a response that cannot be safely displayed or cached.');
  }

  return data;
}
