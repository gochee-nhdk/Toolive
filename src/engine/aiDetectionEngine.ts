import {
  AIContentReport,
  AISignalClassification,
  DocumentType,
  SegmentAISignal,
  StructuredDocument,
  StylometricFeatures,
  SupportedLanguage,
} from '../types/integrity';
import { buildNgrams, jaccardSimilarity } from './plagiarismEngine';
import { tokenizeWordsWithOffsets } from './documentProcessor';

const EN_FORMULAIC_PHRASES = [
  'in conclusion',
  'furthermore',
  'moreover',
  'it is important to note',
  'it is worth noting',
  'delve into',
  'delving into',
  'tapestry',
  'multifaceted',
  'comprehensive overview',
  'plays a crucial role',
  'plays a pivotal role',
  'in today s rapidly evolving',
  'in today s digital landscape',
  'underscore the importance',
  'underscores the importance',
  'foster a deeper understanding',
  'navigating the complexities',
  'a testament to',
  'serves as a catalyst',
  'in summary',
  'additionally',
  'consequently',
  'nevertheless',
  'paramount importance',
  'holistic approach',
  'seamlessly integrates',
  'ever-evolving',
  'leveraging',
  'realm of',
];

const VI_FORMULAIC_PHRASES = [
  'trong bối cảnh hiện nay',
  'không thể phủ nhận rằng',
  'đóng vai trò vô cùng quan trọng',
  'đóng vai trò then chốt',
  'một cách toàn diện',
  'bên cạnh đó',
  'hơn thế nữa',
  'tuy nhiên điều đáng chú ý là',
  'tóm lại có thể thấy rằng',
  'nhìn chung có thể khẳng định',
  'mở ra nhiều cơ hội và thách thức',
  'cần nhấn mạnh rằng',
  'góp phần không nhỏ vào',
  'mang lại nhiều lợi ích thiết thực',
  'đây là một yếu tố then chốt',
  'trong kỷ nguyên số hóa',
  'từ những phân tích trên có thể thấy',
];

const SUBORDINATION_MARKERS = new Set([
  'although', 'though', 'whereas', 'while', 'because', 'since', 'unless', 'whether', 'which', 'whom',
  'whose', 'nevertheless', 'notwithstanding', 'despite', 'whereby',
  'mặc', 'dù', 'tuy', 'nhưng', 'bởi', 'vì', 'nếu', 'khi', 'rằng', 'mà', 'song', 'do',
]);

const FORMAL_ACADEMIC_DOC_TYPES = new Set<DocumentType>([
  'scientific_paper',
  'masters_thesis',
  'doctoral_dissertation',
  'undergraduate_thesis',
  'systematic_review',
  'meta_analysis',
  'bibliometric_analysis',
  'literature_review',
  'research_proposal',
  'research_report',
]);

function shannonEntropy(items: string[]): number {
  if (items.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const x of items) counts.set(x, (counts.get(x) ?? 0) + 1);
  let h = 0;
  const n = items.length;
  for (const c of counts.values()) {
    const p = c / n;
    h -= p * Math.log2(p);
  }
  return Number(h.toFixed(4));
}

function computeMATTR(tokens: string[], windowSize = 50): number {
  if (tokens.length === 0) return 0;
  if (tokens.length <= windowSize) {
    return Number((new Set(tokens).size / tokens.length).toFixed(4));
  }
  let sum = 0;
  let windows = 0;
  const freq = new Map<string, number>();
  for (let i = 0; i < windowSize; i++) {
    freq.set(tokens[i], (freq.get(tokens[i]) ?? 0) + 1);
  }
  sum += freq.size / windowSize;
  windows++;

  for (let i = windowSize; i < tokens.length; i++) {
    const outgoing = tokens[i - windowSize];
    const incoming = tokens[i];
    const outCount = (freq.get(outgoing) ?? 1) - 1;
    if (outCount <= 0) freq.delete(outgoing);
    else freq.set(outgoing, outCount);
    freq.set(incoming, (freq.get(incoming) ?? 0) + 1);
    sum += freq.size / windowSize;
    windows++;
  }
  return Number((sum / windows).toFixed(4));
}

