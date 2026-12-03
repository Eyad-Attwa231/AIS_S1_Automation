import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js';

export type FunctionFailureCode =
  | 'unauthorized'
  | 'network'
  | 'function_missing'
  | 'workflow_timeout'
  | 'workflow_unreachable'
  | 'workflow_http_error'
  | 'server';

interface ErrorBody {
  error?: unknown;
  detail?: unknown;
}

function safeText(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '';
  }
}

export async function classifyFunctionError(error: unknown): Promise<FunctionFailureCode> {
  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) return 'network';
  if (!(error instanceof FunctionsHttpError)) return 'network';

  const response = error.context instanceof Response ? error.context : null;
  const status = response?.status;
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 404) return 'function_missing';

  let body: ErrorBody | null = null;
  if (response) {
    try {
      body = await response.clone().json() as ErrorBody;
    } catch {
      body = null;
    }
  }

  const errorName = typeof body?.error === 'string' ? body.error : '';
  if (errorName === 'n8n_timeout') return 'workflow_timeout';
  if (errorName === 'n8n_unreachable') return 'workflow_unreachable';
  if (
    errorName === 'n8n_workflow_error'
    || errorName === 'invalid_n8n_response'
    || errorName === 'workflow_error'
    || errorName === 'chat_workflow_error'
  ) return 'workflow_http_error';
  if (errorName === 'workflow_unreachable' || errorName === 'chat_workflow_unreachable') {
    return /timeout|timed out|deadline|signal timed out/i.test(safeText(body?.detail))
      ? 'workflow_timeout'
      : 'workflow_unreachable';
  }
  return 'server';
}

