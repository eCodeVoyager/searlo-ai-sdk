# Changelog

## 0.2.0 (2026-10-24)

First published release.

- `searloResultsPage`: organic results now keep their address. The API names it `url`; the tool kept only `link`, so every organic result reached the model without one. Organic items now carry `position`, `title`, `url`, `domain`, `snippet` and `date`.
- `searloResultsPage`: new `aiOverview` input (and tool option for the default). A page whose overview has to be rendered costs more credits. The `device` input is gone: the API returns the desktop layout for every device. Default timeout 120 s.
- `SEARLO_AI_ENGINES` no longer lists `perplexity`, which is switched off on the API. Engines: `chatgpt`, `gemini`, `copilot`, `aimode`, `grok`.
- New exported types `SearloResultsPageOptions` and `SearloToolsOptions`.
- No credit prices in docs or the README; they link to https://searlo.tech/pricing.

## 0.1.0 (2026-10-04)

Built, never published: `searloSearch`, `searloNews`, `searloMaps`, `searloResultsPage` and `searloAiAnswer` tools, plus `searloTools()` for all five. Works with AI SDK 5, 6 and 7.
