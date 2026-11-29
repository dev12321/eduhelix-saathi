# Saathi: voice-first tutor prototype (Next.js) — design

Date: 2026-11-29 · Deadline: hackathon Round 2 submission, 30 Nov 2026, 11:59 pm IST

## Intent and why

Saathi is a voice-first tutor for Class 6–8 students in Tier-2/3 India (ages 11–14, vernacular-medium, low-income, often on a borrowed low-end Android phone). Children who don't get one-on-one attention ask doubts aloud in Hindi/Hinglish; Saathi confirms what it heard, explains in ≤3 short sentences with one everyday example, quizzes them aloud, re-explains kindly on wrong answers (never says "galat"), awards a star, and gives parents/teachers a spoken summary.

This build is the Round 2 entry for the Wispr HackOS hackathon (theme: Inclusive education). The user asked for a "proper framework" instead of the plain HTML/Node prototype.

Judging rules that shape everything (from the hackathon brief):
- Public GitHub repo; `docker compose up` must start it; app served on a port declared in `docker-compose.yml` (3000:3000), showing the app's main screen.
- Must start and show the main screen **with no secret keys and no `.env` file**. Features needing a key show "key not set".
- `.env.example` with placeholder values for every env var.
- ~300+ lines of own code written during the hackathon.
- The product must be voice-first: end users give input by voice.
- Also required (outside the code): ≤3 min YouTube demo, a text-based pitch deck PDF (problem/solution, addressable market, third-party dependencies and their cost/availability risks, go-to-market), optional live link.

## Goals

1. One core flow that works end to end by voice, with no keys: name → spoken doubt → confirm (or "Fraction ya friction?" cards when unsure) → explanation → 3 spoken questions with retry/hint/reveal → recap + star → next doubt.
2. Handles noise, accents, mixed language and misheard input visibly (the Round 1 prompt promised this; judges look for it).
3. A parent/teacher page: 30-second spoken summary, strengths, weak spots, doubts Saathi could not answer.
4. A demo mode with three scripted conversations (clean Hindi; Hinglish + noise + misheard word; wrong-answer recovery) so the YouTube demo can be recorded reliably.
5. Better quality when keys exist: Claude answers doubts outside the offline lesson bank; ElevenLabs `eleven_v4` gives a natural, emotive voice.
6. Looks like a real product, built on Next.js.

## Non-goals

- Accounts, logins, databases, multi-tenant anything.
- Server-side speech-to-text. Voice input uses the browser's Web Speech API (Chrome on Android/desktop).
- Full curriculum. Six offline topics are enough for the prototype.
- Native mobile app, offline PWA caching, i18n of the UI chrome beyond Hinglish.

## Anti-goals (failure even if it "works")

- `docker compose up` fails, or the port shows a default page, or the app needs a key to render. This disqualifies the entry.
- Any real key committed to the repo or baked into the Docker image.
- The tutor silently answers a guessed question, shames the child, or says "galat".
- A UI that reads as a generic AI template (cream + terracotta, card grid, all-caps eyebrows).

## Constraints

- Deadline: tomorrow night. Prefer stable, well-known versions over new ones.
- Docker build runs on the judges' machine with network access; it must not depend on anything on the author's machine.
- Must work on a low-end Android phone in Chrome (small JS, large touch targets, no heavy 3D).
- Child privacy: store only the child's first name and lesson results.
- Keys on the author's machine live in `~/.config/anthropic.key` and `~/.config/elevenlabs.key`; they are read at run time locally and never copied into the project.
- ElevenLabs: model `eleven_v4` only, audio tags for emotion (`[cheerful]`, `[calmly]`, …), voice settings tuned per mood. If v4 fails, fall back to the browser voice and log it; never use another ElevenLabs model.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | **Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 + shadcn/ui-style components + Framer Motion**, one container, `output: "standalone"` | Looks like a real product and is the stack judges recognise fastest; one service on one port keeps the "must start" rule simple. Heavier Docker build (npm install ~1–2 min). |
| B | Vite + React + TS front end, Fastify API | Lighter and faster, but two pieces to wire and two build steps: more Docker risk for little gain. |
| C | SvelteKit | Small and fast, less familiar to judges and to whoever continues it in Round 3. |

The user picked A.

## Decided design

### Architecture

