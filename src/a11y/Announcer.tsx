import { useAnnouncements } from './announce';

/** The polite and the assertive regions (always mounted, empty: a region that exists before its text arrives is the one that is spoken). */
export function Announcer() {
  const polite = useAnnouncements((s) => s.polite);
  const assertive = useAnnouncements((s) => s.assertive);
  return (
    <>
      <div className="sr-only" role="status" aria-label="Messages" aria-live="polite" aria-atomic="false" aria-relevant="additions" data-testid="announcer-polite">
        {polite.map((m) => (
          <div key={m.id}>{m.text}</div>
        ))}
      </div>
      <div className="sr-only" role="alert" aria-label="Alerts" aria-live="assertive" aria-atomic="false" aria-relevant="additions" data-testid="announcer-assertive">
        {assertive.map((m) => (
          <div key={m.id}>{m.text}</div>
        ))}
      </div>
    </>
  );
}
