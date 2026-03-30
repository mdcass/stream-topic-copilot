const MARKER_PATTERN = /^(?:\[[^\]]+\]|\([^)]+\))$/;

const ALWAYS_SUPPRESSED_MARKERS = new Set([
  "[blank_audio]",
  "[typing]",
  "(typing)",
  "[start speaking]"
]);

function normalizeMarker(text: string): string {
  return text.trim().toLowerCase();
}

export function normalizeTranscriptLineText(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "";
  }

  if (MARKER_PATTERN.test(normalized)) {
    return "";
  }

  if (!/[A-Za-z0-9]/.test(normalized)) {
    return "";
  }

  return normalized;
}

export function transcriptTextQualityScore(text: string): number {
  const normalized = normalizeTranscriptLineText(text);
  if (!normalized) {
    return 0;
  }

  let score = normalized.length;
  if (/[.!?]["']?$/.test(normalized)) {
    score += 12;
  }
  if (!/\.\.\.$/.test(normalized)) {
    score += 6;
  }
  if (/\b[A-Za-z]{4,}\b/.test(normalized)) {
    score += 4;
  }
  return score;
}

export function isMarkerText(text: string): boolean {
  return MARKER_PATTERN.test(text.trim());
}

export function isSuppressedTranscriptText(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) {
    return true;
  }

  if (ALWAYS_SUPPRESSED_MARKERS.has(normalizeMarker(normalized))) {
    return true;
  }

  return normalizeTranscriptLineText(normalized).length === 0;
}
