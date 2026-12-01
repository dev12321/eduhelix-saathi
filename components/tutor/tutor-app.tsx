'use client';
// The tutor screen: one loop of listen -> /api/turn -> speak -> listen.
// Voice in and out each use a server plugin when one is on, else the browser.
// Every piece of text comes from the selected language's locale (lib/locales).
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Keyboard, KeyRound, Repeat2, Snail } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from '@/lib/client/api';
import { EMPTY_SETTINGS, loadSettings, type ByokSettings } from '@/lib/client/keys';
import { Listener, type ListenErrorKind } from '@/lib/client/listener';
import { LevelMeter } from '@/lib/client/meter';
import { Speaker, spokenText } from '@/lib/client/speaker';
import { revealed } from '@/lib/client/typewriter';
import { createRunGuard } from '@/lib/client/run-guard';
import { requestMicOnce } from '@/lib/client/mic-permission';
import { heardInput } from '@/lib/client/recognition';
import { ensureFont, hasSavedLang, htmlLang, loadSavedLang, pickerLangs, providerName, readSavedLang, saveLang, strings, type UiStrings } from '@/lib/client/i18n';
import { DEFAULT_LANG, LANGUAGES } from '@/lib/lang/registry';
import { getLocale } from '@/lib/locales';
import type { Card, Lang } from '@/lib/engine/types';
import type { Kind } from '@/lib/plugins/types';
import { DemoSheet } from '@/components/demo/demo-sheet';
import { buildDemos, type Demo } from '@/components/demo/scripts';
import { ProvidersSheet } from '@/components/settings/providers-sheet';
import { ChoiceCards } from './choice-cards';
import { MicButton, type UiState } from './mic-button';
import { TopicHeader } from './topic-header';
import { NoKeysNotice } from './no-keys-notice';
import { LanguageWelcome } from './language-welcome';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { noKeysNotice } from '@/lib/client/no-keys';
import { VisualExplainer } from '@/components/visuals/visual-explainer';

