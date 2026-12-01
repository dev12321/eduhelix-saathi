'use client';
// The first thing a new visitor sees: pick the language Saathi talks in, before
// anything else. Every name is written in its own script (and font), with the
// English name under it, so a child or parent finds theirs at a glance. Shown
// once per device; the header picker changes it later.
import * as Dialog from '@radix-ui/react-dialog';
import { useEffect } from 'react';
import { ensureFont } from '@/lib/client/i18n';
import { LANGUAGES, type LangCode } from '@/lib/lang/registry';

/** A greeting per language, so each button also says hello in its language. */
const HELLO: Partial<Record<LangCode, string>> = {
  hi: 'Namaste!', 'hi-deva': 'नमस्ते!', en: 'Hello!', mr: 'नमस्कार!', bn: 'নমস্কার!',
  ta: 'வணக்கம்!', te: 'నమస్కారం!', kn: 'ನಮಸ್ಕಾರ!', gu: 'નમસ્તે!',
};

export function LanguageWelcome({ open, langs, current, onPick }: { open: boolean; langs: LangCode[]; current: LangCode; onPick: (l: LangCode) => void }) {
  // Load every script's font while the picker is open, so each name shows in its own letters.
  useEffect(() => { if (open) langs.forEach(ensureFont); }, [open, langs]);
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) onPick(current); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content lang-welcome" onPointerDownOutside={(e) => e.preventDefault()} lang="en">
          <div className="lang-welcome-head">
            <svg viewBox="0 0 32 32" width={44} height={44} aria-hidden="true"><circle cx="16" cy="16" r="14" fill="var(--haldi)" /><path d="M11 13.5a2 2 0 1 1 4 0M17 13.5a2 2 0 1 1 4 0M10.5 19c2.8 3.4 8.2 3.4 11 0" fill="none" stroke="var(--ink-on-haldi)" strokeWidth="2.2" strokeLinecap="round" /></svg>
            <div>
              <Dialog.Title>Which language should Saathi speak?</Dialog.Title>
              <Dialog.Description><span lang="hi">Saathi kis bhasha mein baat kare?</span> You can change it any time from the top of the page.</Dialog.Description>
            </div>
          </div>
          <div className="lang-grid" role="group" aria-label="Languages">
            {langs.map((code) => {
              const L = LANGUAGES[code];
              return (
                <button key={code} type="button" className="lang-tile" data-on={code === current} onClick={() => onPick(code)}
                  lang={L.htmlLang} style={{ fontFamily: `${L.font}, "Baloo 2", system-ui, sans-serif` }}>
                  <span className="lang-hello">{HELLO[code] ?? ''}</span>
                  <b>{L.label}</b>
                  {L.englishName !== L.label ? <span className="lang-en" lang="en">{L.englishName}</span> : null}
                </button>
              );
            })}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
