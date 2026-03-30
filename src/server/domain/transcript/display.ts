import type {
  CommittedTranscriptSegment,
  DisplayTranscriptLine,
  DisplayTranscriptState,
  TranscriptAssemblerState,
  TranscriptDraft
} from "../types.js";
import { isSuppressedTranscriptText } from "./text.js";

function toCommittedLine(segment: CommittedTranscriptSegment): DisplayTranscriptLine {
  return {
    key: `segment_${segment.segmentId}`,
    timestamp: segment.startedAt,
    text: segment.text,
    sourceId: segment.sourceId,
    sourceName: segment.sourceName,
    sourceKind: segment.sourceKind,
    draft: false
  };
}

function toDraftLine(draft: TranscriptDraft): DisplayTranscriptLine {
  return {
    key: `draft_${draft.draftId}`,
    timestamp: draft.startedAt,
    text: draft.text,
    sourceId: draft.sourceId,
    sourceName: draft.sourceName,
    sourceKind: draft.sourceKind,
    draft: true
  };
}

export function createEmptyDisplayTranscript(): DisplayTranscriptState {
  return {
    committedLines: [],
    activeLines: [],
    revision: 0
  };
}

export function buildDisplayTranscript(state: TranscriptAssemblerState): DisplayTranscriptState {
  return {
    committedLines: state.committedSegments
      .filter((segment) => segment.text.trim() && !isSuppressedTranscriptText(segment.text))
      .map(toCommittedLine),
    activeLines: state.activeDrafts
      .filter((draft) => draft.text.trim() && !isSuppressedTranscriptText(draft.text))
      .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
      .map(toDraftLine),
    revision: state.revision
  };
}
