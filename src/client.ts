/**
 * Minimal HTTP client for the Searlo API. Vendored so this package has no
 * runtime dependencies beyond its peers (`ai` and `zod`).
 */

export const DEFAULT_BASE_URL = 'https://api.searlo.tech/api/v1';

export interface SearloClientOptions {
  /** Searlo API key. Defaults to the `SEARLO_API_KEY` environment variable. */
  apiKey?: string;
  /** API base URL. Defaults to `https://api.searlo.tech/api/v1`. */
  baseURL?: string;
  /** Extra headers sent with every request. */
  headers?: Record<string, string>;
  /** Custom fetch implementation, for example in tests. Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** An error answer from the Searlo API, or a network failure. */
export class SearloError extends Error {
  /** HTTP status, or `undefined` when the request got no answer. */
  readonly status: number | undefined;
  /** The API's machine-readable error code, when it sent one. */
  readonly code: string | undefined;
  /** `true` when the same request may succeed later. */
  readonly retryable: boolean;

  constructor(message: string, options: { status?: number; code?: string; retryable?: boolean; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'SearloError';
    this.status = options.status;
    this.code = options.code;
    this.retryable = options.retryable ?? false;
  }
}

type Params = Record<string, string | number | boolean | undefined>;

function readEnvKey(): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.SEARLO_API_KEY;
}

function combineSignals(timeoutMs: number, outer?: AbortSignal) {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new SearloError(`Searlo request timed out after ${timeoutMs} ms`, { retryable: true })),
    timeoutMs,
  );
  const onAbort = () => controller.abort(outer?.reason);
  if (outer) {
    if (outer.aborted) controller.abort(outer.reason);
    else outer.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    },
  };
}

/** GET a Searlo endpoint and return the parsed JSON body. */
export async function searloGet<T = Record<string, unknown>>(
  path: string,
  params: Params,
  options: SearloClientOptions & { timeoutMs: number; abortSignal?: AbortSignal },
): Promise<T> {
  const apiKey = options.apiKey ?? readEnvKey();
  if (!apiKey) {
    throw new SearloError(
      'No Searlo API key. Pass apiKey or set the SEARLO_API_KEY environment variable. Get a key at https://dashboard.searlo.tech/auth',
    );
  }

  const url = new URL((options.baseURL ?? DEFAULT_BASE_URL).replace(/\/+$/, '') + path);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  }

  const doFetch = options.fetch ?? globalThis.fetch;
  const { signal, done } = combineSignals(options.timeoutMs, options.abortSignal);
  let response: Response;
  let text: string;
  try {
    response = await doFetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'searlo-ai-sdk',
        ...options.headers,
        'x-api-key': apiKey,
      },
      signal,
    });
    text = await response.text();
  } catch (error) {
    if (error instanceof SearloError) throw error;
    if (signal.aborted && signal.reason instanceof SearloError) throw signal.reason;
    if (options.abortSignal?.aborted) throw error;
    throw new SearloError(`Network error calling the Searlo API: ${(error as Error)?.message ?? error}`, {
      retryable: true,
      cause: error,
    });
  } finally {
    done();
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = text ? JSON.parse(text) : {};
    body = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { data: parsed };
  } catch {
    body = { message: text.slice(0, 500) };
  }

  if (response.ok && body.success !== false) return body as T;

  const status = response.status;
  let message = String(body.message ?? body.error ?? `HTTP ${status}`);
  if (status === 401) message = 'Invalid or missing Searlo API key.';
  else if (status === 402) message = `Not enough Searlo credits: ${message}`;
  const code = (body.code ?? body.errorCode) as string | undefined;
  throw new SearloError(`Searlo API error ${status}: ${message}`, {
    status,
    code,
    retryable: status === 429 || body.retryable === true,
  });
}
