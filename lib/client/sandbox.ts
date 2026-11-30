// Wraps an AI-drawn diagram in a document for a sandboxed iframe
// (sandbox="allow-scripts", no same-origin). The CSP blocks every network
// request, so the diagram can only draw and react to taps. A small script
// reports the content height to the parent so the frame fits the drawing.
export const DIAGRAM_HEIGHT_MSG = 'saathi-diagram-height';
export const DIAGRAM_MIN_H = 160;
export const DIAGRAM_MAX_H = 1400;

const REPORTER = `<script>(function(){var last=0;function send(){var h=Math.ceil(Math.max(document.documentElement.scrollHeight,document.body?document.body.scrollHeight:0));if(h&&Math.abs(h-last)>2){last=h;parent.postMessage({type:${JSON.stringify(DIAGRAM_HEIGHT_MSG)},height:h},'*');}}addEventListener('load',send);if(typeof ResizeObserver!=='undefined'){new ResizeObserver(send).observe(document.documentElement);}setTimeout(send,50);setTimeout(send,600);})();</script>`;

/**
 * Simulations are always shown on light paper, in dark mode too: the AI draws them with
 * fixed light colours (white fills, dark labels), which would vanish on a dark page.
 */
export const SIM_THEME = { ink: '#1F3C88', paper: '#FFFFFF', accent: '#F2A516' } as const;

export function buildSandboxDoc(snippet: string, theme: { ink: string; paper: string; accent: string; font?: string } = SIM_THEME): string {
  const safe = (c: string) => (/^[#a-zA-Z0-9(),.\s%-]{1,40}$/.test(c) ? c : '#000');
  const font = theme.font && /^[\w\s",-]{1,80}$/.test(theme.font) ? theme.font : '"Baloo 2"';
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; media-src 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { --ink: ${safe(theme.ink)}; --paper: ${safe(theme.paper)}; --accent: ${safe(theme.accent)}; color-scheme: light; }
html, body { margin: 0; background: var(--paper); color: var(--ink); font: 16px/1.6 ${font}, system-ui, sans-serif; }
body { padding: 8px; }
svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }
input[type=range] { width: 100%; accent-color: var(--accent); }
button { font: inherit; min-height: 40px; border: 2px solid var(--ink); border-radius: 10px; background: var(--paper); color: var(--ink); padding: 4px 12px; }
</style></head><body>${snippet}${REPORTER}</body></html>`;
}

/** A height message from the diagram frame, validated and clamped; null if it isn't one. */
export function diagramHeight(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { type?: unknown; height?: unknown };
  if (d.type !== DIAGRAM_HEIGHT_MSG || typeof d.height !== 'number' || !Number.isFinite(d.height) || d.height <= 0) return null;
  return Math.round(Math.min(DIAGRAM_MAX_H, Math.max(DIAGRAM_MIN_H, d.height)));
}
