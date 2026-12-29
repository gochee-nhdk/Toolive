export type CostClassification =
  | 'LOCAL_FREE'
  | 'OPEN_SOURCE_LOCAL'
  | 'PUBLIC_FREE_API'
  | 'FREE_TIER_WITH_LIMITS'
  | 'PAID_SERVICE'
  | 'UNKNOWN_COST'
  | 'UNAVAILABLE';

export type CostGuardStatus =
  | 'ZERO-COST VERIFIED'
  | 'FREE QUOTA AVAILABLE'
  | 'FREE QUOTA EXHAUSTED'
  | 'PAID REQUEST BLOCKED'
  | 'UNKNOWN COST BLOCKED'
  | 'LOCAL PROCESSING ACTIVE'
  | 'OFFLINE MODE ACTIVE';

export type GovernedResourceId =
  | 'user_corpus'
  | 'local_repository'
  | 'local_nlp_engine'
  | 'local_ai_stylometrics'
  | 'local_semantic_vectorizer'
  | 'crossref'
  | 'openalex'
  | 'semantic_scholar'
  | 'core'
  | 'doaj'
  | 'zenodo'
  | 'hal'
  | 'openaire'
  | 'arxiv'
  | 'europe_pmc'
  | 'unpaywall'
  | 'wikipedia_vi'
  | 'wikipedia_en'
  | 'google_search_grounding'
  | 'gemini_embeddings'
  | 'gemini_discourse'
  | 'gemini_ocr';

export interface GovernedResourceState {
  id: GovernedResourceId;
  name: string;
  category: 'local_engine' | 'open_registry' | 'cloud_ai_blocked';
  costClassification: CostClassification;
  requiresApiKey: boolean;
  licenseOrTerms: string;
  dailyQuotaLimit: number | null; // null = unlimited local / public
  windowQuotaLimit: number | null; // per-minute hard cap
  requestsUsedToday: number;
  requestsUsedWindow: number;
  blockedRequests: number;
  dailyResetAt: string;
  windowResetAt: string;
  estimatedBillableUsd: number | null; // 0 when verified free; null if unknown/paid
  notes: string;
}

export interface CostAuditEntry {
  id: string;
  timestamp: string;
  resourceId: GovernedResourceId;
  action: string;
  costClassification: CostClassification;
  decision: 'ALLOWED' | 'BLOCKED';
  guardStatus: CostGuardStatus;
  reason: string;
  verifiedCostUsd: number | null;
}

export interface CostAuthorizationResult {
  allowed: boolean;
  resourceId: GovernedResourceId;
  costClassification: CostClassification;
  guardStatus: CostGuardStatus;
  reason: string;
  remainingDailyQuota: number | null;
}

export interface CostGovernanceSnapshot {
  zeroCostPolicyActive: boolean;
  operatingMode: 'OFFLINE_LOCAL_ONLY' | 'LOCAL_FIRST_ZERO_COST' | 'HYBRID_FREE_APIS';
  costGuardStatus: CostGuardStatus;
  estimatedBillableApiCostUsd: number | null;
  costVerificationNote: string;
  totalAllowedRequests: number;
  totalBlockedRequests: number;
  paidOrUnknownBlockedCount: number;
  quotaExhaustedBlockedCount: number;
  resources: GovernedResourceState[];
  recentAuditLog: CostAuditEntry[];
}

interface ResourceSeed {
  id: GovernedResourceId;
  name: string;
  category: 'local_engine' | 'open_registry' | 'cloud_ai_blocked';
  costClassification: CostClassification;
  requiresApiKey: boolean;
  licenseOrTerms: string;
  dailyQuotaLimit: number | null;
  windowQuotaLimit: number | null;
  estimatedBillableUsd: number | null;
  notes: string;
}

