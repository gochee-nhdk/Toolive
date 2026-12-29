import {
  CrossLanguageConceptPair,
  ExclusionOptions,
  PlagiarismMatch,
  PlagiarismMatchAlgorithmMetrics,
  PlagiarismReport,
  ReferenceDocumentInput,
  SimilarityType,
  SourceProviderId,
  StructuredDocument,
} from '../types/integrity';
import { detectLanguage, normalizeTokenForMatching, tokenizeWordsWithOffsets } from './documentProcessor';
import {
  BM25Index,
  computeLocalSemanticVector,
  computeSimHash,
  localSemanticCosine,
  reciprocalRankFusion,
  simHashSimilarity,
  smithWatermanTokenAlignment,
} from './hybridRetrievalEngine';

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

// Expanded 130+ Bilingual EN <-> VI academic concept dictionary covering STEM, Economics, Medicine, Law, Education, and Research Methodology
// Augmented by gemini-embedding-2 multilingual embeddings when External API Consent is enabled.
const BILINGUAL_CONCEPT_MAP: Array<[string, string[]]> = [
  // Academic Integrity & Research Methodology
  ['academic integrity', ['liêm chính học thuật', 'trung thực học thuật']],
  ['plagiarism', ['đạo văn', 'sao chép trái phép']],
  ['self plagiarism', ['tự đạo văn', 'tái sử dụng văn bản']],
  ['paraphrasing', ['diễn đạt lại', 'viết lại theo cách khác']],
  ['semantic similarity', ['tương đồng ngữ nghĩa', 'tương tự ngữ nghĩa']],
  ['citation', ['trích dẫn', 'dẫn nguồn']],
  ['reference', ['tài liệu tham khảo', 'nguồn tham khảo']],
  ['methodology', ['phương pháp nghiên cứu', 'phương pháp luận']],
  ['literature review', ['tổng quan tài liệu', 'tổng quan nghiên cứu']],
  ['systematic review', ['tổng quan hệ thống', 'đánh giá hệ thống']],
  ['meta analysis', ['phân tích tổng hợp', 'phân tích gộp']],
  ['bibliometric', ['trắc lượng thư mục', 'phân tích thư mục']],
  ['quantitative research', ['nghiên cứu định lượng', 'phương pháp định lượng']],
  ['qualitative research', ['nghiên cứu định tính', 'phương pháp định tính']],
  ['mixed methods', ['phương pháp hỗn hợp', 'nghiên cứu kết hợp']],
  ['research hypothesis', ['giả thuyết nghiên cứu', 'giả thuyết khoa học']],
  ['research question', ['câu hỏi nghiên cứu']],
  ['theoretical framework', ['khung lý thuyết', 'cơ sở lý thuyết']],
  ['conceptual model', ['mô hình khái niệm', 'mô hình nghiên cứu']],
  ['case study', ['nghiên cứu tình huống', 'nghiên cứu điển hình']],
  ['longitudinal study', ['nghiên cứu theo chiều dọc', 'nghiên cứu dài hạn']],
  ['cross sectional', ['nghiên cứu cắt ngang', 'khảo sát cắt ngang']],
  ['empirical evidence', ['bằng chứng thực nghiệm', 'dữ liệu thực nghiệm']],
  ['experimental results', ['kết quả thực nghiệm', 'kết quả thí nghiệm']],
  ['sample size', ['kích thước mẫu', 'cỡ mẫu']],
  ['questionnaire', ['bảng câu hỏi', 'phiếu khảo sát']],
  ['survey', ['khảo sát', 'điều tra xã hội học']],
  ['interview', ['phỏng vấn sâu', 'phỏng vấn bán cấu trúc']],
  ['peer review', ['phản biện khoa học', 'bình duyệt']],
  ['thesis', ['luận văn', 'khóa luận']],
  ['dissertation', ['luận án tiến sĩ', 'luận án']],
  ['ethics', ['đạo đức nghiên cứu', 'đạo đức học thuật']],
  ['limitation', ['hạn chế nghiên cứu', 'giới hạn của nghiên cứu']],
  ['recommendation', ['kiến nghị', 'hàm ý chính sách', 'khuyến nghị']],
  // Statistics, Econometrics & Data Analysis
  ['statistical significance', ['ý nghĩa thống kê', 'có ý nghĩa thống kê']],
  ['regression model', ['mô hình hồi quy', 'phân tích hồi quy']],
  ['linear regression', ['hồi quy tuyến tính']],
  ['logistic regression', ['hồi quy logistic']],
  ['correlation', ['tương quan', 'hệ số tương quan']],
  ['causality', ['quan hệ nhân quả', 'tác động nhân quả']],
  ['variance', ['phương sai', 'phân tích phương sai']],
  ['standard deviation', ['độ lệch chuẩn']],
  ['standard error', ['sai số chuẩn']],
  ['confidence interval', ['khoảng tin cậy']],
  ['reliability', ['độ tin cậy']],
  ['validity', ['độ giá trị', 'tính hiệu lực']],
  ['cronbach', ['hệ số cronbach', 'cronbach alpha']],
  ['structural equation', ['mô hình cấu trúc tuyến tính', 'mô hình sem']],
  ['factor analysis', ['phân tích nhân tố']],
  ['descriptive statistics', ['thống kê mô tả']],
  ['hypothesis testing', ['kiểm định giả thuyết']],
  ['data collection', ['thu thập dữ liệu']],
  ['data analysis', ['phân tích dữ liệu']],
  ['variable', ['biến độc lập', 'biến phụ thuộc', 'biến trung gian']],
  ['dataset', ['tập dữ liệu', 'bộ dữ liệu']],
  ['benchmark', ['chuẩn đánh giá', 'bộ kiểm định']],
  // AI, Computer Science & Engineering
  ['artificial intelligence', ['trí tuệ nhân tạo']],
  ['machine learning', ['học máy']],
  ['deep learning', ['học sâu']],
  ['natural language processing', ['xử lý ngôn ngữ tự nhiên']],
  ['large language model', ['mô hình ngôn ngữ lớn']],
  ['neural network', ['mạng nơ ron', 'mạng thần kinh nhân tạo']],
  ['transformer', ['kiến trúc transformer', 'mô hình transformer']],
  ['computer vision', ['thị giác máy tính']],
  ['algorithm', ['thuật toán', 'giải thuật']],
  ['optimization', ['tối ưu hóa']],
  ['classification', ['phân loại', 'bài toán phân loại']],
  ['clustering', ['phân cụm']],
  ['prediction', ['dự báo', 'dự đoán']],
  ['accuracy', ['độ chính xác']],
  ['precision', ['độ chuẩn xác']],
  ['recall', ['độ nhạy', 'độ bao phủ']],
  ['false positive', ['dương tính giả', 'cảnh báo giả']],
  ['false negative', ['âm tính giả', 'bỏ sót']],
  ['overfitting', ['quá khớp']],
  ['big data', ['dữ liệu lớn']],
  ['cloud computing', ['điện toán đám mây']],
  ['internet of things', ['internet vạn vật']],
  ['blockchain', ['chuỗi khối']],
  ['cybersecurity', ['an ninh mạng', 'bảo mật thông tin']],
  ['data privacy', ['quyền riêng tư dữ liệu', 'bảo vệ dữ liệu cá nhân']],
  ['digital transformation', ['chuyển đổi số']],
  ['automation', ['tự động hóa']],
  ['simulation', ['mô phỏng']],
  ['architecture', ['kiến trúc hệ thống']],
  // Economics, Finance, Business & Management
  ['economic growth', ['tăng trưởng kinh tế']],
  ['sustainable development', ['phát triển bền vững']],
  ['financial market', ['thị trường tài chính']],
  ['corporate governance', ['quản trị doanh nghiệp']],
  ['supply chain', ['chuỗi cung ứng']],
  ['inflation', ['lạm phát']],
  ['monetary policy', ['chính sách tiền tệ']],
  ['fiscal policy', ['chính sách tài khóa']],
  ['foreign direct investment', ['đầu tư trực tiếp nước ngoài']],
  ['gross domestic product', ['tổng sản phẩm quốc nội']],
  ['small and medium enterprise', ['doanh nghiệp nhỏ và vừa']],
  ['competitive advantage', ['lợi thế cạnh tranh']],
  ['customer satisfaction', ['sự hài lòng của khách hàng']],
  ['consumer behavior', ['hành vi người tiêu dùng']],
  ['human resource', ['nguồn nhân lực', 'quản trị nhân lực']],
  ['innovation', ['đổi mới sáng tạo']],
  ['risk management', ['quản trị rủi ro', 'quản lý rủi ro']],
  ['financial', ['tài chính', 'hiệu quả tài chính']],
  ['productivity', ['năng suất lao động', 'năng suất']],
  ['e commerce', ['thương mại điện tử']],
  // Climate, Energy & Environment
  ['climate change', ['biến đổi khí hậu']],
  ['renewable energy', ['năng lượng tái tạo']],
  ['carbon emissions', ['phát thải carbon', 'khí thải carbon']],
  ['greenhouse gas', ['khí nhà kính']],
  ['global warming', ['nóng lên toàn cầu', 'ấm lên toàn cầu']],
  ['circular economy', ['kinh tế tuần hoàn']],
  ['environmental impact', ['tác động môi trường']],
  ['biodiversity', ['đa dạng sinh học']],
  ['urbanization', ['đô thị hóa']],
  ['water resources', ['tài nguyên nước']],
  ['solar energy', ['năng lượng mặt trời']],
  ['energy efficiency', ['hiệu quả năng lượng', 'tiết kiệm năng lượng']],
  // Healthcare, Medicine & Life Sciences
  ['public health', ['y tế công cộng', 'sức khỏe cộng đồng']],
  ['healthcare', ['chăm sóc sức khỏe', 'hệ thống y tế']],
  ['clinical trial', ['thử nghiệm lâm sàng']],
  ['diagnosis', ['chẩn đoán']],
  ['treatment', ['điều trị', 'phác đồ điều trị']],
  ['mental health', ['sức khỏe tâm thần']],
  ['epidemiology', ['dịch tễ học']],
  ['quality of life', ['chất lượng cuộc sống']],
  ['patient', ['bệnh nhân', 'người bệnh']],
  // Education, Law & Public Policy
  ['higher education', ['giáo dục đại học']],
  ['curriculum', ['chương trình đào tạo']],
  ['teaching quality', ['chất lượng giảng dạy']],
  ['learning outcomes', ['chuẩn đầu ra', 'kết quả học tập']],
  ['public policy', ['chính sách công']],
  ['legal framework', ['khung pháp lý', 'hành lang pháp lý']],
  ['intellectual property', ['sở hữu trí tuệ']],
  ['social media', ['mạng xã hội']],
  ['university', ['đại học', 'trường đại học']],
  ['student', ['sinh viên', 'học viên']],
  ['researcher', ['nhà nghiên cứu']],
  ['evaluation', ['đánh giá']],
  ['experiment', ['thực nghiệm', 'thí nghiệm']],
];

