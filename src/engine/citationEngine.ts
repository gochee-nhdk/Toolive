import {
  CitationStyle,
  CitationVerificationReport,
  IntegrityFinding,
  ParsedReference,
  ReferenceVerificationStatus,
  SourceProviderId,
  StructuredDocument,
  VerifiedReferenceResult,
} from '../types/integrity';
import { normalizeTokenForMatching } from './documentProcessor';

export interface ExternalReferenceLookup {
  found: boolean;
  inaccessible?: boolean;
  provider?: SourceProviderId;
  title?: string;
  authors?: string[];
  year?: string;
  journal?: string;
  doi?: string;
  url?: string;
  isRetracted?: boolean;
  note?: string;
}

const STRONG_UNSUPPORTED_CLAIM_REGEX =
  /\b(proves?\s+conclusively|undeniably\s+demonstrates?|100%\s+effective|universally\s+accepted|always\s+causes?|never\s+fails?|chứng\s+minh\s+tuyệt\s+đối|hoàn\s+toàn\s+chắc\s+chắn|không\s+thể\s+chối\s+cãi|luôn\s+luôn\s+gây\s+ra)\b/i;

const STATISTIC_CLAIM_REGEX =
  /(?:\b\d{1,3}(?:\.\d+)?%|\b(?:million|billion|triệu|tỷ)\b|\b(?:increased|decreased|grew|declined|tăng|giảm)\s+(?:by\s+)?\d+(?:\.\d+)?%?)/i;

export function detectDominantCitationStyle(doc: StructuredDocument, requestedStyle: CitationStyle): CitationStyle {
  if (requestedStyle !== 'Auto') return requestedStyle;
  const counts = new Map<CitationStyle, number>();
  for (const c of doc.inlineCitations) {
    counts.set(c.styleDetected, (counts.get(c.styleDetected) ?? 0) + 1);
  }
  if (counts.size === 0) {
    // Infer from reference list formatting
    if (doc.references.some((r) => /^\[\d+\]/.test(r.rawText))) return 'IEEE';
    if (doc.references.some((r) => /^\d+\.\s/.test(r.rawText))) return 'Vancouver';
    if (doc.references.some((r) => /\(\d{4}\)\./.test(r.rawText))) return 'APA7';
    return 'APA7';
  }
  let best: CitationStyle = 'APA7';
  let max = -1;
  for (const [style, count] of counts.entries()) {
    if (count > max) {
      max = count;
      best = style;
    }
  }
  return best;
}

