# @searlo/ai-sdk

Live search results as clean JSON, as tools for the [Vercel AI SDK](https://ai-sdk.dev).

Five tools: web search, news, maps, the full results page, and AI answers with their cited sources. Each tool has a zod input schema, and each returns compact JSON for the model. The package works with AI SDK 5, 6 and 7, and has no runtime dependencies beyond `ai` and `zod`.

## Install

```bash
npm install @searlo/ai-sdk ai zod
```

Get an API key at [searlo.tech](https://searlo.tech). A new account comes with 3,000 free credits and no card is needed. Set it as `SEARLO_API_KEY`, or pass `apiKey` to any tool.

## Quick start

```ts
import { generateText, stepCountIs } from 'ai';
import { searloSearch } from '@searlo/ai-sdk';

const { text } = await generateText({
  model: 'openai/gpt-5-mini', // any model that supports tool calling
  prompt: 'What are the best CRMs for a five-person startup? Cite your sources.',
  tools: { searloSearch: searloSearch() },
  stopWhen: stepCountIs(5),
});

console.log(text);
```

All five tools at once:

```ts
import { searloTools } from '@searlo/ai-sdk';

const result = await generateText({
  model: 'openai/gpt-5-mini',
  prompt: 'Find three well-rated coffee shops in Austin and tell me what ChatGPT recommends there.',
  tools: searloTools(),
  stopWhen: stepCountIs(8),
});
```

## Tools

| Tool | What the model gets back | Endpoint | Credits |
|---|---|---|---|
| `searloSearch()` | Web results: position, title, link, snippet, date | `GET /search/web` | 1 |
| `searloNews()` | News articles: headline, link, snippet, publisher, date | `GET /search/news` | 1 |
| `searloMaps()` | Places: name, address, rating, review count, price level, category, phone, website, opening state, coordinates | `GET /search/maps` | 1 |
| `searloResultsPage()` | The full results page: organic results, AI overview, ads, related questions, related searches, videos, knowledge panel | `GET /search/serp` | 3 per page |
| `searloAiAnswer()` | An AI engine's answer, the sources it cited, and the cited domains | `GET /search/ai` | per engine, below |

What the model can set:

- `searloSearch`, `searloNews`: `query`, `num` (1 to 10), `page`, `country` (two-letter code), `language`.
- `searloMaps`: `query` (what and where), `num` (1 to 20), `page`, `country`, `language`, `latitude`, `longitude`.
- `searloResultsPage`: `query`, `country`, `language`, `device` (`desktop`, `mobile` or `tablet`), `page`.
- `searloAiAnswer`: `query`, and optionally `engine`.

### AI answer engines

| `engine` | Credits per answer |
|---|---|
| `chatgpt` (default) | 8 |
| `perplexity` | 2 |
| `copilot` | 8 |
| `gemini` | 4 |
| `aimode` (AI Mode) | 5 |
| `grok` | 6 |

Pin the default with `searloAiAnswer({ engine: 'gemini' })`. The model can still pick another engine from the list. An engine that is switched off is refused without charge. AI answers take longer than searches, often 20 to 70 seconds, so the tool waits up to 150 seconds by default.

## Options

Every tool factory takes the same options:

```ts
searloSearch({
  apiKey: 'sk_...',               // default: process.env.SEARLO_API_KEY
  baseURL: 'https://api.searlo.tech/api/v1',
  timeoutMs: 30_000,              // per tool: 30 s search and news, 60 s maps, 90 s results page, 150 s AI answers
  headers: { 'x-request-source': 'my-app' },
  fetch: customFetch,             // for tests or custom runtimes
});
```

`searloTools(options)` passes the same options to all five tools; `engine` there sets the AI answer default.

## Errors

A failed call throws `SearloError` with `status`, `code` and `retryable`. Inside `generateText` and `streamText`, the AI SDK hands the error to the model as a tool error, so the model can react to it. Common cases: 401 (invalid key), 402 (no credits left), 429 (rate limit, retryable).

## Prices and speed

- Credits cost from $0.80 per 1,000 (5,000 credits for $3.99) down to $0.20 per 1,000 on the largest pack. Current prices: [searlo.tech/pricing](https://searlo.tech/pricing).
- Web search answers in about 1 second at the median (p90 about 2.5 seconds, measured September 2026).

## License

MIT
