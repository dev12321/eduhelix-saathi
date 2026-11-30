'use client';
// The simulation library for teachers and parents: search every simulation Saathi
// has drawn, watch it, fix its title, description and tags, improve it by telling
// the AI what to change (or by editing its HTML), and bring back an older version.
// Children always get the newest saved version. A teacher tool, written in English.
import { ArrowLeft, History, Save, Search, Sparkles, Trash2, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadSettings, toHeaders } from '@/lib/client/keys';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { buildSandboxDoc, diagramHeight } from '@/lib/client/sandbox';
import { LANGUAGES, LANG_CODES, isLang } from '@/lib/lang/registry';

interface Row { id: number; lang: string; title: string; description: string; tags: string[]; uses: number; version: number; bytes: number; score: number; updatedAt: string | null; createdAt: string }
interface Version { version: number; title: string; note: string | null; createdAt: string; bytes: number }
interface Detail { simulation: Row & { html: string; idea: string }; versions: Version[] }
interface Choice { id: string; label: string; hint: string }
interface Options { provider: string | null; providerLabel: string | null; choices: { models: Choice[]; efforts: Choice[]; defaultModel: string; defaultEffort: string } | null }
type Preview = { kind: 'current' } | { kind: 'draft'; html: string; note: string } | { kind: 'old'; version: number; html: string };

const PIN_KEY = 'saathi-teacher-pin';
const readPin = () => { try { return sessionStorage.getItem(PIN_KEY) || ''; } catch { return ''; } };
const writePin = (p: string) => { try { sessionStorage.setItem(PIN_KEY, p); } catch { /* private mode */ } };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const langName = (code: string) => (isLang(code) ? LANGUAGES[code].englishName : code);

