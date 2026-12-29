import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CostGovernanceEngine, GovernedResourceId } from '../src/engine/costGovernance';
import {
  BM25Index,
  computeLocalSemanticVector,
  computeSimHash,
  localSemanticCosine,
  reciprocalRankFusion,
  simHashHammingDistance,
  simHashSimilarity,
  smithWatermanTokenAlignment,
} from '../src/engine/hybridRetrievalEngine';
import { computeDetailedCrossLanguageAlignment } from '../src/engine/plagiarismEngine';
import { analyzeAIContent } from '../src/engine/aiDetectionEngine';
import { processDocument } from '../src/engine/documentProcessor';
import { retrieveExternalSourcesForDocument } from '../src/engine/providers';
import {
  addDocumentToLocalRepo,
  clearLocalRepo,
  exportLocalRepoBackup,
  importLocalRepoBackup,
  searchLocalRepository,
} from '../src/utils/localKnowledgeIndex';
import { runLocalBrowserScan } from '../src/utils/localScanRunner';
import { runScientificBenchmarkSuite } from '../src/engine/benchmarkEngine';
import { ExclusionOptions } from '../src/types/integrity';

const DEFAULT_EXCLUSIONS: ExclusionOptions = {
  excludeReferences: true,
  excludeDirectQuotes: true,
  excludeInTextCitations: false,
  excludeDomainTerminology: true,
  excludeCommonPhrases: true,
  excludeAcademicTemplates: true,
  excludeShortMatchesWords: 7,
  excludedSourceIds: [],
};

