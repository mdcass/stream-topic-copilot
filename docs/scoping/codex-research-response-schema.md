# Codex Research Response Schema

This document defines the exact V1 JSON contract returned by Codex for triggered deep-research cards in Stream Topic Copilot.

## Canonical JSON Example

```json
{
  "schemaVersion": "codexResearch.v1",
  "question": "Why does the game go black and white at night?",
  "answer": "Many survival or realism-heavy mods use a visual desaturation effect at night to signal exhaustion, temperature stress, or another player-state penalty. Check the mod's temperature and nutrition systems first, because those are common causes of global visual debuffs.",
  "answered": true,
  "sources": [
    {
      "title": "Example Mod Wiki: Temperature Effects",
      "url": "https://example.com/mod-wiki/temperature-effects"
    }
  ]
}
```

## Type Definition

```ts
type CodexResearchResponse = {
  schemaVersion: "codexResearch.v1";
  question: string;
  answer: string;
  answered: boolean;
  sources: ResearchSource[];
};

type ResearchSource = {
  title: string;
  url: string;
};
```

## Contract Rules

- Field names use `camelCase`.
- The top-level object must contain exactly:
  - `schemaVersion`
  - `question`
  - `answer`
  - `answered`
  - `sources`
- Additional fields are not allowed.
- `schemaVersion` must equal `codexResearch.v1`.
- `answer` should stay concise enough for one or two short paragraphs in the UI.
- `sources` may be empty when the answer is still useful without external references.
- When sources are present, each source must be a strict `{ title, url }` object.
