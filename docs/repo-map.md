# Repo Map

## Purpose

Stream Topic Copilot is a local-only stream companion for managing a markdown topic plan during a session. It captures transcript events, analyzes chunks, and writes session artifacts for review and follow-up.

## Main Runtime Surfaces

- `src/server/index.ts`: process entrypoint and provider wiring
- `src/server/appService.ts`: session lifecycle, config updates, transcript assembly/chunking, analysis application, and artifact writes
- `src/server/domain/topics/markdownParser.ts`: supporting markdown parsing, including the required `# Context` block
- `src/server/domain/transcript/assembler.ts`: raw-hypothesis to committed-segment assembly
- `src/server/app.ts`: HTTP API and static asset serving
- `src/ui/main.js`: single-page UI for config, live session control, and history

## Config Model

- `data/config.default.json`: committed defaults that describe the safe local/mock baseline
- `data/config.local.json`: ignored operator-local runtime state written by the app
- `.env`: local environment overrides for providers, helpers, and paths
- `.env.example`: documented baseline environment values

`FileStore.loadConfig()` applies config layers in this order:

1. code defaults
2. committed default config
3. local operator config

Provider wiring is special-cased: runtime `.env` values remain the startup default for `sttProvider` and `analysisProvider`, and `data/config.local.json` only overrides them after an explicit in-app save marks those as local provider selections. This avoids legacy mock config files silently downgrading real-provider setups.

Relative `markdownFilePath` entries in config files resolve relative to the config file that declared them.

The supporting markdown contract is:

1. a title block such as `# Stream Topics`
2. a required `# Context` block with freeform prose
3. the `##` topic sections

`researchTriggerPhrases` lives in app config and drives the triggered deep-research card flow. Matching is boundary-based: triggers fire at the start of an utterance or after a strong clause boundary, with conservative word-boundary checks and no implicit `"I "` expansion for shorter configured phrases.

## Artifact Model

Per-session outputs live under `sessions/<session-id>/`.

High-signal artifacts:

- `session-recap.json`: best default source for “what happened?” and “what next?”
- `session-summary.json`: short structured summary for the session
- `session-recap.md`: markdown version of the recap
- `transcript.events.jsonl`: raw provider hypothesis log, including revisions and markers
- `transcript.committed.jsonl`: canonical committed transcript segments from the assembler
- `transcript.chunks.jsonl`: chunk history derived from committed transcript segments
- `analysis.responses.jsonl`: model output history
- `research.requests.jsonl`: triggered research prompt inputs
- `research.responses.jsonl`: triggered research model outputs
- `session.json`: complete session snapshot

Treat these as local artifacts, not committed source-of-truth project docs.

`SIGINT` and `SIGTERM` interrupt the live session. Once the server binds on startup, it recovers saved `active` sessions before serving API requests. Both paths commit any remaining saved transcript drafts, write a recap from existing analysis, and save the `interrupted` snapshot after writing the review artifacts. Interrupted sessions remain resumable. Recovery and shutdown do not start a new provider run.

Transcript flow is now split into three layers:

1. providers emit raw transcript hypotheses
2. the transcript assembler owns draft/revision/finalization logic
3. application features consume committed transcript segments by default

Research capture and chunking should not depend on provider revision details directly.

## Verification

- Normal code changes: `npm run verify`
- Integration-shape changes: also run `npm run build`
- Real audio, permissions, install, and live-provider validation remain operator-owned

## Repo-Contained Skill

- Skill path: `skills/latest-session/SKILL.md`
- Helper command: `npm run session:latest -- --json`

The helper resolves the most recently ended session, including interrupted sessions, and returns recap-first artifact metadata. It accepts `--session <id-or-path>` when a task needs a specific session.