```
Browser (Chrome)                         Next.js server (Node 22, one container, :3000)
 ├─ Web Speech API  (hi-IN, mr/ta/bn/en)  ├─ app/api/turn       → tutor engine (state machine)
 ├─ getUserMedia level meter (noise supp.)├─ app/api/status     → { ai: ready|key-not-set, voice: elevenlabs|browser }
 ├─ speechSynthesis fallback voice        ├─ app/api/tts        → ElevenLabs eleven_v4 proxy (503 "key not set")
 └─ React UI (tutor, parent, demo)        ├─ app/api/report     → parent/teacher report
                                          └─ lib/ engine: nlu, matcher, knowledge, tutor, llm, tts, store, report
```

- The tutoring logic lives on the server in `lib/` (TypeScript port of the existing, tested `src/*.js` engine). Route handlers use the Node runtime (`export const runtime = "nodejs"`, `dynamic = "force-dynamic"`).
- Sessions: in-memory Map mirrored to `DATA_DIR/sessions.json` (default `./data`, `/app/data` in Docker). No volume needed; data is disposable.
- Keys are read from `process.env` only at request time, so the image builds and starts without them.

### Engine behaviour (keep exactly; already implemented and tested in `src/`)

- States: `name → ask → (disambiguate | pick) → confirm → question → recap → ask`.
- Confidence < 0.45 → "Thoda shor hai, phir se bolo?"; two failed hears/unknown doubts → picture topic picker.
- Confusable topics (fraction/friction) or fuzzy matches → two tappable cards that are also read aloud.
- Always confirm the understood doubt before explaining.
- Wrong answer: 1st → different explanation, 2nd → hint, 3rd → reveal kindly and move on. "pata nahi" handled gently.
- "phir se bolo" / "dheere bolo" by voice or button.
- Off-topic → gentle redirect to school topics.
- Unknown doubt + `ANTHROPIC_API_KEY` set → Claude generates a lesson in the same JSON shape as the offline bank (model from `CLAUDE_MODEL`, default `claude-sonnet-5-5`), so the same confirm/quiz/retry flow runs. No key → logged in "unsure" list for teachers.
- Offline bank: fractions, friction, photosynthesis, percentage, area, prime numbers (3 questions each).
- Existing tests in `test/tutor.test.js` are ported to Vitest and must keep passing.

### Screens

1. **Tutor (`/`)** — the main screen judges see. Ruled "school copy" notebook page with a red margin line; Saathi's words in ink blue (Baloo 2), the child's words in pencil handwriting (Kalam); one big haldi-yellow mic with a live level ring; topic header with emoji + English/Hindi title + question progress dots; big choice cards; "Phir se bolo", "Dheere bolo", keyboard fallback toggle; language select; star count; status line ("AI key not set: offline lessons"). Dark mode = chalk blackboard.
   ```
   [☺ Saathi साथी]          ⭐ 2  [हिंदी+English ▾]
   |  🫓 Fraction  भिन्न   ● ● ○
   |  Socho ek roti ke 4 barabar tukde…
   |  ✎ fraction kya hota hai?          (handwriting)
   |  [🫓 Fraction] [👟 Friction]
   ─────────────────────────────────────
              Sun raha hoon… bolo
                 (  🎤  )   ← level ring
        [🔁 Phir se bolo] [🐢 Dheere bolo] [⌨]
        Demo dekho · Parents & teachers · status
   ```
2. **Parent & teacher (`/parent`)** — children list → selected child: spoken summary with a Play button, stars, strengths, weak spots with missed questions, lesson history, and "Doubts Saathi couldn't answer" for teacher review. Empty state invites finishing one lesson.
3. **Demo sheet** — dialog with the three scripted demos; child lines are "written" in the handwriting line and spoken in a higher-pitched browser voice; a "Demo roko" stop button.

