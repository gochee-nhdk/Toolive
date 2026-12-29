export type SupportedLanguage = 'vi' | 'en' | 'mixed' | 'other';

export type DocumentType =
  | 'academic_assignment'
  | 'essay'
  | 'internship_report'
  | 'research_report'
  | 'undergraduate_thesis'
  | 'capstone_project'
  | 'masters_thesis'
  | 'doctoral_dissertation'
  | 'scientific_paper'
  | 'literature_review'
  | 'systematic_review'
  | 'bibliometric_analysis'
  | 'meta_analysis'
  | 'research_proposal'
  | 'book_chapter'
  | 'general_web_document';

export type ScanMode = 'quick' | 'deep' | 'academic' | 'forensic';

export type CitationStyle = 'APA7' | 'Harvard' | 'IEEE' | 'MLA' | 'Chicago' | 'Vancouver' | 'Auto';

export type SimilarityType =
  | 'exact'
  | 'partial'
  | 'paraphrased'
  | 'semantic'
  | 'cross_language'
  | 'self_plagiarism';

export type AISignalClassification =
  | 'Human-like'
  | 'AI-like'
  | 'Mixed Signals'
  | 'Inconclusive'
  | 'Unsupported';

export type ReferenceVerificationStatus =
  | 'Verified'
  | 'Partially Verified'
  | 'Metadata Mismatch'
  | 'Unverified'
  | 'Retracted'
  | 'Source Inaccessible';

export type HighlightCategory =
  | 'exact_match'
  | 'semantic_or_paraphrase'
  | 'ai_signal'
  | 'citation_issue'
  | 'unverified_or_unchecked';

export type SourceProviderId =
  | 'user_corpus'
  | 'local_repository'
  | 'crossref'
  | 'openalex'
  | 'arxiv'
  | 'europe_pmc'
  | 'core'
  | 'doaj'
  | 'zenodo'
  | 'hal'
  | 'openaire'
  | 'unpaywall'
  | 'wikipedia_vi'
  | 'wikipedia_en'
  | 'semantic_scholar'
  | 'google_search_grounding';

export interface ExclusionOptions {
  excludeReferences: boolean;
  excludeDirectQuotes: boolean;
  excludeInTextCitations: boolean;
  excludeDomainTerminology: boolean;
  excludeCommonPhrases: boolean;
  excludeAcademicTemplates: boolean;
  excludeShortMatchesWords: number; // e.g., 8 words
  excludedSourceIds: string[];
}

export interface ReferenceDocumentInput {
  id: string;
  title: string;
  author?: string;
  year?: string;
  url?: string;
  doi?: string;
  text: string;
  isSelfWork?: boolean;
}

export interface ScanRequest {
  title?: string;
  text: string;
  documentType: DocumentType;
  scanMode: ScanMode;
  citationStyle: CitationStyle;
  exclusions: ExclusionOptions;
  enabledSources: SourceProviderId[];
  privateScanMode: boolean;
  externalApiConsent: boolean;
  referenceDocuments?: ReferenceDocumentInput[];
  languageHint?: SupportedLanguage | 'auto';
}

export interface TextSpan {
  start: number;
  end: number;
  text: string;
}

export interface DocumentSentence extends TextSpan {
  index: number;
  paragraphIndex: number;
  sectionIndex: number;
  wordCount: number;
  isInReferences: boolean;
  isDirectQuote: boolean;
  hasInTextCitation: boolean;
  isFormulaOrTable: boolean;
  language: SupportedLanguage;
}

export interface DocumentParagraph extends TextSpan {
  index: number;
  sectionIndex: number;
  wordCount: number;
  isInReferences: boolean;
  sentences: number[];
}

export interface DocumentSection {
  index: number;
  heading: string;
  level: number;
  start: number;
  end: number;
  isReferencesSection: boolean;
  wordCount: number;
}

export interface DocumentChunk {
  index: number;
  start: number;
  end: number;
  overlapStart: number;
  text: string;
  wordCount: number;
  checked: boolean;
}

