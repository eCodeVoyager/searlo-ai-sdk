import { generateText, stepCountIs } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BASE_URL,
  SearloError,
  searloAiAnswer,
  searloMaps,
  searloNews,
  searloResultsPage,
  searloSearch,
  searloTools,
} from '../src';

const WEB = {
  searchParameters: { q: 'best crm', type: 'web' },
  page: 1,
  nextPage: 2,
  organic: [
    {
      position: 1,
      title: 'The 10 best CRMs for startups',
      link: 'https://example.com/best-crm',
      snippet: 'We compared pricing and setup time.',
      description: 'long description',
      domain: 'example.com',
      favicon: 'https://example.com/favicon.ico',
      date: '2026-09-12',
    },
  ],
  credits: 1,
};

const NEWS = {
  news: [
    {
      position: 1,
      title: 'ECB holds rates',
      link: 'https://news.example.com/ecb',
      snippet: 'Unchanged.',
      source: 'Example News',
      date: '2026-10-02',
      thumbnail: null,
    },
  ],
};

const MAPS = {
  places: [
    {
      position: 1,
      title: 'Example Coffee',
      address: '100 Congress Ave, Austin, TX',
      latitude: 30.26,
      longitude: -97.74,
      rating: 4.7,
      reviews: 1290,
      price: '$$',
      category: 'Coffee shop',
      phone: '+1 512-555-0100',
      website: 'https://examplecoffee.com',
      openState: 'Open until 6 PM',
      cid: '123',
    },
  ],
};

// The results page's own shape: organic results and ads carry `url`, not `link`.
const SERP = {
  success: true,
  searchParameters: { q: 'best crm', type: 'serp' },
  organic: [
    {
      position: 1,
      title: 'The 10 best CRMs for startups',
      url: 'https://example.com/best-crm',
      displayedUrl: 'example.com',
      domain: 'example.com',
      snippet: 'We compared pricing and setup time.',
      date: '2026-09-12',
      page: 1,
    },
  ],
  videos: [],
  ads: [{ title: 'Ad', url: 'https://ads.example.com' }],
  peopleAlsoAsk: [{ question: 'What is a CRM?' }],
  relatedSearches: [{ query: 'free crm' }],
  knowledgeGraph: null,
  aioverview: { text: 'A CRM is...' },
  source: 'internal',
  cached: false,
};

const AI = {
  success: true,
  searchParameters: { q: 'best crm', type: 'ai', engine: 'chatgpt' },
  answer: 'plain answer',
  answerMarkdown: '**markdown answer**',
  citations: [{ title: 'Example', url: 'https://example.com' }],
  sources: ['example.com'],
  cached: false,
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function mockFetch(status: number, body: unknown) {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => jsonResponse(status, body));
}

function lastRequest(fetch: ReturnType<typeof mockFetch>) {
  const [url, init] = fetch.mock.calls.at(-1) ?? [];
  const parsed = new URL(String(url));
  const headers = new Headers(init?.headers);
  return { url: parsed, params: Object.fromEntries(parsed.searchParams), headers, init };
}

const options = { toolCallId: 'call_1', messages: [] };

