'use client';
// The tutor screen: one loop of listen -> /api/turn -> speak -> listen.
// Voice in and out each use a server plugin when one is on, else the browser.
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Keyboard, KeyRound, Repeat2, Snail } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from '@/lib/client/api';
import { EMPTY_SETTINGS, loadSettings, type ByokSettings } from '@/lib/client/keys';
import { Listener } from '@/lib/client/listener';
import { LevelMeter } from '@/lib/client/meter';
import { Speaker } from '@/lib/client/speaker';
import { createRunGuard } from '@/lib/client/run-guard';
import { requestMicOnce } from '@/lib/client/mic-permission';
import { HTML_LANG, strings, type UiStrings } from '@/lib/client/i18n';
import type { Card, Lang } from '@/lib/engine/types';
import type { Kind } from '@/lib/plugins/types';
import { DemoSheet } from '@/components/demo/demo-sheet';
import type { Demo } from '@/components/demo/scripts';
import { ProvidersSheet } from '@/components/settings/providers-sheet';
import { ChoiceCards } from './choice-cards';
import { MicButton, type UiState } from './mic-button';
import { TopicHeader } from './topic-header';
import { VisualExplainer } from '@/components/visuals/visual-explainer';

const LANGS: { value: Lang; label: string }[] = [
  { value: 'hi', label: 'हिंदी + English' },
  { value: 'mr', label: 'मराठी' },
  { value: 'ta', label: 'தமிழ்' },
  { value: 'bn', label: 'বাংলা' },
  { value: 'en', label: 'English' },
];
const PROVIDER_NAME: Record<string, string> = { anthropic: 'Claude', openai: 'OpenAI', gemini: 'Gemini', elevenlabs: 'ElevenLabs', sarvam: 'Sarvam' };
type TypeLabelKey = 'typeLabel' | 'typeNoVoice' | 'typeNoPermission' | 'typeNoNetwork';
type NoticeKey = 'keyRejected' | 'voiceFallback' | 'listenFallback' | 'micHelp' | 'noMic';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function TutorApp() {
  const reduce = useReducedMotion();
  const [ui, setUi] = useState<UiState>('idle');
  const [hint, setHint] = useState<'hintShy' | null>(null);
  const [out, setOut] = useState<api.TurnResponse | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [lang, setLang] = useState<Lang>('hi');
  const [settings, setSettings] = useState<ByokSettings>(EMPTY_SETTINGS);
  const [status, setStatus] = useState<api.Status | null>(null);
  const [notice, setNotice] = useState<NoticeKey | null>(null);
  const [typeOpen, setTypeOpen] = useState(false);
  const [typeLabel, setTypeLabel] = useState<TypeLabelKey>('typeLabel');
  const [demoOpen, setDemoOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [demoRunning, setDemoRunning] = useState(false);
  const [burst, setBurst] = useState(0);

  const sessionId = useRef<string | null>(null);
  const demo = useRef<{ cancelled: boolean } | null>(null);
  const live = useRef({ settings, lang });
  live.current = { settings, lang };
  const typed = useRef<HTMLInputElement>(null);

  const refreshStatus = useCallback(async (s: ByokSettings) => setStatus(await api.status(s)), []);
  const onRejected = useCallback((kind: Kind) => {
    void kind;
    setNotice('keyRejected');
    refreshStatus(live.current.settings);
  }, [refreshStatus]);

  const voice = useMemo(() => {
    const meter = new LevelMeter();
    const ctx = () => live.current;
    return {
      meter,
      speaker: new Speaker(ctx, onRejected, () => setNotice((n) => n || 'voiceFallback')),
      listener: new Listener(meter, ctx, onRejected, () => setNotice((n) => n || 'listenFallback')),
    };
  }, [onRejected]);

  // Load saved language and keys, then ask the server which providers are on.
  useEffect(() => {
    const s = loadSettings();
    setSettings(s);
    try { const l = localStorage.getItem('saathi.lang') as Lang | null; if (l) setLang(l); } catch { /* storage blocked */ }
    refreshStatus(s);
  }, [refreshStatus]);

  useEffect(() => {
    voice.speaker.serverOn = Boolean(status && status.capabilities.tts.active !== 'browser');
    voice.listener.serverOn = Boolean(status && status.capabilities.stt.active !== 'browser');
    if (voice.listener.mode === 'type') { setTypeOpen(true); setTypeLabel('typeNoVoice'); }
  }, [status, voice]);

  // Only one voice loop runs at a time: every entry point begins a new run, and an
  // older loop stops at its next await when it sees it is no longer current.
  const guard = useMemo(() => createRunGuard(), []);
  const interrupt = useCallback(() => {
    const t = guard.begin();
    voice.speaker.stop();
    voice.listener.stop();
    return t;
  }, [guard, voice]);

  const speak = useCallback(async (r: api.TurnResponse, t: number) => {
    if (!guard.isCurrent(t)) return;
    setUi('speaking');
    await voice.speaker.speak(r.say, { mood: r.mood, rate: r.rate });
  }, [guard, voice]);

  /** Sends one turn. Returns null if a newer run started meanwhile (the reply is dropped). */
  const send = useCallback(async (payload: Omit<Parameters<typeof api.turn>[0], 'lang'>, t: number, isDemo = false): Promise<api.TurnResponse | null> => {
    setUi('thinking');
    setHint(null);
    let r: api.TurnResponse;
    try {
      r = await api.turn({ ...payload, sessionId: sessionId.current, lang: live.current.lang, ...(isDemo ? { demo: true } : {}) }, live.current.settings);
    } catch {
      r = { say: strings(live.current.lang).network, lang: live.current.lang, mood: 'calm', listen: false, rate: 1, state: 'ask', event: null, sessionId: sessionId.current || '', show: { title: null, titleHi: null, subtitle: null, emoji: '📶', subject: null, cards: [], stars: 0, progress: null, heard: null, name: null, visual: null } } as api.TurnResponse;
    }
    if (!guard.isCurrent(t)) return null;
    if (r.sessionId) sessionId.current = r.sessionId;
    setOut((prev) => (r.sessionId ? r : { ...r, show: { ...r.show, stars: prev?.show.stars ?? 0 } }));
    if (r.event === 'recap') setBurst((b) => b + 1);
    if (r.providers?.llm?.state === 'rejected') onRejected('llm');
    return r;
  }, [guard, onRejected]);

  const finish = useCallback((t: number) => { if (guard.isCurrent(t)) setUi('idle'); }, [guard]);

  const listenLoop = useCallback(async function loop(t: number): Promise<void> {
    if (!guard.isCurrent(t)) return;
    setUi('listening');
    setHeard('');
    const r = await voice.listener.listen({
      onInterim: (x) => { if (guard.isCurrent(t)) setHeard(x); },
      onShy: () => setHint('hintShy'),
      onError: (kind) => {
        setTypeOpen(true);
        if (kind === 'no-permission') { setTypeLabel('typeLabel'); setNotice('micHelp'); micOk.current = false; }
        else if (kind === 'network') setTypeLabel('typeNoNetwork');
        else setTypeLabel('typeNoVoice');
      },
    });
    if (!guard.isCurrent(t)) return;
    setHint(null);
    if (!r) { setUi('idle'); setHeard(null); return; }
    setHeard(r.text || null);
    const res = await send({ text: r.text, confidence: r.confidence }, t);
    if (!res) return;
    await speak(res, t);
    if (!guard.isCurrent(t)) return;
    if (res.listen && voice.listener.mode !== 'type') return loop(t);
    setUi('idle');
  }, [guard, send, speak, voice]);

  const micOk = useRef(false);
  const onMic = useCallback(async () => {
    if (demo.current) return;
    if (ui === 'listening') { voice.listener.stop(); return; }
    if (ui === 'thinking') return;
    // Ask for the mic alone, on this tap, before Saathi speaks: one prompt at a time.
    if (!micOk.current && voice.listener.mode !== 'type') {
      voice.speaker.stop();
      const p = await requestMicOnce();
      if (p === 'denied' || p === 'no-mic') {
        setNotice(p === 'denied' ? 'micHelp' : 'noMic');
        setTypeLabel('typeLabel'); // the note above already explains the mic
        setTypeOpen(true);
        return;
      }
      micOk.current = p === 'granted';
      setNotice((n) => (n === 'micHelp' || n === 'noMic' ? null : n));
    }
    const t = interrupt();
    if (!sessionId.current) {
      const r = await send({ action: 'start' }, t);
      if (!r) return;
      await speak(r, t);
    }
    return listenLoop(t);
  }, [ui, voice, interrupt, send, speak, listenLoop]);

  const onCard = useCallback(async (c: Card) => {
    if (demo.current) return;
    const t = interrupt();
    setHeard(c.label);
    const r = await send({ card: c.value }, t);
    if (!r) return;
    await speak(r, t);
    if (r.listen && voice.listener.mode !== 'type') return listenLoop(t);
    finish(t);
  }, [voice, interrupt, send, speak, listenLoop, finish]);

  const replay = useCallback(async (action: 'repeat' | 'slower') => {
    if (demo.current) return;
    const t = interrupt();
    const r = await send({ action }, t);
    if (!r) return;
    await speak(r, t);
    finish(t);
  }, [interrupt, send, speak, finish]);

  const onTyped = useCallback(async (text: string) => {
    if (demo.current || !text.trim()) return;
    const t = interrupt();
    if (!sessionId.current && !(await send({ action: 'start' }, t))) return;
    setHeard(text);
    const r = await send({ text, confidence: 1 }, t);
    if (!r) return;
    await speak(r, t);
    finish(t);
  }, [interrupt, send, speak, finish]);

  const runDemo = useCallback(async (d: Demo) => {
    const t = interrupt();
    sessionId.current = null;
    const run = { cancelled: false };
    demo.current = run;
    setDemoRunning(true);
    setNotice(null);
    const alive = () => guard.isCurrent(t) && !run.cancelled;
    try {
      for (const step of d.steps) {
        if (!alive()) break;
        if (!step.action) {
          const shown = step.label || step.text || '';
          setUi('listening');
          setWriting(true);
          for (let i = 1; i <= shown.length && alive(); i++) { setHeard(shown.slice(0, i)); await wait(38); }
          setWriting(false);
          if (alive() && !step.noise) await voice.speaker.speak(shown, { who: 'child', pitch: 1.45 });
          await wait(300);
        }
        if (!alive()) break;
        const { label: _l, noise: _n, ...input } = step;
        const r = await send(input, t, true);
        if (!r || !alive()) break;
        await speak(r, t);
        await wait(450);
      }
    } finally {
      if (demo.current === run) demo.current = null;
      setDemoRunning(false);
      setWriting(false);
      finish(t);
    }
  }, [guard, voice, interrupt, send, speak, finish]);

  const stopDemo = useCallback(() => {
    if (demo.current) demo.current.cancelled = true;
    guard.cancel();
    voice.speaker.stop();
    setUi('idle');
  }, [guard, voice]);

  useEffect(() => { document.documentElement.lang = HTML_LANG[lang]; }, [lang]);

  // Space bar toggles the mic on desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); onMic(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onMic]);

  const caps = status?.capabilities;
  const t: UiStrings = strings(lang);
  const name = (id: string) => (id === 'offline' ? t.offlineLessons : id === 'browser' ? t.browser : PROVIDER_NAME[id] || id);
  const statusLine = caps
    ? [
        `${t.lessons}: ${name(caps.llm.active)}`,
        `${t.listening}: ${voice.listener.failed ? t.browser : name(caps.stt.active)}`,
        `${t.voice}: ${voice.speaker.failed ? t.browser : name(caps.tts.active)}`,
      ].join(' · ') + (caps.llm.active === 'offline' && lang !== 'hi' ? `. ${t.offlineHinglish}` : '')
    : '';
  const stars = out?.show.stars ?? 0;
  const busy = ui === 'thinking' || demoRunning;

  return (
    <div className="app" data-state={ui}>
      <a className="skip" href="#notebook">{t.skip}</a>

      <header className="bar">
        <Link className="brand" href="/" translate="no" aria-label={t.home}>
          <svg className="brand-mark" viewBox="0 0 32 32" width={28} height={28} aria-hidden="true"><circle cx="16" cy="16" r="14" fill="var(--haldi)" /><path d="M11 13.5a2 2 0 1 1 4 0M17 13.5a2 2 0 1 1 4 0M10.5 19c2.8 3.4 8.2 3.4 11 0" fill="none" stroke="var(--ink-on-haldi)" strokeWidth="2.2" strokeLinecap="round" /></svg>
          <span>Saathi</span><span className="brand-hi">साथी</span>
        </Link>
        <div className="bar-right">
          <span className="stars" aria-label={t.stars(stars)}><span aria-hidden="true">⭐</span> <b>{stars}</b></span>
          <label className="lang">
            <span className="sr-only">{t.language}</span>
            <select name="lang" value={lang} onChange={(e) => { const l = e.target.value as Lang; setLang(l); try { localStorage.setItem('saathi.lang', l); } catch { /* ignore */ } }}>
              {LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </label>
          <button type="button" className="btn ghost icon" aria-label={t.keys} onClick={() => setKeysOpen(true)}>
            <KeyRound size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main id="notebook" className={`notebook${out?.show.visual ? ' has-visual' : ''}`} tabIndex={-1}>
        <TopicHeader show={out?.show ?? null} t={t} />

        <VisualExplainer visual={out?.show.visual ?? null} context={{ title: out?.show.title ?? null, explain: out?.say ?? '', lang, settings, t }} />

        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={out ? `${sessionId.current}-${out.say}-${out.rate}` : 'intro'}
            className="saathi"
            aria-live="polite"
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            {out ? out.say : t.tapMic}
          </motion.p>
        </AnimatePresence>

        {heard !== null && (heard || ui === 'listening') ? (
          <p className={`heard${writing ? ' writing' : ''}`}>
            <span className="sr-only">{t.youSaid}</span><span id="heardText">{heard || (ui === 'listening' ? '…' : '')}</span>
          </p>
        ) : null}

        <ChoiceCards cards={out?.show.cards ?? []} onPick={onCard} disabled={busy} label={t.choose} />

        {notice ? <p className="notice" role="status">{t[notice]}</p> : null}

        {typeOpen ? (
          <form className="typebox" onSubmit={(e) => { e.preventDefault(); const v = typed.current?.value || ''; if (typed.current) typed.current.value = ''; onTyped(v); }}>
            <label htmlFor="typed" className="typebox-label">{t[typeLabel]}</label>
            <div className="typebox-row">
              <input ref={typed} id="typed" name="doubt" type="text" autoComplete="off" enterKeyHint="send" placeholder={t.typePlaceholder} />
              <button type="submit" className="btn" disabled={busy}>{t.send}</button>
            </div>
          </form>
        ) : null}
      </main>

      <footer className="dock">
        <p className="hint" aria-live="polite">{demoRunning ? t.demoRunning : hint ? t[hint] : t[(`hint${ui[0].toUpperCase()}${ui.slice(1)}`) as 'hintIdle']}</p>
        <MicButton state={demoRunning && ui === 'idle' ? 'thinking' : ui} meter={voice.meter} onPress={onMic} t={t} />
        <div className="tools">
          <button type="button" className="btn ghost" disabled={!out || busy} onClick={() => replay('repeat')}><Repeat2 size={18} aria-hidden="true" /> {t.repeat}</button>
          <button type="button" className="btn ghost" disabled={!out || busy} onClick={() => replay('slower')}><Snail size={18} aria-hidden="true" /> {t.slower}</button>
          <button type="button" className="btn ghost icon" aria-label={t.typeInstead} aria-pressed={typeOpen} onClick={() => { setTypeOpen((o) => !o); setTimeout(() => typed.current?.focus(), 0); }}>
            <Keyboard size={18} aria-hidden="true" />
          </button>
        </div>
        <nav className="foot-links" aria-label={t.parents}>
          <button type="button" className="link" onClick={() => setDemoOpen(true)} disabled={demoRunning}>{t.demo}</button>
          <Link className="link" href="/parent">{t.parents}</Link>
          <span className="status">{statusLine}</span>
        </nav>
      </footer>

      {demoRunning ? <button type="button" className="demo-stop" onClick={stopDemo}>{t.demoStop}</button> : null}

      <AnimatePresence>
        {burst > 0 && !reduce ? (
          <motion.div key={burst} className="star-burst" aria-hidden="true"
            initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: [0, 1, 1, 0], scale: [0.4, 1.3, 1.1, 1.6] }} transition={{ duration: 1.4 }}
            onAnimationComplete={() => setBurst(0)}>⭐</motion.div>
        ) : null}
      </AnimatePresence>

      <DemoSheet open={demoOpen} onOpenChange={setDemoOpen} onRun={runDemo} t={t} />
      <ProvidersSheet open={keysOpen} onOpenChange={setKeysOpen} settings={settings} status={status}
        onSaved={(s) => { setSettings(s); voice.speaker.failed = false; voice.listener.failed = false; setNotice(null); refreshStatus(s); }} />
    </div>
  );
}