export interface ExtractedCitation {
  id: string;
  rawText: string;
  start: number;
  end: number;
  styleDetected: CitationStyle;
  authors: string[];
  year?: string;
  numericIndices?: number[];
  matchedReferenceIds: string[];
  sentenceIndex: number;
}

export interface ParsedReference {
  id: string;
  index: number;
  rawText: string;
  start: number;
  end: number;
  title?: string;
  authors: string[];
  year?: string;
  journal?: string;
  doi?: string;
  arxivId?: string;
  pmid?: string;
  url?: string;
  citedCount: number;
  styleIssues: string[];
}

export interface StructuredDocument {
  title: string;
  language: SupportedLanguage;
  languageConfidence: number;
  vietnameseRatio: number;
  englishRatio: number;
  charCount: number;
  wordCount: number;
  eligibleWordCount: number;
  sections: DocumentSection[];
  paragraphs: DocumentParagraph[];
  sentences: DocumentSentence[];
  chunks: DocumentChunk[];
  directQuotes: TextSpan[];
  inlineCitations: ExtractedCitation[];
  references: ParsedReference[];
  tablesDetected: number;
  formulasDetected: number;
  footnotesDetected: number;
  promptInjectionSignals: string[];
}

export interface CrossLanguageConceptPair {
  conceptKey: string;
  manuscriptTerm: string;
  sourceTerm: string;
}

export interface PlagiarismMatchAlgorithmMetrics {
  exactContainment: boolean;
  lcsPercent: number;
  editSimilarityPercent: number;
  triGramJaccardPercent: number;
  uniGramJaccardPercent: number;
  fingerprintOverlapPercent: number;
  simHashSimilarityPercent?: number;
  smithWatermanPercent?: number;
  bm25Score?: number;
  localSemanticCosinePercent?: number;
  rrfScore?: number;
  diacriticFoldedSimilarityPercent?: number;
  crossLanguageAlignmentPercent?: number;
  embeddingCosinePercent?: number;
}

export type ReviewerVerdict = 'pending' | 'confirmed' | 'acceptable';

export interface PlagiarismMatch {
  id: string;
  sourceId: string;
  sourceTitle: string;
  sourceAuthor: string;
  sourceYear: string;
  sourceUrl?: string;
  sourceDoi?: string;
  sourceProvider: SourceProviderId;
  scopeChecked:
    | 'Full Text (User Corpus)'
    | 'Full Text (Local Repository)'
    | 'Abstract & Metadata'
    | 'Open Encyclopedia (Wikipedia)'
    | 'Web Snippet (Grounded)'
    | 'Metadata Only';
  similarityType: SimilarityType;
  similarityScore: number; // 0-100 for this segment
  confidence: number; // 0-100
  start: number;
  end: number;
  matchedUserText: string;
  matchedSourceText: string;
  matchedWordCount: number;
  citationStatus: 'Cited' | 'Uncited' | 'Direct Quote' | 'In References';
  explanation: string;
  algorithmsTriggered: string[];
  excludedByRules: string[];
  isExcluded: boolean;
  needsReview: boolean;
  algorithmMetrics?: PlagiarismMatchAlgorithmMetrics;
  alignedConceptPairs?: CrossLanguageConceptPair[];
  diacriticNormalizationTriggered?: boolean;
  reviewerVerdict?: ReviewerVerdict;
  reviewerNote?: string;
}

export interface PlagiarismReport {
  overallSimilarityScore: number; // Before exclusions, non-overlapping %
  adjustedSimilarityScore: number; // After exclusions, non-overlapping %
  exactMatchScore: number;
  paraphrasedSimilarityScore: number;
  semanticSimilarityScore: number;
  crossLanguageSimilarityScore: number;
  selfPlagiarismScore: number;
  uniqueMatchedWordCount: number;
  adjustedMatchedWordCount: number;
  eligibleWordCount: number;
  matches: PlagiarismMatch[];
  sourcesConsulted: Array<{
    provider: SourceProviderId;
    status: 'checked' | 'skipped_private_mode' | 'skipped_no_consent' | 'rate_limited' | 'error';
    resultsRetrieved: number;
    scope: string;
    note?: string;
  }>;
  disclaimer: string;
}

