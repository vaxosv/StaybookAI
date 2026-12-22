import { ArrowUp, Sparkles } from 'lucide-react';
import { Link } from 'react-router';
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
    <aside id="assistant" className="card assistant-panel" aria-label="AI assistant">
      <div className="assistant-heading">
        <Sparkles size={19} color="#e4580a" />
        <h2>Assistant</h2>
        {usage && (
          <small title="Daily messages used">
            {usage.used} of {usage.limit} used
          </small>
        )}
      </div>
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
            {['Who’s arriving this week?', 'Find available apartments'].map((example) => (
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
          <textarea
            id="question"
            aria-label="Your message"
            required
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask Staybook…"
          />
          <button aria-label="Send message" className="primary" disabled={busy || !question.trim()}>
            <ArrowUp size={18} />
          </button>
        </form>
      )}
      <small>
        Your records are shared with AI. <Link to="/help">Details</Link>
      </small>
    </aside>
  );
}
