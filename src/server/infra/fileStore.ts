import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { rebuildDisplayTranscript } from "../domain/transcript/display.js";
import type {
  AppConfig,
  HistoryEntry,
  ResearchItem,
  RuntimeConfig,
  SelectedCaptureSourceConfig,
  SessionSnapshot,
  TopicState,
  TopicStateChange
} from "../domain/types.js";
import { createEmptySessionRecap, createEmptySessionSummary } from "../domain/types.js";

async function ensureDir(target: string): Promise<void> {
  await fs.mkdir(target, { recursive: true });
}

export class FileStore {
  constructor(private readonly runtimeConfig: RuntimeConfig) {}

  async ensureProjectDirs(): Promise<void> {
    await Promise.all([
      ensureDir(this.runtimeConfig.dataDir),
      ensureDir(this.runtimeConfig.sessionsDir)
    ]);
  }

  async loadConfig(defaultConfig: AppConfig): Promise<AppConfig> {
    await this.ensureProjectDirs();
    const committedDefaults = await this.loadConfigLayer(this.runtimeConfig.defaultConfigPath, defaultConfig, {
      providerFallback: defaultConfig
    });
    const config = await this.loadConfigLayer(this.runtimeConfig.configPath, committedDefaults, {
      providerFallback: defaultConfig,
      allowLocalProviderSelection: true
    });

    return config;
  }

  async saveConfig(config: AppConfig): Promise<void> {
    await this.ensureProjectDirs();
    await ensureDir(path.dirname(this.runtimeConfig.configPath));
    await fs.writeFile(this.runtimeConfig.configPath, JSON.stringify(config, null, 2));
  }

  private async loadConfigLayer(
    target: string,
    fallback: AppConfig,
    options: {
      providerFallback: Pick<AppConfig, "sttProvider" | "analysisProvider">;
      allowLocalProviderSelection?: boolean;
    }
  ): Promise<AppConfig> {
    try {
      const content = await fs.readFile(target, "utf8");
      return normalizeLoadedConfig(fallback, JSON.parse(content), path.dirname(target), options);
    } catch (error) {
      return fallback;
    }
  }

  sessionDir(sessionId: string): string {
    return path.join(this.runtimeConfig.sessionsDir, sessionId);
  }

  sourceDir(sessionId: string, sourceId: string): string {
    return path.join(this.sessionDir(sessionId), "sources", sourceId.replace(/[^a-zA-Z0-9._-]+/g, "_"));
  }

  async createSessionArtifacts(sessionId: string, sourceMarkdown: string): Promise<{ sessionDir: string; sourceSnapshotPath: string; proposedMarkdownPath: string; }> {
    const sessionDir = this.sessionDir(sessionId);
    await ensureDir(sessionDir);
    const sourceSnapshotPath = path.join(sessionDir, "source-topics.md");
    const proposedMarkdownPath = path.join(sessionDir, "proposed-final.md");

    await fs.writeFile(sourceSnapshotPath, sourceMarkdown);
    await fs.writeFile(proposedMarkdownPath, sourceMarkdown);

    return { sessionDir, sourceSnapshotPath, proposedMarkdownPath };
  }

  async saveSession(session: SessionSnapshot): Promise<void> {
    const sessionDir = this.sessionDir(session.id);
    await ensureDir(sessionDir);
    await fs.writeFile(path.join(sessionDir, "session.json"), JSON.stringify(session, null, 2));
  }

  async writeProposedMarkdown(session: SessionSnapshot, content: string): Promise<void> {
    await fs.writeFile(session.proposedMarkdownPath, content);
  }

  async appendJsonl(sessionId: string, fileName: string, payload: unknown): Promise<string> {
    const sessionDir = this.sessionDir(sessionId);
    await ensureDir(sessionDir);
    const target = path.join(sessionDir, fileName);
    await fs.appendFile(target, `${JSON.stringify(payload)}\n`);
    return target;
  }

  async loadSession(sessionId: string): Promise<SessionSnapshot | null> {
    try {
      const sessionPath = path.join(this.sessionDir(sessionId), "session.json");
      const content = await fs.readFile(sessionPath, "utf8");
      const session = normalizeLoadedSession(JSON.parse(content)) as SessionSnapshot;
      session.visibleTranscriptEvents ??= [];
      session.displayTranscript = rebuildDisplayTranscript(
        session.visibleTranscriptEvents.length ? session.visibleTranscriptEvents : session.latestTranscriptTail
      );
      return session;
    } catch (error) {
      return null;
    }
  }

