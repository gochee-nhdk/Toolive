import {
  ExclusionOptions,
  PlagiarismMatch,
  PlagiarismReport,
  ReferenceDocumentInput,
  SimilarityType,
  SourceProviderId,
  StructuredDocument,
} from '../types/integrity';
import { normalizeTokenForMatching, tokenizeWordsWithOffsets } from './documentProcessor';

const COMMON_ACADEMIC_PHRASES = [
  'in this study we',
  'the results of this study',
  'according to the results',
  'as shown in table',
  'as shown in figure',
  'on the other hand',
  'in addition to this',
  'the purpose of this study',
  'further research is needed',
  'statistically significant difference',
  'trong nghiên cứu này',
  'kết quả nghiên cứu cho thấy',
  'như được trình bày trong bảng',
  'như được minh họa trong hình',
  'mục tiêu của nghiên cứu này',
  'cần có thêm các nghiên cứu',
  'có ý nghĩa thống kê',
];

const ACADEMIC_TEMPLATE_PATTERNS = [
  /^(?:abstract|introduction|methodology|literature review|results and discussion|conclusion|references)\b/i,
  /^(?:tóm tắt|lời cảm ơn|mục lục|danh mục bảng biểu|danh mục hình vẽ|kết luận và kiến nghị)\b/i,
  /\b(?:bộ giáo dục và đào tạo|trường đại học|luận văn thạc sĩ|khóa luận tốt nghiệp|cộng hòa xã hội chủ nghĩa việt nam)\b/i,
];

const DOMAIN_TERM_PHRASES = [
  'machine learning',
  'deep learning',
  'natural language processing',
  'large language models',
  'randomized controlled trial',
  'systematic literature review',
  'artificial intelligence',
  'convolutional neural network',
  'transformer architecture',
  'trí tuệ nhân tạo',
  'học máy',
  'học sâu',
  'xử lý ngôn ngữ tự nhiên',
  'mô hình ngôn ngữ lớn',
  'liêm chính học thuật',
  'phân tích hồi quy tuyến tính',
];

// Bilingual EN <-> VI academic concept dictionary for deterministic cross-language alignment (augmented by gemini-embedding-2 when available)
const BILINGUAL_CONCEPT_MAP: Array<[string, string]> = [
  ['academic integrity', 'liêm chính học thuật'],
  ['plagiarism', 'đạo văn'],
  ['artificial intelligence', 'trí tuệ nhân tạo'],
  ['machine learning', 'học máy'],
  ['deep learning', 'học sâu'],
  ['natural language processing', 'xử lý ngôn ngữ tự nhiên'],
  ['large language model', 'mô hình ngôn ngữ lớn'],
  ['climate change', 'biến đổi khí hậu'],
  ['renewable energy', 'năng lượng tái tạo'],
  ['sustainable development', 'phát triển bền vững'],
  ['higher education', 'giáo dục đại học'],
  ['methodology', 'phương pháp nghiên cứu'],
  ['literature review', 'tổng quan tài liệu'],
  ['empirical evidence', 'bằng chứng thực nghiệm'],
  ['statistical significance', 'ý nghĩa thống kê'],
  ['neural network', 'mạng nơ ron'],
  ['economic growth', 'tăng trưởng kinh tế'],
  ['public health', 'y tế công cộng'],
  ['data privacy', 'quyền riêng tư dữ liệu'],
  ['citation', 'trích dẫn'],
  ['reference', 'tài liệu tham khảo'],
  ['paraphrasing', 'diễn đạt lại'],
  ['semantic similarity', 'tương đồng ngữ nghĩa'],
  ['evaluation', 'đánh giá'],
  ['experiment', 'thực nghiệm'],
  ['accuracy', 'độ chính xác'],
  ['false positive', 'dương tính giả'],
  ['university', 'đại học'],
  ['student', 'sinh viên'],
  ['researcher', 'nhà nghiên cứu'],
  ['algorithm', 'thuật toán'],
  ['carbon emissions', 'phát thải carbon'],
  ['greenhouse gas', 'khí nhà kính'],
  ['global warming', 'nóng lên toàn cầu'],
  ['healthcare', 'chăm sóc sức khỏe'],
  ['digital transformation', 'chuyển đổi số'],
  ['blockchain', 'chuỗi khối'],
  ['cybersecurity', 'an ninh mạng'],
  ['financial', 'tài chính'],
  ['supply chain', 'chuỗi cung ứng'],
];