function computeYulesK(tokens: string[]): number {
  const n = tokens.length;
  if (n < 10) return 0;
  const wordFreq = new Map<string, number>();
  for (const t of tokens) wordFreq.set(t, (wordFreq.get(t) ?? 0) + 1);
  const freqSpectrum = new Map<number, number>();
  for (const f of wordFreq.values()) {
    freqSpectrum.set(f, (freqSpectrum.get(f) ?? 0) + 1);
  }
  let m2 = 0;
  for (const [m, vm] of freqSpectrum.entries()) {
    m2 += m * m * vm;
  }
  const k = 10000 * ((m2 - n) / (n * n));
  return Number(Math.max(0, k).toFixed(2));
}

export function computeStylometricFeatures(
  text: string,
  sentencesText: string[],
  paragraphsText: string[]
): StylometricFeatures {
  const tokenObjs = tokenizeWordsWithOffsets(text);
  const tokens = tokenObjs.map((t) => t.norm);
  const n = tokens.length;

  const uniqueSet = new Set(tokens);
  const wordFreq = new Map<string, number>();
  for (const t of tokens) wordFreq.set(t, (wordFreq.get(t) ?? 0) + 1);
  let hapaxCount = 0;
  for (const c of wordFreq.values()) if (c === 1) hapaxCount++;

  const shannonTokenEntropy = shannonEntropy(tokens);
  const shannonCharEntropy = shannonEntropy(Array.from(text.toLowerCase().replace(/\s+/g, ' ')));

  const sentLengths = sentencesText
    .map((s) => tokenizeWordsWithOffsets(s).length)
    .filter((len) => len > 0);

  const meanSentenceLength =
    sentLengths.length > 0 ? sentLengths.reduce((a, b) => a + b, 0) / sentLengths.length : 0;
  const variance =
    sentLengths.length > 1
      ? sentLengths.reduce((acc, l) => acc + (l - meanSentenceLength) ** 2, 0) / (sentLengths.length - 1)
      : 0;
  const sentenceLengthStdDev = Math.sqrt(variance);
  const burstinessIndex = meanSentenceLength > 0 ? sentenceLengthStdDev / meanSentenceLength : 0;

  const lexicalDiversityTTR = n > 0 ? uniqueSet.size / n : 0;
  const mattr = computeMATTR(tokens, 50);
  const hapaxLegomenaRatio = uniqueSet.size > 0 ? hapaxCount / uniqueSet.size : 0;
  const yulesK = computeYulesK(tokens);
  const guiraudsR = n > 0 ? uniqueSet.size / Math.sqrt(n) : 0;

  // Syntactic complexity: punctuation richness + subordination density + average word length
  const subHits = tokens.filter((t) => SUBORDINATION_MARKERS.has(t)).length;
  const punctRich = (text.match(/[;:—–()]/g)?.length ?? 0) / Math.max(1, sentLengths.length);
  const avgWordLen = n > 0 ? tokens.reduce((a, b) => a + b.length, 0) / n : 0;
  const syntacticComplexityIndex = Number(
    Math.min(1, (subHits / Math.max(1, n)) * 5 + punctRich * 0.18 + Math.max(0, avgWordLen - 3.5) * 0.08).toFixed(4)
  );

  // N-gram repetition rate (3-grams that occur more than once)
  let repeatedTrigrams = 0;
  const trigramCounts = new Map<string, number>();
  const totalTrigrams = Math.max(1, n - 2);
  for (let i = 0; i <= n - 3; i++) {
    const g = `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`;
    const c = (trigramCounts.get(g) ?? 0) + 1;
    trigramCounts.set(g, c);
    if (c > 1) repeatedTrigrams++;
  }
  const ngramRepetitionRate = Number((repeatedTrigrams / totalTrigrams).toFixed(4));

  // Sentence starter uniformity (how often sentences start with the same 1-2 words)
  const starters = sentencesText
    .map((s) => tokenizeWordsWithOffsets(s).slice(0, 2).map((t) => t.norm).join(' '))
    .filter(Boolean);
  const starterUnique = new Set(starters).size;
  const sentenceStarterUniformity =
    starters.length > 2 ? Number((1 - starterUnique / starters.length).toFixed(4)) : 0;

  // Semantic redundancy: average Jaccard similarity of adjacent sentences
  let adjSimSum = 0;
  let adjCount = 0;
  for (let i = 0; i < sentencesText.length - 1; i++) {
    const a = buildNgrams(tokenizeWordsWithOffsets(sentencesText[i]).map((t) => t.norm), 1);
    const b = buildNgrams(tokenizeWordsWithOffsets(sentencesText[i + 1]).map((t) => t.norm), 1);
    adjSimSum += jaccardSimilarity(a, b);
    adjCount++;
  }
  const semanticRedundancyScore = adjCount > 0 ? Number((adjSimSum / adjCount).toFixed(4)) : 0;

  // Formulaic transition & cliché phrase density (per 100 words)
  const lowerNorm = text.toLowerCase().replace(/['’]/g, ' ');
  let formulaicHits = 0;
  for (const p of [...EN_FORMULAIC_PHRASES, ...VI_FORMULAIC_PHRASES]) {
    if (lowerNorm.includes(p)) formulaicHits++;
  }
  const formulaicTransitionDensity = n > 0 ? Number(((formulaicHits / n) * 100).toFixed(3)) : 0;

  // Authorship consistency drift across paragraphs (standard deviation of paragraph MATTR + mean sentence length z-spread)
  let authorshipConsistencyDrift = 0;
  const eligibleParas = paragraphsText.filter((p) => tokenizeWordsWithOffsets(p).length >= 30);
  if (eligibleParas.length >= 2) {
    const paraScores = eligibleParas.map((p) => {
      const pTokens = tokenizeWordsWithOffsets(p).map((t) => t.norm);
      return computeMATTR(pTokens, 40);
    });
    const meanP = paraScores.reduce((a, b) => a + b, 0) / paraScores.length;
    const varP = paraScores.reduce((acc, v) => acc + (v - meanP) ** 2, 0) / paraScores.length;
    authorshipConsistencyDrift = Number(Math.sqrt(varP).toFixed(4));
  }

  return {
    shannonTokenEntropy,
    shannonCharEntropy,
    burstinessIndex: Number(burstinessIndex.toFixed(4)),
    meanSentenceLength: Number(meanSentenceLength.toFixed(2)),
    sentenceLengthStdDev: Number(sentenceLengthStdDev.toFixed(2)),
    lexicalDiversityTTR: Number(lexicalDiversityTTR.toFixed(4)),
    mattr,
    hapaxLegomenaRatio: Number(hapaxLegomenaRatio.toFixed(4)),
    yulesK,
    guiraudsR: Number(guiraudsR.toFixed(3)),
    syntacticComplexityIndex,
    ngramRepetitionRate,
    sentenceStarterUniformity,
    semanticRedundancyScore,
    formulaicTransitionDensity,
    authorshipConsistencyDrift,
    perplexityStatus: 'not_computed_no_local_lm_logits',
  };
}

function scoreSegmentStylometrics(
  text: string,
  sentencesText: string[],
  language: SupportedLanguage,
  docType: DocumentType,
  hasFormulasOrTables: boolean
): {
  signalScore: number | null;
  confidence: number;
  classification: AISignalClassification;
  factors: string[];
  mitigations: string[];
} {
  const words = tokenizeWordsWithOffsets(text);
  const wordCount = words.length;

  // Hard minimum length gate: never assert AI authorship on short snippets
  if (wordCount < 40 || sentencesText.length < 2) {
    return {
      signalScore: null,
      confidence: 18,
      classification: 'Inconclusive',
      factors: [`Segment too short (${wordCount} words, ${sentencesText.length} sentence(s)); minimum 40 words required for reliable stylometric signal.`],
      mitigations: ['Short-segment safeguard applied (status forced to Inconclusive).'],
    };
  }

  if (language === 'other') {
    return {
      signalScore: null,
      confidence: 15,
      classification: 'Unsupported',
      factors: ['Language is outside the validated Vietnamese/English stylometric calibration scope.'],
      mitigations: ['Unsupported-language safeguard applied.'],
    };
  }

  const feat = computeStylometricFeatures(text, sentencesText, [text]);
  const factors: string[] = [];
  const mitigations: string[] = [];

  // Build transparent, interpretable feature sub-scores (0..100, baseline centered around ~35 for normal human writing)
  let rawSignal = 28;

  // 1. Low burstiness (very uniform sentence lengths is a common statistical indicator of generated prose)
  if (feat.burstinessIndex < 0.15) {
    rawSignal += 30;
    factors.push(`Extremely uniform sentence-length cadence (burstiness CV = ${feat.burstinessIndex.toFixed(2)}).`);
  } else if (feat.burstinessIndex < 0.22) {
    rawSignal += 22;
    factors.push(`Low sentence-length burstiness (CV = ${feat.burstinessIndex.toFixed(2)}, uniform cadence).`);
  } else if (feat.burstinessIndex < 0.34) {
    rawSignal += 11;
    factors.push(`Moderately uniform sentence lengths (CV = ${feat.burstinessIndex.toFixed(2)}).`);
  } else if (feat.burstinessIndex >= 0.45) {
    rawSignal -= 14;
    factors.push(`High natural sentence-length burstiness (CV = ${feat.burstinessIndex.toFixed(2)}, human-typical variation).`);
  }

  // 2. Formulaic transition & LLM cliché density
  if (feat.formulaicTransitionDensity >= 5.0) {
    rawSignal += 38;
    factors.push(`Very high formulaic/template phrase density (${feat.formulaicTransitionDensity.toFixed(2)} per 100 words).`);
  } else if (feat.formulaicTransitionDensity >= 2.2) {
    rawSignal += 26;
    factors.push(`Elevated formulaic/template transition density (${feat.formulaicTransitionDensity.toFixed(2)} per 100 words).`);
  } else if (feat.formulaicTransitionDensity >= 1.1) {
    rawSignal += 14;
    factors.push(`Moderate formulaic discourse markers (${feat.formulaicTransitionDensity.toFixed(2)} per 100 words).`);
  } else if (feat.formulaicTransitionDensity === 0) {
    rawSignal -= 8;
  }

  // 3. Sentence starter uniformity & structural repetition
  if (feat.sentenceStarterUniformity >= 0.35) {
    rawSignal += 12;
    factors.push(`Repetitive sentence-opening patterns (uniformity ${(feat.sentenceStarterUniformity * 100).toFixed(0)}%).`);
  }
  if (feat.ngramRepetitionRate >= 0.08) {
    rawSignal += 9;
    factors.push(`Elevated 3-gram phrasing repetition (${(feat.ngramRepetitionRate * 100).toFixed(1)}%).`);
  }

  // 4. Lexical diversity (MATTR) & Hapax Legomena ratio
  if (feat.mattr < 0.66) {
    rawSignal += 11;
    factors.push(`Lower moving-average lexical diversity (MATTR = ${feat.mattr.toFixed(2)}).`);
  } else if (feat.mattr >= 0.78 && feat.hapaxLegomenaRatio >= 0.62) {
    rawSignal -= 10;
    factors.push(`Rich non-repetitive vocabulary profile (MATTR = ${feat.mattr.toFixed(2)}, Hapax = ${(feat.hapaxLegomenaRatio * 100).toFixed(0)}%).`);
  }

  // 5. Semantic redundancy across consecutive sentences
  if (feat.semanticRedundancyScore >= 0.24) {
    rawSignal += 10;
    factors.push(`Noticeable inter-sentence lexical/semantic redundancy (${(feat.semanticRedundancyScore * 100).toFixed(0)}%).`);
  }

  // 6. Contractions / personal voice / specific numbers & parentheticals (typically reduce false AI signals)
  const hasSpecificData = /\b\d+(?:\.\d+)?%|\bp\s*[<=>]\s*0\.\d+|\bn\s*=\s*\d+/i.test(text);
  if (hasSpecificData) {
    rawSignal -= 7;
    factors.push('Contains specific empirical figures or statistical parameters.');
  }

  // --- FALSE POSITIVE CONTROL ADJUSTMENTS (Mandatory per Section VI.6) ---
  if (FORMAL_ACADEMIC_DOC_TYPES.has(docType)) {
    rawSignal -= 8;
    mitigations.push('Formal academic genre adjustment (-8 pts) to avoid penalizing standard scholarly structure.');
  }
  if (language === 'vi' || language === 'mixed') {
    // Vietnamese formal academic writing naturally uses structured connectives & compound words
    rawSignal -= 6;
    mitigations.push('Vietnamese / bilingual academic stylometric dampening (-6 pts) to control ESL/VI false positives.');
  }
  if (hasFormulasOrTables) {
    rawSignal -= 5;
    mitigations.push('Technical formula/table density adjustment (-5 pts).');
  }

  const signalScore = Math.max(0, Math.min(100, Math.round(rawSignal)));

  // Confidence scales honestly with document length and clarity of signal
  const lengthFactor = Math.min(1, wordCount / 300);
  const extremityFactor = Math.abs(signalScore - 50) / 50;
  const confidence = Math.round(Math.min(84, 34 + lengthFactor * 28 + extremityFactor * 22));

  let classification: AISignalClassification;
  if (signalScore >= 66) {
    classification = 'AI-like';
  } else if (signalScore <= 38) {
    classification = 'Human-like';
  } else {
    classification = 'Mixed Signals';
  }

  return { signalScore, confidence, classification, factors, mitigations };
}

export function analyzeAIContent(
  doc: StructuredDocument,
  docType: DocumentType
): AIContentReport {
  const nonRefSentences = doc.sentences.filter((s) => !s.isInReferences && !s.isFormulaOrTable);
  const nonRefParagraphs = doc.paragraphs.filter((p) => !p.isInReferences);
  const bodyText = nonRefParagraphs.map((p) => p.text).join('\n\n');
  const bodyWordCount = tokenizeWordsWithOffsets(bodyText).length;

  const stylometrics = computeStylometricFeatures(
    bodyText,
    nonRefSentences.map((s) => s.text),
    nonRefParagraphs.map((p) => p.text)
  );

  const hasTechDensity = doc.formulasDetected > 0 || doc.tablesDetected > 0;
  const docEval = scoreSegmentStylometrics(
    bodyText,
    nonRefSentences.map((s) => s.text),
    doc.language,
    docType,
    hasTechDensity
  );

  // Section-level signals
  const sectionSignals: SegmentAISignal[] = doc.sections
    .filter((sec) => !sec.isReferencesSection)
    .map((sec) => {
      const secSents = nonRefSentences.filter((s) => s.sectionIndex === sec.index);
      const secText = secSents.map((s) => s.text).join(' ');
      const ev = scoreSegmentStylometrics(secText, secSents.map((s) => s.text), doc.language, docType, hasTechDensity);
      return {
        id: `ai_sec_${sec.index}`,
        level: 'section',
        index: sec.index,
        start: sec.start,
        end: sec.end,
        wordCount: sec.wordCount,
        signalScore: ev.signalScore,
        confidence: ev.confidence,
        classification: ev.classification,
        falsePositiveAdjustments: ev.mitigations,
        contributingFactors: ev.factors,
        excerpt: sec.heading,
      };
    });

  // Paragraph-level signals
  const paragraphSignals: SegmentAISignal[] = nonRefParagraphs.map((para) => {
    const pSents = para.sentences
      .map((idx) => doc.sentences[idx])
      .filter((s) => s && !s.isInReferences && !s.isFormulaOrTable);
    const ev = scoreSegmentStylometrics(
      para.text,
      pSents.map((s) => s.text),
      doc.language,
      docType,
      hasTechDensity
    );
    return {
      id: `ai_para_${para.index}`,
      level: 'paragraph',
      index: para.index,
      start: para.start,
      end: para.end,
      wordCount: para.wordCount,
      signalScore: ev.signalScore,
      confidence: ev.confidence,
      classification: ev.classification,
      falsePositiveAdjustments: ev.mitigations,
      contributingFactors: ev.factors,
      excerpt: para.text.slice(0, 140),
    };
  });

  // Sentence-level signals (strictly marks < 40-word single sentences as Inconclusive unless part of a high-signal paragraph)
  const sentenceSignals: SegmentAISignal[] = nonRefSentences.map((sent) => {
    const parentPara = paragraphSignals.find((p) => p.index === sent.paragraphIndex);
    const lower = sent.text.toLowerCase();
    const formulaicHits = [...EN_FORMULAIC_PHRASES, ...VI_FORMULAIC_PHRASES].filter((p) => lower.includes(p));
    if (sent.wordCount < 40) {
      return {
        id: `ai_sent_${sent.index}`,
        level: 'sentence',
        index: sent.index,
        start: sent.start,
        end: sent.end,
        wordCount: sent.wordCount,
        signalScore: null,
        confidence: 15,
        classification: 'Inconclusive',
        falsePositiveAdjustments: ['Single sentence under 40 words cannot support independent AI authorship conclusions.'],
        contributingFactors:
          formulaicHits.length > 0
            ? [`Contains formulaic phrase(s): ${formulaicHits.join(', ')} (contextual indicator only).`]
            : parentPara?.classification === 'AI-like'
            ? ['Located inside a paragraph with elevated stylometric uniformity.']
            : ['Insufficient length for sentence-level classification.'],
        excerpt: sent.text.slice(0, 120),
      };
    }
    const ev = scoreSegmentStylometrics(sent.text, [sent.text, sent.text], sent.language, docType, hasTechDensity);
    return {
      id: `ai_sent_${sent.index}`,
      level: 'sentence',
      index: sent.index,
      start: sent.start,
      end: sent.end,
      wordCount: sent.wordCount,
      signalScore: ev.signalScore,
      confidence: Math.min(55, ev.confidence),
      classification: ev.classification,
      falsePositiveAdjustments: ev.mitigations,
      contributingFactors: ev.factors,
      excerpt: sent.text.slice(0, 120),
    };
  });

  // Detect intra-document authorship / style shift across paragraphs
  const scoredParas = paragraphSignals.filter((p) => p.signalScore !== null);
  let styleShiftDetected = false;
  let styleShiftDescription: string | undefined;
  if (scoredParas.length >= 2) {
    const scores = scoredParas.map((p) => p.signalScore as number);
    const minS = Math.min(...scores);
    const maxS = Math.max(...scores);
    if (maxS - minS >= 30 || stylometrics.authorshipConsistencyDrift >= 0.085) {
      styleShiftDetected = true;
      styleShiftDescription = `Notable stylometric shift detected across paragraphs (AI signal range ${minS}–${maxS}, lexical drift σ = ${stylometrics.authorshipConsistencyDrift.toFixed(3)}). Could reflect multi-author editing, AI-assisted drafting, or section genre shift (e.g. Methods vs Discussion).`;
    }
  }

  // If style shift is strong and overall looks mixed, ensure classification reflects Mixed Signals
  let finalClassification = docEval.classification;
  if (styleShiftDetected && docEval.signalScore !== null && docEval.signalScore >= 36 && docEval.signalScore <= 70) {
    finalClassification = 'Mixed Signals';
  }

  const analyzedWords = scoredParas.reduce((acc, p) => acc + p.wordCount, 0);
  const coverageRatio = bodyWordCount > 0 ? Math.min(100, Math.round(((analyzedWords > 0 ? analyzedWords : docEval.signalScore !== null ? bodyWordCount : 0) / bodyWordCount) * 100)) : 0;

  return {
    classification: finalClassification,
    aiSignalScore: docEval.signalScore,
    isCalibratedProbability: false, // Honest disclosure: stylometric signal score, not calibrated probability
    confidence: docEval.confidence,
    analyzedWordCount: bodyWordCount,
    coverageRatio,
    stylometrics,
    sectionSignals,
    paragraphSignals,
    sentenceSignals,
    falsePositiveMitigations: docEval.mitigations,
    styleShiftDetected,
    styleShiftDescription,
    limitations: [
      'Output is an uncalibrated Stylometric AI Signal Score (0–100), NOT a calibrated probability of AI authorship.',
      'Token-level perplexity is intentionally omitted because true next-token log-probabilities require local white-box LM logits (never fabricated or guessed via prompt).',
      'AI signal analysis must NEVER be used as the sole basis for academic misconduct sanctions. Formal ESL, Vietnamese academic writing, grammar-edited text, and standardized methodology prose can elevate uniformity scores.',
      'This engine cannot reliably identify which specific LLM model (e.g., GPT vs Gemini vs Claude) generated a passage.',
    ],
  };
}