const VIETNAMESE_DIACRITIC_RX = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function foldVietnameseForFuzzyMatch(input: string): string {
  return stripVietnameseDiacritics(normalizeTokenForMatching(input));
}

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

// --- 7. Enhanced Cross-Language Lexical Concept Alignment (EN <-> VI + Diacritic-Aware) ---
interface CanonicalConceptHit {
  term: string;
  lang: 'en' | 'vi' | 'neutral';
}

function extractCanonicalConceptDetails(rawText: string): Map<string, CanonicalConceptHit> {
  const normText = normalizeTokenForMatching(rawText);
  const foldedText = foldVietnameseForFuzzyMatch(rawText);
  const concepts = new Map<string, CanonicalConceptHit>();

  for (const [en, viList] of BILINGUAL_CONCEPT_MAP) {
    if (normText.includes(en)) {
      concepts.set(en, { term: en, lang: 'en' });
      continue;
    }
    for (const vi of viList) {
      if (normText.includes(vi)) {
        concepts.set(en, { term: vi, lang: 'vi' });
        break;
      }
      const foldedVi = foldVietnameseForFuzzyMatch(vi);
      // Only use diacritic-folded phrase match for multi-word Vietnamese compounds (>= 2 syllables) to prevent false positives
      if (foldedVi.includes(' ') && foldedText.includes(foldedVi)) {
        concepts.set(en, { term: vi, lang: 'vi' });
        break;
      }
    }
  }

  // Preserve numbers, percentages, years, and uppercase scientific acronyms as language-invariant anchors
  const numAnchors = normText.match(/\b(?:\d+(?:\.\d+)?%?|(?:19|20)\d{2})\b/g) ?? [];
  for (const a of numAnchors) concepts.set(`num:${a}`, { term: a, lang: 'neutral' });

  const acronyms = rawText.match(/\b[A-Z]{3,6}\b/g) ?? [];
  for (const acr of acronyms) {
    if (!['THE', 'AND', 'FOR', 'NOT', 'ARE', 'WAS', 'BUT', 'ALL', 'CAN'].includes(acr)) {
      concepts.set(`acr:${acr.toLowerCase()}`, { term: acr, lang: 'neutral' });
    }
  }

  return concepts;
}

