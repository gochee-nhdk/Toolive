import { CandidateSourceDoc } from './plagiarismEngine';
import { ExternalReferenceLookup } from './citationEngine';

export type SemanticScholarAuthMode = 'public' | 'authenticated';
export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface SemanticScholarPaper {
  paperId?: string;
  title?: string;
  abstract?: string | null;
  year?: number | null;
  venue?: string | null;
  url?: string | null;
  externalIds?: {
    DOI?: string;
    ArXiv?: string;
    PubMed?: string;
  } | null;
  authors?: Array<{ authorId?: string; name?: string }> | null;
}

export interface SemanticScholarStatusSnapshot {
  mode: SemanticScholarAuthMode;
  circuitState: CircuitState;
  consecutiveFailures: number;
  cooldownRemainingMs: number;
  cacheSize: number;
  metrics: {
    totalRequests: number;
    cacheHits: number;
    deduplicatedHits: number;
    retriesPerformed: number;
    rateLimit429Count: number;
    circuitOpens: number;
    batchCalls: number;
  };
}

export interface SemanticScholarClientOptions {
  apiKey?: string;
  baseUrl?: string;
  minIntervalPublicMs?: number;
  minIntervalAuthMs?: number;
  cacheTtlMs?: number;
  maxCacheEntries?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  failureThreshold?: number;
  circuitCooldownMs?: number;
  requestTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}

const DEFAULT_FIELDS = 'paperId,title,abstract,year,authors,externalIds,url,venue';
const DEFAULT_USER_AGENT = 'AcademicIntegrityPro/1.0 (https://academic-integrity-pro.local)';

function isValidApiKey(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^(your_|my_|placeholder|changeme|example)/i.test(trimmed)) return false;
  return trimmed.length >= 8;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class SemanticScholarError extends Error {
  readonly status?: number;
  readonly code: 'RATE_LIMITED' | 'CIRCUIT_OPEN' | 'TIMEOUT' | 'UPSTREAM_ERROR' | 'NETWORK_ERROR';

  constructor(
    message: string,
    code: SemanticScholarError['code'],
    status?: number
  ) {
    super(message);
    this.name = 'SemanticScholarError';
    this.code = code;
    this.status = status;
  }
}

export class SemanticScholarClient {
  private readonly baseUrl: string;
  private readonly explicitApiKey?: string;
  private readonly minIntervalPublicMs: number;
  private readonly minIntervalAuthMs: number;
  private readonly cacheTtlMs: number;
  private readonly maxCacheEntries: number;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly failureThreshold: number;
  private readonly circuitCooldownMs: number;
  private readonly requestTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;

  // Rate limiting queue chain
  private rateQueue: Promise<void> = Promise.resolve();
  private lastRequestAt = 0;

  // Bounded TTL cache
  private readonly cache = new Map<string, { expiresAt: number; value: unknown }>();

  // In-flight request deduplication map
  private readonly inflight = new Map<string, Promise<unknown>>();

  // Circuit breaker state
  private circuitState: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private circuitOpenedAt = 0;

  // Operational metrics (no user document contents stored here)
  private metrics = {
    totalRequests: 0,
    cacheHits: 0,
    deduplicatedHits: 0,
    retriesPerformed: 0,
    rateLimit429Count: 0,
    circuitOpens: 0,
    batchCalls: 0,
  };

  constructor(options: SemanticScholarClientOptions = {}) {
    this.explicitApiKey = options.apiKey;
    this.baseUrl = (options.baseUrl || 'https://api.semanticscholar.org/graph/v1').replace(/\/+$/, '');
    this.minIntervalPublicMs = options.minIntervalPublicMs ?? 1100;
    this.minIntervalAuthMs = options.minIntervalAuthMs ?? 1050;
    this.cacheTtlMs = options.cacheTtlMs ?? 10 * 60 * 1000;
    this.maxCacheEntries = options.maxCacheEntries ?? 200;
    this.maxRetries = options.maxRetries ?? 2;
    this.baseBackoffMs = options.baseBackoffMs ?? 600;
    this.failureThreshold = options.failureThreshold ?? 3;
    this.circuitCooldownMs = options.circuitCooldownMs ?? 45_000;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 7000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.sleepImpl = options.sleepImpl ?? defaultSleep;
  }

