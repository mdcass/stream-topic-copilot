import type {
  CommittedTranscriptSegment,
  RawTranscriptHypothesis,
  TranscriptAssemblerState,
  TranscriptDraft
} from "../types.js";
import { isMarkerText, normalizeTranscriptLineText, transcriptTextQualityScore } from "./text.js";

const COMPETING_SNAPSHOT_WINDOW_MS = 250;

function createSegmentId(state: TranscriptAssemblerState): string {
  return `seg_${String(state.committedSegments.length + 1).padStart(4, "0")}`;
}

function createDraftFromHypothesis(hypothesis: RawTranscriptHypothesis): TranscriptDraft {
  return {
    draftId: `draft_${hypothesis.id}`,
    sourceId: hypothesis.sourceId,
    sourceName: hypothesis.sourceName,
    sourceKind: hypothesis.sourceKind,
    text: hypothesis.text.replace(/\s+/g, " ").trim(),
    startedAt: hypothesis.timestamp,
    lastUpdatedAt: hypothesis.timestamp,
    rawHypothesisIds: [hypothesis.id],
    providerUtteranceId: hypothesis.providerUtteranceId ?? null,
    latestOperation: hypothesis.operation,
    finalHint: Boolean(hypothesis.isFinal) || hypothesis.operation === "final"
  };
}

function shouldCommitText(text: string): boolean {
  return normalizeTranscriptLineText(text).length > 0 && !isMarkerText(text);
}

function commitDraft(state: TranscriptAssemblerState, draft: TranscriptDraft, committedAt: string): CommittedTranscriptSegment | null {
  const text = normalizeTranscriptLineText(draft.text);
  if (!shouldCommitText(text)) {
    return null;
  }

  const segment: CommittedTranscriptSegment = {
    segmentId: createSegmentId(state),
    sourceId: draft.sourceId,
    sourceName: draft.sourceName,
    sourceKind: draft.sourceKind,
    text,
    startedAt: draft.startedAt,
    endedAt: draft.lastUpdatedAt,
    committedAt,
    rawHypothesisIds: draft.rawHypothesisIds.slice(),
    providerUtteranceId: draft.providerUtteranceId
  };
  state.committedSegments.push(segment);
  return segment;
}

function replaceDraft(state: TranscriptAssemblerState, nextDraft: TranscriptDraft): void {
  const index = state.activeDrafts.findIndex((draft) => draft.sourceId === nextDraft.sourceId);
  if (index >= 0) {
    state.activeDrafts[index] = nextDraft;
    return;
  }

  state.activeDrafts.push(nextDraft);
  state.activeDrafts.sort((left, right) => left.startedAt.localeCompare(right.startedAt));
}

function removeDraft(state: TranscriptAssemblerState, sourceId: string): TranscriptDraft | null {
  const index = state.activeDrafts.findIndex((draft) => draft.sourceId === sourceId);
  if (index < 0) {
    return null;
  }

  const [draft] = state.activeDrafts.splice(index, 1);
  return draft;
}

function appendRecentRawHypothesis(state: TranscriptAssemblerState, hypothesis: RawTranscriptHypothesis, recentLimit: number): void {
  state.recentRawHypotheses.push(hypothesis);
  if (recentLimit > 0 && state.recentRawHypotheses.length > recentLimit) {
    state.recentRawHypotheses.splice(0, state.recentRawHypotheses.length - recentLimit);
  }
}

function reviseDraft(existingDraft: TranscriptDraft, hypothesis: RawTranscriptHypothesis): TranscriptDraft {
  const text = hypothesis.text.replace(/\s+/g, " ").trim();
  return {
    ...existingDraft,
    draftId: existingDraft.draftId,
    sourceName: hypothesis.sourceName,
    sourceKind: hypothesis.sourceKind,
    text,
    lastUpdatedAt: hypothesis.timestamp,
    rawHypothesisIds: [...existingDraft.rawHypothesisIds, hypothesis.id],
    providerUtteranceId: hypothesis.providerUtteranceId ?? existingDraft.providerUtteranceId,
    latestOperation: hypothesis.operation,
    finalHint: existingDraft.finalHint || Boolean(hypothesis.isFinal) || hypothesis.operation === "final"
  };
}

function shouldTreatAsRevision(existingDraft: TranscriptDraft | null, hypothesis: RawTranscriptHypothesis): boolean {
  if (!existingDraft) {
    return false;
  }

  if (hypothesis.operation === "revise" || hypothesis.operation === "final") {
    return true;
  }

  if (hypothesis.providerUtteranceId && existingDraft.providerUtteranceId === hypothesis.providerUtteranceId) {
    return true;
  }

  return false;
}

function isCompetingSnapshot(existingDraft: TranscriptDraft | null, hypothesis: RawTranscriptHypothesis): boolean {
  if (!existingDraft) {
    return false;
  }

  const existingTime = Date.parse(existingDraft.lastUpdatedAt);
  const nextTime = Date.parse(hypothesis.timestamp);
  if (Number.isNaN(existingTime) || Number.isNaN(nextTime)) {
    return false;
  }

  return Math.abs(nextTime - existingTime) <= COMPETING_SNAPSHOT_WINDOW_MS;
}

