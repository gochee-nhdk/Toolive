import { tokenizeWordsWithOffsets } from './documentProcessor';

/**
 * Pure Zero-Cost Hybrid Retrieval, Near-Duplicate Fingerprinting (SimHash),
 * Local Sequence Alignment (Smith-Waterman), Okapi BM25, Local Multilingual
 * Subspace Vectorizer, and Reciprocal Rank Fusion (RRF).
 * Runs identically in Node.js and Browser (offline-capable, 0 external API cost).
 */

function fnv1a32(str: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// --- 1. 64-Bit SimHash (Dual 32-bit lanes, browser & Node compatible without BigInt overhead) ---
export interface SimHash64 {
  hi: number;
  lo: number;
}

export function computeSimHash(tokens: string[]): SimHash64 {
  if (tokens.length === 0) return { hi: 0, lo: 0 };
  const weights = new Int32Array(64);
  const features: string[] = [];

  // Use weighted unigrams + bigrams for robust near-duplicate fingerprinting
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].length >= 2) features.push(tokens[i]);
    if (i < tokens.length - 1) features.push(`${tokens[i]}_${tokens[i + 1]}`);
  }

  for (const feat of features) {
    const hHi = fnv1a32(feat, 0x811c9dc5);
    const hLo = fnv1a32(feat, 0x9e3779b9);
    for (let b = 0; b < 32; b++) {
      weights[b] += ((hHi >>> b) & 1) === 1 ? 1 : -1;
      weights[32 + b] += ((hLo >>> b) & 1) === 1 ? 1 : -1;
    }
  }

  let hi = 0;
  let lo = 0;
  for (let b = 0; b < 32; b++) {
    if (weights[b] > 0) hi |= 1 << b;
    if (weights[32 + b] > 0) lo |= 1 << b;
  }
  return { hi: hi >>> 0, lo: lo >>> 0 };
}

