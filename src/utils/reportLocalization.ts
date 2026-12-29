import {
  AISignalClassification,
  FullScanReport,
  PlagiarismMatch,
  ReferenceVerificationStatus,
  ReviewerVerdict,
  SimilarityType,
} from '../types/integrity';
import { UiLang } from './i18n';

export function localizeSimilarityType(type: SimilarityType, lang: UiLang): string {
  if (lang === 'en') {
    const map: Record<SimilarityType, string> = {
      exact: 'Exact Match',
      partial: 'Partial Copy',
      paraphrased: 'Paraphrased',
      semantic: 'Semantic Similarity',
      cross_language: 'Cross-Language (EN↔VI)',
      self_plagiarism: 'Self-Plagiarism',
    };
    return map[type];
  }
  const mapVi: Record<SimilarityType, string> = {
    exact: 'Trùng khớp nguyên văn',
    partial: 'Sao chép một phần',
    paraphrased: 'Diễn đạt lại (Paraphrase)',
    semantic: 'Tương đồng ngữ nghĩa',
    cross_language: 'Xuyên ngôn ngữ (EN↔VI)',
    self_plagiarism: 'Tự đạo văn',
  };
  return mapVi[type];
}

export function localizeAiClassification(cls: AISignalClassification, lang: UiLang): string {
  if (lang === 'en') return cls;
  const mapVi: Record<AISignalClassification, string> = {
    'Human-like': 'Thiên về Con người',
    'AI-like': 'Có dấu hiệu AI',
    'Mixed Signals': 'Tín hiệu Hỗn hợp',
    Inconclusive: 'Chưa đủ cơ sở kết luận',
    Unsupported: 'Không hỗ trợ đánh giá',
  };
  return mapVi[cls] || cls;
}

export function localizeRefStatus(status: ReferenceVerificationStatus, lang: UiLang): string {
  if (lang === 'en') return status;
  const mapVi: Record<ReferenceVerificationStatus, string> = {
    Verified: 'Đã xác minh',
    'Partially Verified': 'Xác minh một phần',
    'Metadata Mismatch': 'Sai lệch siêu dữ liệu',
    Unverified: 'Chưa xác minh được',
    Retracted: 'Đã bị rút bài (Retracted)',
    'Source Inaccessible': 'Không thể truy cập nguồn',
  };
  return mapVi[status] || status;
}

export function localizeCitationStatus(
  status: PlagiarismMatch['citationStatus'],
  lang: UiLang
): string {
  if (lang === 'en') return status;
  const mapVi: Record<PlagiarismMatch['citationStatus'], string> = {
    Cited: 'Có trích dẫn',
    Uncited: 'Chưa trích dẫn',
    'Direct Quote': 'Trích dẫn trực tiếp',
    'In References': 'Trong Tài liệu tham khảo',
  };
  return mapVi[status] || status;
}

export function localizeProviderStatus(
  status: 'checked' | 'skipped_private_mode' | 'skipped_no_consent' | 'rate_limited' | 'error',
  lang: UiLang
): string {
  if (lang === 'en') {
    return {
      checked: 'Checked',
      skipped_private_mode: 'Skipped (Private Mode)',
      skipped_no_consent: 'Skipped (No Consent)',
      rate_limited: 'Rate-Limited (Fallback Active)',
      error: 'Unavailable',
    }[status];
  }
  return {
    checked: 'Đã truy xuất',
    skipped_private_mode: 'Bỏ qua (Chế độ Riêng tư)',
    skipped_no_consent: 'Bỏ qua (Chưa cấp quyền)',
    rate_limited: 'Giới hạn băng thông (Đã chuyển dự phòng)',
    error: 'Không khả dụng',
  }[status];
}

export function localizeReviewerVerdict(verdict: ReviewerVerdict | undefined, lang: UiLang): string {
  const v = verdict || 'pending';
  if (lang === 'en') {
    return {
      pending: 'Pending Review',
      confirmed: 'Confirmed Overlap',
      acceptable: 'Acceptable / Dismissed',
    }[v];
  }
  return {
    pending: 'Chờ hội đồng xem xét',
    confirmed: 'Xác nhận trùng lặp cần xử lý',
    acceptable: 'Hợp lệ / Chấp nhận trích dẫn',
  }[v];
}