export interface StylometricFeatures {
  shannonTokenEntropy: number;
  shannonCharEntropy: number;
  burstinessIndex: number; // Coefficient of variation of sentence lengths
  meanSentenceLength: number;
  sentenceLengthStdDev: number;
  lexicalDiversityTTR: number;
  mattr: number; // Moving-Average Type-Token Ratio
  hapaxLegomenaRatio: number;
  yulesK: number;
  guiraudsR: number;
  syntacticComplexityIndex: number;
  ngramRepetitionRate: number;
  sentenceStarterUniformity: number;
  semanticRedundancyScore: number;
  formulaicTransitionDensity: number;
  authorshipConsistencyDrift: number;
  compressionRatio?: number; // Real LZ77-style algorithmic redundancy ratio (0..1)
  zipfTailRatio?: number; // Proportion of rare/tail tokens (frequency <= 2)
  ngramSurprisalProxy?: number; // Local character-trigram self-surprisal (NOT neural LM perplexity)
  vietnameseCompoundDensity?: number; // Vietnamese polysyllabic/academic compound ratio
  perplexityStatus: 'not_computed_no_local_lm_logits';
}

export interface SegmentAISignal {
  id: string;
  level: 'document' | 'section' | 'paragraph' | 'sentence';
  index: number;
  start: number;
  end: number;
  wordCount: number;
  signalScore: number | null; // null if Inconclusive / too short
  confidence: number;
  classification: AISignalClassification;
  falsePositiveAdjustments: string[];
  contributingFactors: string[];
  excerpt: string;
}

export interface AISubDetectorSignal {
  id: string;
  name: string;
  layer: string;
  score: number; // 0..100
  weight: number;
  rationale: string;
}

export interface AIContentReport {
  classification: AISignalClassification;
  aiSignalScore: number | null; // 0-100 uncalibrated signal score (never falsely called calibrated probability)
  isCalibratedProbability: boolean;
  confidence: number; // 0-100
  modelAgreementPercent?: number; // Agreement across independent local stylometric/statistical sub-detectors
  uncertaintyMargin?: number; // +/- uncertainty band around signal score
  subDetectorSignals?: AISubDetectorSignal[];
  vietnamesePipelineApplied?: boolean;
  analyzedWordCount: number;
  coverageRatio: number; // 0-100
  stylometrics: StylometricFeatures;
  sectionSignals: SegmentAISignal[];
  paragraphSignals: SegmentAISignal[];
  sentenceSignals: SegmentAISignal[];
  falsePositiveMitigations: string[];
  styleShiftDetected: boolean;
  styleShiftDescription?: string;
  limitations: string[];
  geminiDiscourseReview?: {
    used: boolean;
    observations: string[];
    agreesWithStylometrics: boolean;
  };
}

export interface VerifiedReferenceResult {
  referenceId: string;
  rawText: string;
  parsedTitle?: string;
  parsedAuthors: string[];
  parsedYear?: string;
  parsedJournal?: string;
  parsedDoi?: string;
  status: ReferenceVerificationStatus;
  verifiedByProvider?: SourceProviderId;
  matchedMetadata?: {
    title?: string;
    authors?: string[];
    year?: string;
    journal?: string;
    doi?: string;
    url?: string;
    isRetracted?: boolean;
  };
  mismatches: string[];
  citedInText: boolean;
  citedCount: number;
  styleIssues: string[];
  explanation: string;
}

export interface IntegrityFinding {
  id: string;
  category:
    | 'uncited_reference'
    | 'missing_reference_entry'
    | 'retracted_source'
    | 'metadata_mismatch'
    | 'unsupported_claim'
    | 'uncited_statistic'
    | 'citation_style_violation'
    | 'cross_agent_disagreement'
    | 'prompt_injection_detected'
    | 'short_or_unchecked_segment';
  severity: 'high' | 'medium' | 'low' | 'info';
  title: string;
  description: string;
  start?: number;
  end?: number;
  excerpt?: string;
  recommendation: string;
}

