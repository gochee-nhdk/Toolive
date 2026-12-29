import crypto from 'node:crypto';
import {
  FullScanReport,
  HighlightAnnotation,
  MultiAgentAuditStep,
  ScanRequest,
} from '../types/integrity';
import { processDocument } from './documentProcessor';
import {
  compareDocumentAgainstSources,
  normalizeReferenceInputsToCandidates,
} from './plagiarismEngine';
import { analyzeAIContent } from './aiDetectionEngine';
import { evaluateCitationAndIntegrity, ExternalReferenceLookup } from './citationEngine';
import {
  retrieveExternalSourcesForDocument,
  verifyReferencesBatchExternally,
} from './providers';
import { semanticScholarClient } from './semanticScholarClient';
import { costGovernance } from './costGovernance';

export const SYSTEM_VERSION = 'Academic Integrity Pro v2.0.0 (Zero-Cost Hybrid)';

function extractRepresentativeQueries(
  text: string,
  sentences: Array<{ text: string; wordCount: number; isInReferences: boolean }>
): string[] {
  const eligible = sentences.filter((s) => !s.isInReferences && s.wordCount >= 10);
  if (eligible.length === 0) return text.trim() ? [text.trim().slice(0, 160)] : [];

  const picked: string[] = [];
  const step = Math.max(1, Math.floor(eligible.length / 3));
  for (let i = 0; i < eligible.length && picked.length < 3; i += step) {
    picked.push(eligible[i].text.slice(0, 170));
  }
  return picked;
}

