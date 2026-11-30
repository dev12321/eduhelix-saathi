# Live AI Tutor + Simulation Library Implementation Plan

> **For agentic workers:** executed inline (owner handed over the how). Steps use checkboxes.

**Goal:** Every turn is a live LLM turn; simulations are found by meaning in a library teachers can improve.
**Architecture:** Pure `lib/engine/live.ts` (prompt + parse → `TurnOutput`), local embeddings in `lib/server/embed.ts`, library in SQLite (`lib/server/simulations.ts`), `/library` page + `/api/simulations/*`.
**Tech Stack:** Next.js 16, node:sqlite, @huggingface/transformers 4.3.2 (all-MiniLM-L6-v2 q8), Vitest.
**Spec:** docs/superpowers/specs/2026-11-30-live-tutor-design.md

## Global Constraints
- No new keys; `docker compose up` with no keys still works (scripted engine).
- TTS stays `eleven_v4`. No keys in code, logs or responses.
- UI contract `TurnOutput` unchanged (cards may carry `say:` values).

## Review Focus
- LLM returns malformed/partial JSON → child hears a safe fallback line, session not corrupted.
- Library search when the embedding model fails to load → keyword fallback, turn still answers.
- Saved/edited HTML with forbidden code → rejected (400), old version kept.
- `TEACHER_PIN` set → edits without the PIN are refused (401).
- A `sim.use` id from another language or a non-existent id → ignored, not shown.

### Task 1: Library schema, embeddings, search, versions
Files: `lib/server/db.ts` (migration 2), `lib/server/embed.ts`, `lib/server/simulations.ts`, `tests/simulations-library.test.ts`.
Produces: `embed(text): Promise<number[] | null>`, `setEmbedder(fn|null)` (tests), `searchSimulations({lang, query, limit}) → Hit[]`, `getSimulation(id)`, `saveSimulation({..., description, tags})`, `updateSimulation(id, patch, note)`, `listVersions(id)`, `revertSimulation(id, version)`.
Tests: search ranks by cosine with a fake embedder; keyword fallback when embedder returns null; update bumps version and stores the old html; revert restores; other language never returned.

### Task 2: Live turn engine
Files: `lib/engine/live.ts`, `lib/engine/types.ts` (session `chat`, `live`), `lib/plugins/config.ts` (task `live`), `tests/live.test.ts`.
Produces: `livePrompt(s, input, hits) → {system, user}`, `applyLiveReply(s, text, input, hits) → {out: TurnOutput, sim: SimRequest | null}`.
Tests: name captured; check correct → progress + stars on `topicDone`; cards become `say:` values; bad JSON → fallback line and listen; `sim.use` of an unknown id ignored; history capped.

### Task 3: Wire `/api/turn` and `/api/visual`
`/api/turn`: LLM available + text/card → live path (search library, call LLM, apply, start a draw job for `sim.new`, reuse near-duplicates). `/api/visual` accepts `simId`. Custom visual carries `simId`.
Tests: route-level with a fake plugin where practical; existing route tests stay green.

### Task 4: Library API + page
`GET /api/simulations?q=&lang=`, `GET/PATCH /api/simulations/[id]`, `POST /api/simulations/[id]/improve` (job) + `GET ?job=`, `POST /api/simulations/[id]/revert`. `/library` page with search, preview, edit, improve, history. PIN check.
Tests: PIN refusal, unsafe HTML refusal, PATCH bumps version.

### Task 5: Docker + deploy + live check
Bookworm-slim base, bake model, `serverExternalPackages`, README/.env.example (`TEACHER_PIN`). Rebuild, redeploy, test live by voice-like turns on saathi.eduhelix.com.
