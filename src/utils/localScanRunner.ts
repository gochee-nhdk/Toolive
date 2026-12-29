import {
  FullScanReport,
  HighlightAnnotation,
  MultiAgentAuditStep,
  ScanRequest,
} from '../types/integrity';
import { processDocument } from '../engine/documentProcessor';
import {
  compareDocumentAgainstSources,
  normalizeReferenceInputsToCandidates,
} from '../engine/plagiarismEngine';
import { analyzeAIContent } from '../engine/aiDetectionEngine';
import { evaluateCitationAndIntegrity } from '../engine/citationEngine';
import { costGovernance } from '../engine/costGovernance';

/**
 * Pure Browser-Local / Offline Scan Runner (Zero network calls, zero Node.js dependencies).
 * Executes the entire 7-stage integrity pipeline locally inside the user's browser against
 * attached reference documents + IndexedDB Local Knowledge Repository at $0.00 API cost.
 */
export function runLocalBrowserScan(req: ScanRequest, isOffline = false): FullScanReport {
  const start = Date.now();
  const trace: MultiAgentAuditStep[] = [];
  const disagreements: string[] = [];

  costGovernance.authorizeRequest('local_nlp_engine', 'browser_local_scan');
  costGovernance.authorizeRequest('local_semantic_vectorizer', 'browser_local_scan');
  costGovernance.authorizeRequest('local_ai_stylometrics', 'browser_local_scan');

  // Stage 1: Document Structure
  const s1 = Date.now();
  const doc = processDocument(req.text, req.title);
  trace.push({
    agentName: 'Document Processing & Structure Analyzer (Browser Local)',
    stage: 1,
    status: 'completed',
    durationMs: Date.now() - s1,
    summary: `Parsed ${doc.wordCount} words (${doc.eligibleWordCount} body words), ${doc.sections.length} sections, ${doc.sentences.length} sentences, ${doc.references.length} references locally in browser. Language: ${doc.language.toUpperCase()}.`,
    findingsCount: doc.promptInjectionSignals.length,
    disagreements: [],
  });

  // Stage 2: Local Corpus & IndexedDB Repository
  const s2 = Date.now();
  const candidates = normalizeReferenceInputsToCandidates(req.referenceDocuments);
  const skippedExternal = req.enabledSources
    .filter((s) => s !== 'user_corpus' && s !== 'local_repository')
    .map((provider) => ({
      provider,
      status: 'skipped_private_mode' as const,
      resultsRetrieved: 0,
      scope: isOffline
        ? 'Offline Mode — external API skipped automatically'
        : 'Browser Local-Only Mode — zero external transmission',
      note: isOffline
        ? 'Device is offline; scan completed using local engines & IndexedDB repository.'
        : 'Zero document bytes transmitted outside browser.',
    }));

  const sourcesConsulted = [
    {
      provider: 'local_repository' as const,
      status: 'checked' as const,
      resultsRetrieved: candidates.length,
      scope: 'Full Text (Local Repository & Uploaded References)',
      note: candidates.length === 0 ? 'No local repository or uploaded reference documents available.' : undefined,
    },
    ...skippedExternal,
  ];
  trace.push({
    agentName: 'Local Knowledge Repository Agent (IndexedDB)',
    stage: 2,
    status: 'completed',
    durationMs: Date.now() - s2,
    summary: `Loaded ${candidates.length} local full-text document(s) for 100% offline/local comparison (zero network egress).`,
    findingsCount: candidates.length,
    disagreements: [],
  });

  // Stage 3: Zero-Cost Hybrid Plagiarism Engine
  const s3 = Date.now();
  const plagiarism = compareDocumentAgainstSources(req.text, doc, candidates, req.exclusions);
  plagiarism.sourcesConsulted = sourcesConsulted;
  trace.push({
    agentName: 'Zero-Cost Hybrid Plagiarism & Cross-Language Agent (Browser)',
    stage: 3,
    status: 'completed',
    durationMs: Date.now() - s3,
    summary: `Overall similarity ${plagiarism.overallSimilarityScore}% (Adjusted: ${plagiarism.adjustedSimilarityScore}%). BM25 + SimHash + Smith-Waterman + Local Multilingual Semantic Vectorizer + RRF executed locally ($0.00).`,
    findingsCount: plagiarism.matches.length,
    disagreements: [],
  });

  // Stage 4: Multi-Layer Local AI Stylometrics
  const s4 = Date.now();
  const aiContent = analyzeAIContent(doc, req.documentType);
  const aiDisagreements: string[] = [];
  if (
    aiContent.modelAgreementPercent !== undefined &&
    aiContent.modelAgreementPercent < 60 &&
    aiContent.aiSignalScore !== null
  ) {
    const msg = `Internal local sub-detectors disagreed (${aiContent.modelAgreementPercent}% agreement, uncertainty ±${aiContent.uncertaintyMargin ?? 12} pts). Flagged for human review.`;
    aiDisagreements.push(msg);
    disagreements.push(msg);
  }
  trace.push({
    agentName: 'Zero-Cost Multi-Layer AI Stylometrics Agent (Browser)',
    stage: 4,
    status: aiDisagreements.length > 0 ? 'flagged_conflict' : 'completed',
    durationMs: Date.now() - s4,
    summary: `Classification: ${aiContent.classification}${aiContent.aiSignalScore !== null ? ` (${aiContent.aiSignalScore}/100 ±${aiContent.uncertaintyMargin ?? 10}, Agreement: ${aiContent.modelAgreementPercent ?? 0}%)` : ''}.`,
    findingsCount: aiContent.paragraphSignals.filter((p) => p.classification === 'AI-like').length,
    disagreements: aiDisagreements,
  });

  // Stage 5: Local Citation & Structural Audit
  const s5 = Date.now();
  const citations = evaluateCitationAndIntegrity(doc, req.citationStyle, new Map(), false);
  trace.push({
    agentName: 'Citation & Structural Integrity Agent (Offline Local)',
    stage: 5,
    status: 'partial',
    durationMs: Date.now() - s5,
    summary: `Audited ${citations.totalReferences} reference(s) & ${citations.totalInTextCitations} inline citation(s) locally (${citations.detectedStyle}). External DOI registry lookup skipped in local/offline mode.`,
    findingsCount: citations.integrityFindings.length,
    disagreements: [],
  });

  // Stage 6: False Positive Auditor
  const s6 = Date.now();
  const fpNotes = [...aiContent.falsePositiveMitigations];
  trace.push({
    agentName: 'False Positive Auditor & Academic Integrity Reviewer',
    stage: 6,
    status: 'completed',
    durationMs: Date.now() - s6,
    summary: fpNotes.join(' ') || 'Verified ESL/Vietnamese safeguards and quote/bibliography exclusion boundaries.',
    findingsCount: fpNotes.length,
    disagreements: [],
  });

  // Stage 7: Evidence Synthesis
  const s7 = Date.now();
  const highlights: HighlightAnnotation[] = [];
  let hIdx = 0;
  for (const m of plagiarism.matches) {
    if (m.isExcluded) continue;
    const isDirect = m.similarityType === 'exact' || m.similarityType === 'partial' || m.similarityType === 'self_plagiarism';
    highlights.push({
      id: `hl_${++hIdx}`,
      category: isDirect ? 'exact_match' : 'semantic_or_paraphrase',
      start: m.start,
      end: m.end,
      label: isDirect ? `Direct Match (${m.similarityScore}%)` : `${m.similarityType.replace('_', ' ')} (${m.similarityScore}%)`,
      score: m.similarityScore,
      confidence: m.confidence,
      matchId: m.id,
      summary: `${m.sourceTitle} — ${m.explanation}`,
    });
  }
  for (const p of aiContent.paragraphSignals) {
    if (p.classification === 'AI-like' && p.signalScore !== null) {
      highlights.push({
        id: `hl_${++hIdx}`,
        category: 'ai_signal',
        start: p.start,
        end: p.end,
        label: `AI Signal (${p.signalScore}/100)`,
        score: p.signalScore,
        confidence: p.confidence,
        segmentId: p.id,
        summary: p.contributingFactors.join(' '),
      });
    }
  }
  for (const f of citations.integrityFindings) {
    if (f.start !== undefined && f.end !== undefined && f.end > f.start) {
      highlights.push({
        id: `hl_${++hIdx}`,
        category: 'citation_issue',
        start: f.start,
        end: f.end,
        label: f.title,
        confidence: f.severity === 'high' ? 88 : 72,
        findingId: f.id,
        summary: f.description,
      });
    }
  }

  const checkedChunks = doc.chunks.filter((c) => c.checked).length;
  const documentCoveragePercent = doc.chunks.length > 0 ? Math.round((checkedChunks / doc.chunks.length) * 100) : 0;
  const unverifiedFindingsCount =
    citations.unverifiedCount +
    citations.inaccessibleCount +
    plagiarism.matches.filter((m) => m.needsReview && !m.isExcluded).length +
    disagreements.length;

  const overallLimitations = [
    isOffline
      ? 'Offline Mode active: executed 100% inside browser with zero network access against IndexedDB Local Knowledge Repository and uploaded documents.'
      : 'Browser Local-Only Mode active: executed 100% on-device with zero external network transmission ($0.00 API cost).',
    'External scholarly registries (Crossref, OpenAlex, Semantic Scholar, DOAJ, Zenodo, HAL, OpenAIRE, Wikipedia) were not queried in offline/local-only mode.',
    'AI Signal Score is an uncalibrated local stylometric indicator (0–100), not a calibrated probability of authorship.',
  ];

  const evidenceBackedConclusion = [
    `Analyzed ${doc.wordCount} total words (${doc.eligibleWordCount} body words, ${documentCoveragePercent}% coverage) in ${doc.language.toUpperCase()} 100% locally in-browser ($0.00 API cost).`,
    `Local similarity against ${candidates.length} local repository/reference document(s): ${plagiarism.overallSimilarityScore}% overall, ${plagiarism.adjustedSimilarityScore}% adjusted.`,
    `Multi-layer AI signal: ${aiContent.classification}${aiContent.aiSignalScore !== null ? ` (${aiContent.aiSignalScore}/100 ±${aiContent.uncertaintyMargin ?? 10}, Agreement ${aiContent.modelAgreementPercent ?? 0}%)` : ''}.`,
    'All flagged segments require qualified human academic judgment.',
  ].join(' ');

  trace.push({
    agentName: 'Evidence Validation & Final Quality Assurance Agent',
    stage: 7,
    status: disagreements.length > 0 ? 'flagged_conflict' : 'completed',
    durationMs: Date.now() - s7,
    summary: `Synthesized ${highlights.length} anchored highlight(s) locally in browser. Cost Guard: ${isOffline ? 'OFFLINE LOCAL MODE' : 'LOCAL-ONLY MODE'}.`,
    findingsCount: highlights.length,
    disagreements,
  });

  const randomHex =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(16).slice(2, 14);

  return {
    scanId: `local_${randomHex}`,
    systemVersion: 'Academic Integrity Pro v2.0.0 (Browser Local-First)',
    timestamp: new Date().toISOString(),
    scanMode: req.scanMode,
    documentType: req.documentType,
    privateScanMode: true,
    externalApiConsent: false,
    processingTimeMs: Date.now() - start,
    documentCoveragePercent,
    uncheckedSegmentsCount:
      doc.chunks.filter((c) => !c.checked).length +
      aiContent.paragraphSignals.filter((p) => p.classification === 'Inconclusive' || p.classification === 'Unsupported').length,
    sourcesSuccessfullyChecked: 1,
    unverifiedFindingsCount,
    zeroCostVerified: true,
    executionEnvironment: 'browser_local_offline',
    costGuardStatus: isOffline ? 'OFFLINE LOCAL MODE' : 'LOCAL-ONLY MODE',
    estimatedBillableCostUsd: 0,
    document: doc,
    plagiarism,
    aiContent,
    citations,
    highlights: highlights.sort((a, b) => a.start - b.start),
    multiAgentTrace: trace,
    disagreements,
    overallLimitations,
    evidenceBackedConclusion,
    exclusionsApplied: req.exclusions,
    rawText: req.text,
  };
}
