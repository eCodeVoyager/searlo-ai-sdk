import { type Tool, tool } from 'ai';
import { z } from 'zod';
import { type SearloClientOptions, searloGet } from './client';

export interface SearloToolOptions extends SearloClientOptions {
  /** Request timeout in milliseconds. Each tool has its own default. */
  timeoutMs?: number;
}

/**
 * AI answer engines the Searlo API serves. Perplexity is not listed: it is
 * switched off on the API. The live list is GET /search/capabilities.
 */
export const SEARLO_AI_ENGINES = ['chatgpt', 'gemini', 'copilot', 'aimode', 'grok'] as const;
export type SearloAiEngine = (typeof SEARLO_AI_ENGINES)[number];

export interface SearloAiAnswerOptions extends SearloToolOptions {
  /** Engine used when the model does not pick one. Default `chatgpt`. */
  engine?: SearloAiEngine;
}

export interface SearloResultsPageOptions extends SearloToolOptions {
  /**
   * Include the AI overview when the model does not say. Default `true`. A
   * page whose overview has to be rendered costs more credits
   * (https://searlo.tech/pricing); set `false` to skip it by default.
   */
  aiOverview?: boolean;
}

type Item = Record<string, unknown>;

export interface SearloSearchInput {
  query: string;
  num?: number;
  page?: number;
  country?: string;
  language?: string;
}
export interface SearloSearchOutput {
  query: string;
  page: number;
  results: Item[];
}
export type SearloNewsInput = SearloSearchInput;
export interface SearloNewsOutput {
  query: string;
  results: Item[];
}
export interface SearloMapsInput {
  query: string;
  num?: number;
  page?: number;
  country?: string;
  language?: string;
  latitude?: number;
  longitude?: number;
}
export interface SearloMapsOutput {
  query: string;
  places: Item[];
}
export interface SearloResultsPageInput {
  query: string;
  country?: string;
  language?: string;
  page?: number;
  aiOverview?: boolean;
}
export interface SearloResultsPageOutput {
  query: string;
  organic: Item[];
  aiOverview: unknown;
  ads: unknown;
  peopleAlsoAsk: unknown;
  relatedSearches: unknown;
  videos: unknown;
  knowledgeGraph: unknown;
}
export interface SearloAiAnswerInput {
  query: string;
  engine?: SearloAiEngine;
}
export interface SearloAiAnswerOutput {
  query: string;
  engine: SearloAiEngine;
  answer: string;
  citations: unknown[];
  sources: unknown[];
}

function pick(item: Item, fields: readonly string[]): Item {
  const out: Item = {};
  for (const field of fields) {
    const value = item[field];
    if (value !== undefined && value !== null && value !== '') out[field] = value;
  }
  return out;
}

function list(body: Item, key: string, fields: readonly string[]): Item[] {
  const items = body[key];
  if (!Array.isArray(items)) return [];
  return items.filter((i): i is Item => !!i && typeof i === 'object').map((i) => pick(i, fields));
}

const WEB_FIELDS = ['position', 'title', 'link', 'snippet', 'date'] as const;
// The results page gives each organic result's address as `url`, not `link`.
const SERP_ORGANIC_FIELDS = ['position', 'title', 'url', 'domain', 'snippet', 'date'] as const;
const NEWS_FIELDS = ['position', 'title', 'link', 'snippet', 'source', 'date'] as const;
const PLACE_FIELDS = [
  'position',
  'title',
  'address',
  'rating',
  'reviews',
  'price',
  'category',
  'phone',
  'website',
  'openState',
  'latitude',
  'longitude',
] as const;

const query = z.string().min(1).max(500).describe('The search query, as a person would type it.');
const country = z
  .string()
  .length(2)
  .optional()
  .describe('Two-letter country code for the results, for example "us" or "de". Country only: no city or state.');
const language = z
  .string()
  .min(2)
  .max(5)
  .optional()
  .describe('Language code for the results, for example "en" or "de".');
const page = z.number().int().min(1).max(100).optional().describe('Results page, starting at 1.');