export function LibraryView() {
  const [q, setQ] = useState('');
  const [lang, setLang] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [pinRequired, setPinRequired] = useState(false);
  const [pin, setPin] = useState('');
  const [sel, setSel] = useState<number | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [preview, setPreview] = useState<Preview>({ kind: 'current' });
  const [form, setForm] = useState({ title: '', description: '', tags: '' });
  const [instruction, setInstruction] = useState('');
  const [options, setOptions] = useState<Options | null>(null);
  const [modelPick, setModelPick] = useState('');
  const [effortPick, setEffortPick] = useState('');
  const [htmlText, setHtmlText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const stopPoll = useRef(false);

  useEffect(() => { setPin(readPin()); }, []);

  const headers = useCallback((): Record<string, string> => {
    const s = loadSettings();
    return { 'content-type': 'application/json', ...toHeaders(s), ...(pin ? { 'x-saathi-teacher-pin': pin } : {}) };
  }, [pin]);

  // Which AI would redraw (server key or the teacher's own key) and what it offers.
  useEffect(() => {
    const load = () => fetch('/api/simulations/options', { headers: toHeaders(loadSettings()), cache: 'no-store' }).then((r) => r.json())
      .then((o: Options) => {
        setOptions(o);
        setModelPick((m) => (o.choices?.models.some((x) => x.id === m) ? m : o.choices?.defaultModel ?? ''));
        setEffortPick((e) => (o.choices?.efforts.some((x) => x.id === e) ? e : o.choices?.defaultEffort ?? ''));
      }).catch(() => setOptions(null));
    load();
    window.addEventListener('focus', load);
    window.addEventListener('storage', load);
    return () => { window.removeEventListener('focus', load); window.removeEventListener('storage', load); };
  }, []);

  // Search as the teacher types.
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (q.trim()) p.set('q', q.trim());
      if (lang) p.set('lang', lang);
      fetch(`/api/simulations?${p}`, { cache: 'no-store' }).then((r) => r.json())
        .then((d: { simulations: Row[]; pinRequired: boolean }) => { setRows(d.simulations); setPinRequired(d.pinRequired); })
        .catch(() => setRows([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, lang, detail?.simulation.version]);

  const open = useCallback(async (id: number) => {
    stopPoll.current = true;
    setSel(id); setMsg(null); setPreview({ kind: 'current' }); setInstruction(''); setConfirmDelete(false);
    const d = (await (await fetch(`/api/simulations/${id}`, { cache: 'no-store' })).json()) as Detail;
    setDetail(d);
    setForm({ title: d.simulation.title, description: d.simulation.description, tags: d.simulation.tags.join(', ') });
    setHtmlText(d.simulation.html);
  }, []);

  useEffect(() => { if (rows?.length && sel === null) open(rows[0].id); }, [rows, sel, open]);

  const fail = async (r: Response, what: string) => {
    if (r.status === 401) return setMsg({ text: pin ? 'That teacher PIN is not right. It is the TEACHER_PIN value set on the server.' : 'That needs the teacher PIN. Type it in the PIN box and try again.', bad: true });
    let reason = '';
    try { const b = await r.json(); reason = b.message || b.error || ''; } catch { /* no body */ }
    setMsg({ text: `${what} didn't work${reason ? `: ${reason}` : ''}.`, bad: true });
  };

  const save = async (patch: Record<string, unknown>, done: string) => {
    if (!detail) return;
    setBusy('save');
    const r = await fetch(`/api/simulations/${detail.simulation.id}`, { method: 'PATCH', headers: headers(), body: JSON.stringify(patch) });
    setBusy(null);
    if (!r.ok) return fail(r, 'Saving');
    const d = (await r.json()) as Detail;
    setDetail(d); setHtmlText(d.simulation.html); setPreview({ kind: 'current' });
    setMsg({ text: `${done} Children now see version ${d.simulation.version}.` });
  };

  const improve = async () => {
    if (!detail || !instruction.trim()) return;
    setBusy('improve'); setMsg({ text: 'Saathi is redrawing it. This can take a minute or two.' });
    stopPoll.current = false;
    const id = detail.simulation.id;
    let r = await fetch(`/api/simulations/${id}/improve`, { method: 'POST', headers: headers(), body: JSON.stringify({ instruction, ...(options?.choices ? { model: modelPick, effort: effortPick } : {}) }) });
    const until = Date.now() + 420_000;
    while (r.status === 202 && Date.now() < until && !stopPoll.current) {
      const { job } = (await r.json()) as { job: string };
      await new Promise((ok) => setTimeout(ok, 3000));
      r = await fetch(`/api/simulations/${id}/improve?job=${job}`, { cache: 'no-store' });
    }
    setBusy(null);
    if (stopPoll.current) return;
    if (!r.ok || r.status === 202) return fail(r, 'Improving');
    const { html } = (await r.json()) as { html: string };
    setPreview({ kind: 'draft', html, note: `AI: ${instruction.trim().slice(0, 150)}` });
    setMsg({ text: 'Here is the draft. Save it to show it to children, or discard it.' });
  };

  const restore = async (version: number) => {
    if (!detail) return;
    setBusy('restore');
    const r = await fetch(`/api/simulations/${detail.simulation.id}/revert`, { method: 'POST', headers: headers(), body: JSON.stringify({ version }) });
    setBusy(null);
    if (!r.ok) return fail(r, 'Restoring');
    const d = (await r.json()) as Detail;
    setDetail(d); setHtmlText(d.simulation.html); setPreview({ kind: 'current' });
    setMsg({ text: `Version ${version} is back, saved as version ${d.simulation.version}.` });
  };

  const remove = async () => {
    if (!detail) return;
    setBusy('delete');
    const { id, title } = detail.simulation;
    const r = await fetch(`/api/simulations/${id}`, { method: 'DELETE', headers: headers() });
    setBusy(null);
    if (!r.ok) return fail(r, 'Deleting'); // the confirm box stays open to try again
    setConfirmDelete(false);
    const rest = (rows || []).filter((x) => x.id !== id);
    setRows(rest);
    setDetail(null);
    if (rest.length) await open(rest[0].id); else setSel(null);
    setMsg({ text: `Deleted "${title}". If a child asks about it again, Saathi draws a new one.` });
  };

  const viewOld = async (version: number) => {
    if (!detail) return;
    const d = (await (await fetch(`/api/simulations/${detail.simulation.id}?version=${version}`, { cache: 'no-store' })).json()) as { html: string };
    setPreview({ kind: 'old', version, html: d.html });
  };

  const shownHtml = preview.kind === 'current' ? detail?.simulation.html ?? '' : preview.html;
  const s = detail?.simulation;

  return (
    <div className="app" style={{ gridTemplateRows: 'auto 1fr' }}>
      <header className="bar">
        <Link className="brand" href="/parent" translate="no" aria-label="Back to the parents and teachers page"><ArrowLeft size={20} aria-hidden="true" /> <span>Saathi</span><span className="brand-hi" lang="hi">साथी</span></Link>
        <span className="bar-right">
          <ThemeToggle />
          {pinRequired ? (
            <label className="pin">
              <span>Teacher PIN</span>
              <input id="pin" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => { setPin(e.target.value); writePin(e.target.value); }} />
            </label>
          ) : <span className="status">Simulation library</span>}
        </span>
      </header>
      <main className="library">
        <div className="lib-head">
          <h1>Simulation library</h1>
          <p className="lede">Every simulation Saathi has drawn for a child. Search by topic, check it, and improve it. Children always see the newest saved version.</p>
          <div className="lib-search">
            <label className="search-box">
              <Search size={18} aria-hidden="true" />
              <span className="sr-only">Search simulations</span>
              <input id="lib-q" type="search" placeholder="Search, e.g. how plants make food" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <label className="sr-only" htmlFor="lib-lang">Language</label>
            <select id="lib-lang" className="lang-select" value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="">All languages</option>
              {LANG_CODES.map((c) => <option key={c} value={c}>{LANGUAGES[c].englishName}</option>)}
            </select>
          </div>
        </div>

        <div className="lib-grid">
          <section aria-label="Simulations" className="lib-list">
            {rows === null ? <p role="status">Loading…</p> : null}
            {rows && !rows.length ? <p className="status">{q ? 'No simulation matches that yet. When a child asks about it, Saathi draws one and it appears here.' : 'No simulations yet. They appear here as children ask about science topics.'}</p> : null}
            <ul>
              {rows?.map((r) => (
                <li key={r.id}>
                  <button type="button" className="lib-item" aria-pressed={r.id === sel} onClick={() => open(r.id)}>
                    <b>{r.title}</b>
                    <span className="lib-desc">{r.description || 'No description yet'}</span>
                    <span className="lib-meta">
                      <span>{langName(r.lang)}</span><span>v{r.version}</span><span>{r.uses} {r.uses === 1 ? 'view' : 'views'}</span>
                      {q && r.score ? <span>match {Math.round(r.score * 100)}%</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {s ? (
            <section aria-labelledby="sim-title" className="lib-detail">
              <h2 id="sim-title">{s.title} <small className="status">#{s.id} · {langName(s.lang)} · version {s.version}</small></h2>
              <div className={`lib-stage${preview.kind !== 'current' ? ' is-draft' : ''}`}>
                <p className="stage-label">
                  {preview.kind === 'current' ? 'What children see now' : preview.kind === 'draft' ? 'Draft (not saved yet)' : `Version ${preview.version} (old)`}
                </p>
                <SimFrame html={shownHtml} lang={s.lang} title={s.title} />
                {preview.kind === 'draft' ? (
                  <div className="tools left">
                    <button type="button" className="btn primary" disabled={busy !== null} onClick={() => save({ html: preview.html, note: preview.note }, 'Saved.')}><Save size={18} aria-hidden="true" /> Save as new version</button>
                    <button type="button" className="btn ghost" onClick={() => setPreview({ kind: 'current' })}><Trash2 size={18} aria-hidden="true" /> Discard draft</button>
                  </div>
                ) : null}
                {preview.kind === 'old' ? (
                  <div className="tools left">
                    <button type="button" className="btn" disabled={busy !== null} onClick={() => restore(preview.version)}><Undo2 size={18} aria-hidden="true" /> Restore this version</button>
                    <button type="button" className="btn ghost" onClick={() => setPreview({ kind: 'current' })}>Back to current</button>
                  </div>
                ) : null}
              </div>

              <h3>Improve with AI</h3>
              <form className="lib-form" onSubmit={(e) => { e.preventDefault(); improve(); }}>
                <label htmlFor="instr">What should change?</label>
                <textarea id="instr" rows={2} placeholder="e.g. make the sun bigger and label the roots in Hindi" value={instruction} onChange={(e) => setInstruction(e.target.value)} />
                {options?.choices ? (
                  <>
                    <ChoiceGroup name="model" legend="Who redraws it" items={options.choices.models} value={modelPick} onChange={setModelPick} />
                    <ChoiceGroup name="effort" legend="How carefully" items={options.choices.efforts} value={effortPick} onChange={setEffortPick} />
                  </>
                ) : (
                  <p className="status choice-note">
                    {options?.provider
                      ? `Redrawn by ${options.providerLabel}, with the same settings children's lessons use.`
                      : 'Improving needs an AI key. Add one in Saathi\'s settings (the key icon on the main page).'}
                  </p>
                )}
                <div className="tools left">
                  <button type="submit" className="btn primary" disabled={busy !== null || !instruction.trim() || !options?.provider}><Sparkles size={18} aria-hidden="true" /> {busy === 'improve' ? 'Redrawing…' : 'Make a draft'}</button>
                  {busy === 'improve' ? <button type="button" className="btn ghost" onClick={() => { stopPoll.current = true; setBusy(null); setMsg(null); }}>Stop</button> : null}
                </div>
              </form>

              <h3>Details children's searches use</h3>
              <form className="lib-form" onSubmit={(e) => { e.preventDefault(); save({ title: form.title, description: form.description, tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean) }, 'Details saved.'); }}>
                <label htmlFor="f-title">Title</label>
                <input id="f-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                <label htmlFor="f-desc">Description (English)</label>
                <textarea id="f-desc" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                <label htmlFor="f-tags">Tags, separated by commas</label>
                <input id="f-tags" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
                <div className="tools left"><button type="submit" className="btn" disabled={busy !== null}><Save size={18} aria-hidden="true" /> Save details</button></div>
              </form>

              <details className="lib-code">
                <summary>Edit the HTML yourself</summary>
                <form className="lib-form" onSubmit={(e) => { e.preventDefault(); save({ html: htmlText, note: 'HTML edited by hand' }, 'HTML saved.'); }}>
                  <label htmlFor="f-html">An &lt;svg&gt; or &lt;div&gt; snippet with at most one script and one style. No links or network calls.</label>
                  <textarea id="f-html" rows={12} spellCheck={false} value={htmlText} onChange={(e) => setHtmlText(e.target.value)} />
                  <div className="tools left">
                    <button type="button" className="btn ghost" onClick={() => setPreview({ kind: 'draft', html: htmlText, note: 'HTML edited by hand' })}>Preview</button>
                    <button type="submit" className="btn" disabled={busy !== null}><Save size={18} aria-hidden="true" /> Save HTML</button>
                  </div>
                </form>
              </details>

              <h3><History size={18} aria-hidden="true" /> Versions</h3>
              <ol className="versions">
                {detail?.versions.map((v) => (
                  <li key={v.version}>
                    <span><b>v{v.version}</b> {v.note || ''} <small className="status">{when(v.createdAt)} · {(v.bytes / 1024).toFixed(1)} KB</small></span>
                    {v.version === s.version ? <span className="badge">current</span> : <button type="button" className="link" onClick={() => viewOld(v.version)}>View</button>}
                  </li>
                ))}
              </ol>

              <h3><Trash2 size={18} aria-hidden="true" /> Delete</h3>
              {confirmDelete ? (
                <div className="danger-zone" role="group" aria-label="Confirm delete">
                  <p>Delete "{s.title}" and all {detail?.versions.length ?? 1} versions for good? This can't be undone.</p>
                  {pinRequired ? (
                    <label className="pin">
                      <span>Teacher PIN</span>
                      <input id="pin-delete" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => { setPin(e.target.value); writePin(e.target.value); }} />
                    </label>
                  ) : null}
                  <div className="tools left">
                    <button type="button" className="btn danger" disabled={busy !== null} onClick={remove}><Trash2 size={18} aria-hidden="true" /> {busy === 'delete' ? 'Deleting…' : 'Yes, delete it'}</button>
                    <button type="button" className="btn ghost" onClick={() => setConfirmDelete(false)}>Keep it</button>
                  </div>
                </div>
              ) : (
                <div className="tools left"><button type="button" className="btn ghost danger-text" disabled={busy !== null} onClick={() => setConfirmDelete(true)}><Trash2 size={18} aria-hidden="true" /> Delete this simulation</button></div>
              )}
            </section>
          ) : null}
        </div>
      </main>
      <div className="lib-toast-wrap" aria-live="polite">
        {msg ? (
          <p className={`lib-toast${msg.bad ? ' bad' : ''}`} role={msg.bad ? 'alert' : 'status'}>
            <span>{msg.text}</span>
            <button type="button" className="link" onClick={() => setMsg(null)}>Close</button>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function SimFrame({ html, lang, title }: { html: string; lang: string; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const doc = useMemo(() => {
    if (!html || typeof window === 'undefined') return '';
    const css = getComputedStyle(document.documentElement);
    return buildSandboxDoc(html, {
      ink: css.getPropertyValue('--ink').trim() || '#1F3C88',
      paper: css.getPropertyValue('--card').trim() || '#fff',
      accent: css.getPropertyValue('--haldi').trim() || '#F2A516',
      font: isLang(lang) ? LANGUAGES[lang].font : undefined,
    });
  }, [html, lang]);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const h = diagramHeight(e.data);
      if (h) setHeight(h);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  if (!doc) return null;
  return <iframe ref={frame} className="visual-frame lib-frame" title={`Simulation: ${title}`} sandbox="allow-scripts" srcDoc={doc} referrerPolicy="no-referrer" style={height ? { height } : undefined} />;
}

function ChoiceGroup({ name, legend, items, value, onChange }: { name: string; legend: string; items: Choice[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="choice-group">
      <legend>{legend}</legend>
      <div className="choice-row">
        {items.map((c) => (
          <label key={c.id} className="choice-card" data-on={c.id === value}>
            <input type="radio" name={name} value={c.id} checked={c.id === value} onChange={() => onChange(c.id)} />
            <b>{c.label}</b>
            <span>{c.hint}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
