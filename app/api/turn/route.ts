import crypto from 'node:crypto';
import { newSession, turn, setLanguage } from '@/lib/engine/tutor';
import { getSession, putSession } from '@/lib/engine/store';
import type { TurnAction, TurnDeps } from '@/lib/engine/types';
import { DEFAULT_LANG, isLang } from '@/lib/lang/registry';
import { resolve } from '@/lib/plugins/registry';
import { json, runPlugin } from '@/lib/server/run-plugin';
import { rateLimited } from '@/lib/server/rate-limit';
import { has, prefetchKey, remember, take } from '@/lib/server/prefetch';
import { visualJob } from '@/lib/server/visual-jobs';
import { applyLiveReply, livePrompt, type LiveInput } from '@/lib/engine/live';
import type { Session, TurnOutput } from '@/lib/engine/types';
import { nearDuplicate, searchSimulations } from '@/lib/server/simulations';
import { warmEmbedder } from '@/lib/server/embed';
import { translateLines, translateLiveReply, translatesVia } from '@/lib/server/translate';
import { getLocale } from '@/lib/locales';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACTIONS: TurnAction[] = ['start', 'repeat', 'slower', 'silence', 'new-doubt', 'switch-lang'];

warmEmbedder(); // load the library's search model before the first child asks

/** Library matches below this are not offered to the AI (they only tempt a wrong reuse). */
const OFFER_SCORE = 0.3;

/** One live AI turn. Null when the AI gave no reply (the caller falls back to the offline tutor). */
async function liveTurn(headers: Headers, s: Session, input: LiveInput): Promise<{ out: TurnOutput; llm: { id: string | null; state: string | null } } | null> {
  // Tamil, Telugu, Kannada, Bengali, Marathi, Gujarati: the tutor writes English and
  // Sarvam translates; simulations are drawn once in English and shared by all of them.
  const via = translatesVia(s.lang, headers);
  const simLang = via ? 'en' : s.lang;
  const topic = s.live ? ` ${s.live.titleEn || s.live.title}` : '';
  const hits = await searchSimulations({ query: input.text + topic, lang: simLang, limit: 5 })
    .then((h) => h.filter((x) => x.score >= OFFER_SCORE))
    .catch((err) => { console.warn('[library] search failed:', (err as Error).message); return []; });
  const p = livePrompt(s, input, hits, { viaEnglish: Boolean(via), simLang });
  const run = await runPlugin('llm', headers, (pl, ctx) => pl.complete(p.system, p.user, ctx, { json: true, task: 'live' }), { lang: s.lang });
  if (!run.value) return null;
  let reply = run.value;
  let english: string | undefined;
  if (via) {
    const t = await translateLiveReply(reply, via, s.name);
    if (t) { reply = t.text; english = t.english; } // else the child sees the English reply
  }
  const { out, sim } = applyLiveReply(s, reply, input, hits, { simLang, english });
  if (sim) {
    // Already in the library under other words: show that one, nothing to draw.
    const dup = await nearDuplicate({ lang: simLang, ...sim }).catch(() => null);
    const caption = s.visualNow?.kind === 'custom' ? s.visualNow.caption : undefined;
    if (dup) {
      s.visualNow = { kind: 'custom', idea: dup.description || dup.title, simId: dup.id, ...(caption ? { caption } : {}) };
      out.show.visual = s.visualNow;
    } else {
      visualJob(headers, sim.idea, { title: sim.title, explain: (english || out.say).slice(0, 600), description: sim.description, tags: sim.tags }, simLang as typeof s.lang);
    }
  }
  return { out, llm: { id: run.provider, state: run.state } };
}

/** A blank screen state for a session that has shown nothing yet. */
function emptyOutput(s: Session): TurnOutput {
  return {
    say: '', lang: s.lang, mood: 'calm', state: 'ask', listen: false, rate: 1, event: null,
    show: { title: null, titleHi: null, subtitle: null, emoji: null, subject: null, cards: [], stars: s.stars, progress: null, heard: null, name: s.name, visual: (s.visualNow as TurnOutput['show']['visual']) ?? null },
  };
}