export function localizeExclusionReason(reason: string, lang: UiLang): string {
  if (lang === 'en') return reason;
  if (reason.includes('Bibliography / References')) return 'Nằm trong Danh mục Tài liệu tham khảo';
  if (reason.includes('direct quotation')) return 'Trích dẫn trực tiếp hợp lệ';
  if (reason.includes('in-text citation')) return 'Câu đã có trích dẫn trong bài';
  if (reason.includes('common academic boilerplate')) return 'Cụm câu học thuật khuôn mẫu';
  if (reason.includes('domain terminology')) return 'Thuật ngữ chuyên ngành phổ biến';
  if (reason.includes('academic heading')) return 'Tiêu đề / mẫu chuẩn học thuật';
  if (reason.includes('below minimum threshold')) return 'Ngắn hơn ngưỡng độ dài tối thiểu';
  if (reason.includes('Source manually excluded')) return 'Nguồn đã được loại trừ thủ công';
  return reason;
}

export function localizeProviderName(provider: string, lang: UiLang): string {
  if (lang === 'en') {
    const enMap: Record<string, string> = {
      user_corpus: 'Local Reference Corpus',
      local_repository: 'IndexedDB Local Repository',
      semantic_scholar: 'Semantic Scholar',
      openalex: 'OpenAlex',
      crossref: 'Crossref',
      core: 'CORE',
      arxiv: 'arXiv',
      europe_pmc: 'Europe PMC',
      doaj: 'DOAJ (Open Access Journals)',
      zenodo: 'Zenodo (CERN)',
      hal: 'HAL Open Science',
      openaire: 'OpenAIRE Graph',
      unpaywall: 'Unpaywall (OA DOI)',
      wikipedia_vi: 'Wikipedia (Vietnamese)',
      wikipedia_en: 'Wikipedia (English)',
      google_search_grounding: 'Google Search Grounding (Blocked)',
    };
    return enMap[provider] || provider;
  }
  const viMap: Record<string, string> = {
    user_corpus: 'Kho đối chiếu cục bộ',
    local_repository: 'Kho Tri thức Cục bộ (IndexedDB)',
    semantic_scholar: 'Semantic Scholar',
    openalex: 'OpenAlex',
    crossref: 'Crossref',
    core: 'CORE',
    arxiv: 'arXiv',
    europe_pmc: 'Europe PMC',
    doaj: 'DOAJ (Tạp chí Mở)',
    zenodo: 'Zenodo (Kho Mở CERN)',
    hal: 'HAL Open Science',
    openaire: 'OpenAIRE Graph',
    unpaywall: 'Unpaywall (DOI Mở)',
    wikipedia_vi: 'Wikipedia Tiếng Việt',
    wikipedia_en: 'Wikipedia Tiếng Anh',
    google_search_grounding: 'Google Search Grounding (Đã khóa 0đ)',
  };
  return viMap[provider] || provider;
}

export function localizePlagiarismDisclaimer(lang: UiLang, rawDisclaimer: string): string {
  if (lang === 'en') return rawDisclaimer;
  return 'Tỷ lệ tương đồng chỉ phản ánh mức độ trùng khớp văn bản/ngữ nghĩa đã kiểm chứng trong phạm vi nguồn được truy xuất — đây KHÔNG phải kết luận đạo văn tự động. Các kho dữ liệu đóng độc quyền (Turnitin, iThenticate, Scopus, Web of Science, toàn văn có thu phí) không nằm trong phạm vi tra cứu trừ khi người dùng tải lên đối chiếu cục bộ.';
}

export function buildLocalizedConclusion(report: FullScanReport, lang: UiLang): string {
  if (lang === 'en') return report.evidenceBackedConclusion;
  const aiPart =
    report.aiContent.aiSignalScore !== null
      ? `Phân loại tín hiệu văn phong AI: ${localizeAiClassification(report.aiContent.classification, 'vi')} (Chỉ số tín hiệu ${report.aiContent.aiSignalScore}/100 chưa hiệu chuẩn xác suất, Độ tin cậy ${report.aiContent.confidence}%).`
      : `Phân loại tín hiệu văn phong AI: ${localizeAiClassification(report.aiContent.classification, 'vi')} (đoạn văn chưa đủ độ dài để chấm điểm).`;

  return [
    `Đã phân tích ${report.document.wordCount.toLocaleString('vi-VN')} từ (${report.document.eligibleWordCount.toLocaleString('vi-VN')} từ nội dung chính, độ bao phủ tài liệu ${report.documentCoveragePercent}%) bằng ngôn ngữ ${report.document.language.toUpperCase()}.`,
    `Tỷ lệ tương đồng đã xác minh trên ${report.sourcesSuccessfullyChecked} nguồn dữ liệu: ${report.plagiarism.overallSimilarityScore}% tổng thể, ${report.plagiarism.adjustedSimilarityScore}% sau khi áp dụng bộ lọc loại trừ không cộng chồng.`,
    aiPart,
    `Kiểm định trích dẫn (${report.citations.detectedStyle}): ${report.citations.verifiedCount}/${report.citations.totalReferences} tài liệu tham khảo đã xác minh, ${report.citations.orphanInTextCitationIds.length} trích dẫn thiếu nguồn, ${report.citations.uncitedReferenceIds.length} nguồn chưa được trích dẫn, ${report.citations.retractedCount} nguồn đã rút bài.`,
    'Mọi đoạn được gắn cờ chỉ đóng vai trò bằng chứng tham chiếu, bắt buộc cần đánh giá chuyên môn của giảng viên hoặc hội đồng khoa học.',
  ].join(' ');
}