export function computeDetailedCrossLanguageAlignment(
  textA: string,
  textB: string
): { score: number; matchedPairs: CrossLanguageConceptPair[] } {
  // Never emit cross-language alignment when both texts are clearly in the same language (VI<->VI or EN<->EN)
  const langA = detectLanguage(textA).language;
  const langB = detectLanguage(textB).language;
  if ((langA === 'vi' && langB === 'vi') || (langA === 'en' && langB === 'en')) {
    return { score: 0, matchedPairs: [] };
  }

  const mapA = extractCanonicalConceptDetails(textA);
  const mapB = extractCanonicalConceptDetails(textB);
  if (mapA.size < 2 || mapB.size < 2) return { score: 0, matchedPairs: [] };

  const matchedPairs: CrossLanguageConceptPair[] = [];
  let bilingualBridgeCount = 0;

  for (const [key, hitA] of mapA.entries()) {
    const hitB = mapB.get(key);
    if (!hitB) continue;
    const isGenuineBridge =
      hitA.lang !== 'neutral' && hitB.lang !== 'neutral' && hitA.lang !== hitB.lang;
    const isNeutralAnchor = hitA.lang === 'neutral' && hitB.lang === 'neutral';
    if (isGenuineBridge) {
      bilingualBridgeCount++;
      matchedPairs.push({
        conceptKey: key,
        manuscriptTerm: hitA.term,
        sourceTerm: hitB.term,
      });
    } else if (isNeutralAnchor) {
      matchedPairs.push({
        conceptKey: key.replace(/^(?:num|acr):/, ''),
        manuscriptTerm: hitA.term,
        sourceTerm: hitB.term,
      });
    }
  }

  // Must have at least 1 real EN<->VI translated concept bridge and >=2 total aligned anchors
  if (bilingualBridgeCount < 1 || matchedPairs.length < 2) {
    return { score: 0, matchedPairs: [] };
  }

  const setA = new Set(mapA.keys());
  const setB = new Set(mapB.keys());
  const jaccard = jaccardSimilarity(setA, setB);
  const overlapCoeff = matchedPairs.length / Math.min(setA.size, setB.size);
  // Blend Jaccard and Overlap Coefficient so concise Vietnamese translations of longer English sentences still register clearly
  const score = Number((jaccard * 0.5 + overlapCoeff * 0.5).toFixed(4));
  return { score, matchedPairs };
}