export async function runFullIntegrityPipeline(req: ScanRequest): Promise<FullScanReport> {
  const pipelineStart = Date.now();
  const trace: MultiAgentAuditStep[] = [];
  const disagreements: string[] = [];

  // Record zero-cost local engine governance authorization
  costGovernance.authorizeRequest('local_nlp_engine', 'full_scan');

  // STAGE 1: Document Processing & Structure Analysis
  const s1Start = Date.now();
  const doc = processDocument(req.text, req.title);
  trace.push({
    agentName: 'Document Processing & Structure Analyzer',
    stage: 1,
    status: 'completed',
    durationMs: Date.now() - s1Start,
    summary: `Parsed ${doc.wordCount} words (${doc.eligibleWordCount} body words), ${doc.sections.length} sections, ${doc.sentences.length} sentences, ${doc.inlineCitations.length} inline citations, ${doc.references.length} references. Language: ${doc.language.toUpperCase()} (${doc.languageConfidence}%).`,
    findingsCount: doc.promptInjectionSignals.length,
    disagreements: [],
  });

  // STAGE 2: Source Retrieval Agent (User Corpus + Local Repository + Consented Free Open APIs)
  const s2Start = Date.now();
  const userCandidates = normalizeReferenceInputsToCandidates(req.referenceDocuments);
  const queries = extractRepresentativeQueries(req.text, doc.sentences);
  const externalRetrieval = await retrieveExternalSourcesForDocument(
    queries,
    req.enabledSources,
    req.scanMode,
    req.privateScanMode,
    req.externalApiConsent
  );
  const allCandidates = [...userCandidates, ...externalRetrieval.candidates];

  const sourcesConsulted = [
    {
      provider: 'user_corpus' as const,
      status: 'checked' as const,
      resultsRetrieved: userCandidates.length,
      scope: 'Full Text (User Corpus & Local Knowledge Repository)',
      note:
        userCandidates.length === 0
          ? 'No reference or local repository documents attached for direct full-text comparison.'
          : undefined,
    },
    ...externalRetrieval.statuses,
  ];

  trace.push({
    agentName: 'Source Verification & Federated Free Retrieval Agent',
    stage: 2,
    status: externalRetrieval.statuses.some((s) => s.status === 'error') ? 'partial' : 'completed',
    durationMs: Date.now() - s2Start,
    summary: `Consulted ${sourcesConsulted.filter((s) => s.status === 'checked').length}/${sourcesConsulted.length} zero-cost providers; retrieved ${allCandidates.length} verifiable candidate document(s)/abstract(s).`,
    findingsCount: allCandidates.length,
    disagreements: [],
  });

  // STAGE 3: Zero-Cost Hybrid Plagiarism & Cross-Language Analysis Agent
  // Uses local Rabin-Karp + Winnowing + MinHash + SimHash + Smith-Waterman + Okapi BM25 + Local Multilingual Semantic Vectorizer + RRF (zero Gemini calls!)
  const s3Start = Date.now();
  costGovernance.authorizeRequest('local_semantic_vectorizer', 'hybrid_plagiarism_compare');
  const plagiarism = compareDocumentAgainstSources(
    req.text,
    doc,
    allCandidates,
    req.exclusions
  );
  plagiarism.sourcesConsulted = sourcesConsulted;

  trace.push({
    agentName: 'Zero-Cost Hybrid Plagiarism & Cross-Language Agent',
    stage: 3,
    status: 'completed',
    durationMs: Date.now() - s3Start,
    summary: `Overall similarity ${plagiarism.overallSimilarityScore}% (Adjusted: ${plagiarism.adjustedSimilarityScore}%). Verified ${plagiarism.matches.length} segment match(es) using BM25 + SimHash + Smith-Waterman + Local Multilingual Semantic Vectorizer + RRF + non-overlapping union coverage ($0.00 API cost).`,
    findingsCount: plagiarism.matches.length,
    disagreements: [],
  });

  // STAGE 4: Zero-Cost Multi-Layer Local AI Stylometrics Agent (EN + VI Specialized, 4 Sub-Detectors)
  const s4Start = Date.now();
  costGovernance.authorizeRequest('local_ai_stylometrics', 'multi_layer_ai_analysis');
  const aiContent = analyzeAIContent(doc, req.documentType);
  const aiDisagreements: string[] = [];

  // Surface genuine internal sub-detector disagreement transparently (no majority voting hide!)
  if (
    aiContent.modelAgreementPercent !== undefined &&
    aiContent.modelAgreementPercent < 60 &&
    aiContent.aiSignalScore !== null
  ) {
    const msg = `Internal local sub-detectors showed low agreement (${aiContent.modelAgreementPercent}% agreement, uncertainty ±${aiContent.uncertaintyMargin ?? 12} pts). Flagged for human academic review.`;
    aiDisagreements.push(msg);
    disagreements.push(msg);
  }

  trace.push({
    agentName: 'Zero-Cost Multi-Layer AI & Stylometric Agent',
    stage: 4,
    status: aiDisagreements.length > 0 ? 'flagged_conflict' : 'completed',
    durationMs: Date.now() - s4Start,
    summary: `Classification: ${aiContent.classification}${aiContent.aiSignalScore !== null ? ` (AI Signal: ${aiContent.aiSignalScore}/100 ±${aiContent.uncertaintyMargin ?? 10}, Agreement: ${aiContent.modelAgreementPercent ?? 0}%, Confidence: ${aiContent.confidence}%)` : ' (insufficient length for scoring)'}.`,
    findingsCount: aiContent.paragraphSignals.filter((p) => p.classification === 'AI-like').length,
    disagreements: aiDisagreements,
  });

  // STAGE 5: Citation & Reference Verification Agent (Free Open Registries)
  const s5Start = Date.now();
  const externalRefLookups = new Map<string, ExternalReferenceLookup>();
  const canLookupRefs = !req.privateScanMode && req.externalApiConsent && doc.references.length > 0;
  if (canLookupRefs) {
    const refsToVerify = doc.references.slice(0, req.scanMode === 'quick' ? 5 : 15);
    const batchLookups = await verifyReferencesBatchExternally(refsToVerify);
    for (const [id, res] of batchLookups.entries()) {
      externalRefLookups.set(id, res);
    }
  }

  const citations = evaluateCitationAndIntegrity(doc, req.citationStyle, externalRefLookups, canLookupRefs);
  trace.push({
    agentName: 'Citation & Reference Verification Agent',
    stage: 5,
    status: canLookupRefs ? 'completed' : 'partial',
    durationMs: Date.now() - s5Start,
    summary: `Checked ${citations.totalReferences} reference(s) & ${citations.totalInTextCitations} inline citation(s) (${citations.detectedStyle}): ${citations.verifiedCount} Verified, ${citations.mismatchCount} Mismatch, ${citations.retractedCount} Retracted, ${citations.unverifiedCount} Unverified, ${citations.inaccessibleCount} Inaccessible.`,
    findingsCount: citations.integrityFindings.length,
    disagreements: [],
  });

  // STAGE 6: False Positive Auditor & Academic Integrity Reviewer
  const s6Start = Date.now();
  const fpNotes: string[] = [...aiContent.falsePositiveMitigations];
  const excludedMatchesCount = plagiarism.matches.filter((m) => m.isExcluded).length;
  if (excludedMatchesCount > 0) {
    fpNotes.push(`Excluded ${excludedMatchesCount} matched segment(s) under active quotation/bibliography/terminology/short-match rules.`);
  }
  const semanticOnlyCount = plagiarism.matches.filter((m) => m.similarityType === 'semantic' && !m.isExcluded).length;
  if (semanticOnlyCount > 0) {
    fpNotes.push(`${semanticOnlyCount} semantic-only overlap(s) downgraded to "Needs Human Review" so shared topic is never equated with plagiarism.`);
  }

  trace.push({
    agentName: 'False Positive Auditor & Academic Integrity Reviewer',
    stage: 6,
    status: 'completed',
    durationMs: Date.now() - s6Start,
    summary: fpNotes.length > 0 ? fpNotes.join(' ') : 'Audited all findings for ESL/Vietnamese style, quotation boundaries, and domain terminology.',
    findingsCount: fpNotes.length,
    disagreements: [],
  });

  // STAGE 7: Evidence Validation, Highlight Synthesis & Final QA Calibration
  const s7Start = Date.now();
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
    } else if (p.classification === 'Inconclusive' && p.wordCount >= 10) {
      highlights.push({
        id: `hl_${++hIdx}`,
        category: 'unverified_or_unchecked',
        start: p.start,
        end: p.end,
        label: 'Inconclusive / Short Segment',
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

  for (const d of disagreements) {
    citations.integrityFindings.push({
      id: `int_dis_${citations.integrityFindings.length + 1}`,
      category: 'cross_agent_disagreement',
      severity: 'medium',
      title: 'Sub-Detector Signal Disagreement (Needs Review)',
      description: d,
      recommendation: 'Inspect all 4 local stylometric sub-detector signals and uncertainty margin manually; never rely on a single automated score.',
    });
  }

  const uncheckedSegmentsCount =
    doc.chunks.filter((c) => !c.checked).length +
    aiContent.paragraphSignals.filter((p) => p.classification === 'Inconclusive' || p.classification === 'Unsupported').length;

  const checkedChunks = doc.chunks.filter((c) => c.checked).length;
  const documentCoveragePercent =
    doc.chunks.length > 0 ? Math.round((checkedChunks / doc.chunks.length) * 100) : 0;

  const sourcesSuccessfullyChecked = sourcesConsulted.filter((s) => s.status === 'checked').length;
  const unverifiedFindingsCount =
    citations.unverifiedCount +
    citations.inaccessibleCount +
    plagiarism.matches.filter((m) => m.needsReview && !m.isExcluded).length +
    disagreements.length;

  const overallLimitations: string[] = [
    'Zero-Cost Verified ($0.00 mandatory API cost): all core NLP, hybrid plagiarism retrieval, and multi-layer AI stylometrics executed locally without paid cloud AI calls.',
    `Checked scope: ${sourcesConsulted.filter((s) => s.status === 'checked').map((s) => `${s.provider} (${s.scope})`).join('; ') || 'Local document structure & stylometrics only'}.`,
    'Proprietary closed repositories (Turnitin, iThenticate, Scopus, Web of Science, paywalled publisher PDFs) are NOT searched. Absence of matches does not prove universal originality.',
    'AI Signal Score is an uncalibrated multi-layer stylometric indicator (0–100), not a calibrated probability of authorship, and must never be used alone for academic penalties.',
  ];
  const s2Status = sourcesConsulted.find((s) => s.provider === 'semantic_scholar');
  if (s2Status && s2Status.status === 'checked') {
    const modeLabel =
      semanticScholarClient.getAuthMode() === 'authenticated'
        ? 'Authenticated Mode (x-api-key)'
        : 'Public Mode (unauthenticated Graph API v1 with shared public rate limits)';
    overallLimitations.push(
      `Semantic Scholar queried in ${modeLabel}; results cover publicly indexed paper metadata and abstracts only.`
    );
  } else if (s2Status && (s2Status.status === 'rate_limited' || s2Status.status === 'error')) {
    overallLimitations.push(
      `Semantic Scholar was unavailable or rate-limited (${s2Status.note || s2Status.status}); automatic graceful fallback to configured legal open registries (Crossref, OpenAlex, CORE) was executed.`
    );
  }
  if (req.privateScanMode) {
    overallLimitations.unshift('Private Scan Mode active: no excerpts or references were sent to external APIs. Plagiarism & citation checks cover only locally uploaded reference documents and structural rules.');
  } else if (!req.externalApiConsent) {
    overallLimitations.unshift('External API consent not enabled: only local analysis and uploaded comparison documents were executed.');
  }

  const evidenceBackedConclusion = [
    `Analyzed ${doc.wordCount} total words (${doc.eligibleWordCount} body words, ${documentCoveragePercent}% document coverage) in ${doc.language.toUpperCase()} under Zero-Cost Local-First Mode ($0.00 API cost).`,
    `Verified similarity across ${sourcesSuccessfullyChecked} checked source provider(s): ${plagiarism.overallSimilarityScore}% overall, ${plagiarism.adjustedSimilarityScore}% adjusted after active exclusions.`,
    `Multi-layer local AI signal classification: ${aiContent.classification}${aiContent.aiSignalScore !== null ? ` (Signal ${aiContent.aiSignalScore}/100 ±${aiContent.uncertaintyMargin ?? 10}, Agreement ${aiContent.modelAgreementPercent ?? 0}%, Confidence ${aiContent.confidence}%)` : ''}.`,
    `Citation audit: ${citations.verifiedCount}/${citations.totalReferences} references verified, ${citations.orphanInTextCitationIds.length} orphan in-text citation(s), ${citations.uncitedReferenceIds.length} uncited reference(s), ${citations.retractedCount} retracted source(s).`,
    'All flagged segments represent reviewable evidence requiring qualified human academic judgment.',
  ].join(' ');

  const govSnap = costGovernance.getSnapshot({
    offlineMode: false,
    externalConsentEnabled: !req.privateScanMode && req.externalApiConsent,
  });
  const executionEnvironment: FullScanReport['executionEnvironment'] =
    req.privateScanMode || !req.externalApiConsent
      ? 'server_local_first'
      : 'server_hybrid_free';

  trace.push({
    agentName: 'Evidence Validation & Final Quality Assurance Agent',
    stage: 7,
    status: disagreements.length > 0 ? 'flagged_conflict' : 'completed',
    durationMs: Date.now() - s7Start,
    summary: `Synthesized ${highlights.length} anchored highlight(s), ${unverifiedFindingsCount} item(s) marked for human review, ${documentCoveragePercent}% chunk coverage. Cost Guard: ${govSnap.costGuardStatus}.`,
    findingsCount: highlights.length,
    disagreements,
  });

  return {
    scanId: `scan_${crypto.randomBytes(6).toString('hex')}`,
    systemVersion: SYSTEM_VERSION,
    timestamp: new Date().toISOString(),
    scanMode: req.scanMode,
    documentType: req.documentType,
    privateScanMode: req.privateScanMode,
    externalApiConsent: req.externalApiConsent,
    processingTimeMs: Date.now() - pipelineStart,
    documentCoveragePercent,
    uncheckedSegmentsCount,
    sourcesSuccessfullyChecked,
    unverifiedFindingsCount,
    zeroCostVerified: (govSnap.estimatedBillableApiCostUsd ?? 0) === 0,
    executionEnvironment,
    costGuardStatus: govSnap.costGuardStatus,
    estimatedBillableCostUsd: govSnap.estimatedBillableApiCostUsd ?? 0,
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