const RESOURCE_CATALOG: ResourceSeed[] = [
  {
    id: 'local_nlp_engine',
    name: 'Local Multi-Algorithm Plagiarism & Hybrid Retrieval Engine',
    category: 'local_engine',
    costClassification: 'OPEN_SOURCE_LOCAL',
    requiresApiKey: false,
    licenseOrTerms: 'Apache-2.0 / Local Execution (Rabin-Karp, Winnowing, SimHash, MinHash/LSH, BM25, RRF, LCS, Smith-Waterman)',
    dailyQuotaLimit: null,
    windowQuotaLimit: null,
    estimatedBillableUsd: 0,
    notes: 'Runs 100% locally in Node.js or Browser with zero external network cost.',
  },
  {
    id: 'local_ai_stylometrics',
    name: 'Local Multi-Layer AI Stylometric & Vietnamese Pipeline',
    category: 'local_engine',
    costClassification: 'OPEN_SOURCE_LOCAL',
    requiresApiKey: false,
    licenseOrTerms: 'Apache-2.0 / Local Statistical Execution (Entropy, Burstiness, MATTR, LZ Compression, Zipf, Drift)',
    dailyQuotaLimit: null,
    windowQuotaLimit: null,
    estimatedBillableUsd: 0,
    notes: 'Zero LLM API calls required; transparent uncalibrated signal with agreement & uncertainty.',
  },
  {
    id: 'local_semantic_vectorizer',
    name: 'Local Multilingual Character/Concept Semantic Vectorizer',
    category: 'local_engine',
    costClassification: 'OPEN_SOURCE_LOCAL',
    requiresApiKey: false,
    licenseOrTerms: 'Apache-2.0 / Local Deterministic Char-Ngram + EN↔VI Subspace TF-IDF Vectorizer',
    dailyQuotaLimit: null,
    windowQuotaLimit: null,
    estimatedBillableUsd: 0,
    notes: 'Replaces billable cloud embedding APIs with deterministic local multilingual vector cosine.',
  },
  {
    id: 'user_corpus',
    name: 'User Uploaded Reference Documents',
    category: 'local_engine',
    costClassification: 'LOCAL_FREE',
    requiresApiKey: false,
    licenseOrTerms: 'User-Owned Local Content (Zero Server Retention)',
    dailyQuotaLimit: null,
    windowQuotaLimit: null,
    estimatedBillableUsd: 0,
    notes: 'In-memory local full-text comparison only.',
  },
  {
    id: 'local_repository',
    name: 'Local IndexedDB Knowledge Repository',
    category: 'local_engine',
    costClassification: 'LOCAL_FREE',
    requiresApiKey: false,
    licenseOrTerms: 'Browser-Local IndexedDB Storage (Private to Device)',
    dailyQuotaLimit: null,
    windowQuotaLimit: null,
    estimatedBillableUsd: 0,
    notes: 'Offline-capable local BM25 + fingerprint index for user-provided documents.',
  },
  {
    id: 'crossref',
    name: 'Crossref REST API (Polite Pool / Public)',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'Crossref Public API Terms (CC0 Metadata; optional CROSSREF_MAILTO polite pool)',
    dailyQuotaLimit: 2000,
    windowQuotaLimit: 30,
    estimatedBillableUsd: 0,
    notes: 'Legal open DOI and bibliographic metadata registry; no payment required.',
  },
  {
    id: 'openalex',
    name: 'OpenAlex Open Scholarly Graph',
    category: 'open_registry',
    costClassification: 'FREE_TIER_WITH_LIMITS',
    requiresApiKey: false,
    licenseOrTerms: 'CC0 OpenAlex Metadata & Abstracts (Free Tier Daily Budget Guard Active)',
    dailyQuotaLimit: 1000,
    windowQuotaLimit: 25,
    estimatedBillableUsd: 0,
    notes: 'Hard client-side cap enforced before free daily quota; never triggers paid overage.',
  },
  {
    id: 'semantic_scholar',
    name: 'Semantic Scholar Graph API v1 (Dual-Mode)',
    category: 'open_registry',
    costClassification: 'FREE_TIER_WITH_LIMITS',
    requiresApiKey: false,
    licenseOrTerms: 'AI2 Semantic Scholar API License (Public Mode or Free Optional x-api-key)',
    dailyQuotaLimit: 500,
    windowQuotaLimit: 15,
    estimatedBillableUsd: 0,
    notes: 'Public Mode works without API key; automatic circuit breaker & free fallback chain.',
  },
  {
    id: 'core',
    name: 'CORE Open Access Repository API v3',
    category: 'open_registry',
    costClassification: 'FREE_TIER_WITH_LIMITS',
    requiresApiKey: false,
    licenseOrTerms: 'CORE API Terms (Free Non-Commercial / Research Access)',
    dailyQuotaLimit: 400,
    windowQuotaLimit: 10,
    estimatedBillableUsd: 0,
    notes: 'Strict per-minute & daily free quota guard enforced prior to dispatch.',
  },
  {
    id: 'doaj',
    name: 'DOAJ — Directory of Open Access Journals API v3',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'DOAJ Public Open API (CC BY-SA Metadata; No API Key Required)',
    dailyQuotaLimit: 1000,
    windowQuotaLimit: 20,
    estimatedBillableUsd: 0,
    notes: 'Peer-reviewed open-access journals worldwide including Vietnamese OA journals.',
  },
  {
    id: 'zenodo',
    name: 'Zenodo Open Research Repository (CERN)',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'Zenodo REST API Public Terms (Open Science Preprints, Theses & Datasets)',
    dailyQuotaLimit: 600,
    windowQuotaLimit: 15,
    estimatedBillableUsd: 0,
    notes: '100% free public REST API without authentication.',
  },
  {
    id: 'hal',
    name: 'HAL Open Science Archive API',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'HAL CNRS Public Open API (Open Scholarly Metadata & Abstracts)',
    dailyQuotaLimit: 1000,
    windowQuotaLimit: 20,
    estimatedBillableUsd: 0,
    notes: '100% free public Solr/JSON endpoint for open theses and articles.',
  },
  {
    id: 'openaire',
    name: 'OpenAIRE Research Graph API',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'OpenAIRE Public Graph API (CC-BY Open Scholarly Metadata)',
    dailyQuotaLimit: 600,
    windowQuotaLimit: 15,
    estimatedBillableUsd: 0,
    notes: 'Federated European & global open-access publication graph.',
  },
  {
    id: 'arxiv',
    name: 'arXiv Open Preprint Atom API',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'arXiv API Terms of Use (Public Open Preprint Abstracts)',
    dailyQuotaLimit: 500,
    windowQuotaLimit: 12,
    estimatedBillableUsd: 0,
    notes: 'Free public Atom XML feed with polite rate caps.',
  },
  {
    id: 'europe_pmc',
    name: 'Europe PMC / PubMed Central Open Access API',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'EMBL-EBI Europe PMC Public REST API (No Key Required)',
    dailyQuotaLimit: 1000,
    windowQuotaLimit: 25,
    estimatedBillableUsd: 0,
    notes: 'Free biomedical & life-sciences open metadata and abstracts.',
  },
  {
    id: 'unpaywall',
    name: 'Unpaywall Open Access DOI Resolver',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'Unpaywall Public API (100,000 free DOI lookups/day with email parameter)',
    dailyQuotaLimit: 1000,
    windowQuotaLimit: 20,
    estimatedBillableUsd: 0,
    notes: 'Verifies legal open-access PDF/landing availability for DOIs.',
  },
  {
    id: 'wikipedia_vi',
    name: 'Wikimedia / Wikipedia Tiếng Việt Open API',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'Wikimedia REST / Action API (CC BY-SA 4.0 Public Knowledge)',
    dailyQuotaLimit: 1000,
    windowQuotaLimit: 20,
    estimatedBillableUsd: 0,
    notes: '100% free Vietnamese encyclopedic reference screening.',
  },
  {
    id: 'wikipedia_en',
    name: 'Wikimedia / Wikipedia English Open API',
    category: 'open_registry',
    costClassification: 'PUBLIC_FREE_API',
    requiresApiKey: false,
    licenseOrTerms: 'Wikimedia REST / Action API (CC BY-SA 4.0 Public Knowledge)',
    dailyQuotaLimit: 1000,
    windowQuotaLimit: 20,
    estimatedBillableUsd: 0,
    notes: '100% free English encyclopedic reference screening.',
  },
  {
    id: 'google_search_grounding',
    name: 'Google Search Grounding (Cloud LLM Tool)',
    category: 'cloud_ai_blocked',
    costClassification: 'PAID_SERVICE',
    requiresApiKey: true,
    licenseOrTerms: 'Google Cloud / Gemini API Billing Terms (Blocked in Zero-Cost Mode)',
    dailyQuotaLimit: 0,
    windowQuotaLimit: 0,
    estimatedBillableUsd: null,
    notes: 'Hard-blocked by Zero-Cost Policy because Search Grounding may incur per-query billing.',
  },
  {
    id: 'gemini_embeddings',
    name: 'Gemini Cloud Embeddings API',
    category: 'cloud_ai_blocked',
    costClassification: 'UNKNOWN_COST',
    requiresApiKey: true,
    licenseOrTerms: 'Gemini API Terms (Replaced by Local Multilingual Vectorizer in Zero-Cost Mode)',
    dailyQuotaLimit: 0,
    windowQuotaLimit: 0,
    estimatedBillableUsd: null,
    notes: 'Hard-blocked in Zero-Cost Mode because API key billing tier cannot be guaranteed $0 at runtime.',
  },
  {
    id: 'gemini_discourse',
    name: 'Gemini Cloud Discourse Reviewer',
    category: 'cloud_ai_blocked',
    costClassification: 'UNKNOWN_COST',
    requiresApiKey: true,
    licenseOrTerms: 'Gemini API Terms (Replaced by Local Multi-Layer AI Engine in Zero-Cost Mode)',
    dailyQuotaLimit: 0,
    windowQuotaLimit: 0,
    estimatedBillableUsd: null,
    notes: 'Hard-blocked in Zero-Cost Mode to guarantee $0 API operating cost.',
  },
  {
    id: 'gemini_ocr',
    name: 'Gemini Cloud Multimodal PDF OCR',
    category: 'cloud_ai_blocked',
    costClassification: 'UNKNOWN_COST',
    requiresApiKey: true,
    licenseOrTerms: 'Gemini API Terms (Blocked in Zero-Cost Mode; use local text PDF/DOCX/TXT)',
    dailyQuotaLimit: 0,
    windowQuotaLimit: 0,
    estimatedBillableUsd: null,
    notes: 'Hard-blocked in Zero-Cost Mode to prevent unexpected multimodal token charges.',
  },
];