export function computeCrossLanguageLexicalAlignment(textA: string, textB: string): number {
  return computeDetailedCrossLanguageAlignment(textA, textB).score;
}

// --- 7b. Diacritic-Asymmetric Vietnamese Fuzzy Matching (Catches stripped-diacritic copy evasion without hurting accented precision) ---
export function computeDiacriticFoldedVietnameseSimilarity(
  textA: string,
  textB: string
): { triggered: boolean; lcs: number; triJaccard: number } {
  const aHasDiacritics = VIETNAMESE_DIACRITIC_RX.test(textA);
  const bHasDiacritics = VIETNAMESE_DIACRITIC_RX.test(textB);
  // Only apply diacritic folding when one side has Vietnamese diacritics and the other lacks them (evasion / OCR loss)
  if (aHasDiacritics === bHasDiacritics) {
    return { triggered: false, lcs: 0, triJaccard: 0 };
  }
  const tokensA = tokenizeWordsWithOffsets(stripVietnameseDiacritics(textA)).map((t) => t.norm);
  const tokensB = tokenizeWordsWithOffsets(stripVietnameseDiacritics(textB)).map((t) => t.norm);
  if (tokensA.length < 6 || tokensB.length < 6) {
    return { triggered: false, lcs: 0, triJaccard: 0 };
  }
  const triA = buildNgrams(tokensA, 3);
  const triB = buildNgrams(tokensB, 3);
  const triJaccard = jaccardSimilarity(triA, triB);
  if (triJaccard < 0.22) {
    return { triggered: false, lcs: 0, triJaccard };
  }
  const lcs = tokenLcsRatio(tokensA, tokensB);
  return { triggered: lcs >= 0.52 || triJaccard >= 0.35, lcs, triJaccard };
}

