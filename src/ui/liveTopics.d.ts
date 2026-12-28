export interface LiveTopicRecord {
  id: string;
  section?: string;
  parentId: string | null;
  children: string[];
  currentState: "pending" | "partial" | "covered" | "snoozed" | "dismissed";
  lastUpdatedAt: string | null;
  originalOrder: number;
}

export interface StickyTopicState {
  rootTopicId: string | null;
  expiresAt: number | null;
}

export function isCompletedTopicHidden(topic: LiveTopicRecord | null | undefined, nowMs: number, cleanupMs: number): boolean;
export function isTopicVisibleInLive(topic: LiveTopicRecord | null | undefined, nowMs: number, cleanupMs: number): boolean;
export function topicHasUnresolvedDescendants(topic: LiveTopicRecord | null | undefined, topicsById: Record<string, LiveTopicRecord>, visited?: Set<string>): boolean;
export function isRootTopicVisibleInLive(topic: LiveTopicRecord | null | undefined, topicsById: Record<string, LiveTopicRecord>, nowMs: number, cleanupMs: number): boolean;
export function isTopicRenderableInLive(topic: LiveTopicRecord | null | undefined, topicsById: Record<string, LiveTopicRecord>, nowMs: number, cleanupMs: number): boolean;
export function deriveVisibleRootTopics(topicsById: Record<string, LiveTopicRecord>, nowMs: number, cleanupMs: number): LiveTopicRecord[];
export function deriveCurrentTopicSelection(input: {
  topicsById: Record<string, LiveTopicRecord>;
  promptBackedRootTopicIds: string[];
  preferredRootSection?: string;
  stickyState: StickyTopicState;
  nowMs: number;
  cleanupMs: number;
  stickyMs: number;
}): {
  currentTopicId: string | null;
  stickyState: StickyTopicState;
};
export function shouldDeferLiveMarkdownRender(openTopicDropdownTopicId: string | null, topicsById: Record<string, LiveTopicRecord> | null | undefined): boolean;
