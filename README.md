# @searlo/ai-sdk

Live search results as clean JSON, as tools for the [Vercel AI SDK](https://ai-sdk.dev).

Five tools: web search, news, maps, the full results page, and AI answers with their cited sources. Each tool has a zod input schema, and each returns compact JSON for the model. The package works with AI SDK 5, 6 and 7, and has no runtime dependencies beyond `ai` and `zod`.

## Install

```bash
npm install @searlo/ai-sdk ai zod
```

Get an API key at [dashboard.searlo.tech](https://dashboard.searlo.tech/auth). New accounts get free credits and no card is needed. Set it as `SEARLO_API_KEY`, or pass `apiKey` to any tool.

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

| Tool | What the model gets back | Endpoint |
|---|---|---|
| `searloSearch()` | Web results: position, title, link, snippet, date | `GET /search/web` |
| `searloNews()` | News articles: headline, link, snippet, publisher, date | `GET /search/news` |
| `searloMaps()` | Places: name, address, rating, review count, price level, category, phone, website, opening state, coordinates | `GET /search/maps` |
| `searloResultsPage()` | The full results page: organic results (position, title, url, domain, snippet, date), AI overview, ads, related questions, related searches, videos, knowledge panel | `GET /search/serp` |
| `searloAiAnswer()` | An AI engine's answer, the pages it cited, and the cited domains | `GET /search/ai` |

Each tool call is one API call, billed in Searlo credits on your account. Credits per call: [searlo.tech/pricing](https://searlo.tech/pricing). Failed calls are refunded.

What the model can set:

- `searloSearch`, `searloNews`: `query`, `num` (1 to 10), `page`, `country` (two-letter code), `language`.
- `searloMaps`: `query` (what and where), `num` (1 to 20), `page`, `country`, `language`, `latitude`, `longitude`.
- `searloResultsPage`: `query`, `country`, `language`, `page`, `aiOverview` (default `true`; a page whose overview has to be rendered costs more credits, so the model can turn it off when it only needs the other sections). Set the default with `searloResultsPage({ aiOverview: false })`.
- `searloAiAnswer`: `query`, and optionally `engine`.

`country` is a two-letter code. City- and state-level locations are not available; for maps, put the city in the query.

### AI answer engines

| `engine` | Engine |
|---|---|
| `chatgpt` (default) | ChatGPT |
| `gemini` | Gemini |
| `copilot` | Microsoft Copilot |
| `aimode` | Google AI Mode |
| `grok` | Grok |

Perplexity is not offered: it is switched off on the Searlo API. Credits per answer: [searlo.tech/pricing](https://searlo.tech/pricing).

Pin the default with `searloAiAnswer({ engine: 'gemini' })`. The model can still pick another engine from the list. An engine that is switched off is refused without charge. AI answers take longer than searches, often 20 to 70 seconds, so the tool waits up to 150 seconds by default.

## Options

Every tool factory takes the same options:

```ts
searloSearch({
  apiKey: 'sk_...',               // default: process.env.SEARLO_API_KEY
  baseURL: 'https://api.searlo.tech/api/v1',
  timeoutMs: 30_000,              // per tool: 30 s search and news, 60 s maps, 120 s results page, 150 s AI answers
  headers: { 'x-request-source': 'my-app' },
  fetch: customFetch,             // for tests or custom runtimes
});
```

`searloTools(options)` passes the same options to all five tools; `engine` there sets the AI answer default and `aiOverview` the results page default.

## Errors

A failed call throws `SearloError` with `status`, `code` and `retryable`. Inside `generateText` and `streamText`, the AI SDK hands the error to the model as a tool error, so the model can react to it. Common cases: 401 (invalid key), 402 (no credits left), 429 (rate limit, retryable).

## Prices and speed

- Credits per call and pack prices: [searlo.tech/pricing](https://searlo.tech/pricing).
- Web search answers in about 1 second at the median (p90 about 2.5 seconds, measured September 2026).
- API reference: [searlo.tech/docs](https://searlo.tech/docs).

## License

MIT. Searlo is independent and not affiliated with Google, OpenAI, Microsoft or xAI.
