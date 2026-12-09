import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { defaultRagPresenterFactory, type RagPresenterFactory } from '../presenter/RagPresenter'
import type { LivingDawnRagAnswer } from '../model/types'
import { safeNavigationUrl } from './safeUrl'

export function RagChatBubble({ presenterFactory = defaultRagPresenterFactory }: { presenterFactory?: RagPresenterFactory } = {}) {
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  const [answer, setAnswer] = useState<LivingDawnRagAnswer | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const launcherRef = useRef<HTMLButtonElement>(null)
  const hasOpenedRef = useRef(false)
  const presenter = useMemo(() => presenterFactory({
    showAnswer: setAnswer,
    showLoading: setLoading,
    showError: setError,
  }), [presenterFactory])

  useEffect(() => {
    if (open) {
      hasOpenedRef.current = true
      inputRef.current?.focus()
    } else if (hasOpenedRef.current) launcherRef.current?.focus()
  }, [open])

  function close() {
    setOpen(false)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') close()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLastQuestion(question.trim())
    void presenter.ask(question)
  }

  return <div className="rag-chat-widget" onKeyDown={handleKeyDown}>
    <button ref={launcherRef} className="rag-chat-launcher" type="button" aria-label="Ask Living Dawn" aria-expanded={open} aria-controls="living-dawn-chat" hidden={open} onClick={() => setOpen(true)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M4 5.75A2.75 2.75 0 0 1 6.75 3h10.5A2.75 2.75 0 0 1 20 5.75v7.5A2.75 2.75 0 0 1 17.25 16H10l-5.5 4v-4.7A2.74 2.74 0 0 1 4 13.25z" /></svg>
      <span>Ask Living Dawn</span>
    </button>
    {open && <section id="living-dawn-chat" className="rag-chat-panel" role="dialog" aria-modal="false" aria-labelledby="living-dawn-chat-title">
      <header className="rag-chat-header">
        <div><p className="rag-chat-kicker">A little help finding your next step</p><h2 id="living-dawn-chat-title">Ask Living Dawn</h2></div>
        <button className="rag-chat-close" type="button" aria-label="Close chat" onClick={close}>×</button>
      </header>
      <p className="rag-chat-intro">Ask about our services, upcoming sessions, journal, and podcast. Answers use information published on this website.</p>
      <div className="rag-chat-content" aria-live="polite">
        {!answer && !loading && <p className="rag-chat-welcome">What would you like to know?</p>}
        {lastQuestion && <p className="rag-chat-question"><span>You asked</span>{lastQuestion}</p>}
        {loading && <p className="rag-chat-loading" role="status">Looking through the Living Dawn site…</p>}
        {answer && <article className="rag-chat-answer">
          <p>{answer.answer}</p>
          {answer.sources.length > 0 && <section className="rag-sources" aria-label="Sources">
            <h3>From the site</h3>
            <ul>{answer.sources.map((source, index) => <li key={`${source.type}-${source.url}-${index}`}>
              {safeNavigationUrl(source.url) && <a href={safeNavigationUrl(source.url)!}>{source.title}<span aria-hidden="true"> ↗</span></a>}
              <span className="rag-source-type">{source.type}</span>
            </li>)}</ul>
          </section>}
          {answer.fallback && <p className="rag-contact">For more specific guidance, reach out to our coaches at <a href="mailto:fakeEmail@livingdawn.test">fakeEmail@livingdawn.test</a>.</p>}
        </article>}
        {error && <p className="error-banner" role="alert">{error}</p>}
      </div>
      <form className="rag-question-form" onSubmit={submit}>
        <label className="visually-hidden" htmlFor="living-dawn-question">What would you like to know?</label>
        <textarea ref={inputRef} id="living-dawn-question" required maxLength={1000} rows={2} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question…" />
        <div className="rag-form-footer"><span>{question.length}/1,000</span><button className="button button-dark" type="submit" disabled={loading || !question.trim()}>{loading ? 'Searching…' : 'Send'} <span aria-hidden="true">↗</span></button></div>
      </form>
    </section>}
  </div>
}
