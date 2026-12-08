export const CHAT_HISTORY_LIMIT = 5;

const STORAGE_KEY_PREFIX = 'hotel_ai_chat_history_v1';

export type StoredChatRole = 'user' | 'assistant';
export type ChatDeliveryState = 'pending' | 'sent' | 'failed';

export interface StoredChatMessage {
  id: string;
  role: StoredChatRole;
  content: string;
  createdAt: string;
  deliveryState?: ChatDeliveryState;
  requestLanguage?: 'en' | 'ar';
}

export interface StoredChatConversation {
  id: string;
  sessionId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: StoredChatMessage[];
}

export type ChatHistoryError = 'unavailable' | 'malformed' | 'write_failed';

export type ChatHistoryReadResult =
  | { ok: true; conversations: StoredChatConversation[] }
  | { ok: false; error: Exclude<ChatHistoryError, 'write_failed'> };

export type ChatHistoryWriteResult =
  | { ok: true }
  | { ok: false; error: 'write_failed' | 'malformed' };

interface StoredChatHistory {
  version: 1;
  userId: string;
  conversations: StoredChatConversation[];
}

function storageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}:${encodeURIComponent(userId)}`;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isValidMessage(value: unknown): value is StoredChatMessage {
  if (!value || typeof value !== 'object') return false;
  const message = value as Partial<StoredChatMessage>;
  return typeof message.id === 'string'
    && message.id.length > 0
    && (message.role === 'user' || message.role === 'assistant')
    && typeof message.content === 'string'
    && isIsoDate(message.createdAt)
    && (message.deliveryState === undefined
      || message.deliveryState === 'pending'
      || message.deliveryState === 'sent'
      || message.deliveryState === 'failed')
    && (message.requestLanguage === undefined
      || message.requestLanguage === 'en'
      || message.requestLanguage === 'ar');
}

function isValidConversation(value: unknown): value is StoredChatConversation {
  if (!value || typeof value !== 'object') return false;
  const conversation = value as Partial<StoredChatConversation>;
  return typeof conversation.id === 'string'
    && conversation.id.length > 0
    && typeof conversation.sessionId === 'string'
    && conversation.sessionId.length > 0
    && typeof conversation.title === 'string'
    && isIsoDate(conversation.createdAt)
    && isIsoDate(conversation.updatedAt)
    && Array.isArray(conversation.messages)
    && conversation.messages.every(isValidMessage)
    && new Set(conversation.messages.map((message) => message.id)).size === conversation.messages.length;
}

export function sortChatConversations(
  conversations: StoredChatConversation[],
): StoredChatConversation[] {
  return [...conversations].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export function readChatHistory(userId: string): ChatHistoryReadResult {
  if (typeof window === 'undefined' || !userId) return { ok: false, error: 'unavailable' };

  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (raw === null) return { ok: true, conversations: [] };

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'malformed' };
    const history = parsed as Partial<StoredChatHistory>;
    if (
      history.version !== 1
      || history.userId !== userId
      || !Array.isArray(history.conversations)
      || history.conversations.length > CHAT_HISTORY_LIMIT
      || !history.conversations.every(isValidConversation)
    ) return { ok: false, error: 'malformed' };

    const conversations = history.conversations as StoredChatConversation[];
    if (
      new Set(conversations.map((conversation) => conversation.id)).size !== conversations.length
      || new Set(conversations.map((conversation) => conversation.sessionId)).size !== conversations.length
    ) return { ok: false, error: 'malformed' };

    return { ok: true, conversations: sortChatConversations(conversations) };
  } catch {
    return { ok: false, error: 'unavailable' };
  }
}

export function writeChatHistory(
  userId: string,
  conversations: StoredChatConversation[],
): ChatHistoryWriteResult {
  if (typeof window === 'undefined' || !userId) return { ok: false, error: 'write_failed' };
  if (
    conversations.length > CHAT_HISTORY_LIMIT
    || !conversations.every(isValidConversation)
    || new Set(conversations.map((conversation) => conversation.id)).size !== conversations.length
    || new Set(conversations.map((conversation) => conversation.sessionId)).size !== conversations.length
  ) return { ok: false, error: 'malformed' };

  try {
    const value: StoredChatHistory = {
      version: 1,
      userId,
      conversations: sortChatConversations(conversations),
    };
    window.localStorage.setItem(storageKey(userId), JSON.stringify(value));
    return { ok: true };
  } catch {
    return { ok: false, error: 'write_failed' };
  }
}
