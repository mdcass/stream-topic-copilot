import { describe, expect, it } from "vitest";

import {
  deriveCurrentTopicSelection,
  deriveVisibleRootTopics,
  shouldDeferLiveMarkdownRender,
  topicHasUnresolvedDescendants
} from "../src/ui/liveTopics.js";
import type { LiveTopicRecord } from "../src/ui/liveTopics.js";

function topic(overrides: Partial<LiveTopicRecord> = {}): LiveTopicRecord {
  return {
    id: "topic",
    section: "Priority",
    parentId: null,
    children: [],
    currentState: "pending",
    lastUpdatedAt: null,
    originalOrder: 0,
    ...overrides
  };
}

describe("live topic helpers", () => {
  it("treats pending child beats as unresolved descendants", () => {
    const topics = {
      root: topic({ id: "root", children: ["child-covered", "child-pending"], currentState: "covered" }),
      "child-covered": topic({ id: "child-covered", parentId: "root", currentState: "covered", originalOrder: 1 }),
      "child-pending": topic({ id: "child-pending", parentId: "root", currentState: "pending", originalOrder: 2 })
    };

    expect(topicHasUnresolvedDescendants(topics.root, topics)).toBe(true);
  });

  it("keeps a covered parent branch visible while any child remains unresolved", () => {
    const nowMs = Date.parse("2026-04-10T12:00:00.000Z");
    const topics = {
      root: topic({
        id: "root",
        children: ["child-covered", "child-pending"],
        currentState: "covered",
        lastUpdatedAt: "2026-04-10T11:58:00.000Z"
      }),
      "child-covered": topic({ id: "child-covered", parentId: "root", currentState: "covered", originalOrder: 1 }),
      "child-pending": topic({ id: "child-pending", parentId: "root", currentState: "pending", originalOrder: 2 })
    };

    expect(deriveVisibleRootTopics(topics, nowMs, 60_000).map((entry) => entry.id)).toEqual(["root"]);
  });

  it("hides a fully resolved branch after the completion timeout", () => {
    const nowMs = Date.parse("2026-04-10T12:00:00.000Z");
    const topics = {
      root: topic({
        id: "root",
        children: ["child-covered"],
        currentState: "covered",
        lastUpdatedAt: "2026-04-10T11:58:00.000Z"
      }),
      "child-covered": topic({ id: "child-covered", parentId: "root", currentState: "covered", originalOrder: 1 })
    };

    expect(deriveVisibleRootTopics(topics, nowMs, 60_000)).toEqual([]);
  });

  it("keeps sticky focus on the unresolved branch even when another root has a prompt", () => {
    const nowMs = Date.parse("2026-04-10T12:00:00.000Z");
    const topics = {
      alpha: topic({
        id: "alpha",
        children: ["alpha-child"],
        currentState: "covered",
        lastUpdatedAt: "2026-04-10T11:58:00.000Z",
        originalOrder: 0
      }),
      "alpha-child": topic({ id: "alpha-child", parentId: "alpha", currentState: "partial", originalOrder: 1 }),
      beta: topic({
        id: "beta",
        children: ["beta-child"],
        currentState: "partial",
        lastUpdatedAt: "2026-04-10T11:59:30.000Z",
        originalOrder: 2
      }),
      "beta-child": topic({ id: "beta-child", parentId: "beta", currentState: "covered", originalOrder: 3 })
    };

    const selection = deriveCurrentTopicSelection({
      topicsById: topics,
      promptBackedRootTopicIds: ["beta"],
      stickyState: {
        rootTopicId: "alpha",
        expiresAt: nowMs + 10_000
      },
      nowMs,
      cleanupMs: 60_000,
      stickyMs: 90_000
    });

    expect(selection.currentTopicId).toBe("alpha");
    expect(selection.stickyState.rootTopicId).toBe("alpha");
  });

  it("continues unresolved priority roots before prompt-backed fallback roots", () => {
    const nowMs = Date.parse("2026-04-10T12:00:00.000Z");
    const topics = {
      intro: topic({
        id: "intro",
        section: "Priority",
        children: ["intro-child"],
        currentState: "covered",
        lastUpdatedAt: "2026-04-10T11:59:30.000Z",
        originalOrder: 0
      }),
      "intro-child": topic({
        id: "intro-child",
        section: "Priority",
        parentId: "intro",
        currentState: "covered",
        lastUpdatedAt: "2026-04-10T11:59:30.000Z",
        originalOrder: 1
      }),
      nextPriority: topic({
        id: "nextPriority",
        section: "Priority",
        children: ["nextPriority-child"],
        currentState: "pending",
        originalOrder: 2
      }),
      "nextPriority-child": topic({
        id: "nextPriority-child",
        section: "Priority",
        parentId: "nextPriority",
        currentState: "pending",
        originalOrder: 3
      }),
      fallback: topic({
        id: "fallback",
        section: "Fallback",
        children: ["fallback-child"],
        currentState: "partial",
        lastUpdatedAt: "2026-04-10T11:59:50.000Z",
        originalOrder: 4
      }),
      "fallback-child": topic({
        id: "fallback-child",
        section: "Fallback",
        parentId: "fallback",
        currentState: "covered",
        originalOrder: 5
      })
    };

    const selection = deriveCurrentTopicSelection({
      topicsById: topics,
      promptBackedRootTopicIds: ["fallback"],
      preferredRootSection: "Priority",
      stickyState: {
        rootTopicId: null,
        expiresAt: null
      },
      nowMs,
      cleanupMs: 60_000,
      stickyMs: 90_000
    });

    expect(selection.currentTopicId).toBe("nextPriority");
  });

  it("defers live markdown rerender while the open dropdown topic still exists", () => {
    const topics = {
      root: topic({ id: "root", children: [], currentState: "pending" })
    };

    expect(shouldDeferLiveMarkdownRender("root", topics)).toBe(true);
    expect(shouldDeferLiveMarkdownRender("missing", topics)).toBe(false);
    expect(shouldDeferLiveMarkdownRender(null, topics)).toBe(false);
  });
});
