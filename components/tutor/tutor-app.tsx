'use client';
// The tutor screen: one loop of listen -> /api/turn -> speak -> listen.
// Voice in and out each use a server plugin when one is on, else the browser.
// Every piece of text comes from the selected language's locale (lib/locales).
//
// Layout for a child on a small phone: a short conversation thread in time order
// (Saathi's replies as one-sentence bubbles, the child's own words on the right),
// the picture right after it, and a short dock that holds the answer buttons, the
// mic (whose colour says whose turn it is) and three round tools. Grown-up things
// (keys, demo, reports, dark mode, dev mode, version) live in one menu.
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { BookOpen, Keyboard, KeyRound, Lock, Mic, Play, Repeat2, Snail, Users, Volume2 } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from '@/lib/client/api';
import { EMPTY_SETTINGS, loadSettings, type ByokSettings } from '@/lib/client/keys';
import { Listener, type ListenErrorKind } from '@/lib/client/listener';
import { LevelMeter } from '@/lib/client/meter';
import { Speaker } from '@/lib/client/speaker';
import { createRunGuard } from '@/lib/client/run-guard';
import { requestMicOnce } from '@/lib/client/mic-permission';
import { heardInput } from '@/lib/client/recognition';
import { ensureFont, hasSavedLang, htmlLang, loadSavedLang, pickerLangs, providerName, readSavedLang, saveLang, strings, type UiStrings } from '@/lib/client/i18n';
import { DEFAULT_LANG, LANGUAGES } from '@/lib/lang/registry';
import { getLocale } from '@/lib/locales';
import type { Card, Lang } from '@/lib/engine/types';
import type { Kind } from '@/lib/plugins/types';
import { addEntries, saathiEntries, setInterim, wordStates, type Entry } from '@/lib/client/thread';
import { playTurnChime } from '@/lib/client/chime';
import { addLearned, learnedToday, type Learned } from '@/lib/client/learned';
import { rememberSession } from '@/lib/client/my-sessions';
import { versionInfo } from '@/lib/version';
import { DemoSheet } from '@/components/demo/demo-sheet';
import { buildDemos, type Demo } from '@/components/demo/scripts';
import { ProvidersSheet } from '@/components/settings/providers-sheet';
import { Sheet } from '@/components/ui/sheet';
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
/** The letter shown on the language chip. */
const GLYPH: Record<string, string> = { hi: 'अA', 'hi-deva': 'अ', en: 'A', mr: 'म', bn: 'অ', ta: 'அ', te: 'అ', kn: 'ಅ', gu: 'અ' };
/** After this long, the thinking bubble says the network is slow. */
const SLOW_MS = 6000;
/** A word as it is spoken alone (no punctuation around it). */
const bareWord = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

