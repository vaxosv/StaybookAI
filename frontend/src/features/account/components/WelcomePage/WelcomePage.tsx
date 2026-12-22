import '@fontsource-variable/inter';
import { useState } from 'react';
import { ArrowRight, CalendarDays, MessageSquareText, Wallet } from 'lucide-react';
import type { useAccount } from '../../hooks/use-account';
import './landing.css';

const examples = [
  {
    title: 'Calendar',
    icon: CalendarDays,
    heading: 'Who’s arriving this week?',
    detail:
      'See check-ins and check-outs across your apartments. Open a booking to check guest details or update a stay.',
    rows: [
      ['Mon, Jun 8', 'Ana Martins', 'Garden Studio', 'Check-in'],
      ['Tue, Jun 9', 'Liam Chen', 'Park Loft', 'Check-out'],
      ['Fri, Jun 12', 'Maya Patel', 'Park Loft', 'Check-in'],
    ],
  },
  {
    title: 'Finances',
    icon: Wallet,
    heading: 'How much did you take in?',
    detail:
      'Record guest payments and expenses. Reports show how much cash came in and what was left after costs.',
    rows: [
      ['Jun 8', 'Guest payment', 'Garden Studio', '+$480'],
      ['Jun 9', 'Cleaning', 'Park Loft', '−$60'],
      ['Jun 12', 'Guest payment', 'Park Loft', '+$320'],
    ],
  },
  {
    title: 'AI assistant',
    icon: MessageSquareText,
    heading: 'What should you send a guest?',
    detail:
      'Ask the assistant to draft a message using your apartment notes. Review the wording, then copy it into your guest chat.',
  },
];
function Preview() {
  const [index, setIndex] = useState(0);

  return (
    <div className="landing-wrap">
      <div className="demo-controls" role="group" aria-label="Explore Staybook">
        {examples.map(({ title, icon: Icon }, i) => (
          <button key={title} aria-pressed={index === i} onClick={() => setIndex(i)}>
            <Icon size={18} />
            {title}
          </button>
        ))}
      </div>
      <div className="demo-panels" aria-live="polite">
        {examples.map((example, i) => (
          <div className="demo-body" key={example.title} aria-hidden={index !== i}>
            <div>
              <h2>{example.heading}</h2>
              <p>{example.detail}</p>
            </div>
            <div className="demo-sheet">
              <div className="demo-title">
                <strong>{['June 8 – 14', 'Cash flow · June 8 – 14', 'Guest message'][i]}</strong>
                <span>Example</span>
              </div>
              {example.rows ? (
                example.rows.map(([day, name, place, status]) => (
                  <div key={day} className="demo-row">
                    <span>{day}</span>
                    <div>
                      <strong>{name}</strong>
                      <span>{place}</span>
                    </div>
                    <b>{status}</b>
                  </div>
                ))
              ) : (
                <>
                  <p className="demo-request">How can I explain parking to Maya?</p>
                  <p>
                    Hi Maya, you can park in space 4 behind Park Loft. Turn left just after the main
                    entrance. See you Friday!
                  </p>
                </>
              )}
              {i === 1 && (
                <div className="demo-title">
                  <strong>Net cash flow</strong>
                  <strong>$740</strong>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
export function WelcomePage({ account }: { account: ReturnType<typeof useAccount> }) {
  const { session, pending, error } = account;
  const [retrying, setRetrying] = useState(false);
  const available = session?.firebase || session?.preview;
  function enter() {
    if (session?.firebase) account.google();
    else if (session?.preview) account.signIn();
    else {
      setRetrying(true);
      account.initialize();
    }
  }
  return (
    <main className="landing" id="top">
      <nav className="landing-wrap" aria-label="Main">
        <a className="wordmark" href="#top">
          <img src="./mark.svg" width="34" height="34" alt="" />
          Staybook
        </a>
        <button disabled={pending} onClick={enter}>
          Sign in <ArrowRight size={16} />
        </button>
      </nav>
      <section className="landing-wrap landing-intro" id="get-started">
        <div>
          <h1>
            Manage your
            <br />
            rentals in <span>one place.</span>
          </h1>
          <p>
            Track bookings, payments and expenses across your apartments. Ask Staybook’s AI assistant
            about availability or get help drafting guest messages.
          </p>
          {available && (
            <div className="entry-actions">
              <button className="primary" onClick={enter} disabled={pending}>
                {session?.firebase ? 'Sign in with Google' : 'Start local session'}
                <ArrowRight size={18} />
              </button>
            </div>
          )}
          {session?.firebase && (
            <button className="redirect" onClick={account.googleRedirect} disabled={pending}>
              Sign in with Google in this tab
            </button>
          )}
          {session?.firebase && session.preview && (
            <button disabled={pending} onClick={account.signIn}>
              Start local session
            </button>
          )}
          {error && (available || retrying) && (
            <p role="alert">
              {available ? error : 'Sign-in is unavailable right now. Please try again later.'}
            </p>
          )}
          {session && !available && !error && <p role="status">Sign-in is temporarily unavailable.</p>}
        </div>
        <img alt="" src="./apartments.svg" width="620" height="460" />
      </section>
      <section id="preview" aria-label="Workspace examples">
        <Preview />
      </section>
    </main>
  );
}