function popcount32(x: number): number {
  let n = x >>> 0;
  n = n - ((n >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function simHashHammingDistance(a: SimHash64, b: SimHash64): number {
  return popcount32(a.hi ^ b.hi) + popcount32(a.lo ^ b.lo);
}

export function simHashSimilarity(a: SimHash64, b: SimHash64): number {
  if ((a.hi === 0 && a.lo === 0) || (b.hi === 0 && b.lo === 0)) return 0;
  const dist = simHashHammingDistance(a, b);
  return Number((1 - dist / 64).toFixed(4));
}

// --- 2. Smith-Waterman Local Sequence Alignment (Detects embedded copied spans / patchwriting) ---
export interface SmithWatermanResult {
  rawScore: number;
  normalizedScore: number; // 0..1 relative to shorter sequence maximum possible score
  alignedSpanLength: number;
  bestEndA: number;
  bestEndB: number;
}

export function smithWatermanTokenAlignment(
  tokensA: string[],
  tokensB: string[],
  matchScore = 2,
  mismatchPenalty = -1,
  gapPenalty = -1
): SmithWatermanResult {
  const m = Math.min(tokensA.length, 140);
  const n = Math.min(tokensB.length, 140);
  if (m === 0 || n === 0) {
    return { rawScore: 0, normalizedScore: 0, alignedSpanLength: 0, bestEndA: 0, bestEndB: 0 };
  }

  let prev = new Int16Array(n + 1);
  let curr = new Int16Array(n + 1);
  let maxScore = 0;
  let bestEndA = 0;
  let bestEndB = 0;

  for (let i = 1; i <= m; i++) {
    const a = tokensA[i - 1];
    curr[0] = 0;
    for (let j = 1; j <= n; j++) {
      const diag = prev[j - 1] + (a === tokensB[j - 1] ? matchScore : mismatchPenalty);
      const up = prev[j] + gapPenalty;
      const left = curr[j - 1] + gapPenalty;
      const val = Math.max(0, diag, up, left);
      curr[j] = val;
      if (val > maxScore) {
        maxScore = val;
        bestEndA = i;
        bestEndB = j;
      }
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
    curr.fill(0);
  }

  const maxPossible = Math.min(m, n) * matchScore;
  const normalizedScore = maxPossible > 0 ? Math.min(1, maxScore / maxPossible) : 0;
  const alignedSpanLength = Math.round(maxScore / matchScore);

  return {
    rawScore: maxScore,
    normalizedScore: Number(normalizedScore.toFixed(4)),
    alignedSpanLength,
    bestEndA,
    bestEndB,
  };
}

// --- 3. Local Zero-Cost Multilingual Semantic Vectorizer (Hashed Char-3gram + Word + Bilingual Subspace) ---
const VECTOR_DIM = 256;

export function computeLocalSemanticVector(
  text: string,
  canonicalConcepts: string[] = []
): Float32Array {
  const vec = new Float32Array(VECTOR_DIM);
  const tokens = tokenizeWordsWithOffsets(text).map((t) => t.norm);
  if (tokens.length === 0) return vec;

  const addFeature = (feat: string, weight: number) => {
    const h = fnv1a32(feat, 0x811c9dc5);
    const idx = h % VECTOR_DIM;
    const sign = ((h >>> 31) & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  // Word unigrams (captures exact & morphological Vietnamese/English terms)
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    if (w.length <= 1) continue;
    addFeature(`w:${w}`, 1.4);
    if (i < tokens.length - 1) {
      addFeature(`b:${w}_${tokens[i + 1]}`, 1.1);
    }
    // Character 3-grams (robust to spelling inflection, compound splits & partial edits)
    if (w.length >= 4) {
      for (let c = 0; c <= w.length - 3; c++) {
        addFeature(`c:${w.slice(c, c + 3)}`, 0.35);
      }
    }
  }

  // Canonical EN<->VI bilingual concepts (enables cross-language dense alignment at $0!)
  for (const concept of canonicalConcepts) {
    addFeature(`k:${concept}`, 2.6);
  }

  // L2 normalize
  let normSq = 0;
  for (let i = 0; i < VECTOR_DIM; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < VECTOR_DIM; i++) vec[i] /= norm;
  }
  return vec;
}

export function localSemanticCosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return Number(Math.max(0, Math.min(1, dot)).toFixed(4));
}

// --- 4. Okapi BM25 Sparse Retrieval Index ---
export interface BM25DocumentEntry {
  id: string;
  tokens: string[];
  termFreq: Map<string, number>;
  length: number;
}

export class BM25Index {
  private readonly docs: BM25DocumentEntry[] = [];
  private readonly docFreq = new Map<string, number>();
  private avgDocLen = 0;
  private readonly k1: number;
  private readonly b: number;

  constructor(k1 = 1.5, b = 0.75) {
    this.k1 = k1;
    this.b = b;
  }

  public addDocument(id: string, tokens: string[]): void {
    const termFreq = new Map<string, number>();
    for (const t of tokens) {
      if (t.length <= 1) continue;
      termFreq.set(t, (termFreq.get(t) ?? 0) + 1);
    }
    for (const term of termFreq.keys()) {
      this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
    }
    this.docs.push({ id, tokens, termFreq, length: tokens.length });
    const totalLen = this.docs.reduce((acc, d) => acc + d.length, 0);
    this.avgDocLen = totalLen / Math.max(1, this.docs.length);
  }

  public scoreQuery(queryTokens: string[]): Map<string, number> {
    const scores = new Map<string, number>();
    const N = this.docs.length;
    if (N === 0 || queryTokens.length === 0) return scores;

    const uniqueQuery = Array.from(new Set(queryTokens.filter((t) => t.length > 1)));
    const avgdl = Math.max(1, this.avgDocLen);

    for (const doc of this.docs) {
      let score = 0;
      for (const term of uniqueQuery) {
        const tf = doc.termFreq.get(term) ?? 0;
        if (tf === 0) continue;
        const df = this.docFreq.get(term) ?? 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        const denom = tf + this.k1 * (1 - this.b + this.b * (doc.length / avgdl));
        score += idf * ((tf * (this.k1 + 1)) / denom);
      }
      if (score > 0) {
        scores.set(doc.id, Number(score.toFixed(4)));
      }
    }
    return scores;
  }

  public searchTopK(queryTokens: string[], topK = 10): Array<{ id: string; score: number }> {
    const map = this.scoreQuery(queryTokens);
    return Array.from(map.entries())
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}

// --- 5. Reciprocal Rank Fusion (RRF) for Hybrid Sparse + Dense + Fingerprint Reranking ---
export function reciprocalRankFusion(
  rankedLists: Array<Array<{ id: string; score: number }>>,
  k = 60
): Array<{ id: string; rrfScore: number }> {
  const fused = new Map<string, number>();
  for (const list of rankedLists) {
    list.forEach((item, idx) => {
      if (item.score <= 0) return;
      const contrib = 1 / (k + idx + 1);
      fused.set(item.id, (fused.get(item.id) ?? 0) + contrib);
    });
  }
  return Array.from(fused.entries())
    .map(([id, rrfScore]) => ({ id, rrfScore: Number(rrfScore.toFixed(5)) }))
    .sort((a, b) => b.rrfScore - a.rrfScore);
}
