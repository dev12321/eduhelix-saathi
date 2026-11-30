'use client';
// Site-wide settings for teachers: which AI talks with the children and which one
// draws the simulations, each with how carefully it thinks. Plain words, no model
// names. Saved on the server for everyone; changing them needs the teacher PIN.
// A teacher tool, written in English.
import { ArrowLeft, MessageCircle, Palette, Save } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { loadSettings, toHeaders } from '@/lib/client/keys';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { ChoiceGroup, type Choice } from '@/components/ui/choice-group';

type Role = 'chat' | 'sim';
interface Pick { model: string; effort: string }
interface View { ai: Record<Role, Pick>; choices: Record<Role, { models: Choice[]; efforts: Choice[] }>; provider: string | null; providerLabel: string | null; pinRequired: boolean }

const PIN_KEY = 'saathi-teacher-pin';
const readPin = () => { try { return sessionStorage.getItem(PIN_KEY) || ''; } catch { return ''; } };
const writePin = (p: string) => { try { sessionStorage.setItem(PIN_KEY, p); } catch { /* private mode */ } };

const ROLES: { id: Role; title: string; lede: string; icon: typeof MessageCircle }[] = [
  { id: 'chat', title: 'Talking with children', lede: 'Every reply Saathi speaks: answering doubts, asking questions, checking answers. A quick reply matters here, so a light thinking effort is usually best.', icon: MessageCircle },
  { id: 'sim', title: 'Drawing simulations', lede: 'New interactive pictures, drawn while Saathi keeps talking. Each one is saved to the library and reused, so the most careful artist is worth it.', icon: Palette },
];

export function SettingsView() {
  const [view, setView] = useState<View | null>(null);
  const [pick, setPick] = useState<Record<Role, Pick> | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  useEffect(() => { setPin(readPin()); }, []);
  useEffect(() => {
    fetch('/api/settings', { headers: toHeaders(loadSettings()), cache: 'no-store' }).then((r) => r.json())
      .then((v: View) => { setView(v); setPick(v.ai); })
      .catch(() => setMsg({ text: 'Could not load the settings. Check your connection and reload.', bad: true }));
  }, []);

  const changed = Boolean(view && pick && JSON.stringify(view.ai) !== JSON.stringify(pick));

  const save = useCallback(async () => {
    if (!pick) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...toHeaders(loadSettings()), ...(pin ? { 'x-saathi-teacher-pin': pin } : {}) },
        body: JSON.stringify({ ai: pick }),
      });
      if (r.status === 401) { setMsg({ text: 'Enter the teacher PIN at the top to save.', bad: true }); return; }
      if (!r.ok) { setMsg({ text: 'Settings not saved. Try again.', bad: true }); return; }
      const v = (await r.json()) as View;
      setView(v); setPick(v.ai);
      setMsg({ text: 'Settings saved. The next reply and the next drawing use them.' });
    } catch {
      setMsg({ text: 'Settings not saved: no connection. Try again.', bad: true });
    } finally {
      setBusy(false);
    }
  }, [pick, pin]);

  const notClaude = view && view.provider && view.provider !== 'anthropic';

  return (
    <div className="library settings">
      <header className="bar">
        <Link className="brand" href="/" translate="no" aria-label="Back to Saathi"><ArrowLeft size={20} aria-hidden="true" /> <span>Saathi</span><span className="brand-hi" lang="hi">साथी</span></Link>
        <span className="bar-right">
          <ThemeToggle />
          {view?.pinRequired ? (
            <label className="pin">
              <span>Teacher PIN</span>
              <input id="pin" type="password" inputMode="numeric" autoComplete="off" placeholder="PIN" aria-label="Teacher PIN" value={pin} onChange={(e) => { setPin(e.target.value); writePin(e.target.value); }} />
            </label>
          ) : null}
        </span>
      </header>

      <main className="settings-main">
        <h1>Settings</h1>
        <p className="lede">Choose which AI helper does each job, for every child using this Saathi. Stronger helpers give better answers and drawings, cost more, and take longer.</p>
        {notClaude ? (
          <p className="settings-note" role="note">Right now Saathi is using {view?.providerLabel}. These choices apply to Claude; {view?.providerLabel} uses its own model until a Claude key is set.</p>
        ) : null}

        {!view || !pick ? <p className="empty">{msg ? msg.text : 'Loading settings…'}</p> : ROLES.map((r) => (
          <section key={r.id} className="settings-card" aria-labelledby={`h-${r.id}`}>
            <h2 id={`h-${r.id}`}><r.icon size={20} aria-hidden="true" /> {r.title}</h2>
            <p className="lede">{r.lede}</p>
            <ChoiceGroup name={`${r.id}-model`} legend="Who does it" items={view.choices[r.id].models} value={pick[r.id].model}
              onChange={(m) => setPick((p) => p && { ...p, [r.id]: { ...p[r.id], model: m } })} disabled={busy} />
            <ChoiceGroup name={`${r.id}-effort`} legend="How carefully it thinks" items={view.choices[r.id].efforts} value={pick[r.id].effort}
              onChange={(e) => setPick((p) => p && { ...p, [r.id]: { ...p[r.id], effort: e } })} disabled={busy} />
          </section>
        ))}

        {view && pick ? (
          <div className="settings-actions">
            <button type="button" className="btn" onClick={save} disabled={busy || !changed}><Save size={18} aria-hidden="true" /> {busy ? 'Saving…' : 'Save settings'}</button>
            {changed ? <button type="button" className="btn ghost" onClick={() => setPick(view.ai)} disabled={busy}>Undo changes</button> : null}
          </div>
        ) : null}
      </main>

      <div className="lib-toast-wrap" aria-live="polite">
        {msg && view ? <p className={`lib-toast${msg.bad ? ' bad' : ''}`} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p> : null}
      </div>
    </div>
  );
}
