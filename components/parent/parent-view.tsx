'use client';
// Parent & teacher page: a short spoken summary per child, strengths, weak spots,
// lesson history, and the doubts Saathi could not answer (for the teacher to review).
// Text comes from the saved language's locale (ui.parent).
import { ArrowLeft, Lock, Settings2, Shapes, Volume2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadSettings } from '@/lib/client/keys';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Speaker } from '@/lib/client/speaker';
import * as api from '@/lib/client/api';
import { ensureFont, formatDate, formatNumber, htmlLang, loadSavedLang, strings } from '@/lib/client/i18n';
import { DEFAULT_LANG, type LangCode } from '@/lib/lang/registry';
import type { ChildReport } from '@/lib/engine/report';
import { mySessions } from '@/lib/client/my-sessions';

const PIN_KEY = 'saathi-teacher-pin';
const readPin = () => { try { return sessionStorage.getItem(PIN_KEY) || ''; } catch { return ''; } };
const writePin = (v: string) => { try { sessionStorage.setItem(PIN_KEY, v); } catch { /* private mode */ } };

export function ParentView() {
  const [children, setChildren] = useState<ChildReport[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [lang, setLang] = useState<LangCode>(DEFAULT_LANG);
  // Whose children: only this phone's (default, private), or the whole class (teacher PIN).
  const [scope, setScope] = useState<'device' | 'all'>('device');
  const [pinAsk, setPinAsk] = useState(false);
  const [pin, setPin] = useState('');
  const [pinBad, setPinBad] = useState(false);
  const settings = useMemo(() => (typeof window === 'undefined' ? null : loadSettings()), []);
  const speaker = useMemo(() => new Speaker(() => ({ settings: settings || { keys: {}, choice: {}, remember: false }, lang }), () => {}, () => {}), [settings, lang]);

  useEffect(() => { setLang(loadSavedLang()); }, []);
  useEffect(() => { document.documentElement.lang = htmlLang(lang); ensureFont(lang); }, [lang]);

  const load = useCallback(async (which: 'device' | 'all', withPin = readPin()) => {
    const q = which === 'all' ? 'all=1' : `ids=${encodeURIComponent(mySessions().join(','))}`;
    try {
      const r = await fetch(`/api/report?lang=${encodeURIComponent(lang)}&${q}`, { cache: 'no-store', headers: withPin ? { 'x-saathi-teacher-pin': withPin } : {} });
      if (r.status === 401) { setPinAsk(true); setPinBad(Boolean(withPin)); return; }
      const d = (await r.json()) as { children: ChildReport[] };
      setScope(which); setPinAsk(false); setPinBad(false);
      setChildren(d.children);
      setSelected((s) => (s && d.children.some((c) => c.name === s) ? s : d.children[0]?.name || null));
    } catch { setChildren([]); }
  }, [lang]);
  useEffect(() => { void load('device'); }, [load]); // re-fetch once the saved language is known, so summaries are in it

  useEffect(() => {
    if (settings) api.status(settings).then((s) => { speaker.serverOn = Boolean(s && s.capabilities.tts.active !== 'browser'); });
    return () => speaker.stop();
  }, [settings, speaker]);

  const t = strings(lang);
  const p = t.parent;
  const n = (x: number) => formatNumber(lang, x);
  const when = (iso: string | null) => formatDate(lang, iso);
  const child = children?.find((c) => c.name === selected) || null;

  const play = async () => {
    if (!child) return;
    if (playing) { speaker.stop(); setPlaying(false); return; }
    setPlaying(true);
    await speaker.speak(child.summary, { mood: 'warm', lang }); // the summary was written in this language
    setPlaying(false);
  };

  return (
    <div className="app" style={{ gridTemplateRows: 'auto 1fr' }}>
      <header className="bar">
        <Link className="brand" href="/" translate="no" aria-label={p.openSaathi}><ArrowLeft size={20} aria-hidden="true" /> <span>Saathi</span><span className="brand-hi" lang="hi">साथी</span></Link>
        <span className="bar-right"><span className="status">{t.parents}</span><ThemeToggle /></span>
      </header>
      <main className="parent">
        <h1>{p.title}</h1>
        <p className="lede">{p.lede}</p>
        <p className="parent-links">
          <Link className="btn ghost" href="/library"><Shapes size={18} aria-hidden="true" /> {p.library}</Link>
          <Link className="btn ghost" href="/settings"><Settings2 size={18} aria-hidden="true" /> {p.settings}</Link>
        </p>

        <div className="scope-row">
          <span className="status">{scope === 'all' ? p.seeAll : p.onThisPhone}</span>
          {scope === 'device' ? (
            <button type="button" className="btn ghost" onClick={() => void load('all')}><Lock size={16} aria-hidden="true" /> {p.seeAll}</button>
          ) : (
            <button type="button" className="btn ghost" onClick={() => void load('device')}>{p.onThisPhone}</button>
          )}
        </div>
        {pinAsk ? (
          <form className="pin-ask" onSubmit={(e) => { e.preventDefault(); writePin(pin); void load('all', pin); }}>
            <label htmlFor="parent-pin">{p.pinLabel}</label>
            <input id="parent-pin" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} />
            <button type="submit" className="btn">{p.seeAll}</button>
            {pinBad ? <span className="notice" role="alert">{p.pinWrong}</span> : null}
          </form>
        ) : null}

        {children === null ? <p role="status">{p.loading}</p> : null}
        {children && !children.length ? (
          <p className="empty">{p.empty} <Link className="link" href="/">{p.openSaathi}</Link></p>
        ) : null}

        {children && children.length ? (
          <ul className="kids" aria-label={p.children}>
            {children.map((c) => (
              <li key={c.name}>
                <button type="button" className="kid" aria-pressed={c.name === selected} onClick={() => { speaker.stop(); setPlaying(false); setSelected(c.name); }}>
                  {c.name} <span role="img" aria-label={`${n(c.stars)} ${p.starsLabel}`}><span aria-hidden="true">⭐ {n(c.stars)}</span></span>
                  {c.demo ? <span className="badge not-set">{p.demoBadge}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {child ? (
          <section aria-labelledby="child-name">
            <h2 id="child-name">{child.name}{child.lastActive ? <small className="status"> · {p.lastActive(when(child.lastActive))}</small> : null}</h2>
            <p className="summary">{child.summary}</p>
            <div className="tools" style={{ justifyContent: 'flex-start', marginTop: '.75rem' }}>
              <button type="button" className="btn primary" onClick={play}><Volume2 size={18} aria-hidden="true" /> {playing ? p.stop : p.play}</button>
            </div>
            <div className="facts">
              <div><b>{n(child.stars)}</b>{p.starsLabel}</div>
              <div><b>{n(child.correct)}/{n(child.total)}</b>{p.rightLabel}</div>
              <div><b>{n(child.lessons.length)}</b>{p.lessonsLabel}</div>
            </div>

            <h2>{p.strong}</h2>
            {child.strengths.length ? <ul className="plain-list">{child.strengths.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="status">{p.strongNone}</p>}

            <h2>{p.practice}</h2>
            {child.weakSpots.length ? (
              <ul className="plain-list">
                {child.weakSpots.map((w, i) => <li key={w.title + i}><b>{w.title}</b>{w.missed.length ? `: ${w.missed.join(' · ')}` : ''}</li>)}
              </ul>
            ) : <p className="status">{p.practiceNone}</p>}

            <h2>{p.history}</h2>
            {child.lessons.length ? (
              <div className="table-scroll">
                <table className="lesson-table">
                  <thead><tr><th scope="col">{p.topic}</th><th scope="col">{p.right}</th><th scope="col">{p.when}</th></tr></thead>
                  <tbody>
                    {child.lessons.map((l, i) => (
                      <tr key={l.at + i}><td>{l.emoji} {l.title}{l.source === 'ai' ? ` (${p.ai})` : ''}</td><td>{n(l.correct)}/{n(l.total)}</td><td>{when(l.at)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="status">{p.historyNone}</p>}

            <h2>{p.teacher}</h2>
            {child.unsure.length ? (
              <ul className="plain-list">{child.unsure.map((u, i) => <li key={u.at + i}>“{u.doubt}”<small className="status"> · {when(u.at)}</small></li>)}</ul>
            ) : <p className="status">{p.teacherNone}</p>}
          </section>
        ) : null}
      </main>
    </div>
  );
}
