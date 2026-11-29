// Wraps an AI-drawn diagram in a document for a sandboxed iframe
// (sandbox="allow-scripts", no same-origin). The CSP blocks every network
// request, so the diagram can only draw and react to taps.
export function buildSandboxDoc(snippet: string, theme: { ink: string; paper: string; accent: string }): string {
  const safe = (c: string) => (/^[#a-zA-Z0-9(),.\s%-]{1,40}$/.test(c) ? c : '#000');
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; media-src 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { --ink: ${safe(theme.ink)}; --paper: ${safe(theme.paper)}; --accent: ${safe(theme.accent)}; color-scheme: light dark; }
html, body { margin: 0; background: var(--paper); color: var(--ink); font: 16px/1.4 "Baloo 2", system-ui, sans-serif; }
body { padding: 8px; }
svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }
input[type=range] { width: 100%; accent-color: var(--accent); }
button { font: inherit; min-height: 40px; border: 2px solid var(--ink); border-radius: 10px; background: var(--paper); color: var(--ink); padding: 4px 12px; }
</style></head><body>${snippet}</body></html>`;
}