  async listSessions(): Promise<SessionSnapshot[]> {
    await this.ensureProjectDirs();
    const entries = await fs.readdir(this.runtimeConfig.sessionsDir, { withFileTypes: true }).catch(() => []);
    const sessions: SessionSnapshot[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      const loaded = await this.loadSession(entry.name);
      if (loaded) {
        sessions.push(loaded);
      }
    }

    sessions.sort((left, right) => right.startedAt.localeCompare(left.startedAt));
    return sessions;
  }

  async readFile(target: string): Promise<string> {
    return fs.readFile(target, "utf8");
  }

  async writeFile(target: string, content: string): Promise<void> {
    await ensureDir(path.dirname(target));
    await fs.writeFile(target, content);
  }

  async exists(target: string): Promise<boolean> {
    try {
      await fs.access(target);
      return true;
    } catch (error) {
      return false;
    }
  }

  hashContent(content: string): string {
    return crypto.createHash("sha1").update(content).digest("hex");
  }

  summarizeHistory(session: SessionSnapshot): HistoryEntry {
    const counts = {
      pending: 0,
      partial: 0,
      covered: 0,
      snoozed: 0,
      dismissed: 0
    } satisfies Record<TopicState, number>;

    for (const topic of Object.values(session.topics)) {
      counts[topic.currentState] += 1;
    }

    const endTimestamp = session.endedAt ?? new Date().toISOString();
    const durationSeconds = Math.max(
      0,
      Math.round((Date.parse(endTimestamp) - Date.parse(session.startedAt)) / 1000)
    );

    return {
      id: session.id,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      durationSeconds,
      status: session.status,
      countsByState: counts,
      proposedMarkdownPath: session.proposedMarkdownPath,
      recapMarkdownPath: session.sessionRecap?.markdownPath ?? null,
      recapOverview: session.sessionRecap?.overview ?? []
    };
  }

  async appendStateChange(sessionId: string, change: TopicStateChange): Promise<void> {
    await this.appendJsonl(sessionId, "topic-state-history.jsonl", change);
  }
}

function normalizeCaptureSources(value: unknown, fallbackMicrophoneId?: string | null): SelectedCaptureSourceConfig[] {
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
      .map((entry): SelectedCaptureSourceConfig => {
        let kind: SelectedCaptureSourceConfig["kind"] = "microphone";
        if (entry.kind === "loopback-input") {
          kind = "system-mix";
        }
        if (
          entry.kind === "microphone" ||
          entry.kind === "system-mix" ||
          entry.kind === "native-display-audio" ||
          entry.kind === "native-app-audio"
        ) {
          kind = entry.kind;
        }

        return {
          id: typeof entry.id === "string" ? entry.id : "",
          kind,
          name: typeof entry.name === "string" ? entry.name : "Unknown source"
        };
      })
      .filter((entry) => entry.id.length > 0);
  }

  if (typeof fallbackMicrophoneId === "string" && fallbackMicrophoneId.length > 0) {
    return [{
      id: fallbackMicrophoneId,
      kind: "microphone",
      name: fallbackMicrophoneId
    }];
  }

  return [];
}

function normalizeResearchTriggerPhrases(value: unknown, fallback: string[]): string[] {
  if (Array.isArray(value)) {
    const phrases = value
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => entry.trim())
      .filter(Boolean);
    return phrases.length > 0 ? phrases : fallback;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    return [value.trim()];
  }

  return fallback;
}

function normalizeLoadedConfig(
  defaultConfig: AppConfig,
  raw: Record<string, unknown>,
  configDir: string,
  options: {
    providerFallback: Pick<AppConfig, "sttProvider" | "analysisProvider">;
    allowLocalProviderSelection?: boolean;
  }
): AppConfig {
  const {
    sttProvider: _sttProvider,
    analysisProvider: _analysisProvider,
    providerSelectionMode: _providerSelectionMode,
    ...rest
  } = raw;
  const normalized = {
    ...defaultConfig,
    ...rest,
    captureSources: normalizeCaptureSources(raw.captureSources, typeof raw.microphoneId === "string" ? raw.microphoneId : null),
    researchTriggerPhrases: normalizeResearchTriggerPhrases(
      raw.researchTriggerPhrases ?? raw.researchTriggerPhrase,
      defaultConfig.researchTriggerPhrases
    )
  } as AppConfig;

  if (typeof raw.markdownFilePath === "string" && raw.markdownFilePath.trim().length > 0) {
    normalized.markdownFilePath = path.isAbsolute(raw.markdownFilePath)
      ? raw.markdownFilePath
      : path.resolve(configDir, raw.markdownFilePath);
  }

  normalized.sttProvider = options.providerFallback.sttProvider;
  normalized.analysisProvider = options.providerFallback.analysisProvider;
  delete normalized.providerSelectionMode;

  if (options.allowLocalProviderSelection && raw.providerSelectionMode === "local") {
    normalized.providerSelectionMode = "local";
    if (typeof raw.sttProvider === "string" && raw.sttProvider.trim().length > 0) {
      normalized.sttProvider = raw.sttProvider;
    }
    if (typeof raw.analysisProvider === "string" && raw.analysisProvider.trim().length > 0) {
      normalized.analysisProvider = raw.analysisProvider;
    }
  }

  return normalized;
}

