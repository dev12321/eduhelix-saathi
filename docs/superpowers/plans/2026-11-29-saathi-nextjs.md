# Saathi (Next.js, plugin providers, BYOK) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Saathi voice tutor prototype as a Next.js 16 app. The LLM, STT and TTS are swappable plugins, chosen by whichever key is set (server env or the user's own key). The browser is the fallback for speech in and out, and it runs with `docker compose up` and no keys.

**Architecture:** One Next.js app (App Router, Node runtime route handlers) in one container on port 3000. The existing, tested tutor engine (`src/*.js`) is ported to TypeScript in `lib/engine/`. Providers live in `lib/plugins/`, behind three interfaces and a registry that resolves a provider per request from env keys plus BYOK headers. The React client handles voice I/O (Web Speech API, or MediaRecorder + VAD → server STT) and renders the notebook-style UI.

**Tech Stack:** Next.js 16.4.6, React 19.3, TypeScript 5.9.3, Tailwind CSS 4.3.5 (`@tailwindcss/postcss`), Motion 14 (`motion/react`), Radix Dialog 1.3, lucide-react, Vitest 5.1, Node 22 (Docker `node:22-alpine`).

**Spec:** `docs/superpowers/specs/2026-11-29-saathi-nextjs-design.md`

## Global Constraints

- `docker compose up` with no `.env` and no keys must start the app and show the tutor screen on `http://localhost:3000`.
- Never commit, log, persist or echo a key. Server keys come from `process.env` at request time; BYOK keys come from `x-saathi-key-<provider>` headers and are used for that request only.
- ElevenLabs TTS uses `model_id: "eleven_v4"` only, with audio tags and per-mood voice settings (copy `src/tts.js` MOOD_TAGS / MOOD_SETTINGS). Never fall back to another ElevenLabs model; fall back to the browser voice.
- Default Claude model: `claude-sonnet-5-5` (env `CLAUDE_MODEL`). Other model defaults are env-overridable (`OPENAI_MODEL`, `GEMINI_MODEL`, `OPENAI_STT_MODEL`, `ELEVENLABS_STT_MODEL`, `SARVAM_STT_MODEL`). Check each against the provider's current docs before hard-coding a default.
- Provider ids: LLM `anthropic | openai | gemini`; STT `elevenlabs | sarvam | openai`; TTS `elevenlabs`. Selection values: `auto` (default) | a provider id | `browser` / `none`.
- Store only the child's first name and lesson results.
- Engine copy (Hinglish lines) stays exactly as in `src/tutor.js` and `src/knowledge.js`. Never say "galat" to the child.
- UI: notebook/blackboard design and tokens from `public/styles.css`; Vercel Web Interface Guidelines (`~/.agents/skills/web-design-guidelines/references/command.md`); `prefers-reduced-motion` respected.
- Every env var appears in `.env.example` with a placeholder.

## Review Focus

1. **A BYOK key reaching logs, responses or disk.** Expected: never. Test in Task 2: `resolveProviders` output and `redact(err)` contain no key substring. Test in Task 5: a route error response with a bad key doesn't contain the key.
2. **A bad or expired key (401).** Expected: the turn still succeeds on the fallback, and `providers.<kind>.state === "rejected"`. Tests in Tasks 3 and 4 (mock 401), and Task 5 (`/api/turn` with a rejected LLM key returns 200).
3. **Server STT returns empty text or a non-speech blob.** Expected: treated as a failed hear, so "Thoda shor hai…", not a crash. Test in Task 4 (`transcribe` → `{text:"", confidence:0}`) and Task 5 (`/api/stt` with a 0-byte file returns 400 `{error:"empty-audio"}`).
4. **Odd turn input:** 500+ chars, emoji only, missing session id, unknown action. Expected: 200 with a sane response and a new session. Test in Task 5.
5. **No mic permission, or a non-Chrome browser.** Expected: the type box opens with the matching message, and the server STT path is skipped when `MediaRecorder` is missing. Test in Task 6 (`chooseInputMode` pure function).

---

