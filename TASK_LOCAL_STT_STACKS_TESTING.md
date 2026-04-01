# Local STT Stacks Testing Task

## Goal

Evaluate open-source local speech-to-text stacks for this app with **live inference speed and transcript stability** as first-class requirements.

This task is grounded in the transcript refactor now landed in commit `ba52954`:

- providers emit `RawTranscriptHypothesis`
- the assembler owns draft / revision / finalization logic
- app features consume `CommittedTranscriptSegment` by default

The purpose of this task is **not** only to compare raw transcript quality. The purpose is to determine which local STT stack gives the best overall runtime behavior for this app:

- low first-text latency
- low finalization latency
- low draft churn / rewrite noise
- good committed segment quality
- clean downstream behavior for chunking, research capture, and recap artifacts

## Current Ground Truth

Read these first before making changes:

- `README.md`
- `AGENTS.md`
- `docs/repo-map.md`
- `src/server/domain/transcript/assembler.ts`
- `src/server/providers/stt/providerTypes.ts`
- `src/server/providers/stt/whisperProvider.ts`
- `src/server/appService.ts`
- `tests/transcriptAssembler.test.ts`
- `tests/app.test.ts`

Important current facts:

- The assembler is implemented and is now the canonical boundary between provider hypotheses and committed transcript segments.
- `transcript.events.jsonl` is the raw hypothesis log.
- `transcript.committed.jsonl` is the canonical committed transcript artifact.
- Previous sessions are ephemeral and may be discarded.
- Backward compatibility for old session artifacts is **not** a priority for this task.
- Refactors to the current refactor are acceptable if they simplify provider integration or improve measurement.

## Working Assumptions

- This is a local-only app for two personal Apple Silicon laptops.
- Open-source local sidecars are acceptable if they materially improve live inference behavior.
- Avoid cloud dependencies.
- Do not spend time preserving old session compatibility unless a new change accidentally makes current-session behavior harder to test.
- Prefer contained, repeatable local validation. Ask before starting real operator-owned workflows, changing local config, or relying on live microphone / live provider setup.

## What We Are Testing

We are testing both:

1. **Provider quality**
2. **Provider contract fit with the assembler**

The best candidate is not necessarily the one with the absolute best text accuracy. The best candidate is the one that minimizes app complexity while preserving or improving live usability.

## Candidate Priority

Start with these in this order:

1. `sherpa-onnx`
2. `Moonshine` or a Moonshine-backed path if it can be integrated cleanly
3. `WhisperLiveKit`
4. current `whisper.cpp` baseline with any low-risk local tuning that affects live behavior

Optional follow-up candidates:

- bare `SimulStreaming`
- `WhisperKit`
- `Vosk`

Do not spend early cycles on batch-only or pseudo-streaming wrappers that just retranscribe rolling buffers unless they expose a much cleaner draft/final contract than the current baseline.

## Evaluation Criteria

Every candidate should be evaluated on the same dimensions.

| Dimension | What to measure | Why it matters |
| --- | --- | --- |
| Draft latency | time from audio arrival to first non-empty draft hypothesis | determines whether the UI feels live |
| Finalization latency | time from end-of-utterance or silence boundary to committed segment | determines usability for chunking and downstream automation |
| Draft churn | revisions per committed segment, character churn, replaced words | high churn recreates the old `replaceLast` pain under a different name |
| Commit quality | committed text correctness and sentence boundaries | affects chunking, research capture, and recap quality |
| Marker handling | silence / blank / non-speech handling | affects duplicate commits and transcript cleanliness |
| Resource cost | CPU, memory, thermal behavior on Apple Silicon | local viability matters more than theoretical model quality |
| Integration complexity | adapter code, sidecar complexity, install burden | this is a personal local app, not a platform |
| Contract fit | does the provider emit explicit partial/final/endpoint signals or require synthetic heuristics | this determines whether the assembler stays simple |

## Required Test Scenarios

Every candidate should be run through the same scenario set.

### Scenario A: steady monologue

- 30 to 60 seconds of normal continuous speech
- minimal pauses
- tests latency, draft churn, and long-utterance stability

### Scenario B: short phrases with pauses