/**
 * Web search: organic results with title, link and snippet. One API call,
 * billed in Searlo credits (https://searlo.tech/pricing).
 */
export function searloSearch(options: SearloToolOptions = {}): Tool<SearloSearchInput, SearloSearchOutput> {
  return tool({
    description:
      'Search the web for live results. Returns organic results as JSON: position, title, link, snippet and date when known. Use it for current events and for facts you need to check.',
    inputSchema: z.object({
      query,
      num: z.number().int().min(1).max(10).optional().describe('Number of results, 1 to 10. Default 10.'),
      page,
      country,
      language,
    }),
    execute: async (input, { abortSignal }): Promise<SearloSearchOutput> => {
      const body = await searloGet<Item>(
        '/search/web',
        { q: input.query, limit: input.num, page: input.page, gl: input.country, hl: input.language },
        { ...options, timeoutMs: options.timeoutMs ?? 30_000, abortSignal },
      );
      return {
        query: input.query,
        page: (body.page as number | undefined) ?? input.page ?? 1,
        results: list(body, 'organic', WEB_FIELDS),
      };
    },
  });
}

/**
 * News search: headline, link, snippet, publisher and date. One API call.
 */
export function searloNews(options: SearloToolOptions = {}): Tool<SearloNewsInput, SearloNewsOutput> {
  return tool({
    description:
      'Search recent news articles. Returns JSON with headline, link, snippet, publisher and date for each article.',
    inputSchema: z.object({
      query,
      num: z.number().int().min(1).max(10).optional().describe('Number of articles, 1 to 10. Default 10.'),
      page,
      country,
      language,
    }),
    execute: async (input, { abortSignal }): Promise<SearloNewsOutput> => {
      const body = await searloGet<Item>(
        '/search/news',
        { q: input.query, limit: input.num, page: input.page, gl: input.country, hl: input.language },
        { ...options, timeoutMs: options.timeoutMs ?? 30_000, abortSignal },
      );
      return { query: input.query, results: list(body, 'news', NEWS_FIELDS) };
    },
  });
}

/**
 * Maps search: local businesses with address, rating, phone, website and
 * coordinates. One API call.
 */
export function searloMaps(options: SearloToolOptions = {}): Tool<SearloMapsInput, SearloMapsOutput> {
  return tool({
    description:
      'Find local businesses and places. Returns JSON with name, address, rating, review count, price level, category, phone, website, opening state and coordinates. Put the place in the query, for example "dentists in Austin TX".',
    inputSchema: z.object({
      query: z.string().min(1).max(500).describe('What and where, for example "coffee shops in Austin TX".'),
      num: z.number().int().min(1).max(20).optional().describe('Number of places, 1 to 20. Default 20.'),
      page,
      country,
      language,
      latitude: z.number().min(-90).max(90).optional().describe('Latitude to center the search on.'),
      longitude: z.number().min(-180).max(180).optional().describe('Longitude to center the search on.'),
    }),
    execute: async (input, { abortSignal }): Promise<SearloMapsOutput> => {
      const body = await searloGet<Item>(
        '/search/maps',
        {
          q: input.query,
          limit: input.num,
          page: input.page,
          gl: input.country,
          hl: input.language,
          lat: input.latitude,
          lng: input.longitude,
        },
        { ...options, timeoutMs: options.timeoutMs ?? 60_000, abortSignal },
      );
      return { query: input.query, places: list(body, 'places', PLACE_FIELDS) };
    },
  });
}

/**
 * The full results page: organic results plus the AI overview, ads, related
 * questions, related searches, videos and knowledge panel. One API call per
 * page; more credits when the AI overview has to be rendered.
 */