Motion (Framer Motion): one orchestrated moment per turn (Saathi's line writes in; cards pop in), mic press/listen states, star burst on recap. All disabled under `prefers-reduced-motion`.

Accessibility (Vercel Web Interface Guidelines): labelled controls, `aria-live="polite"` on Saathi's line and the hint, visible `:focus-visible` rings, ≥44 px targets, safe-area insets, `theme-color`, `color-scheme`, no zoom blocking, `touch-action: manipulation`, Space bar toggles the mic on desktop.

### Docker and repo

- Multi-stage `Dockerfile` (node:22-alpine): deps → build → runner with `.next/standalone`, non-root user, `PORT=3000`, `HOSTNAME=0.0.0.0`.
- `docker-compose.yml`: one service `saathi`, `build: .`, `ports: ["3000:3000"]`, env vars passed through with empty defaults (`ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY:-}` etc.) so no `.env` file is required, healthcheck on `/api/status`.
- `.env.example`: `ANTHROPIC_API_KEY=`, `CLAUDE_MODEL=claude-sonnet-5-5`, `ELEVENLABS_API_KEY=`, `ELEVENLABS_VOICE_ID=`, `DATA_DIR=`.
- `.gitignore` / `.dockerignore`: `.env*` except `.env.example`, `node_modules`, `.next`, `data/`.
- README: what it is, the judges' one-liner, how keys work, demo script, architecture.
- The old plain prototype (`server.js`, `public/`, `src/`) is removed once the port passes tests.

### Saathi's ElevenLabs voice

One consistent voice designed with ElevenLabs Voice Design: a warm, patient young Indian "older sibling" (around 18–22), clear Hinglish, gentle and encouraging. Saved to the voice library; its ID and the design prompt recorded in `voices.json` (no key) and passed to the app as `ELEVENLABS_VOICE_ID`. Without a voice ID the browser voice is used.

## Providers as plugins (user decision, 2026-11-29)

The LLM, speech output (TTS) and server-side speech-to-text (STT) are plugins behind small interfaces in `lib/plugins/`. The browser is the built-in fallback for TTS and STT:

```ts
interface LLMPlugin { id; label; available(): boolean; makeLesson(doubt, lang): Promise<Lesson | null> }
interface TTSPlugin { id; label; available(): boolean; synthesize(text, mood, lang): Promise<{ audio: Buffer; mime: string } | null> }
interface STTPlugin { id; label; available(): boolean; transcribe(audio: Buffer, mime, lang): Promise<{ text: string; confidence: number } | null> }
```

- **Plugins shipped.** LLM: `anthropic` (Claude Messages API). TTS: `elevenlabs` (`eleven_v4`, audio tags and per-mood settings). STT: `elevenlabs` (Scribe speech-to-text) and `sarvam` (Saarika, built for Indian languages and code-mixed speech). Adding a provider means one file plus one registry line.
- **Selection.** `LLM_PROVIDER`, `TTS_PROVIDER` and `STT_PROVIDER` each take `auto` (default: the first plugin whose key is set), a plugin id, or `browser`/`none` to force the fallback. `GET /api/status` reports the active provider for each kind.
- **Fallback.** With no key, the client uses the Web Speech API for STT and `speechSynthesis` for TTS: the judges' default path. If a server plugin errors or times out during a session, the client switches that capability to the browser for the rest of the session and says so in the status line. LLM with no provider: offline lesson bank only.
- **Server STT path.** The client records with `MediaRecorder` (noise suppression on). It ends the utterance with energy-based voice-activity detection: 1.5 s of silence after speech, plus the "shy child" wait. It posts the audio to `POST /api/stt` (multipart, max ~10 s or 1 MB) and gets back `{text, confidence}`, then runs the same `/api/turn`. The live transcript shows "…" while recording, since server STT has no interim words.
- **Saathi's voice.** Designed once with ElevenLabs Voice Design (user approved), with its ID and prompt recorded in `voices.json` and used as `ELEVENLABS_VOICE_ID`.
- **Keys.** Read only from env at request time. Locally they're injected from `~/.config/*.key` by a dev script (`scripts/dev-with-keys.sh`) that never writes them to disk. `.env.example` lists every variable.

## Switch by key, and BYOK (user decision, 2026-11-29)

"I can switch providers depending on which key is set, and even BYOK."

- **Providers per capability.**
  - LLM: `anthropic` (default model `claude-sonnet-5-5`), `openai`, `gemini`.
  - STT: `elevenlabs` (Scribe), `sarvam` (Saarika), `openai` (transcription).
  - TTS: `elevenlabs` (`eleven_v4`) only, because the author's standing rule is that spoken voice is ElevenLabs only. The interface keeps adding another TTS provider to one file.
  - Model names: each one is a default the user can override with an env var or in the settings sheet. Check current names against each provider's docs when implementing.
- **Key sources, per request.** A user's own key, sent as a request header, overrides the server's env key. Order for `auto`: the user's chosen provider if it has a key, then the first provider with a key in the fixed order above, then the fallback (offline lessons, browser STT, browser TTS).
- **BYOK in the UI.** A "Keys & providers" sheet with, for each capability:
  - the providers, each with a state: "server key", "your key", "not set" or "key rejected";
  - a provider choice;
  - `type="password"` key fields;
  - for ElevenLabs, an optional voice ID. When a BYOK ElevenLabs key has no voice ID, a premade ElevenLabs voice is used.

  Keys are kept in `sessionStorage` by default, or in `localStorage` only if "Remember on this device" is ticked. A "Clear keys" button removes them.
- **Transport.** Headers `x-saathi-key-<provider>`, `x-saathi-provider-<llm|stt|tts>` and `x-saathi-voice`. The server uses them for that request only. It never writes them to disk or logs, never puts them in responses or error messages, and never sends them to any host except that provider's API. The README says to use HTTPS for any hosted deployment.
- **Failure.** A provider 401/403 marks that key "rejected" in the response's `providers` field. The client then falls back for that capability. A bad key never breaks the turn.
- `GET /api/status` takes the same headers and returns the effective provider and key state per capability.

## Settled after the builder check

- **Languages (author's call).** The offline lesson bank and understanding stay Hindi/Hinglish. Picking Marathi, Tamil, Bengali or English changes the speech-recognition locale (`mr-IN`, `ta-IN`, `bn-IN`, `en-IN`) and the language of Claude-generated lessons. Without a key, the status line says "offline lessons are in Hinglish". The pitch says Hinglish now, other languages next.
- **Demos (already decided).** They are one-click autoplay with a stop button. They run through the real engine by injecting recogniser results (text plus confidence), so the noise and misheard paths are real:
  - *clean:* start · "मेरा नाम रिया है" · "फ्रैक्शन क्या होता है?" · "हाँ" · "2 बटा 4" · "3 बटा 8" · "1 बटा 2 बड़ा है"
  - *noisy:* start · "Aman" · "…tion kya…" (conf 0.3) · "sir ye frection wala concept samjhao na" (conf 0.62) · card `topic:friction` · "kam hota hai" · "garam ho jaate hain" · "friction se"
  - *recover:* start · "Priya" · "percentage kaise nikalte hain" · "haan" · "30 percent" · "100" · "50" · "10 rupaye" · "pata nahi" · "100 rupaye"
- **API contract (keep the existing shapes).** `POST /api/turn {sessionId?, lang, text?, confidence?, card?, action?: start|repeat|slower|silence|new-doubt}` returns `{sessionId, say, mood, state, listen, rate, show:{title,titleHi,emoji,subject,cards[],stars,progress,heard,name}, event}`. `GET /api/report[?name=]`, `POST /api/tts {text, mood}` returns audio/mpeg or a 503 "key-not-set", and `GET /api/status`. The session id is held in React state, so a reload starts a new session.
- **Demo sessions (author's call)** are real sessions flagged `demo: true`. They show up on `/parent` with a "Demo" badge, so judges see a filled report right after watching a demo.
- **Parent page visibility (author's call, prototype).** It lists every child on this server. That's acceptable for a single-classroom or single-device prototype that stores only first names. Per-device or class codes are Round 3 work, and the README says so.
- **Claude lesson validation (already decided).** A hand-written shape check, with no zod. Invalid JSON, a timeout (20 s) or `{"offTopic": true}` puts the doubt on the "unsure" list and falls back to the picker flow.
- **Confidence 0 (already decided).** Chrome often reports 0. It's treated as "unknown", meaning 0.85, so only real low scores trigger "Thoda shor hai".

## Left to the builder

- Exact component breakdown, file names under `components/`, hooks (`useSpeechRecognition`, `useSpeaker`, `useLevelMeter`).
- Package versions (Next 16.4.6, React 19.3, Tailwind 4.3, TypeScript 5.x (not 7), Vitest 5, Motion 14).
- Whether to copy shadcn/ui components or hand-write the few needed (button, dialog, select).
- Visual polish details within the notebook/blackboard direction.

## Outside this doc (separate deliverables, after the app)

Pitch deck PDF (text-first, ≤30 pages, ≤10 MB), demo video script and recording steps, GitHub push steps. The user records and uploads the video and pushes the repo.