function mergeCompetingHypothesis(existingDraft: TranscriptDraft, hypothesis: RawTranscriptHypothesis): TranscriptDraft {
  const nextText = hypothesis.text.replace(/\s+/g, " ").trim();
  const existingScore = transcriptTextQualityScore(existingDraft.text);
  const nextScore = transcriptTextQualityScore(nextText);
  const preferNext = nextScore > existingScore;

  return {
    ...existingDraft,
    sourceName: hypothesis.sourceName,
    sourceKind: hypothesis.sourceKind,
    text: preferNext ? nextText : existingDraft.text,
    lastUpdatedAt: hypothesis.timestamp >= existingDraft.lastUpdatedAt ? hypothesis.timestamp : existingDraft.lastUpdatedAt,
    rawHypothesisIds: [...existingDraft.rawHypothesisIds, hypothesis.id],
    providerUtteranceId: hypothesis.providerUtteranceId ?? existingDraft.providerUtteranceId,
    latestOperation: preferNext ? hypothesis.operation : existingDraft.latestOperation,
    finalHint: existingDraft.finalHint || Boolean(hypothesis.isFinal) || hypothesis.operation === "final"
  };
}

export function createEmptyTranscriptAssemblerState(): TranscriptAssemblerState {
  return {
    recentRawHypotheses: [],
    activeDrafts: [],
    committedSegments: [],
    revision: 0
  };
}

export function applyRawTranscriptHypothesis(
  state: TranscriptAssemblerState,
  hypothesis: RawTranscriptHypothesis,
  options?: { recentLimit?: number; }
): { committedSegments: CommittedTranscriptSegment[]; } {
  const recentLimit = options?.recentLimit ?? Number.POSITIVE_INFINITY;
  appendRecentRawHypothesis(state, hypothesis, recentLimit);

  const committedSegments: CommittedTranscriptSegment[] = [];
  const existingDraft = state.activeDrafts.find((draft) => draft.sourceId === hypothesis.sourceId) ?? null;

  if (hypothesis.operation === "marker") {
    if (isCompetingSnapshot(existingDraft, hypothesis)) {
      return { committedSegments };
    }

    const removedDraft = removeDraft(state, hypothesis.sourceId);
    if (removedDraft) {
      const committed = commitDraft(state, removedDraft, hypothesis.timestamp);
      if (committed) {
        committedSegments.push(committed);
      }
      state.revision += 1;
    }
    return { committedSegments };
  }

  if (hypothesis.operation === "start" && isCompetingSnapshot(existingDraft, hypothesis)) {
    const nextDraft = mergeCompetingHypothesis(existingDraft as TranscriptDraft, hypothesis);
    replaceDraft(state, nextDraft);
    state.revision += 1;
    return { committedSegments };
  }

  if (shouldTreatAsRevision(existingDraft, hypothesis)) {
    const nextDraft = reviseDraft(existingDraft ?? createDraftFromHypothesis(hypothesis), hypothesis);
    replaceDraft(state, nextDraft);
    state.revision += 1;

    if (hypothesis.operation === "final" || hypothesis.isFinal) {
      removeDraft(state, hypothesis.sourceId);
      const committed = commitDraft(state, nextDraft, hypothesis.timestamp);
      if (committed) {
        committedSegments.push(committed);
      }
      state.revision += 1;
    }

    return { committedSegments };
  }

  if (existingDraft) {
    removeDraft(state, hypothesis.sourceId);
    const committed = commitDraft(state, existingDraft, hypothesis.timestamp);
    if (committed) {
      committedSegments.push(committed);
    }
  }

  const nextDraft = createDraftFromHypothesis(hypothesis);
  replaceDraft(state, nextDraft);
  state.revision += 1;

  if (hypothesis.operation === "final" || hypothesis.isFinal) {
    removeDraft(state, hypothesis.sourceId);
    const committed = commitDraft(state, nextDraft, hypothesis.timestamp);
    if (committed) {
      committedSegments.push(committed);
    }
    state.revision += 1;
  }

  return { committedSegments };
}

export function commitIdleTranscriptDrafts(
  state: TranscriptAssemblerState,
  timestamp: string,
  idleMs: number
): CommittedTranscriptSegment[] {
  const committedSegments: CommittedTranscriptSegment[] = [];
  const cutoff = Date.parse(timestamp) - idleMs;

  for (const draft of state.activeDrafts.slice()) {
    if (Date.parse(draft.lastUpdatedAt) > cutoff) {
      continue;
    }

    removeDraft(state, draft.sourceId);
    const committed = commitDraft(state, draft, timestamp);
    if (committed) {
      committedSegments.push(committed);
    }
  }

  if (committedSegments.length > 0) {
    state.revision += 1;
  }

  return committedSegments;
}

export function forceCommitAllTranscriptDrafts(
  state: TranscriptAssemblerState,
  timestamp: string
): CommittedTranscriptSegment[] {
  const committedSegments: CommittedTranscriptSegment[] = [];

  for (const draft of state.activeDrafts.slice()) {
    removeDraft(state, draft.sourceId);
    const committed = commitDraft(state, draft, timestamp);
    if (committed) {
      committedSegments.push(committed);
    }
  }

  if (committedSegments.length > 0) {
    state.revision += 1;
  }

  return committedSegments;
}

export function rebuildTranscriptAssemblerState(
  hypotheses: RawTranscriptHypothesis[],
  options?: { recentLimit?: number; idleCommitMs?: number; }
): TranscriptAssemblerState {
  const state = createEmptyTranscriptAssemblerState();

  for (const hypothesis of hypotheses) {
    applyRawTranscriptHypothesis(state, hypothesis, { recentLimit: options?.recentLimit });
    if (options?.idleCommitMs) {
      commitIdleTranscriptDrafts(state, hypothesis.timestamp, options.idleCommitMs);
    }
  }

  return state;
}