### Task 1: Next.js scaffold + engine port to TypeScript

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts` (`output: "standalone"`), `postcss.config.mjs`, `vitest.config.ts`, `app/layout.tsx`, `app/page.tsx` (placeholder "Saathi" heading), `app/globals.css` (Tailwind import + design tokens from `public/styles.css` `:root` blocks).
- Create: `lib/engine/nlu.ts`, `lib/engine/matcher.ts`, `lib/engine/knowledge.ts`, `lib/engine/tutor.ts`, `lib/engine/report.ts`, `lib/engine/store.ts`, `lib/engine/types.ts`.
- Test: `tests/engine.test.ts` (port of `test/tutor.test.js`, same 10 tests).
- Init git: `git init`, `.gitignore` (`node_modules`, `.next`, `data/`, `.env*`, `!.env.example`).

**Interfaces:**
- Produces `lib/engine/types.ts`: `Lesson { id; title; titleHi; subject; emoji; keywords?: string[]; explain; explainAlt; questions: Question[]; next?; source?: "offline"|"ai"; restated? }`, `Question { q; answer: Answer; say; hint }`, `Answer = {kind:"number";value:number;pick?:"first"|"last"} | {kind:"fraction";n;d;pick?} | {kind:"yesno";value:boolean} | {kind:"words";accept:string[];reject?:string[]}`, `Session` (fields as `newSession` in `src/tutor.js`, plus `demo: boolean`), `TurnInput { text?; confidence?; card?; action?: "start"|"repeat"|"slower"|"silence"|"new-doubt" }`, `TurnOutput` (shape of `respond()` in `src/tutor.js`).
- Produces `tutor.ts`: `newSession({id, lang, demo?}): Session`, `turn(s, input, deps: { makeLesson?: (doubt: string, lang: string) => Promise<Lesson|null> }): Promise<TurnOutput>`, `evaluate(answer, text): boolean|null`. (The deps change from `{llm}` to a single `makeLesson` function, so the engine doesn't know about plugins. When `makeLesson` is absent or returns null, the unsure reason is `"not-in-offline-lessons"`.)
- Produces `store.ts`: `getSession(id)`, `putSession(s)`, `allSessions()`. `DATA_DIR` env, default `./data`.
- Produces `report.ts`: `childReport(sessions, name)`, `overview(sessions)`. Each child gets `demo: boolean` (true if all of their sessions are demo).

- [ ] **Step 1:** Write `package.json` with exact versions from Tech Stack, plus `typescript@5.9.3`, `@types/react@19`, `@types/node@22`. Scripts: `dev`, `build`, `start` (`node .next/standalone/server.js` is used only in Docker; `start` = `next start`), `test` (`vitest run`). Run `npm install`. Expected: exits 0.
- [ ] **Step 2:** Port `test/tutor.test.js` to `tests/engine.test.ts`, importing from `@/lib/engine/*`. Run `npx vitest run`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Port `src/nlu.js`, `matcher.js`, `knowledge.js`, `tutor.js`, `report.js`, `store.js` to TypeScript, keeping the logic and strings identical. The only change is `turn`'s deps, as above.
- [ ] **Step 4:** Run `npx vitest run`. Expected: 10 passed.
- [ ] **Step 5:** Run `npx next build`. Expected: success.
- [ ] **Step 6:** Commit: `feat: Next.js scaffold and TypeScript tutor engine`.

### Task 2: Plugin core: interfaces, key resolution, registry

**Files:**
- Create: `lib/plugins/types.ts`, `lib/plugins/keys.ts`, `lib/plugins/registry.ts`
- Test: `tests/plugins-core.test.ts`

**Interfaces:**
- `types.ts`: `Kind = "llm"|"stt"|"tts"`; `ProviderId`; `KeyState = "server"|"byok"|"not-set"|"rejected"`; `Ctx { key: string; model?: string; voiceId?: string; signal: AbortSignal }`. Plugins: `LLMPlugin { id; label; kind:"llm"; envKey: string; defaultModel: string; makeLesson(doubt, lang, ctx): Promise<Lesson|null> }`, `STTPlugin { …; transcribe(audio: Uint8Array, mime: string, lang: string, ctx): Promise<{text:string; confidence:number}|null> }`, `TTSPlugin { …; synthesize(text, mood, lang, ctx): Promise<{audio: Uint8Array; mime: string}|null> }`. `class ProviderAuthError extends Error` (thrown on 401/403).
- `keys.ts`: `readRequestKeys(headers: Headers): { keys: Partial<Record<ProviderId,string>>; choice: Partial<Record<Kind,string>>; voiceId?: string }`. Header names: `x-saathi-key-<id>`, `x-saathi-provider-<kind>`, `x-saathi-voice`. `redact(text: string, secrets: string[]): string`.
- `registry.ts`: `PLUGINS: Record<Kind, Plugin[]>` (filled by Tasks 3–4; order = auto order). `resolve(kind, headers, env = process.env): { plugin: Plugin|null; ctx: Omit<Ctx,"signal">|null; state: Record<ProviderId, KeyState> }`. `describe(headers): Record<Kind, { active: ProviderId|"browser"|"offline"; providers: {id; label; state: KeyState}[] }>` (used by `/api/status`).

- [ ] **Step 1: Write failing tests**
  - `byok overrides env`: env `ANTHROPIC_API_KEY=env-k`, header `x-saathi-key-anthropic: user-k` → `resolve("llm").ctx.key === "user-k"`, `state.anthropic === "byok"`.
  - `auto picks first keyed provider`: only `OPENAI_API_KEY` set → `plugin.id === "openai"`.
  - `explicit choice without key falls through to auto`: header `x-saathi-provider-llm: gemini`, only anthropic keyed → `anthropic`.
  - `browser/none forces fallback`: `x-saathi-provider-stt: browser` with ElevenLabs keyed → `plugin === null`.
  - `no keys anywhere` → `plugin === null` for all kinds; `describe()` reports `active` as `offline` (llm) and `browser` (stt, tts).
  - `redact` replaces every secret occurrence with `"[key]"`; `JSON.stringify(describe(h))` doesn't contain `"user-k"`.
- [ ] **Step 2:** `npx vitest run tests/plugins-core.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. To test before Tasks 3–4 exist, register stub plugins inside the test file via an exported `registerForTest(kind, plugins)`.
- [ ] **Step 4:** Run tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: provider plugin registry with BYOK key resolution`.

### Task 3: LLM plugins: Anthropic, OpenAI, Gemini

**Files:**
- Create: `lib/plugins/llm/prompt.ts` (system prompt copied from `src/llm.js` SYSTEM, plus `LANG_NAMES`, `parseLesson(text): Lesson|null` with the shape check from `validLesson`), `lib/plugins/llm/anthropic.ts`, `openai.ts`, `gemini.ts`; register them in `registry.ts` in that order.
- Test: `tests/llm-plugins.test.ts` (mock `global.fetch`).

**Interfaces:**
- Consumes `LLMPlugin`, `Ctx`, `ProviderAuthError` (Task 2).
- Requests: Anthropic `POST https://api.anthropic.com/v1/messages`, headers `x-api-key` and `anthropic-version: 2023-06-01`, env `ANTHROPIC_API_KEY`. OpenAI `POST https://api.openai.com/v1/chat/completions` with `response_format: {type:"json_object"}`, env `OPENAI_API_KEY`. Gemini `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with the key in the `x-goog-api-key` header (never the URL) and `responseMimeType: "application/json"`, env `GEMINI_API_KEY`. Check current default model names in the docs.

- [ ] **Step 1: Failing tests (per provider):** a valid JSON lesson → `Lesson` with `source:"ai"` and ≤3 questions; JSON wrapped in prose → still parsed; `{"offTopic":true}` → null; malformed → null; HTTP 401 → throws `ProviderAuthError`; HTTP 500 → null; the request body never contains the key, and the key appears only in its auth header.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Each plugin takes a 20 s timeout via `ctx.signal`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: Anthropic, OpenAI and Gemini lesson plugins`.

### Task 4: Speech plugins: ElevenLabs TTS; ElevenLabs, Sarvam, OpenAI STT

**Files:**
- Create: `lib/plugins/tts/elevenlabs.ts`, `lib/plugins/stt/elevenlabs.ts`, `lib/plugins/stt/sarvam.ts`, `lib/plugins/stt/openai.ts`; register (STT order: elevenlabs, sarvam, openai).
- Test: `tests/speech-plugins.test.ts` (mock fetch).

**Interfaces:**
- TTS: `POST https://api.elevenlabs.io/v1/text-to-speech/{voiceId}?output_format=mp3_44100_64`, body `{ text: "<MOOD_TAG> <text>", model_id: "eleven_v4", voice_settings }`, header `xi-api-key`. Voice ID: `ctx.voiceId` → env `ELEVENLABS_VOICE_ID` → `voices.json` saathi id (Task 9) → a premade-voice constant. Env key `ELEVENLABS_API_KEY`. Text is capped at 800 chars. LRU cache of 200 entries keyed by voice + mood + text, never by key.
- STT ElevenLabs: `POST https://api.elevenlabs.io/v1/speech-to-text` multipart (`file`, `model_id` = env `ELEVENLABS_STT_MODEL`, `language_code` mapped from `hi`→`hin`, etc.). Confidence = mean `exp(logprob)` of words if present, else 0.85.
- STT Sarvam: `POST https://api.sarvam.ai/speech-to-text`, header `api-subscription-key`, multipart (`file`, `model`, `language_code` `hi-IN`…). Confidence 0.85 when the transcript is non-empty. Env key `SARVAM_API_KEY`.
- STT OpenAI: `POST https://api.openai.com/v1/audio/transcriptions`, multipart (`file`, `model`, `language`). Env key `OPENAI_API_KEY`. (The OpenAI key is shared by its LLM and STT plugins.)
- Check every endpoint, field and default model against the current docs before coding.

- [ ] **Step 1: Failing tests:**
  - TTS body has `model_id === "eleven_v4"` and the text starts with `[excited]` when mood is `excited`.
  - TTS uses the `ctx.voiceId` URL.
  - TTS cache hit makes no second fetch.
  - Each STT parses its sample response to `{text, confidence}`.
  - An empty transcript gives `{text:"", confidence:0}`.
  - A 401 throws `ProviderAuthError`.
  - Multipart never contains the key.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: ElevenLabs TTS and ElevenLabs/Sarvam/OpenAI STT plugins`.

### Task 5: API routes

**Files:**
- Create: `app/api/turn/route.ts`, `app/api/status/route.ts`, `app/api/tts/route.ts`, `app/api/stt/route.ts`, `app/api/report/route.ts`, `lib/server/run-plugin.ts`
- Test: `tests/routes.test.ts` (import the route `POST`/`GET` and call them with `new Request(...)`; mock fetch).

**Interfaces:**
- Consumes `resolve`/`describe` (Task 2), engine (Task 1).
- `run-plugin.ts`: `runPlugin<T>(kind, headers, fn: (plugin, ctx) => Promise<T|null>): Promise<{ value: T|null; provider: ProviderId|null; state: KeyState|null }>`. It catches `ProviderAuthError` → `state:"rejected"` and catches any other error → null, logging only `redact(err.message, keys)`.
- `POST /api/turn`: body as in the spec's API contract, plus `demo?: boolean` on start. It passes `makeLesson` from `runPlugin("llm", …)`. The response adds `providers: { llm: {id, state} }` when the LLM was attempted.
- `POST /api/tts {text, mood, lang}` → `audio/*` on success, or 503 `{error:"key-not-set"}` / 401 `{error:"key-rejected"}` / 502 `{error:"tts-failed"}`.
- `POST /api/stt` multipart `audio` (≤1 MB), `lang` → `{text, confidence, provider}`, or 400 `{error:"empty-audio"|"too-large"}` / 503 `key-not-set` / 401 `key-rejected` / 502 `stt-failed`.
- `GET /api/status` → `{ capabilities: describe(headers), topics, languages }`. `GET /api/report[?name=]` → as in `src/report.js`.
- All routes: `export const runtime = "nodejs"; export const dynamic = "force-dynamic";`.

- [ ] **Step 1: Failing tests:**
  - Full happy path via `/api/turn` (start → name → "fraction kya hota hai" → haan → 3 answers → `event:"recap"`).
  - A 600-char text, emoji-only text, an unknown action and a missing sessionId each return 200.
  - A rejected LLM key on an unknown doubt returns 200 with `providers.llm.state:"rejected"`, and the body doesn't contain the key.
  - `/api/tts` with no keys → 503.
  - `/api/stt` with a 0-byte file → 400 `empty-audio`.
  - `/api/status` with no keys → `capabilities.llm.active:"offline"` and `stt.active:"browser"`.
  - `/api/report` lists a demo child with `demo:true`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run all tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: API routes with plugin fallback`.

### Task 6: Client voice layer + BYOK key store

**Files:**
- Create: `lib/client/keys.ts`, `lib/client/vad.ts`, `lib/client/input-mode.ts`, `hooks/use-speaker.ts`, `hooks/use-listener.ts`, `hooks/use-level-meter.ts`, `lib/client/api.ts`
- Test: `tests/client.test.ts` (pure functions only)

**Interfaces:**
- `keys.ts`: `type ByokSettings = { keys: Partial<Record<ProviderId,string>>; choice: Partial<Record<Kind,string>>; voiceId?: string; remember: boolean }`, `loadSettings(): ByokSettings`, `saveSettings(s)` (sessionStorage, or localStorage when `remember`; every access wrapped in try/catch), `clearSettings()`, `toHeaders(s): Record<string,string>` (omits empty values).
- `api.ts`: `turn(body, settings)`, `status(settings)`, `tts(text, mood, lang, settings): Promise<Blob|null>`, `stt(blob, lang, settings): Promise<{text, confidence}|null>`. Each sends `toHeaders(settings)`. On 401 it returns null and calls `onRejected(kind)`.
- `vad.ts`: `createVad({ silenceMs: 1500, shyMs: 7000, threshold }) → { push(rms: number, now: number): "waiting"|"speaking"|"end"|"shy"|"give-up" }`. The first "shy" fires once at 7 s with no speech, then "give-up" at 14 s.
- `input-mode.ts`: `chooseInputMode({ hasWebSpeech, hasMediaRecorder, serverStt: boolean, sttFailed: boolean }): "server"|"browser"|"type"`.
- `use-speaker`: `speak(out: TurnOutput): Promise<void>`. Server TTS when status says TTS is active and it hasn't failed this session, else `speechSynthesis` (port `browserSpeak`/`pickVoice` from `public/app.js`). Also `stop()`. On a server failure it sets `ttsFailed` for the session.
- `use-listener`: `listen(): Promise<{text, confidence}|null>` and `stop()`, with mode from `chooseInputMode`. Browser mode: port the `listen()` logic from `public/app.js` (interim transcript via an `onInterim` callback, confidence 0 → 0.85). Server mode: MediaRecorder + `vad` (driven by `use-level-meter` RMS) → `api.stt`. On failure it sets `sttFailed` and retries once in browser mode.
- `use-level-meter`: `{ start(): Promise<MediaStream|null>; stop(); rms(): number; bars(n): number[] }`, using getUserMedia with noiseSuppression, echoCancellation and autoGainControl.

- [ ] **Step 1: Failing tests:**
  - `toHeaders` maps keys, choices and voice to the exact header names and omits empty strings.
  - `vad`: speech then 1.5 s of quiet → "end"; 7 s of quiet → "shy" once; 14 s → "give-up".
  - `chooseInputMode`: server STT on with MediaRecorder → "server"; `sttFailed` → "browser"; no Web Speech and no server → "type"; no MediaRecorder with server on → "browser".
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: client voice layer with server/browser fallback and BYOK store`.

### Task 7: Tutor screen, demo player, Keys & providers sheet

**Files:**
- Create: `app/page.tsx`, `components/tutor/notebook.tsx`, `components/tutor/mic-button.tsx` (canvas level ring), `components/tutor/choice-cards.tsx`, `components/tutor/topic-header.tsx`, `components/tutor/dock.tsx`, `components/demo/demo-sheet.tsx`, `components/demo/scripts.ts` (the three scripts verbatim from the spec), `components/settings/providers-sheet.tsx`, `components/ui/button.tsx`, `components/ui/sheet.tsx` (Radix Dialog), `app/manifest.ts`, `public/icon.svg`
- Modify: `app/layout.tsx` (Baloo 2 and Kalam via `next/font/google` with `latin` + `devanagari` subsets, `theme-color` via `viewport` export), `app/globals.css`

**Interfaces:**
- Consumes everything from Task 6.
- The page state machine mirrors `public/app.js`: `idle|listening|thinking|speaking` drives the hint text and mic `aria-label` (copy the `HINTS` and `MIC_LABELS` strings).
- Layout and copy as in the spec's tutor wireframe. The status line reads from `/api/status`: "AI: Claude", "AI key not set: offline lessons", "Voice: ElevenLabs" / "Voice: browser", "Listening: Sarvam" / "Listening: browser". A rejected key reads "<Provider> key rejected, using browser".
- Providers sheet: one section per capability (Lessons, Listening, Voice). Each has a radio group (Auto plus provider ids plus Browser/Offline) with a state badge, and a password field per provider key (`autocomplete="off"`, `spellcheck=false`, label "<Provider> API key"). There's also an ElevenLabs voice ID field, a "Remember on this device" checkbox, and "Save keys" and "Clear keys" buttons. After saving it refetches `/api/status`.
- Demo: runs through `api.turn` with `demo:true` on start. Child lines are written in the handwriting line and spoken with the browser voice at pitch 1.45. It has a "Demo roko" stop button.
- Motion: Saathi's line fades and writes in on each turn; cards spring in; a star burst plays on `event === "recap"`. All of it is off under reduced motion (`useReducedMotion`).

- [ ] **Step 1:** Build the components. Run `npx next build`. Expected: success, no type errors.
- [ ] **Step 2:** Run `npm run dev` and open `http://localhost:3000` in Chrome with the claude-in-chrome tools. Run the "noisy" demo end to end. Expected: the cards appear, friction is chosen, the recap shows, and the star count is 1.
- [ ] **Step 3:** Review the files against the Vercel guidelines file and fix the findings.
- [ ] **Step 4:** Screenshot light and dark at 390 px and 1280 px wide, and fix any overflow or contrast issues.
- [ ] **Step 5:** Commit: `feat: tutor screen, demo player and BYOK providers sheet`.

### Task 8: Parent & teacher page

**Files:**
- Create: `app/parent/page.tsx`, `components/parent/child-report.tsx`

**Interfaces:**
- Consumes `GET /api/report`. Shows a list of children (name, stars, last active via `Intl.DateTimeFormat`, "Demo" badge). The selected child shows the summary text with a "Play summary" button (`use-speaker`), strengths, weak spots with missed questions, lessons, and "Doubts Saathi couldn't answer". Empty state: "No lessons yet. Finish one lesson in Saathi and it shows up here." The page has a link back to the tutor.

- [ ] **Step 1:** Build. Run `npx next build`. Expected: success.
- [ ] **Step 2:** In Chrome, after running a demo, open `/parent`. Expected: the demo child is listed with a summary like "Aaj Aman ne Friction ke 3 sawal kiye, …".
- [ ] **Step 3:** Commit: `feat: parent and teacher report page`.

### Task 9: Docker, docs, keys script, Saathi voice, cleanup

**Files:**
- Create: `Dockerfile` (multi-stage node:22-alpine: deps `npm ci` → build → runner copying `.next/standalone`, `.next/static` and `public`; non-root `node` user; `ENV PORT=3000 HOSTNAME=0.0.0.0`; `mkdir /app/data` owned by node), `docker-compose.yml` (service `saathi`, `build: .`, `ports: ["3000:3000"]`, every env var as `${VAR:-}` except `CLAUDE_MODEL=${CLAUDE_MODEL:-claude-sonnet-5-5}`, healthcheck `wget -qO- http://localhost:3000/api/status`), `.dockerignore`, `.env.example`, `README.md`, `scripts/dev-with-keys.sh` (exports `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY` and `SARVAM_API_KEY` from `~/.config/*.key` if present, then `exec npm run dev`; never echoes values), `voices.json`.
- Delete: `server.js`, `public/index.html`, `public/app.js`, `public/styles.css`, `src/`, `test/`.

- [ ] **Step 1:** With no env vars, run `docker compose up --build -d` (podman-compose locally), then `curl -s localhost:3000 | grep -o "<title>[^<]*"`. Expected: `<title>Saathi`. `curl -s localhost:3000/api/status` → `llm.active` is `"offline"`.
- [ ] **Step 2:** `git grep -nE "sk-ant|xi-api-key: [a-z0-9]{20}|api-subscription-key: [a-z0-9]{20}"` and a check of the image (`docker run --rm --entrypoint env saathi`) for key values. Expected: nothing found.
- [ ] **Step 3:** Design Saathi's voice with the ElevenLabs MCP `text_to_voice`, using the prompt: "A warm, patient young Indian man around 20, speaking clear Hinglish like a kind older brother (bhaiya) helping with homework; gentle, encouraging, smiling tone, medium pace, light North Indian accent." (Male because the engine copy uses masculine verb forms: "samjhaata hoon", "sun raha hoon".) Listen to the previews with earshot `describe`, save the best with `create_voice_from_preview`, and write `voices.json` as `{ "saathi": { "voice_id", "prompt", "model": "eleven_v4" } }`.
- [ ] **Step 4:** Smoke test with real keys via `scripts/dev-with-keys.sh`:
  - an unknown doubt ("magnet kaise kaam karta hai") → Claude lesson;
  - `/api/tts` → audio with the Saathi voice, checked with earshot;
  - `/api/stt` with a recorded Hinglish clip → transcript, with ElevenLabs and Sarvam forced by header.
- [ ] **Step 5:** Run `npx vitest run` and `npx next build`. Expected: all pass.
- [ ] **Step 6:** Commit: `chore: Docker setup, README, keys script, Saathi voice; remove plain prototype`.