const ALLOWED_ZERO_COST_CLASSES = new Set<CostClassification>([
  'LOCAL_FREE',
  'OPEN_SOURCE_LOCAL',
  'PUBLIC_FREE_API',
  'FREE_TIER_WITH_LIMITS',
]);

export class CostGovernanceEngine {
  private readonly resources = new Map<GovernedResourceId, GovernedResourceState>();
  private readonly auditLog: CostAuditEntry[] = [];
  private readonly maxAuditEntries = 80;
  private totalAllowed = 0;
  private totalBlocked = 0;
  private paidOrUnknownBlocked = 0;
  private quotaExhaustedBlocked = 0;
  private auditSeq = 0;
  private readonly zeroCostPolicyEnforced = true;

  constructor(private readonly nowFn: () => number = () => Date.now()) {
    this.resetAll();
  }

  public resetAll(): void {
    this.resources.clear();
    this.auditLog.length = 0;
    this.totalAllowed = 0;
    this.totalBlocked = 0;
    this.paidOrUnknownBlocked = 0;
    this.quotaExhaustedBlocked = 0;
    this.auditSeq = 0;

    const now = this.nowFn();
    const dailyReset = new Date(now + 24 * 60 * 60 * 1000).toISOString();
    const windowReset = new Date(now + 60 * 1000).toISOString();

    for (const seed of RESOURCE_CATALOG) {
      this.resources.set(seed.id, {
        ...seed,
        requestsUsedToday: 0,
        requestsUsedWindow: 0,
        blockedRequests: 0,
        dailyResetAt: dailyReset,
        windowResetAt: windowReset,
      });
    }
  }

