'use client';
// Parent & teacher page: a short spoken summary per child, strengths, weak spots,
// lesson history, and the doubts Saathi could not answer (for the teacher to review).
import { ArrowLeft, Volume2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { loadSettings } from '@/lib/client/keys';
import { Speaker } from '@/lib/client/speaker';
import * as api from '@/lib/client/api';
import type { ChildReport } from '@/lib/engine/report';

const when = (iso: string | null) => {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); } catch { return iso; }
};

export function ParentView() {
  const [children, setChildren] = useState<ChildReport[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const settings = useMemo(() => (typeof window === 'undefined' ? null : loadSettings()), []);
  const speaker = useMemo(() => new Speaker(() => ({ settings: settings || { keys: {}, choice: {}, remember: false }, lang: 'hi' }), () => {}, () => {}), [settings]);

  useEffect(() => {
    fetch('/api/report', { cache: 'no-store' }).then((r) => r.json()).then((d: { children: ChildReport[] }) => {
      setChildren(d.children);
      setSelected((s) => s || d.children[0]?.name || null);
    }).catch(() => setChildren([]));
    if (settings) api.status(settings).then((s) => { speaker.serverOn = Boolean(s && s.capabilities.tts.active !== 'browser'); });
    return () => speaker.stop();
  }, [settings, speaker]);

  const child = children?.find((c) => c.name === selected) || null;

  const play = async () => {
    if (!child) return;
    if (playing) { speaker.stop(); setPlaying(false); return; }
    setPlaying(true);
    await speaker.speak(child.summary, { mood: 'warm' });
    setPlaying(false);
  };

  return (
    <div className="app" style={{ gridTemplateRows: 'auto 1fr' }}>
      <header className="bar">
        <Link className="brand" href="/" translate="no"><ArrowLeft size={20} aria-hidden="true" /> <span>Saathi</span><span className="brand-hi">साथी</span></Link>
        <span className="status">Parents &amp; teachers</span>
      </header>
      <main className="parent">
        <h1>How your child is doing</h1>
        <p className="lede">Each lesson Saathi finishes shows up here, with a short summary you can listen to. Only the child’s first name is saved.</p>

        {children === null ? <p aria-live="polite">Loading…</p> : null}
        {children && !children.length ? (
          <p className="empty">No lessons yet. Finish one lesson in Saathi and it shows up here. <Link className="link" href="/">Open Saathi</Link></p>
        ) : null}

        {children && children.length ? (
          <ul className="kids" aria-label="Children">
            {children.map((c) => (
              <li key={c.name}>
                <button type="button" className="kid" aria-pressed={c.name === selected} onClick={() => { speaker.stop(); setPlaying(false); setSelected(c.name); }}>
                  {c.name} <span aria-label={`${c.stars} stars`}>⭐ {c.stars}</span>
                  {c.demo ? <span className="badge not-set">Demo</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {child ? (
          <section aria-labelledby="child-name">
            <h2 id="child-name">{child.name}{child.lastActive ? <small className="status"> · last active {when(child.lastActive)}</small> : null}</h2>
            <p className="summary">{child.summary}</p>
            <div className="tools" style={{ justifyContent: 'flex-start', marginTop: '.75rem' }}>
              <button type="button" className="btn primary" onClick={play}><Volume2 size={18} aria-hidden="true" /> {playing ? 'Stop Summary' : 'Play Summary'}</button>
            </div>
            <div className="facts">
              <div><b>{child.stars}</b>stars</div>
              <div><b>{child.correct}/{child.total}</b>answers right</div>
              <div><b>{child.lessons.length}</b>lessons</div>
            </div>

            <h2>Strong at</h2>
            {child.strengths.length ? <ul className="plain-list">{child.strengths.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="status">Nothing yet. Strengths appear after a lesson with 2 of 3 right.</p>}

            <h2>Needs practice</h2>
            {child.weakSpots.length ? (
              <ul className="plain-list">
                {child.weakSpots.map((w, i) => <li key={w.title + i}><b>{w.title}</b>{w.missed.length ? `: ${w.missed.join(' · ')}` : ''}</li>)}
              </ul>
            ) : <p className="status">No weak spots so far.</p>}

            <h2>Lessons</h2>
            {child.lessons.length ? (
              <table className="lesson-table">
                <thead><tr><th scope="col">Topic</th><th scope="col">Right</th><th scope="col">When</th></tr></thead>
                <tbody>
                  {child.lessons.map((l, i) => (
                    <tr key={l.at + i}><td>{l.emoji} {l.title}{l.source === 'ai' ? ' (AI)' : ''}</td><td>{l.correct}/{l.total}</td><td>{when(l.at)}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="status">No finished lessons yet.</p>}

            <h2>For the teacher: doubts Saathi couldn’t answer</h2>
            {child.unsure.length ? (
              <ul className="plain-list">{child.unsure.map((u, i) => <li key={u.at + i}>“{u.doubt}”<small className="status"> · {when(u.at)}</small></li>)}</ul>
            ) : <p className="status">None. Saathi understood every doubt.</p>}
          </section>
        ) : null}
      </main>
    </div>
  );
}