  private resolveApiKey(): string | undefined {
    const candidate = this.explicitApiKey !== undefined ? this.explicitApiKey : process.env.SEMANTIC_SCHOLAR_API_KEY;
    return isValidApiKey(candidate) ? candidate!.trim() : undefined;
  }

  public getAuthMode(): SemanticScholarAuthMode {
    return this.resolveApiKey() ? 'authenticated' : 'public';
  }

  public getStatus(): SemanticScholarStatusSnapshot {
    this.evaluateCircuitState();
    const cooldownRemainingMs =
      this.circuitState === 'OPEN'
        ? Math.max(0, this.circuitCooldownMs - (Date.now() - this.circuitOpenedAt))
        : 0;
    return {
      mode: this.getAuthMode(),
      circuitState: this.circuitState,
      consecutiveFailures: this.consecutiveFailures,
      cooldownRemainingMs,
      cacheSize: this.cache.size,
      metrics: { ...this.metrics },
    };
  }

  public resetForTests(): void {
    this.cache.clear();
    this.inflight.clear();
    this.circuitState = 'CLOSED';
    this.consecutiveFailures = 0;
    this.circuitOpenedAt = 0;
    this.lastRequestAt = 0;
    this.metrics = {
      totalRequests: 0,
      cacheHits: 0,
      deduplicatedHits: 0,
      retriesPerformed: 0,
      rateLimit429Count: 0,
      circuitOpens: 0,
      batchCalls: 0,
    };
  }

  private evaluateCircuitState(): void {
    if (this.circuitState === 'OPEN' && Date.now() - this.circuitOpenedAt >= this.circuitCooldownMs) {
      this.circuitState = 'HALF_OPEN';
    }
  }