  public setCustomQuotaForTesting(
    resourceId: GovernedResourceId,
    dailyQuotaLimit: number | null,
    windowQuotaLimit: number | null
  ): void {
    const state = this.resources.get(resourceId);
    if (!state) return;
    state.dailyQuotaLimit = dailyQuotaLimit;
    state.windowQuotaLimit = windowQuotaLimit;
  }

  private maybeRollWindows(state: GovernedResourceState): void {
    const now = this.nowFn();
    if (now >= Date.parse(state.windowResetAt)) {
      state.requestsUsedWindow = 0;
      state.windowResetAt = new Date(now + 60 * 1000).toISOString();
    }
    if (now >= Date.parse(state.dailyResetAt)) {
      state.requestsUsedToday = 0;
      state.dailyResetAt = new Date(now + 24 * 60 * 60 * 1000).toISOString();
    }
  }

  private recordAudit(entry: Omit<CostAuditEntry, 'id' | 'timestamp'>): void {
    this.auditLog.unshift({
      id: `cg_${++this.auditSeq}`,
      timestamp: new Date(this.nowFn()).toISOString(),
      ...entry,
    });
    if (this.auditLog.length > this.maxAuditEntries) {
      this.auditLog.length = this.maxAuditEntries;
    }
  }

  /**
   * Strict pre-flight Zero-Cost authorization gate.
   * MUST be called BEFORE any external network request or model dispatch.
   * Never leaks API keys, tokens, or raw document text into audit logs.
   */
  public authorizeRequest(
    resourceId: GovernedResourceId,
    action = 'query'
  ): CostAuthorizationResult {
    const state = this.resources.get(resourceId);
    if (!state) {
      this.totalBlocked++;
      this.paidOrUnknownBlocked++;
      const reason = `Unregistered resource "${resourceId}" blocked: cost cannot be verified as $0.`;
      this.recordAudit({
        resourceId: 'gemini_discourse',
        action: `${action}:${resourceId}`,
        costClassification: 'UNKNOWN_COST',
        decision: 'BLOCKED',
        guardStatus: 'UNKNOWN COST BLOCKED',
        reason,
        verifiedCostUsd: null,
      });
      return {
        allowed: false,
        resourceId,
        costClassification: 'UNKNOWN_COST',
        guardStatus: 'UNKNOWN COST BLOCKED',
        reason,
        remainingDailyQuota: 0,
      };
    }

    this.maybeRollWindows(state);

    // 1. Absolute Zero-Cost block on PAID_SERVICE, UNKNOWN_COST, UNAVAILABLE
    if (this.zeroCostPolicyEnforced && !ALLOWED_ZERO_COST_CLASSES.has(state.costClassification)) {
      state.blockedRequests++;
      this.totalBlocked++;
      this.paidOrUnknownBlocked++;
      const guardStatus: CostGuardStatus =
        state.costClassification === 'PAID_SERVICE'
          ? 'PAID REQUEST BLOCKED'
          : 'UNKNOWN COST BLOCKED';
      const reason = `Zero-Cost Guard blocked "${state.name}" (${state.costClassification}). No paid APIs, paid fallback, or unverified billing endpoints are permitted.`;
      this.recordAudit({
        resourceId,
        action,
        costClassification: state.costClassification,
        decision: 'BLOCKED',
        guardStatus,
        reason,
        verifiedCostUsd: null,
      });
      return {
        allowed: false,
        resourceId,
        costClassification: state.costClassification,
        guardStatus,
        reason,
        remainingDailyQuota: 0,
      };
    }

    // 2. Hard quota gate for FREE_TIER_WITH_LIMITS and rate-capped PUBLIC_FREE_API
    if (state.dailyQuotaLimit !== null && state.requestsUsedToday >= state.dailyQuotaLimit) {
      state.blockedRequests++;
      this.totalBlocked++;
      this.quotaExhaustedBlocked++;
      const reason = `Daily free quota (${state.dailyQuotaLimit}) exhausted for "${state.name}". Request stopped prior to dispatch (resets ${state.dailyResetAt}).`;
      this.recordAudit({
        resourceId,
        action,
        costClassification: state.costClassification,
        decision: 'BLOCKED',
        guardStatus: 'FREE QUOTA EXHAUSTED',
        reason,
        verifiedCostUsd: 0,
      });
      return {
        allowed: false,
        resourceId,
        costClassification: state.costClassification,
        guardStatus: 'FREE QUOTA EXHAUSTED',
        reason,
        remainingDailyQuota: 0,
      };
    }

    if (state.windowQuotaLimit !== null && state.requestsUsedWindow >= state.windowQuotaLimit) {
      state.blockedRequests++;
      this.totalBlocked++;
      this.quotaExhaustedBlocked++;
      const reason = `Per-minute free rate budget (${state.windowQuotaLimit}/min) exhausted for "${state.name}". Request stopped cleanly without paid overage.`;
      this.recordAudit({
        resourceId,
        action,
        costClassification: state.costClassification,
        decision: 'BLOCKED',
        guardStatus: 'FREE QUOTA EXHAUSTED',
        reason,
        verifiedCostUsd: 0,
      });
      return {
        allowed: false,
        resourceId,
        costClassification: state.costClassification,
        guardStatus: 'FREE QUOTA EXHAUSTED',
        reason,
        remainingDailyQuota:
          state.dailyQuotaLimit !== null
            ? Math.max(0, state.dailyQuotaLimit - state.requestsUsedToday)
            : null,
      };
    }

    // 3. Verified $0 request approved
    state.requestsUsedToday++;
    state.requestsUsedWindow++;
    this.totalAllowed++;

    const guardStatus: CostGuardStatus =
      state.costClassification === 'LOCAL_FREE' || state.costClassification === 'OPEN_SOURCE_LOCAL'
        ? 'LOCAL PROCESSING ACTIVE'
        : 'FREE QUOTA AVAILABLE';

    const remainingDailyQuota =
      state.dailyQuotaLimit !== null
        ? Math.max(0, state.dailyQuotaLimit - state.requestsUsedToday)
        : null;

    this.recordAudit({
      resourceId,
      action,
      costClassification: state.costClassification,
      decision: 'ALLOWED',
      guardStatus,
      reason: `Verified $0 execution (${state.costClassification}).`,
      verifiedCostUsd: 0,
    });

    return {
      allowed: true,
      resourceId,
      costClassification: state.costClassification,
      guardStatus,
      reason: `Authorized under Zero-Cost Policy (${state.costClassification}).`,
      remainingDailyQuota,
    };
  }

