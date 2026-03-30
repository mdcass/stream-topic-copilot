import { describe, expect, it } from "vitest";

import { createEmptyTranscriptAssemblerState } from "../src/server/domain/transcript/assembler.js";
import { createEmptyDisplayTranscript } from "../src/server/domain/transcript/display.js";
import { parseTopicsMarkdown } from "../src/server/domain/topics/markdownParser.js";
import { buildProposedMarkdown } from "../src/server/domain/topics/proposedMarkdown.js";
import {
  createEmptySessionRecap,
  createEmptySessionSummary,
  type SessionSnapshot,
  type TopicRecord
} from "../src/server/domain/types.js";

function createSessionFromMarkdown(markdown: string): SessionSnapshot {
  const document = parseTopicsMarkdown(markdown);
  const topics: Record<string, TopicRecord> = Object.fromEntries(
    Object.values(document.topics).map((topic) => [
      topic.id,
      {
        ...topic,
        currentState: topic.checkbox ? "covered" : "pending",
        directState: null,
        stateSetBy: "inferred",
        confidenceAtLastChange: null,
        evidenceRefs: [],
        lastUpdatedAt: null
      }
    ])
  );

  return {
    id: "2026-03-14-abcd",
    sourceMarkdownPath: "/tmp/topics.md",
    sourceSnapshotPath: "/tmp/source-topics.md",
    sourceContentHash: "hash",
    startedAt: "2026-03-14T09:00:00.000Z",
    endedAt: null,
    sttProvider: "mock",
    analysisProvider: "mock",
    captureSources: [],
    status: "active",
    transcript: createEmptyTranscriptAssemblerState(),
    displayTranscript: createEmptyDisplayTranscript(),
    latestAnalysisAt: null,
    proposedMarkdownPath: "/tmp/proposed-final.md",
    liveTranscriptPath: "/tmp/live-transcript.txt",
    recordedAudioPath: null,
    recordedAudioPaths: {},
    approximateTranscriptSrtPath: "/tmp/transcript.approx.srt",
    finalTranscriptSrtPath: null,
    chunkSensitivity: "medium",
    document,
    topics,
    chunks: [],
    analyses: [],
    suggestions: {
      activeTopics: [],
      elaborationStarters: [],
      adjacentNextTopics: [],
      recoveryPrompts: []
    },
    livePrompts: [],
    researchItems: [],
    offTopicObservations: [],
    sessionSummary: createEmptySessionSummary(),
    revisitableThemes: [],
    sessionRecap: createEmptySessionRecap(),
    warnings: [],
    pendingDecisions: [],
    actionHistory: [],
    passCount: 0,
    sourceMonitors: {},
    lastError: null,
    resumeWarning: null
  };
}

describe("topic markdown parsing", () => {
  it("parses section headings, parent topics, and child beats", () => {
    const document = parseTopicsMarkdown(`# Stream Topics

# Context

Streaming gameplay of TerraFirmaGreg in Minecraft.

## Priority
- [ ] New PC build <!-- id: tp_001 -->
  - Cooling issue <!-- id: tp_001_a -->
  - Cable routing regret
`);

    expect(document.sections).toHaveLength(1);
    expect(document.context.text).toContain("TerraFirmaGreg");
    expect(document.topics.tp_001.text).toBe("New PC build");
    expect(document.topics.tp_001.children).toHaveLength(2);
    expect(document.topics.tp_001_a.parentId).toBe("tp_001");
    expect(document.topicIds[2]).toMatch(/^tp_/);
  });

  it("requires a # Context section before topic sections", () => {
    expect(() => parseTopicsMarkdown(`# Stream Topics

## Priority
- [ ] Missing context
`)).toThrow("# Context");
  });
});

describe("proposed markdown generation", () => {
  it("moves covered and dismissed topics into appended sections", () => {
    const session = createSessionFromMarkdown(`# Stream Topics

# Context

Streaming gameplay of TerraFirmaGreg in Minecraft.

## Priority
- [ ] New PC build <!-- id: tp_001 -->
  - Cooling issue <!-- id: tp_001_a -->

## Fallback
- [ ] Weird developer habits <!-- id: tp_002 -->
`);

    session.topics.tp_001.currentState = "covered";
    session.topics.tp_001.directState = "covered";
    session.topics.tp_002.currentState = "dismissed";
    session.topics.tp_002.directState = "dismissed";

    const output = buildProposedMarkdown(session);

    expect(output).toContain("## Done");
    expect(output).toContain("- [x] New PC build <!-- id: tp_001; covered: 2026-03-14-abcd -->");
    expect(output).toContain("## Touched This Session");
    expect(output).toContain("## Dismissed");
    expect(output).toContain("- [-] Weird developer habits <!-- id: tp_002; dismissed -->");
    expect(output).not.toContain("## Priority\n- [ ] New PC build");
  });

  it("surfaces partial progress both inline and in the touched summary", () => {
    const session = createSessionFromMarkdown(`# Stream Topics

# Context

Streaming gameplay of TerraFirmaGreg in Minecraft.

## Priority
- [ ] Reliable AI for coding work <!-- id: tp_reliable -->
  - Reliable means hands-off results <!-- id: tp_definition -->
`);

    session.topics.tp_reliable.currentState = "partial";
    session.topics.tp_reliable.directState = "partial";
    session.topics.tp_definition.currentState = "partial";
    session.topics.tp_definition.directState = "partial";

    const output = buildProposedMarkdown(session);

    expect(output).toContain("- [~] Reliable AI for coding work <!-- id: tp_reliable; partial: 2026-03-14-abcd -->");
    expect(output).toContain("## Touched This Session");
    expect(output).toContain("  - [~] Reliable means hands-off results <!-- id: tp_definition; partial: 2026-03-14-abcd -->");
  });
});