  private recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.circuitState = 'CLOSED';
  }

  private recordFailure(): void {
    this.consecutiveFailures++;
    if (this.circuitState === 'HALF_OPEN' || this.consecutiveFailures >= this.failureThreshold) {
      this.circuitState = 'OPEN';
      this.circuitOpenedAt = Date.now();
      this.metrics.circuitOpens++;
    }
  }

  private getFromCache<T>(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    this.metrics.cacheHits++;
    return entry.value as T;
  }

  private putInCache(key: string, value: unknown): void {
    if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    this.cache.set(key, {
      expiresAt: Date.now() + this.cacheTtlMs,
      value,
    });
  }

  private async acquireRateSlot(): Promise<void> {
    const minInterval = this.getAuthMode() === 'authenticated' ? this.minIntervalAuthMs : this.minIntervalPublicMs;
    const prev = this.rateQueue;
    let release!: () => void;
    this.rateQueue = new Promise<void>((r) => {
      release = r;
    });
    await prev;
    try {
      const elapsed = Date.now() - this.lastRequestAt;
      if (this.lastRequestAt > 0 && elapsed < minInterval) {
        await this.sleepImpl(minInterval - elapsed);
      }
      this.lastRequestAt = Date.now();
    } finally {
      release();
    }
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': DEFAULT_USER_AGENT,
      ...(extra || {}),
    };
    const key = this.resolveApiKey();
    if (key) {
      headers['x-api-key'] = key;
    }
    return headers;
  }

  private async executeWithResilience<T>(
    cacheKey: string,
    url: string,
    init: RequestInit = {}
  ): Promise<T> {
    // 1. Check TTL cache
    const cached = this.getFromCache<T>(cacheKey);
    if (cached !== undefined) return cached;

    // 2. Request deduplication (coalesce identical concurrent calls)
    const existing = this.inflight.get(cacheKey);
    if (existing) {
      this.metrics.deduplicatedHits++;
      return existing as Promise<T>;
    }

    // 3. Circuit breaker gate
    this.evaluateCircuitState();
    if (this.circuitState === 'OPEN') {
      throw new SemanticScholarError(
        `Semantic Scholar circuit breaker is OPEN (cooldown ${Math.ceil(
          Math.max(0, this.circuitCooldownMs - (Date.now() - this.circuitOpenedAt)) / 1000
        )}s). Falling back to alternative open scholarly registries.`,
        'CIRCUIT_OPEN'
      );
    }

    const task = (async (): Promise<T> => {
      let lastError: SemanticScholarError | null = null;

      for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
        await this.acquireRateSlot();
        this.metrics.totalRequests++;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);

        try {
          const resp = await this.fetchImpl(url, {
            ...init,
            signal: controller.signal,
            headers: this.buildHeaders(init.headers as Record<string, string> | undefined),
          });

          if (resp.ok) {
            const json = (await resp.json()) as T;
            this.recordSuccess();
            this.putInCache(cacheKey, json);
            return json;
          }

          if (resp.status === 404) {
            // 404 is a valid "not found" response, not an upstream outage
            this.recordSuccess();
            return null as unknown as T;
          }

          if (resp.status === 429) {
            this.metrics.rateLimit429Count++;
            lastError = new SemanticScholarError(
              `Semantic Scholar rate limited (${this.getAuthMode()} mode, HTTP 429).`,
              'RATE_LIMITED',
              429
            );
            if (attempt < this.maxRetries) {
              const retryAfterSec = Number(resp.headers?.get?.('retry-after') || '0');
              const jitter = Math.floor(Math.random() * 150);
              const delayMs =
                retryAfterSec > 0 && retryAfterSec <= 10
                  ? retryAfterSec * 1000
                  : this.baseBackoffMs * 2 ** attempt + jitter;
              this.metrics.retriesPerformed++;
              await this.sleepImpl(delayMs);
              continue;
            }
            this.recordFailure();
            throw lastError;
          }

          if (resp.status >= 500) {
            lastError = new SemanticScholarError(
              `Semantic Scholar upstream error HTTP ${resp.status}.`,
              'UPSTREAM_ERROR',
              resp.status
            );
            if (attempt < this.maxRetries) {
              const jitter = Math.floor(Math.random() * 150);
              this.metrics.retriesPerformed++;
              await this.sleepImpl(this.baseBackoffMs * 2 ** attempt + jitter);
              continue;
            }
            this.recordFailure();
            throw lastError;
          }

          // Non-retryable 4xx (e.g., 400, 403)
          this.recordFailure();
          throw new SemanticScholarError(
            `Semantic Scholar request rejected (HTTP ${resp.status}).`,
            'UPSTREAM_ERROR',
            resp.status
          );
        } catch (err) {
          if (err instanceof SemanticScholarError) {
            throw err;
          }
          const isAbort = err instanceof Error && err.name === 'AbortError';
          lastError = new SemanticScholarError(
            isAbort
              ? 'Semantic Scholar request timed out.'
              : `Semantic Scholar network error: ${err instanceof Error ? err.message : 'unknown'}`,
            isAbort ? 'TIMEOUT' : 'NETWORK_ERROR'
          );
          if (attempt < this.maxRetries) {
            const jitter = Math.floor(Math.random() * 120);
            this.metrics.retriesPerformed++;
            await this.sleepImpl(this.baseBackoffMs * 2 ** attempt + jitter);
            continue;
          }
          this.recordFailure();
          throw lastError;
        } finally {
          clearTimeout(timer);
        }
      }

      this.recordFailure();
      throw lastError ?? new SemanticScholarError('Semantic Scholar request failed.', 'UPSTREAM_ERROR');
    })();

    this.inflight.set(cacheKey, task);
    try {
      return await task;
    } finally {
      this.inflight.delete(cacheKey);
    }
  }

  public async searchPapers(query: string, limit = 4): Promise<CandidateSourceDoc[]> {
    const cleanQuery = query.trim().replace(/\s+/g, ' ').slice(0, 180);
    if (!cleanQuery) return [];
    const safeLimit = Math.max(1, Math.min(10, limit));
    const params = new URLSearchParams({
      query: cleanQuery,
      limit: String(safeLimit),
      fields: DEFAULT_FIELDS,
    });
    const url = `${this.baseUrl}/paper/search?${params.toString()}`;
    const cacheKey = `search:${cleanQuery.toLowerCase()}:${safeLimit}`;

    const data = await this.executeWithResilience<{ data?: SemanticScholarPaper[] } | null>(cacheKey, url, {
      method: 'GET',
    });

    const papers = data?.data ?? [];
    return papers
      .filter((p) => p && p.title)
      .map((p) => this.paperToCandidateDoc(p));
  }

  public async getPaperByDoi(doi: string): Promise<ExternalReferenceLookup> {
    const cleanDoi = doi.trim().replace(/^https?:\/\/doi\.org\//i, '');
    if (!cleanDoi) return { found: false, provider: 'semantic_scholar' };

    const url = `${this.baseUrl}/paper/DOI:${encodeURIComponent(cleanDoi)}?fields=${encodeURIComponent(DEFAULT_FIELDS)}`;
    const cacheKey = `doi:${cleanDoi.toLowerCase()}`;
    const paper = await this.executeWithResilience<SemanticScholarPaper | null>(cacheKey, url, {
      method: 'GET',
    });

    if (!paper || !paper.title) {
      return { found: false, provider: 'semantic_scholar' };
    }
    return this.paperToReferenceLookup(paper);
  }

  /**
   * Batch Processing via official POST /graph/v1/paper/batch endpoint.
   * Automatically deduplicates IDs, reuses individual DOI cache entries, and chunks requests (max 50 per call).
   */
  public async batchLookupPapers(ids: string[]): Promise<Map<string, ExternalReferenceLookup>> {
    const results = new Map<string, ExternalReferenceLookup>();
    const uniqueIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
    if (uniqueIds.length === 0) return results;

    const missingIds: string[] = [];
    for (const id of uniqueIds) {
      const normalizedKey = `batch_id:${id.toLowerCase()}`;
      const cached = this.getFromCache<SemanticScholarPaper | null>(normalizedKey);
      if (cached !== undefined) {
        results.set(id, cached ? this.paperToReferenceLookup(cached) : { found: false, provider: 'semantic_scholar' });
      } else {
        missingIds.push(id);
      }
    }

    // Process in bounded batches of 50
    for (let i = 0; i < missingIds.length; i += 50) {
      const chunk = missingIds.slice(i, i + 50);
      const url = `${this.baseUrl}/paper/batch?fields=${encodeURIComponent(DEFAULT_FIELDS)}`;
      const batchCacheKey = `batch:${chunk.map((x) => x.toLowerCase()).sort().join('|')}`;
      this.metrics.batchCalls++;

      const responsePapers = await this.executeWithResilience<Array<SemanticScholarPaper | null> | null>(
        batchCacheKey,
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: chunk }),
        }
      );

      if (Array.isArray(responsePapers)) {
        for (let j = 0; j < chunk.length; j++) {
          const reqId = chunk[j];
          const paper = responsePapers[j] ?? null;
          this.putInCache(`batch_id:${reqId.toLowerCase()}`, paper);
          results.set(
            reqId,
            paper && paper.title
              ? this.paperToReferenceLookup(paper)
              : { found: false, provider: 'semantic_scholar' }
          );
        }
      }
    }

    return results;
  }

  private paperToCandidateDoc(p: SemanticScholarPaper): CandidateSourceDoc {
    const title = String(p.title || 'Untitled Semantic Scholar Work');
    const abstract = p.abstract ? String(p.abstract).trim() : '';
    const authors = (p.authors ?? [])
      .map((a) => a?.name)
      .filter(Boolean)
      .slice(0, 4)
      .join(', ');
    const doi = p.externalIds?.DOI;
    return {
      id: `s2_${String(p.paperId || doi || title).replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40)}`,
      title,
      author: authors || 'Unknown Author',
      year: p.year ? String(p.year) : 'N/A',
      doi,
      url: p.url || (doi ? `https://doi.org/${doi}` : undefined),
      text: abstract ? `${title}. ${abstract}` : title,
      provider: 'semantic_scholar',
      scopeChecked: abstract ? 'Abstract & Metadata' : 'Metadata Only',
    };
  }

  private paperToReferenceLookup(p: SemanticScholarPaper): ExternalReferenceLookup {
    const doi = p.externalIds?.DOI;
    return {
      found: true,
      provider: 'semantic_scholar',
      title: p.title,
      authors: (p.authors ?? []).map((a) => a?.name).filter((x): x is string => Boolean(x)),
      year: p.year ? String(p.year) : undefined,
      journal: p.venue || undefined,
      doi,
      url: p.url || (doi ? `https://doi.org/${doi}` : undefined),
      isRetracted: String(p.title || '').toLowerCase().startsWith('retracted:'),
    };
  }
}

export const semanticScholarClient = new SemanticScholarClient();
