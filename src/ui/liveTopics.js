export function isCompletedTopicHidden(topic, nowMs, cleanupMs) {
  if (!topic || (topic.currentState !== "covered" && topic.currentState !== "dismissed") || !topic.lastUpdatedAt) {
    return false;
  }

  return nowMs - Date.parse(topic.lastUpdatedAt) >= cleanupMs;
}

export function isTopicVisibleInLive(topic, nowMs, cleanupMs) {
  return Boolean(topic) && !isCompletedTopicHidden(topic, nowMs, cleanupMs);
}

export function topicHasUnresolvedDescendants(topic, topicsById, visited = new Set()) {
  if (!topic || visited.has(topic.id)) {
    return false;
  }

  visited.add(topic.id);
  return topic.children.some((childId) => {
    const child = topicsById[childId];
    if (!child) {
      return false;
    }

    if (child.currentState === "pending" || child.currentState === "partial") {
      return true;
    }

    return topicHasUnresolvedDescendants(child, topicsById, visited);
  });
}

export function isRootTopicVisibleInLive(topic, topicsById, nowMs, cleanupMs) {
  if (!topic || topic.parentId) {
    return false;
  }

  if (isTopicVisibleInLive(topic, nowMs, cleanupMs)) {
    return true;
  }

  return topic.currentState === "covered" && topicHasUnresolvedDescendants(topic, topicsById);
}

export function isTopicRenderableInLive(topic, topicsById, nowMs, cleanupMs) {
  if (!topic) {
    return false;
  }

  if (!topic.parentId) {
    return isRootTopicVisibleInLive(topic, topicsById, nowMs, cleanupMs);
  }

  return isTopicVisibleInLive(topic, nowMs, cleanupMs);
}

export function deriveVisibleRootTopics(topicsById, nowMs, cleanupMs) {
  return Object.values(topicsById)
    .filter((topic) => !topic.parentId)
    .filter((topic) => isRootTopicVisibleInLive(topic, topicsById, nowMs, cleanupMs))
    .sort((left, right) => left.originalOrder - right.originalOrder);
}

export function deriveCurrentTopicSelection({
  topicsById,
  promptBackedRootTopicIds,
  preferredRootSection,
  stickyState,
  nowMs,
  cleanupMs,
  stickyMs
}) {
  const visibleTopics = deriveVisibleRootTopics(topicsById, nowMs, cleanupMs);
  const stickyTopic = stickyState?.rootTopicId ? topicsById[stickyState.rootTopicId] : null;
  const stickyValid = Boolean(
    stickyTopic
    && !stickyTopic.parentId
    && stickyState?.expiresAt
    && stickyState.expiresAt >= nowMs
    && isRootTopicVisibleInLive(stickyTopic, topicsById, nowMs, cleanupMs)
    && topicHasUnresolvedDescendants(stickyTopic, topicsById)
  );

  let currentTopic = stickyValid ? stickyTopic : null;
  if (!currentTopic && preferredRootSection) {
    currentTopic = visibleTopics.find((topic) => {
      return topic.section === preferredRootSection
        && (topic.currentState === "pending" || topic.currentState === "partial" || topicHasUnresolvedDescendants(topic, topicsById));
    }) || null;
  }

  if (!currentTopic) {
    currentTopic = (promptBackedRootTopicIds || [])
      .map((topicId) => topicsById[topicId])
      .find((topic) => topic && isRootTopicVisibleInLive(topic, topicsById, nowMs, cleanupMs)) || null;
  }

  if (!currentTopic) {
    const mostRecentlyUpdated = visibleTopics
      .filter((topic) => topic.currentState === "partial" || topicHasUnresolvedDescendants(topic, topicsById))
      .sort((left, right) => (right.lastUpdatedAt || "").localeCompare(left.lastUpdatedAt || ""))[0];
    currentTopic = mostRecentlyUpdated || visibleTopics[0] || null;
  }

  return {
    currentTopicId: currentTopic?.id || null,
    stickyState: currentTopic && !currentTopic.parentId && topicHasUnresolvedDescendants(currentTopic, topicsById)
      ? {
          rootTopicId: currentTopic.id,
          expiresAt: nowMs + stickyMs
        }
      : {
          rootTopicId: null,
          expiresAt: null
        }
  };
}

export function shouldDeferLiveMarkdownRender(openTopicDropdownTopicId, topicsById) {
  if (!openTopicDropdownTopicId) {
    return false;
  }

  return Boolean(topicsById?.[openTopicDropdownTopicId]);
}
