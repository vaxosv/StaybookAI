import { BookingPicker } from './BookingPicker';
import type { Workspace } from '../../hooks/use-workspace';
import { ProposalDetails } from '../ProposalDetails/ProposalDetails';

export function AssistantPanel({ workspace }: { workspace: Workspace }) {
  const {
    usage,
    conversationRef,
    followConversationRef,
    history,
    pendingMessage,
    setQuestion,
    chatLoading,
    setChatError,
    proposal,
    records,
    busy,
    confirm,
    setProposal,
    chatError,
    ask,
    question,
  } = workspace;
  return (
    <aside className="card assistant-panel" aria-label="AI assistant">
      <div className="assistant-heading">
        <span className="assistant-icon" aria-hidden="true">
          ✦
        </span>
        <div>
          <span className="eyebrow">YOUR AI ASSISTANT</span>
          <h2>How can I help?</h2>
        </div>
      </div>
      <p className="assistant-description">Ask about your apartments, bookings, or expenses.</p>
      {usage && (
        <small>
          {usage.used} of {usage.limit} daily messages used · resets at midnight UTC
        </small>
      )}
      <div
        ref={conversationRef}
        className="conversation"
        aria-label="Conversation"
        aria-live="polite"
        aria-relevant="additions text"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          followConversationRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {history.length === 0 && !pendingMessage && (
          <div className="chat-welcome">
            <strong>Get started</strong>
            <p>Choose an example or write your own message.</p>
            {[
              'Who is arriving this week?',
              'Which upcoming bookings are not marked paid?',
              'Help me add a booking',
              'Draft check-in instructions for my next guest',
            ].map((example) => (
              <button
                type="button"
                className="suggestion"
                key={example}
                onClick={() => setQuestion(example)}
              >
                {example} <span aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        )}
        {history.map((message, index) => (
          <div className={'chat-message ' + message.role} key={index}>
            <span>{message.role === 'user' ? 'You' : 'Assistant'}</span>
            <p>{message.text}</p>
            {message.role === 'assistant' &&
              !(proposal?.bookingDraft && index === history.length - 1) && (
                <button
                  type="button"
                  className="copy-message"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(message.text)
                      .catch(() =>
                        setChatError('Could not copy. Select the text and copy it manually.'),
                      );
                  }}
                >
                  Copy text
                </button>
              )}
          </div>
        ))}
        {pendingMessage && (
          <div className="chat-message user">
            <span>You</span>
            <p>{pendingMessage}</p>
          </div>
        )}
        {chatLoading && (
          <div className="chat-message assistant-message" role="status">
            <span>Assistant</span>
            <p>
              <span className="loading-dots" aria-hidden="true">
                <i></i>
                <i></i>
                <i></i>
              </span>{' '}
              Thinking…
            </p>
          </div>
        )}
        {proposal?.bookingDraft && <BookingPicker draft={proposal.bookingDraft} workspace={workspace} />}
        {proposal && proposal.action !== 'none' && (
          <div className="proposal-card">
            <strong>Review proposed {proposal.action.replace('-', ' ')}</strong>
            <p>Check the details before confirming.</p>
            <ProposalDetails
              proposal={proposal}
              properties={records.properties}
              bookings={records.bookings}
            />
            <div className="actions">
              <button className="primary" disabled={busy} onClick={confirm}>
                Confirm change
              </button>
              <button disabled={busy} onClick={() => setProposal(null)}>
                Discard
              </button>
            </div>
          </div>
        )}
      </div>
      {chatError && (
        <p className="chat-error" role="alert">
          {chatError}
        </p>
      )}
      {!proposal?.bookingDraft && (
        <form onSubmit={ask}>
          <label htmlFor="question">Your message</label>
          <textarea
            id="question"
            required
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about your properties…"
          />
          <button className="primary" disabled={busy || !question.trim()}>
            {chatLoading ? 'Thinking…' : 'Send message'}
          </button>
        </form>
      )}
      <small>
        AI actions require your confirmation. Your request and records are sent to the AI service.
      </small>
    </aside>
  );
}
