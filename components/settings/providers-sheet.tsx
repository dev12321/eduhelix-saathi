'use client';
// "Keys & providers": bring your own key, and choose which provider each part of
// Saathi uses. Keys stay in this browser (sessionStorage unless remembered).
import { useEffect, useState } from 'react';
import { Sheet } from '@/components/ui/sheet';
import { clearSettings, EMPTY_SETTINGS, saveSettings, type ByokSettings } from '@/lib/client/keys';
import type { Status } from '@/lib/client/api';
import { providerName, type UiStrings } from '@/lib/client/i18n';
import type { Kind, ProviderId } from '@/lib/plugins/types';

const KEY_IDS: ProviderId[] = ['anthropic', 'openai', 'gemini', 'elevenlabs', 'sarvam'];
const KEY_BRAND: Record<ProviderId, string> = { anthropic: 'Anthropic (Claude)', openai: 'OpenAI', gemini: 'Google Gemini', elevenlabs: 'ElevenLabs', sarvam: 'Sarvam' };

export function ProvidersSheet({ open, onOpenChange, settings, status, onSaved, t }: {
  open: boolean; onOpenChange: (o: boolean) => void; settings: ByokSettings; status: Status | null; onSaved: (s: ByokSettings) => void; t: UiStrings;
}) {
  const p = t.providers;
  const [draft, setDraft] = useState<ByokSettings>(settings);
  useEffect(() => { if (open) setDraft(settings); }, [open, settings]);

  const setKey = (id: ProviderId, v: string) => setDraft((d) => ({ ...d, keys: { ...d.keys, [id]: v } }));
  const setChoice = (k: Kind, v: string) => setDraft((d) => ({ ...d, choice: { ...d.choice, [k]: v } }));

  const kinds: { kind: Kind; title: string; fallback: { value: string; label: string } }[] = [
    { kind: 'llm', title: p.lessons, fallback: { value: 'none', label: p.offline } },
    { kind: 'stt', title: p.listening, fallback: { value: 'browser', label: p.browser } },
    { kind: 'tts', title: p.voice, fallback: { value: 'browser', label: p.browser } },
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={p.title} description={p.intro} closeLabel={t.close}>
      <form onSubmit={(e) => { e.preventDefault(); saveSettings(draft); onSaved(draft); onOpenChange(false); }}>
        {kinds.map(({ kind, title, fallback }) => {
          const cap = status?.capabilities[kind];
          const current = draft.choice[kind] || 'auto';
          const using = cap ? p.nowUsing(cap.providers.find((x) => x.id === cap.active)?.label || providerName(cap.active, t)) : '';
          return (
            <fieldset className="fieldset" key={kind}>
              <legend>{title}{cap ? <span className="sr-only">, {using}</span> : null}</legend>
              <div className="radio-row">
                <label><input type="radio" name={`choice-${kind}`} value="auto" checked={current === 'auto'} onChange={() => setChoice(kind, 'auto')} /> {p.auto}</label>
                {(cap?.providers || []).map((x) => (
                  <label key={x.id}>
                    <input type="radio" name={`choice-${kind}`} value={x.id} checked={current === x.id} onChange={() => setChoice(kind, x.id)} />
                    <span translate="no">{x.label}</span> <span className={`badge ${x.state}`}>{p.state[x.state]}</span>
                  </label>
                ))}
                <label><input type="radio" name={`choice-${kind}`} value={fallback.value} checked={current === fallback.value} onChange={() => setChoice(kind, fallback.value)} /> {fallback.label}</label>
              </div>
              {cap ? <small className="status" aria-hidden="true">{using}</small> : null}
            </fieldset>
          );
        })}

        <fieldset className="fieldset">
          <legend>{p.yourKeys}</legend>
          {KEY_IDS.map((id) => (
            <div className="field" key={id}>
              <label htmlFor={`key-${id}`}>{p.keyLabel(KEY_BRAND[id])}</label>
              <input id={`key-${id}`} name={`key-${id}`} type="password" autoComplete="off" spellCheck={false} lang="en"
                value={draft.keys[id] || ''} onChange={(e) => setKey(id, e.target.value)} placeholder={p.paste} aria-describedby={`key-${id}-help`} />
              <small id={`key-${id}-help`}>{p.unlocks[id]}</small>
            </div>
          ))}
          <div className="field">
            <label htmlFor="voice-id">{p.voiceId}</label>
            <input id="voice-id" name="voice-id" type="text" autoComplete="off" spellCheck={false} lang="en"
              value={draft.voiceId || ''} onChange={(e) => setDraft((d) => ({ ...d, voiceId: e.target.value }))} placeholder="JBFqnCBsd6RMkjVDRZzb" aria-describedby="voice-id-help" />
            <small id="voice-id-help">{p.voiceIdHelp}</small>
          </div>
          <label className="field" style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
            <input type="checkbox" checked={draft.remember} onChange={(e) => setDraft((d) => ({ ...d, remember: e.target.checked }))} />
            <span className="lbl">{p.remember}</span>
          </label>
        </fieldset>

        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={() => { clearSettings(); setDraft({ ...EMPTY_SETTINGS }); onSaved({ ...EMPTY_SETTINGS }); }}>{p.clear}</button>
          <button type="submit" className="btn primary">{p.save}</button>
        </div>
      </form>
    </Sheet>
  );
}