  public getResourceClassification(resourceId: GovernedResourceId): CostClassification {
    return this.resources.get(resourceId)?.costClassification ?? 'UNKNOWN_COST';
  }

  public getSnapshot(options: { offlineMode?: boolean; externalConsentEnabled?: boolean } = {}): CostGovernanceSnapshot {
    const resourceList = Array.from(this.resources.values()).map((r) => {
      this.maybeRollWindows(r);
      return { ...r };
    });

    const anyQuotaExhausted = resourceList.some(
      (r) =>
        ALLOWED_ZERO_COST_CLASSES.has(r.costClassification) &&
        r.dailyQuotaLimit !== null &&
        r.requestsUsedToday >= r.dailyQuotaLimit
    );

    let costGuardStatus: CostGuardStatus = 'ZERO-COST VERIFIED';
    if (options.offlineMode) {
      costGuardStatus = 'OFFLINE MODE ACTIVE';
    } else if (anyQuotaExhausted) {
      costGuardStatus = 'FREE QUOTA EXHAUSTED';
    } else if (this.paidOrUnknownBlocked > 0) {
      costGuardStatus = 'PAID REQUEST BLOCKED';
    } else if (!options.externalConsentEnabled) {
      costGuardStatus = 'LOCAL PROCESSING ACTIVE';
    } else {
      costGuardStatus = 'ZERO-COST VERIFIED';
    }

    const operatingMode: CostGovernanceSnapshot['operatingMode'] = options.offlineMode
      ? 'OFFLINE_LOCAL_ONLY'
      : options.externalConsentEnabled
      ? 'HYBRID_FREE_APIS'
      : 'LOCAL_FIRST_ZERO_COST';

    return {
      zeroCostPolicyActive: this.zeroCostPolicyEnforced,
      operatingMode,
      costGuardStatus,
      estimatedBillableApiCostUsd: 0,
      costVerificationNote:
        'Verified $0.00 billable API expenditure across all authorized local engines and public/free-tier scholarly registries. Hardware, electricity, and user Internet bandwidth are user-side infrastructure and not billed by this application.',
      totalAllowedRequests: this.totalAllowed,
      totalBlockedRequests: this.totalBlocked,
      paidOrUnknownBlockedCount: this.paidOrUnknownBlocked,
      quotaExhaustedBlockedCount: this.quotaExhaustedBlocked,
      resources: resourceList,
      recentAuditLog: [...this.auditLog],
    };
  }
}

export const costGovernance = new CostGovernanceEngine();
