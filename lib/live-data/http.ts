/** Minimal fetch wrapper for the ingestion sources: timeouts, JSON, readable errors. */
export type FetchFn = typeof fetch;

export class SourceError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "SourceError";
  }
}

export async function getJson<T>(
  fetchFn: FetchFn,
  url: string,
  init: { headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(url, {
      headers: { accept: "application/json", ...init.headers },
      signal: AbortSignal.timeout(init.timeoutMs ?? 10_000),
    });
  } catch (err) {
    throw new SourceError(`request failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!res.ok) throw new SourceError(`HTTP ${res.status}`, res.status);
  try {
    return (await res.json()) as T;
  } catch {
    throw new SourceError("response was not JSON");
  }
}

/** Runs `fn` over `items` with at most `limit` in flight; failures become `null`. */
export async function mapLimit<I, O>(items: readonly I[], limit: number, fn: (item: I) => Promise<O>): Promise<(O | null)[]> {
  const out: (O | null)[] = new Array(items.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i]);
      } catch {
        out[i] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
