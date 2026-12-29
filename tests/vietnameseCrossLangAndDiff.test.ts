import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processDocument } from '../src/engine/documentProcessor';
import {
  compareDocumentAgainstSources,
  computeDetailedCrossLanguageAlignment,
  computeDiacriticFoldedVietnameseSimilarity,
  computeTokenLevelDiff,
} from '../src/engine/plagiarismEngine';
import {
  buildLocalizedConclusion,
  localizeAiClassification,
  localizeMatchExplanation,
  localizeRefStatus,
  localizeSimilarityType,
} from '../src/utils/reportLocalization';
import {
  createPortableAuditBundle,
  StoredScanEntry,
  verifyAndImportPortableBundle,
} from '../src/utils/historyStore';
import { runFullIntegrityPipeline } from '../src/engine/multiAgentPipeline';
import { ExclusionOptions } from '../src/types/integrity';

const DEFAULT_EXCLUSIONS: ExclusionOptions = {
  excludeReferences: true,
  excludeDirectQuotes: true,
  excludeInTextCitations: false,
  excludeDomainTerminology: false,
  excludeCommonPhrases: true,
  excludeAcademicTemplates: true,
  excludeShortMatchesWords: 6,
  excludedSourceIds: [],
};

describe('Vietnamese Cross-Language Detection, Side-by-Side Diff, Localization & Portable Audit Bundles', () => {
  it('1. Detects Vietnamese diacritic-stripped copy evasion while preventing accented false positives', () => {
    const accentedSource =
      'Nghiên cứu định lượng cho thấy mối tương quan chặt chẽ giữa chuyển đổi số và tăng trưởng kinh tế tại các doanh nghiệp nhỏ và vừa ở Việt Nam.';
    const strippedCopy =
      'Nghien cuu dinh luong cho thay moi tuong quan chat che giua chuyen doi so va tang truong kinh te tai cac doanh nghiep nho va vua o Viet Nam.';
    const distinctAccented =
      'Phân tích định tính về chính sách y tế công cộng và sức khỏe tâm thần của người bệnh cao tuổi tại khu vực nông thôn miền núi.';

    const evasionCheck = computeDiacriticFoldedVietnameseSimilarity(strippedCopy, accentedSource);
    assert.equal(evasionCheck.triggered, true);
    assert.ok(evasionCheck.lcs >= 0.9, `Expected high folded LCS, got ${evasionCheck.lcs}`);

    const cleanCheck = computeDiacriticFoldedVietnameseSimilarity(distinctAccented, accentedSource);
    assert.equal(cleanCheck.triggered, false);

    const doc = processDocument(strippedCopy, 'Diacritic Evasion Test');
    const report = compareDocumentAgainstSources(
      strippedCopy,
      doc,
      [
        {
          id: 'src_vi_1',
          title: 'Chuyển đổi số và tăng trưởng kinh tế',
          author: 'Nguyễn Văn A',
          year: '2024',
          text: accentedSource,
          provider: 'user_corpus',
          scopeChecked: 'Full Text (User Corpus)',
        },
      ],
      DEFAULT_EXCLUSIONS
    );

    assert.equal(report.matches.length, 1);
    assert.equal(report.matches[0].diacriticNormalizationTriggered, true);
    assert.ok(report.matches[0].similarityScore >= 90);
    assert.ok((report.matches[0].algorithmMetrics?.diacriticFoldedSimilarityPercent ?? 0) >= 90);
  });

  it('2. Expanded EN<->VI bilingual alignment detects translated academic prose with explicit concept pairs', () => {
    const enSource =
      'This quantitative research uses a linear regression model and structural equation analysis to measure how corporate governance and digital transformation drive sustainable development with statistical significance in 2024.';
    const viTranslation =
      'Nghiên cứu định lượng này áp dụng mô hình hồi quy tuyến tính và mô hình cấu trúc tuyến tính nhằm đánh giá tác động của quản trị doanh nghiệp và chuyển đổi số đến phát triển bền vững có ý nghĩa thống kê năm 2024.';

    const detail = computeDetailedCrossLanguageAlignment(viTranslation, enSource);
    assert.ok(detail.score >= 0.55, `Expected strong EN-VI alignment >= 0.55, got ${detail.score}`);
    assert.ok(detail.matchedPairs.length >= 5, `Expected >=5 concept pairs, got ${detail.matchedPairs.length}`);
    assert.ok(
      detail.matchedPairs.some((p) => p.manuscriptTerm !== p.sourceTerm),
      'Expected genuine EN<->VI translated concept pairs'
    );

    // Strict anti-false-positive check: same-language VI<->VI must NEVER trigger cross_language alignment
    const sameLangViDetail = computeDetailedCrossLanguageAlignment(
      'Chuyển đổi số trong giáo dục đại học đòi hỏi hệ thống kiểm soát liêm chính học thuật nhằm phát hiện đạo văn.',
      'Chuyển đổi số và nâng cao liêm chính học thuật trong giáo dục đại học Việt Nam.'
    );
    assert.equal(sameLangViDetail.score, 0, 'Same-language VI<->VI must not produce cross-language alignment score');
    assert.equal(sameLangViDetail.matchedPairs.length, 0, 'Same-language VI<->VI must not emit bilingual concept pairs');

    const doc = processDocument(viTranslation, 'EN-VI Cross Language Manuscript');
    const report = compareDocumentAgainstSources(
      viTranslation,
      doc,
      [
        {
          id: 'src_en_1',
          title: 'Corporate Governance and Digital Transformation',
          author: 'Smith & Tran',
          year: '2024',
          text: enSource,
          provider: 'user_corpus',
          scopeChecked: 'Full Text (User Corpus)',
        },
      ],
      DEFAULT_EXCLUSIONS
    );

    assert.equal(report.matches.length, 1);
    assert.equal(report.matches[0].similarityType, 'cross_language');
    assert.ok((report.matches[0].alignedConceptPairs?.length ?? 0) >= 5);
    assert.ok(report.crossLanguageSimilarityScore > 0);
  });

  it('3. Token-level LCS diff accurately distinguishes matched, reordered, and changed tokens', () => {
    const manuscript = 'Rapid renewable energy adoption accelerates urban carbon reduction across cities.';
    const source = 'Urban carbon reduction across cities accelerates with rapid renewable energy policy.';

    const diff = computeTokenLevelDiff(manuscript, source);
    const matchedWords = diff.filter((d) => d.status === 'matched').map((d) => d.text.toLowerCase());
    const reorderedWords = diff.filter((d) => d.status === 'reordered').map((d) => d.text.toLowerCase());
    const changedWords = diff.filter((d) => d.status === 'changed').map((d) => d.text.toLowerCase());

    assert.ok(matchedWords.includes('urban') || matchedWords.includes('renewable'));
    assert.ok(reorderedWords.length >= 1, 'Expected at least 1 reordered shared token');
    assert.ok(changedWords.includes('adoption'));
  });

  it('4. Complete Vietnamese localization formats all report labels, explanations, and executive conclusion cleanly', async () => {
    const sampleVi =
      'Nghiên cứu định lượng này áp dụng mô hình hồi quy tuyến tính và mô hình cấu trúc tuyến tính nhằm đánh giá tác động của quản trị doanh nghiệp và chuyển đổi số đến phát triển bền vững có ý nghĩa thống kê năm 2024.';
    const fullReport = await runFullIntegrityPipeline({
      title: 'Kiểm định Luận văn Tiếng Việt',
      text: sampleVi,
      documentType: 'masters_thesis',
      scanMode: 'academic',
      citationStyle: 'APA7',
      exclusions: DEFAULT_EXCLUSIONS,
      enabledSources: ['user_corpus'],
      privateScanMode: true,
      externalApiConsent: false,
      referenceDocuments: [
        {
          id: 'en_ref_1',
          title: 'Corporate Governance and Digital Transformation',
          author: 'Smith',
          year: '2024',
          text: 'This quantitative research uses a linear regression model and structural equation analysis to measure how corporate governance and digital transformation drive sustainable development with statistical significance in 2024.',
        },
      ],
    });

    assert.equal(localizeSimilarityType('cross_language', 'vi'), 'Xuyên ngôn ngữ (EN↔VI)');
    assert.equal(localizeAiClassification('Human-like', 'vi'), 'Thiên về Con người');
    assert.equal(localizeRefStatus('Retracted', 'vi'), 'Đã bị rút bài (Retracted)');

    const viConclusion = buildLocalizedConclusion(fullReport, 'vi');
    assert.ok(viConclusion.includes('Đã phân tích'));
    assert.ok(viConclusion.includes('Tỷ lệ tương đồng đã xác minh'));

    assert.ok(fullReport.plagiarism.matches.length >= 1);
    const viExplanation = localizeMatchExplanation(fullReport.plagiarism.matches[0], 'vi');
    assert.ok(viExplanation.includes('xuyên ngôn ngữ'));
    assert.ok(viExplanation.includes('↔'));
  });

  it('5. Portable Audit Bundle generates verifiable SHA-256 checksum and rejects tampered JSON', async () => {
    // Minimal in-memory localStorage mock for Node test runtime
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };

    const mockReport = await runFullIntegrityPipeline({
      title: 'Portable Audit Test',
      text: 'This empirical study investigates renewable energy adoption and carbon emissions in higher education campuses across twenty universities in 2024.',
      documentType: 'scientific_paper',
      scanMode: 'quick',
      citationStyle: 'APA7',
      exclusions: DEFAULT_EXCLUSIONS,
      enabledSources: ['user_corpus'],
      privateScanMode: false,
      externalApiConsent: false,
    });

    const entry: StoredScanEntry = {
      scanId: mockReport.scanId,
      savedAt: new Date().toISOString(),
      title: mockReport.document.title,
      language: mockReport.document.language,
      wordCount: mockReport.document.wordCount,
      scanMode: mockReport.scanMode,
      overallSimilarity: mockReport.plagiarism.overallSimilarityScore,
      adjustedSimilarity: mockReport.plagiarism.adjustedSimilarityScore,
      aiClassification: mockReport.aiContent.classification,
      aiSignalScore: mockReport.aiContent.aiSignalScore,
      report: mockReport,
    };

    const bundle = await createPortableAuditBundle([entry]);
    assert.equal(bundle.entryCount, 1);
    assert.ok(bundle.sha256Checksum.length >= 16);

    const validImport = await verifyAndImportPortableBundle(JSON.stringify(bundle));
    assert.equal(validImport.ok, true);
    assert.equal(validImport.importedCount, 1);

    // Tamper with title without updating SHA-256 checksum -> must reject!
    const tampered = JSON.parse(JSON.stringify(bundle));
    tampered.entries[0].title = 'Tampered Manuscript Title';
    const tamperedImport = await verifyAndImportPortableBundle(JSON.stringify(tampered));
    assert.equal(tamperedImport.ok, false);
    assert.ok(tamperedImport.error?.includes('checksum'));
  });
});
