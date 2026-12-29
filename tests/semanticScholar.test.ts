import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SemanticScholarClient,
  SemanticScholarError,
} from '../src/engine/semanticScholarClient';
import {
  retrieveExternalSourcesForDocument,
  verifyReferencesBatchExternally,
} from '../src/engine/providers';
import { ParsedReference } from '../src/types/integrity';

function makeJsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('Semantic Scholar Dual-Mode & Resilience Architecture', () => {
  it('1. Dual-Mode Auth: Public Mode omits x-api-key; Authenticated Mode sends x-api-key', async () => {
    const capturedHeaders: Array<Record<string, string>> = [];
    const mockFetch: typeof fetch = async (_url, init) => {
      capturedHeaders.push({ ...(init?.headers as Record<string, string>) });
      return makeJsonResponse({
        data: [
          {
            paperId: 'p1',
            title: 'Attention Is All You Need',
            abstract: 'We propose a new simple network architecture, the Transformer.',
            year: 2017,
            authors: [{ name: 'Ashish Vaswani' }],
            externalIds: { DOI: '10.48550/arXiv.1706.03762' },
          },
        ],
      });
    };

    const publicClient = new SemanticScholarClient({
      apiKey: '',
      minIntervalPublicMs: 0,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });
    assert.equal(publicClient.getAuthMode(), 'public');
    const pubResults = await publicClient.searchPapers('Attention Is All You Need', 2);
    assert.equal(pubResults.length, 1);
    assert.equal(capturedHeaders[0]['x-api-key'], undefined);

    const placeholderClient = new SemanticScholarClient({
      apiKey: 'MY_SEMANTIC_SCHOLAR_API_KEY',
      minIntervalPublicMs: 0,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });
    assert.equal(placeholderClient.getAuthMode(), 'public');

    const authClient = new SemanticScholarClient({
      apiKey: 's2-live-key-verified-123456',
      minIntervalAuthMs: 0,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });
    assert.equal(authClient.getAuthMode(), 'authenticated');
    const authResults = await authClient.searchPapers('Attention Is All You Need', 2);
    assert.equal(authResults.length, 1);
    assert.equal(capturedHeaders[1]['x-api-key'], 's2-live-key-verified-123456');
  });

  it('2. Request Deduplication: coalesces 4 concurrent identical calls into 1 upstream fetch', async () => {
    let fetchCount = 0;
    const mockFetch: typeof fetch = async () => {
      fetchCount++;
      await new Promise((r) => setTimeout(r, 25));
      return makeJsonResponse({
        data: [{ paperId: 'dedup1', title: 'Deep Residual Learning', year: 2016 }],
      });
    };

    const client = new SemanticScholarClient({
      apiKey: '',
      minIntervalPublicMs: 0,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });

    const results = await Promise.all([
      client.searchPapers('Deep Residual Learning', 3),
      client.searchPapers('Deep Residual Learning', 3),
      client.searchPapers('Deep Residual Learning', 3),
      client.searchPapers('Deep Residual Learning', 3),
    ]);

    assert.equal(fetchCount, 1);
    for (const r of results) {
      assert.equal(r.length, 1);
      assert.equal(r[0].title, 'Deep Residual Learning');
    }
    const snap = client.getStatus();
    assert.equal(snap.metrics.deduplicatedHits, 3);
    assert.equal(snap.metrics.totalRequests, 1);
  });

  it('3. Request Caching: serves repeated queries from bounded TTL cache without upstream fetch', async () => {
    let fetchCount = 0;
    const mockFetch: typeof fetch = async () => {
      fetchCount++;
      return makeJsonResponse({
        data: [{ paperId: 'c1', title: 'BERT Pre-training', year: 2019 }],
      });
    };

    const client = new SemanticScholarClient({
      apiKey: '',
      minIntervalPublicMs: 0,
      cacheTtlMs: 60_000,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });

    const first = await client.searchPapers('BERT Pre-training', 3);
    const second = await client.searchPapers('BERT Pre-training', 3);

    assert.equal(fetchCount, 1);
    assert.equal(first[0].title, 'BERT Pre-training');
    assert.equal(second[0].title, 'BERT Pre-training');
    assert.equal(client.getStatus().metrics.cacheHits, 1);
    assert.equal(client.getStatus().cacheSize, 1);
  });

  it('4. Rate Limiting: serializes distinct queries with configured minimum interval', async () => {
    const sleepDelays: number[] = [];
    const mockFetch: typeof fetch = async () =>
      makeJsonResponse({ data: [{ paperId: 'rl', title: 'Rate Limited Paper', year: 2024 }] });

    const client = new SemanticScholarClient({
      apiKey: '',
      minIntervalPublicMs: 120,
      fetchImpl: mockFetch,
      sleepImpl: async (ms) => {
        sleepDelays.push(ms);
      },
    });

    await Promise.all([
      client.searchPapers('query alpha one', 2),
      client.searchPapers('query beta two', 2),
      client.searchPapers('query gamma three', 2),
    ]);

    assert.equal(client.getStatus().metrics.totalRequests, 3);
    assert.ok(sleepDelays.length >= 2, `Expected >=2 rate-limit sleeps, got ${sleepDelays.length}`);
    assert.ok(sleepDelays.every((ms) => ms > 0 && ms <= 120));
  });

  it('5. Batch Processing: combines multiple DOIs in 1 POST /paper/batch call and reuses per-ID cache', async () => {
    const batchPayloads: string[][] = [];
    const mockFetch: typeof fetch = async (url, init) => {
      assert.ok(String(url).includes('/paper/batch'));
      assert.equal(init?.method, 'POST');
      const parsed = JSON.parse(String(init?.body || '{}')) as { ids: string[] };
      batchPayloads.push(parsed.ids);
      return makeJsonResponse(
        parsed.ids.map((id) => ({
          paperId: `pid_${id}`,
          title: `Paper for ${id}`,
          year: 2023,
          externalIds: { DOI: id.replace(/^DOI:/i, '') },
        }))
      );
    };

    const client = new SemanticScholarClient({
      apiKey: '',
      minIntervalPublicMs: 0,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });

    const firstBatch = await client.batchLookupPapers([
      'DOI:10.1000/alpha',
      'DOI:10.1000/beta',
      'DOI:10.1000/alpha', // duplicate
    ]);
    assert.equal(batchPayloads.length, 1);
    assert.deepEqual(batchPayloads[0], ['DOI:10.1000/alpha', 'DOI:10.1000/beta']);
    assert.equal(firstBatch.get('DOI:10.1000/alpha')?.found, true);
    assert.equal(firstBatch.get('DOI:10.1000/beta')?.found, true);

    // Second batch reuses cached DOI:10.1000/alpha and requests ONLY DOI:10.1000/gamma
    const secondBatch = await client.batchLookupPapers(['DOI:10.1000/alpha', 'DOI:10.1000/gamma']);
    assert.equal(batchPayloads.length, 2);
    assert.deepEqual(batchPayloads[1], ['DOI:10.1000/gamma']);
    assert.equal(secondBatch.get('DOI:10.1000/alpha')?.found, true);
    assert.equal(secondBatch.get('DOI:10.1000/gamma')?.found, true);
    assert.equal(client.getStatus().metrics.batchCalls, 2);
  });

  it('6. Exponential Backoff: retries HTTP 429 (Retry-After) & 503 before succeeding', async () => {
    let attempt = 0;
    const backoffSleeps: number[] = [];
    const mockFetch: typeof fetch = async () => {
      attempt++;
      if (attempt === 1) {
        return makeJsonResponse({ message: 'Too Many Requests' }, 429, { 'retry-after': '1' });
      }
      if (attempt === 2) {
        return makeJsonResponse({ message: 'Service Unavailable' }, 503);
      }
      return makeJsonResponse({
        data: [{ paperId: 'ok1', title: 'Recovered After Backoff', year: 2024 }],
      });
    };

    const client = new SemanticScholarClient({
      apiKey: '',
      minIntervalPublicMs: 0,
      maxRetries: 2,
      baseBackoffMs: 200,
      fetchImpl: mockFetch,
      sleepImpl: async (ms) => {
        backoffSleeps.push(ms);
      },
    });

    const docs = await client.searchPapers('Recovered After Backoff', 2);
    assert.equal(docs.length, 1);
    assert.equal(docs[0].title, 'Recovered After Backoff');
    assert.equal(attempt, 3);
    assert.equal(backoffSleeps.length, 2);
    assert.equal(backoffSleeps[0], 1000); // honored Retry-After: 1s
    assert.ok(backoffSleeps[1] >= 400); // exponential 200 * 2^1 + jitter
    assert.equal(client.getStatus().metrics.retriesPerformed, 2);
    assert.equal(client.getStatus().metrics.rateLimit429Count, 1);
  });

  it('7. Circuit Breaker: CLOSED -> OPEN on threshold -> fast-fail -> HALF_OPEN -> CLOSED on probe recovery', async () => {
    let fetchCalls = 0;
    let shouldSucceed = false;
    const mockFetch: typeof fetch = async () => {
      fetchCalls++;
      if (!shouldSucceed) {
        return makeJsonResponse({ message: 'Rate limit' }, 429);
      }
      return makeJsonResponse({
        data: [{ paperId: 'probe_ok', title: 'Circuit Recovered Paper', year: 2025 }],
      });
    };

    const client = new SemanticScholarClient({
      apiKey: '',
      minIntervalPublicMs: 0,
      maxRetries: 0,
      failureThreshold: 2,
      circuitCooldownMs: 60,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });

    await assert.rejects(() => client.searchPapers('fail query 1', 2), (e: unknown) => e instanceof SemanticScholarError && e.code === 'RATE_LIMITED');
    assert.equal(client.getStatus().circuitState, 'CLOSED');

    await assert.rejects(() => client.searchPapers('fail query 2', 2), (e: unknown) => e instanceof SemanticScholarError && e.code === 'RATE_LIMITED');
    assert.equal(client.getStatus().circuitState, 'OPEN');
    assert.equal(client.getStatus().metrics.circuitOpens, 1);

    // While OPEN, calls must fail fast WITHOUT calling fetch
    const callsBeforeOpenFastFail = fetchCalls;
    await assert.rejects(() => client.searchPapers('blocked while open', 2), (e: unknown) => e instanceof SemanticScholarError && e.code === 'CIRCUIT_OPEN');
    assert.equal(fetchCalls, callsBeforeOpenFastFail);

    // Wait for cooldown -> HALF_OPEN -> recovery -> CLOSED
    await new Promise((r) => setTimeout(r, 75));
    assert.equal(client.getStatus().circuitState, 'HALF_OPEN');

    shouldSucceed = true;
    const recovered = await client.searchPapers('probe query', 2);
    assert.equal(recovered.length, 1);
    assert.equal(client.getStatus().circuitState, 'CLOSED');
    assert.equal(client.getStatus().consecutiveFailures, 0);
  });

  it('8. Graceful Degradation: automatic Crossref + OpenAlex + CORE fallback when Semantic Scholar is rate-limited', async () => {
    const failingS2 = new SemanticScholarClient({
      apiKey: '',
      minIntervalPublicMs: 0,
      maxRetries: 0,
      failureThreshold: 1,
      fetchImpl: async () => makeJsonResponse({ message: 'Too Many Requests' }, 429),
      sleepImpl: async () => {},
    });

    const res = await retrieveExternalSourcesForDocument(
      ['Transformer architectures for academic text analysis'],
      ['semantic_scholar'],
      'quick',
      false,
      true,
      {
        s2Client: failingS2,
        searchCrossrefFn: async () => [
          {
            id: 'cr_fb_1',
            title: 'Crossref Fallback Paper',
            author: 'A. Researcher',
            year: '2024',
            doi: '10.1000/cr.fallback',
            text: 'Crossref fallback abstract.',
            provider: 'crossref',
            scopeChecked: 'Abstract & Metadata',
          },
        ],
        searchOpenAlexFn: async () => [
          {
            id: 'oa_fb_1',
            title: 'OpenAlex Fallback Paper',
            author: 'B. Scientist',
            year: '2024',
            doi: '10.1000/oa.fallback',
            text: 'OpenAlex fallback abstract.',
            provider: 'openalex',
            scopeChecked: 'Abstract & Metadata',
          },
        ],
        searchCoreFn: async () => [
          {
            id: 'core_fb_1',
            title: 'CORE Fallback Paper',
            author: 'C. Scholar',
            year: '2023',
            doi: '10.1000/core.fallback',
            text: 'CORE fallback abstract.',
            provider: 'core',
            scopeChecked: 'Abstract & Metadata',
          },
        ],
      }
    );

    const s2Status = res.statuses.find((s) => s.provider === 'semantic_scholar');
    assert.equal(s2Status?.status, 'rate_limited');
    assert.ok(s2Status?.note?.includes('fallback'));

    for (const fb of ['crossref', 'openalex', 'core'] as const) {
      const st = res.statuses.find((s) => s.provider === fb);
      assert.equal(st?.status, 'checked', `Expected fallback provider ${fb} to be checked`);
      assert.equal(st?.resultsRetrieved, 1);
      assert.ok(st?.note?.toLowerCase().includes('fallback'));
    }
    assert.equal(res.candidates.length, 3);
  });

  it('9. Batch Reference Verification: combines Semantic Scholar batch hits with Crossref/OpenAlex fallback', async () => {
    const refs: ParsedReference[] = [
      {
        id: 'ref_1',
        index: 1,
        rawText: 'Vaswani et al. (2017). Attention Is All You Need. doi:10.48550/arXiv.1706.03762',
        authors: ['Vaswani'],
        year: '2017',
        title: 'Attention Is All You Need',
        doi: '10.48550/arXiv.1706.03762',
        start: 0,
        end: 80,
        citedCount: 1,
        styleIssues: [],
      },
      {
        id: 'ref_2',
        index: 2,
        rawText: 'Nguyen (2023). Academic Integrity Review. doi:10.1000/fallback.only',
        authors: ['Nguyen'],
        year: '2023',
        title: 'Academic Integrity Review',
        doi: '10.1000/fallback.only',
        start: 81,
        end: 150,
        citedCount: 1,
        styleIssues: [],
      },
    ];

    const s2Partial = new SemanticScholarClient({
      apiKey: '',
      minIntervalPublicMs: 0,
      maxRetries: 0,
      fetchImpl: async () =>
        makeJsonResponse([
          {
            paperId: 's2_vaswani',
            title: 'Attention Is All You Need',
            year: 2017,
            authors: [{ name: 'Ashish Vaswani' }],
            externalIds: { DOI: '10.48550/arXiv.1706.03762' },
          },
          null, // second DOI missing in S2 -> triggers fallback
        ]),
      sleepImpl: async () => {},
    });

    const fallbackCalledFor: string[] = [];
    const verified = await verifyReferencesBatchExternally(refs, {
      s2Client: s2Partial,
      fallbackLookup: async (ref) => {
        fallbackCalledFor.push(ref.id);
        return {
          found: true,
          provider: 'crossref',
          title: ref.title,
          year: ref.year,
          doi: ref.doi,
        };
      },
    });

    assert.equal(verified.get('ref_1')?.provider, 'semantic_scholar');
    assert.equal(verified.get('ref_2')?.provider, 'crossref');
    assert.deepEqual(fallbackCalledFor, ['ref_2']);
  });

  it('10. Live Connectivity Verification: probes real Semantic Scholar Public Mode with legal Crossref/OpenAlex/CORE fallback', async () => {
    const liveS2 = new SemanticScholarClient({
      apiKey: '', // explicitly verify unauthenticated Public Mode works without API key
      maxRetries: 1,
      baseBackoffMs: 400,
      requestTimeoutMs: 7000,
    });
    assert.equal(liveS2.getAuthMode(), 'public');

    const liveResult = await retrieveExternalSourcesForDocument(
      ['Attention Is All You Need Transformer'],
      ['semantic_scholar'],
      'quick',
      false,
      true,
      { s2Client: liveS2 }
    );

    const s2Status = liveResult.statuses.find((s) => s.provider === 'semantic_scholar');
    assert.ok(s2Status, 'Expected semantic_scholar status entry');

    // Transparent reporting: either Semantic Scholar Public Mode returned real papers directly,
    // OR it hit public 429 rate-limits and legal fallback providers (Crossref/OpenAlex/CORE) succeeded cleanly.
    const checkedProviders = liveResult.statuses.filter((s) => s.status === 'checked');
    assert.ok(
      checkedProviders.length >= 1 && liveResult.candidates.length >= 1,
      `Expected live retrieval from Semantic Scholar Public Mode or legal fallback registries; got statuses=${JSON.stringify(liveResult.statuses)}`
    );
    console.info(
      `[Live S2 Check] mode=${liveS2.getAuthMode()} s2Status=${s2Status.status} checked=${checkedProviders.map((p) => `${p.provider}(${p.resultsRetrieved})`).join(', ')}`
    );
  });
});