export function localizeLimitationText(lim: string, lang: UiLang): string {
  if (lang === 'en') return lim;
  if (lim.startsWith('Private Scan Mode active:')) {
    return 'Chế độ Quét Riêng tư đang bật: không có đoạn trích hay tài liệu tham khảo nào được gửi ra API bên ngoài. Kết quả chỉ phản ánh đối chiếu cục bộ và quy tắc cấu trúc.';
  }
  if (lim.startsWith('External API consent not enabled:')) {
    return 'Chưa bật quyền truy xuất API bên ngoài: hệ thống chỉ thực thi phân tích cục bộ và đối chiếu các tài liệu mẫu đã tải lên.';
  }
  if (lim.startsWith('Proprietary closed repositories')) {
    return 'Các cơ sở dữ liệu đóng độc quyền (Turnitin, iThenticate, Scopus, Web of Science, bài báo thu phí) KHÔNG được tra cứu. Việc không tìm thấy trùng khớp không chứng minh tính nguyên bản tuyệt đối.';
  }
  if (lim.startsWith('AI Signal Score is an uncalibrated')) {
    return 'Điểm Tín hiệu AI (0–100) là chỉ số định lượng văn phong chưa hiệu chuẩn xác suất tác giả, tuyệt đối không được sử dụng đơn lẻ làm căn cứ xử lý kỷ luật học thuật.';
  }
  if (lim.startsWith('Checked scope:')) {
    return lim.replace('Checked scope:', 'Phạm vi nguồn đã kiểm tra:');
  }
  if (lim.includes('Semantic Scholar was unavailable or rate-limited')) {
    return 'Semantic Scholar tạm thời bị giới hạn băng thông hoặc không khả dụng; hệ thống đã tự động chuyển sang chuỗi dự phòng hợp pháp (Crossref, OpenAlex, CORE).';
  }
  if (lim.includes('Semantic Scholar queried in Public Mode')) {
    return 'Semantic Scholar được truy vấn ở Chế độ Công khai (Public Mode, Graph API v1 không cần API Key, giới hạn băng thông dùng chung); phạm vi gồm siêu dữ liệu và tóm tắt công khai.';
  }
  if (lim.includes('Semantic Scholar queried in Authenticated Mode')) {
    return 'Semantic Scholar được truy vấn ở Chế độ Xác thực (Authenticated Mode qua header x-api-key phía máy chủ); phạm vi gồm siêu dữ liệu và tóm tắt công khai.';
  }
  return lim;
}