// --- 1. Rolling Hash (Rabin-Karp) & Winnowing Fingerprinting ---
const RK_BASE = 257;
const RK_MOD = 1_000_000_007;

export function rabinKarpHashes(tokens: string[], k: number): number[] {
  if (tokens.length < k || k <= 0) return [];
  const hashes: number[] = [];
  for (let i = 0; i <= tokens.length - k; i++) {
    const shingle = tokens.slice(i, i + k).join(' ');
    let h = 0;
    for (let c = 0; c < shingle.length; c++) {
      h = (h * RK_BASE + shingle.charCodeAt(c)) % RK_MOD;
    }
    hashes.push(h);
  }
  return hashes;
}

export function winnowFingerprints(hashes: number[], windowSize = 4): Set<number> {
  const fingerprints = new Set<number>();
  if (hashes.length === 0) return fingerprints;
  if (hashes.length <= windowSize) {
    fingerprints.add(Math.min(...hashes));
    return fingerprints;
  }
  for (let i = 0; i <= hashes.length - windowSize; i++) {
    let minHash = hashes[i];
    for (let j = 1; j < windowSize; j++) {
      if (hashes[i + j] < minHash) minHash = hashes[i + j];
    }
    fingerprints.add(minHash);
  }
  return fingerprints;
}

// --- 2. N-gram Shingling & Jaccard Similarity ---
export function buildNgrams(tokens: string[], n: number): Set<string> {
  const grams = new Set<string>();
  if (tokens.length < n) {
    if (tokens.length > 0) grams.add(tokens.join(' '));
    return grams;
  }
  for (let i = 0; i <= tokens.length - n; i++) {
    grams.add(tokens.slice(i, i + n).join(' '));
  }
  return grams;
}