function normalizeLoadedSession(raw: Record<string, unknown>): SessionSnapshot {
  const session = raw as unknown as SessionSnapshot & {
    microphoneSelection?: string | null;
    microphoneLevel?: number;
  };

  session.captureSources = normalizeCaptureSources(session.captureSources, session.microphoneSelection ?? null);
  session.recordedAudioPaths ??= {};
  session.livePrompts ??= [];
  session.researchItems ??= [];
  session.sessionSummary ??= createEmptySessionSummary();
  session.revisitableThemes ??= [];
  session.sessionRecap ??= createEmptySessionRecap();
  session.revisitableThemes = session.revisitableThemes.map((theme) => {
    const interviewerQuestions = Array.isArray(theme.interviewerQuestions)
      ? theme.interviewerQuestions.filter((entry): entry is string => typeof entry === "string")
      : [];

    return {
      ...theme,
      interviewerQuestions
    };
  });
  session.sourceMonitors ??= Object.fromEntries(
    session.captureSources.map((source) => [source.id, {
      sourceId: source.id,
      sourceName: source.name,
      sourceKind: source.kind,
      provider: session.sttProvider,
      level: 0,
      status: "idle",
      lastUpdatedAt: null,
      error: null,
      whisperExecutable: null,
      whisperModel: null,
      whisperCaptureId: null,
      whisperLastError: null,
      deviceDiagnostics: []
    }])
  );

  for (const event of session.visibleTranscriptEvents ?? session.latestTranscriptTail ?? []) {
    event.sourceId ??= session.captureSources[0]?.id ?? "legacy-source";
    event.sourceName ??= session.captureSources[0]?.name ?? "Legacy Source";
    event.sourceKind ??= session.captureSources[0]?.kind ?? "microphone";
  }
  for (const event of session.latestTranscriptTail ?? []) {
    event.sourceId ??= session.captureSources[0]?.id ?? "legacy-source";
    event.sourceName ??= session.captureSources[0]?.name ?? "Legacy Source";
    event.sourceKind ??= session.captureSources[0]?.kind ?? "microphone";
  }
  for (const event of session.pendingTranscriptEvents ?? []) {
    event.sourceId ??= session.captureSources[0]?.id ?? "legacy-source";
    event.sourceName ??= session.captureSources[0]?.name ?? "Legacy Source";
    event.sourceKind ??= session.captureSources[0]?.kind ?? "microphone";
  }

  session.researchItems = session.researchItems.map((item): ResearchItem => ({
    id: item.id,
    status: item.status,
    triggerPhrase: item.triggerPhrase,
    startedAt: item.startedAt,
    captureEndsAt: item.captureEndsAt,
    finalizedAt: item.finalizedAt ?? null,
    completedAt: item.completedAt ?? null,
    lastUpdatedAt: item.lastUpdatedAt ?? item.completedAt ?? item.finalizedAt ?? item.startedAt,
    triggerSourceId: item.triggerSourceId ?? null,
    question: item.question ?? "",
    transcript: item.transcript ?? "",
    transcriptLines: Array.isArray(item.transcriptLines)
      ? item.transcriptLines
        .filter((line): line is ResearchItem["transcriptLines"][number] =>
          Boolean(line) &&
          ("eventId" in line ? typeof line.eventId === "string" || line.eventId === null : true) &&
          typeof line.sourceId === "string" &&
          typeof line.sourceName === "string" &&
          typeof line.text === "string"
        )
      : [],
    context: item.context ?? "",
    sessionSummarySnapshot: item.sessionSummarySnapshot ?? createEmptySessionSummary(),
    answer: item.answer ?? null,
    answered: typeof item.answered === "boolean" ? item.answered : null,
    sources: Array.isArray(item.sources)
      ? item.sources.filter((source): source is ResearchItem["sources"][number] =>
        Boolean(source) &&
        typeof source.title === "string" &&
        typeof source.url === "string"
      )
      : [],
    error: item.error ?? null,
    dismissedAt: item.dismissedAt ?? null
  }));

  return session as SessionSnapshot;
}
