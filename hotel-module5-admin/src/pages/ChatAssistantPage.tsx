import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  LockKeyhole,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  UserRound,
} from 'lucide-react';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { Modal } from '../components/shared/Modal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ChatRequestError, type ChatErrorCode, sendChatMessage } from '../services/chatService';
import {
  CHAT_HISTORY_LIMIT,
  readChatHistory,
  sortChatConversations,
  writeChatHistory,
  type ChatHistoryError,
  type StoredChatConversation,
  type StoredChatMessage,
} from '../services/chatHistoryService';
import type { Language } from '../types/language';

interface PendingMessage {
  message: string;
  language: Language;
  sessionId: string;
  conversationId: string;
  messageId: string;
}

function createUniqueId(used: Set<string> = new Set()): string {
  let id = '';
  do {
    id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  } while (used.has(id));
  return id;
}

function createConversation(existing: StoredChatConversation[]): StoredChatConversation {
  const usedIds = new Set(existing.map((conversation) => conversation.id));
  const usedSessions = new Set(existing.map((conversation) => conversation.sessionId));
  const now = new Date().toISOString();
  return {
    id: createUniqueId(usedIds),
    sessionId: createUniqueId(usedSessions),
    title: '',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function titleFromMessage(message: string): string {
  const normalized = message.replace(/\s+/g, ' ').trim();
  const characters = Array.from(normalized);
  return characters.length > 48 ? `${characters.slice(0, 47).join('')}…` : normalized;
}

function inferLanguage(message: string, preferred: Language): Language {
  const arabicLetters = message.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g)?.length ?? 0;
  const latinLetters = message.match(/[A-Za-z]/g)?.length ?? 0;
  if (arabicLetters > latinLetters) return 'ar';
  if (latinLetters > arabicLetters) return 'en';
  return preferred;
}

function textDirection(value: string): 'rtl' | 'ltr' {
  const firstStrongCharacter = value.match(/[A-Za-z\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/)?.[0];
  return firstStrongCharacter && /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(firstStrongCharacter) ? 'rtl' : 'ltr';
}

function pendingMessageFor(
  conversation: StoredChatConversation,
  fallbackLanguage: Language,
): PendingMessage | null {
  const lastMessage = conversation.messages[conversation.messages.length - 1];
  if (
    !lastMessage
    || lastMessage.role !== 'user'
    || (lastMessage.deliveryState !== 'pending' && lastMessage.deliveryState !== 'failed')
  ) return null;

  return {
    message: lastMessage.content,
    language: lastMessage.requestLanguage ?? fallbackLanguage,
    sessionId: conversation.sessionId,
    conversationId: conversation.id,
    messageId: lastMessage.id,
  };
}

export const ChatAssistantPage: React.FC = () => {
  const { user, session, isAdmin, openLoginModal } = useAuth();
  const { language, t } = useLanguage();
  const [conversations, setConversations] = useState<StoredChatConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<ChatHistoryError | null>(null);
  const [historyReadFailed, setHistoryReadFailed] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorCode, setErrorCode] = useState<ChatErrorCode | null>(null);
  const [failedMessage, setFailedMessage] = useState<PendingMessage | null>(null);
  const [showLimitDialog, setShowLimitDialog] = useState(false);
  const [replacementId, setReplacementId] = useState('');
  const [deleteConversationId, setDeleteConversationId] = useState<string | null>(null);
  const sendingRef = useRef(false);
  const generationRef = useRef(0);
  const activeUserIdRef = useRef(user?.id ?? null);
  const conversationsRef = useRef<StoredChatConversation[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  const activeConversation = conversations.find((conversation) => conversation.id === activeConversationId) ?? null;
  const messages = activeConversation?.messages ?? [];

  useLayoutEffect(() => {
    const userId = user?.id ?? null;
    activeUserIdRef.current = userId;
    generationRef.current += 1;
    sendingRef.current = false;
    conversationsRef.current = [];
    setConversations([]);
    setActiveConversationId(null);
    setDraft('');
    setSending(false);
    setErrorCode(null);
    setFailedMessage(null);
    setHistoryError(null);
    setHistoryReadFailed(false);
    setHistoryLoading(Boolean(userId));
    setShowLimitDialog(false);
    setDeleteConversationId(null);

    if (!userId) {
      setHistoryLoading(false);
      return;
    }

    const result = readChatHistory(userId);
    if (!result.ok) {
      setHistoryError(result.error);
      setHistoryReadFailed(true);
      setHistoryLoading(false);
      return;
    }

    conversationsRef.current = result.conversations;
    setConversations(result.conversations);
    const selected = result.conversations[0] ?? null;
    setActiveConversationId(selected?.id ?? null);
    const pending = selected ? pendingMessageFor(selected, language) : null;
    if (pending) {
      setFailedMessage(pending);
      setErrorCode('pending_retry');
    }
    setHistoryLoading(false);
  }, [user?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const persistConversations = (
    userId: string,
    next: StoredChatConversation[],
    showUnsavedState = false,
  ): boolean => {
    if (activeUserIdRef.current !== userId) return false;
    const sorted = sortChatConversations(next);
    const result = writeChatHistory(userId, sorted);
    if (!result.ok) {
      setHistoryError(result.error);
      if (showUnsavedState) {
        conversationsRef.current = sorted;
        setConversations(sorted);
      }
      return false;
    }

    conversationsRef.current = sorted;
    setConversations(sorted);
    setHistoryError(null);
    setHistoryReadFailed(false);
    return true;
  };

  const reloadHistory = () => {
    if (!user?.id) return;
    setHistoryLoading(true);
    const result = readChatHistory(user.id);
    if (!result.ok) {
      setHistoryError(result.error);
      setHistoryReadFailed(true);
      setHistoryLoading(false);
      return;
    }
    conversationsRef.current = result.conversations;
    setConversations(result.conversations);
    const selected = result.conversations[0] ?? null;
    setActiveConversationId(selected?.id ?? null);
    const pending = selected ? pendingMessageFor(selected, language) : null;
    setFailedMessage(pending);
    setErrorCode(pending ? 'pending_retry' : null);
    setHistoryError(null);
    setHistoryReadFailed(false);
    setHistoryLoading(false);
  };

  const activateConversation = (conversation: StoredChatConversation) => {
    if (sendingRef.current) return;
    setActiveConversationId(conversation.id);
    setDraft('');
    const pending = pendingMessageFor(conversation, language);
    setFailedMessage(pending);
    setErrorCode(pending ? 'pending_retry' : null);
  };

  const startNewChat = () => {
    if (sendingRef.current || historyLoading || historyReadFailed || historyError) return;
    const current = conversationsRef.current;
    if (current.length >= CHAT_HISTORY_LIMIT) {
      setReplacementId('');
      setShowLimitDialog(true);
      return;
    }

    const conversation = createConversation(current);
    if (persistConversations(user!.id, [...current, conversation])) {
      setActiveConversationId(conversation.id);
      setDraft('');
      setErrorCode(null);
      setFailedMessage(null);
    }
  };

  const confirmReplacement = () => {
    if (!user?.id || !replacementId || sendingRef.current) return;
    const current = conversationsRef.current;
    if (!current.some((conversation) => conversation.id === replacementId)) return;
    const nextConversation = createConversation(current);
    const next = [...current.filter((conversation) => conversation.id !== replacementId), nextConversation];
    if (persistConversations(user.id, next)) {
      setActiveConversationId(nextConversation.id);
      setDraft('');
      setErrorCode(null);
      setFailedMessage(null);
      setShowLimitDialog(false);
      setReplacementId('');
    }
  };

  const confirmDeleteConversation = () => {
    if (!user?.id || !deleteConversationId || sendingRef.current) return;
    const next = conversationsRef.current.filter((conversation) => conversation.id !== deleteConversationId);
    if (next.length === conversationsRef.current.length) return;
    if (persistConversations(user.id, next)) {
      if (activeConversationId === deleteConversationId) {
        const nextActive = sortChatConversations(next)[0] ?? null;
        setActiveConversationId(nextActive?.id ?? null);
        const pending = nextActive ? pendingMessageFor(nextActive, language) : null;
        setFailedMessage(pending);
        setErrorCode(pending ? 'pending_retry' : null);
      }
      setDeleteConversationId(null);
    }
  };

  const submitMessage = async (pending?: PendingMessage, isRetry = false) => {
    if (sendingRef.current || !isAdmin || historyLoading || historyReadFailed || historyError) return;

    const text = pending?.message ?? draft.trim();
    if (!text.trim()) return;

    if (!user || !session) {
      setErrorCode('unauthorized');
      openLoginModal();
      return;
    }

    const userId = user.id;
    const generation = generationRef.current;
    const current = conversationsRef.current;
    let conversation = current.find((item) => item.id === (pending?.conversationId ?? activeConversationId)) ?? null;

    if (!conversation) {
      if (isRetry || current.length >= CHAT_HISTORY_LIMIT) {
        setShowLimitDialog(true);
        return;
      }
      conversation = createConversation(current);
    }

    const request: PendingMessage = pending ?? {
      message: text,
      language: inferLanguage(text, language),
      sessionId: conversation.sessionId,
      conversationId: conversation.id,
      messageId: createUniqueId(new Set(conversation.messages.map((message) => message.id))),
    };

    let nextMessages: StoredChatMessage[];
    if (isRetry) {
      const hasOriginal = conversation.messages.some((message) => message.id === request.messageId && message.role === 'user');
      if (!hasOriginal) {
        setErrorCode('server');
        return;
      }
      nextMessages = conversation.messages.map((message) => message.id === request.messageId
        ? { ...message, deliveryState: 'pending' }
        : message);
    } else {
      const userMessage: StoredChatMessage = {
        id: request.messageId,
        role: 'user',
        content: request.message,
        createdAt: new Date().toISOString(),
        deliveryState: 'pending',
        requestLanguage: request.language,
      };
      nextMessages = [...conversation.messages, userMessage];
    }

    const updatedConversation: StoredChatConversation = {
      ...conversation,
      title: conversation.title || titleFromMessage(request.message),
      updatedAt: new Date().toISOString(),
      messages: nextMessages,
    };
    const nextConversations = [
      ...current.filter((item) => item.id !== updatedConversation.id),
      updatedConversation,
    ];

    // Persist the user message before sending it to the AI service.
    if (!persistConversations(userId, nextConversations)) return;

    setActiveConversationId(updatedConversation.id);
    sendingRef.current = true;
    setSending(true);
    setErrorCode(null);
    setFailedMessage(null);

    try {
      const answer = await sendChatMessage(request.message, request.language, request.sessionId);
      if (generationRef.current !== generation || activeUserIdRef.current !== userId) return;

      const latest = conversationsRef.current.find((item) => item.id === request.conversationId);
      if (!latest) return;
      const assistantMessage: StoredChatMessage = {
        id: createUniqueId(new Set(latest.messages.map((message) => message.id))),
        role: 'assistant',
        content: answer,
        createdAt: new Date().toISOString(),
      };
      const completedConversation: StoredChatConversation = {
        ...latest,
        updatedAt: new Date().toISOString(),
        messages: [
          ...latest.messages.map((message) => message.id === request.messageId
            ? { ...message, deliveryState: 'sent' as const }
            : message),
          assistantMessage,
        ],
      };
      const completedList = [
        ...conversationsRef.current.filter((item) => item.id !== completedConversation.id),
        completedConversation,
      ];
      persistConversations(userId, completedList, true);
      setDraft((currentDraft) => currentDraft.trim() === request.message ? '' : currentDraft);
      setFailedMessage(null);
    } catch (error) {
      if (generationRef.current !== generation || activeUserIdRef.current !== userId) return;
      const code = error instanceof ChatRequestError ? error.code : 'server';
      const latest = conversationsRef.current.find((item) => item.id === request.conversationId);
      if (latest) {
        const failedConversation: StoredChatConversation = {
          ...latest,
          updatedAt: new Date().toISOString(),
          messages: latest.messages.map((message) => message.id === request.messageId
            ? { ...message, deliveryState: 'failed' as const }
            : message),
        };
        const failedList = [
          ...conversationsRef.current.filter((item) => item.id !== failedConversation.id),
          failedConversation,
        ];
        persistConversations(userId, failedList, true);
      }
      setErrorCode(code);
      setFailedMessage(request);
    } finally {
      if (generationRef.current === generation) {
        sendingRef.current = false;
        setSending(false);
      }
    }
  };

  const formatTime = (dateValue: string, includeDate = false) => {
    const date = new Date(dateValue);
    if (!Number.isFinite(date.getTime())) return '';
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', includeDate
      ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { hour: 'numeric', minute: '2-digit' }).format(date);
  };

  const historyErrorKey = historyError ? `chat.history.${historyError}` : null;

  if (!isAdmin) {
    return <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
      <div className="flex items-start gap-3">
        <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <h2 className="font-semibold">{t('insights.admin_required')}</h2>
          <p className="mt-1 text-sm">{t('chat.permission_detail')}</p>
          <button type="button" onClick={openLoginModal} className="mt-3 font-semibold underline underline-offset-2">
            {t('dashboard.sign_in_to_view')}
          </button>
        </div>
      </div>
    </div>;
  }

  return <div className="grid min-h-[min(76vh,760px)] grid-cols-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
    <aside className="flex max-h-56 min-h-28 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm lg:max-h-none lg:min-h-0">
      <div className="flex items-center justify-between gap-2 border-b border-border p-4">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold text-text-main">{t('chat.history.title')}</h2>
          <p className="mt-1 text-xs text-text-muted">{conversations.length}/{CHAT_HISTORY_LIMIT}</p>
        </div>
        <MessageSquare className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
      </div>

      {historyLoading ? <p className="p-4 text-sm text-text-muted" role="status">{t('chat.history.loading')}</p>
        : historyReadFailed ? <div className="space-y-3 p-4">
          <p className="text-sm text-danger" role="alert">{historyErrorKey ? t(historyErrorKey) : t('chat.history.unavailable')}</p>
          <button type="button" onClick={reloadHistory} className="text-sm font-semibold text-secondary underline underline-offset-2">{t('chat.history.retry_load')}</button>
        </div>
          : conversations.length === 0 ? <p className="p-4 text-sm text-text-muted">{t('chat.history.empty')}</p>
            : <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
              {conversations.map((conversation) => {
                const title = conversation.title || t('chat.history.untitled');
                const selected = conversation.id === activeConversationId;
                return <li key={conversation.id}>
                  <div className={`flex items-center gap-1 rounded-lg border ${selected ? 'border-secondary/30 bg-secondary/5' : 'border-transparent hover:bg-background'}`}>
                    <button
                      type="button"
                      onClick={() => activateConversation(conversation)}
                      disabled={sending}
                      aria-current={selected ? 'page' : undefined}
                      className="min-w-0 flex-1 px-3 py-2.5 text-start disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <span className="block truncate text-sm font-medium text-text-main">{title}</span>
                      <span className="mt-1 block text-[11px] text-text-muted">{formatTime(conversation.updatedAt, true)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConversationId(conversation.id)}
                      disabled={sending || historyReadFailed}
                      aria-label={`${t('chat.history.delete')}: ${title}`}
                      title={t('chat.history.delete')}
                      className="me-1 rounded-lg p-2 text-text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>;
              })}
            </ul>}
    </aside>

    <section className="flex h-[min(76vh,760px)] min-h-[480px] flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      <header className="flex items-center justify-between gap-4 border-b border-border p-4 md:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary/10 text-secondary">
            <Bot className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-text-main">{t('chat.title')}</h2>
            <p className="mt-0.5 truncate text-xs text-text-muted">{activeConversation?.title || t('chat.subtitle')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={startNewChat}
          disabled={sending || historyLoading || historyReadFailed || Boolean(historyError)}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-main transition-colors hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t('chat.new_chat')}</span>
        </button>
      </header>

      {historyError && !historyReadFailed && <div role="alert" className="mx-4 mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 md:mx-6">
        {t(`chat.history.${historyError}`)}
      </div>}

      <div className="flex-1 space-y-4 overflow-y-auto p-4 md:p-6" aria-live="polite" aria-relevant="additions text">
        {messages.length === 0 ? <div className="flex h-full min-h-64 flex-col items-center justify-center px-4 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary/10 text-secondary">
            <Bot className="h-7 w-7" aria-hidden="true" />
          </div>
          <h3 className="text-base font-semibold text-text-main">{t('chat.welcome_title')}</h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-text-muted">{t('chat.welcome_detail')}</p>
        </div> : messages.map((message) => {
          const isUser = message.role === 'user';
          return <div key={message.id} className={`flex items-end gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
            {!isUser && <div className="mb-5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary/10 text-secondary">
              <Bot className="h-4 w-4" aria-hidden="true" />
            </div>}
            <article className={`max-w-[88%] min-w-0 rounded-2xl px-4 py-3 shadow-sm sm:max-w-[78%] ${isUser ? 'rounded-ee-md bg-primary text-white' : 'rounded-es-md border border-border bg-background text-text-main'}`}>
              <p dir={textDirection(message.content)} className="whitespace-pre-wrap break-words text-sm leading-6">{message.content}</p>
              <time dateTime={message.createdAt} className={`mt-2 block text-[11px] ${isUser ? 'text-white/70' : 'text-text-muted'}`}>
                {formatTime(message.createdAt)}
                {message.deliveryState === 'pending' && ` · ${t('chat.history.message_pending')}`}
                {message.deliveryState === 'failed' && ` · ${t('chat.history.message_failed')}`}
              </time>
            </article>
            {isUser && <div className="mb-5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UserRound className="h-4 w-4" aria-hidden="true" />
            </div>}
          </div>;
        })}

        {sending && <div className="flex items-end gap-2.5" role="status" aria-label={t('chat.typing')}>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary/10 text-secondary"><Bot className="h-4 w-4" aria-hidden="true" /></div>
          <div className="flex items-center gap-1.5 rounded-2xl rounded-es-md border border-border bg-background px-4 py-3">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-secondary" />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-secondary [animation-delay:150ms]" />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-secondary [animation-delay:300ms]" />
            <span className="sr-only">{t('chat.typing')}</span>
          </div>
        </div>}
        <div ref={bottomRef} />
      </div>

      {errorCode && <div role="alert" className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger md:mx-6">
        <div className="flex min-w-0 items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><p>{t(`chat.error.${errorCode}`)}</p></div>
        {errorCode === 'unauthorized'
          ? <button type="button" onClick={openLoginModal} className="font-semibold underline underline-offset-2">{t('dashboard.sign_in_to_view')}</button>
          : failedMessage && failedMessage.conversationId === activeConversationId && <button type="button" onClick={() => void submitMessage(failedMessage, true)} disabled={sending || historyReadFailed || Boolean(historyError)} className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-2 disabled:opacity-50">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{t('chat.retry')}
          </button>}
      </div>}

      <div className="border-t border-border bg-surface p-3 md:p-4">
        <div className="flex items-end gap-2 rounded-xl border border-border bg-background p-2 focus-within:border-secondary focus-within:ring-2 focus-within:ring-secondary/10">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submitMessage();
              }
            }}
            disabled={sending || historyLoading || historyReadFailed || Boolean(historyError)}
            maxLength={500}
            dir={textDirection(draft)}
            rows={2}
            placeholder={t('chat.placeholder')}
            aria-label={t('chat.placeholder')}
            className="max-h-36 min-h-12 flex-1 resize-y bg-transparent px-2 py-2 text-sm leading-6 text-text-main placeholder:text-text-muted/70 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => void submitMessage()}
            disabled={sending || historyLoading || historyReadFailed || Boolean(historyError) || !draft.trim()}
            aria-label={sending ? t('chat.sending') : t('chat.send')}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
        <p className="mt-2 flex flex-wrap justify-between gap-2 px-1 text-[11px] text-text-muted">
          <span>{t('chat.enter_hint')} · {t('chat.character_limit')}</span>
          <span aria-live="polite">{draft.length}/500</span>
        </p>
      </div>
    </section>

    <Modal
      isOpen={showLimitDialog}
      onClose={() => setShowLimitDialog(false)}
      title={t('chat.history.limit_title')}
      description={t('chat.history.limit_description')}
      maxWidth="lg"
      footer={<>
        <button type="button" onClick={() => setShowLimitDialog(false)} className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-main hover:bg-background">{t('action.cancel')}</button>
        <button type="button" onClick={confirmReplacement} disabled={!replacementId || historyReadFailed} className="rounded-lg bg-danger px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">{t('chat.history.replace_confirm')}</button>
      </>}
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold text-text-main">{t('chat.history.choose_replace')}</legend>
        {conversations.map((conversation) => {
          const selected = replacementId === conversation.id;
          return <button
            key={conversation.id}
            type="button"
            onClick={() => setReplacementId(conversation.id)}
            aria-pressed={selected}
            className={`flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-start ${selected ? 'border-danger bg-danger/5' : 'border-border hover:bg-background'}`}
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-text-main">{conversation.title || t('chat.history.untitled')}</span>
              <span className="mt-1 block text-xs text-text-muted">{formatTime(conversation.updatedAt, true)}</span>
            </span>
            <span className={`mt-1 h-4 w-4 shrink-0 rounded-full border ${selected ? 'border-danger bg-danger ring-2 ring-danger/20' : 'border-border'}`} aria-hidden="true" />
          </button>;
        })}
      </fieldset>
    </Modal>

    <ConfirmDialog
      isOpen={Boolean(deleteConversationId)}
      onClose={() => setDeleteConversationId(null)}
      onConfirm={confirmDeleteConversation}
      title={t('chat.history.delete_title')}
      message={t('chat.history.delete_message')}
      confirmLabel={t('chat.history.delete_confirm')}
      isDestructive
      confirmDisabled={historyReadFailed}
    />
  </div>;
};
