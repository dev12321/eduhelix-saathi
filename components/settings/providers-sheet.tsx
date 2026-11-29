'use client';
// "Keys & providers": bring your own key, and choose which provider each part of
// Saathi uses. Keys stay in this browser (sessionStorage unless remembered).
import { useEffect, useState } from 'react';
import { Sheet } from '@/components/ui/sheet';
import { clearSettings, EMPTY_SETTINGS, saveSettings, type ByokSettings } from '@/lib/client/keys';
import type { Status } from '@/lib/client/api';
import type { Kind, KeyState, ProviderId } from '@/lib/plugins/types';

const KEY_FIELDS: { id: ProviderId; label: string; unlocks: string }[] = [
  { id: 'anthropic', label: 'Anthropic (Claude) API key', unlocks: 'Lessons for any doubt' },
  { id: 'openai', label: 'OpenAI API key', unlocks: 'Lessons and listening' },
  { id: 'gemini', label: 'Google Gemini API key', unlocks: 'Lessons' },
  { id: 'elevenlabs', label: 'ElevenLabs API key', unlocks: 'Saathi’s voice and listening' },
  { id: 'sarvam', label: 'Sarvam API key', unlocks: 'Listening, tuned for Indian languages' },
];

const KINDS: { kind: Kind; title: string; fallback: { value: string; label: string } }[] = [
  { kind: 'llm', title: 'Lessons', fallback: { value: 'none', label: 'Offline lessons' } },
  { kind: 'stt', title: 'Listening', fallback: { value: 'browser', label: 'Browser' } },
  { kind: 'tts', title: 'Saathi’s voice', fallback: { value: 'browser', label: 'Browser' } },
];

const STATE_TEXT: Record<KeyState, string> = { server: 'server key', byok: 'your key', 'not-set': 'not set', rejected: 'key rejected' };

export function ProvidersSheet({ open, onOpenChange, settings, status, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; settings: ByokSettings; status: Status | null; onSaved: (s: ByokSettings) => void;
}) {
  const [draft, setDraft] = useState<ByokSettings>(settings);
  useEffect(() => { if (open) setDraft(settings); }, [open, settings]);

  const setKey = (id: ProviderId, v: string) => setDraft((d) => ({ ...d, keys: { ...d.keys, [id]: v } }));
  const setChoice = (k: Kind, v: string) => setDraft((d) => ({ ...d, choice: { ...d.choice, [k]: v } }));

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Keys & providers"
      description="Saathi works without any keys, using offline lessons and your browser’s voice. Add your own key to switch on a better provider. Keys stay in this browser and are sent only with your requests.">
      <form onSubmit={(e) => { e.preventDefault(); saveSettings(draft); onSaved(draft); onOpenChange(false); }}>
        {KINDS.map(({ kind, title, fallback }) => {
          const cap = status?.capabilities[kind];
          const current = draft.choice[kind] || 'auto';
          return (
            <fieldset className="fieldset" key={kind}>
              <legend>{title}{cap ? <span className="sr-only">, now using {cap.active}</span> : null}</legend>
              <div className="radio-row">
                <label><input type="radio" name={`choice-${kind}`} value="auto" checked={current === 'auto'} onChange={() => setChoice(kind, 'auto')} /> Auto</label>
                {(cap?.providers || []).map((p) => (
                  <label key={p.id}>
                    <input type="radio" name={`choice-${kind}`} value={p.id} checked={current === p.id} onChange={() => setChoice(kind, p.id)} />
                    {p.label} <span className={`badge ${p.state}`}>{STATE_TEXT[p.state]}</span>
                  </label>
                ))}
                <label><input type="radio" name={`choice-${kind}`} value={fallback.value} checked={current === fallback.value} onChange={() => setChoice(kind, fallback.value)} /> {fallback.label}</label>
              </div>
              {cap ? <small className="status">Now using: {cap.active === 'offline' ? 'offline lessons' : cap.active}</small> : null}
            </fieldset>
          );
        })}

        <fieldset className="fieldset">
          <legend>Your keys</legend>
          {KEY_FIELDS.map((f) => (
            <div className="field" key={f.id}>
              <label htmlFor={`key-${f.id}`}>{f.label}</label>
              <input id={`key-${f.id}`} name={`key-${f.id}`} type="password" autoComplete="off" spellCheck={false}
                value={draft.keys[f.id] || ''} onChange={(e) => setKey(f.id, e.target.value)} placeholder="Paste key…" />
              <small>{f.unlocks}</small>
            </div>
          ))}
          <div className="field">
            <label htmlFor="voice-id">ElevenLabs voice ID (optional)</label>
            <input id="voice-id" name="voice-id" type="text" autoComplete="off" spellCheck={false}
              value={draft.voiceId || ''} onChange={(e) => setDraft((d) => ({ ...d, voiceId: e.target.value }))} placeholder="e.g. JBFqnCBsd6RMkjVDRZzb…" />
            <small>Leave empty to use Saathi’s voice on this server, or a standard ElevenLabs voice.</small>
          </div>
          <label className="field" style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
            <input type="checkbox" checked={draft.remember} onChange={(e) => setDraft((d) => ({ ...d, remember: e.target.checked }))} />
            <span className="lbl">Remember on this device</span>
          </label>
        </fieldset>

        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={() => { clearSettings(); setDraft({ ...EMPTY_SETTINGS }); onSaved({ ...EMPTY_SETTINGS }); }}>Clear Keys</button>
          <button type="submit" className="btn primary">Save Keys</button>
        </div>
      </form>
    </Sheet>
  );
}