describe('Zero-Cost High-Performance Upgrade Suite', () => {
  it('1. Cost Governance Engine blocks PAID_SERVICE & UNKNOWN_COST fail-closed and enforces hard free-tier quotas ($0.00 verified)', () => {
    const gov = new CostGovernanceEngine();

    // Paid endpoint MUST be hard-blocked with PAID REQUEST BLOCKED
    const gsDec = gov.authorizeRequest('google_search_grounding', 'test_call');
    assert.equal(gsDec.allowed, false);
    assert.equal(gsDec.guardStatus, 'PAID REQUEST BLOCKED');

    // Unknown-cost & unlisted endpoints MUST be hard-blocked fail-closed
    for (const blockedId of [
      'gemini_embeddings',
      'gemini_discourse',
      'gemini_ocr',
      'unlisted_commercial_api',
    ]) {
      const dec = gov.authorizeRequest(blockedId as GovernedResourceId, 'test_call');
      assert.equal(dec.allowed, false, `Expected ${blockedId} to be blocked`);
      assert.equal(dec.guardStatus, 'UNKNOWN COST BLOCKED');
    }

    // Free local and public APIs allowed within quota
    const localDec = gov.authorizeRequest('local_nlp_engine', 'scan');
    assert.equal(localDec.allowed, true);
    assert.equal(localDec.guardStatus, 'LOCAL PROCESSING ACTIVE');

    // Hard quota cutoff test (limit = 2/day -> 3rd request MUST stop pre-flight)
    gov.setCustomQuotaForTesting('doaj', 2, 10);
    assert.equal(gov.authorizeRequest('doaj', 'q1').allowed, true);
    assert.equal(gov.authorizeRequest('doaj', 'q2').allowed, true);
    const q3 = gov.authorizeRequest('doaj', 'q3');
    assert.equal(q3.allowed, false);
    assert.equal(q3.guardStatus, 'FREE QUOTA EXHAUSTED');

    const snap = gov.getSnapshot({ offlineMode: false, externalConsentEnabled: false });
    assert.equal(snap.estimatedBillableApiCostUsd, 0);
    assert.ok(snap.totalBlockedRequests >= 6);
    assert.ok(snap.recentAuditLog.length >= 6);
  });

  it('2. Hybrid Retrieval Algorithms (SimHash, Smith-Waterman, BM25, Local EN↔VI Semantic Vectorizer, RRF) work deterministically at $0', () => {
    const a = 'large scale solar photovoltaic integration stabilizes urban power grids during peak demand'.split(' ');
    const b = 'large scale solar photovoltaic integration stabilizes urban power grids during peak demand'.split(' ');
    const c = 'ancient bronze drums excavated across northern highlands reveal early metallurgical craft'.split(' ');

    // SimHash 64-bit
    const hA = computeSimHash(a);
    const hB = computeSimHash(b);
    const hC = computeSimHash(c);
    assert.equal(simHashHammingDistance(hA, hB), 0);
    assert.equal(simHashSimilarity(hA, hB), 1);
    assert.ok(simHashSimilarity(hA, hC) < 0.8);

    // Smith-Waterman local alignment
    const swExact = smithWatermanTokenAlignment(a, b);
    const swUnrelated = smithWatermanTokenAlignment(a, c);
    assert.equal(swExact.normalizedScore, 1);
    assert.ok(swUnrelated.normalizedScore < 0.25);

    // Okapi BM25
    const bm25 = new BM25Index();
    bm25.addDocument('doc_energy', a);
    bm25.addDocument('doc_archaeology', c);
    const hits = bm25.searchTopK(['solar', 'photovoltaic', 'urban', 'grids'], 2);
    assert.equal(hits[0]?.id, 'doc_energy');
    assert.ok(hits[0].score > 0);

    // Local Zero-Cost Multilingual Semantic Vectorizer (EN ↔ VI concept-aligned subspace)
    const enSentence =
      'Digital transformation in higher education requires transparent academic integrity to detect plagiarism.';
    const viSentence =
      'Chuyển đổi số trong giáo dục đại học đòi hỏi liêm chính học thuật minh bạch nhằm phát hiện đạo văn.';
    const unrelatedSentence =
      'Coastal shrimp farmers installed dissolved oxygen sensors along brackish aquaculture ponds.';
    const align = computeDetailedCrossLanguageAlignment(enSentence, viSentence);
    const sharedConcepts = align.matchedPairs.map((p) => p.conceptKey);
    assert.ok(sharedConcepts.length >= 2, `Expected bilingual concepts, got ${sharedConcepts.length}`);

    const vecEn = computeLocalSemanticVector(enSentence, sharedConcepts);
    const vecVi = computeLocalSemanticVector(viSentence, sharedConcepts);
    const vecUnrelated = computeLocalSemanticVector(unrelatedSentence, []);
    const crossCos = localSemanticCosine(vecEn, vecVi);
    const unrelatedCos = localSemanticCosine(vecEn, vecUnrelated);
    assert.ok(crossCos > unrelatedCos, `Expected EN↔VI cosine (${crossCos}) > unrelated (${unrelatedCos})`);
    assert.ok(crossCos > 0.25, `Expected meaningful EN↔VI local vector similarity, got ${crossCos}`);

    // Reciprocal Rank Fusion
    const fused = reciprocalRankFusion([
      [
        { id: 'doc_energy', score: 4.5 },
        { id: 'doc_archaeology', score: 0.2 },
      ],
      [
        { id: 'doc_energy', score: 0.92 },
        { id: 'doc_archaeology', score: 0.05 },
      ],
    ]);
    assert.equal(fused[0]?.id, 'doc_energy');
    assert.ok(fused[0].rrfScore > fused[1].rrfScore);
  });

  it('3. Multi-Layer Local AI Engine computes LZ77, Zipf Tail, 4 Sub-Detectors, Agreement %, Uncertainty & Vietnamese Pipeline', () => {
    const viHuman = processDocument(
      'Trong tám tuần thực tập tại nhà máy chế biến thủy sản Cần Thơ, tôi trực tiếp đo nhiệt độ kho lạnh theo ca sáng và ca tối (n = 112 lượt đo). Có ba ngày máy nén phụ sụt áp khiến nhiệt độ buồng đông tăng lên âm 15.6 độ C trong 40 phút trước khi kỹ thuật viên thay van tiết lưu. Báo cáo này tổng hợp số liệu vận hành thực tế tại xưởng.',
      'Báo cáo thực tập Cần Thơ'
    );
    const humanRes = analyzeAIContent(viHuman, 'internship_report');
    assert.equal(humanRes.vietnamesePipelineApplied, true);
    assert.equal(humanRes.subDetectorSignals?.length, 4);
    assert.ok(typeof humanRes.modelAgreementPercent === 'number' && humanRes.modelAgreementPercent >= 0);
    assert.ok(typeof humanRes.uncertaintyMargin === 'number' && humanRes.uncertaintyMargin >= 4);
    assert.ok(typeof humanRes.stylometrics.compressionRatio === 'number' && humanRes.stylometrics.compressionRatio > 0);
    assert.ok(typeof humanRes.stylometrics.zipfTailRatio === 'number');
    assert.equal(humanRes.stylometrics.perplexityStatus, 'not_computed_no_local_lm_logits');
    assert.notEqual(humanRes.classification, 'AI-like', 'Vietnamese human internship report must not be falsely flagged AI-like');

    const viAiLike = processDocument(
      'Trong bối cảnh hiện nay, không thể phủ nhận rằng trí tuệ nhân tạo đóng vai trò vô cùng quan trọng đối với sự phát triển kinh tế xã hội. Bên cạnh đó, công nghệ số đóng vai trò then chốt và mang lại nhiều lợi ích thiết thực cho doanh nghiệp một cách toàn diện. Hơn thế nữa, cần nhấn mạnh rằng chuyển đổi số góp phần không nhỏ vào quá trình tối ưu hóa nguồn lực trong kỷ nguyên số hóa. Tuy nhiên điều đáng chú ý là quá trình này mở ra nhiều cơ hội và thách thức cho mọi lĩnh vực quản lý hiện đại. Tóm lại có thể thấy rằng đây là một yếu tố then chốt mang lại giá trị bền vững. Nhìn chung có thể khẳng định từ những phân tích trên có thể thấy trí tuệ nhân tạo đóng vai trò then chốt.',
      'Mẫu văn phong AI Tiếng Việt'
    );
    const aiRes = analyzeAIContent(viAiLike, 'essay');
    assert.equal(aiRes.classification, 'AI-like');
    assert.ok((aiRes.aiSignalScore ?? 0) >= 62);
    assert.equal(aiRes.subDetectorSignals?.length, 4);
  });

  it('4. Federated Free Public APIs (DOAJ, Zenodo, HAL, OpenAIRE, Wikipedia VI/EN) work & Google Search Grounding is blocked by Cost Guard', async () => {
    let groundingDispatched = false;
    const res = await retrieveExternalSourcesForDocument(
      ['Academic integrity and plagiarism detection in higher education'],
      ['doaj', 'zenodo', 'hal', 'openaire', 'wikipedia_vi', 'wikipedia_en', 'google_search_grounding'],
      'quick',
      false,
      true,
      {
        searchDoajFn: async () => [
          {
            id: 'doaj_1',
            title: 'DOAJ Open Access Integrity Paper',
            author: 'A. Open',
            year: '2024',
            text: 'DOAJ open access study on plagiarism detection.',
            provider: 'doaj',
            scopeChecked: 'Abstract & Metadata',
          },
        ],
        searchZenodoFn: async () => [
          {
            id: 'zen_1',
            title: 'Zenodo Open Preprint',
            author: 'B. CERN',
            year: '2024',
            text: 'Zenodo repository open preprint on scholarly verification.',
            provider: 'zenodo',
            scopeChecked: 'Abstract & Metadata',
          },
        ],
        searchHalFn: async () => [
          {
            id: 'hal_1',
            title: 'HAL Open Archive Study',
            author: 'C. CNRS',
            year: '2023',
            text: 'HAL open science archive paper.',
            provider: 'hal',
            scopeChecked: 'Abstract & Metadata',
          },
        ],
        searchOpenAireFn: async () => [
          {
            id: 'oaire_1',
            title: 'OpenAIRE Research Graph Entry',
            author: 'D. EU',
            year: '2024',
            text: 'OpenAIRE open metadata entry.',
            provider: 'openaire',
            scopeChecked: 'Abstract & Metadata',
          },
        ],
        searchWikipediaViFn: async () => [
          {
            id: 'wvi_1',
            title: 'Đạo văn (Wikipedia VI)',
            author: 'Wikipedia Contributors',
            year: 'N/A',
            text: 'Đạo văn là hành vi sử dụng nội dung không ghi nguồn.',
            provider: 'wikipedia_vi',
            scopeChecked: 'Open Encyclopedia (Wikipedia)',
          },
        ],
        searchWikipediaEnFn: async () => [
          {
            id: 'wen_1',
            title: 'Plagiarism (Wikipedia EN)',
            author: 'Wikipedia Contributors',
            year: 'N/A',
            text: 'Plagiarism is the representation of another language or ideas as one own original work.',
            provider: 'wikipedia_en',
            scopeChecked: 'Open Encyclopedia (Wikipedia)',
          },
        ],
        searchGeminiGroundingFn: async () => {
          groundingDispatched = true;
          return [];
        },
      }
    );

    assert.equal(groundingDispatched, false, 'Zero-Cost Guard MUST block google_search_grounding before dispatch');
    const gsStatus = res.statuses.find((s) => s.provider === 'google_search_grounding');
    assert.equal(gsStatus?.status, 'rate_limited');
    assert.ok(gsStatus?.scope.includes('PAID REQUEST BLOCKED'));

    for (const p of ['doaj', 'zenodo', 'hal', 'openaire', 'wikipedia_vi', 'wikipedia_en'] as const) {
      const st = res.statuses.find((s) => s.provider === p);
      assert.equal(st?.status, 'checked', `Expected free provider ${p} to be checked`);
      assert.equal(st?.resultsRetrieved, 1);
    }
    assert.equal(res.candidates.length, 6);
  });

  it('5. Local Knowledge Repository (SHA-256 dedupe, BM25 search, backup/restore) & Offline Browser Scan Runner work at $0', async () => {
    await clearLocalRepo();

    const first = await addDocumentToLocalRepo({
      title: 'Nghiên cứu Liêm chính Học thuật Việt Nam',
      author: 'Nguyễn Văn An',
      year: '2024',
      category: 'thesis',
      text: 'Chuyển đổi số trong giáo dục đại học đòi hỏi hệ thống kiểm soát liêm chính học thuật minh bạch nhằm phát hiện đạo văn và bảo vệ giá trị nghiên cứu khoa học.',
    });
    assert.equal(first.deduplicated, false);

    // SHA-256 deduplication check
    const dup = await addDocumentToLocalRepo({
      title: 'Bản sao trùng lặp',
      text: 'Chuyển đổi số trong giáo dục đại học đòi hỏi hệ thống kiểm soát liêm chính học thuật minh bạch nhằm phát hiện đạo văn và bảo vệ giá trị nghiên cứu khoa học.',
    });
    assert.equal(dup.deduplicated, true);

    // BM25 + SimHash search
    const searchHits = await searchLocalRepository('liêm chính học thuật phát hiện đạo văn', 5);
    assert.equal(searchHits.length, 1);
    assert.equal(searchHits[0].doc.id, first.doc.id);

    // Backup & restore roundtrip
    const backup = await exportLocalRepoBackup();
    await clearLocalRepo();
    const restored = await importLocalRepoBackup(backup);
    assert.equal(restored.added, 1);

    // Pure Browser Offline Scan Runner (zero network calls)
    const offlineReport = runLocalBrowserScan(
      {
        title: 'Offline Manuscript Verification',
        text: 'Chuyển đổi số trong giáo dục đại học đòi hỏi hệ thống kiểm soát liêm chính học thuật minh bạch nhằm phát hiện đạo văn và bảo vệ giá trị nghiên cứu khoa học. Nghiên cứu khảo sát thực tế tại các trường đại học phía Nam.',
        documentType: 'masters_thesis',
        scanMode: 'academic',
        citationStyle: 'APA7',
        exclusions: DEFAULT_EXCLUSIONS,
        enabledSources: ['local_repository', 'openalex'],
        privateScanMode: true,
        externalApiConsent: false,
        referenceDocuments: [
          {
            id: first.doc.id,
            title: first.doc.title,
            author: first.doc.author,
            year: first.doc.year,
            text: first.doc.text,
          },
        ],
      },
      true
    );

    assert.equal(offlineReport.zeroCostVerified, true);
    assert.equal(offlineReport.estimatedBillableCostUsd, 0);
    assert.equal(offlineReport.executionEnvironment, 'browser_local_offline');
    assert.equal(offlineReport.costGuardStatus, 'OFFLINE LOCAL MODE');
    assert.ok(offlineReport.plagiarism.overallSimilarityScore >= 50);
    assert.equal(offlineReport.multiAgentTrace.length, 7);
    await clearLocalRepo();
  });

  it('6. 16-Gate Scientific Benchmark Suite achieves PASS on QG-15 (Zero-Cost) & QG-16 (Local Hybrid) with 0 FAIL gates', () => {
    const bench = runScientificBenchmarkSuite();
    assert.equal(bench.qualityGates.length, 16);
    assert.equal(bench.qualityGates.filter((g) => g.status === 'FAIL').length, 0);
    const qg15 = bench.qualityGates.find((g) => g.id === 'qg_15_zero_cost');
    const qg16 = bench.qualityGates.find((g) => g.id === 'qg_16_hybrid_local');
    assert.equal(qg15?.status, 'PASS');
    assert.equal(qg16?.status, 'PASS');
  });
});