export function jaccardSimilarity(setA: Set<string>, setB: Set<string>): number {
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  const [small, large] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const item of small) {
    if (large.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

// --- 3. MinHash Signature & LSH Banding ---
const MINHASH_NUM_PERM = 32;
const MINHASH_SEEDS = Array.from({ length: MINHASH_NUM_PERM }, (_, i) => ({
  a: (i * 2654435761 + 131) >>> 0,
  b: (i * 1597334677 + 97) >>> 0,
}));

function fnv1a32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function computeMinHashSignature(shingles: Set<string>): number[] {
  const sig = new Array<number>(MINHASH_NUM_PERM).fill(0xffffffff);
  for (const s of shingles) {
    const base = fnv1a32(s);
    for (let i = 0; i < MINHASH_NUM_PERM; i++) {
      const { a, b } = MINHASH_SEEDS[i];
      const val = (Math.imul(a, base) + b) >>> 0;
      if (val < sig[i]) sig[i] = val;
    }
  }
  return sig;
}

export function estimateMinHashSimilarity(sigA: number[], sigB: number[]): number {
  if (sigA.length !== sigB.length || sigA.length === 0) return 0;
  let eq = 0;
  for (let i = 0; i < sigA.length; i++) {
    if (sigA[i] === sigB[i]) eq++;
  }
  return eq / sigA.length;
}

export function computeLshBands(sig: number[], bands = 8): string[] {
  const rows = Math.floor(sig.length / bands);
  const keys: string[] = [];
  for (let b = 0; b < bands; b++) {
    keys.push(`b${b}:${sig.slice(b * rows, (b + 1) * rows).join('-')}`);
  }
  return keys;
}

// --- 4. Longest Common Subsequence (Token-Level LCS) ---
export function tokenLcsRatio(tokensA: string[], tokensB: string[]): number {
  const m = Math.min(tokensA.length, 160);
  const n = Math.min(tokensB.length, 160);
  if (m === 0 || n === 0) return 0;

  let prev = new Uint16Array(n + 1);
  let curr = new Uint16Array(n + 1);
  for (let i = 1; i <= m; i++) {
    const a = tokensA[i - 1];
    for (let j = 1; j <= n; j++) {
      if (a === tokensB[j - 1]) {
        curr[j] = prev[j - 1] + 1;
      } else {
        curr[j] = prev[j] >= curr[j - 1] ? prev[j] : curr[j - 1];
      }
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
    curr.fill(0);
  }
  return prev[n] / Math.max(m, n);
}

// --- 5. Normalized Levenshtein Edit Distance (Token-Level) ---
export function tokenEditSimilarity(tokensA: string[], tokensB: string[]): number {
  const m = Math.min(tokensA.length, 120);
  const n = Math.min(tokensB.length, 120);
  if (m === 0 || n === 0) return 0;

  let prev = new Uint16Array(n + 1);
  let curr = new Uint16Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = tokensA[i - 1] === tokensB[j - 1] ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      curr[j] = Math.min(del, ins, sub);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return 1 - prev[n] / Math.max(m, n);
}

// --- 6. Cosine Similarity (Embeddings or TF-IDF vectors) ---
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length || vecA.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

// --- 7. Cross-Language Lexical Concept Alignment ---
function extractCanonicalConcepts(normText: string): Set<string> {
  const concepts = new Set<string>();
  for (const [en, vi] of BILINGUAL_CONCEPT_MAP) {
    if (normText.includes(en) || normText.includes(vi)) {
      concepts.add(en);
    }
  }
  // Preserve numbers & years & proper acronyms as language-invariant anchors
  const anchors = normText.match(/\b(?:\d+(?:\.\d+)?%?|(?:19|20)\d{2})\b/g) ?? [];
  for (const a of anchors) concepts.add(`num:${a}`);
  return concepts;
}

export function computeCrossLanguageLexicalAlignment(textA: string, textB: string): number {
  const normA = normalizeTokenForMatching(textA);
  const normB = normalizeTokenForMatching(textB);
  const cA = extractCanonicalConcepts(normA);
  const cB = extractCanonicalConcepts(normB);
  if (cA.size < 2 || cB.size < 2) return 0;
  return jaccardSimilarity(cA, cB);
}

// --- 8. Non-Overlapping Union Interval Coverage (Prevents Double Counting!) ---
export function computeNonOverlappingMatchedWordCount(
  rawText: string,
  spans: Array<{ start: number; end: number }>
): number {
  if (spans.length === 0) return 0;
  const sorted = [...spans]
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (sorted.length === 0) return 0;

  const merged: Array<{ start: number; end: number }> = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }

  let totalWords = 0;
  for (const span of merged) {
    const slice = rawText.slice(span.start, span.end);
    totalWords += tokenizeWordsWithOffsets(slice).length;
  }
  return totalWords;
}

// --- 9. Apply Exclusion Rules Dynamically ---
export function evaluateExclusionsForMatch(
  match: PlagiarismMatch,
  doc: StructuredDocument,
  exclusions: ExclusionOptions
): { isExcluded: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const normText = normalizeTokenForMatching(match.matchedUserText);

  if (exclusions.excludedSourceIds.includes(match.sourceId)) {
    reasons.push('Excluded by user source filter');
  }

  const refSection = doc.sections.find((s) => s.isReferencesSection);
  if (exclusions.excludeReferences && refSection && match.start >= refSection.start && match.end <= refSection.end) {
    reasons.push('Located in Bibliography / References section');
  }

  if (
    exclusions.excludeDirectQuotes &&
    (match.citationStatus === 'Direct Quote' ||
      doc.directQuotes.some((q) => {
        const overlap = Math.min(match.end, q.end) - Math.max(match.start, q.start);
        return overlap > 0 && overlap / Math.max(1, match.end - match.start) >= 0.5;
      }))
  ) {
    reasons.push('Valid direct quotation');
  }

  if (exclusions.excludeInTextCitations && match.citationStatus === 'Cited') {
    reasons.push('Contains in-text citation');
  }

  if (exclusions.excludeShortMatchesWords > 0 && match.matchedWordCount < exclusions.excludeShortMatchesWords) {
    reasons.push(`Shorter than ${exclusions.excludeShortMatchesWords}-word threshold (${match.matchedWordCount} words)`);
  }

  if (exclusions.excludeCommonPhrases) {
    const wordList = normText.split(' ').filter(Boolean);
    const commonHit = COMMON_ACADEMIC_PHRASES.some((p) => normText.includes(p));
    if (commonHit && wordList.length <= 12) {
      reasons.push('Common academic boilerplate phrase');
    }
  }

  if (exclusions.excludeAcademicTemplates && ACADEMIC_TEMPLATE_PATTERNS.some((rx) => rx.test(match.matchedUserText.trim()))) {
    reasons.push('Standard academic template / heading');
  }

  if (exclusions.excludeDomainTerminology) {
    const termHits = DOMAIN_TERM_PHRASES.filter((t) => normText.includes(t)).length;
    if (termHits >= 2 && match.matchedWordCount <= 16 && match.similarityType !== 'exact') {
      reasons.push('Dense domain terminology overlap');
    }
  }

  return { isExcluded: reasons.length > 0, reasons };
}

export function recalculateSimilarityScores(
  rawText: string,
  doc: StructuredDocument,
  matches: PlagiarismMatch[],
  exclusions: ExclusionOptions
): {
  overallSimilarityScore: number;
  adjustedSimilarityScore: number;
  exactMatchScore: number;
  paraphrasedSimilarityScore: number;
  semanticSimilarityScore: number;
  crossLanguageSimilarityScore: number;
  selfPlagiarismScore: number;
  uniqueMatchedWordCount: number;
  adjustedMatchedWordCount: number;
  updatedMatches: PlagiarismMatch[];
} {
  const updatedMatches = matches.map((m) => {
    const { isExcluded, reasons } = evaluateExclusionsForMatch(m, doc, exclusions);
    return { ...m, isExcluded, excludedByRules: reasons };
  });

  const denom = Math.max(1, doc.eligibleWordCount || doc.wordCount);
  const allSpans = updatedMatches.map((m) => ({ start: m.start, end: m.end }));
  const activeMatches = updatedMatches.filter((m) => !m.isExcluded);
  const activeSpans = activeMatches.map((m) => ({ start: m.start, end: m.end }));

  const uniqueMatchedWordCount = Math.min(denom, computeNonOverlappingMatchedWordCount(rawText, allSpans));
  const adjustedMatchedWordCount = Math.min(denom, computeNonOverlappingMatchedWordCount(rawText, activeSpans));

  const pctByType = (types: SimilarityType[]) => {
    const spans = activeMatches.filter((m) => types.includes(m.similarityType)).map((m) => ({ start: m.start, end: m.end }));
    const words = Math.min(denom, computeNonOverlappingMatchedWordCount(rawText, spans));
    return Number(((words / denom) * 100).toFixed(1));
  };

  return {
    overallSimilarityScore: Number(((uniqueMatchedWordCount / denom) * 100).toFixed(1)),
    adjustedSimilarityScore: Number(((adjustedMatchedWordCount / denom) * 100).toFixed(1)),
    exactMatchScore: pctByType(['exact', 'partial']),
    paraphrasedSimilarityScore: pctByType(['paraphrased']),
    semanticSimilarityScore: pctByType(['semantic']),
    crossLanguageSimilarityScore: pctByType(['cross_language']),
    selfPlagiarismScore: pctByType(['self_plagiarism']),
    uniqueMatchedWordCount,
    adjustedMatchedWordCount,
    updatedMatches,
  };
}

// --- 10. Core Sentence-vs-Source Multi-Algorithm Matcher ---
export interface CandidateSourceDoc {
  id: string;
  title: string;
  author: string;
  year: string;
  url?: string;
  doi?: string;
  text: string;
  provider: SourceProviderId;
  scopeChecked: PlagiarismMatch['scopeChecked'];
  isSelfWork?: boolean;
}

function splitSourcePassages(text: string): string[] {
  const raw = text
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);
  return raw.length > 0 ? raw : text.trim() ? [text.trim()] : [];
}

export function compareDocumentAgainstSources(
  rawText: string,
  doc: StructuredDocument,
  sources: CandidateSourceDoc[],
  exclusions: ExclusionOptions,
  optionalEmbeddings?: Map<string, number[]> // key: sentence text or source passage text
): PlagiarismReport {
  const matches: PlagiarismMatch[] = [];
  let matchCounter = 0;

  // Pre-index source passages
  const indexedSources = sources
    .filter((s) => s.text && s.text.trim().length >= 20)
    .map((src) => {
      const passages = splitSourcePassages(src.text).map((pText) => {
        const tokens = tokenizeWordsWithOffsets(pText).map((t) => t.norm);
        const triGrams = buildNgrams(tokens, 3);
        const biGrams = buildNgrams(tokens, 2);
        const uniSet = new Set(tokens.filter((w) => w.length > 2));
        const rkHashes = rabinKarpHashes(tokens, 4);
        const fingerprints = winnowFingerprints(rkHashes, 3);
        const minHash = computeMinHashSignature(triGrams);
        const lshBands = new Set(computeLshBands(minHash, 8));
        return {
          text: pText,
          norm: normalizeTokenForMatching(pText),
          tokens,
          triGrams,
          biGrams,
          uniSet,
          fingerprints,
          minHash,
          lshBands,
          embedding: optionalEmbeddings?.get(pText),
        };
      });
      return { src, passages };
    });

  for (const sent of doc.sentences) {
    if (sent.wordCount < 5 || sent.isFormulaOrTable) continue;
    const sentTokens = tokenizeWordsWithOffsets(sent.text).map((t) => t.norm);
    const sentNorm = normalizeTokenForMatching(sent.text);
    const sentTri = buildNgrams(sentTokens, 3);
    const sentBi = buildNgrams(sentTokens, 2);
    const sentUni = new Set(sentTokens.filter((w) => w.length > 2));
    const sentRK = rabinKarpHashes(sentTokens, 4);
    const sentFP = winnowFingerprints(sentRK, 3);
    const sentMinHash = computeMinHashSignature(sentTri);
    const sentLsh = computeLshBands(sentMinHash, 8);
    const sentEmb = optionalEmbeddings?.get(sent.text);

    for (const { src, passages } of indexedSources) {
      let bestCandidate: {
        passageText: string;
        score: number;
        confidence: number;
        type: SimilarityType;
        algorithms: string[];
        explanation: string;
        needsReview: boolean;
      } | null = null;

      for (const p of passages) {
        if (p.tokens.length < 5) continue;
        const algorithms: string[] = [];

        // 1. Exact substring containment
        const exactContainment =
          sentNorm.length >= 28 && (p.norm.includes(sentNorm) || sentNorm.includes(p.norm));

        // 2. Rabin-Karp fingerprint overlap
        let fpOverlap = 0;
        if (sentFP.size > 0 && p.fingerprints.size > 0) {
          let hits = 0;
          for (const h of sentFP) if (p.fingerprints.has(h)) hits++;
          fpOverlap = hits / Math.min(sentFP.size, p.fingerprints.size);
        }

        // 3. LSH + MinHash + Jaccard n-grams
        const lshHit = sentLsh.some((b) => p.lshBands.has(b));
        const minHashEst = estimateMinHashSimilarity(sentMinHash, p.minHash);
        const triJaccard = jaccardSimilarity(sentTri, p.triGrams);
        const biJaccard = jaccardSimilarity(sentBi, p.biGrams);
        const uniJaccard = jaccardSimilarity(sentUni, p.uniSet);

        // 4. LCS & Edit Distance (computed when lexical signal warrants deeper alignment)
        let lcs = 0;
        let editSim = 0;
        if (exactContainment || fpOverlap >= 0.15 || biJaccard >= 0.14 || uniJaccard >= 0.34 || lshHit) {
          lcs = tokenLcsRatio(sentTokens, p.tokens);
          editSim = tokenEditSimilarity(sentTokens, p.tokens);
        }

        // 5. Semantic Embedding Cosine (when available)
        const embCosine = sentEmb && p.embedding ? cosineSimilarity(sentEmb, p.embedding) : 0;

        // 6. Cross-language alignment (EN <-> VI)
        const crossLangLex = computeCrossLanguageLexicalAlignment(sent.text, p.text);

        // Determine classification & confidence without conflating mere topic similarity with plagiarism
        let type: SimilarityType | null = null;
        let score = 0;
        let confidence = 0;
        let explanation = '';
        let needsReview = false;

        if (exactContainment || (lcs >= 0.82 && triJaccard >= 0.65) || (fpOverlap >= 0.72 && lcs >= 0.75)) {
          type = src.isSelfWork ? 'self_plagiarism' : 'exact';
          score = Math.round(Math.min(100, Math.max(lcs, triJaccard, exactContainment ? 0.96 : 0) * 100));
          confidence = Math.round(Math.min(98, 80 + score * 0.18));
          algorithms.push('Exact Matching', 'Rabin-Karp Winnowing', 'Token LCS', '3-gram Jaccard');
          explanation = `Direct verbatim overlap verified across ${sent.wordCount} tokens (LCS ${(lcs * 100).toFixed(0)}%, 3-gram Jaccard ${(triJaccard * 100).toFixed(0)}%).`;
        } else if (lcs >= 0.56 || (triJaccard >= 0.32 && editSim >= 0.48) || (fpOverlap >= 0.35 && biJaccard >= 0.32)) {
          type = src.isSelfWork ? 'self_plagiarism' : 'partial';
          score = Math.round(Math.min(94, (lcs * 0.45 + editSim * 0.3 + biJaccard * 0.25) * 100));
          confidence = Math.round(Math.min(92, 68 + score * 0.24));
          algorithms.push('Shingling', 'MinHash/LSH', 'Token LCS', 'Levenshtein Edit Distance');
          explanation = `Substantial partial copy or clause reordering detected (LCS ${(lcs * 100).toFixed(0)}%, Edit Similarity ${(editSim * 100).toFixed(0)}%, MinHash ${(minHashEst * 100).toFixed(0)}%).`;
        } else if (
          (uniJaccard >= 0.42 && biJaccard >= 0.14) ||
          (uniJaccard >= 0.48 && lcs >= 0.36) ||
          (embCosine >= 0.84 && uniJaccard >= 0.28)
        ) {
          type = src.isSelfWork ? 'self_plagiarism' : 'paraphrased';
          score = Math.round(
            Math.min(89, Math.max(uniJaccard * 0.5 + lcs * 0.35 + biJaccard * 0.15, embCosine * 0.85) * 100)
          );
          confidence = Math.round(Math.min(86, 56 + score * 0.3));
          algorithms.push('Lexical Overlap', '2-gram Shingling', 'Token Alignment');
          if (embCosine >= 0.84) algorithms.push('Semantic Embedding Cosine');
          explanation = `Paraphrasing / synonym substitution or structural rewording signal (Lexical Jaccard ${(uniJaccard * 100).toFixed(0)}%, LCS ${(lcs * 100).toFixed(0)}%). Requires human verification.`;
          needsReview = true;
        } else if (crossLangLex >= 0.42 || (embCosine >= 0.83 && uniJaccard < 0.15)) {
          type = 'cross_language';
          score = Math.round(Math.min(88, Math.max(crossLangLex * 95, embCosine * 92)));
          confidence = embCosine >= 0.83 ? Math.round(Math.min(84, embCosine * 88)) : Math.round(Math.min(76, 52 + crossLangLex * 35));
          if (crossLangLex >= 0.42) algorithms.push('Bilingual Concept Alignment (EN↔VI)');
          if (embCosine >= 0.83) algorithms.push('Multilingual Embedding Cosine (gemini-embedding-2)');
          explanation = `Cross-language semantic alignment detected between source and document (Alignment score ${score}%). Verify translation provenance and attribution.`;
          needsReview = true;
        } else if (embCosine >= 0.86) {
          // Strict rule: high semantic cosine alone does NOT conclude plagiarism — marked semantic & needsReview!
          type = 'semantic';
          score = Math.round(embCosine * 100);
          confidence = Math.round(Math.min(75, embCosine * 78));
          algorithms.push('Semantic Embedding Cosine (gemini-embedding-2)');
          explanation = `High conceptual/semantic similarity (${score}%) without verbatim lexical copying. Shared domain topic alone does not establish plagiarism—manual review required.`;
          needsReview = true;
        }

        if (type && (!bestCandidate || score > bestCandidate.score)) {
          bestCandidate = {
            passageText: p.text,
            score,
            confidence,
            type,
            algorithms,
            explanation,
            needsReview,
          };
        }
      }

      if (bestCandidate) {
        const citationStatus: PlagiarismMatch['citationStatus'] = sent.isInReferences
          ? 'In References'
          : sent.isDirectQuote
          ? 'Direct Quote'
          : sent.hasInTextCitation
          ? 'Cited'
          : 'Uncited';

        matches.push({
          id: `pm_${++matchCounter}`,
          sourceId: src.id,
          sourceTitle: src.title,
          sourceAuthor: src.author,
          sourceYear: src.year,
          sourceUrl: src.url,
          sourceDoi: src.doi,
          sourceProvider: src.provider,
          scopeChecked: src.scopeChecked,
          similarityType: bestCandidate.type,
          similarityScore: bestCandidate.score,
          confidence: bestCandidate.confidence,
          start: sent.start,
          end: sent.end,
          matchedUserText: sent.text,
          matchedSourceText: bestCandidate.passageText,
          matchedWordCount: sent.wordCount,
          citationStatus,
          explanation: bestCandidate.explanation,
          algorithmsTriggered: bestCandidate.algorithms,
          excludedByRules: [],
          isExcluded: false,
          needsReview: bestCandidate.needsReview,
        });
      }
    }
  }

  const scores = recalculateSimilarityScores(rawText, doc, matches, exclusions);

  return {
    overallSimilarityScore: scores.overallSimilarityScore,
    adjustedSimilarityScore: scores.adjustedSimilarityScore,
    exactMatchScore: scores.exactMatchScore,
    paraphrasedSimilarityScore: scores.paraphrasedSimilarityScore,
    semanticSimilarityScore: scores.semanticSimilarityScore,
    crossLanguageSimilarityScore: scores.crossLanguageSimilarityScore,
    selfPlagiarismScore: scores.selfPlagiarismScore,
    uniqueMatchedWordCount: scores.uniqueMatchedWordCount,
    adjustedMatchedWordCount: scores.adjustedMatchedWordCount,
    eligibleWordCount: doc.eligibleWordCount || doc.wordCount,
    matches: scores.updatedMatches,
    sourcesConsulted: [],
    disclaimer:
      'Similarity percentage measures verified textual/semantic overlap within the consulted scope only—it is NOT an automated verdict of plagiarism. Proprietary databases (Turnitin, iThenticate, Scopus, Web of Science, paywalled full-texts) are not accessed unless explicitly uploaded.',
  };
}

export function normalizeReferenceInputsToCandidates(refs: ReferenceDocumentInput[] = []): CandidateSourceDoc[] {
  return refs
    .filter((r) => r.text && r.text.trim().length > 0)
    .map((r, idx) => ({
      id: r.id || `user_ref_${idx + 1}`,
      title: r.title || `Uploaded Reference #${idx + 1}`,
      author: r.author || 'User-provided document',
      year: r.year || 'N/A',
      url: r.url,
      doi: r.doi,
      text: r.text,
      provider: 'user_corpus' as const,
      scopeChecked: 'Full Text (User Corpus)' as const,
      isSelfWork: Boolean(r.isSelfWork),
    }));
}