export function localizeMatchExplanation(match: PlagiarismMatch, lang: UiLang): string {
  if (lang === 'en') return match.explanation;
  const m = match.algorithmMetrics;
  if (match.diacriticNormalizationTriggered && m?.diacriticFoldedSimilarityPercent) {
    return `Phát hiện trùng khớp tiếng Việt sau chuẩn hóa dấu thanh (LCS chuẩn hóa dấu ${m.diacriticFoldedSimilarityPercent}%, 3-gram Jaccard ${m.triGramJaccardPercent}%). Cần kiểm tra khả năng lược bỏ hoặc thay đổi dấu thanh từ nguồn gốc.`;
  }
  if (match.similarityType === 'exact') {
    return `Trùng khớp nguyên văn trực tiếp trên ${match.matchedWordCount} từ${m ? ` (LCS ${m.lcsPercent}%, 3-gram Jaccard ${m.triGramJaccardPercent}%)` : ''}.`;
  }
  if (match.similarityType === 'partial') {
    return `Phát hiện sao chép một phần hoặc đảo trật tự mệnh đề${m ? ` (LCS ${m.lcsPercent}%, Tương đồng Edit ${m.editSimilarityPercent}%)` : ''}.`;
  }
  if (match.similarityType === 'paraphrased') {
    return `Dấu hiệu diễn đạt lại / thay từ đồng nghĩa hoặc tái cấu trúc câu${m ? ` (Jaccard từ vựng ${m.uniGramJaccardPercent}%, LCS ${m.lcsPercent}%)` : ''}. Cần giảng viên/hội đồng đối chiếu thủ công.`;
  }
  if (match.similarityType === 'cross_language') {
    const pairs =
      match.alignedConceptPairs && match.alignedConceptPairs.length > 0
        ? ` Khái niệm song ngữ đối ứng: ${match.alignedConceptPairs
            .slice(0, 4)
            .map((cp) => `${cp.manuscriptTerm} ↔ ${cp.sourceTerm}`)
            .join(', ')}.`
        : '';
    return `Phát hiện tương đồng xuyên ngôn ngữ (EN↔VI) giữa bản thảo và nguồn đối chiếu (Mức đối ứng ${match.similarityScore}%).${pairs} Cần xác minh nguồn gốc dịch thuật và trích dẫn.`;
  }
  if (match.similarityType === 'semantic') {
    return `Tương đồng ngữ nghĩa cao (${match.similarityScore}%) nhưng không sao chép từ ngữ trực tiếp. Trùng chủ đề nghiên cứu không đồng nghĩa đạo văn — cần đánh giá chuyên môn.`;
  }
  if (match.similarityType === 'self_plagiarism') {
    return `Phát hiện trùng lặp với công trình trước đây của cùng tác giả (${match.similarityScore}%). Cần kiểm tra quy định tự trích dẫn và tái sử dụng văn bản.`;
  }
  return match.explanation;
}

