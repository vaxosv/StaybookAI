import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowUp, Sparkles, X } from 'lucide-react';
import { Link } from 'react-router';
import type { Workspace } from '../../hooks/use-workspace';
import { ProposalDetails } from '../ProposalDetails/ProposalDetails';
import styles from './AssistantPanel.module.css';

export function AssistantPanel({ workspace, closeMobile, closeDesktop, isOpen }: { workspace: Workspace; closeMobile: () => void; closeDesktop: () => void; isOpen: boolean }) {
  const composerRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (isOpen) composerRef.current?.focus({ preventScroll: true });
  }, [isOpen]);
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
    bookingDraft,
    discardBooking,
    choose,
    records,
    busy,
    confirm,
    setProposal,
    chatError,
    ask,
    question,
  } = workspace;
  const pendingQuestion =
    proposal?.action === 'none' && Boolean(proposal.bookingDraft) && Boolean(bookingDraft);
  const choices = pendingQuestion ? proposal?.choices : null;
  return (
    <aside id="assistant" className={`card ${styles.assistantPanel}`} aria-label="AI assistant">
      <div className={styles.assistantHeading}>
        <button type="button" className={styles.backButton} onClick={closeMobile} aria-label="Back to workspace"><ArrowLeft size={20} /></button>
        <span className={styles.assistantIcon}><Sparkles size={19} /></span>
        <div className={styles.headingText}><h2>AI Assistant</h2><span>Staybook assistant</span></div>
        {usage && (
          <small title={usage.limit === null ? 'Unlimited AI usage' : 'Daily messages used'}>
            {usage.limit === null ? `${usage.used} used` : `${usage.used} of ${usage.limit} used`}
          </small>
        )}
        <button type="button" className={styles.desktopClose} onClick={closeDesktop} aria-label="Close assistant"><X size={18} /></button>
      </div>
      <div
        ref={conversationRef}
        className={styles.conversation}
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
          <div className={styles.chatWelcome}>
            <p className={styles.welcomeMessage}>Hello! How can I help you manage your stays today?</p>
            {['Who’s arriving this week?', 'Find available apartments'].map((example) => (
              <button
                type="button"
                className={styles.suggestion}
                key={example}
                onClick={() => setQuestion(example)}
              >
                {example} <span aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        )}
        {history.map((message, index) => (
          <div
            className={`${styles.chatMessage} ${message.role === 'user' ? styles.user : ''}`}
            key={index}
          >
            <span>{message.role === 'user' ? 'You' : 'Assistant'}</span>
            <p>{message.text}</p>
            {message.role === 'assistant' &&
              !(proposal?.bookingDraft && index === history.length - 1) && (
                <button
                  type="button"
                  className={styles.copyMessage}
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
          <div className={`${styles.chatMessage} ${styles.user}`}>
            <span>You</span>
            <p>{pendingMessage}</p>
          </div>
        )}
        {chatLoading && (
          <div className={styles.chatMessage} role="status">
            <span>Assistant</span>
            <p>
              <span className={styles.loadingDots} aria-hidden="true">
                <i></i>
                <i></i>
                <i></i>
              </span>{' '}
              Thinking…
            </p>
          </div>
        )}
        {pendingQuestion && (
          <div className={styles.replyOptions}>
            {choices && choices.options.length > 0 && (
              <div
                className={styles.answerChoices}
                role="group"
                aria-label="Choose an apartment"
              >
                {choices.options.map((option) => (
                  <button
                    type="button"
                    key={option.value}
                    disabled={busy || chatLoading}
                    onClick={() => choose(choices.field, option.value, option.label)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className={styles.abandon}
              disabled={busy || chatLoading}
              onClick={discardBooking}
            >
              Abandon booking
            </button>
          </div>
        )}
        {proposal &&
          proposal.action !== 'none' &&
          proposal.action !== 'abandon' && (
          <div className={styles.proposalCard}>
            <strong>Review proposed {proposal.action.replace('-', ' ')}</strong>

            <ProposalDetails
              proposal={proposal}
              properties={records.properties}
              bookings={records.bookings}
            />
            {proposal.action === 'reservation' && (
              <p className={styles.reviewHint}>Want a change? Tell me in chat.</p>
            )}
            <div className="actions">
              <button className="primary" disabled={busy} onClick={confirm}>
                Confirm change
              </button>
              {proposal.action === 'reservation' ? (
                <button disabled={busy} onClick={discardBooking}>
                  Abandon booking
                </button>
              ) : (
                <button disabled={busy} onClick={() => setProposal(null)}>
                  Discard
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {chatError && (
        <p className={styles.chatError} role="alert">
          {chatError}
        </p>
      )}
      <form onSubmit={ask}>
        <textarea
          ref={composerRef}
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
      <small className={styles.privacyNote}>
        Your records are shared with AI. <Link to="/help">Details</Link>
      </small>
    </aside>
  );
}
