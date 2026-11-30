'use client';
// A plain notice at the bottom of the tutor screen when Saathi runs without AI keys,
// so nobody mistakes the basic offline mode for the real experience. In English on
// purpose: it is for whoever is setting Saathi up (or judging it), not for the child.
import { Info, KeyRound, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { NoKeys } from '@/lib/client/no-keys';

const HIDE_KEY = 'saathi-no-keys-hidden';
const LIVE_DEMO = 'https://saathi.devbhushan.in';

export function NoKeysNotice({ notice, onAddKeys }: { notice: NoKeys | null; onAddKeys: () => void }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => { try { setHidden(sessionStorage.getItem(HIDE_KEY) === '1'); } catch { /* private mode */ } }, []);
  if (!notice) return null;
  if (hidden) {
    return (
      <button type="button" className="no-keys-pill" lang="en" onClick={() => { setHidden(false); try { sessionStorage.removeItem(HIDE_KEY); } catch { /* ignore */ } }}>
        <Info size={14} aria-hidden="true" /> Basic mode: no AI keys set
      </button>
    );
  }
  return (
    <aside className="no-keys" lang="en" aria-labelledby="no-keys-title">
      <div className="no-keys-body">
        <p id="no-keys-title"><Info size={18} aria-hidden="true" /> <b>You're seeing Saathi's basic offline mode: no AI keys are set.</b></p>
        <p>
          It runs a small built-in set of lessons{notice.voice ? " and your browser's own voice" : ''}, so answers are scripted and simple.
          The full Saathi adds a live AI conversation that answers follow-up questions, animated simulations drawn on demand,
          {notice.voice ? ' a natural Indian voice,' : ''} and better results in 9 Indian languages.
        </p>
        <p>
          To see it: add your keys in <code>.env</code> (see the README) and restart, or tap <b>Add keys</b> to use your own in this browser,
          or try the live demo at <a className="link" href={LIVE_DEMO} target="_blank" rel="noreferrer">saathi.devbhushan.in</a>.
        </p>
        <div className="tools left">
          <button type="button" className="btn" onClick={onAddKeys}><KeyRound size={16} aria-hidden="true" /> Add keys</button>
          <a className="btn ghost" href={LIVE_DEMO} target="_blank" rel="noreferrer">Open the live demo</a>
        </div>
      </div>
      <button type="button" className="no-keys-close" aria-label="Hide this notice" onClick={() => { setHidden(true); try { sessionStorage.setItem(HIDE_KEY, '1'); } catch { /* ignore */ } }}>
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  );
}
