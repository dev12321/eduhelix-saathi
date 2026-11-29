import type { TurnOutput } from '@/lib/engine/types';

export function TopicHeader({ show }: { show: TurnOutput['show'] | null }) {
  if (!show || (!show.title && !show.emoji)) return null;
  const p = show.progress;
  return (
    <div className="topic">
      <span className="topic-emoji" aria-hidden="true">{show.emoji}</span>
      {show.title ? (
        <h1 className="topic-title">
          <span translate="no">{show.title}</span> {show.titleHi ? <span className="topic-hi">{show.titleHi}</span> : null}
        </h1>
      ) : <span />}
      {p ? (
        <ol className="progress" aria-label={`Sawal ${Math.min(p.done + 1, p.total)} of ${p.total}`}>
          {Array.from({ length: p.total }, (_, i) => (
            <li key={i} className={i < p.done ? 'done' : i === p.done ? 'now' : ''} />
          ))}
        </ol>
      ) : null}
    </div>
  );
}
