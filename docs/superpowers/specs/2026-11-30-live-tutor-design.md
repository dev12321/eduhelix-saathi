# Live AI tutor and a searchable simulation library

Date: 2026-11-30. Approved in chat by the owner.

## Why

Pre-written lessons scored by local rules break as soon as a child answers or asks
in their own way: a "why" question containing an answer word is marked correct, a
follow-up replays canned text, other follow-ups start a new lesson and drop the old
one. The demo must feel like a real conversation that adapts to each child.

## Goals

- When an LLM key is set, Claude (or the configured LLM) runs **every** conversation
  turn, with the recent conversation, the child's name, language and progress.
- Simulations are the only slow part. They live in a library that is searched by
  meaning before anything is drawn. A match shows at once; otherwise it is drawn in
  the background, saved with title, description and tags, and shown.
- A teacher/parent library page: search every simulation, preview it, edit its
  title/description/tags, improve it (instruction to the AI, or raw HTML), keep a
  version history and revert. Students always get the newest version.

## Non-goals

- No new paid service or key. No Postgres (SQLite stays, one container).
- No streaming replies today.

## Approaches considered

1. Keyword search (today) — misses rewordings.
2. Embeddings via a paid API (OpenAI/Voyage) — needs a second key; rejected.
3. Local embedding model (`Xenova/all-MiniLM-L6-v2`, q8, ~23 MB, Transformers.js),
   vectors in SQLite, cosine in JS — **chosen**. Claude writes the simulation's
   title/description/tags in English, so an English model is enough.
4. Postgres + pgvector — scales further, but a second container and a migration on
   deadline day; rejected for now.

## Design

- **Live turn** (`lib/engine/live.ts`, pure): builds the prompt from the session
  (last ~16 messages, name, language, topic, score) plus the top 5 library matches
  for what the child just said; parses the model's JSON reply into the existing
  `TurnOutput` shape so the UI is unchanged. Reply fields: `say`, `mood`, `name`,
  `topic {title, emoji, subject}`, `cards` (tapped card = saying its label),
  `check {correct}` when the child answered a question Saathi asked, `topicDone`,
  `sim` (`{use: id}` or `{new: {title, description, tags, idea}}`), `visual`
  (built-in maths kinds), `listen`.
- **Progress**: checks are counted per topic; `topicDone` records the lesson (stars,
  parent report) exactly like today's `LessonRecord`.
- **Actions** (start, repeat, slower, silence) stay scripted: instant, no AI.
- **No key**: today's scripted engine, unchanged (works with `docker compose up`).
- **Library**: migration adds `description`, `tags`, `embedding`, `version`,
  `updated_at` and a `simulation_versions` table. A "new" simulation whose
  description is ≥ 0.85 similar to an existing one in the same language reuses it.
  Embedding failure falls back to keyword matching; the library never breaks a turn.
- **Library page** `/library`: search + language filter, preview in the same
  sandboxed iframe, metadata edit, "Improve with AI" (background job, preview the
  draft, then save), raw HTML edit, history and revert. Every saved HTML passes the
  same safety filter as AI drawings. Editing needs `TEACHER_PIN` when that env var
  is set (the live site sets it); open when unset (local demo).
- **Docker**: base image moves to `node:22-bookworm-slim` (onnxruntime needs glibc);
  the model is downloaded at build time and served from the image, no network at run.

## Left to the builder

Prompt wording, page styling, similarity thresholds tuned on real phrasing.
