import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type KeyboardEvent,
  type FormEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Button } from '../components/shared/Button'
import { ConfirmDialog } from '../components/shared/ConfirmDialog'
import { StaffNotice } from '../components/auth/StaffNotice'

// ── Types ────────────────────────────────────────────────────────────────────

type MessageRole = 'user' | 'assistant'
type MessageStatus = 'ok' | 'error' | 'pending'

interface ChatMessage {
  id: string
  role: MessageRole
  text: string
  status: MessageStatus
  errorDetail?: string
  timestamp: Date
}

function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

// ── Typing indicator dots ─────────────────────────────────────────────────────

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 h-4">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="w-1.5 h-1.5 rounded-full bg-current opacity-70 animate-bounce"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  )
}

// ── Main Component ────────────────────────────────────────────────────────────

export function ConciergePage() {
  const { t, i18n } = useTranslation()
  const { profile } = useAuth()

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputText, setInputText] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [notConnected, setNotConnected] = useState(false)
  const [notConnectedDetail, setNotConnectedDetail] = useState<string | null>(null)
  const [showClearConfirm, setShowClearConfirm] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const activeLang = i18n.language

  const MAX_CHARS = 500
  const isGuest = profile?.role === 'guest'
  const canInteract = isGuest && !notConnected

  // Auto-scroll on new messages / typing indicator
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isTyping])

  // ── Send message ────────────────────────────────────────────────────────────
  const sendMessage = useCallback(async (textToSend: string) => {
    const trimmed = textToSend.trim()
    if (!trimmed || isTyping) return

    // Append user message
    const userMsg: ChatMessage = {
      id: uid(),
      role: 'user',
      text: trimmed,
      status: 'ok',
      timestamp: new Date(),
    }
    setMessages((prev) => [...prev, userMsg])
    setInputText('')
    setIsTyping(true)

    try {
      const { data, error } = await supabase.functions.invoke('workflow-gateway', {
        body: {
          action: 'concierge_chat',
          payload: { message: trimmed, language: activeLang },
        },
      })

      setIsTyping(false)

      // Network / deployment errors — disable the whole chat input
      if (error) {
        const errName = (error as { name?: string }).name ?? ''
        let errMsg: string = error.message || String(error)
        let isBodyNotConnected = false

        // When supabase.functions.invoke returns a FunctionsHttpError, read response body
        const errWithContext = error as { name?: string; context?: Response }
        if (errWithContext.context && typeof errWithContext.context.json === 'function') {
          try {
            const body = await errWithContext.context.json()
            if (body && typeof body === 'object') {
              if ('error' in body && body.error === 'not_connected') {
                isBodyNotConnected = true
              }
              const errPart = body.error
                ? typeof body.error === 'object'
                  ? JSON.stringify(body.error)
                  : String(body.error)
                : ''
              const detailPart = body.detail
                ? typeof body.detail === 'object'
                  ? JSON.stringify(body.detail)
                  : String(body.detail)
                : ''

              if (errPart && detailPart) {
                errMsg = `${errPart}: ${detailPart}`
              } else if (errPart) {
                errMsg = errPart
              } else if (detailPart) {
                errMsg = detailPart
              }
            }
          } catch {
            // Ignore if body is not JSON
          }
        }

        const isConnectionError =
          isBodyNotConnected ||
          errName === 'FunctionsFetchError' ||
          errName === 'FunctionsRelayError' ||
          errMsg.includes('404') ||
          errMsg.toLowerCase().includes('failed to fetch') ||
          errMsg.toLowerCase().includes('network')

        if (isConnectionError) {
          setNotConnected(true)
          setNotConnectedDetail(errMsg)
          // Keep the user's text restored so nothing is lost
          setInputText(trimmed)
          // Remove the user message we already added since it wasn't sent
          setMessages((prev) => prev.filter((m) => m.id !== userMsg.id))
          return
        }

        // Other function errors (401, 403, 429, 500, etc.) — show under last message
        const assistantErr: ChatMessage = {
          id: uid(),
          role: 'assistant',
          text: '',
          status: 'error',
          errorDetail: errMsg,
          timestamp: new Date(),
        }
        setMessages((prev) => [...prev, assistantErr])
        return
      }

      // Validate the response shape
      if (!data || typeof data !== 'object' || typeof (data as { reply?: unknown }).reply !== 'string') {
        const assistantErr: ChatMessage = {
          id: uid(),
          role: 'assistant',
          text: '',
          status: 'error',
          errorDetail: data ? JSON.stringify(data).slice(0, 200) : 'Empty response',
          timestamp: new Date(),
        }
        setMessages((prev) => [...prev, assistantErr])
        return
      }

      // ✅ Success
      const assistantMsg: ChatMessage = {
        id: uid(),
        role: 'assistant',
        text: (data as { reply: string }).reply,
        status: 'ok',
        timestamp: new Date(),
      }
      setMessages((prev) => [...prev, assistantMsg])
    } catch (err: unknown) {
      setIsTyping(false)
      let errMsg = err instanceof Error ? err.message : String(err)
      let isBodyNotConnected = false

      const errWithContext = err as { name?: string; context?: Response }
      if (errWithContext?.context && typeof errWithContext.context.json === 'function') {
        try {
          const body = await errWithContext.context.json()
          if (body && typeof body === 'object') {
            if ('error' in body && body.error === 'not_connected') {
              isBodyNotConnected = true
            }
            const errPart = body.error
              ? typeof body.error === 'object'
                ? JSON.stringify(body.error)
                : String(body.error)
              : ''
            const detailPart = body.detail
              ? typeof body.detail === 'object'
                ? JSON.stringify(body.detail)
                : String(body.detail)
              : ''

            if (errPart && detailPart) {
              errMsg = `${errPart}: ${detailPart}`
            } else if (errPart) {
              errMsg = errPart
            } else if (detailPart) {
              errMsg = detailPart
            }
          }
        } catch {
          // Ignore if body is not JSON
        }
      }

      const isNetworkErr =
        isBodyNotConnected ||
        errMsg.toLowerCase().includes('failed to fetch') ||
        errMsg.toLowerCase().includes('network')

      if (isNetworkErr) {
        setNotConnected(true)
        setNotConnectedDetail(errMsg)
        setInputText(trimmed)
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id))
        return
      }

      const assistantErr: ChatMessage = {
        id: uid(),
        role: 'assistant',
        text: '',
        status: 'error',
        errorDetail: errMsg,
        timestamp: new Date(),
      }
      setMessages((prev) => [...prev, assistantErr])
    }
  }, [isTyping, activeLang])

  // ── Retry a failed message ──────────────────────────────────────────────────
  const retryMessage = useCallback(
    async (failedMsg: ChatMessage) => {
      // Find the user message that preceded this failure
      setMessages((prev) => prev.filter((m) => m.id !== failedMsg.id))
      // The user message preceding it stays — we just retry the send
      const preceding = messages[messages.findIndex((m) => m.id === failedMsg.id) - 1]
      if (preceding?.role === 'user') {
        await sendMessage(preceding.text)
      }
    },
    [messages, sendMessage]
  )

  // ── Keyboard handler ────────────────────────────────────────────────────────
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (inputText.trim() && canInteract) {
        sendMessage(inputText)
      }
    }
  }

  // ── Handle form submit ──────────────────────────────────────────────────────
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (inputText.trim() && canInteract) {
      sendMessage(inputText)
    }
  }

  // ── Chip tap — put suggestion in input, do NOT auto-send ───────────────────
  const handleChipTap = (chip: string) => {
    setInputText(chip)
    textareaRef.current?.focus()
  }

  // ── Clear conversation ──────────────────────────────────────────────────────
  const clearConversation = () => {
    setMessages([])
    setInputText('')
    setNotConnected(false)
    setNotConnectedDetail(null)
    setShowClearConfirm(false)
  }

  // ── Suggestions from translation ─────────────────────────────────────────────
  const suggestions = t('concierge.suggestions', { returnObjects: true }) as string[]

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] max-h-[900px] min-h-[500px]">
      {/* ── HEADER ── */}
      <div className="bg-surface border-b border-border px-4 sm:px-6 py-4 shrink-0">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-primary flex items-center gap-2">
              <span>🤖</span>
              {t('concierge.pageTitle')}
            </h1>
            <p className="text-xs text-muted mt-0.5 hidden sm:block">
              {t('concierge.pageDescription')}
            </p>
          </div>

          {messages.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowClearConfirm(true)}
              className="shrink-0"
            >
              ✦ {t('concierge.newChat')}
            </Button>
          )}
        </div>

        {/* Staff notice */}
        {profile && profile.role !== 'guest' && (
          <div className="max-w-3xl mx-auto mt-3">
            <StaffNotice />
          </div>
        )}

        {/* Not-connected banner */}
        {notConnected && (
          <div className="max-w-3xl mx-auto mt-3 p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-amber-900">
                ⚠️ {t('concierge.notConnectedBanner')}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setNotConnected(false)
                  setNotConnectedDetail(null)
                }}
                className="shrink-0"
              >
                {t('concierge.retryConnection')}
              </Button>
            </div>
            <p className="text-xs text-amber-800">{t('concierge.notConnectedDesc')}</p>
            {notConnectedDetail && (
              <p className="text-[11px] font-mono text-amber-700 break-all">
                {notConnectedDetail}
              </p>
            )}
          </div>
        )}
      </div>

      {/* ── MESSAGE LIST ── */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {messages.length === 0 ? (
            /* ── EMPTY STATE ── */
            <div className="flex flex-col items-center justify-center min-h-[320px] py-10 text-center space-y-8">
              <div className="space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-secondary/10 text-secondary text-3xl flex items-center justify-center mx-auto">
                  🤖
                </div>
                <h2 className="text-xl font-bold text-primary">
                  {t('concierge.welcomeTitle')}
                </h2>
                <p className="text-sm text-muted max-w-sm mx-auto leading-relaxed">
                  {t('concierge.welcomeText')}
                </p>
              </div>

              {/* Suggestion chips */}
              {isGuest && (
                <div className="space-y-3 w-full max-w-lg">
                  <p className="text-xs font-semibold text-muted uppercase tracking-wider">
                    {t('concierge.suggestionsTitle')}
                  </p>
                  <div className="flex flex-wrap gap-2 justify-center">
                    {suggestions.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => handleChipTap(chip)}
                        className="px-4 py-2 rounded-full text-sm border border-secondary/40 text-secondary bg-secondary/5 hover:bg-secondary/15 transition-colors font-medium"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Need a person note */}
              <p className="text-xs text-muted italic">
                {t('concierge.needPerson')}
              </p>
            </div>
          ) : (
            /* ── MESSAGE BUBBLES ── */
            messages.map((msg) => {
              const isUser = msg.role === 'user'
              return (
                <div
                  key={msg.id}
                  className={[
                    'flex gap-3 items-end',
                    isUser ? 'flex-row-reverse' : 'flex-row',
                  ].join(' ')}
                >
                  {/* Avatar */}
                  <div
                    className={[
                      'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                      isUser
                        ? 'bg-primary text-white'
                        : 'bg-secondary/20 text-secondary',
                    ].join(' ')}
                  >
                    {isUser ? '👤' : '🤖'}
                  </div>

                  {/* Bubble */}
                  <div
                    className={[
                      'max-w-[75%] space-y-1',
                      isUser ? 'items-end' : 'items-start',
                    ].join(' ')}
                  >
                    <p
                      className={[
                        'text-[11px] font-semibold mb-1',
                        isUser ? 'text-end text-muted' : 'text-muted',
                      ].join(' ')}
                    >
                      {isUser ? t('concierge.you') : t('concierge.assistant')}
                    </p>

                    {msg.status === 'error' ? (
                      /* Error bubble */
                      <div className="rounded-2xl rounded-bl-sm bg-red-50 border border-red-200 px-4 py-3 space-y-2">
                        <p className="text-sm font-semibold text-danger">
                          ⚠️ {t('concierge.unexpectedResponse')}
                        </p>
                        {msg.errorDetail && (
                          <p className="text-[11px] font-mono text-red-600 break-all">
                            {msg.errorDetail}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => retryMessage(msg)}
                          className="text-xs font-semibold text-secondary underline hover:no-underline"
                        >
                          {t('concierge.tryAgain')}
                        </button>
                      </div>
                    ) : (
                      /* Normal bubble — render as plain text, preserve line breaks */
                      <div
                        className={[
                          'rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words',
                          isUser
                            ? 'bg-primary text-white rounded-br-sm'
                            : 'bg-surface border border-border text-text rounded-bl-sm shadow-sm',
                        ].join(' ')}
                      >
                        {msg.text}
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}

          {/* Typing indicator */}
          {isTyping && (
            <div className="flex gap-3 items-end">
              <div className="w-8 h-8 rounded-full bg-secondary/20 text-secondary flex items-center justify-center text-xs font-bold shrink-0">
                🤖
              </div>
              <div className="bg-surface border border-border rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
                <div className="flex items-center gap-2 text-muted text-xs">
                  <TypingDots />
                  <span>{t('concierge.typingIndicator')}</span>
                </div>
              </div>
            </div>
          )}

          {/* Scroll anchor */}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* ── INPUT BAR ── */}
      <div className="shrink-0 bg-surface border-t border-border px-4 sm:px-6 py-4">
        <div className="max-w-3xl mx-auto">
          {!isGuest && profile ? (
            <div className="text-center py-2 text-sm text-muted">
              {t('auth.staffNotice')}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-2">
              <div className="relative flex items-end gap-3">
                <div className="flex-1 relative">
                  <textarea
                    ref={textareaRef}
                    value={inputText}
                    onChange={(e) => {
                      if (e.target.value.length <= MAX_CHARS) {
                        setInputText(e.target.value)
                      }
                    }}
                    onKeyDown={handleKeyDown}
                    disabled={!canInteract || isTyping}
                    placeholder={
                      notConnected
                        ? t('concierge.notConnectedBanner')
                        : t('concierge.inputPlaceholder')
                    }
                    rows={1}
                    className={[
                      'w-full rounded-xl border px-4 py-3 text-sm text-text placeholder:text-muted',
                      'bg-background resize-none outline-none transition-colors',
                      'focus:ring-2 focus:ring-secondary focus:border-secondary',
                      'disabled:opacity-50 disabled:cursor-not-allowed',
                      'max-h-36 overflow-y-auto',
                      notConnected ? 'border-amber-300 bg-amber-50/50' : 'border-border',
                    ].join(' ')}
                    style={{
                      // Auto-grow: measure scroll height
                      height: 'auto',
                      minHeight: '48px',
                    }}
                    onInput={(e) => {
                      const el = e.currentTarget
                      el.style.height = 'auto'
                      el.style.height = `${Math.min(el.scrollHeight, 144)}px`
                    }}
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={!inputText.trim() || !canInteract || isTyping}
                  className="shrink-0 h-12 px-5"
                >
                  {t('concierge.sendButton')} ↑
                </Button>
              </div>

              {/* Character counter + hint */}
              <div className="flex items-center justify-between px-1">
                <p className="text-[11px] text-muted">
                  Enter to send · Shift+Enter for new line
                </p>
                <p
                  className={[
                    'text-[11px] font-mono',
                    inputText.length > MAX_CHARS * 0.9 ? 'text-warning' : 'text-muted',
                    inputText.length >= MAX_CHARS ? 'text-danger font-bold' : '',
                  ].join(' ')}
                >
                  {t('concierge.charCount', { count: inputText.length })}
                </p>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* ── CLEAR CONFIRM ── */}
      <ConfirmDialog
        open={showClearConfirm}
        onClose={() => setShowClearConfirm(false)}
        onConfirm={clearConversation}
        title={t('concierge.newChatConfirmTitle')}
        description={t('concierge.newChatConfirmDesc')}
        confirmLabel={t('concierge.newChat')}
        cancelLabel={t('components.cancel')}
        variant="danger"
      />
    </div>
  )
}