export function TutorApp() {
  const reduce = useReducedMotion();
  const [ui, setUi] = useState<UiState>('idle');
  const [hint, setHint] = useState<'hintShy' | null>(null);
  const [out, setOut] = useState<api.TurnResponse | null>(null);
  const [thread, setThread] = useState<Entry[]>([]);
  const [writing, setWriting] = useState(false);
  const [lang, setLang] = useState<Lang>(DEFAULT_LANG);
  const [settings, setSettings] = useState<ByokSettings>(EMPTY_SETTINGS);
  const [status, setStatus] = useState<api.Status | null>(null);
  const [notice, setNotice] = useState<NoticeKey | null>(null);
  const [typeOpen, setTypeOpen] = useState(false);
  const [typeLabel, setTypeLabel] = useState<TypeLabelKey>('typeLabel');
  const [demoOpen, setDemoOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [learnedOpen, setLearnedOpen] = useState(false);
  const [learned, setLearned] = useState<Learned[]>([]);
  // The language picker: on a first visit before anything else, and from the language chip.
  const [pickerOpen, setPickerOpen] = useState(false);
  // Dev mode: shows which providers are actually in use (lessons, listening, voice). Remembered per browser.
  const [devMode, setDevMode] = useState(false);
  useEffect(() => { try { setDevMode(localStorage.getItem('saathi-dev-mode') === '1'); } catch { /* private mode */ } }, []);
  const toggleDev = () => setDevMode((on) => { try { localStorage.setItem('saathi-dev-mode', on ? '0' : '1'); } catch { /* ignore */ } return !on; });
  const [demoRunning, setDemoRunning] = useState(false);
  const [burst, setBurst] = useState(0);
  // The typewriter: which reply is being spoken, and how many of its characters so far (null = all).
  const [speaking, setSpeaking] = useState<{ group: string | null; spoken: number | null }>({ group: null, spoken: null });
  const [slow, setSlow] = useState(false);

  const sessionId = useRef<string | null>(null);
  const lastGroup = useRef<string | null>(null);
  const seq = useRef(0);
  const nextId = (p: string) => `${p}${++seq.current}`;
  const demo = useRef<{ cancelled: boolean; savedSession: string | null; savedOut: api.TurnResponse | null; savedThread: Entry[] } | null>(null);
  const live = useRef({ settings, lang });
  live.current = { settings, lang };
  const typed = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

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
    setPickerOpen(!hasSavedLang());
    setLearned(learnedToday());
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

  // The dock's height, so the newest bubble scrolls into view just above it.
  useEffect(() => {
    const d = dockRef.current;
    if (!d || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${d.offsetHeight}px`));
    ro.observe(d);
    return () => ro.disconnect();
  }, []);

  // Only one voice loop runs at a time: every entry point begins a new run, and an
  // older loop stops at its next await when it sees it is no longer current.
  const guard = useMemo(() => createRunGuard(), []);
  const interrupt = useCallback(() => {
    const t = guard.begin();
    setSpeaking({ group: null, spoken: null });
    voice.speaker.stop();
    voice.listener.stop();
    return t;
  }, [guard, voice]);

  /** The child's finished words, as their own bubble. */
  const addChild = useCallback((text: string) => {
    const x = text.trim();
    setThread((th) => (x ? addEntries(th, [{ id: nextId('c'), who: 'child', text: x, lang: live.current.lang }]) : addEntries(th, [])));
  }, []);

  /** Saathi's reply as bubbles (plus a star card when a topic was learned). */
  const addReply = useCallback((r: api.TurnResponse) => {
    const g = nextId('g');
    lastGroup.current = g;
    const entries = saathiEntries(r.say, r.lang, g);
    if (r.event === 'recap') entries.push({ id: `${g}-recap`, who: 'saathi', text: '', lang: r.lang, group: g, recap: { title: r.show.title, learned: r.show.learned || [] } });
    setThread((th) => addEntries(th, entries));
  }, []);

  const speak = useCallback(async (r: api.TurnResponse, t: number) => {
    if (!guard.isCurrent(t)) return;
    const group = lastGroup.current;
    setUi('speaking');
    setSpeaking({ group, spoken: 0 });
    // The voice follows the language of the line (an offline lesson may differ from the UI language).
    // Each word lights up as it is spoken.
    await voice.speaker.speak(r.say, { mood: r.mood, rate: r.rate, lang: r.lang, onProgress: (n) => { if (guard.isCurrent(t)) setSpeaking({ group, spoken: n }); } });
    if (guard.isCurrent(t)) setSpeaking({ group: null, spoken: null });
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
    if (r.sessionId) { sessionId.current = r.sessionId; if (!o.demo) rememberSession(r.sessionId); }
    setOut((prev) => (r.sessionId ? r : { ...r, show: { ...r.show, stars: prev?.show.stars ?? 0 } }));
    // "Say it again" and "slower" replay the last reply; everything else is a new one.
    const replay = payload.action === 'repeat' || payload.action === 'slower';
    if (!replay || !lastGroup.current) addReply(r);
    if (r.event === 'recap') {
      setBurst((b) => b + 1);
      if (!o.demo && r.show.learned?.length) setLearned(addLearned(r.show.title || '⭐', r.show.learned, r.lang));
    }
    if (r.providers?.llm?.state === 'rejected') onRejected('llm');
    return r;
  }, [guard, onRejected, addReply]);

  const finish = useCallback((t: number) => { if (guard.isCurrent(t)) { setUi('idle'); setSpeaking({ group: null, spoken: null }); } }, [guard]);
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
    playTurnChime(); // "your turn": a soft chime and a short buzz
    const r = await voice.listener.listen({
      onInterim: (x) => { if (guard.isCurrent(t)) setThread((th) => setInterim(th, x, live.current.lang)); },
      onShy: () => { if (guard.isCurrent(t)) setHint('hintShy'); },
      onError: (kind) => { if (guard.isCurrent(t)) onListenError(kind); },
    });
    if (!guard.isCurrent(t)) return;
    setHint(null);
    if (!r) { setUi('idle'); setThread((th) => addEntries(th, [])); return; }
    setNotice((n) => (n === 'noSpeech' ? null : n));
    addChild(r.text || '');
    // Unknown confidence (null) is sent without the field: the engine treats it as "unknown".
    const res = await send(heardInput(r), t);
    if (!res) return;
    await speak(res, t);
    if (!guard.isCurrent(t)) return;
    if (res.listen && voice.listener.mode !== 'type') return loop(t);
    setUi('idle');
  }, [guard, send, speak, voice, onListenError, addChild]);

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
      setTypeOpen(voice.listener.mode === 'type');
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
  }, [ui, voice, interrupt, send, speak, listenLoop]);

  const onCard = useCallback(async (c: Card) => {
    if (demo.current) return;
    const t = interrupt();
    addChild(c.label);
    const r = await send({ card: c.value }, t);
    if (!r) return;
    await speak(r, t);
    if (r.listen && voice.listener.mode !== 'type') return listenLoop(t);
    finish(t);
  }, [voice, interrupt, send, speak, listenLoop, finish, addChild]);

  const replay = useCallback(async (action: 'repeat' | 'slower') => {
    if (demo.current) return;
    const t = interrupt();
    const r = await send({ action }, t);
    if (!r) return;
    await speak(r, t);
    finish(t);
  }, [interrupt, send, speak, finish]);

  /** One of Saathi's bubbles said again, with its words lighting up. */
  const sayEntry = useCallback(async (e: Entry) => {
    if (demo.current || ui === 'thinking' || !e.text) return;
    const t = interrupt();
    setUi('speaking');
    const start = e.start ?? 0;
    setSpeaking({ group: e.group ?? null, spoken: start });
    await voice.speaker.speak(e.text, { lang: e.lang, mood: 'warm', onProgress: (n) => { if (guard.isCurrent(t)) setSpeaking({ group: e.group ?? null, spoken: start + n }); } });
    finish(t);
  }, [ui, interrupt, voice, guard, finish]);

  /** A tapped word, said alone and slowly. */
  const sayWord = useCallback(async (word: string, l: Lang) => {
    const w = bareWord(word);
    if (demo.current || ui === 'thinking' || !w) return;
    const t = interrupt();
    setUi('speaking');
    await voice.speaker.speak(w, { lang: l, rate: 0.75, mood: 'calm' });
    finish(t);
  }, [ui, interrupt, voice, finish]);

  const onTyped = useCallback(async (text: string) => {
    if (demo.current || !text.trim()) return;
    const t = interrupt();
    if (!sessionId.current && !(await send({ action: 'start' }, t))) return;
    addChild(text);
    // Typing is a moment, not a mode: the mic comes back after sending (unless this phone can't listen).
    if (voice.listener.mode !== 'type') setTypeOpen(false);
    const r = await send({ text, confidence: 1 }, t); // typed: Saathi is sure what was said
    if (!r) return;
    await speak(r, t);
    finish(t);
  }, [interrupt, send, speak, finish, addChild, voice]);

  /** A new language: the lesson follows (Saathi asks its last question again in it). */
  const changeLang = useCallback(async (code: string) => {
    const l = readSavedLang(code, langs);
    saveLang(l);
    if (l === live.current.lang) return;
    setLang(l);
    if (demo.current) return;
    if (!sessionId.current || !out) { interrupt(); setUi('idle'); return; }
    const t = interrupt();
    const r = await send({ action: 'switch-lang' }, t, { lang: l });
    if (!r) return;
    await speak(r, t);
    finish(t);
  }, [langs, out, interrupt, send, speak, finish]);

  /** Ends a demo and gives the child their own session (and screen) back. */
  const endDemo = useCallback((run: NonNullable<typeof demo.current>) => {
    if (demo.current !== run) return;
    demo.current = null;
    sessionId.current = run.savedSession;
    setOut(run.savedOut);
    setThread(run.savedThread);
    setDemoRunning(false);
    setWriting(false);
  }, []);

  const runDemo = useCallback(async (d: Demo) => {
    const t = interrupt();
    // The demo runs in its own session, in the language chosen now.
    const lang = live.current.lang;
    const run = { cancelled: false, savedSession: sessionId.current, savedOut: out, savedThread: thread };
    sessionId.current = null;
    demo.current = run;
    setDemoRunning(true);
    setNotice(null);
    setThread([]);
    const alive = () => guard.isCurrent(t) && !run.cancelled;
    try {
      for (const step of d.steps) {
        if (!alive()) break;
        if (!step.action) {
          const shown = step.label || step.text || '';
          setUi('listening');
          setWriting(true);
          for (let i = 1; i <= shown.length && alive(); i++) { setThread((th) => setInterim(th, shown.slice(0, i), lang)); await wait(38); }
          setWriting(false);
          addChild(shown);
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
  }, [guard, voice, interrupt, send, speak, finish, endDemo, out, thread, addChild]);

  const stopDemo = useCallback(() => {
    const run = demo.current;
    if (run) run.cancelled = true;
    guard.cancel();
    voice.speaker.stop();
    if (run) endDemo(run);
    setUi('idle');
    setSpeaking({ group: null, spoken: null });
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

  // Thinking for a while: the bubble says the network is slow.
  useEffect(() => {
    setSlow(false);
    if (ui !== 'thinking') return;
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [ui]);

  // Keep the newest moment in view above the dock: the start of Saathi's new reply,
  // or the end of the thread when the child speaks or Saathi is thinking.
  const lastEntry = thread[thread.length - 1];
  useEffect(() => {
    const behavior: ScrollBehavior = reduce ? 'auto' : 'smooth';
    if (ui === 'thinking' || lastEntry?.who === 'child') { endRef.current?.scrollIntoView({ block: 'end', behavior }); return; }
    if (lastEntry?.group) document.getElementById(`b-${lastEntry.group}-0`)?.scrollIntoView({ block: 'start', behavior });
  }, [lastEntry?.id, lastEntry?.who, lastEntry?.group, ui, reduce]);

  // The grown-ups menu closes on a tap outside it or on Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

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
  const score = out?.show.score ?? null;
  const progress = out?.show.progress ?? null;
  const name = out?.show.name ?? null;
  const busy = ui === 'thinking' || demoRunning;
  const started = thread.length > 0;
  const hintText = demoRunning ? t.demoRunning
    : typeOpen && typeLabel !== 'typeLabel' ? t[typeLabel]
    : hint ? t[hint]
    : !started && ui === 'idle' ? '' // the welcome bubble already says it
    : ui === 'thinking' ? '' // so does the thinking bubble
    : t[(`hint${ui[0].toUpperCase()}${ui.slice(1)}`) as 'hintIdle'];

  /** The topic trail: one dot per right answer, and an open dot for the next. */
  // After a recap the topic is done: the star says it, no dots.
  const recap = out?.event === 'recap';
  const trail = recap ? 0 : score ? Math.min(score.correct, 5) : progress ? progress.done : 0;
  const trailTotal = recap ? 0 : score ? Math.min(score.correct, 5) + 1 : progress ? progress.total : 0;

  // Bubbles from earlier replies are dimmed; the latest reply stays bright.
  const latestGroup = [...thread].reverse().find((e) => e.who === 'saathi' && e.group)?.group;
  const bubble = (e: Entry) => {
    if (e.recap) {
      return (
        <motion.div key={e.id} id={`b-${e.id}`} className="b-recap" initial={reduce ? false : { scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
          <span className="b-recap-star" aria-hidden="true">⭐</span>
          {e.recap.title ? <b>{e.recap.title}</b> : null}
          {e.recap.learned.length ? <ul>{e.recap.learned.map((l, i) => <li key={i}>✓ {l}</li>)}</ul> : null}
        </motion.div>
      );
    }
    const htmlL = LANGUAGES[e.lang]?.htmlLang;
    if (e.who === 'child') {
      return (
        <p key={e.id} id={`b-${e.id}`} className={`b b-child${e.interim ? ' interim' : ''}${e.interim && writing ? ' writing' : ''}`} lang={htmlL}>
          <span className="sr-only">{t.youSaid} </span>{e.text || '…'}
        </p>
      );
    }
    const on = speaking.group !== null && e.group === speaking.group;
    const words = wordStates(e.text, e.start ?? 0, on ? speaking.spoken : null);
    return (
      <div key={e.id} id={`b-${e.id}`} className={`b b-saathi${e.question ? ' question' : ''}${e.group !== latestGroup ? ' old' : ''}`} lang={htmlL}>
        <p aria-hidden="true">
          {words.map((w, i) => (
            <Fragment key={i}>
              {i ? ' ' : ''}
              <span className={`w ${w.state}`} onClick={() => void sayWord(w.word, e.lang)}>{w.word}</span>
            </Fragment>
          ))}
        </p>
        <span className="sr-only">{e.text}</span>
        <button type="button" className="say-again" aria-label={t.sayAgain} title={t.sayAgain} onClick={() => void sayEntry(e)} disabled={busy}>
          <Volume2 size={16} aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <div className="app tutor" data-state={ui}>
      <a className="skip" href="#notebook">{t.skip}</a>

      <header className="bar">
        <Link className="brand" href="/" translate="no" aria-label={t.home}>
          <svg className="brand-mark" viewBox="0 0 32 32" width={28} height={28} aria-hidden="true"><circle cx="16" cy="16" r="14" fill="var(--haldi)" /><path d="M11 13.5a2 2 0 1 1 4 0M17 13.5a2 2 0 1 1 4 0M10.5 19c2.8 3.4 8.2 3.4 11 0" fill="none" stroke="var(--ink-on-haldi)" strokeWidth="2.2" strokeLinecap="round" /></svg>
          <span className="brand-name">Saathi</span>
        </Link>
        {name ? <span className="chip-name" translate="no"><span className="av" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>{name}</span> : null}
        <span className="chip-trail" role="img" aria-label={`${t.stars(stars)}${trailTotal ? ` · ${trail}/${trailTotal}` : ''}`}>
          <span aria-hidden="true">{out?.show.emoji && out.show.emoji !== '⭐' ? out.show.emoji : '🌱'}</span>
          {trailTotal ? <span className="dots" aria-hidden="true">{Array.from({ length: Math.min(trailTotal, 6) }, (_, i) => <i key={i} className={i < trail ? 'done' : ''} />)}</span> : null}
          {stars ? <b aria-hidden="true">⭐{stars}</b> : null}
        </span>
        <span className="bar-spacer" />
        <button type="button" className="round" aria-label={t.learnedTitle} title={t.learnedTitle} onClick={() => setLearnedOpen(true)}>
          <BookOpen size={20} aria-hidden="true" />{learned.length ? <span className="badge-n" aria-hidden="true">{learned.length}</span> : null}
        </button>
        <button type="button" className="round lang-chip" aria-label={`${t.language}: ${LANGUAGES[lang].label}`} title={LANGUAGES[lang].label} onClick={() => setPickerOpen(true)} disabled={demoRunning}>
          <span lang={LANGUAGES[lang].htmlLang}>{GLYPH[lang] || 'A'}</span>
        </button>
        <div className="grown" ref={menuRef}>
          <button type="button" className="round" aria-label={t.grownUps} title={t.grownUps} aria-expanded={menuOpen} aria-controls="grown-menu" onClick={() => setMenuOpen((o) => !o)}>
            <Lock size={18} aria-hidden="true" />
          </button>
          {menuOpen ? (
            <div className="grown-menu" id="grown-menu">
              <p className="grown-title">{t.grownUps}</p>
              <button type="button" className="grown-item" onClick={() => { setMenuOpen(false); setKeysOpen(true); }}><KeyRound size={18} aria-hidden="true" /> {t.keys}</button>
              <button type="button" className="grown-item" onClick={() => { setMenuOpen(false); setDemoOpen(true); }} disabled={demoRunning}><Play size={18} aria-hidden="true" /> {t.demo}</button>
              <Link className="grown-item" href="/parent" onClick={() => setMenuOpen(false)}><Users size={18} aria-hidden="true" /> {t.parents}</Link>
              <div className="grown-row"><ThemeToggle /></div>
              <button type="button" className="grown-item dev-toggle" lang="en" role="switch" aria-checked={devMode} onClick={toggleDev}>
                <span className="dev-switch" aria-hidden="true" /> Dev mode
              </button>
              {devMode ? <p className="grown-status" lang="en">{statusLine}</p> : null}
              <p className="grown-status" lang="en">{versionInfo().label}</p>
            </div>
          ) : null}
        </div>
      </header>

      <main id="notebook" className={`notebook${out?.show.visual ? ' has-visual' : ''}`} tabIndex={-1}>
        <TopicHeader show={out?.show ?? null} t={t} />

        {/* Screen readers hear each whole reply once; the bubbles below are for the eyes. */}
        <p className="sr-only" aria-live="polite" aria-atomic="true">{out ? out.say : ''}</p>

        <div className="thread">
          {!started ? (
            <div className="b b-saathi welcome" lang={LANGUAGES[lang].htmlLang}>
              <p>{t.tapMic}</p>
              <button type="button" className="say-again" aria-label={t.sayAgain} title={t.sayAgain} onClick={() => { const r = interrupt(); setUi('speaking'); void voice.speaker.speak(t.tapMic, { lang }).then(() => finish(r)); }}>
                <Volume2 size={16} aria-hidden="true" />
              </button>
              <span className="welcome-art" aria-hidden="true">🧒 💬 <Mic size={28} /></span>
            </div>
          ) : null}
          {thread.map(bubble)}
          <AnimatePresence>
            {ui === 'thinking' ? (
              <motion.div key="thinking" className="thinking" aria-hidden="true"
                initial={reduce ? false : { opacity: 0, scale: 0.9, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0 }} transition={{ duration: 0.2 }}>
                <span className="thinking-face">🤔</span>
                <span className="thinking-word">{t.thinkingWord}</span>
                <span className="thinking-dots"><i /><i /><i /></span>
                {slow ? <span className="thinking-slow">{t.slowNet}</span> : null}
              </motion.div>
            ) : null}
          </AnimatePresence>
          <div ref={endRef} className="thread-end" />
        </div>

        <VisualExplainer visual={out?.show.visual ?? null} context={{ title: out?.show.title ?? null, explain: out?.say ?? '', lang, settings, t }} />

        {notice ? <p className="notice" role="status">{noticeText(t, notice)}</p> : null}
      </main>

      <footer className="dock" ref={dockRef}>
        {/* Answer buttons sit right above the mic, never under it. */}
        <ChoiceCards cards={out?.show.cards ?? []} onPick={onCard} disabled={busy} label={t.choose} />
        {/* Not a live region: the mic button's label already tells state, and this must not talk over Saathi. */}
        <p className="hint">{hintText}</p>
        {typeOpen ? (
          <form className="dock-type" onSubmit={(e) => { e.preventDefault(); const v = typed.current?.value || ''; if (typed.current) typed.current.value = ''; void onTyped(v); }}>
            {voice.listener.mode !== 'type' ? (
              <button type="button" className="round" aria-label={t.micStart} title={t.micStart} onClick={() => setTypeOpen(false)}><Mic size={20} aria-hidden="true" /></button>
            ) : null}
            <label htmlFor="typed" className="sr-only">{t[typeLabel]}</label>
            <input ref={typed} id="typed" name="doubt" type="text" autoComplete="off" enterKeyHint="send" />
            <button type="submit" className="btn" disabled={busy}>{t.send}</button>
          </form>
        ) : (
          <div className="dock-row">
            <div className="dock-side">
              <button type="button" className="tool" disabled={!out || busy} onClick={() => replay('repeat')} aria-label={t.repeat}>
                <span className="tool-ic"><Repeat2 size={20} aria-hidden="true" /></span><span className="tool-l" aria-hidden="true">{t.againShort}</span>
              </button>
              <button type="button" className="tool" disabled={!out || busy} onClick={() => replay('slower')} aria-label={t.slower}>
                <span className="tool-ic"><Snail size={20} aria-hidden="true" /></span><span className="tool-l" aria-hidden="true">{t.slowerShort}</span>
              </button>
            </div>
            <MicButton state={demoRunning && ui === 'idle' ? 'thinking' : ui} meter={voice.meter} onPress={onMic} t={t} />
            <div className="dock-side">
              <button type="button" className="tool" aria-label={t.typeInstead} onClick={() => { setTypeOpen(true); setTimeout(() => typed.current?.focus(), 0); }}>
                <span className="tool-ic"><Keyboard size={20} aria-hidden="true" /></span><span className="tool-l" aria-hidden="true">{t.typeShort}</span>
              </button>
            </div>
          </div>
        )}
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

      <LanguageWelcome open={pickerOpen} langs={langs} current={lang}
        onPick={(l) => { setPickerOpen(false); void changeLang(l); }} />
      <Sheet open={learnedOpen} onOpenChange={setLearnedOpen} title={t.learnedTitle} closeLabel={t.close}>
        {learned.length ? (
          <ul className="learned-list">
            {learned.map((x, i) => (
              <li key={x.at + i} lang={LANGUAGES[x.lang]?.htmlLang}>
                <b>⭐ {x.title}</b>
                <ul>{x.lines.map((l, k) => <li key={k}>✓ {l}</li>)}</ul>
                <button type="button" className="btn ghost" onClick={() => { const r = interrupt(); setUi('speaking'); void voice.speaker.speak(`${x.title}. ${x.lines.join('. ')}`, { lang: x.lang }).then(() => finish(r)); }}>
                  <Volume2 size={16} aria-hidden="true" /> {t.readOut}
                </button>
              </li>
            ))}
          </ul>
        ) : <p>{t.learnedEmpty}</p>}
      </Sheet>
      <DemoSheet open={demoOpen} onOpenChange={setDemoOpen} onRun={runDemo} demos={demos} t={t} />
      <ProvidersSheet open={keysOpen} onOpenChange={setKeysOpen} settings={settings} status={status} t={t}
        onSaved={(s) => { setSettings(s); voice.speaker.failed = false; voice.listener.failed = false; setNotice(null); refreshStatus(s); }} />
    </div>
  );
}
