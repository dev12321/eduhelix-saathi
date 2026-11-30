// Hosts Saathi on Cloudflare: this Worker answers saathi.devbhushan.in and passes
// every request to one Saathi container (the same Docker image as docker compose).
// The container's disk is temporary, so its database is backed up to R2 through
// a virtual host (http://saathi.r2/<key>) that this Worker serves.
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';

interface Env {
  SAATHI: DurableObjectNamespace<SaathiContainer>;
  DATA: R2Bucket;
  [secret: string]: unknown;
}

const PORT = 3000;
/** Keep the one container awake through judging (it otherwise sleeps when idle). */
const KEEP_AWAKE_MS = 96 * 60 * 60 * 1000;
/** Worker secrets passed to the container as environment variables (only those that are set). */
const PASS = ['SAATHI_IMAGE', 'ANTHROPIC_API_KEY', 'CLAUDE_MODEL', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID', 'SARVAM_API_KEY', 'TEACHER_PIN', 'LLM_PROVIDER', 'STT_PROVIDER', 'TTS_PROVIDER'];

/** The container's only way into R2: GET/PUT one object by name. */
export class R2Gateway extends WorkerEntrypoint<Env> {
  async fetch(req: Request): Promise<Response> {
    const key = new URL(req.url).pathname.slice(1);
    if (!/^[\w.-]{1,100}$/.test(key)) return new Response('bad key', { status: 400 });
    if (req.method === 'GET') {
      const obj = await this.env.DATA.get(key);
      return obj ? new Response(obj.body) : new Response('not found', { status: 404 });
    }
    if (req.method === 'PUT') {
      await this.env.DATA.put(key, await req.arrayBuffer());
      return new Response('ok');
    }
    return new Response('method not allowed', { status: 405 });
  }
}

export class SaathiContainer extends DurableObject<Env> {
  private ready: Promise<void> | null = null;

  /** The settings the container should run with; a change (new secret or image) restarts it. */
  private wanted(): Record<string, string> {
    const env: Record<string, string> = { SAATHI_BACKUP_URL: 'http://saathi.r2/saathi.db', RATE_LIMIT_IP_HEADER: 'cf-connecting-ip' };
    for (const k of PASS) if (typeof this.env[k] === 'string' && this.env[k]) env[k] = this.env[k] as string;
    return env;
  }

  private async fingerprint(env: Record<string, string>): Promise<string> {
    const bytes = new TextEncoder().encode(JSON.stringify(Object.entries(env).sort()));
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  private async start(): Promise<void> {
    const c = this.ctx.container!;
    const env = this.wanted();
    const fp = await this.fingerprint({ ...env, __image: c.images.base ?? '' }); // a new image or secret restarts it
    if (c.running && (await this.ctx.storage.get<string>('env-fingerprint')) !== fp) {
      console.log('[saathi] settings changed: restarting the container');
      await c.destroy().catch(() => {});
      for (let i = 0; i < 60 && c.running; i++) await new Promise((ok) => setTimeout(ok, 500));
    }
    if (!c.running) {
      const exportsLoopback = (this.ctx as unknown as { exports: Record<string, (o: object) => Fetcher> }).exports;
      await c.interceptOutboundHttp('saathi.r2', exportsLoopback.R2Gateway({ props: {} }));
      c.start({ image: c.images.base, instance: 'standard-1', enableInternet: true, env });
      await this.ctx.storage.put('env-fingerprint', fp);
    }
    // Wait until the web server answers (it first restores the database from R2).
    for (let i = 0; i < 300; i++) {
      try {
        const r = await c.getTcpPort(PORT).fetch('http://container/api/status', { signal: AbortSignal.timeout(2000) });
        if (r.ok) {
          await c.setInactivityTimeout(KEEP_AWAKE_MS).catch((err) => console.warn('[saathi] keep-awake not set:', String(err)));
          return;
        }
      } catch { /* not up yet */ }
      await new Promise((ok) => setTimeout(ok, 500));
    }
    throw new Error('Saathi did not start');
  }

  async fetch(request: Request): Promise<Response> {
    try {
      if (!this.ctx.container!.running) this.ready = null;
      this.ready ??= this.start();
      await this.ready;
    } catch (err) {
      console.error('[saathi] container start failed:', err instanceof Error ? err.stack || err.message : String(err));
      this.ready = null;
      return new Response('Saathi is starting up. Please try again in a minute.', { status: 503, headers: { 'retry-after': '30' } });
    }
    const url = new URL(request.url);
    url.protocol = 'http:';
    url.host = 'container';
    return this.ctx.container!.getTcpPort(PORT).fetch(new Request(url, request));
  }
}

/**
 * The one Saathi instance. Pinned to Western Europe: Anthropic's API refuses
 * requests from some regions (a container placed in Hong Kong got 403), and
 * Europe is close to India.
 */
const INSTANCE = 'saathi-weur';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const stub = env.SAATHI.get(env.SAATHI.idFromName(INSTANCE), { locationHint: 'weur' });
    return stub.fetch(request);
  },
};
