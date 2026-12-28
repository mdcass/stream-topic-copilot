import { once } from "node:events";
import { createServer } from "node:http";

import { createApp } from "./app.js";
import { AppService } from "./appService.js";
import { loadRuntimeConfig } from "./infra/runtimeConfig.js";
import { CodexCliAnalysisProvider } from "./providers/analysis/codexProvider.js";
import type { AnalysisProvider } from "./providers/analysis/providerTypes.js";
import { MockAnalysisProvider } from "./providers/analysis/mockProvider.js";
import { MockSttProvider } from "./providers/stt/mockProvider.js";
import type { SttProvider } from "./providers/stt/providerTypes.js";
import { WhisperCppProvider } from "./providers/stt/whisperProvider.js";

async function main(): Promise<void> {
  const runtimeConfig = loadRuntimeConfig();
  const sttProviders = new Map<string, SttProvider>([
    ["mock", new MockSttProvider()],
    ["whisper", new WhisperCppProvider(runtimeConfig)]
  ]);
  const analysisProviders = new Map<string, AnalysisProvider>([
    ["mock", new MockAnalysisProvider()],
    ["codex", new CodexCliAnalysisProvider(runtimeConfig)]
  ]);

  const service = new AppService(runtimeConfig, sttProviders, analysisProviders);
  const app = createApp(service, runtimeConfig.publicDir, runtimeConfig.sessionsDir, runtimeConfig.rootDir);
  let ready = false;
  const server = createServer((request, response) => {
    if (!ready) {
      response.writeHead(503).end();
      return;
    }
    app(request, response);
  });

  const started = once(server, "listening").then(async () => {
    await service.recoverInterruptedSessions();
    await service.initialize();
  });

  let stopping = false;
  const shutdown = () => {
    if (stopping) {
      return;
    }
    stopping = true;
    ready = false;
    server.close();
    void started.then(() => service.interruptActiveSession()).then(
      () => process.exit(0),
      (error) => {
        console.error("Could not shut down cleanly:", error);
        process.exit(1);
      }
    );
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  server.listen(runtimeConfig.port, runtimeConfig.host);
  await started;
  if (!stopping) {
    ready = true;
    console.log(`Stream Topic Copilot listening on http://${runtimeConfig.host}:${runtimeConfig.port}`);
  }
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