- 10 to 20 short sentences
- 0.5 to 2 second pauses between them
- tests endpointing and commit timing

### Scenario C: self-correction

- speaker starts a thought, revises it mid-sentence, and finishes it
- tests whether drafts stabilize naturally without ugly downstream duplication

### Scenario D: trigger phrase plus follow-up

- include one or more configured `researchTriggerPhrases`
- tests whether research capture stays clean against real provider behavior

### Scenario E: marker / blank audio behavior

- intentional silence
- typing / non-speech
- abrupt cutoff
- tests whether marker-like events create duplicate or junk segments

### Scenario F: proper nouns and game-specific vocabulary

- includes stream-relevant names, titles, or jargon
- accuracy matters here because generic models often fail on this case

## Required Outputs

Each provider test run should produce:

- raw hypothesis artifact
- committed segment artifact
- chunk artifact
- short benchmark summary
- concise findings on contract fit

Recommended additions are acceptable if useful:

- `scripts/stt-bench/replay.ts`
- `scripts/stt-bench/compare.ts`
- `fixtures/stt/*.wav`
- `fixtures/stt/*.expected.md`
- `docs/benchmarks/local-stt-YYYY-MM-DD.md`
- provider-specific setup notes under `docs/`

If the artifact shape changes in a useful way, update docs in the same task.

## Strong Recommendation On Test Strategy

Do this in two stages.

### Stage 1: deterministic replay

First build a deterministic replay harness that feeds known audio or known hypothesis timelines into the app and records:

- first draft seen
- final commit seen
- number of revisions
- committed text
- chunk output
- research capture output

This lets agents compare providers without depending on manual live testing for every iteration.

### Stage 2: bounded live validation

After deterministic replay is in place, do a small amount of live validation for speed and “feel”:

- one short monologue
- one short pause-heavy run
- one self-correction run

Keep live testing small and explicit.

## Refactors That Are In Scope

The current assembler is the right direction, but it is not sacred. Refactors are acceptable if they improve provider integration or measurement.

In-scope examples:

- widening `RawTranscriptHypothesis`
- adding provider-native endpoint metadata
- adding segment timing or provider segment IDs
- distinguishing `draft`, `final`, `marker`, and `endpoint` more clearly
- moving any lingering live-text heuristics out of feature code and into assembler or provider adapters
- adding benchmark instrumentation to `AppService` or provider adapters
- simplifying or replacing current `whisper.cpp` overlap heuristics if a better provider makes them unnecessary

Out of scope:

- preserving legacy session compatibility
- polishing live-provider operator setup beyond what is needed for contained testing
- broad UI redesign unrelated to transcript behavior

## Contract Guidance For New Providers

Prefer providers that can be mapped to this shape cleanly:

- explicit draft/start signal when possible
- explicit revise signal when possible
- explicit final/endpoint signal when possible
- provider-native utterance or segment ID when available
- provider metadata preserved when it helps debugging

Avoid recreating old cross-layer rewrite logic.

If a provider only emits rolling transcript snapshots:

- isolate snapshot-to-hypothesis conversion inside the provider adapter
- do not leak snapshot rewrite logic into `AppService`, research capture, or chunking

## Deliverables

At minimum, the overall task should leave behind:

1. a deterministic comparison path for local STT providers
2. at least one non-`whisper.cpp` provider integrated enough to compare
3. benchmark notes grounded in artifacts, not only subjective impressions
4. a recommendation on whether to keep the current assembler contract as-is, widen it, or simplify it

## Suggested Agent Split

Use separate agents with disjoint ownership where possible.

### Agent 1: Benchmark Harness

Owner:

- `scripts/stt-bench/*`
- `fixtures/stt/*`
- comparison docs

Mission:

- build deterministic replay tooling
- define comparison output format
- do not change provider implementations unless required for harness hooks

Copy-paste prompt:

