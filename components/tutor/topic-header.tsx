import type { TurnOutput } from '@/lib/engine/types';
import type { UiStrings } from '@/lib/client/i18n';

export function TopicHeader({ show, t }: { show: TurnOutput['show'] | null; t: UiStrings }) {
  if (!show || (!show.title && !show.emoji)) return null;
  const p = show.progress;
  // The engine fills `subtitle` with the topic's second name in this language (or null).
  // Fall back to titleHi (offline Hinglish lessons: "भिन्न"; AI lessons: the English name).
  const second = show.subtitle || show.titleHi;
  const sub = second && second !== show.title ? second : null;
  return (
    <div className="topic">
      <span className="topic-emoji" aria-hidden="true">{show.emoji}</span>
      {show.title ? (
        <h1 className="topic-title">
          <span>{show.title}</span> {sub ? <span className="topic-hi">{sub}</span> : null}
        </h1>
      ) : <span />}
      {p ? (
        <ol className="progress" aria-label={t.question(Math.min(p.done + 1, p.total), p.total)}>
          {Array.from({ length: p.total }, (_, i) => (
            <li key={i} className={i < p.done ? 'done' : i === p.done ? 'now' : ''} />
          ))}
        </ol>
      ) : null}
    </div>
  );
}
