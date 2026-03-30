import type {
  AnalysisProviderResult,
  AnalysisRunInput,
  ResearchProviderResult,
  ResearchRunInput,
  SessionRecapProviderResult,
  SessionRecapRunInput
} from "../../domain/types.js";

export interface AnalysisProvider {
  readonly name: string;
  analyze(input: AnalysisRunInput): Promise<AnalysisProviderResult>;
  research?(input: ResearchRunInput): Promise<ResearchProviderResult>;
  generateSessionRecap?(input: SessionRecapRunInput): Promise<SessionRecapProviderResult>;
}
