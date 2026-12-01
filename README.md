# Saathi · साथी

**A voice-first tutor for Class 6–8 students in India.** A child asks a maths or science doubt out loud, in Hindi, English or both mixed together. Saathi confirms what it heard, explains in three short sentences with an everyday example (a roti, a cricket over, a bus fare), then asks small questions aloud and gently re-explains when the child gets one wrong. Parents and teachers get a spoken summary of what the child learned and where they're stuck.

Built for the Wispr HackOS hackathon, theme **Inclusive education**.

**Live:** https://saathi.devbhushan.in (open in Chrome on a phone and allow the microphone). Teachers and parents: [/parent](https://saathi.devbhushan.in/parent) and the simulation library [/library](https://saathi.devbhushan.in/library).

**Video walkthrough (2:56):** https://www.youtube.com/watch?v=U25-73TrKgM

**Teacher PIN for the live demo: `938026`.** Judges: use it on [/library](https://saathi.devbhushan.in/library) to improve, edit, restore or delete simulations (type it in the PIN box at the top, or in the delete confirmation).

## Run it

```bash
docker compose up
```

Open **http://localhost:3000**. No keys, no `.env` file and no sign-up needed.

Use **Chrome** (desktop or Android) for voice input. Tap the yellow mic, allow the microphone, and say something like *"fraction kya hota hai?"*. You can also tap **Demo dekho** to watch three scripted conversations run through the real tutor.

## What works without any keys

| Part | Without keys | With a key |
|---|---|---|
| Lessons | Offline lesson bank: fractions, friction, photosynthesis, percentage, area, prime numbers | Any school doubt, through Claude, OpenAI or Gemini |
| Listening | Chrome's built-in speech recognition (`hi-IN`, `mr-IN`, `ta-IN`, `bn-IN`, `en-IN`) | ElevenLabs Scribe, Sarvam (built for Indian languages) or OpenAI |
| Saathi's voice | The browser's own Hindi / Indian-English voice | ElevenLabs `eleven_v4`, a custom warm "older brother" voice with emotion per line |

Every provider is a **plugin**. Saathi picks one automatically from whichever key is set. If a provider fails or rejects its key mid-session, that part falls back to the browser or the offline lessons, and the conversation keeps going.

### Bring your own key

Tap the 🔑 button in the app (**Keys & providers**) to paste your own key and choose a provider per part. Your key:
- stays in your browser (sessionStorage, or localStorage if you tick "Remember on this device");
- is sent only as a request header to this server, which uses it for that one request and passes it only to that provider's API;
- is never saved, logged or returned by the server.

Use HTTPS for any hosted deployment.

### Server keys

Copy `.env.example` to `.env` and fill in only what you have, or export the variables before `docker compose up`. `LLM_PROVIDER`, `STT_PROVIDER` and `TTS_PROVIDER` force a provider (`auto`, a provider id, or `browser`/`none`). In `auto` mode a user's own key is used before the server's; `STT_ORDER` / `LLM_ORDER` / `TTS_ORDER` (and per language, e.g. `STT_ORDER_EN`) set the priority, and a failing provider falls through to the next one. `/api/turn`, `/api/stt`, `/api/tts` and `/api/visual` are rate-limited per IP (`RATE_LIMIT_*`). Sessions are kept in the `saathi-data` Docker volume.

### Hosting on Cloudflare (how the live link runs)

The live site runs the same Docker image on [Cloudflare Containers](https://developers.cloudflare.com/containers/): a small Worker (`cf/worker.ts`, `wrangler.jsonc`) answers saathi.devbhushan.in and forwards every request to one container. The container's disk is temporary, so its SQLite database is restored from an R2 bucket on start and copied back after every change (`lib/server/backup.ts`, off unless `SAATHI_BACKUP_URL` is set). Keys are Worker secrets. The instance is pinned to Western Europe because Anthropic's API refuses requests from some regions (a container placed in Hong Kong got 403).

Deploy: build for `linux/amd64` (`podman build --platform linux/amd64 -t saathi:amd64 .`), push with `podman push --format v2s2 <registry.cloudflare.com/...>`, put the pushed digest in `wrangler.jsonc`, then `npx wrangler deploy` and `npx wrangler secret bulk <file>`.

## How the conversation works

**With an AI key, every turn is live** (by default Claude Sonnet 5.5 at low effort talks with the child, and Claude Opus 5.5 at medium effort draws new simulations; a teacher can change both on `/settings`). Claude (or the configured LLM) runs each turn with the recent conversation (last 16 messages), the child's name, language, topic and score, and the library simulations that match what was just said. It answers follow-up questions ("sunlight hi kyun chahiye?") before going on, judges spoken answers itself, asks one small question at a time, writes its own tap-able answer buttons, and shows them only when it judges the child is stuck (it is told how many answers in a row were wrong, unclear or "I don't know"). There is no fixed lesson plan: the AI decides how to teach each topic and ends it, with a recap and a star, once the child shows they understand. Replies take about 3-5 seconds. Its JSON reply is turned into the same screen output as before (`lib/engine/live.ts`). Repeat, slower and silence stay instant. If the AI fails a turn it is tried once more; if that fails too, Saathi asks the child to try again in a moment (no scripted lesson takes over). The offline tutor runs only when no AI key is set.

**Without a key**, the offline scripted tutor below runs:

```
name → doubt → clear (exact topic, heard confidently or typed) → straight into the lesson
             ↘ heard with low confidence → check: "Aap pooch rahe ho: fraction, sahi?"
                  ↘ "nahi" → sound-alike topics worked out from the words, plus the AI's guesses + "Kuch aur"
             ↘ sounds like two topics, matches neither → cards, e.g. "Fraction ya Friction?"
             ↘ unclear doubt outside the offline lessons → the AI offers 2-3 options ("Reflection ya Refraction?")
             ↘ too noisy → "Thoda shor hai, phir se bolo?"
             ↘ two misses → picture topic picker
explain (≤3 sentences, 1 example) → 3 spoken questions
   wrong once → a different explanation · twice → a hint · three times → the answer, kindly
recap + ⭐ → next doubt
```

- Understands Hinglish, Devanagari and spoken numbers: "2 बटा 4", "do by char", "एक बाय चार", "do sau", "आधा".
- Never silently answers a guessed question, and never says "galat".
- "Phir se bolo" and "Dheere bolo" work by voice or button.
- Children who freeze get more time and a gentle "Koi baat nahi, aaram se bolo…".
- Only the child's first name and lesson results are stored.

**Pictures that move.** Every lesson comes with an interactive visual explainer: a roti or pizza you tap to shade slices, a 10×10 percent grid with a slider, a rectangle you resize to count its area, laddoos shared between children (why 5 is prime), a box sliding on ice, floor or carpet (friction), animated step-by-step flows (photosynthesis, the water cycle), and a number line. AI lessons choose from the same set. For a surprise question none of them fits, Claude **draws a new interactive diagram on the fly** (for example a see-saw whose fulcrum you drag). It runs in a sandboxed iframe whose CSP blocks all network access, after a server-side filter that rejects external resources and anything over 16 KB.

**Eight languages, end to end:** Hinglish, English, मराठी, বাংলা, தமிழ், తెలుగు, ಕನ್ನಡ, ગુજરાતી. Saathi speaks, listens, teaches the offline lessons, understands spoken numbers and yes/no, and fills the interface and parent page in the chosen language. Speech recognition prefers Sarvam (built for Indian languages) when its key is set.

Each language is one file in `lib/locales/` (spoken lines, word lists, number words, lesson text, interface text, demo lines) and one entry in `lib/lang/registry.ts`. `tests/locales.test.ts` runs every language's demos through the real tutor, so a new language must work before it ships.

**Better Indian-language output.** For Tamil, Telugu, Kannada, Bengali, Marathi and Gujarati, the AI tutor writes in English and [Sarvam Translate](https://docs.sarvam.ai/) (`sarvam-translate:v1`) turns every line the child sees and hears into their language (`lib/server/translate.ts`). The tutor keeps its own English in its memory; topic titles use the usual school-book term; Saathi's name is protected from translation (a translator turns it into சாதி, "caste", in Tamil). Simulations for these languages are drawn once with English labels and shared. Without a Sarvam key the AI writes the language itself. Hinglish, Hindi and English are written directly.

**Progress and a growing simulation library.** Progress (first names, lessons, stars, doubts for teachers) is saved in a SQLite database (`DATA_DIR/saathi.db`, Node's built-in `node:sqlite`). Every AI-drawn simulation is saved per language with an English title, description and tags, and found again **by meaning**: a small local embedding model (`all-MiniLM-L6-v2`, 8-bit, ~23 MB, run with Transformers.js and built into the Docker image, no key or network needed) ranks the library for each turn, and the AI picks a stored simulation by id or asks for a new one. A "new" one that is really already stored (similarity ≥ 0.85) is reused instead of redrawn. The first drawing of a topic takes a minute or two; after that it shows in milliseconds. If the model is unavailable, search falls back to key words.

**Simulation library for teachers** (`/library`, linked from `/parent`): search every simulation, watch it, edit its title, description and tags, **improve it with AI** by describing the change (a draft you preview, then save), or edit its HTML by hand. Every change is a new version; older versions can be viewed and restored, and children always get the newest. With Claude, the teacher also picks who redraws it (Quick and cheap, Balanced, Best quality: Claude Haiku, Sonnet or Opus 5.5) and how carefully it thinks (the effort setting); other providers have no choices and use their usual model. Edited HTML passes the same safety filter as AI drawings. **Built for a child on a small phone** (from a learner-first UX audit): the conversation is a short thread in time order, with Saathi's replies split into one-sentence bubbles (the question set apart) and the child's own words on the right. Words light up as they are spoken; any word can be tapped to hear it alone, and every bubble has its own replay. Answer buttons appear right above the mic, never under it. The mic shows whose turn it is (red: speak, with a chime and a buzz; white hand: Saathi is talking, tap to stop; grey: thinking), and the thinking bubble says when the network is slow. The picture sits right after the conversation and can be made full screen. A finished topic ends with a star card of what the child can now explain, collected in "What I learned today" (📒). Changing the language makes Saathi ask its last question again in the new one. Keys, demo, the parents' page, dark mode, dev mode and the version are in one grown-ups menu (🔒). The parents' page shows only the children who used that phone; the whole class needs the teacher PIN.

**Settings** (`/settings`, linked from `/parent` and `/library`): which AI helper talks with the children and which draws simulations, each with how carefully it thinks, in plain words (no model names). Saved in the database for everyone; the same PIN protects changes.

**Voice and screen in step:** while Saathi's reply is on its way a thinking bubble shows; then the line is typed on screen in time with the voice, using ElevenLabs' per-character timestamps (`/with-timestamps`; the browser voice uses its word-boundary events). Generated simulations always render on light paper, in dark mode too, since the AI draws them with light colours.

Set `TEACHER_PIN` to require a PIN for changes (recommended on a public site; without it, changes are open, which suits a local demo).

**Parents & teachers** (`/parent`): a summary you can play aloud, strengths, weak spots, lesson history, and the doubts Saathi couldn't answer, for the teacher to review.

## Tech

- **Next.js 16** (App Router), React 19, TypeScript, Tailwind CSS 4, Motion, Radix Dialog.
- `lib/engine/`: the tutor state machine, Hinglish understanding, offline lessons, reports.
- `lib/plugins/`: provider plugins (`llm/`, `stt/`, `tts/`) and the registry that resolves keys per request.
- `lib/client/`: browser voice: Web Speech API or MediaRecorder with voice-activity detection to server STT; ElevenLabs audio or `speechSynthesis`.
- `lib/engine/visuals.ts`: the visual explainer specs (validated and clamped); `components/visuals/`: the animated, interactive renderers.
- `lib/lang/registry.ts` and `lib/locales/`: languages and locale packs (engine and UI read only from these).
- `app/api/`: `turn`, `status`, `tts`, `stt`, `visual`, `report`.
- Tests: `npm test` (Vitest, 433 tests).

Adding a provider means one file implementing `LLMPlugin`, `STTPlugin` or `TTSPlugin`, plus one line in `lib/plugins/index.ts`.

### Local development

```bash
npm install
npm run dev              # http://localhost:3000, no keys
scripts/dev-with-keys.sh # reads keys from ~/.config/*.key without writing them anywhere
```

## Known limits (prototype)

- Voice input needs Chrome (or a server STT key). Other browsers get a type box.
- The seven non-Hinglish locales were written by AI; a native speaker of each language should review the wording before real classroom use.
- One Saathi voice (a Hinglish "bhaiya") is used for all languages; per-language voices can be set in `voices.json`.
- The parent page lists every child on this server. Per-class codes come in Round 3.
