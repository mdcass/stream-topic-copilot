import { describe, expect, it } from "vitest";

import { createEmptyTranscriptAssemblerState } from "../src/server/domain/transcript/assembler.js";
import { buildDisplayTranscript } from "../src/server/domain/transcript/display.js";
import type { TranscriptAssemblerState } from "../src/server/domain/types.js";

function createState(): TranscriptAssemblerState {
  return createEmptyTranscriptAssemblerState();
}

describe("transcript display projection", () => {
  it("renders committed segments before active drafts", () => {
    const state = createState();
    state.committedSegments.push({
      segmentId: "seg_1",
      sourceId: "src_1",
      sourceName: "Streamer Mic",
      sourceKind: "microphone",
      text: "Settled line.",
      startedAt: "2026-03-16T10:00:00.000Z",
      endedAt: "2026-03-16T10:00:01.000Z",
      committedAt: "2026-03-16T10:00:02.000Z",
      rawHypothesisIds: ["raw_1"],
      providerUtteranceId: null
    });
    state.activeDrafts.push({
      draftId: "draft_1",
      sourceId: "src_1",
      sourceName: "Streamer Mic",
      sourceKind: "microphone",
      text: "Live draft",
      startedAt: "2026-03-16T10:00:03.000Z",
      lastUpdatedAt: "2026-03-16T10:00:04.000Z",
      rawHypothesisIds: ["raw_2"],
      providerUtteranceId: null,
      latestOperation: "start",
      finalHint: false
    });

    const display = buildDisplayTranscript(state);

    expect(display.committedLines).toHaveLength(1);
    expect(display.committedLines[0].draft).toBe(false);
    expect(display.activeLines).toHaveLength(1);
    expect(display.activeLines[0].draft).toBe(true);
    expect(display.activeLines[0].text).toBe("Live draft");
  });

  it("supports multiple simultaneous drafts", () => {
    const state = createState();
    state.activeDrafts.push({
      draftId: "draft_1",
      sourceId: "src_1",
      sourceName: "Streamer Mic",
      sourceKind: "microphone",
      text: "Mic draft",
      startedAt: "2026-03-16T10:00:03.000Z",
      lastUpdatedAt: "2026-03-16T10:00:04.000Z",
      rawHypothesisIds: ["raw_2"],
      providerUtteranceId: null,
      latestOperation: "start",
      finalHint: false
    });
    state.activeDrafts.push({
      draftId: "draft_2",
      sourceId: "src_2",
      sourceName: "Discord",
      sourceKind: "native-app-audio",
      text: "Discord draft",
      startedAt: "2026-03-16T10:00:03.500Z",
      lastUpdatedAt: "2026-03-16T10:00:04.500Z",
      rawHypothesisIds: ["raw_3"],
      providerUtteranceId: null,
      latestOperation: "start",
      finalHint: false
    });

    const display = buildDisplayTranscript(state);

    expect(display.activeLines.map((line) => line.text)).toEqual(["Mic draft", "Discord draft"]);
  });

  it("suppresses placeholder marker text from committed and draft rows", () => {
    const state = createState();
    state.committedSegments.push({
      segmentId: "seg_1",
      sourceId: "src_1",
      sourceName: "Streamer Mic",
      sourceKind: "microphone",
      text: "[Start speaking]",
      startedAt: "2026-03-16T10:00:00.000Z",
      endedAt: "2026-03-16T10:00:00.000Z",
      committedAt: "2026-03-16T10:00:00.000Z",
      rawHypothesisIds: ["raw_1"],
      providerUtteranceId: null
    });
    state.activeDrafts.push({
      draftId: "draft_1",
      sourceId: "src_1",
      sourceName: "Streamer Mic",
      sourceKind: "microphone",
      text: "[BLANK_AUDIO]",
      startedAt: "2026-03-16T10:00:03.000Z",
      lastUpdatedAt: "2026-03-16T10:00:04.000Z",
      rawHypothesisIds: ["raw_2"],
      providerUtteranceId: null,
      latestOperation: "marker",
      finalHint: false
    });

    const display = buildDisplayTranscript(state);

    expect(display.committedLines).toHaveLength(0);
    expect(display.activeLines).toHaveLength(0);
  });

  it("suppresses punctuation-only filler from committed and draft rows", () => {
    const state = createState();
    state.committedSegments.push({
      segmentId: "seg_1",
      sourceId: "src_1",
      sourceName: "Streamer Mic",
      sourceKind: "microphone",
      text: ". .",
      startedAt: "2026-03-16T10:00:00.000Z",
      endedAt: "2026-03-16T10:00:00.000Z",
      committedAt: "2026-03-16T10:00:00.000Z",
      rawHypothesisIds: ["raw_1"],
      providerUtteranceId: null
    });
    state.activeDrafts.push({
      draftId: "draft_1",
      sourceId: "src_1",
      sourceName: "Streamer Mic",
      sourceKind: "microphone",
      text: ". .",
      startedAt: "2026-03-16T10:00:03.000Z",
      lastUpdatedAt: "2026-03-16T10:00:04.000Z",
      rawHypothesisIds: ["raw_2"],
      providerUtteranceId: null,
      latestOperation: "start",
      finalHint: false
    });

    const display = buildDisplayTranscript(state);

    expect(display.committedLines).toHaveLength(0);
    expect(display.activeLines).toHaveLength(0);
  });
});
