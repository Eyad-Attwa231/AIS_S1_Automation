import { supabase } from '../lib/supabase';
import type { Language } from '../types/language';
import { classifyFunctionError, type FunctionFailureCode } from './functionErrors';

export type ChatErrorCode = FunctionFailureCode | 'empty_response' | 'unexpected_response' | 'pending_retry';

export class ChatRequestError extends Error {
  readonly code: ChatErrorCode;

  constructor(code: ChatErrorCode) {
    super(code);
    this.name = 'ChatRequestError';
    this.code = code;
  }
}

const textKeys = ['reply', 'answer', 'response', 'output', 'content', 'text', 'message'];
const wrapperKeys = ['data', 'result', 'assistant', 'choices', 'candidates', 'completion'];

function extractText(value: unknown, depth = 0, visited = new Set<object>()): string | null {
  if (depth > 10 || value === null || value === undefined) return null;

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object') return extractText(parsed, depth + 1, visited);
      } catch {
        // A non-JSON string is already a usable assistant response.
      }
    }
    return trimmed;
  }

  if (typeof value !== 'object' || visited.has(value)) return null;
  visited.add(value);

  if (Array.isArray(value)) {
    const candidates = [...new Set(value.map((item) => extractText(item, depth + 1, visited)).filter((item): item is string => Boolean(item)))];
    return candidates.length === 1 ? candidates[0] : null;
  }

  const record = value as Record<string, unknown>;
  if (record.success === false || record.error) return null;

  for (const key of [...textKeys, ...wrapperKeys]) {
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      const candidate = extractText(record[key], depth + 1, visited);
      if (candidate) return candidate;
    }
  }

  // Accommodate a wrapper key that is not known yet only when it contains one
  // unambiguous text value. Metadata fields are deliberately ignored.
  const ignoredKeys = new Set(['success', 'error', 'id', 'role', 'model', 'usage', 'status', 'created_at', 'timestamp']);
  const candidates = [...new Set(Object.entries(record)
    .filter(([key]) => !ignoredKeys.has(key.toLowerCase()))
    .map(([, child]) => extractText(child, depth + 1, visited))
    .filter((item): item is string => Boolean(item)))];

  return candidates.length === 1 ? candidates[0] : null;
}

export async function sendChatMessage(
  message: string,
  language: Language,
  sessionId: string,
): Promise<string> {
  let data: unknown;
  try {
    const result = await supabase.functions.invoke('swift-action', {
      body: { message, language, session_id: sessionId },
    });

    if (result.error) throw new ChatRequestError(await classifyFunctionError(result.error));
    data = result.data;
  } catch (error) {
    if (error instanceof ChatRequestError) throw error;
    throw new ChatRequestError(await classifyFunctionError(error));
  }

  if (data === null || data === undefined) throw new ChatRequestError('empty_response');
  if (typeof data === 'object' && !Array.isArray(data)) {
    const record = data as Record<string, unknown>;
    if (record.success === false || record.error) throw new ChatRequestError('workflow_http_error');
  }

  const answer = extractText(data);
  if (!answer) throw new ChatRequestError('unexpected_response');
  return answer;
}