export const REPORT_LABELS = {
  en: {
    reportTitle: 'Academic Integrity Report',
    forensic: 'Forensic',
    summary: 'Summary',
    overallSimilarity: 'Overall Similarity',
    adjustedSimilarity: 'Adjusted Similarity',
    afterExclusions: 'After active exclusions',
    aiSignalScore: 'AI Signal Score (Uncalibrated)',
    citationVerification: 'Citation Verification',
    coverageAndSources: 'Coverage & Sources',
    exactMatch: 'Exact Match',
    paraphrased: 'Paraphrased',
    semantic: 'Semantic',
    crossLanguage: 'Cross-Language',
    selfPlagiarism: 'Self-Plagiarism',
    integrityFindings: 'Integrity Findings',
    providers: 'providers',
    unverified: 'unverified',
    findings: 'findings',
    confidence: 'Conf',
    words: 'words',
    uncalibratedNotProb: 'Uncalibrated Signal, NOT Probability',
    coverage: 'Coverage',
    styleShiftDetected: 'Intra-Document Style Shift Detected:',
    methodologicalSafeguards: 'Methodological Safeguards & Limitations',
    multiAgentTrace: 'Multi-Agent Verification Pipeline Trace',
    scopeDisclosure: 'Source Scope & Coverage Disclosure',
    verifiedMatches: 'Verified Similarity Matches',
    noMatches: 'No matching segments detected within the consulted providers.',
    refValidation: 'Reference Validation',
    noRefSection: 'No formal References / Tài liệu tham khảo section found.',
    academicIntegrityFindings: 'Academic Integrity Findings',
    noIntegrityIssues: 'No structural citation or unsupported-claim issues flagged.',
    action: 'Recommended Action',
    citedTimes: (n: number) => `Cited ${n}x`,
    minMatchWords: 'Minimum match length (words)',
    restoreSources: (n: number) => `Restore ${n} excluded source(s)`,
    exclusions: {
      excludeReferences: 'Exclude References / Bibliography',
      excludeDirectQuotes: 'Exclude Valid Direct Quotations',
      excludeInTextCitations: 'Exclude Sentences with In-Text Citations',
      excludeDomainTerminology: 'Exclude Common Domain Terminology',
      excludeCommonPhrases: 'Exclude Common Academic Boilerplate',
      excludeAcademicTemplates: 'Exclude Academic Headings & Templates',
    },
    stylometricMetrics: [
      'Token Entropy (Shannon)',
      'Burstiness (Sentence CV)',
      'Mean Sentence Length',
      'MATTR Lexical Diversity',
      'Hapax Legomena Ratio',
      "Yule's K / Guiraud's R",
      'Formulaic Marker Density',
      'Authorship Drift (σ)',
    ] as const,
    paragraphHeaders: ['Paragraph', 'Words', 'Classification', 'Signal', 'Evidence / Safeguards'] as const,
  },
  vi: {
    reportTitle: 'Báo cáo Kiểm định Liêm chính Học thuật',
    forensic: 'Chuyên sâu',
    summary: 'Tổng quan',
    overallSimilarity: 'Tương đồng Tổng thể',
    adjustedSimilarity: 'Tương đồng Hiệu chỉnh',
    afterExclusions: 'Sau bộ lọc loại trừ',
    aiSignalScore: 'Tín hiệu AI (Chưa hiệu chuẩn)',
    citationVerification: 'Kiểm chứng Trích dẫn',
    coverageAndSources: 'Độ bao phủ & Nguồn',
    exactMatch: 'Trùng nguyên văn',
    paraphrased: 'Diễn đạt lại',
    semantic: 'Ngữ nghĩa',
    crossLanguage: 'Xuyên ngôn ngữ',
    selfPlagiarism: 'Tự đạo văn',
    integrityFindings: 'Vấn đề Liêm chính',
    providers: 'nguồn dữ liệu',
    unverified: 'chưa xác minh',
    findings: 'lưu ý',
    confidence: 'Tin cậy',
    words: 'từ',
    uncalibratedNotProb: 'Chỉ số tín hiệu chưa hiệu chuẩn, KHÔNG phải xác suất',
    coverage: 'Độ bao phủ',
    styleShiftDetected: 'Phát hiện biến động văn phong trong tài liệu:',
    methodologicalSafeguards: 'Cơ chế giảm dương tính giả & Giới hạn phương pháp',
    multiAgentTrace: 'Nhật ký Kiểm chứng Đa tầng (Multi-Agent Pipeline)',
    scopeDisclosure: 'Công bố Phạm vi Nguồn & Giới hạn Dữ liệu',
    verifiedMatches: 'Các đoạn trùng khớp đã xác minh',
    noMatches: 'Không phát hiện đoạn trùng khớp vượt ngưỡng trong phạm vi nguồn đã tra cứu.',
    refValidation: 'Kiểm định Danh mục Tài liệu tham khảo',
    noRefSection: 'Không phát hiện mục Tài liệu tham khảo (References) chuẩn trong văn bản.',
    academicIntegrityFindings: 'Phát hiện về Liêm chính Học thuật',
    noIntegrityIssues: 'Không phát hiện lỗi cấu trúc trích dẫn hoặc nhận định thiếu nguồn.',
    action: 'Khuyến nghị xử lý',
    citedTimes: (n: number) => `Trích dẫn ${n} lần`,
    minMatchWords: 'Độ dài tối thiểu của đoạn trùng khớp (từ)',
    restoreSources: (n: number) => `Khôi phục ${n} nguồn đã loại trừ`,
    exclusions: {
      excludeReferences: 'Loại trừ Danh mục Tài liệu tham khảo',
      excludeDirectQuotes: 'Loại trừ Trích dẫn trực tiếp hợp lệ',
      excludeInTextCitations: 'Loại trừ câu đã có trích dẫn trong bài',
      excludeDomainTerminology: 'Loại trừ thuật ngữ chuyên ngành phổ biến',
      excludeCommonPhrases: 'Loại trừ cụm câu học thuật khuôn mẫu',
      excludeAcademicTemplates: 'Loại trừ tiêu đề & mẫu chuẩn học thuật',
    },
    stylometricMetrics: [
      'Entropy Từ vựng (Shannon)',
      'Độ biến thiên độ dài câu (Burstiness)',
      'Độ dài câu trung bình',
      'Đa dạng từ vựng MATTR',
      'Tỷ lệ từ xuất hiện một lần (Hapax)',
      "Chỉ số Yule's K / Guiraud's R",
      'Mật độ mẫu câu chuyển tiếp AI',
      'Độ lệch nhất quán tác giả (σ)',
    ] as const,
    paragraphHeaders: ['Đoạn văn', 'Số từ', 'Phân loại', 'Tín hiệu', 'Bằng chứng & Cơ chế bảo vệ'] as const,
  },
};