// --- 7c. Token-Level LCS Alignment Diff Utility for Side-by-Side Reviewer Inspector ---
export interface DiffToken {
  text: string;
  status: 'matched' | 'reordered' | 'changed' | 'space';
}

export function computeTokenLevelDiff(
  primaryText: string,
  referenceText: string,
  foldDiacritics = false
): DiffToken[] {
  const normWord = (w: string) => {
    const cleaned = w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    return foldDiacritics ? stripVietnameseDiacritics(cleaned) : cleaned;
  };

  const parts = primaryText.split(/(\s+)/);
  const refTokens = referenceText
    .split(/\s+/)
    .map(normWord)
    .filter((w) => w.length > 0)
    .slice(0, 140);
  const refSet = new Set(refTokens.filter((w) => w.length > 1));

  // Extract indices of non-space tokens in primaryText for LCS alignment
  const wordIndices: number[] = [];
  const primNorms: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (!/^\s+$/.test(parts[i]) && parts[i].length > 0) {
      const nw = normWord(parts[i]);
      if (nw.length > 0 && primNorms.length < 140) {
        wordIndices.push(i);
        primNorms.push(nw);
      }
    }
  }

  // Compute DP table for exact LCS reconstruction
  const m = primNorms.length;
  const n = refTokens.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (primNorms[i - 1] === refTokens[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = dp[i - 1][j] >= dp[i][j - 1] ? dp[i - 1][j] : dp[i][j - 1];
      }
    }
  }

  const lcsMatchedWordPos = new Set<number>();
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (primNorms[i - 1] === refTokens[j - 1]) {
      lcsMatchedWordPos.add(wordIndices[i - 1]);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  return parts.map((part, idx) => {
    if (/^\s+$/.test(part) || part.length === 0) {
      return { text: part, status: 'space' as const };
    }
    if (lcsMatchedWordPos.has(idx)) {
      return { text: part, status: 'matched' as const };
    }
    const nw = normWord(part);
    if (nw.length > 1 && refSet.has(nw)) {
      return { text: part, status: 'reordered' as const };
    }
    return { text: part, status: 'changed' as const };
  });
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

  // Pre-index source passages with Layer 2 (Fingerprints, MinHash, SimHash) & Layer 3/4 (BM25 + Local Multilingual Semantic Vectors)
  const bm25Index = new BM25Index(1.5, 0.75);
  let passageSeq = 0;

  const indexedSources = sources
    .filter((s) => s.text && s.text.trim().length >= 20)
    .map((src) => {
      const passages = splitSourcePassages(src.text).map((pText) => {
        const passageId = `p_${++passageSeq}`;
        const tokens = tokenizeWordsWithOffsets(pText).map((t) => t.norm);
        const triGrams = buildNgrams(tokens, 3);
        const biGrams = buildNgrams(tokens, 2);
        const uniSet = new Set(tokens.filter((w) => w.length > 2));
        const rkHashes = rabinKarpHashes(tokens, 4);
        const fingerprints = winnowFingerprints(rkHashes, 3);
        const minHash = computeMinHashSignature(triGrams);
        const lshBands = new Set(computeLshBands(minHash, 8));
        const simHash = computeSimHash(tokens);
        const conceptKeys = Array.from(extractCanonicalConceptDetails(pText).keys());
        const localVec = computeLocalSemanticVector(pText, conceptKeys);
        bm25Index.addDocument(passageId, tokens);
        return {
          passageId,
          text: pText,
          norm: normalizeTokenForMatching(pText),
          tokens,
          triGrams,
          biGrams,
          uniSet,
          fingerprints,
          minHash,
          lshBands,
          simHash,
          localVec,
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
    const sentSimHash = computeSimHash(sentTokens);
    const sentConceptKeys = Array.from(extractCanonicalConceptDetails(sent.text).keys());
    const sentLocalVec = computeLocalSemanticVector(sent.text, sentConceptKeys);
    const sentEmb = optionalEmbeddings?.get(sent.text);

    // Layer 3: Hybrid Sparse (BM25) + Local Dense Vector + SimHash Reciprocal Rank Fusion
    const bm25Scores = bm25Index.scoreQuery(sentTokens);
    const bm25Ranked: Array<{ id: string; score: number }> = [];
    const denseRanked: Array<{ id: string; score: number }> = [];
    const simHashRanked: Array<{ id: string; score: number }> = [];
    const passageLocalDense = new Map<string, number>();
    const passageSimHash = new Map<string, number>();

    for (const { passages } of indexedSources) {
      for (const p of passages) {
        const bm = bm25Scores.get(p.passageId) ?? 0;
        const dens = localSemanticCosine(sentLocalVec, p.localVec);
        const sh = simHashSimilarity(sentSimHash, p.simHash);
        passageLocalDense.set(p.passageId, dens);
        passageSimHash.set(p.passageId, sh);
        if (bm > 0) bm25Ranked.push({ id: p.passageId, score: bm });
        if (dens >= 0.25) denseRanked.push({ id: p.passageId, score: dens });
        if (sh >= 0.65) simHashRanked.push({ id: p.passageId, score: sh });
      }
    }
    bm25Ranked.sort((a, b) => b.score - a.score);
    denseRanked.sort((a, b) => b.score - a.score);
    simHashRanked.sort((a, b) => b.score - a.score);
    const rrfMap = new Map(
      reciprocalRankFusion([bm25Ranked, denseRanked, simHashRanked], 60).map((r) => [r.id, r.rrfScore])
    );

    for (const { src, passages } of indexedSources) {
      let bestCandidate: {
        passageText: string;
        score: number;
        confidence: number;
        type: SimilarityType;
        algorithms: string[];
        explanation: string;
        needsReview: boolean;
        metrics: PlagiarismMatchAlgorithmMetrics;
        alignedConceptPairs?: CrossLanguageConceptPair[];
        diacriticNormalizationTriggered?: boolean;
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

        // 3. LSH + MinHash + SimHash + Jaccard n-grams + BM25 + RRF
        const lshHit = sentLsh.some((b) => p.lshBands.has(b));
        const minHashEst = estimateMinHashSimilarity(sentMinHash, p.minHash);
        const triJaccard = jaccardSimilarity(sentTri, p.triGrams);
        const biJaccard = jaccardSimilarity(sentBi, p.biGrams);
        const uniJaccard = jaccardSimilarity(sentUni, p.uniSet);
        const simHashSim = passageSimHash.get(p.passageId) ?? 0;
        const localSemCosine = passageLocalDense.get(p.passageId) ?? 0;
        const bm25Score = bm25Scores.get(p.passageId) ?? 0;
        const rrfScore = rrfMap.get(p.passageId) ?? 0;

        // 4. LCS, Edit Distance & Smith-Waterman Local Alignment
        let lcs = 0;
        let editSim = 0;
        let swNorm = 0;
        let swAlignedLen = 0;
        if (
          exactContainment ||
          fpOverlap >= 0.15 ||
          biJaccard >= 0.14 ||
          uniJaccard >= 0.34 ||
          lshHit ||
          simHashSim >= 0.78 ||
          localSemCosine >= 0.55
        ) {
          lcs = tokenLcsRatio(sentTokens, p.tokens);
          editSim = tokenEditSimilarity(sentTokens, p.tokens);
          const sw = smithWatermanTokenAlignment(sentTokens, p.tokens);
          swNorm = sw.normalizedScore;
          swAlignedLen = sw.alignedSpanLength;
        }

        // 4b. Diacritic-Asymmetric Vietnamese Evasion Check
        const diacriticFuzzy = computeDiacriticFoldedVietnameseSimilarity(sent.text, p.text);

        // 5. Semantic Embedding Cosine (optional external vector or local multilingual vector)
        const embCosine = sentEmb && p.embedding ? cosineSimilarity(sentEmb, p.embedding) : 0;

        // 6. Cross-language alignment (EN <-> VI with explicit concept pairs)
        const crossLangDetail = computeDetailedCrossLanguageAlignment(sent.text, p.text);
        const crossLangLex = crossLangDetail.score;

        // Determine classification & confidence without conflating mere topic similarity with plagiarism
        let type: SimilarityType | null = null;
        let score = 0;
        let confidence = 0;
        let explanation = '';
        let needsReview = false;
        let diacriticTriggered = false;

        if (exactContainment || (lcs >= 0.82 && triJaccard >= 0.65) || (fpOverlap >= 0.72 && lcs >= 0.75)) {
          type = src.isSelfWork ? 'self_plagiarism' : 'exact';
          score = Math.round(Math.min(100, Math.max(lcs, triJaccard, exactContainment ? 0.96 : 0) * 100));
          confidence = Math.round(Math.min(98, 80 + score * 0.18));
          algorithms.push('Exact Matching', 'Rabin-Karp Winnowing', 'SimHash', 'Token LCS', 'Smith-Waterman');
          explanation = `Direct verbatim overlap verified across ${sent.wordCount} tokens (LCS ${(lcs * 100).toFixed(0)}%, Smith-Waterman ${(swNorm * 100).toFixed(0)}%, 3-gram Jaccard ${(triJaccard * 100).toFixed(0)}%).`;
        } else if (diacriticFuzzy.triggered) {
          type = src.isSelfWork ? 'self_plagiarism' : 'partial';
          diacriticTriggered = true;
          score = Math.round(Math.min(95, Math.max(diacriticFuzzy.lcs, diacriticFuzzy.triJaccard) * 100));
          confidence = Math.round(Math.min(91, 66 + score * 0.25));
          algorithms.push('Vietnamese Diacritic-Folded LCS', '3-gram Shingling');
          explanation = `Vietnamese diacritic-normalized overlap detected (Folded LCS ${(diacriticFuzzy.lcs * 100).toFixed(0)}%, 3-gram Jaccard ${(diacriticFuzzy.triJaccard * 100).toFixed(0)}%). Verify whether tonal marks were omitted or altered from the source.`;
          needsReview = true;
        } else if (
          lcs >= 0.56 ||
          (triJaccard >= 0.32 && editSim >= 0.48) ||
          (fpOverlap >= 0.35 && biJaccard >= 0.32) ||
          (swNorm >= 0.65 && swAlignedLen >= 9 && biJaccard >= 0.22)
        ) {
          type = src.isSelfWork ? 'self_plagiarism' : 'partial';
          score = Math.round(
            Math.min(94, Math.max(lcs * 0.45 + editSim * 0.3 + biJaccard * 0.25, swNorm * 0.85) * 100)
          );
          confidence = Math.round(Math.min(92, 68 + score * 0.24));
          algorithms.push('Shingling', 'SimHash', 'MinHash/LSH', 'Smith-Waterman', 'Token LCS');
          explanation = `Substantial partial copy or clause reordering detected (LCS ${(lcs * 100).toFixed(0)}%, Smith-Waterman ${(swNorm * 100).toFixed(0)}%, Edit Similarity ${(editSim * 100).toFixed(0)}%, MinHash ${(minHashEst * 100).toFixed(0)}%).`;
        } else if (
          (uniJaccard >= 0.42 && biJaccard >= 0.14) ||
          (uniJaccard >= 0.48 && lcs >= 0.36) ||
          (embCosine >= 0.84 && uniJaccard >= 0.28) ||
          (localSemCosine >= 0.68 && uniJaccard >= 0.34 && biJaccard >= 0.10)
        ) {
          type = src.isSelfWork ? 'self_plagiarism' : 'paraphrased';
          score = Math.round(
            Math.min(
              89,
              Math.max(
                uniJaccard * 0.5 + lcs * 0.35 + biJaccard * 0.15,
                embCosine * 0.85,
                localSemCosine * 0.82
              ) * 100
            )
          );
          confidence = Math.round(Math.min(86, 56 + score * 0.3));
          algorithms.push('Hybrid BM25+RRF', 'Local Multilingual Vector', 'Lexical Overlap', '2-gram Shingling');
          if (embCosine >= 0.84) algorithms.push('External Embedding Cosine');
          explanation = `Paraphrasing / synonym substitution or structural rewording signal (Lexical Jaccard ${(uniJaccard * 100).toFixed(0)}%, Local Semantic ${(localSemCosine * 100).toFixed(0)}%, LCS ${(lcs * 100).toFixed(0)}%). Requires human verification.`;
          needsReview = true;
        } else if (crossLangLex >= 0.42 || (embCosine >= 0.83 && uniJaccard < 0.15)) {
          type = 'cross_language';
          score = Math.round(Math.min(88, Math.max(crossLangLex * 95, embCosine * 92)));
          confidence = embCosine >= 0.83 ? Math.round(Math.min(84, embCosine * 88)) : Math.round(Math.min(78, 52 + crossLangLex * 36));
          if (crossLangLex >= 0.42) algorithms.push('Bilingual Concept Alignment (EN↔VI)', 'Local Multilingual Vector');
          if (embCosine >= 0.83) algorithms.push('Multilingual Embedding Cosine');
          const pairHint =
            crossLangDetail.matchedPairs.length > 0
              ? ` Aligned concepts: ${crossLangDetail.matchedPairs
                  .slice(0, 4)
                  .map((cp) => `${cp.manuscriptTerm} ↔ ${cp.sourceTerm}`)
                  .join(', ')}.`
              : '';
          explanation = `Cross-language semantic alignment detected between source and document (Alignment score ${score}%).${pairHint} Verify translation provenance and attribution.`;
          needsReview = true;
        } else if (embCosine >= 0.86 || (localSemCosine >= 0.78 && uniJaccard >= 0.25)) {
          // Strict rule: high semantic cosine alone does NOT conclude plagiarism — marked semantic & needsReview!
          type = 'semantic';
          score = Math.round(Math.max(embCosine, localSemCosine) * 100);
          confidence = Math.round(Math.min(75, Math.max(embCosine, localSemCosine) * 78));
          algorithms.push('Local Multilingual Semantic Vectorizer (Zero-Cost)');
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
            diacriticNormalizationTriggered: diacriticTriggered,
            alignedConceptPairs:
              crossLangDetail.matchedPairs.length > 0 ? crossLangDetail.matchedPairs : undefined,
            metrics: {
              exactContainment,
              lcsPercent: Math.round(lcs * 100),
              editSimilarityPercent: Math.round(editSim * 100),
              triGramJaccardPercent: Math.round(triJaccard * 100),
              uniGramJaccardPercent: Math.round(uniJaccard * 100),
              fingerprintOverlapPercent: Math.round(fpOverlap * 100),
              simHashSimilarityPercent: Math.round(simHashSim * 100),
              smithWatermanPercent: Math.round(swNorm * 100),
              bm25Score: bm25Score > 0 ? Number(bm25Score.toFixed(2)) : undefined,
              localSemanticCosinePercent: Math.round(localSemCosine * 100),
              rrfScore: rrfScore > 0 ? rrfScore : undefined,
              diacriticFoldedSimilarityPercent: diacriticFuzzy.triggered
                ? Math.round(Math.max(diacriticFuzzy.lcs, diacriticFuzzy.triJaccard) * 100)
                : undefined,
              crossLanguageAlignmentPercent:
                crossLangLex > 0 ? Math.round(crossLangLex * 100) : undefined,
              embeddingCosinePercent: embCosine > 0 ? Math.round(embCosine * 100) : undefined,
            },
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
          algorithmMetrics: bestCandidate.metrics,
          alignedConceptPairs: bestCandidate.alignedConceptPairs,
          diacriticNormalizationTriggered: bestCandidate.diacriticNormalizationTriggered,
          reviewerVerdict: 'pending',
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
