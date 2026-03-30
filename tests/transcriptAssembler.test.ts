import { describe, expect, it } from "vitest";

import {
  applyRawTranscriptHypothesis,
  commitIdleTranscriptDrafts,
  createEmptyTranscriptAssemblerState,
  forceCommitAllTranscriptDrafts
} from "../src/server/domain/transcript/assembler.js";
import type { RawTranscriptHypothesis } from "../src/server/domain/types.js";

function hypothesis(
  id: string,
  timestamp: string,
  text: string,
  operation: RawTranscriptHypothesis["operation"],
  overrides: Partial<RawTranscriptHypothesis> = {}
): RawTranscriptHypothesis {
  return {
    id,
    timestamp,
    text,
    operation,
    sourceId: overrides.sourceId ?? "src_1",
    sourceName: overrides.sourceName ?? "Mock Studio Mic",
    sourceKind: overrides.sourceKind ?? "microphone",
    ...overrides
  };
}

describe("transcript assembler", () => {
  it("revises the active draft without committing it", () => {
    const state = createEmptyTranscriptAssemblerState();

    applyRawTranscriptHypothesis(state, hypothesis("raw_1", "2026-03-16T10:00:00.000Z", "hello wor", "start"));
    const result = applyRawTranscriptHypothesis(state, hypothesis("raw_2", "2026-03-16T10:00:01.000Z", "hello world", "revise"));

    expect(result.committedSegments).toHaveLength(0);
    expect(state.committedSegments).toHaveLength(0);
    expect(state.activeDrafts).toHaveLength(1);
    expect(state.activeDrafts[0].text).toBe("hello world");
    expect(state.activeDrafts[0].rawHypothesisIds).toEqual(["raw_1", "raw_2"]);
  });

  it("commits the previous draft when a new start arrives for the same source", () => {
    const state = createEmptyTranscriptAssemblerState();

    applyRawTranscriptHypothesis(state, hypothesis("raw_1", "2026-03-16T10:00:00.000Z", "first thought", "start"));
    const result = applyRawTranscriptHypothesis(state, hypothesis("raw_2", "2026-03-16T10:00:05.000Z", "second thought", "start"));

    expect(result.committedSegments).toHaveLength(1);
    expect(result.committedSegments[0].text).toBe("first thought");
    expect(state.committedSegments.map((segment) => segment.text)).toEqual(["first thought"]);
    expect(state.activeDrafts[0].text).toBe("second thought");
  });

  it("commits a final hypothesis immediately", () => {
    const state = createEmptyTranscriptAssemblerState();

    const result = applyRawTranscriptHypothesis(state, hypothesis("raw_1", "2026-03-16T10:00:00.000Z", "wrapped up", "final"));

    expect(result.committedSegments).toHaveLength(1);
    expect(result.committedSegments[0].text).toBe("wrapped up");
    expect(state.activeDrafts).toHaveLength(0);
  });

  it("commits an idle draft after the timeout", () => {
    const state = createEmptyTranscriptAssemblerState();

    applyRawTranscriptHypothesis(state, hypothesis("raw_1", "2026-03-16T10:00:00.000Z", "lingering draft", "start"));
    const committed = commitIdleTranscriptDrafts(state, "2026-03-16T10:00:05.100Z", 5_000);

    expect(committed).toHaveLength(1);
    expect(committed[0].text).toBe("lingering draft");
    expect(state.activeDrafts).toHaveLength(0);
  });

  it("maintains independent drafts per source", () => {
    const state = createEmptyTranscriptAssemblerState();

    applyRawTranscriptHypothesis(state, hypothesis("raw_1", "2026-03-16T10:00:00.000Z", "mic draft", "start", {
      sourceId: "mic",
      sourceName: "Mic"
    }));
    applyRawTranscriptHypothesis(state, hypothesis("raw_2", "2026-03-16T10:00:01.000Z", "discord draft", "start", {
      sourceId: "discord",
      sourceName: "Discord",
      sourceKind: "native-app-audio"
    }));

    expect(state.activeDrafts).toHaveLength(2);
    expect(state.activeDrafts.map((draft) => draft.sourceId)).toEqual(["mic", "discord"]);
  });

  it("keeps marker hypotheses raw but never commits them as transcript segments", () => {
    const state = createEmptyTranscriptAssemblerState();

    applyRawTranscriptHypothesis(state, hypothesis("raw_1", "2026-03-16T10:00:00.000Z", "hello there", "start"));
    const result = applyRawTranscriptHypothesis(state, hypothesis("raw_2", "2026-03-16T10:00:04.000Z", "[BLANK_AUDIO]", "marker"));

    expect(state.recentRawHypotheses).toHaveLength(2);
    expect(result.committedSegments).toHaveLength(1);
    expect(result.committedSegments[0].text).toBe("hello there");
    expect(state.committedSegments).toHaveLength(1);
  });

  it("force-commits all remaining drafts", () => {
    const state = createEmptyTranscriptAssemblerState();

    applyRawTranscriptHypothesis(state, hypothesis("raw_1", "2026-03-16T10:00:00.000Z", "mic draft", "start", {
      sourceId: "mic",
      sourceName: "Mic"
    }));
    applyRawTranscriptHypothesis(state, hypothesis("raw_2", "2026-03-16T10:00:01.000Z", "discord draft", "start", {
      sourceId: "discord",
      sourceName: "Discord",
      sourceKind: "native-app-audio"
    }));

    const committed = forceCommitAllTranscriptDrafts(state, "2026-03-16T10:00:02.000Z");

    expect(committed.map((segment) => segment.text)).toEqual(["mic draft", "discord draft"]);
    expect(state.activeDrafts).toHaveLength(0);
  });
});