type TypeLabelKey = 'typeLabel' | 'typeNoVoice' | 'typeNoPermission' | 'typeNoNetwork';
type NoticeKey = 'keyRejected' | 'voiceFallback' | 'listenFallback' | 'micHelp' | 'noMic' | 'micBusy' | 'langNotSupported' | 'noSpeech';
/** English until the locale writers fill these optional strings. */
const NOTICE_FALLBACK: Record<'micBusy' | 'langNotSupported' | 'noSpeech', string> = {
  micBusy: 'Another app is using the mic. Close it, then tap the mic again. Or type here.',
  langNotSupported: 'This phone can’t listen in this language yet. Type your question here.',
  noSpeech: 'I couldn’t hear anything. Tap the mic and speak a little louder.',
};
const noticeText = (t: UiStrings, k: NoticeKey): string =>
  k === 'micBusy' || k === 'langNotSupported' || k === 'noSpeech' ? t[k] || NOTICE_FALLBACK[k] : t[k];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function TutorApp() {
  const reduce = useReducedMotion();
  const [ui, setUi] = useState<UiState>('idle');
  const [hint, setHint] = useState<'hintShy' | null>(null);
  const [out, setOut] = useState<api.TurnResponse | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [lang, setLang] = useState<Lang>(DEFAULT_LANG);
  const [settings, setSettings] = useState<ByokSettings>(EMPTY_SETTINGS);
  const [status, setStatus] = useState<api.Status | null>(null);
  const [notice, setNotice] = useState<NoticeKey | null>(null);
  const [typeOpen, setTypeOpen] = useState(false);
  const [typeLabel, setTypeLabel] = useState<TypeLabelKey>('typeLabel');
  const [demoOpen, setDemoOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  // First visit on this device: the language picker comes up before anything else.
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  // Dev mode: shows which providers are actually in use (lessons, listening, voice). Remembered per browser.
  const [devMode, setDevMode] = useState(false);
  useEffect(() => { try { setDevMode(localStorage.getItem('saathi-dev-mode') === '1'); } catch { /* private mode */ } }, []);
  const toggleDev = () => setDevMode((on) => { try { localStorage.setItem('saathi-dev-mode', on ? '0' : '1'); } catch { /* ignore */ } return !on; });
  const [demoRunning, setDemoRunning] = useState(false);
  const [burst, setBurst] = useState(0);
  // The typewriter: characters of Saathi's line spoken so far (null = show it all).
  const [spoken, setSpoken] = useState<number | null>(null);

  const sessionId = useRef<string | null>(null);
  const demo = useRef<{ cancelled: boolean; savedSession: string | null; savedOut: api.TurnResponse | null } | null>(null);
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

  // Load the saved (validated) language and keys, then ask the server which providers are on.
  useEffect(() => {
    const s = loadSettings();
    setSettings(s);
    setLang(loadSavedLang());
    setWelcomeOpen(!hasSavedLang());
    refreshStatus(s);
  }, [refreshStatus]);

  // Languages: those with a locale, narrowed to what the server supports.
  const langs = useMemo(() => pickerLangs(status?.languages), [status]);
  useEffect(() => { setLang((l) => readSavedLang(l, langs)); }, [langs]);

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
    setSpoken(null);
    voice.speaker.stop();
    voice.listener.stop();
    return t;
  }, [guard, voice]);

  const speak = useCallback(async (r: api.TurnResponse, t: number) => {
    if (!guard.isCurrent(t)) return;
    setUi('speaking');
    setSpoken(0);
    // The voice follows the language of the line (an offline lesson may differ from the UI language).
    // The line is typed on screen in step with the voice.
    await voice.speaker.speak(r.say, { mood: r.mood, rate: r.rate, lang: r.lang, onProgress: (n) => { if (guard.isCurrent(t)) setSpoken(n); } });
    if (guard.isCurrent(t)) setSpoken(null);
  }, [guard, voice]);

  /** Sends one turn. Returns null if a newer run started meanwhile (the reply is dropped). */
  const send = useCallback(async (payload: Omit<Parameters<typeof api.turn>[0], 'lang'>, t: number, o: { demo?: boolean; lang?: Lang } = {}): Promise<api.TurnResponse | null> => {
    setUi('thinking');
    setHint(null);
    const lang = o.lang || live.current.lang;
    let r: api.TurnResponse;
    try {
      r = await api.turn({ ...payload, sessionId: sessionId.current, lang, ...(o.demo ? { demo: true } : {}) }, live.current.settings);
    } catch {
      r = { say: strings(lang).network, lang, mood: 'calm', listen: false, rate: 1, state: 'ask', event: null, sessionId: sessionId.current || '', show: { title: null, titleHi: null, subtitle: null, emoji: '📶', subject: null, cards: [], stars: 0, progress: null, heard: null, name: null, visual: null } } as api.TurnResponse;
    }
    if (!guard.isCurrent(t)) return null;
    if (r.sessionId) sessionId.current = r.sessionId;
    setOut((prev) => (r.sessionId ? r : { ...r, show: { ...r.show, stars: prev?.show.stars ?? 0 } }));
    if (r.event === 'recap') setBurst((b) => b + 1);
    if (r.providers?.llm?.state === 'rejected') onRejected('llm');
    return r;
  }, [guard, onRejected]);

  const finish = useCallback((t: number) => { if (guard.isCurrent(t)) { setUi('idle'); setSpoken(null); } }, [guard]);
  const micOk = useRef(false);

  const onListenError = useCallback((kind: ListenErrorKind) => {
    setTypeOpen(true);
    setTypeLabel(kind === 'network' ? 'typeNoNetwork' : kind === 'unsupported' ? 'typeNoVoice' : 'typeLabel');
    if (kind === 'no-permission') { setNotice('micHelp'); micOk.current = false; }
    else if (kind === 'no-mic') setNotice('micBusy');
    else if (kind === 'language') setNotice('langNotSupported');
    else if (kind === 'no-speech') setNotice('noSpeech');
  }, []);

  const listenLoop = useCallback(async function loop(t: number): Promise<void> {
    if (!guard.isCurrent(t)) return;
    setUi('listening');
    setHeard('');
    const r = await voice.listener.listen({
      onInterim: (x) => { if (guard.isCurrent(t)) setHeard(x); },
      onShy: () => { if (guard.isCurrent(t)) setHint('hintShy'); },
      onError: (kind) => { if (guard.isCurrent(t)) onListenError(kind); },
    });
    if (!guard.isCurrent(t)) return;
    setHint(null);
    if (!r) { setUi('idle'); setHeard(null); return; }
    setNotice((n) => (n === 'noSpeech' ? null : n));
    setHeard(r.text || null);
    // Unknown confidence (null) is sent without the field: the engine treats it as "unknown".
    const res = await send(heardInput(r), t);
    if (!res) return;
    await speak(res, t);
    if (!guard.isCurrent(t)) return;
    if (res.listen && voice.listener.mode !== 'type') return loop(t);
    setUi('idle');
  }, [guard, send, speak, voice, onListenError]);

  // Set before any await, so a double tap can't ask for the mic twice or start two sessions.
  const micPending = useRef(false);
  const onMic = useCallback(async () => {
    if (demo.current || micPending.current) return;
    if (ui === 'listening') { voice.listener.stop(); return; }
    if (ui === 'thinking') return;
    micPending.current = true;
    try {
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
        setNotice((n) => (n === 'micHelp' || n === 'noMic' || n === 'micBusy' ? null : n));
      }
      const t = interrupt();
      if (!sessionId.current) {
        const r = await send({ action: 'start' }, t);
        if (!r) return;
        micPending.current = false; // while Saathi greets, a tap may interrupt as usual
        await speak(r, t);
      }
      return listenLoop(t);
    } finally {
      micPending.current = false;
    }
  },[ui, voice, interrupt, send, speak, listenLoop]);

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
    const r = await send({ text, confidence: 1 }, t); // typed: Saathi is sure what was said
    if (!r) return;
    await speak(r, t);
    finish(t);
  }, [interrupt, send, speak, finish]);

  /** Ends a demo and gives the child their own session (and screen) back. */
  const endDemo = useCallback((run: NonNullable<typeof demo.current>) => {
    if (demo.current !== run) return;
    demo.current = null;
    sessionId.current = run.savedSession;
    setOut(run.savedOut);
    setHeard(null);
    setDemoRunning(false);
    setWriting(false);
  }, []);

  const runDemo = useCallback(async (d: Demo) => {
    const t = interrupt();
    // The demo runs in its own session, in the language chosen now.
    const lang = live.current.lang;
    const run = { cancelled: false, savedSession: sessionId.current, savedOut: out };
    sessionId.current = null;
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
          if (alive() && !step.noise) await voice.speaker.speak(shown, { who: 'child', pitch: 1.45, lang });
          await wait(300);
        }
        if (!alive()) break;
        const { label: _l, noise: _n, ...input } = step;
        const r = await send(input, t, { demo: true, lang });
        if (!r || !alive()) break;
        await speak(r, t);
        await wait(450);
      }
      if (alive()) await wait(1200); // let the recap sink in before handing the screen back
    } finally {
      endDemo(run);
      finish(t);
    }
  }, [guard, voice, interrupt, send, speak, finish, endDemo, out]);

  const stopDemo = useCallback(() => {
    const run = demo.current;
    if (run) run.cancelled = true;
    guard.cancel();
    voice.speaker.stop();
    if (run) endDemo(run);
    setUi('idle');
    setSpoken(null);
  }, [guard, voice, endDemo]);

  useEffect(() => {
    document.documentElement.lang = htmlLang(lang);
    ensureFont(lang);
  }, [lang]);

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
  const demos = useMemo(() => buildDemos(getLocale(lang)), [lang]);
  const statusLine = caps
    ? [
        `${t.lessons}: ${providerName(caps.llm.active, t)}`,
        `${t.listening}: ${voice.listener.failed ? t.browser : providerName(caps.stt.active, t)}`,
        `${t.voice}: ${voice.speaker.failed ? t.browser : providerName(caps.tts.active, t)}`,
      ].join(' · ')
    : '';
  const stars = out?.show.stars ?? 0;
  // Saathi's turn begins with thinking dots, which stay until the voice actually starts.
  const thinking = ui === 'thinking' || (ui === 'speaking' && spoken === 0);
  const line = useMemo(() => {
    if (!out || spoken === null || reduce) return null;
    const full = spokenText(out.say);
    if (spoken >= full.length) return null;
    const shown = revealed(full, spoken);
    return { shown, rest: full.slice(shown.length) };
  }, [out, spoken, reduce]);
  const busy = ui === 'thinking' || demoRunning;
  const hintText = demoRunning ? t.demoRunning : hint ? t[hint] : t[(`hint${ui[0].toUpperCase()}${ui.slice(1)}`) as 'hintIdle'];

  return (
    <div className="app" data-state={ui}>
      <a className="skip" href="#notebook">{t.skip}</a>

      <header className="bar">
        <Link className="brand" href="/" translate="no" aria-label={t.home}>
          <svg className="brand-mark" viewBox="0 0 32 32" width={28} height={28} aria-hidden="true"><circle cx="16" cy="16" r="14" fill="var(--haldi)" /><path d="M11 13.5a2 2 0 1 1 4 0M17 13.5a2 2 0 1 1 4 0M10.5 19c2.8 3.4 8.2 3.4 11 0" fill="none" stroke="var(--ink-on-haldi)" strokeWidth="2.2" strokeLinecap="round" /></svg>
          <span>Saathi</span><span className="brand-hi" lang="hi">साथी</span>
        </Link>
        <div className="bar-right">
          <ThemeToggle />
          <span className="stars" role="img" aria-label={t.stars(stars)}><span aria-hidden="true">⭐</span> <b aria-hidden="true">{stars}</b></span>
          <label className="lang">
            <span className="sr-only">{t.language}</span>
            <select name="lang" value={lang} onChange={(e) => { const l = readSavedLang(e.target.value, langs); if (l !== lang && !demo.current) { interrupt(); setUi('idle'); } setLang(l); saveLang(l); }}>
              {langs.map((code) => <option key={code} value={code} lang={LANGUAGES[code].htmlLang}>{LANGUAGES[code].label}</option>)}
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

        {/* One stable live region: screen readers (TalkBack) announce each whole line once; the
            typewriter and thinking dots on screen are hidden from them. */}
        <div className="saathi-live" lang={out ? LANGUAGES[out.lang]?.htmlLang : undefined}>
          <p className="sr-only" aria-live="polite" aria-atomic="true">{out ? out.say : t.tapMic}</p>
          <AnimatePresence mode="wait" initial={false}>
            {thinking ? (
              <motion.div key="thinking" className="thinking" aria-hidden="true"
                initial={reduce ? false : { opacity: 0, scale: 0.9, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, scale: 0.95 }} transition={{ duration: 0.2 }}>
                <span className="thinking-face">🤔</span>
                <span className="thinking-dots"><i /><i /><i /></span>
              </motion.div>
            ) : (
              <motion.p
                key={out ? `${sessionId.current}-${out.say}-${out.rate}` : 'intro'}
                className="saathi" aria-hidden="true"
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                {line === null ? (out ? out.say : t.tapMic) : (
                  <>{line.shown}<span className="type-caret" /><span className="type-rest">{line.rest}</span></>
                )}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {heard !== null && (heard || ui === 'listening') ? (
          <p className={`heard${writing ? ' writing' : ''}`}>
            <span className="sr-only">{t.youSaid}</span><span id="heardText">{heard || (ui === 'listening' ? '…' : '')}</span>
          </p>
        ) : null}

        <ChoiceCards cards={out?.show.cards ?? []} onPick={onCard} disabled={busy} label={t.choose} />

        {notice ? <p className="notice" role="status">{noticeText(t, notice)}</p> : null}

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
        {/* Not a live region: the mic button's label already tells state, and this must not talk over Saathi. */}
        <p className="hint">{hintText}</p>
        <MicButton state={demoRunning && ui === 'idle' ? 'thinking' : ui} meter={voice.meter} onPress={onMic} t={t} />
        <div className="tools">
          <button type="button" className="btn ghost" disabled={!out || busy} onClick={() => replay('repeat')}><Repeat2 size={18} aria-hidden="true" /> <span>{t.repeat}</span></button>
          <button type="button" className="btn ghost" disabled={!out || busy} onClick={() => replay('slower')}><Snail size={18} aria-hidden="true" /> <span>{t.slower}</span></button>
          <button type="button" className="btn ghost icon" aria-label={t.typeInstead} aria-pressed={typeOpen} onClick={() => { setTypeOpen((o) => !o); setTimeout(() => typed.current?.focus(), 0); }}>
            <Keyboard size={18} aria-hidden="true" />
          </button>
        </div>
        <nav className="foot-links" aria-label={t.more}>
          <button type="button" className="link" onClick={() => setDemoOpen(true)} disabled={demoRunning}>{t.demo}</button>
          <Link className="link" href="/parent">{t.parents}</Link>
          <button type="button" className="link dev-toggle" lang="en" role="switch" aria-checked={devMode} onClick={toggleDev}>
            <span className="dev-switch" aria-hidden="true" /> Dev mode
          </button>
          {devMode ? <span className="status" lang="en">{statusLine}</span> : null}
        </nav>
      </footer>
      {/* Below the dock, not inside it: the dock sticks to the bottom of the screen, and on a
          phone this notice would make it taller than the screen and cover the lesson. */}
      <div className="below-dock"><NoKeysNotice notice={noKeysNotice(caps)} onAddKeys={() => setKeysOpen(true)} /></div>

      {demoRunning ? <button type="button" className="demo-stop" onClick={stopDemo}>{t.demoStop}</button> : null}

      <AnimatePresence>
        {burst > 0 && !reduce ? (
          <motion.div key={burst} className="star-burst" aria-hidden="true"
            initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: [0, 1, 1, 0], scale: [0.4, 1.3, 1.1, 1.6] }} transition={{ duration: 1.4 }}
            onAnimationComplete={() => setBurst(0)}>⭐</motion.div>
        ) : null}
      </AnimatePresence>

      <LanguageWelcome open={welcomeOpen} langs={langs} current={lang}
        onPick={(l) => { const v = readSavedLang(l, langs); setLang(v); saveLang(v); setWelcomeOpen(false); }} />
      <DemoSheet open={demoOpen} onOpenChange={setDemoOpen} onRun={runDemo} demos={demos} t={t} />
      <ProvidersSheet open={keysOpen} onOpenChange={setKeysOpen} settings={settings} status={status} t={t}
        onSaved={(s) => { setSettings(s); voice.speaker.failed = false; voice.listener.failed = false; setNotice(null); refreshStatus(s); }} />
    </div>
  );
}