```text
You own the benchmark harness for local STT provider evaluation.

Context:
- The transcript assembler already exists.
- Providers now emit RawTranscriptHypothesis and the app consumes committed transcript segments.
- This repo is local only and old sessions are disposable.

Your scope:
- add deterministic replay tooling under scripts/stt-bench/
- add any fixtures needed under fixtures/stt/
- add a concise benchmark output format, ideally a markdown summary plus machine-readable JSON

Goals:
- compare draft latency, finalization latency, draft churn, committed text, chunking output, and research capture output
- make it easy to run the same scenarios against multiple providers

Constraints:
- do not start real live provider workflows without explicit permission
- do not revert other edits
- keep docs updated if commands or artifacts change

Deliver:
- code changes
- how to run the harness
- which files you changed
```

### Agent 2: `sherpa-onnx` Integration

Owner:

- `src/server/providers/stt/sherpa*.ts`
- any provider-specific helper scripts or docs

Mission:

- integrate a speed-first local streaming provider
- preserve the assembler boundary
- expose provider-native finalization metadata if available

Copy-paste prompt:

```text
You own a sherpa-onnx local STT provider integration.

Context:
- The app now consumes RawTranscriptHypothesis -> assembler -> committed transcript segments.
- Live inference speed matters.
- Old sessions are disposable.

Your scope:
- add a new provider adapter for sherpa-onnx
- map provider events into RawTranscriptHypothesis cleanly
- preserve provider-native endpoint/final metadata where possible
- keep install/setup notes minimal and local-only

Goals:
- minimize synthetic rewrite heuristics
- produce stable committed segments quickly
- integrate cleanly with current chunking and research capture

Constraints:
- do not revert other edits
- do not require live operator workflows unless explicitly approved
- update docs if provider wiring or commands change

Deliver:
- code changes
- what contract mapping you chose
- known gaps or follow-up refactors
- which files you changed
```

### Agent 3: Whisper-Family Streaming Alternative

Owner:

- `src/server/providers/stt/whisperLive*.ts` or equivalent
- provider-specific docs

Mission:

- evaluate whether a Whisper-family stack can keep quality while reducing churn

Copy-paste prompt:

```text
You own a Whisper-family alternative provider evaluation, preferably WhisperLiveKit or the leanest comparable local stack.

Context:
- The old replaceLast-heavy path has been replaced by an assembler.
- We now want to test whether a different local Whisper-family stack gives better live behavior.
- Old sessions are disposable.

Your scope:
- add or prototype one Whisper-family provider path
- map its outputs into RawTranscriptHypothesis
- preserve provider-native utterance IDs, endpoint signals, and confidence/stability metadata if available

Goals:
- improve live speed and reduce draft churn relative to current whisper.cpp behavior
- keep downstream code simple

Constraints:
- do not revert other edits
- avoid pushing rewrite logic back into AppService
- update docs if commands or setup change

Deliver:
- code changes
- notes on latency/stability behavior
- any required contract refinements
- which files you changed
```

### Agent 4: Synthesis And Recommendation

Owner:

- benchmark summary doc
- decision memo

Mission:

- compare artifacts from the other workstreams
- recommend a provider and any contract changes

Copy-paste prompt:

```text
You own the comparison and decision memo for local STT stack testing.

Context:
- Multiple providers may now emit RawTranscriptHypothesis into the assembler.
- The app is local only.
- Live inference speed and transcript stability are top priorities.

Your scope:
- compare benchmark outputs and committed transcript artifacts
- identify which provider best fits the app
- recommend any changes to RawTranscriptHypothesis, the assembler, or provider adapters

Goals:
- prefer evidence from artifacts and benchmark output over subjective impressions
- explicitly call out tradeoffs between latency, stability, accuracy, and complexity

Deliver:
- concise recommendation
- major findings
- unresolved risks
- which files you changed
```

## Acceptance Criteria

This task is complete when:

- at least one new local STT stack has been tested against the assembler-backed flow
- deterministic replay exists or an equally repeatable comparison path exists
- comparison results include latency and stability, not just transcript text
- the app can show whether a provider reduces downstream complexity in practice
- docs describe any new setup, commands, or artifact shapes
- `npm run verify`
- `npm run build` when integration shape changes

## Preferred Final Output

The final recommendation should answer:

1. Which local STT stack should replace or supplement `whisper.cpp` for live use?
2. Does the current assembler contract need changes for that provider?
3. What evidence supports the choice?
4. What is the smallest next implementation step?