export interface CitationVerificationReport {
  detectedStyle: CitationStyle;
  totalInTextCitations: number;
  totalReferences: number;
  verifiedCount: number;
  partiallyVerifiedCount: number;
  mismatchCount: number;
  unverifiedCount: number;
  retractedCount: number;
  inaccessibleCount: number;
  uncitedReferenceIds: string[];
  orphanInTextCitationIds: string[];
  references: VerifiedReferenceResult[];
  integrityFindings: IntegrityFinding[];
}

export interface HighlightAnnotation {
  id: string;
  category: HighlightCategory;
  start: number;
  end: number;
  label: string;
  score?: number;
  confidence: number;
  referenceId?: string;
  matchId?: string;
  findingId?: string;
  segmentId?: string;
  summary: string;
}

export interface MultiAgentAuditStep {
  agentName: string;
  stage: number;
  status: 'completed' | 'skipped' | 'flagged_conflict' | 'partial';
  durationMs: number;
  summary: string;
  findingsCount: number;
  disagreements: string[];
}

export interface FullScanReport {
  scanId: string;
  systemVersion: string;
  timestamp: string;
  scanMode: ScanMode;
  documentType: DocumentType;
  privateScanMode: boolean;
  externalApiConsent: boolean;
  processingTimeMs: number;
  documentCoveragePercent: number;
  uncheckedSegmentsCount: number;
  sourcesSuccessfullyChecked: number;
  unverifiedFindingsCount: number;
  document: StructuredDocument;
  plagiarism: PlagiarismReport;
  aiContent: AIContentReport;
  citations: CitationVerificationReport;
  highlights: HighlightAnnotation[];
  multiAgentTrace: MultiAgentAuditStep[];
  disagreements: string[];
  overallLimitations: string[];
  evidenceBackedConclusion: string;
  exclusionsApplied: ExclusionOptions;
  rawText: string;
  zeroCostVerified?: boolean;
  executionEnvironment?: 'browser_local_offline' | 'server_local_first' | 'server_hybrid_free';
  costGuardStatus?: string;
  estimatedBillableCostUsd?: number;
}

export interface BenchmarkMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  macroF1Score: number;
  specificity: number;
  fpr: number;
  fnr: number;
  rocAuc: number;
  prAuc: number;
  confusionMatrix: { tp: number; fp: number; tn: number; fn: number };
  expectedCalibrationError: number;
  brierScore: number;
  avgProcessingTimeMs: number;
  documentCoveragePercent: number;
}

export interface BenchmarkCohortResult {
  cohortId: string;
  cohortName: string;
  domain: 'plagiarism' | 'ai_signal';
  language: SupportedLanguage;
  sampleCount: number;
  metrics: BenchmarkMetrics;
  cases: Array<{
    id: string;
    category: string;
    language: SupportedLanguage;
    expectedPositive: boolean;
    predictedPositive: boolean;
    score: number;
    passed: boolean;
    notes: string;
  }>;
}

export interface QualityGateResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL' | 'PARTIAL' | 'NOT VERIFIED';
  threshold: string;
  measuredValue: string;
  evidence: string;
}

export interface BenchmarkReport {
  runAt: string;
  systemVersion: string;
  datasetSplitNote: string;
  plagiarismOverall: BenchmarkMetrics;
  plagiarismByCategory: Array<{
    category: string;
    sampleCount: number;
    passedCount: number;
    avgScore: number;
    expectedRange: string;
    status: 'PASS' | 'FAIL';
  }>;
  aiSignalOverall: BenchmarkMetrics;
  cohorts: BenchmarkCohortResult[];
  qualityGates: QualityGateResult[];
  totalProcessingTimeMs: number;
}