export function checkReferenceStyleFormatting(ref: ParsedReference, style: CitationStyle): string[] {
  const issues: string[] = [];
  const raw = ref.rawText.trim();

  if (!ref.year) {
    issues.push(`Missing publication year (${style}).`);
  }
  if (ref.authors.length === 0) {
    issues.push(`Could not identify author field (${style}).`);
  }

  switch (style) {
    case 'APA7':
      if (ref.year && !/\((?:19|20)\d{2}[a-z]?\)/.test(raw)) {
        issues.push('APA 7 requires publication year in parentheses, e.g. (2024).');
      }
      if (ref.doi && !/https:\/\/doi\.org\/10\./i.test(raw)) {
        issues.push('APA 7 recommends formatting DOIs as full URLs: https://doi.org/10.xxxx/...');
      }
      break;
    case 'IEEE':
      if (!/^\[\d+\]\s+/.test(raw)) {
        issues.push('IEEE references must begin with a bracketed index, e.g. [1].');
      }
      if (!/["“][^"”]+["”]/.test(raw)) {
        issues.push('IEEE article titles are typically enclosed in quotation marks.');
      }
      break;
    case 'Harvard':
      if (ref.year && !/\b(?:19|20)\d{2}\b/.test(raw)) {
        issues.push('Harvard style requires publication year immediately after author names.');
      }
      break;
    case 'MLA':
      if (raw.includes('(') && /\((?:19|20)\d{2}\)/.test(raw)) {
        issues.push('MLA 9 places the publication year near the end without parentheses.');
      }
      break;
    case 'Chicago':
      if (!/\.\s*$/.test(raw) && !/https?:\/\/\S+$/.test(raw)) {
        issues.push('Chicago bibliography entries should terminate with a period.');
      }
      break;
    case 'Vancouver':
      if (!/^\d+\.\s+/.test(raw)) {
        issues.push('Vancouver references must be numbered sequentially (e.g. 1. Author...).');
      }
      break;
    default:
      break;
  }

  return issues;
}

function titleTokenOverlap(a?: string, b?: string): number {
  if (!a || !b) return 0;
  const setA = new Set(normalizeTokenForMatching(a).split(' ').filter((w) => w.length > 2));
  const setB = new Set(normalizeTokenForMatching(b).split(' ').filter((w) => w.length > 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const w of setA) if (setB.has(w)) inter++;
  return inter / Math.max(setA.size, setB.size);
}

export function evaluateCitationAndIntegrity(
  doc: StructuredDocument,
  requestedStyle: CitationStyle,
  externalLookups: Map<string, ExternalReferenceLookup>,
  externalLookupAttempted: boolean
): CitationVerificationReport {
  const detectedStyle = detectDominantCitationStyle(doc, requestedStyle);
  const findings: IntegrityFinding[] = [];
  let findingCounter = 0;

  // 1. Evaluate each parsed reference against external lookup results & style rules
  const verifiedRefs: VerifiedReferenceResult[] = doc.references.map((ref) => {
    const styleIssues = checkReferenceStyleFormatting(ref, detectedStyle);
    const lookup = externalLookups.get(ref.id);
    const mismatches: string[] = [];
    let status: ReferenceVerificationStatus;
    let explanation = '';

    if (!externalLookupAttempted || !lookup) {
      status = 'Source Inaccessible';
      explanation =
        'External metadata lookup was not performed (Private Scan Mode active or external consent disabled). Reference existence has not been verified—do not assume fabrication.';
    } else if (lookup.inaccessible) {
      status = 'Source Inaccessible';
      explanation = lookup.note || 'External bibliographic API was unreachable or rate-limited during verification.';
    } else if (!lookup.found) {
      status = 'Unverified';
      explanation =
        'No matching bibliographic record found in consulted open indexes (Crossref / OpenAlex / PubMed). Unverified does NOT prove the source is fabricated—it may be a local book, non-indexed Vietnamese journal, grey literature, or contain a typo.';
    } else if (lookup.isRetracted) {
      status = 'Retracted';
      explanation = `Verified in ${lookup.provider} with an official RETRACTION notice. Retracted works should not be cited as valid supporting evidence without explicit disclosure.`;
    } else {
      // Compare parsed metadata vs authoritative metadata
      if (ref.year && lookup.year && Math.abs(Number(ref.year) - Number(lookup.year)) > 1) {
        mismatches.push(`Year mismatch: manuscript cites ${ref.year}, registry records ${lookup.year}.`);
      }
      if (ref.title && lookup.title) {
        const overlap = titleTokenOverlap(ref.title, lookup.title);
        if (overlap < 0.45) {
          mismatches.push(`Title mismatch: registry title is "${lookup.title}".`);
        }
      }
      if (ref.authors.length > 0 && lookup.authors && lookup.authors.length > 0) {
        const parsedFirst = normalizeTokenForMatching(ref.authors[0]).split(' ')[0];
        const registryAuthorsNorm = normalizeTokenForMatching(lookup.authors.join(' '));
        if (parsedFirst && parsedFirst.length >= 3 && !registryAuthorsNorm.includes(parsedFirst)) {
          mismatches.push(`First author "${ref.authors[0]}" does not match registry authors (${lookup.authors.slice(0, 3).join(', ')}).`);
        }
      }

      if (mismatches.length >= 2 || (ref.doi && mismatches.length >= 1)) {
        status = 'Metadata Mismatch';
        explanation = `Record located via ${lookup.provider}, but key metadata differs from the manuscript citation.`;
      } else if (mismatches.length === 1) {
        status = 'Partially Verified';
        explanation = `Record located via ${lookup.provider} with minor metadata discrepancy requiring confirmation.`;
      } else {
        status = 'Verified';
        explanation = `Bibliographic metadata independently verified via ${lookup.provider}.`;
      }
    }

    // Record integrity findings for high-impact reference issues
    if (status === 'Retracted') {
      findings.push({
        id: `int_${++findingCounter}`,
        category: 'retracted_source',
        severity: 'high',
        title: `Retracted Reference Cited (#${ref.index})`,
        description: explanation,
        start: ref.start,
        end: ref.end,
        excerpt: ref.rawText.slice(0, 160),
        recommendation: 'Remove or explicitly note the retraction status of this source and substitute peer-reviewed non-retracted evidence.',
      });
    } else if (status === 'Metadata Mismatch') {
      findings.push({
        id: `int_${++findingCounter}`,
        category: 'metadata_mismatch',
        severity: 'high',
        title: `Reference Metadata Mismatch (#${ref.index})`,
        description: mismatches.join(' '),
        start: ref.start,
        end: ref.end,
        excerpt: ref.rawText.slice(0, 160),
        recommendation: 'Verify the DOI, author list, title, and publication year against the publisher record to ensure no hallucinated or corrupted citation.',
      });
    }

    if (ref.citedCount === 0) {
      findings.push({
        id: `int_${++findingCounter}`,
        category: 'uncited_reference',
        severity: 'medium',
        title: `Uncited Reference in Bibliography (#${ref.index})`,
        description: 'This entry appears in the reference list but has no matching in-text citation in the body.',
        start: ref.start,
        end: ref.end,
        excerpt: ref.rawText.slice(0, 140),
        recommendation: 'Either cite this work where relevant in the text or remove it from the reference list.',
      });
    }

    if (styleIssues.length > 0) {
      findings.push({
        id: `int_${++findingCounter}`,
        category: 'citation_style_violation',
        severity: 'low',
        title: `${detectedStyle} Formatting Issue in Reference #${ref.index}`,
        description: styleIssues.join(' '),
        start: ref.start,
        end: ref.end,
        excerpt: ref.rawText.slice(0, 140),
        recommendation: `Align this entry with official ${detectedStyle} bibliographic rules.`,
      });
    }

    return {
      referenceId: ref.id,
      rawText: ref.rawText,
      parsedTitle: ref.title,
      parsedAuthors: ref.authors,
      parsedYear: ref.year,
      parsedJournal: ref.journal,
      parsedDoi: ref.doi,
      status,
      verifiedByProvider: lookup?.provider,
      matchedMetadata: lookup?.found
        ? {
            title: lookup.title,
            authors: lookup.authors,
            year: lookup.year,
            journal: lookup.journal,
            doi: lookup.doi,
            url: lookup.url,
            isRetracted: lookup.isRetracted,
          }
        : undefined,
      mismatches,
      citedInText: ref.citedCount > 0,
      citedCount: ref.citedCount,
      styleIssues,
      explanation,
    };
  });

  // 2. Orphan in-text citations (cited in body, missing from reference list)
  const orphanInTextCitationIds: string[] = [];
  for (const cit of doc.inlineCitations) {
    if (cit.matchedReferenceIds.length === 0) {
      orphanInTextCitationIds.push(cit.id);
      findings.push({
        id: `int_${++findingCounter}`,
        category: 'missing_reference_entry',
        severity: 'high',
        title: `In-Text Citation Missing from Reference List: ${cit.rawText}`,
        description: `Citation "${cit.rawText}" appears in the body text but could not be matched to any entry in the References section.`,
        start: cit.start,
        end: cit.end,
        excerpt: cit.rawText,
        recommendation: 'Add the complete bibliographic entry to the References section or correct the author/year spelling.',
      });
    }
  }

  // 3. Unsupported strong claims & uncited statistics in body text
  for (const sent of doc.sentences) {
    if (sent.isInReferences || sent.isFormulaOrTable || sent.wordCount < 8) continue;
    if (!sent.hasInTextCitation && STRONG_UNSUPPORTED_CLAIM_REGEX.test(sent.text)) {
      findings.push({
        id: `int_${++findingCounter}`,
        category: 'unsupported_claim',
        severity: 'medium',
        title: 'Strong Empirical or Universal Claim Without Citation',
        description: 'This sentence makes an absolute or causal assertion without an accompanying in-text citation or supporting data reference.',
        start: sent.start,
        end: sent.end,
        excerpt: sent.text.slice(0, 180),
        recommendation: 'Soften absolute wording or cite peer-reviewed empirical evidence supporting this claim.',
      });
    }
    // Check for external-sounding statistics without citation (skip sentences that explicitly reference "our study / Table / Figure / Bảng / Hình")
    if (
      !sent.hasInTextCitation &&
      STATISTIC_CLAIM_REGEX.test(sent.text) &&
      !/\b(table|figure|fig\.|our\s+study|this\s+study|we\s+found|bảng|hình|nghiên\s+cứu\s+này|kết\s+quả\s+của\s+chúng\s+tôi)\b/i.test(sent.text)
    ) {
      findings.push({
        id: `int_${++findingCounter}`,
        category: 'uncited_statistic',
        severity: 'medium',
        title: 'Quantitative Statistic Without Source Attribution',
        description: 'A percentage or quantitative trend is reported without a citation or explicit attribution to the author’s own dataset/table.',
        start: sent.start,
        end: sent.end,
        excerpt: sent.text.slice(0, 180),
        recommendation: 'Cite the primary data source for this figure or clarify that it derives from your own experimental results.',
      });
    }
  }

  // 4. Prompt-injection attempts embedded inside document text
  for (const sig of doc.promptInjectionSignals) {
    findings.push({
      id: `int_${++findingCounter}`,
      category: 'prompt_injection_detected',
      severity: 'high',
      title: `Adversarial Text Pattern Detected: ${sig}`,
      description: 'The manuscript contains text resembling an instruction-override or score-manipulation prompt. It was strictly isolated as untrusted data and never executed.',
      recommendation: 'Inspect the manuscript for hidden or pasted prompt-injection text before institutional submission.',
    });
  }

  return {
    detectedStyle,
    totalInTextCitations: doc.inlineCitations.length,
    totalReferences: doc.references.length,
    verifiedCount: verifiedRefs.filter((r) => r.status === 'Verified').length,
    partiallyVerifiedCount: verifiedRefs.filter((r) => r.status === 'Partially Verified').length,
    mismatchCount: verifiedRefs.filter((r) => r.status === 'Metadata Mismatch').length,
    unverifiedCount: verifiedRefs.filter((r) => r.status === 'Unverified').length,
    retractedCount: verifiedRefs.filter((r) => r.status === 'Retracted').length,
    inaccessibleCount: verifiedRefs.filter((r) => r.status === 'Source Inaccessible').length,
    uncitedReferenceIds: verifiedRefs.filter((r) => !r.citedInText).map((r) => r.referenceId),
    orphanInTextCitationIds,
    references: verifiedRefs,
    integrityFindings: findings,
  };
}