export function searloResultsPage(
  options: SearloResultsPageOptions = {},
): Tool<SearloResultsPageInput, SearloResultsPageOutput> {
  const { aiOverview: defaultOverview = true, ...client } = options;
  return tool({
    description:
      'Get the full search results page for a query as JSON: organic results, the AI overview, ads, related questions, related searches, videos and the knowledge panel. Use it when you need more than the organic links.',
    inputSchema: z.object({
      query: z.string().min(1).max(400).describe('The search query, as a person would type it.'),
      country,
      language,
      page,
      aiOverview: z
        .boolean()
        .optional()
        .describe(
          `Include the AI overview. Default ${defaultOverview}. Set false when you only need the other sections; it costs less.`,
        ),
    }),
    execute: async (input, { abortSignal }): Promise<SearloResultsPageOutput> => {
      const body = await searloGet<Item>(
        '/search/serp',
        {
          q: input.query,
          gl: input.country?.toLowerCase(),
          hl: input.language?.toLowerCase(),
          page: input.page,
          // On by default on the API; sent only to switch it off.
          aioverview: (input.aiOverview ?? defaultOverview) ? undefined : false,
        },
        { ...client, timeoutMs: client.timeoutMs ?? 120_000, abortSignal },
      );
      return {
        query: input.query,
        organic: list(body, 'organic', SERP_ORGANIC_FIELDS),
        aiOverview: body.aioverview ?? null,
        ads: body.ads ?? [],
        peopleAlsoAsk: body.peopleAlsoAsk ?? [],
        relatedSearches: body.relatedSearches ?? [],
        videos: body.videos ?? [],
        knowledgeGraph: body.knowledgeGraph ?? null,
      };
    },
  });
}

/**
 * Ask an AI answer engine (ChatGPT, Gemini, Microsoft Copilot, Google AI Mode
 * or Grok) and get its answer with the sources it cited. Billed per answer
 * (https://searlo.tech/pricing).
 */
export function searloAiAnswer(options: SearloAiAnswerOptions = {}): Tool<SearloAiAnswerInput, SearloAiAnswerOutput> {
  const defaultEngine = options.engine ?? 'chatgpt';
  return tool({
    description:
      'Ask a consumer AI answer engine a question the way a person would, and get back its answer with the sources it cited and the cited domains. Use it to see what an AI engine says about a brand, product or topic, and which sites it links to.',
    inputSchema: z.object({
      query: z.string().min(1).max(500).describe('The question, as a person would type it.'),
      engine: z.enum(SEARLO_AI_ENGINES).optional().describe(`Which AI engine to ask. Default ${defaultEngine}.`),
    }),
    execute: async (input, { abortSignal }): Promise<SearloAiAnswerOutput> => {
      const engine = input.engine ?? defaultEngine;
      const body = await searloGet<Item>(
        '/search/ai',
        { q: input.query, engine },
        { ...options, timeoutMs: options.timeoutMs ?? 150_000, abortSignal },
      );
      return {
        query: input.query,
        engine,
        answer: (body.answerMarkdown as string | undefined) || (body.answer as string | undefined) || '',
        citations: Array.isArray(body.citations) ? body.citations : [],
        sources: Array.isArray(body.sources) ? body.sources : [],
      };
    },
  });
}

/** Options for {@link searloTools}: shared client options plus each tool's default. */
export type SearloToolsOptions = SearloAiAnswerOptions & Pick<SearloResultsPageOptions, 'aiOverview'>;

/** All five Searlo tools, ready to pass as `tools` to `generateText` or `streamText`. */
export function searloTools(options: SearloToolsOptions = {}): {
  searloSearch: Tool<SearloSearchInput, SearloSearchOutput>;
  searloNews: Tool<SearloNewsInput, SearloNewsOutput>;
  searloMaps: Tool<SearloMapsInput, SearloMapsOutput>;
  searloResultsPage: Tool<SearloResultsPageInput, SearloResultsPageOutput>;
  searloAiAnswer: Tool<SearloAiAnswerInput, SearloAiAnswerOutput>;
} {
  const { engine, aiOverview, ...shared } = options;
  return {
    searloSearch: searloSearch(shared),
    searloNews: searloNews(shared),
    searloMaps: searloMaps(shared),
    searloResultsPage: searloResultsPage({ ...shared, aiOverview }),
    searloAiAnswer: searloAiAnswer({ ...shared, engine }),
  };
}