export async function POST(req: Request) {
  const limited = rateLimited('turn', req);
  if (limited) return limited;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
    if (!body || typeof body !== 'object') throw new Error();
  } catch {
    return json({ error: 'invalid-json' }, 400);
  }

  // An unknown language code is ignored (the session keeps its language), never mapped to another language.
  const lang = isLang(body.lang) ? body.lang : null;
  let s = typeof body.sessionId === 'string' ? getSession(body.sessionId) : undefined;
  if (!s) s = newSession({ id: crypto.randomUUID(), lang: lang ?? DEFAULT_LANG, demo: body.demo === true });
  if (lang) setLanguage(s, lang); // keeps an ongoing lesson, rebuilt in the new language
  const sid = s.id;

  let llm: { id: string | null; state: string | null; reason?: string } | null = null;
  const r = resolve('llm', req.headers, process.env, s.lang);

  // Live AI mode: with an AI tutor, every spoken, typed or tapped reply is a live
  // conversation turn. Commands (start, repeat, slower, silence) stay instant.
  const action = ACTIONS.includes(body.action as TurnAction) ? (body.action as TurnAction) : null;
  const liveOn = Boolean(r.plugin) && process.env.SAATHI_LIVE !== 'off';
  // Opening Saathi with an AI tutor: the AI greets the child in the chosen language
  // (no fixed, stored line; those are only for the offline tutor and demos).
  if (liveOn && action === 'start' && body.demo !== true) {
    s.chat = []; s.live = null; s.visualNow = null; s.state = 'name';
    const live = await liveTurn(req.headers, s, { text: '', opening: true });
    if (live) {
      putSession(s);
      return json({ sessionId: s.id, ...live.out, providers: { llm: live.llm } });
    }
  }
  // The child changed the language mid-lesson: the tutor asks its last question again in it.
  if (liveOn && action === 'switch-lang' && s.chat?.length && body.demo !== true) {
    const live = await liveTurn(req.headers, s, { text: '', relang: true });
    if (live) {
      putSession(s);
      return json({ sessionId: s.id, ...live.out, providers: { llm: live.llm } });
    }
  }
  const rawCard = typeof body.card === 'string' ? body.card.slice(0, 64) : null;
  const said = typeof body.text === 'string' ? body.text.slice(0, 500).trim() : '';
  const liveText = rawCard?.startsWith('say:') ? rawCard.slice(4) : rawCard ? '' : said;
  if (liveOn && !action && liveText) {
    const confidence = rawCard ? 1 : typeof body.confidence === 'number' ? body.confidence : undefined;
    const input = { text: liveText, confidence, tapped: Boolean(rawCard) };
    // One retry: a slow or broken reply is usually fine the second time.
    const live = (await liveTurn(req.headers, s, input)) ?? (await liveTurn(req.headers, s, input));
    if (live) {
      putSession(s);
      return json({ sessionId: s.id, ...live.out, providers: { llm: live.llm } });
    }
    // The AI did not answer twice (outage, timeout). No scripted lesson takes over: the
    // conversation stays the AI's, and the child is asked to try again in a moment.
    const say = getLocale(s.lang).msg.network;
    const out: TurnOutput = { ...(s.last ?? emptyOutput(s)), say, mood: 'calm', listen: false, rate: 1, event: null, lang: s.lang };
    out.show = { ...out.show, cards: [], heard: liveText };
    s.last = out;
    putSession(s);
    return json({ sessionId: s.id, ...out, providers: { llm: { id: r.plugin?.id ?? null, state: 'failed' } } });
  }

  // Only a known-rejected key: no AI this turn, but tell the UI.
  if (!r.plugin && r.rejected.length) llm = { id: r.rejected[0], state: 'rejected' };
  const deps: TurnDeps = r.plugin
    ? {
        makeLesson: async (doubt, l, opts) => {
          // A picked AI option: use the lesson already written in the background.
          const pending = opts?.chosen ? take(prefetchKey(sid, l, doubt)) : undefined;
          if (pending) {
            const ready = await pending;
            if (ready && !('kind' in ready && ready.kind === 'clarify')) return ready;
          }
          const run = await runPlugin('llm', req.headers, (p, ctx) => p.makeLesson(doubt, l, ctx, opts), { lang: l });
          llm = { id: run.provider, state: run.state, ...(run.error && run.error !== 'auth' && !run.value ? { reason: run.error } : {}) };
          return run.value;
        },
      }
    : {};

  const out = await turn(s, {
    text: typeof body.text === 'string' ? body.text.slice(0, 500) : '',
    // null (the recogniser gave no score) is passed on as "unknown" (undefined).
    confidence: typeof body.confidence === 'number' ? body.confidence : undefined,
    card: typeof body.card === 'string' ? body.card.slice(0, 64) : null,
    // Without the live tutor, a language switch just says the last line again (rebuilt in the new language).
    action: action === 'switch-lang' ? 'repeat' : action,
  }, deps);
  putSession(s);
  // AI options on screen: start writing each option's lesson now (not awaited).
  if (r.plugin) {
    for (const card of out.show.cards) {
      if (!card.value.startsWith('ai:')) continue;
      const title = card.value.slice(3);
      const key = prefetchKey(sid, s.lang, title);
      if (has(key)) continue;
      const lang = s.lang;
      remember(key, runPlugin('llm', req.headers, (p, ctx) => p.makeLesson(title, lang, ctx, { confidence: 1, chosen: true }), { lang }).then((x) => x.value));
    }
  }
  // A lesson with an AI simulation: start drawing it now, while Saathi talks.
  const v = out.show.visual;
  if (r.plugin && v && v.kind === 'custom') visualJob(req.headers, v.idea, { title: out.show.title ?? '', explain: out.say.slice(0, 600) }, translatesVia(s.lang, req.headers) ? 'en' : s.lang); // translated languages share English drawings
  // Scripted lines (greeting, "are you there?") in translated languages: Sarvam's
  // translation of the English line, when the tutor is live.
  const via = r.plugin && (action === 'start' || action === 'silence') ? translatesVia(s.lang, req.headers) : null;
  if (via) {
    const en = getLocale('en').msg;
    const t = await translateLines([action === 'start' ? en.greet : en.silence], via.target, via.key, via.lang);
    if (t?.[0]) { out.say = t[0]; if (s.last) s.last.say = t[0]; putSession(s); }
  }
  if (liveOn && action === 'start') { s.chat = [{ who: 'saathi', text: via ? getLocale('en').msg.greet : out.say }]; putSession(s); }
  return json({ sessionId: s.id, ...out, ...(llm ? { providers: { llm } } : {}) });
}