// biome-ignore lint/suspicious/noExplicitAny: test helper calls the tool's execute directly.
async function run(t: { execute?: (...args: any[]) => any }, input: unknown, signal?: AbortSignal) {
  if (!t.execute) throw new Error('tool has no execute');
  return t.execute(input, { ...options, abortSignal: signal });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('searloSearch', () => {
  it('calls /search/web with the key and the parameters, and trims the results', async () => {
    const fetch = mockFetch(200, WEB);
    const out = await run(searloSearch({ apiKey: 'sk_test', fetch }), {
      query: 'best crm',
      num: 5,
      page: 2,
      country: 'us',
      language: 'en',
    });

    const req = lastRequest(fetch);
    expect(`${req.url.origin}${req.url.pathname}`).toBe(`${DEFAULT_BASE_URL}/search/web`);
    expect(req.params).toEqual({ q: 'best crm', limit: '5', page: '2', gl: 'us', hl: 'en' });
    expect(req.headers.get('x-api-key')).toBe('sk_test');
    expect(req.headers.get('accept')).toBe('application/json');
    expect(req.init?.method).toBe('GET');
    expect(out).toEqual({
      query: 'best crm',
      page: 1,
      results: [
        {
          position: 1,
          title: 'The 10 best CRMs for startups',
          link: 'https://example.com/best-crm',
          snippet: 'We compared pricing and setup time.',
          date: '2026-09-12',
        },
      ],
    });
  });

  it('leaves out parameters the model did not set', async () => {
    const fetch = mockFetch(200, WEB);
    await run(searloSearch({ apiKey: 'sk_test', fetch }), { query: 'best crm' });
    expect(lastRequest(fetch).params).toEqual({ q: 'best crm' });
  });

  it('reads SEARLO_API_KEY from the environment', async () => {
    vi.stubEnv('SEARLO_API_KEY', 'sk_env');
    const fetch = mockFetch(200, WEB);
    await run(searloSearch({ fetch }), { query: 'q' });
    expect(lastRequest(fetch).headers.get('x-api-key')).toBe('sk_env');
  });

  it('uses the global fetch by default', async () => {
    const fetch = mockFetch(200, WEB);
    vi.stubGlobal('fetch', fetch);
    await run(searloSearch({ apiKey: 'sk_test' }), { query: 'q' });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('fails clearly without a key, before any request', async () => {
    vi.stubEnv('SEARLO_API_KEY', '');
    const fetch = mockFetch(200, WEB);
    await expect(run(searloSearch({ fetch }), { query: 'q' })).rejects.toThrow(/SEARLO_API_KEY/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('honours baseURL and extra headers, but never lets a header replace the key', async () => {
    const fetch = mockFetch(200, WEB);
    await run(
      searloSearch({
        apiKey: 'sk_test',
        fetch,
        baseURL: 'http://localhost:3000/api/v1/',
        headers: { 'x-trace': 'abc', 'x-api-key': 'sk_other' },
      }),
      { query: 'q' },
    );
    const req = lastRequest(fetch);
    expect(req.url.toString()).toBe('http://localhost:3000/api/v1/search/web?q=q');
    expect(req.headers.get('x-trace')).toBe('abc');
    expect(req.headers.get('x-api-key')).toBe('sk_test');
  });

  it('validates its input', () => {
    const schema = searloSearch({ apiKey: 'sk_test' }).inputSchema as unknown as {
      safeParse: (v: unknown) => { success: boolean };
    };
    expect(schema.safeParse({ query: 'q', num: 10 }).success).toBe(true);
    expect(schema.safeParse({ query: 'q', num: 11 }).success).toBe(false);
    expect(schema.safeParse({ query: '' }).success).toBe(false);
    expect(schema.safeParse({ query: 'q', country: 'usa' }).success).toBe(false);
  });
});

describe('errors', () => {
  it.each([
    [401, { success: false, message: 'Unauthorized' }, /Invalid or missing Searlo API key/, false, undefined],
    [402, { success: false, message: 'Insufficient credits' }, /Not enough Searlo credits/, false, undefined],
    [429, { success: false, message: 'Too many requests' }, /429/, true, undefined],
    [
      400,
      { success: false, code: 'VALIDATION_ERROR', message: 'Limit cannot exceed 10' },
      /Limit cannot exceed 10/,
      false,
      'VALIDATION_ERROR',
    ],
    [
      503,
      { success: false, code: 'UPSTREAM_UNAVAILABLE', message: 'Try again.', retryable: true },
      /Try again/,
      true,
      'UPSTREAM_UNAVAILABLE',
    ],
  ])('maps HTTP %i to a SearloError', async (status, body, message, retryable, code) => {
    const fetch = mockFetch(status, body);
    const error = await run(searloSearch({ apiKey: 'sk_test', fetch }), { query: 'q' }).catch((e) => e);
    expect(error).toBeInstanceOf(SearloError);
    expect(error.message).toMatch(message);
    expect(error.status).toBe(status);
    expect(error.retryable).toBe(retryable);
    expect(error.code).toBe(code);
  });

  it('handles a non-JSON error body', async () => {
    const fetch = vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 }));
    const error = await run(searloSearch({ apiKey: 'sk_test', fetch }), { query: 'q' }).catch((e) => e);
    expect(error).toBeInstanceOf(SearloError);
    expect(error.status).toBe(502);
  });

  it('turns a network failure into a retryable SearloError', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const error = await run(searloSearch({ apiKey: 'sk_test', fetch }), { query: 'q' }).catch((e) => e);
    expect(error).toBeInstanceOf(SearloError);
    expect(error.retryable).toBe(true);
    expect(error.message).toMatch(/Network error/);
  });

  it('times out', async () => {
    const fetch = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    const error = await run(searloSearch({ apiKey: 'sk_test', fetch, timeoutMs: 20 }), { query: 'q' }).catch((e) => e);
    expect(error).toBeInstanceOf(SearloError);
    expect(error.message).toMatch(/timed out after 20 ms/);
  });

  it('stops when the caller aborts', async () => {
    const fetch = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const controller = new AbortController();
    const pending = run(searloSearch({ apiKey: 'sk_test', fetch }), { query: 'q' }, controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow(/aborted/);
  });
});

describe('searloNews', () => {
  it('calls /search/news and keeps publisher and date', async () => {
    const fetch = mockFetch(200, NEWS);
    const out = await run(searloNews({ apiKey: 'sk_test', fetch }), { query: 'ecb', num: 3 });
    const req = lastRequest(fetch);
    expect(req.url.pathname).toBe('/api/v1/search/news');
    expect(req.params).toEqual({ q: 'ecb', limit: '3' });
    expect(out).toEqual({
      query: 'ecb',
      results: [
        {
          position: 1,
          title: 'ECB holds rates',
          link: 'https://news.example.com/ecb',
          snippet: 'Unchanged.',
          source: 'Example News',
          date: '2026-10-02',
        },
      ],
    });
  });
});

describe('searloMaps', () => {
  it('calls /search/maps with coordinates and returns places', async () => {
    const fetch = mockFetch(200, MAPS);
    const out = await run(searloMaps({ apiKey: 'sk_test', fetch }), {
      query: 'coffee shops in Austin TX',
      num: 20,
      latitude: 30.26,
      longitude: -97.74,
    });
    const req = lastRequest(fetch);
    expect(req.url.pathname).toBe('/api/v1/search/maps');
    expect(req.params).toEqual({ q: 'coffee shops in Austin TX', limit: '20', lat: '30.26', lng: '-97.74' });
    expect(out.places[0]).toEqual({
      position: 1,
      title: 'Example Coffee',
      address: '100 Congress Ave, Austin, TX',
      rating: 4.7,
      reviews: 1290,
      price: '$$',
      category: 'Coffee shop',
      phone: '+1 512-555-0100',
      website: 'https://examplecoffee.com',
      openState: 'Open until 6 PM',
      latitude: 30.26,
      longitude: -97.74,
    });
  });

  it('allows up to 20 places', () => {
    const schema = searloMaps({ apiKey: 'sk_test' }).inputSchema as unknown as {
      safeParse: (v: unknown) => { success: boolean };
    };
    expect(schema.safeParse({ query: 'q', num: 20 }).success).toBe(true);
    expect(schema.safeParse({ query: 'q', num: 21 }).success).toBe(false);
  });
});

describe('searloResultsPage', () => {
  it('calls /search/serp and returns every section', async () => {
    const fetch = mockFetch(200, SERP);
    const out = await run(searloResultsPage({ apiKey: 'sk_test', fetch }), {
      query: 'best crm',
      country: 'DE',
      language: 'de',
    });
    const req = lastRequest(fetch);
    expect(req.url.pathname).toBe('/api/v1/search/serp');
    expect(req.params).toEqual({ q: 'best crm', gl: 'de', hl: 'de' });
    expect(out).toEqual({
      query: 'best crm',
      organic: [
        {
          position: 1,
          title: 'The 10 best CRMs for startups',
          url: 'https://example.com/best-crm',
          domain: 'example.com',
          snippet: 'We compared pricing and setup time.',
          date: '2026-09-12',
        },
      ],
      aiOverview: { text: 'A CRM is...' },
      ads: [{ title: 'Ad', url: 'https://ads.example.com' }],
      peopleAlsoAsk: [{ question: 'What is a CRM?' }],
      relatedSearches: [{ query: 'free crm' }],
      videos: [],
      knowledgeGraph: null,
    });
  });
});

describe('searloResultsPage AI overview', () => {
  it('the model can skip the AI overview', async () => {
    const fetch = mockFetch(200, SERP);
    await run(searloResultsPage({ apiKey: 'sk_test', fetch }), { query: 'q', aiOverview: false });
    expect(lastRequest(fetch).params).toEqual({ q: 'q', aioverview: 'false' });
  });

  it('the developer can switch it off by default, and the model can still ask for it', async () => {
    const fetch = mockFetch(200, SERP);
    const t = searloResultsPage({ apiKey: 'sk_test', fetch, aiOverview: false });
    await run(t, { query: 'q' });
    expect(lastRequest(fetch).params).toEqual({ q: 'q', aioverview: 'false' });
    await run(t, { query: 'q', aiOverview: true });
    expect(lastRequest(fetch).params).toEqual({ q: 'q' });
  });
});

describe('searloAiAnswer', () => {
  it('asks ChatGPT by default and returns the answer with citations', async () => {
    const fetch = mockFetch(200, AI);
    const out = await run(searloAiAnswer({ apiKey: 'sk_test', fetch }), { query: 'best crm' });
    const req = lastRequest(fetch);
    expect(req.url.pathname).toBe('/api/v1/search/ai');
    expect(req.params).toEqual({ q: 'best crm', engine: 'chatgpt' });
    expect(out).toEqual({
      query: 'best crm',
      engine: 'chatgpt',
      answer: '**markdown answer**',
      citations: [{ title: 'Example', url: 'https://example.com' }],
      sources: ['example.com'],
    });
  });

  it('uses the configured engine, and the model can pick another', async () => {
    const fetch = mockFetch(200, AI);
    const t = searloAiAnswer({ apiKey: 'sk_test', fetch, engine: 'gemini' });
    await run(t, { query: 'q' });
    expect(lastRequest(fetch).params.engine).toBe('gemini');
    await run(t, { query: 'q', engine: 'copilot' });
    expect(lastRequest(fetch).params.engine).toBe('copilot');
  });

  it('refuses an unknown engine', () => {
    const schema = searloAiAnswer({ apiKey: 'sk_test' }).inputSchema as unknown as {
      safeParse: (v: unknown) => { success: boolean };
    };
    expect(schema.safeParse({ query: 'q', engine: 'bard' }).success).toBe(false);
    // Switched off on the API, so not offered to the model.
    expect(schema.safeParse({ query: 'q', engine: 'perplexity' }).success).toBe(false);
  });

  it('falls back to the plain answer when there is no markdown', async () => {
    const fetch = mockFetch(200, { ...AI, answerMarkdown: '' });
    const out = await run(searloAiAnswer({ apiKey: 'sk_test', fetch }), { query: 'q' });
    expect(out.answer).toBe('plain answer');
  });
});

describe('searloTools', () => {
  it('returns all five tools with shared options', async () => {
    const fetch = mockFetch(200, AI);
    const tools = searloTools({ apiKey: 'sk_test', fetch, engine: 'gemini' });
    expect(Object.keys(tools).sort()).toEqual([
      'searloAiAnswer',
      'searloMaps',
      'searloNews',
      'searloResultsPage',
      'searloSearch',
    ]);
    await run(tools.searloAiAnswer, { query: 'q' });
    expect(lastRequest(fetch).params.engine).toBe('gemini');
  });
});

describe('with generateText', () => {
  it('runs the tool inside a multi-step generation', async () => {
    const fetch = mockFetch(200, WEB);
    const usage = {
      inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
      outputTokens: { total: 5, text: 5, reasoning: undefined },
    };
    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'call_1',
              toolName: 'searloSearch',
              input: JSON.stringify({ query: 'best crm', num: 3 }),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
          usage,
          warnings: [],
        },
        {
          content: [{ type: 'text', text: 'Example CRM is the top result.' }],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage,
          warnings: [],
        },
      ],
    });

    const result = await generateText({
      model,
      prompt: 'What is the best CRM for startups?',
      tools: { searloSearch: searloSearch({ apiKey: 'sk_test', fetch }) },
      stopWhen: stepCountIs(3),
    });

    expect(result.text).toBe('Example CRM is the top result.');
    expect(lastRequest(fetch).params).toEqual({ q: 'best crm', limit: '3' });
    const toolResult = result.steps[0]?.toolResults[0];
    expect(toolResult?.toolName).toBe('searloSearch');
    expect((toolResult as { output: { results: unknown[] } }).output.results).toHaveLength(1);
  });
});
